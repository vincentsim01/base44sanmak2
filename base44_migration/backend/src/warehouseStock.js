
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
  if (!warehouse.is_active) {
    throw fail(`${warehouse.name} is not active`);
  }

  return {
    id: warehouse.id,
    name: warehouse.name,
  };
}

// Moves stock in or out of one warehouse for a variant.
export async function changeWarehouseStock(
  client,
  { productId, variantId, warehouse, delta }
) {
  if (delta > 0) {
    await client.query(
      `INSERT INTO product_inventory
        (id, product_id, variant_id, warehouse_id, quantity)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (variant_id, warehouse_id)
       DO UPDATE SET
         quantity = product_inventory.quantity + EXCLUDED.quantity,
         updated_date = NOW()`,
      [
        `inventory-${randomUUID()}`,
        productId,
        variantId,
        warehouse.id,
        delta,
      ]
    );

    return;
  }

  const updated = await client.query(
    `UPDATE product_inventory
     SET quantity = quantity + $3,
         updated_date = NOW()
     WHERE variant_id = $1
       AND warehouse_id = $2
       AND quantity + $3 >= 0
     RETURNING quantity`,
    [variantId, warehouse.id, delta]
  );

  if (updated.rows.length) return;

  const current = await client.query(
    `SELECT quantity
     FROM product_inventory
     WHERE variant_id = $1 AND warehouse_id = $2`,
    [variantId, warehouse.id]
  );

  const available = Number(current.rows[0]?.quantity || 0);

  throw fail(
    `Insufficient stock in ${warehouse.name}. Available: ${available}`
  );
}

// Updates warehouse quantities and records each change as an adjustment.
// export async function updateWarehouseQuantities(
//   client,
//   productId,
//   variantId,
//   changes,
//   userId
// ) {
//   if (!Array.isArray(changes)) {
//     throw fail("Warehouse quantities must be an array");
//   }

//   if (!userId) {
//     throw fail("User ID is required to record stock adjustments", 401);
//   }

//   const variantResult = await client.query(
//     `SELECT
//        p.name AS product_name,
//        pv.sku,
//        pv.color
//      FROM products p
//      JOIN product_variants pv
//        ON pv.product_id = p.id
//      WHERE p.id = $1 AND pv.id = $2`,
//     [productId, variantId]
//   );

//   if (!variantResult.rows.length) {
//     throw fail("Product variant not found", 404);
//   }

//   const variant = variantResult.rows[0];

//   const seen = new Set();

//   for (const change of changes) {
//     if (
//       !change ||
//       typeof change.warehouse_id !== "string" ||
//       !change.warehouse_id.trim() ||
//       !Number.isInteger(change.quantity) ||
//       change.quantity < 0 ||
//       change.quantity > 2147483647 ||
//       !Number.isInteger(change.previous_quantity) ||
//       change.previous_quantity < 0 ||
//       change.previous_quantity > 2147483647 ||
//       seen.has(change.warehouse_id)
//     ) {
//       throw fail("Invalid or duplicate warehouse quantity");
//     }

//     seen.add(change.warehouse_id);
//   }

//   // Process warehouses in a consistent order.
//   const sortedChanges = [...changes].sort((a, b) =>
//     a.warehouse_id.localeCompare(b.warehouse_id)
//   );

//   for (const change of sortedChanges) {
//     const warehouseResult = await client.query(
//       `SELECT id, name
//        FROM warehouses
//        WHERE id = $1`,
//       [change.warehouse_id]
//     );

//     const warehouse = warehouseResult.rows[0];

//     if (!warehouse) {
//       throw fail("Warehouse not found", 404);
//     }

//     const existing = await client.query(
//       `SELECT quantity
//        FROM product_inventory
//        WHERE variant_id = $1 AND warehouse_id = $2
//        FOR UPDATE`,
//       [variantId, change.warehouse_id]
//     );

//     const currentQuantity = Number(
//       existing.rows[0]?.quantity ?? 0
//     );

//     // Prevent overwriting a stock change made by another user.
//     if (currentQuantity !== change.previous_quantity) {
//       throw fail(
//         "Warehouse stock changed while editing. Reload the product and try again.",
//         409
//       );
//     }

//     const newQuantity = change.quantity;
//     const difference = newQuantity - currentQuantity;

