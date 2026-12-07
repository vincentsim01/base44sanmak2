import { strict as assert } from "node:assert";
import { test } from "node:test";
import { formatQuantity, formatTotalItems } from "./formatQuantity.js";

test("formats quantities with at most three decimal places", () => {
  const decimal = (1.1).toLocaleString().replace(/\d/g, "");
  assert.equal(formatQuantity(1 / 3), `0${decimal}333`);
  assert.equal(formatQuantity("12.34567"), `12${decimal}346`);
  assert.equal(formatQuantity(0.1 + 0.2), `0${decimal}3`);
  assert.equal(formatQuantity(-5), "-5");
});

test("limits the total item display to ten digits, excluding separators", () => {
  const options = { maximumFractionDigits: 3 };
  assert.equal(formatTotalItems(1234567890), (1234567890).toLocaleString(undefined, options));
  assert.equal(formatTotalItems(12.345), (12.345).toLocaleString(undefined, options));

  for (const value of [12345678901, 12345678.123, -12345678901]) {
    const full = value.toLocaleString(undefined, options);
    const result = formatTotalItems(value);
    assert.ok(result.endsWith("..."));
    const prefix = result.slice(0, -3);
    assert.ok(full.startsWith(prefix));
    assert.equal([...prefix.matchAll(/\p{Decimal_Number}/gu)].length, 10);
    assert.match(prefix, /\p{Decimal_Number}$/u);
  }
});
