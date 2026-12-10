import { strict as assert } from "node:assert";
import { test } from "node:test";
import { getReferenceGroupDetails, groupMovements } from "./movementGroups.js";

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

test("summarizes distinct dates, suppliers and customers from matching movements", () => {
  const firstDay = new Date(2026, 2, 5, 10).toISOString();
  const sameDay = new Date(2026, 2, 5, 14).toISOString();
  const nextDay = new Date(2026, 2, 6, 10).toISOString();
  const movements = [
    { created_date: firstDay, supplier_name: " Supplier A ", customer_name: "Customer A" },
    { created_date: sameDay, supplier_name: "Supplier A", customer_name: "Customer B" },
    { created_date: nextDay, supplier_name: "Supplier B", customer_name: "" },
    { created_date: "invalid", supplier_name: null },
  ];
  assert.deepEqual(getReferenceGroupDetails(movements), {
    dates: ["05 Mar 2026", "06 Mar 2026"],
    suppliers: ["Supplier A", "Supplier B"],
    customers: ["Customer A", "Customer B"],
  });
  assert.deepEqual(getReferenceGroupDetails(movements.slice(1, 2)), {
    dates: ["05 Mar 2026"],
    suppliers: ["Supplier A"],
    customers: ["Customer B"],
  });
  assert.deepEqual(getReferenceGroupDetails([{}]), { dates: [], suppliers: [], customers: [] });
});
