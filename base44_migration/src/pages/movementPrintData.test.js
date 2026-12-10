import { strict as assert } from "node:assert";
import { test } from "node:test";
import { buildMovementPrintData } from "./movementPrintData.js";

test("prints distinct stock in and out totals using the displayed unit prices", () => {
  const result = buildMovementPrintData([
    { id: "in", type: "inbound", product_name: "Socks", quantity: 2, unit_price: 6.8, supplier_name: "Supplier" },
    { id: "out", type: "outbound", product_name: "Socks", quantity: -3, sale_price: 10000, purchase_price: 5000, customer_name: "Customer" },
    { id: "missing", type: "outbound", product_name: "Other", quantity: -1 },
    { id: "free", type: "outbound", product_name: "Free", quantity: -2, sale_price: 0 },
  ]);
  assert.deepEqual(result.rows.map(({ type, quantity, price, amount }) => ({ type, quantity, price, amount })), [
    { type: "Stock In", quantity: 2, price: 17000, amount: 34000 },
    { type: "Stock Out", quantity: -3, price: 10000, amount: 30000 },
    { type: "Stock Out", quantity: -1, price: null, amount: null },
    { type: "Stock Out", quantity: -2, price: 0, amount: 0 },
  ]);
  assert.deepEqual(result.totals, {
    "Stock In": { amount: 34000, priced: 1, missing: 0 },
    "Stock Out": { amount: 30000, priced: 2, missing: 1 },
  });
  assert.deepEqual(result.details.suppliers, ["Supplier"]);
  assert.deepEqual(result.details.customers, ["Customer"]);
});

test("missing quantity leaves the printed total unavailable", () => {
  const result = buildMovementPrintData([{ type: "inbound", purchase_price: 100, quantity: null }]);
  assert.equal(result.rows[0].amount, null);
  assert.deepEqual(result.totals["Stock In"], { amount: 0, priced: 0, missing: 1 });
});
