import { format, startOfMonth, subMonths } from 'date-fns';

function getOutMovements(movements) {
  return movements.filter((movement) => {
    const quantity = Math.abs(Number(movement.quantity));
    return (
      (movement.type === 'outbound' || movement.type === 'out') &&
      Number.isFinite(quantity) &&
      quantity > 0 &&
      movement.created_date &&
      !Number.isNaN(new Date(movement.created_date).getTime())
    );
  });
}

export function getMonthlyOutTrend(
  movements,
  now = new Date(),
  monthCount = 6
) {
  const months = Array.from({ length: monthCount }, (_, i) => {
    const start = startOfMonth(subMonths(now, monthCount - 1 - i));
    return {
      key: format(start, 'yyyy-MM'),
      month: format(start, 'MMM'),
      units: 0,
    };
  });

  getOutMovements(movements).forEach((movement) => {
    const key = format(new Date(movement.created_date), 'yyyy-MM');
    const bucket = months.find((month) => month.key === key);
    if (bucket) bucket.units += Math.abs(Number(movement.quantity));
  });

  return months;
}

function rank(movements, getKey, getName, limit) {
  const totals = new Map();
  getOutMovements(movements).forEach((movement) => {
    const key = getKey(movement);
    if (!key) return;
    const entry = totals.get(key) || { name: getName(movement), units: 0 };
    entry.units += Math.abs(Number(movement.quantity));
    totals.set(key, entry);
  });
  return [...totals.values()].sort((a, b) => b.units - a.units).slice(0, limit);
}

export function getTopOutProducts(movements, now = new Date(), limit = 5) {
  const year = now.getFullYear();
  const inYear = getOutMovements(movements).filter(
    (movement) => new Date(movement.created_date).getFullYear() === year
  );
  return rank(
    inYear,
    (movement) => movement.product_id || movement.product_name,
    (movement) => movement.product_name || 'Unknown product',
    limit
  );
}

export function getTopOutCustomers(movements, limit = 5) {
  return rank(
    movements,
    (movement) =>
      movement.customer_id ||
      (movement.customer_name || '').trim().toLowerCase(),
    (movement) => (movement.customer_name || '').trim() || 'Unknown customer',
    limit
  );
}
