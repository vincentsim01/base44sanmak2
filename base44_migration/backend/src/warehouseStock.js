import { randomUUID } from "node:crypto";

export const MAIN_WAREHOUSE_ID = "warehouse-main";

export const warehouseStockJson = `
  COALESCE((
    SELECT json_agg(
      json_build_object(
        'warehouse_id', pi.warehouse_id,
        'warehouse_name', w.name,
        'quantity', pi.quantity
      )
      ORDER BY (pi.warehouse_id = '${MAIN_WAREHOUSE_ID}') DESC, w.name
    )
    FROM product_inventory pi
    JOIN warehouses w ON w.id = pi.warehouse_id
    WHERE pi.variant_id = pv.id AND pi.quantity > 0
  ), '[]'::json)
`;

function fail(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

export async function resolveWarehouse(client, warehouseId) {
  const id = String(warehouseId || MAIN_WAREHOUSE_ID).trim();
  const result = await client.query(
    "SELECT id, name, is_active FROM warehouses WHERE id = $1",
    [id]
  );
  const warehouse = result.rows[0];
  if (!warehouse) throw fail("Warehouse not found", 404);
  if (!warehouse.is_active) throw fail(`${warehouse.name} is not active`);
  return { id: warehouse.id, name: warehouse.name };
}

// Moves stock in or out of one warehouse for a variant.
export async function changeWarehouseStock(client, { productId, variantId, warehouse, delta }) {
  if (delta > 0) {
    await client.query(
      `INSERT INTO product_inventory (id, product_id, variant_id, warehouse_id, quantity)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (variant_id, warehouse_id)
       DO UPDATE SET quantity = product_inventory.quantity + EXCLUDED.quantity,
                     updated_date = NOW()`,
      [`inventory-${randomUUID()}`, productId, variantId, warehouse.id, delta]
    );
    return;
  }

  const updated = await client.query(
    `UPDATE product_inventory
     SET quantity = quantity + $3, updated_date = NOW()
     WHERE variant_id = $1 AND warehouse_id = $2 AND quantity + $3 >= 0
     RETURNING quantity`,
    [variantId, warehouse.id, delta]
  );
  if (updated.rows.length) return;

  const current = await client.query(
    "SELECT quantity FROM product_inventory WHERE variant_id = $1 AND warehouse_id = $2",
    [variantId, warehouse.id]
  );
  const available = Number(current.rows[0]?.quantity || 0);
  throw fail(`Insufficient stock in ${warehouse.name}. Available: ${available}`);
}

export async function updateWarehouseQuantities(client, productId, variantId, changes) {
  if (!Array.isArray(changes)) throw fail("Warehouse quantities must be an array");

  const seen = new Set();
  for (const change of changes) {
    if (!change || typeof change.warehouse_id !== "string" || !change.warehouse_id.trim() ||
        !Number.isInteger(change.quantity) || change.quantity < 0 || change.quantity > 2147483647 ||
        !Number.isInteger(change.previous_quantity) || change.previous_quantity < 0 ||
        change.previous_quantity > 2147483647 || seen.has(change.warehouse_id)) {
      throw fail("Invalid or duplicate warehouse quantity");
    }
    seen.add(change.warehouse_id);
  }

  for (const change of [...changes].sort((a, b) => a.warehouse_id.localeCompare(b.warehouse_id))) {
    const warehouse = await client.query("SELECT id FROM warehouses WHERE id = $1", [change.warehouse_id]);
    if (!warehouse.rows.length) throw fail("Warehouse not found", 404);
    const existing = await client.query(
      "SELECT quantity FROM product_inventory WHERE variant_id = $1 AND warehouse_id = $2 FOR UPDATE",
      [variantId, change.warehouse_id]
    );
    if (Number(existing.rows[0]?.quantity ?? 0) !== change.previous_quantity) {
      throw fail("Warehouse stock changed while editing. Reload the product and try again.", 409);
    }
    await client.query(
      `INSERT INTO product_inventory (id, product_id, variant_id, warehouse_id, quantity)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (variant_id, warehouse_id)
       DO UPDATE SET quantity = EXCLUDED.quantity, updated_date = NOW()`,
      [`inventory-${randomUUID()}`, productId, variantId, change.warehouse_id, change.quantity]
    );
  }
  await client.query(
    `UPDATE product_variants SET quantity = (
       SELECT COALESCE(SUM(quantity), 0)::int FROM product_inventory WHERE variant_id = $1
     ), updated_date = NOW() WHERE id = $1 AND product_id = $2`,
    [variantId, productId]
  );
}

// Makes warehouse totals match the variant quantity. Differences go to the
// main warehouse first, then are taken from other warehouses if needed.
export async function reconcileVariantInventory(client, variantId) {
  const variantResult = await client.query(
    "SELECT id, product_id, quantity FROM product_variants WHERE id = $1",
    [variantId]
  );
  const variant = variantResult.rows[0];
  if (!variant) return;

  const rows = (await client.query(
    `SELECT id, warehouse_id, quantity FROM product_inventory
     WHERE variant_id = $1
     ORDER BY (warehouse_id = $2) DESC, warehouse_id
     FOR UPDATE`,
    [variantId, MAIN_WAREHOUSE_ID]
  )).rows;

  let difference = Number(variant.quantity || 0) -
    rows.reduce((sum, row) => sum + Number(row.quantity), 0);
  if (difference === 0) return;

  if (difference > 0) {
    await changeWarehouseStock(client, {
      productId: variant.product_id,
      variantId,
      warehouse: { id: MAIN_WAREHOUSE_ID },
      delta: difference,
    });
    return;
  }

  for (const row of rows) {
    if (difference === 0) break;
    const take = Math.min(Number(row.quantity), -difference);
    if (take <= 0) continue;
    await client.query(
      "UPDATE product_inventory SET quantity = quantity - $2, updated_date = NOW() WHERE id = $1",
      [row.id, take]
    );
    difference += take;
  }
}

export async function reconcileProductInventory(client, productId) {
  const variants = await client.query(
    "SELECT id FROM product_variants WHERE product_id = $1",
    [productId]
  );
  for (const variant of variants.rows) {
    await reconcileVariantInventory(client, variant.id);
  }
}

export async function ensureWarehouseSchema(pool) {
  await pool.query(
    `INSERT INTO warehouses (id, name) VALUES ($1, 'Main Warehouse')
     ON CONFLICT DO NOTHING`,
    [MAIN_WAREHOUSE_ID]
  );
  await pool.query(
    `ALTER TABLE stock_movements
       ADD COLUMN IF NOT EXISTS warehouse_id text,
       ADD COLUMN IF NOT EXISTS warehouse_name text`
  );
  await pool.query(
    `INSERT INTO product_inventory (id, product_id, variant_id, warehouse_id, quantity)
     SELECT 'inventory-' || pv.id, pv.product_id, pv.id, $1, pv.quantity
     FROM product_variants pv
     WHERE pv.quantity > 0
       AND NOT EXISTS (SELECT 1 FROM product_inventory pi WHERE pi.variant_id = pv.id)
     ON CONFLICT DO NOTHING`,
    [MAIN_WAREHOUSE_ID]
  );
}
