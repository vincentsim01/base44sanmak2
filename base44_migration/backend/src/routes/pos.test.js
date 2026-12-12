import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import express from "express";
import posRoutes from "./pos.js";

const schema = await readFile(new URL("../../../database-schema.sql", import.meta.url), "utf8");
const movementDefinition = schema.match(/create table if not exists stock_movements \(([\s\S]*?)\n\);/i)[1];
const movementColumns = new Set(
  [...movementDefinition.matchAll(/^  ([a-z_]+)\s+/gm)].map((match) => match[1])
);

function createClient({ failMovement = false } = {}) {
  const state = { quantity: 5, movements: [], sales: 0 };
  let snapshot;
  return {
    state,
    released: false,
    async query(sql, params = []) {
      if (sql === "BEGIN") {
        snapshot = structuredClone(state);
      } else if (sql === "ROLLBACK") {
        Object.assign(state, snapshot);
      } else if (sql.startsWith("SELECT id, name, sku")) {
        return { rows: [{ id: "p1", name: "Product", sku: "SKU", quantity: state.quantity, unit_price: "10", warehouse_location: null }] };
      } else if (sql.includes("INSERT INTO sales")) {
        state.sales++;
      } else if (sql.includes("INSERT INTO sale_items")) {
        return { rows: [] };
      } else if (sql.includes("UPDATE products")) {
        state.quantity = params[0];
        return { rowCount: 1 };
      } else if (sql.includes("INSERT INTO stock_movements")) {
        const columns = sql.match(/INSERT INTO stock_movements\s*\(([\s\S]*?)\)/)[1]
          .split(",").map((column) => column.trim());
        for (const column of columns) {
          if (!movementColumns.has(column)) throw new Error(`Unknown stock movement column: ${column}`);
        }
        if (failMovement) throw new Error("Movement insert failed");
        state.movements.push({ sql, params });
      }
      return { rows: [] };
    },
    release() {
      this.released = true;
    },
  };
}

async function checkout(client, items = [{ product_id: "p1", quantity: 2 }]) {
  const app = express();
  app.use(express.json());
  app.locals.pool = { connect: async () => client };
  app.use("/api/pos", posRoutes);
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/pos/checkout`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items,
        customer_name: "Customer",
        amount_paid: 20,
      }),
    });
    return { status: response.status, body: await response.json() };
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

test("checkout rejects an archived variant from a stale cart", async () => {
  const client = createClient();
  const query = client.query.bind(client);
  client.query = async (sql, params) => {
    if (sql.includes("FROM product_variants pv")) {
      return {
        rows: sql.includes("pv.archived_at IS NULL")
          ? []
          : [{ product_name: "Product", quantity: 5, unit_price: 10, status: "active" }],
      };
    }
    return query(sql, params);
  };
  const response = await checkout(client, [{ product_id: "p1", variant_id: "v1", quantity: 1 }]);
  assert.equal(response.status, 400);
  assert.match(response.body.message, /Variant v1 was not found/);
  assert.equal(client.state.sales, 0);
});

test("checkout records a schema-compatible outbound sale movement", async () => {
  const client = createClient();
  const response = await checkout(client);
  assert.equal(response.status, 201);
  assert.equal(client.state.quantity, 3);
  assert.equal(client.state.sales, 1);
  assert.equal(client.state.movements.length, 1);
  const { sql, params } = client.state.movements[0];
  assert.match(sql, /'outbound'/);
  assert.match(sql, /'sale'/);
  assert.equal(params[3], -2);
  assert.equal(params[4], response.body.sale.receipt_number);
  assert.equal(params[6], "Customer");
  assert.equal(params[7], 10);
  assert.equal(client.released, true);
});

test("checkout rolls back the sale and stock if the movement insert fails", async () => {
  const client = createClient({ failMovement: true });
  const response = await checkout(client);
  assert.equal(response.status, 400);
  assert.equal(response.body.message, "Movement insert failed");
  assert.equal(client.state.quantity, 5);
  assert.equal(client.state.sales, 0);
  assert.equal(client.state.movements.length, 0);
  assert.equal(client.released, true);
});