//     // Update the actual warehouse inventory.
//     await client.query(
//       `INSERT INTO product_inventory
//         (id, product_id, variant_id, warehouse_id, quantity)
//        VALUES ($1, $2, $3, $4, $5)
//        ON CONFLICT (variant_id, warehouse_id)
//        DO UPDATE SET
//          quantity = EXCLUDED.quantity,
//          updated_date = NOW()`,
//       [
//         `inventory-${randomUUID()}`,
//         productId,
//         variantId,
//         change.warehouse_id,
//         newQuantity,
//       ]
//     );

//     // Only create a movement when the quantity actually changes.
//     if (difference !== 0) {
//       const direction =
//         difference > 0 ? "increased" : "decreased";

//       const notes =
//         `Manual stock adjustment through Edit Product. ` +
//         `Stock ${direction} from ${currentQuantity} to ${newQuantity}. ` +
//         `Variant: ${variant.color} (${variant.sku}).`;

//       await client.query(
//         `INSERT INTO stock_movements (
//           id,
//           product_id,
//           variant_id,
//           product_name,
//           type,
//           quantity,
//           reference,
//           notes,
//           created_date,
//           updated_date,
//           created_by_id,
//           warehouse_id,
//           warehouse_name
//         )
//         VALUES (
//           $1, $2, $3, $4, 'adjustment', $5,
//           $6, $7, NOW(), NOW(), $8, $9, $10
//         )`,
//         [
//           randomUUID(),
//           productId,
//           variantId,
//           variant.product_name,
//           difference,
//           "PRODUCT EDIT",
//           notes,
//           userId,
//           warehouse.id,
//           warehouse.name,
//         ]
//       );
//     }
//   }

//   // Recalculate the variant total from all warehouse inventories.
//   await client.query(
//     `UPDATE product_variants
//      SET quantity = (
//        SELECT COALESCE(SUM(quantity), 0)::int
//        FROM product_inventory
//        WHERE variant_id = $1
//      ),
//      updated_date = NOW()
//      WHERE id = $1 AND product_id = $2`,
//     [variantId, productId]
//   );
// }


export async function updateWarehouseQuantities(
  client,
  productId,
  variantId,
  changes,
  userId
) {
  if (!Array.isArray(changes)) {
    throw fail("Invalid warehouse changes");
  }

  if (!userId) {
    throw fail("User authentication required", 401);
  }

  const variantResult = await client.query(
    `
    SELECT
      p.name AS product_name,
      pv.sku,
      pv.color
    FROM products p
    JOIN product_variants pv ON pv.product_id = p.id
    WHERE p.id = $1 AND pv.id = $2
    `,
    [productId, variantId]
  );

  if (!variantResult.rows.length) {
    throw fail("Product variant not found", 404);
  }

  const variant = variantResult.rows[0];
  const seenWarehouses = new Set();

  for (const change of changes) {
    const warehouseId = String(change.warehouse_id || "").trim();
    const quantity = Number(change.quantity);
    const previousQuantity = Number(change.previous_quantity);

    if (!warehouseId) {
      throw fail("Warehouse ID is required");
    }

    if (
      !Number.isInteger(quantity) ||
      quantity < 0 ||
      quantity > 2147483647
    ) {
      throw fail("Warehouse quantity must be a valid non-negative integer");
    }

    if (
      !Number.isInteger(previousQuantity) ||
      previousQuantity < 0 ||
      previousQuantity > 2147483647
    ) {
      throw fail("Previous warehouse quantity is invalid");
    }

    if (seenWarehouses.has(warehouseId)) {
      throw fail("Duplicate warehouse in adjustment");
    }

    seenWarehouses.add(warehouseId);
  }

  for (const change of changes) {
    const warehouseId = String(change.warehouse_id).trim();
    const newQuantity = Number(change.quantity);
    const previousQuantity = Number(change.previous_quantity);

    const warehouseResult = await client.query(
      `
      SELECT id, name, is_active
      FROM warehouses
      WHERE id = $1
      `,
      [warehouseId]
    );

    const warehouse = warehouseResult.rows[0];

    if (!warehouse) {
      throw fail("Warehouse not found", 404);
    }

    if (!warehouse.is_active) {
      throw fail(
        `${warehouse.name} is inactive and cannot receive adjustments`
      );
    }

    const inventoryResult = await client.query(
      `
      SELECT quantity
      FROM product_inventory
      WHERE variant_id = $1
        AND warehouse_id = $2
      FOR UPDATE
      `,
      [variantId, warehouseId]
    );

    const currentQuantity = inventoryResult.rows.length
      ? Number(inventoryResult.rows[0].quantity)
      : 0;

    if (currentQuantity !== previousQuantity) {
      throw fail(
        `Stock in ${warehouse.name} has changed. Please reload the product and try again.`,
        409
      );
    }

    const difference = newQuantity - currentQuantity;

    await client.query(
      `
      INSERT INTO product_inventory (
        id,
        product_id,
        variant_id,
        warehouse_id,
        quantity,
        created_date,
        updated_date
      )
      VALUES ($1, $2, $3, $4, $5, NOW(), NOW())
      ON CONFLICT (variant_id, warehouse_id)
      DO UPDATE SET
        quantity = EXCLUDED.quantity,
        updated_date = NOW()
      `,
      [
        randomUUID(),
        productId,
        variantId,
        warehouseId,
        newQuantity,
      ]
    );

    if (difference !== 0) {
      await client.query(
        `
        INSERT INTO stock_movements (
          id,
          product_id,
          variant_id,
          product_name,
          sku,
          type,
          quantity,
          reference,
          notes,
          created_by_id,
          warehouse_id,
          warehouse_name,
          created_date
        )
        VALUES (
          $1, $2, $3, $4, $5,
          'adjustment',
          $6,
          'PRODUCT EDIT',
          $7,
          $8,
          $9,
          $10,
          NOW()
        )
        `,
        [
          randomUUID(),
          productId,
          variantId,
          variant.product_name,
          variant.sku,
          difference,
          `Warehouse stock adjusted from ${currentQuantity} to ${newQuantity}. Variant color: ${variant.color || "N/A"}.`,
          userId,
          warehouseId,
          warehouse.name,
        ]
      );
    }
  }

  await client.query(
    `
    UPDATE product_variants
    SET
      quantity = (
        SELECT COALESCE(SUM(quantity), 0)
        FROM product_inventory
        WHERE variant_id = $1
      ),
      updated_date = NOW()
    WHERE id = $1
      AND product_id = $2
    `,
    [variantId, productId]
  );
}


