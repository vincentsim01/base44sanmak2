import { parseAdminFeePercent } from "../lib/marketplaces.js";
import { getMovementSpend, getMovementValue } from "./movementValue.js";

const isNumber = (value) =>
  value != null && String(value).trim() !== "" && Number.isFinite(Number(value));

const isBlank = (value) => value == null || String(value).trim() === "";

function saleCost(movement) {
  if (!isNumber(movement.purchase_price) || !isNumber(movement.quantity)) return null;
  return Math.abs(Number(movement.quantity)) * Number(movement.purchase_price);
}

function productKey(movement) {
  return movement.product_id || `name:${(movement.product_name || "Unknown product").toLowerCase()}`;
}

export function getSales(movements) {
  return movements.filter((m) => m.type === "outbound" && m.purpose === "sale");
}

// Marketplace admin fee is stored per movement and treated as an additional cost.
function adminFee(movement, revenue) {
  const rate = parseAdminFeePercent(movement.admin_fee_percent);
  return rate ? revenue * (rate / 100) : 0;
}

export function summarizeSales(movements) {
  const summary = { sales: 0, adminFees: 0, cost: 0, profit: 0, orders: 0, units: 0, unpriced: 0, noCost: 0 };
  const references = new Set();

  for (const movement of getSales(movements)) {
    const revenue = getMovementValue(movement)?.amount;
    if (revenue == null) {
      summary.unpriced++;
      continue;
    }
    const cost = saleCost(movement);
    const fee = adminFee(movement, revenue);
    summary.sales += revenue;
    summary.adminFees += fee;
    summary.units += Math.abs(Number(movement.quantity));
    if (cost == null) {
      summary.noCost++;
    } else {
      summary.cost += cost;
      summary.profit += revenue - fee - cost;
    }
    references.add(movement.reference || `movement:${movement.id}`);
  }

  summary.orders = references.size;
  return summary;
}

export function rankProducts(movements) {
  const products = new Map();

  for (const movement of getSales(movements)) {
    const revenue = getMovementValue(movement)?.amount;
    if (revenue == null) continue;
    const key = productKey(movement);
    const entry = products.get(key) || {
      name: movement.product_name || "Unknown product",
      units: 0,
      revenue: 0,
      profit: 0,
    };
    const cost = saleCost(movement);
    entry.units += Math.abs(Number(movement.quantity));
    entry.revenue += revenue;
    if (cost != null) entry.profit += revenue - adminFee(movement, revenue) - cost;
    products.set(key, entry);
  }

  return [...products.values()];
}

export function bestProducts(ranked, limit = Infinity) {
  return [...ranked].sort((a, b) => b.units - a.units || b.revenue - a.revenue).slice(0, limit);
}

// Worst performers include active products with no sales in the period.
export function worstProducts(ranked, products = [], limit = Infinity) {
  const sold = new Set(ranked.map((entry) => entry.name.toLowerCase()));
  const unsold = products
    .filter((product) => product.status !== "inactive" && product.name && !sold.has(product.name.toLowerCase()))
    .map((product) => ({ name: product.name, units: 0, revenue: 0, profit: 0 }));
  return [...ranked, ...unsold]
    .sort((a, b) => a.units - b.units || a.revenue - b.revenue)
    .slice(0, limit);
}

