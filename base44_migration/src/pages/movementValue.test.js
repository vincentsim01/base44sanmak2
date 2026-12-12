import { strict as assert } from "node:assert";
import { test } from "node:test";
import { getMovementValue, summarizeMovementValues, summarizeSoldItems } from "./movementValue.js";

test("calculates received cost in IDR and sale value from signed quantities", () => {
  assert.equal(getMovementValue({ type: "inbound", unit_price: "6.8", quantity: "2" }).amount, 34000);
  assert.deepEqual(getMovementValue({ type: "outbound", purpose: "sale", sale_price: "15000", quantity: "-3" }), { kind: "sold", amount: 45000 });
  assert.deepEqual(getMovementValue({ type: "outbound", purpose: "sale", sale_price: 0, quantity: -2 }), { kind: "sold", amount: 0 });
});

test("does not treat non-sales, missing prices or missing quantities as sold values", () => {
  assert.equal(getMovementValue({ type: "outbound", purpose: "discard", sale_price: 5, quantity: -2 }), null);
  assert.equal(getMovementValue({ type: "adjustment", sale_price: 5, quantity: 2 }), null);
  assert.deepEqual(getMovementValue({ type: "outbound", purpose: "sale", purchase_price: 10, quantity: -2 }), { kind: "sold", amount: null });
  assert.deepEqual(getMovementValue({ type: "inbound", unit_price: 5, quantity: null }), { kind: "received", amount: null });
});

test("summarizes received and sold separately and identifies missing prices", () => {
  const totals = summarizeMovementValues([
    { type: "inbound", unit_price: 6.8, quantity: 1 },
    { type: "outbound", purpose: "sale", sale_price: 10, quantity: -2 },
    { type: "outbound", purpose: "sale", quantity: -1 },
    { type: "outbound", purpose: "transfer", quantity: -3 },
  ]);
  assert.deepEqual(totals, {
    received: { amount: 17000, priced: 1, missing: 0 },
    sold: { amount: 20, priced: 1, missing: 1 },
  });
});

test("counts quantities sold even without prices, excluding non-sales and reporting unavailable quantities", () => {
  const movements = [
    { type: "outbound", purpose: "sale", quantity: "-3" },
    { type: "outbound", purpose: "sale", quantity: 2, sale_price: 0 },
    { type: "outbound", purpose: "sale", quantity: null },
    { type: "outbound", purpose: "sale", quantity: "invalid" },
    { type: "outbound", purpose: "discard", quantity: -10 },
    { type: "inbound", purpose: "sale", quantity: 10 },
  ];
  assert.deepEqual(summarizeSoldItems(movements), { quantity: 5, counted: 2, missing: 2 });
  assert.deepEqual(summarizeSoldItems(movements.slice(1, 2)), { quantity: 2, counted: 1, missing: 0 });
  assert.deepEqual(summarizeSoldItems([]), { quantity: 0, counted: 0, missing: 0 });
});

test("uses recorded purchase cost in IDR when the supplier price is absent", () => {
  assert.deepEqual(getMovementValue({ type: "inbound", purchase_price: "12000", quantity: 2 }), { kind: "received", amount: 24000 });
  assert.deepEqual(getMovementValue({ type: "inbound", unit_price: "", purchase_price: 0, quantity: 2 }), { kind: "received", amount: 0 });
});

test("does not calculate totals for invalid or missing quantities", () => {
  assert.deepEqual(getMovementValue({ type: "inbound", unit_price: 2, quantity: "invalid" }), { kind: "received", amount: null });
  assert.deepEqual(getMovementValue({ type: "outbound", purpose: "sale", sale_price: 5, quantity: "" }), { kind: "sold", amount: null });
});
