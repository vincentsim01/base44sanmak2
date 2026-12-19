const editableFields = [
  'reference',
  'notes',
  'supplier_id',
  'supplier_name',
  'customer_id',
  'customer_name',
  'unit_price',
  'purpose',
  'destination',
  'sale_price',
  'purchase_price',
  'admin_fee_percent',
];

const numericFields = ['unit_price', 'sale_price', 'purchase_price', 'admin_fee_percent'];
const purposes = ['sale', 'discard', 'return', 'transfer', 'other'];

const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

function invalid(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function numericValue(value, label) {
  if (
    (typeof value !== 'string' && typeof value !== 'number') ||
    !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(
      String(value).trim()
    ) ||
    !Number.isFinite(Number(value))
  ) {
    throw invalid(`${label} must be a valid number`);
  }

  return String(value).trim();
}

function signedQuantity(type, value) {
  if (!['inbound', 'outbound', 'adjustment'].includes(type)) {
    throw invalid('Invalid movement type');
  }

  const quantity = numericValue(value, 'Quantity');

  if (Number(quantity) === 0) {
    throw invalid('Quantity must not be zero');
  }

  if (type === 'adjustment') {
    return quantity;
  }

  const magnitude = quantity.replace(/^[+-]/, '');

  return type === 'outbound' ? `-${magnitude}` : magnitude;
}

/**
 * This file currently supports only legacy products
 * that do not have variant-level warehouse inventory.
 *
 * Variant movements must be handled by a separate
 * warehouse-aware implementation.
 */
async function assertLegacyMovementSafe(client, movement, productId) {
  if (movement.variant_id) {
    throw invalid(
      'This movement belongs to a product variant. Editing or reversing variant movements is temporarily disabled to protect warehouse stock.',
      409
    );
  }

  if (movement.warehouse_id) {
    throw invalid(
      'This movement is linked to a warehouse. Editing or reversing it is temporarily disabled until warehouse-aware movement editing is implemented.',
      409
    );
  }

  const result = await client.query(
    `SELECT COUNT(*)::int AS total
     FROM product_variants
     WHERE product_id = $1
       AND archived_at IS NULL
       AND COALESCE(status, 'active') <> 'deleted'`,
    [productId]
  );

  if (result.rows[0].total > 0) {
    throw invalid(
      'This product has variants. Editing or reversing its parent-level movement is disabled to protect variant and warehouse stock.',
      409
    );
  }
}

async function adjustProductStock(client, product, oldEffect, newEffect) {
  const comparison = await client.query(
    `SELECT $1::numeric = $2::numeric AS unchanged`,
    [oldEffect, newEffect]
  );

  if (comparison.rows[0].unchanged) {
    return;
  }

  const updated = await client.query(
    `UPDATE products
     SET quantity = quantity - $2::numeric + $3::numeric,
         status = CASE
           WHEN quantity - $2::numeric + $3::numeric <= 0
             AND status = 'active'
             THEN 'out_of_stock'
           WHEN quantity - $2::numeric + $3::numeric > 0
             AND status = 'out_of_stock'
             THEN 'active'
           ELSE status
         END,
         updated_date = NOW()
     WHERE id = $1
       AND quantity - $2::numeric + $3::numeric >= 0
     RETURNING id`,
    [product.id, oldEffect, newEffect]
  );

  if (!updated.rows.length) {
    throw invalid(`Insufficient stock for ${product.name}`);
  }
}

export async function updateStockMovement(client, id, updates) {
  if (!updates || typeof updates !== 'object' || Array.isArray(updates)) {
    throw invalid('Movement data is required');
  }

  await client.query('BEGIN');

  try {
    const result = await client.query(
      `SELECT *
       FROM stock_movements
       WHERE id = $1
       FOR UPDATE`,
      [id]
    );

    if (!result.rows.length) {
      throw invalid('Stock movement not found', 404);
    }

    const current = result.rows[0];

    if (current.deleted_variant_id) {
      throw invalid('Movements for deleted variants cannot be edited.', 409);
    }

    const productId = has(updates, 'product_id')
      ? updates.product_id
      : current.product_id;

    const type = has(updates, 'type') ? updates.type : current.type;

    if (typeof productId !== 'string' || !productId.trim()) {
      throw invalid('Product is required');
    }

    if (!['inbound', 'outbound', 'adjustment'].includes(type)) {
      throw invalid('Invalid movement type');
    }

    if (
      has(updates, 'quantity') &&
      type !== 'adjustment' &&
      Number(numericValue(updates.quantity, 'Quantity')) <= 0
    ) {
      throw invalid('Stock In and Stock Out quantities must be positive');
    }

    // Protect the current and destination products.
    await assertLegacyMovementSafe(client, current, current.product_id);

    const destinationMovement = {
      ...current,
      variant_id: null,
      warehouse_id: null,
    };

    await assertLegacyMovementSafe(client, destinationMovement, productId);

    const oldQuantity = signedQuantity(current.type, current.quantity);

    const quantity = signedQuantity(
      type,
      has(updates, 'quantity') ? updates.quantity : current.quantity
    );

    const data = {};

    for (const field of editableFields) {
      if (!has(updates, field)) continue;

      const value = updates[field];

      if (numericFields.includes(field)) {
        data[field] =
          value === null || value === '' ? null : numericValue(value, field);

        if (data[field] !== null && Number(data[field]) < 0) {
          throw invalid(`${field} cannot be negative`);
        }
      } else {
        if (value !== null && typeof value !== 'string') {
          throw invalid(`${field} must be text`);
        }

        data[field] = value === '' ? null : value;
      }
    }

    const purpose = has(data, 'purpose') ? data.purpose : current.purpose;

    if (
      purpose !== null &&
      purpose !== undefined &&
      !purposes.includes(purpose)
    ) {
      throw invalid('Invalid purpose');
    }

    const productIds = [...new Set([current.product_id, productId])].sort();

    const products = await client.query(
      `SELECT id, name
       FROM products
       WHERE id = ANY($1::text[])
       ORDER BY id
       FOR UPDATE`,
      [productIds]
    );

    if (products.rows.length !== productIds.length) {
      throw invalid('A movement product no longer exists', 404);
    }

    for (const product of products.rows) {
      const oldEffect = product.id === current.product_id ? oldQuantity : '0';

      const newEffect = product.id === productId ? quantity : '0';

      await adjustProductStock(client, product, oldEffect, newEffect);
    }

    data.product_id = productId;

    data.product_name =
      productId === current.product_id
        ? current.product_name
        : products.rows.find((product) => product.id === productId).name;

    data.type = type;
    data.quantity = quantity;

    const salePrice = has(data, 'sale_price')
      ? data.sale_price
      : current.sale_price;

    const purchasePrice = has(data, 'purchase_price')
      ? data.purchase_price
      : current.purchase_price;

    const columns = Object.keys(data);
    const values = Object.values(data);

    const assignments = columns.map(
      (column, index) => `"${column}" = $${index + 1}`
    );

    if (
      ['quantity', 'purpose', 'sale_price', 'purchase_price'].some((field) =>
        has(updates, field)
      )
    ) {
      if (purpose === 'sale' && salePrice != null && purchasePrice != null) {
        values.push(
          numericValue(salePrice, 'Sale price'),
          numericValue(purchasePrice, 'Purchase price'),
          quantity
        );

        assignments.push(
          `profit = ($${values.length - 2}::numeric - $${values.length - 1}::numeric) * ABS($${values.length}::numeric)`
        );
      } else {
        assignments.push('profit = NULL');
      }
    }

    values.push(id);

    const updatedMovement = await client.query(
      `UPDATE stock_movements
       SET ${assignments.join(', ')},
           updated_date = NOW()
       WHERE id = $${values.length}
       RETURNING *`,
      values
    );

    await client.query('COMMIT');

    return updatedMovement.rows[0];
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

export async function deleteStockMovement(client, id) {
  await client.query('BEGIN');

  try {
    const result = await client.query(
      `SELECT *
       FROM stock_movements
       WHERE id = $1
       FOR UPDATE`,
      [id]
    );

    if (!result.rows.length) {
      throw invalid('Stock movement not found', 404);
    }

    const movement = result.rows[0];

    if (movement.deleted_variant_id) {
      throw invalid('Movements for deleted variants cannot be reversed.', 409);
    }

    await assertLegacyMovementSafe(client, movement, movement.product_id);

    const quantity = signedQuantity(movement.type, movement.quantity);

    const products = await client.query(
      `SELECT id, name
       FROM products
       WHERE id = ANY($1::text[])
       ORDER BY id
       FOR UPDATE`,
      [[movement.product_id]]
    );

    if (!products.rows.length) {
      throw invalid('The movement product no longer exists', 404);
    }

    await adjustProductStock(client, products.rows[0], quantity, '0');

    const deleted = await client.query(
      `DELETE FROM stock_movements
       WHERE id = $1
       RETURNING *`,
      [id]
    );

    if (!deleted.rows.length) {
      throw invalid('Stock movement not found', 404);
    }

    await client.query('COMMIT');

    return deleted.rows[0];
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}
