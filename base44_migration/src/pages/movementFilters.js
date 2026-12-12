import { addDays, addMonths, addWeeks, addYears, format, isValid, parseISO, startOfDay, startOfYear } from "date-fns";
import { getMovementSpend, getMovementValue } from "./movementValue.js";

export function getMovementPartyNames(movements, field) {
  return [...new Set(movements
    .map((movement) => typeof movement[field] === "string" ? movement[field].trim() : "")
    .filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

export function matchesMovementParty(movement, field, selectedName) {
  return !selectedName ||
    (typeof movement[field] === "string" && movement[field].trim() === selectedName);
}

export function getMovementDateRange(period, value, now = new Date()) {
  if (period === "all") return { start: null, end: null };
  if (period === "ytd") {
    return { start: startOfYear(now), end: addDays(startOfDay(now), 1) };
  }

  const formats = {
    date: [/^\d{4}-\d{2}-\d{2}$/, "yyyy-MM-dd", addDays],
    week: [/^\d{4}-W\d{2}$/, "RRRR-'W'II", addWeeks],
    month: [/^\d{4}-\d{2}$/, "yyyy-MM", addMonths],
    year: [/^\d{4}$/, "yyyy", addYears],
  };
  const config = formats[period];
  if (period === "year" && /^\d{1,4}$/.test(value) && Number(value) > 0) {
    value = value.padStart(4, "0");
  }
  if (!config || !config[0].test(value) || (period === "year" && value === "0000")) return null;

  const start = parseISO(period === "week" ? `${value}-1` : value);
  if (!isValid(start) || format(start, config[1]) !== value) return null;
  return { start, end: config[2](start, 1) };
}

export function getCustomMovementDateRange(startValue, endValue) {
  const start = getMovementDateRange("date", startValue);
  const end = getMovementDateRange("date", endValue);
  if (!start || !end || start.start > end.start) return null;
  return { start: start.start, end: end.end };
}

export function matchesMovementDate(movement, range) {
  if (!range) return false;
  if (!range.start) return true;
  if (!movement.created_date) return false;
  const date = new Date(movement.created_date);
  return isValid(date) && date >= range.start && date < range.end;
}

export function getAmountFilterError(min, max) {
  const invalid = (value) => value !== "" &&
    (!Number.isFinite(Number(value)) || Number(value) < 0);
  if (invalid(min) || invalid(max)) return "Enter valid non-negative amounts.";
  if (min !== "" && max !== "" && Number(min) > Number(max)) {
    return "Minimum amount cannot exceed maximum amount.";
  }
  return "";
}

export function matchesMovementAmount(movement, metric, min, max) {
  if (metric === "all") return true;
  if (getAmountFilterError(min, max)) return false;
  const amount = metric === "spend"
    ? getMovementSpend(movement)
    : getMovementValue(movement)?.amount;
  return amount != null &&
    (min === "" || amount >= Number(min)) &&
    (max === "" || amount <= Number(max));
}
