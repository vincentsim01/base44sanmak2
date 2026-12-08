export function groupMovements(movements) {
  const groups = [];
  const references = new Map();

  for (const movement of movements) {
    const reference = typeof movement.reference === "string"
      ? movement.reference.trim()
      : "";

    if (!reference) {
      groups.push({ kind: "movement", movement });
      continue;
    }

    let group = references.get(reference);
    if (!group) {
      group = { kind: "reference", reference, movements: [] };
      references.set(reference, group);
      groups.push(group);
    }
    group.movements.push(movement);
  }

  return groups.map((group) =>
    group.kind === "reference" && group.movements.length === 1
      ? { kind: "movement", movement: group.movements[0] }
      : group
  );
}
