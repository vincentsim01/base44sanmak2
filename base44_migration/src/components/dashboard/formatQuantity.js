export function formatQuantity(value) {
  return Number(value).toLocaleString(undefined, {
    maximumFractionDigits: 3,
    useGrouping: false,
  });
}
