import { format } from "date-fns";
import { getMovementSpend, getMovementUnitPrice, getMovementValue } from "./movementValue.js";

export const movementTypeLabels = {
  inbound: "Stock In",
  outbound: "Stock Out",
  adjustment: "Adjustment",
};

export const movementPurposeLabels = {
  sale: "Sale",
  discard: "Discard",
  return: "Return",
  transfer: "Transfer",
  other: "Other",
};

export function buildMovementExportRows(movements) {
  return movements.map((movement) => {
    const date = movement.created_date ? new Date(movement.created_date) : null;
    const quantity = movement.quantity;
    return {
      Product: movement.product_name || "",
      Variant: movement.variant_color || movement.color || "",
      SKU: movement.variant_sku || "",
      Movement: movementTypeLabels[movement.type] || movement.type || "",
      Quantity: quantity != null && quantity !== "" && Number.isFinite(Number(quantity))
        ? Number(quantity)
        : "",
      "Price / unit (IDR)": getMovementUnitPrice(movement),
      "Total Spend (IDR)": getMovementSpend(movement),
      "Total Received / Sold (IDR)": getMovementValue(movement)?.amount ?? null,
      Purpose: movementPurposeLabels[movement.purpose] || movement.purpose || "",
      "Supplier / Vendor": movement.supplier_name || "",
      Customer: movement.customer_name || "",
      Destination: movement.destination || "",
      Reference: movement.reference || "",
      Date: date && !Number.isNaN(date.getTime()) ? format(date, "yyyy-MM-dd") : "",
      Notes: movement.notes || "",
    };
  });
}
