export function groupMovements(movements) {
  const groups = [];
  const receipts = new Map();

  for (const movement of movements) {
    const reference = movement.reference;
    const isPosMovement = typeof reference === "string" &&
      /^POS-\d+-[0-9A-F]{6}$/.test(reference) &&
      movement.notes === `POS Sale - ${reference}`;

    if (!isPosMovement) {
      groups.push({ kind: "movement", movement });
      continue;
    }

    let group = receipts.get(reference);
    if (!group) {
      group = { kind: "pos", reference, movements: [] };
      receipts.set(reference, group);
      groups.push(group);
    }
    group.movements.push(movement);
  }

  return groups;
}
