import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getMonthlyOutTrend,
  getTopOutCustomers,
  getTopOutProducts,
} from './dashboardStats.js';

const now = new Date(2026, 11, 10);
const movements = [
  {
    type: 'out',
    quantity: 5,
    created_date: '2026-12-02T03:00:00',
    product_name: 'A',
    customer_name: 'Ann',
  },
  {
    type: 'out',
    quantity: -3,
    created_date: '2026-11-02T03:00:00',
    product_name: 'B',
    customer_name: 'ann ',
  },
  {
    type: 'in',
    quantity: 100,
    created_date: '2026-12-02T03:00:00',
    product_name: 'A',
  },
  {
    type: 'out',
    quantity: 7,
    created_date: '2025-12-31T03:00:00',
    product_name: 'C',
    customer_name: 'Bob',
  },
  {
    type: 'out',
    quantity: 1,
    created_date: '2026-01-05T03:00:00',
    product_name: 'B',
  },
];

test('monthly trend sums only out units per month', () => {
  const trend = getMonthlyOutTrend(movements, now);
  assert.deepEqual(
    trend.map((m) => m.units),
    [0, 0, 0, 0, 3, 5]
  );
});

test('top products only count out movements in the current year', () => {
  assert.deepEqual(getTopOutProducts(movements, now), [
    { name: 'A', units: 5 },
    { name: 'B', units: 4 },
  ]);
});

test('top customers rank out units and ignore movements without a customer', () => {
  assert.deepEqual(getTopOutCustomers(movements), [
    { name: 'Ann', units: 8 },
    { name: 'Bob', units: 7 },
  ]);
});

test('dashboard charts include backend outbound movements but not inbound or adjustments', () => {
  const recordedMovements = [
    {
      type: 'outbound',
      quantity: -4,
      created_date: '2026-12-02T03:00:00',
      product_name: 'A',
      customer_name: 'Ann',
    },
    {
      type: 'inbound',
      quantity: 10,
      created_date: '2026-12-02T03:00:00',
      product_name: 'A',
      customer_name: 'Ann',
    },
    {
      type: 'adjustment',
      quantity: -2,
      created_date: '2026-12-02T03:00:00',
      product_name: 'A',
      customer_name: 'Ann',
    },
  ];
  assert.equal(getMonthlyOutTrend(recordedMovements, now).at(-1).units, 4);
  assert.deepEqual(getTopOutProducts(recordedMovements, now), [
    { name: 'A', units: 4 },
  ]);
  assert.deepEqual(getTopOutCustomers(recordedMovements), [
    { name: 'Ann', units: 4 },
  ]);
});
