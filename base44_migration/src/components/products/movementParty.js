export async function resolveMovementParty(selection, name, parties, entity, label) {
  if (selection === "none") return null;

  if (selection === "new") {
    const trimmedName = name.trim();
    if (!trimmedName) throw new Error(`Please enter a ${label} name.`);
    return entity.create({ name: trimmedName });
  }

  const party = parties.find((record) => `existing:${record.id}` === selection);
  if (!party) {
    throw new Error(`Selected ${label} is no longer available. Please select another.`);
  }
  return party;
}