// Makes warehouse totals match the variant quantity.
// Differences go to the main warehouse first, then are taken
// from other warehouses if needed.
export async function reconcileVariantInventory(client, variantId) {
  const variantResult = await client.query(
    `SELECT id, product_id, quantity
     FROM product_variants
     WHERE id = $1`,
    [variantId]
  );

  const variant = variantResult.rows[0];

  if (!variant) return;

  const rows = (
    await client.query(
      `SELECT id, warehouse_id, quantity
       FROM product_inventory
       WHERE variant_id = $1
       ORDER BY (warehouse_id = $2) DESC, warehouse_id
       FOR UPDATE`,
      [variantId, MAIN_WAREHOUSE_ID]
    )
  ).rows;

  let difference =
    Number(variant.quantity || 0) -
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

    const take = Math.min(
      Number(row.quantity),
      -difference
    );

    if (take <= 0) continue;

    await client.query(
      `UPDATE product_inventory
       SET quantity = quantity - $2,
           updated_date = NOW()
       WHERE id = $1`,
      [row.id, take]
    );

    difference += take;
  }
}

export async function reconcileProductInventory(client, productId) {
  const variants = await client.query(
    `SELECT id
     FROM product_variants
     WHERE product_id = $1`,
    [productId]
  );

  for (const variant of variants.rows) {
    await reconcileVariantInventory(client, variant.id);
  }
}

export async function ensureWarehouseSchema(pool) {
  await pool.query(
    `INSERT INTO warehouses (id, name)
     VALUES ($1, 'Main Warehouse')
     ON CONFLICT DO NOTHING`,
    [MAIN_WAREHOUSE_ID]
  );

  await pool.query(
    `ALTER TABLE stock_movements
       ADD COLUMN IF NOT EXISTS warehouse_id text,
       ADD COLUMN IF NOT EXISTS warehouse_name text`
  );

  await pool.query(
    `INSERT INTO product_inventory
      (id, product_id, variant_id, warehouse_id, quantity)
     SELECT
       'inventory-' || pv.id,
       pv.product_id,
       pv.id,
       $1,
       pv.quantity
     FROM product_variants pv
     WHERE pv.quantity > 0
       AND NOT EXISTS (
         SELECT 1
         FROM product_inventory pi
         WHERE pi.variant_id = pv.id
       )
     ON CONFLICT DO NOTHING`,
    [MAIN_WAREHOUSE_ID]
  );
}
