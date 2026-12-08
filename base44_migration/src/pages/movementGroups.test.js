import { strict as assert } from "node:assert";
import { test } from "node:test";
import { groupMovements } from "./movementGroups.js";

const pos = (id, reference) => ({
  id,
  reference,
  notes: `POS Sale - ${reference}`,
});

test("groups POS items by receipt while retaining receipt order", () => {
  const first = "POS-123456789-ABCDEF";
  const second = "POS-987654321-123456";
  const groups = groupMovements([
    pos("a", first),
    { id: "product", reference: "PO-123" },
    pos("b", second),
    pos("c", first),
  ]);
  assert.deepEqual(groups.map((group) => group.kind), ["pos", "movement", "pos"]);
  assert.deepEqual(groups[0].movements.map((movement) => movement.id), ["a", "c"]);
  assert.equal(groups[1].movement.id, "product");
  assert.equal(groups[2].reference, second);
});

test("does not group ordinary movements even when their references match", () => {
  const reference = "POS-123456789-ABCDEF";
  const groups = groupMovements([
    pos("pos", reference),
    { id: "product1", reference, notes: "Product stock out" },
    { id: "product2", reference, notes: "Product stock out" },
    { id: "other", reference: "INV-1", notes: "POS Sale - INV-1" },
  ]);
  assert.deepEqual(groups.map((group) => group.kind), ["pos", "movement", "movement", "movement"]);
});
