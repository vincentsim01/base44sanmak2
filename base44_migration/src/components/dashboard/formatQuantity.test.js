import { strict as assert } from "node:assert";
import { test } from "node:test";
import { formatQuantity } from "./formatQuantity.js";

test("formats quantities with at most three decimal places", () => {
  const decimal = (1.1).toLocaleString().replace(/\d/g, "");
  assert.equal(formatQuantity(1 / 3), `0${decimal}333`);
  assert.equal(formatQuantity("12.34567"), `12${decimal}346`);
  assert.equal(formatQuantity(0.1 + 0.2), `0${decimal}3`);
  assert.equal(formatQuantity(-5), "-5");
});
