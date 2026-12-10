import { getReferenceGroupDetails } from "./movementGroups.js";
import { movementTypeLabels } from "./movementExport.js";
import { getMovementUnitPrice } from "./movementValue.js";

export function buildMovementPrintData(movements) {
  const totals = {};
  const rows = movements.map((movement) => {
    const rawQuantity = movement.quantity;
    const quantity = rawQuantity == null || rawQuantity === "" || !Number.isFinite(Number(rawQuantity))
      ? null
      : Number(rawQuantity);
    const price = getMovementUnitPrice(movement);
    const amount = quantity == null || price == null ? null : Math.abs(quantity) * price;
    const type = movementTypeLabels[movement.type] || movement.type || "Unknown";
    const total = totals[type] || { amount: 0, priced: 0, missing: 0 };
    if (amount == null) {
      total.missing++;
    } else {
      total.amount += amount;
      total.priced++;
    }
    totals[type] = total;

    return {
      id: movement.id,
      product: movement.product_name || "Unknown product",
      variant: movement.variant_color || movement.color || "",
      sku: movement.variant_sku || "",
      image: movement.image_url || "",
      type,
      party: movement.type === "in" ? movement.supplier_name || "" : movement.type === "out" ? movement.customer_name || "" : "",
      partyLabel: movement.type === "in" ? "Supplier" : movement.type === "out" ? "Customer" : "",
      destination: movement.destination || "",
      notes: movement.notes || "",
      quantity,
      price,
      amount,
    };
  });

  return { rows, totals, details: getReferenceGroupDetails(movements) };
}
