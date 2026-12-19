export const MARKETPLACES = ["shopee", "lazada", "blibli", "bukalapak", "tokopedia", "zalora", "tiktok"];

// A customer counts as a marketplace when its name mentions one of them (e.g. "Shopee" or "Tokopedia Official").
export function getMarketplace(customerName) {
  const name = String(customerName || "").toLowerCase();
  return MARKETPLACES.find((marketplace) => name.includes(marketplace)) || null;
}

export function parseAdminFeePercent(value) {
  if (value == null || String(value).trim() === "") return null;
  const rate = Number(value);
  return Number.isFinite(rate) && rate >= 0 && rate < 100 ? rate : null;
}

// Price needed so that the amount left after the admin fee equals the base price.
export function applyAdminFee(price, percent) {
  const rate = parseAdminFeePercent(percent);
  return rate ? price / (1 - rate / 100) : price;
}