export function bestCustomers(movements, limit = Infinity) {
  const customers = new Map();

  for (const movement of getSales(movements)) {
    const name = (movement.customer_name || "").trim();
    const revenue = getMovementValue(movement)?.amount;
    if (!name || revenue == null) continue;
    const entry = customers.get(name.toLowerCase()) || { name, orders: new Set(), units: 0, revenue: 0 };
    entry.orders.add(movement.reference || `movement:${movement.id}`);
    entry.units += Math.abs(Number(movement.quantity));
    entry.revenue += revenue;
    customers.set(name.toLowerCase(), entry);
  }

  return [...customers.values()]
    .map((entry) => ({ ...entry, orders: entry.orders.size }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, limit);
}

export function frequentSuppliers(movements) {
  const suppliers = new Map();

  for (const movement of movements) {
    const name = (movement.supplier_name || "").trim();
    if (movement.type !== "inbound" || !name) continue;
    const entry = suppliers.get(name.toLowerCase()) || { name, orders: new Set(), units: 0, spend: 0 };
    entry.orders.add(movement.reference || `movement:${movement.id}`);
    if (isNumber(movement.quantity)) entry.units += Math.abs(Number(movement.quantity));
    entry.spend += getMovementSpend(movement) ?? 0;
    suppliers.set(name.toLowerCase(), entry);
  }

  return [...suppliers.values()]
    .map((entry) => ({ ...entry, orders: entry.orders.size }))
    .sort((a, b) => b.orders - a.orders || b.spend - a.spend);
}

function productQuantity(product) {
  if (isNumber(product.quantity)) return Number(product.quantity);
  return (product.variants || []).reduce((sum, v) => sum + (isNumber(v.quantity) ? Number(v.quantity) : 0), 0);
}

export function lowStockProducts(products) {
  return products
    .filter((product) => product.status !== "inactive")
    .map((product) => ({
      name: product.name || "Unnamed product",
      quantity: productQuantity(product),
      min: isNumber(product.min_stock_level) ? Number(product.min_stock_level) : 0,
    }))
    .filter((entry) => entry.quantity <= entry.min)
    .sort((a, b) => a.quantity - b.quantity);
}

export function productsMissingDetails(products) {
  return products
    .map((product) => {
      const missing = [];
      if (isBlank(product.name)) missing.push("name");
      if (isBlank(product.brand)) missing.push("brand");
      if (isBlank(product.category) || product.category === "other") missing.push("category");
      const variants = product.variants || [];
      if (variants.length === 0) {
        missing.push("variants");
      } else {
        if (variants.some((v) => isBlank(v.sku))) missing.push("SKU");
        if (variants.some((v) => !isNumber(v.unit_price) || Number(v.unit_price) <= 0)) missing.push("price");
        if (variants.some((v) => isBlank(v.supplier))) missing.push("supplier");
        if (variants.some((v) => isBlank(v.image_url)) && isBlank(product.image_url)) missing.push("photo");
      }
      return { name: product.name || "Unnamed product", missing: [...new Set(missing)] };
    })
    .filter((entry) => entry.missing.length > 0);
}

export function buildReport({ movements, products, periodLabel }) {
  const ranked = rankProducts(movements);
  return {
    periodLabel,
    summary: summarizeSales(movements),
    best: bestProducts(ranked),
    worst: worstProducts(ranked, products),
    customers: bestCustomers(movements),
    suppliers: frequentSuppliers(movements),
    lowStock: lowStockProducts(products),
    missing: productsMissingDetails(products),
  };
}

export function buildReportSheets(report) {
  const { summary } = report;
  return [
    {
      name: "Summary",
      rows: [
        { Metric: "Period", Value: report.periodLabel },
        { Metric: "Total sales (IDR)", Value: summary.sales },
        { Metric: "Marketplace admin fees (IDR)", Value: summary.adminFees },
        { Metric: "Cost of goods sold (IDR)", Value: summary.cost },
        { Metric: "Profit (IDR)", Value: summary.profit },
        { Metric: "Orders", Value: summary.orders },
        { Metric: "Units sold", Value: summary.units },
        { Metric: "Sales without a price", Value: summary.unpriced },
        { Metric: "Sales without a cost (excluded from profit)", Value: summary.noCost },
      ],
    },
    {
      name: "Best sellers",
      rows: report.best.map((p) => ({ Product: p.name, Units: p.units, "Sales (IDR)": p.revenue, "Profit (IDR)": p.profit })),
    },
    {
      name: "Worst performers",
      rows: report.worst.map((p) => ({ Product: p.name, Units: p.units, "Sales (IDR)": p.revenue, "Profit (IDR)": p.profit })),
    },
    {
      name: "Best customers",
      rows: report.customers.map((c) => ({ Customer: c.name, Orders: c.orders, Units: c.units, "Sales (IDR)": c.revenue })),
    },
    {
      name: "Frequent suppliers",
      rows: report.suppliers.map((s) => ({ Supplier: s.name, Orders: s.orders, Units: s.units, "Spend (IDR)": s.spend })),
    },
    {
      name: "Needs top up",
      rows: report.lowStock.map((p) => ({ Product: p.name, "In stock": p.quantity, "Minimum level": p.min })),
    },
    {
      name: "Missing details",
      rows: report.missing.map((p) => ({ Product: p.name, "Missing": p.missing.join(", ") })),
    },
  ];
}
