import { strict as assert } from "node:assert";
import { test } from "node:test";
import { updateWarehouseQuantities } from "./warehouseStock.js";

function clientWithStock(initial) {
  const stock = new Map(Object.entries(initial));
  const calls = [];
  return {
    stock,
    calls,
    async query(sql, params) {
      calls.push({ sql, params });
      if (sql.startsWith("SELECT id FROM warehouses")) {
        return { rows: params[0] === "missing" ? [] : [{ id: params[0] }] };
      }
      if (sql.startsWith("SELECT quantity FROM product_inventory")) {
        return { rows: stock.has(params[1]) ? [{ quantity: stock.get(params[1]) }] : [] };
      }
      if (sql.includes("INSERT INTO product_inventory")) {
        stock.set(params[3], params[4]);
      }
      return { rows: [] };
    },
  };
}

test("warehouse edits update only specified warehouses and recompute variant total", async () => {
  const client = clientWithStock({ main: 5, other: 3 });
  await updateWarehouseQuantities(client, "p", "v", [
    { warehouse_id: "main", previous_quantity: 5, quantity: 0 },
    { warehouse_id: "new", previous_quantity: 0, quantity: 4 },
  ]);
  assert.deepEqual(Object.fromEntries(client.stock), { main: 0, other: 3, new: 4 });
  assert.ok(client.calls.some(({ sql }) => sql.includes("SUM(quantity)")));
});

test("stale warehouse quantities are rejected before overwriting stock", async () => {
  const client = clientWithStock({ main: 6 });
  await assert.rejects(
    updateWarehouseQuantities(client, "p", "v", [
      { warehouse_id: "main", previous_quantity: 5, quantity: 3 },
    ]),
    (error) => error.status === 409
  );
  assert.equal(client.stock.get("main"), 6);
});

test("invalid, duplicate, and unknown warehouses are rejected", async () => {
  const client = clientWithStock({});
  for (const changes of [
    [{ warehouse_id: "main", previous_quantity: 0, quantity: -1 }],
    [{ warehouse_id: "main", previous_quantity: 0, quantity: 1.5 }],
    [
      { warehouse_id: "main", previous_quantity: 0, quantity: 1 },
      { warehouse_id: "main", previous_quantity: 0, quantity: 2 },
    ],
    [{ warehouse_id: "missing", previous_quantity: 0, quantity: 1 }],
  ]) {
    await assert.rejects(updateWarehouseQuantities(client, "p", "v", changes));
  }
  assert.equal(client.stock.size, 0);
});
