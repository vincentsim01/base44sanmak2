import { convertFromStored } from "../lib/currency.js";

export function getMovementValue(movement) {
  const kind = movement.type === "inbound"
    ? "received"
    : movement.type === "outbound" && movement.purpose === "sale"
      ? "sold"
      : null;
  if (!kind) return null;

  const price = kind === "received" ? movement.unit_price : movement.sale_price;
  const quantity = movement.quantity;
  if (price == null || price === "" || !Number.isFinite(Number(price))) return { kind, amount: null };
  if (quantity == null || quantity === "" || !Number.isFinite(Number(quantity))) return { kind, amount: null };

  const amount = Math.abs(Number(quantity)) * Number(price);
  return { kind, amount: kind === "received" ? convertFromStored(amount, "IDR") : amount };
}

export function summarizeMovementValues(movements) {
  const totals = {};
  for (const movement of movements) {
    const value = getMovementValue(movement);
    if (!value) continue;
    const total = totals[value.kind] || { amount: 0, priced: 0, missing: 0 };
    if (value.amount == null) total.missing++;
    else {
      total.amount += value.amount;
      total.priced++;
    }
    totals[value.kind] = total;
  }
  return totals;
}
