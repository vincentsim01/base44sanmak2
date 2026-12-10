import assert from "node:assert/strict";
import test from "node:test";
import { buildProductImageLookup, getMovementImage } from "./productImages.js";

const lookup = buildProductImageLookup([
  { id: 1, image_url: "p1.jpg", variants: [{ id: 10, image_url: "v10.jpg" }, { id: 11 }] },
  { id: 2, variants: [{ id: 20, image_url: "v20.jpg" }] },
  { id: 3, variants: [] },
]);

test("uses the variant photo, then the product photo", () => {
  assert.equal(getMovementImage({ product_id: 1, variant_id: 10 }, lookup), "v10.jpg");
  assert.equal(getMovementImage({ product_id: 1, variant_id: "11" }, lookup), "p1.jpg");
  assert.equal(getMovementImage({ product_id: 2 }, lookup), "v20.jpg");
});

test("returns an empty string when there is no photo", () => {
  assert.equal(getMovementImage({ product_id: 3 }, lookup), "");
  assert.equal(getMovementImage({}, lookup), "");
});
