
import { convertFromStored } from "../lib/currency.js";

export function getMovementUnitPrice(movement) {
  const fields = movement.type === "inbound"
    ? ["unit_price", "purchase_price", "sale_price"]
    : ["sale_price", "unit_price", "purchase_price"];
  const field = fields.find((key) =>
    movement[key] != null && movement[key] !== "" && Number.isFinite(Number(movement[key]))
  );
  if (!field) return null;
  const price = Number(movement[field]);
  return field === "unit_price" && movement.type === "inbound"
    ? convertFromStored(price, "IDR")
    : price;
}

export function getMovementSpend(movement) {
  const usesStoredPrice =
    movement.type === "inbound" &&
    movement.unit_price != null &&
    movement.unit_price !== "" &&
    Number.isFinite(Number(movement.unit_price));
  const price = usesStoredPrice ? movement.unit_price : movement.purchase_price;
  const quantity = movement.quantity;

  if (
    price == null || price === "" || !Number.isFinite(Number(price)) ||
    quantity == null || quantity === "" || !Number.isFinite(Number(quantity))
  ) {
    return null;
  }

  const amount = Math.abs(Number(quantity)) * Number(price);
  return usesStoredPrice ? convertFromStored(amount, "IDR") : amount;
}

export function getMovementValue(movement) {
  const quantity =
    movement.quantity == null || movement.quantity === ""
      ? null
      : Number(movement.quantity);

  if (movement.type === "inbound") {
    const hasUnitPrice =
      movement.unit_price != null && movement.unit_price !== "";
    const price = hasUnitPrice
      ? movement.unit_price
      : movement.purchase_price;

    if (
      price == null ||
      price === "" ||
      !Number.isFinite(Number(price)) ||
      quantity == null ||
      !Number.isFinite(quantity)
    ) {
      return { kind: "received", amount: null };
    }

    const amount = Math.abs(quantity) * Number(price);

    return {
      kind: "received",
      amount: hasUnitPrice
        ? convertFromStored(amount, "IDR")
        : amount,
    };
  }

  if (
    movement.type === "outbound" &&
    movement.purpose === "sale"
  ) {
    const price =
      movement.sale_price != null && movement.sale_price !== ""
        ? movement.sale_price
        : movement.unit_price;

    if (
      price == null ||
      price === "" ||
      !Number.isFinite(Number(price)) ||
      quantity == null ||
      !Number.isFinite(quantity)
    ) {
      return { kind: "sold", amount: null };
    }

    return {
      kind: "sold",
      amount: Math.abs(quantity) * Number(price),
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

export function summarizeSoldItems(movements) {
  const total = { quantity: 0, counted: 0, missing: 0 };

  for (const movement of movements) {
    if (movement.type !== "outbound" || movement.purpose !== "sale") continue;
    const quantity = movement.quantity;
    if (quantity == null || String(quantity).trim() === "" || !Number.isFinite(Number(quantity))) {
      total.missing++;
    } else {
      total.quantity += Math.abs(Number(quantity));
      total.counted++;
    }
  }

  return total;
}
