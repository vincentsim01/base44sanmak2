export function formatQuantity(value) {
  return Number(value).toLocaleString(undefined, {
    maximumFractionDigits: 3,
    useGrouping: false,
  });
}

export function formatTotalItems(value) {
  const formatted = Number(value).toLocaleString(undefined, { maximumFractionDigits: 3 });
  const digits = [...formatted.matchAll(/\p{Decimal_Number}/gu)];

  if (digits.length <= 10) return formatted;

  const tenthDigit = digits[9];
  return `${formatted.slice(0, tenthDigit.index + tenthDigit[0].length)}...`;
}
