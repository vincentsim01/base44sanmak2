import { strict as assert } from "node:assert";
import { test } from "node:test";
import { deleteProductVariants } from "./deleteProductVariants.js";

function clientWithVariants(variants, { inventory = [], movements = [], sales = [], references = [], linked = false } = {}) {
  const calls = [];
  return {
    calls,
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (sql.includes("SELECT id, color, sku, quantity")) {
        return { rows: variants.filter((variant) => variant.product_id === params[0] && params[1].includes(variant.id) && !variant.archived) };
      }
      if (sql.includes("SELECT variant_id FROM product_inventory")) {
        return { rows: inventory.filter((row) => params[0].includes(row.variant_id) && row.quantity !== 0) };
      }
      if (sql.includes("SELECT id FROM product_variants")) {
        return { rows: variants.filter((variant) => variant.product_id === params[0] && !variant.archived && !params[1].includes(variant.id)).slice(0, 1) };
      }
      if (sql.includes("UPDATE stock_movements")) {
        for (const movement of movements) {
          const item = variants.find((entry) => entry.id === movement.variant_id && params[0].includes(entry.id));
          if (item) {
            movement.deleted_variant_id = item.id;
            movement.variant_color = movement.variant_color ?? item.color;
            movement.variant_sku = movement.variant_sku ?? item.sku;
            movement.variant_id = null;
          }
        }
        return { rows: [] };
      }
      if (sql.includes("to_regclass")) return { rows: [{ name: "sale_items" }] };
      if (sql.includes("UPDATE sale_items")) {
        for (const sale of sales) {
          if (params[0].includes(sale.variant_id)) sale.variant_id = null;
        }
        return { rows: [] };
      }
      if (sql.includes("FROM pg_constraint")) return { rows: references };
      if (sql.includes('FROM "public"."related_records"')) return { rows: linked ? [{}] : [] };
      if (sql.includes("DELETE FROM product_inventory")) return { rows: [] };
      if (sql.includes("DELETE FROM product_variants")) {
        for (const id of params[1]) {
          const index = variants.findIndex((variant) => variant.product_id === params[0] && variant.id === id);
          if (index >= 0) variants.splice(index, 1);
        }
        return { rows: [] };
      }
      throw new Error(`Unexpected query: ${sql}`);
    },
  };
}

const variant = (id, quantity = 0, product_id = "p1") => ({ id, color: id, sku: `sku-${id}`, quantity, product_id });

test("permanently deletes only the selected variant when stock and history are absent", async () => {
  const variants = [variant("red"), variant("blue")];
  const client = clientWithVariants(variants, { inventory: [{ variant_id: "red", quantity: 0 }] });
  await deleteProductVariants(client, "p1", ["red"]);
  assert.deepEqual(variants.map((item) => item.id), ["blue"]);
  assert.equal(client.calls.some(({ sql }) => /DELETE FROM (stock_movements|sale_items)/.test(sql)), false);
});

test("rejects stock in any warehouse or an inconsistent nonzero variant total", async () => {
  for (const [quantity, warehouseQuantity] of [[0, 2], [3, 0]]) {
    const variants = [variant("red", quantity), variant("blue")];
    const client = clientWithVariants(variants, { inventory: [{ variant_id: "red", quantity: warehouseQuantity }] });
    await assert.rejects(deleteProductVariants(client, "p1", ["red"]), /stock must be zero/);
    assert.equal(variants.length, 2);
  }
});

test("retains and unlinks movement and sales history when a variant is deleted", async () => {
  const variants = [variant("red"), variant("blue")];
  const movements = [{ variant_id: "red", variant_color: "Original red" }, { variant_id: "blue" }];
  const sales = [{ variant_id: "red", sku: "sku-red" }, { variant_id: "blue" }];
  await deleteProductVariants(clientWithVariants(variants, { movements, sales }), "p1", ["red"]);
  assert.deepEqual(movements[0], { variant_id: null, deleted_variant_id: "red", variant_color: "Original red", variant_sku: "sku-red" });
  assert.deepEqual(sales[0], { variant_id: null, sku: "sku-red" });
  assert.equal(movements[1].variant_id, "blue");
  assert.equal(sales[1].variant_id, "blue");
  assert.deepEqual(variants.map((item) => item.id), ["blue"]);
});

test("reports when the database cannot unlink historical records", async () => {
  for (const [table, message] of [["stock_movements", /movement history/], ["sale_items", /sales history/]]) {
    const client = clientWithVariants([variant("red"), variant("blue")]);
    const query = client.query.bind(client);
    client.query = async (sql, params) => {
      if (sql.includes(`UPDATE ${table}`)) {
        const error = new Error("not null violation");
        error.code = "23502";
        throw error;
      }
      return query(sql, params);
    };
    await assert.rejects(deleteProductVariants(client, "p1", ["red"]), (error) => error.status === 409 && message.test(error.message));
  }
});

test("blocks deletion for other references", async () => {
  for (const [options, error] of [
    [{ references: [{ schema_name: "public", table_name: "related_records", columns: ["variant_id"], target_columns: ["id"] }], linked: true }, /referenced by existing records/],
    [{ references: [{ schema_name: "public", table_name: "related_records", columns: ["a", "b"], target_columns: ["id", "other"] }] }, /unsupported database reference/],
  ]) {
    const variants = [variant("red"), variant("blue")];
    await assert.rejects(deleteProductVariants(clientWithVariants(variants, options), "p1", ["red"]), error);
    assert.equal(variants.length, 2);
  }
});

test("rejects removing the last variant, foreign IDs and invalid requests", async () => {
  const variants = [variant("red"), variant("other", 0, "p2")];
  const client = clientWithVariants(variants);
  await assert.rejects(deleteProductVariants(client, "p1", ["red"]), /at least one variant/);
  await assert.rejects(deleteProductVariants(client, "p1", ["other"]), /another product/);
  await assert.rejects(deleteProductVariants(client, "p1", ["red", "red"]), /Duplicate/);
  await assert.rejects(deleteProductVariants(client, "p1", null), /Invalid/);
  assert.equal(variants.length, 2);
});
