
import { convertFromStored } from "../lib/currency.js";

export function getMovementValue(movement) {
  if (movement.type === "inbound") {
    const price =
      movement.unit_price ??
      movement.purchase_price;

    const quantity = Math.abs(Number(movement.quantity) || 0);

    if (
      price == null ||
      price === "" ||
      !Number.isFinite(Number(price))
    ) {
      return { kind: "received", amount: null };
    }

    const amount = quantity * Number(price);

    return {
      kind: "received",
      amount: convertFromStored(amount, "IDR"),
    };
  }

  if (
    movement.type === "outbound" &&
    movement.purpose === "sale"
  ) {
    const price =
      movement.sale_price ??
      movement.unit_price;

    const quantity = Math.abs(Number(movement.quantity) || 0);

    if (
      price == null ||
      price === "" ||
      !Number.isFinite(Number(price))
    ) {
      return { kind: "sold", amount: null };
    }

    return {
      kind: "sold",
      amount: quantity * Number(price),
    };
  }

  return null;
}

export function summarizeMovementValues(movements) {
  const totals = {};

  for (const movement of movements) {
    const value = getMovementValue(movement);

    if (!value) continue;

    const total = totals[value.kind] || {
      amount: 0,
      priced: 0,
      missing: 0,
    };

    if (value.amount == null) {
      total.missing++;
    } else {
      total.amount += value.amount;
      total.priced++;
    }

    totals[value.kind] = total;
  }

  return totals;
}
