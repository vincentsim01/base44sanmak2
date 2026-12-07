import { strict as assert } from "node:assert";
import { test } from "node:test";
import { updateStockMovement } from "./updateStockMovement.js";

function fakeClient(movement, products) {
  const state = { movement: { ...movement }, products: structuredClone(products) };
  let snapshot;
  return {
    state,
    async query(sql, params = []) {
      if (sql === "BEGIN") {
        snapshot = structuredClone(state);
      } else if (sql === "ROLLBACK") {
        Object.assign(state, snapshot);
      } else if (sql === "COMMIT") {
        snapshot = null;
      } else if (sql.startsWith("SELECT * FROM stock_movements")) {
        return { rows: state.movement?.id === params[0] ? [{ ...state.movement }] : [] };
      } else if (sql.startsWith("SELECT id, name FROM products")) {
        return { rows: params[0].filter(id => state.products[id]).map(id => ({ id, name: state.products[id].name })) };
      } else if (sql.startsWith("SELECT $1::numeric")) {
        return { rows: [{ unchanged: Number(params[0]) === Number(params[1]) }] };
      } else if (sql.includes("UPDATE products")) {
        const product = state.products[params[0]];
        const quantity = product.quantity - Number(params[1]) + Number(params[2]);
        if (quantity < 0) return { rows: [] };
        product.quantity = quantity;
        return { rows: [{ id: params[0] }] };
      } else if (sql.startsWith("UPDATE stock_movements")) {
        for (const match of sql.matchAll(/"([^"]+)" = \$(\d+)/g)) {
          state.movement[match[1]] = params[Number(match[2]) - 1];
        }
        const profit = sql.match(/profit = \(\$(\d+)::numeric - \$(\d+)::numeric\) \* ABS\(\$(\d+)::numeric\)/);
        if (profit) {
          state.movement.profit = (Number(params[profit[1] - 1]) - Number(params[profit[2] - 1])) * Math.abs(Number(params[profit[3] - 1]));
        } else if (sql.includes("profit = NULL")) {
          state.movement.profit = null;
        }
        return { rows: [{ ...state.movement }] };
      }
      return { rows: [] };
    },
  };
}

const movement = { id: "m1", product_id: "a", type: "outbound", quantity: "-3", purpose: null };
const products = { a: { name: "A", quantity: 7 }, b: { name: "B", quantity: 5 } };

test("editing quantity and type applies only the difference to stock", async () => {
  const client = fakeClient(movement, products);
  const updated = await updateStockMovement(client, "m1", { type: "inbound", quantity: "2.5" });
  assert.equal(client.state.products.a.quantity, 12.5);
  assert.equal(updated.quantity, "2.5");
  assert.equal(updated.type, "inbound");
});

test("changing product reverses the original movement and applies the new one", async () => {
  const client = fakeClient(movement, products);
  const updated = await updateStockMovement(client, "m1", { product_id: "b", quantity: "2" });
  assert.equal(client.state.products.a.quantity, 10);
  assert.equal(client.state.products.b.quantity, 3);
  assert.equal(updated.product_name, "B");
  assert.equal(updated.quantity, "-2");
});

test("insufficient stock rolls back both product changes", async () => {
  const client = fakeClient(movement, products);
  await assert.rejects(updateStockMovement(client, "m1", { product_id: "b", quantity: "6" }), /Insufficient stock/);
  assert.deepEqual(client.state.products, products);
  assert.equal(client.state.movement.product_id, "a");
});

test("signed adjustments and invalid quantities are handled safely", async () => {
  const client = fakeClient(movement, products);
  const updated = await updateStockMovement(client, "m1", { type: "adjustment", quantity: "-1" });
  assert.equal(client.state.products.a.quantity, 9);
  assert.equal(updated.quantity, "-1");
  await assert.rejects(updateStockMovement(client, "m1", { quantity: "0" }), /Quantity must not be zero/);
  assert.equal(client.state.products.a.quantity, 9);
});

test("editing details without changing stock leaves the product untouched", async () => {
  const client = fakeClient(movement, products);
  let productUpdated = false;
  const query = client.query;
  client.query = async (sql, params) => {
    if (sql.includes("UPDATE products")) productUpdated = true;
    return query(sql, params);
  };
  const updated = await updateStockMovement(client, "m1", { reference: "New reference", quantity: "3.00" });
  assert.equal(productUpdated, false);
  assert.equal(updated.reference, "New reference");
  assert.deepEqual(client.state.products, products);
});

test("updates sale profit when prices change, but preserves it for a details edit", async () => {
  const client = fakeClient({ ...movement, purpose: "sale", sale_price: "20", purchase_price: "10", profit: "30" }, products);
  await updateStockMovement(client, "m1", { reference: "Order" });
  assert.equal(client.state.movement.profit, "30");
  await updateStockMovement(client, "m1", { sale_price: "25" });
  assert.equal(client.state.movement.profit, 45);
});

test("rejects negative stock-in and stock-out quantities", async () => {
  const client = fakeClient(movement, products);
  await assert.rejects(updateStockMovement(client, "m1", { quantity: "-2" }), /quantities must be positive/);
  assert.deepEqual(client.state.products, products);
});
