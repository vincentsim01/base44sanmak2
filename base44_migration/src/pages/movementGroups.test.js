import { strict as assert } from "node:assert";
import { test } from "node:test";
import { groupMovements } from "./movementGroups.js";

test("groups matching references regardless of movement source or notes", () => {
  const movements = [
    { id: "a", reference: "POS-123", notes: "POS Sale" },
    { id: "single", reference: "other" },
    { id: "b", reference: " PO-123 " },
    { id: "c", reference: "POS-123", notes: "Edited" },
    { id: "d", reference: "PO-123" },
  ];
  const groups = groupMovements(movements);
  assert.deepEqual(groups.map((group) => group.kind), ["reference", "movement", "reference"]);
  assert.deepEqual(groups[0].movements.map((movement) => movement.id), ["a", "c"]);
  assert.equal(groups[1].movement.id, "single");
  assert.deepEqual(groups[2].movements.map((movement) => movement.id), ["b", "d"]);
});

test("keeps missing and blank references as individual movements", () => {
  const groups = groupMovements([
    { id: "a", reference: "" },
    { id: "b", reference: "  " },
    { id: "c", reference: null },
    { id: "d" },
  ]);
  assert.deepEqual(groups.map((group) => group.movement.id), ["a", "b", "c", "d"]);
});
