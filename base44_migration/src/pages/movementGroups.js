import { format } from "date-fns";

export function getReferenceGroupDetails(movements) {
  const dates = new Set();
  const suppliers = new Set();
  const customers = new Set();

  for (const movement of movements) {
    if (movement.created_date) {
      const date = new Date(movement.created_date);
      if (!Number.isNaN(date.getTime())) dates.add(format(date, "dd MMM yyyy"));
    }
    if (typeof movement.supplier_name === "string" && movement.supplier_name.trim()) {
      suppliers.add(movement.supplier_name.trim());
    }
    if (typeof movement.customer_name === "string" && movement.customer_name.trim()) {
      customers.add(movement.customer_name.trim());
    }
  }

  return {
    dates: [...dates],
    suppliers: [...suppliers],
    customers: [...customers],
  };
}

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
