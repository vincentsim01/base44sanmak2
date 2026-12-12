import { strict as assert } from "node:assert";
import { test } from "node:test";
import { getAmountFilterError, getCustomMovementDateRange, getMovementDateRange, getMovementPartyNames, matchesMovementAmount, matchesMovementDate, matchesMovementParty } from "./movementFilters.js";
import { getMovementSpend } from "./movementValue.js";

const movementAt = (year, month, day, hour = 0) => ({
  created_date: new Date(year, month - 1, day, hour).toISOString(),
});

test("party options and filters use recorded names, including unlinked movements", () => {
  const movements = [
    { customer_name: " Alice ", supplier_name: "Vendor" },
    { customer_name: "Alice", supplier_name: null },
    { customer_name: "Bob", supplier_name: "Other" },
    { customer_name: " ", supplier_name: undefined },
  ];
  assert.deepEqual(getMovementPartyNames(movements, "customer_name"), ["Alice", "Bob"]);
  assert.deepEqual(getMovementPartyNames(movements, "supplier_name"), ["Other", "Vendor"]);
  assert.equal(matchesMovementParty(movements[0], "customer_name", "Alice"), true);
  assert.equal(matchesMovementParty(movements[1], "supplier_name", "Vendor"), false);
  assert.equal(matchesMovementParty(movements[2], "customer_name", "Alice"), false);
  assert.equal(matchesMovementParty(movements[3], "customer_name", ""), true);
  assert.deepEqual(movements.filter((movement) =>
    matchesMovementParty(movement, "customer_name", "Alice") &&
    matchesMovementParty(movement, "supplier_name", "Vendor")
  ), [movements[0]]);
});

test("date, ISO week, month and year include their local boundaries only", () => {
  const cases = [
    ["date", "2026-03-05", movementAt(2026, 3, 5), movementAt(2026, 3, 6)],
    ["week", "2026-W01", movementAt(2025, 12, 29), movementAt(2026, 1, 5)],
    ["month", "2026-02", movementAt(2026, 2, 1), movementAt(2026, 3, 1)],
    ["year", "2026", movementAt(2026, 1, 1), movementAt(2027, 1, 1)],
  ];
  for (const [period, value, inside, outside] of cases) {
    const range = getMovementDateRange(period, value);
    assert.equal(matchesMovementDate(inside, range), true);
    assert.equal(matchesMovementDate(outside, range), false);
    assert.equal(matchesMovementDate({ created_date: new Date(range.start.getTime() - 1).toISOString() }, range), false);
  }
  assert.equal(getMovementDateRange("week", "2026-W54"), null);
  assert.equal(getMovementDateRange("date", "2026-02-30"), null);
  assert.ok(getMovementDateRange("year", "1"));
  assert.equal(getMovementDateRange("year", "0"), null);
});

test("year to date includes today but excludes future days and invalid dates", () => {
  const range = getMovementDateRange("ytd", "", new Date(2026, 5, 10, 12));
  assert.equal(matchesMovementDate(movementAt(2026, 1, 1), range), true);
  assert.equal(matchesMovementDate(movementAt(2026, 6, 10, 23), range), true);
  assert.equal(matchesMovementDate(movementAt(2026, 6, 11), range), false);
  assert.equal(matchesMovementDate({ created_date: "invalid" }, range), false);
  assert.equal(matchesMovementDate({}, getMovementDateRange("all", "")), true);
});

test("custom range includes both entire local dates and rejects invalid ranges", () => {
  const range = getCustomMovementDateRange("2026-03-07", "2026-03-09");
  assert.equal(matchesMovementDate(movementAt(2026, 3, 7), range), true);
  assert.equal(matchesMovementDate(movementAt(2026, 3, 9, 23), range), true);
  assert.equal(matchesMovementDate(movementAt(2026, 3, 6, 23), range), false);
  assert.equal(matchesMovementDate(movementAt(2026, 3, 10), range), false);
  const singleDay = getCustomMovementDateRange("2026-03-08", "2026-03-08");
  assert.equal(matchesMovementDate(movementAt(2026, 3, 8, 23), singleDay), true);
  assert.equal(matchesMovementDate(movementAt(2026, 3, 9), singleDay), false);
  assert.equal(getCustomMovementDateRange("2026-03-09", "2026-03-07"), null);
  assert.equal(getCustomMovementDateRange("", "2026-03-07"), null);
  assert.equal(getCustomMovementDateRange("2026-03-07", "2026-02-30"), null);
  assert.equal(matchesMovementDate(movementAt(2026, 3, 7), null), false);
});

test("amount filters use per-movement IDR values and exclude missing prices", () => {
  const inbound = { type: "inbound", unit_price: 6.8, quantity: 2 };
  const sale = { type: "outbound", purpose: "sale", sale_price: 10000, purchase_price: 4000, quantity: -2 };
  assert.equal(getMovementSpend(inbound), 34000);
  assert.equal(getMovementSpend(sale), 8000);
  assert.equal(matchesMovementAmount(inbound, "spend", "34000", "34000"), true);
  assert.equal(matchesMovementAmount(sale, "received", "20000", "20000"), true);
  assert.equal(matchesMovementAmount(sale, "spend", "8001", ""), false);
  assert.equal(matchesMovementAmount({ type: "inbound", quantity: 1 }, "received", "", ""), false);
  assert.equal(matchesMovementAmount({ type: "inbound", purchase_price: 0, quantity: 1 }, "spend", "0", "0"), true);
  assert.equal(matchesMovementAmount({ type: "inbound", unit_price: 10, quantity: null }, "spend", "", ""), false);
  assert.equal(matchesMovementAmount({}, "all", "", ""), true);
});

test("invalid amount ranges do not match movements", () => {
  assert.ok(getAmountFilterError("20", "10"));
  assert.ok(getAmountFilterError("-1", ""));
  assert.ok(getAmountFilterError("bad", ""));
  assert.equal(matchesMovementAmount({ type: "inbound", purchase_price: 10, quantity: 1 }, "spend", "20", "10"), false);
});
