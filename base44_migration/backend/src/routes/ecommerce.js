import express from 'express';
import { randomUUID } from 'node:crypto';

import {
  ONLINE_SHOP_WAREHOUSE_ID,
  resolveWarehouse,
  changeWarehouseStock,
} from '../warehouseStock.js';

import { requireAdmin } from '../middleware/auth.js';

const router = express.Router();

const RESERVATION_MINUTES = 30;

// --------------------------------------------------
// HELPER: GENERATE ORDER NUMBER
// --------------------------------------------------

const generateOrderNumber = () => {
  const date = new Date();
  const datePart = date.toISOString().slice(0, 10).replace(/-/g, '');
  const randomPart = Math.floor(100000 + Math.random() * 900000);

  return `SAN-${datePart}-${randomPart}`;
};

// --------------------------------------------------
// CHECKOUT
// POST /api/ecommerce/checkout
// --------------------------------------------------

router.post('/checkout', async (req, res) => {
  const pool = req.app.locals.pool;
  const client = await pool.connect();

  let transactionStarted = false;

  try {
    if (!req.user?.id) {
      return res.status(401).json({
        message: 'Please log in before checkout',
      });
    }

    const {
      customer_name,
      customer_email,
      customer_phone,
      customer_company,
      shipping_address,
      shipping_notes,
      courier_code,
      courier_service_code,
      discount = 0,
      items,
    } = req.body;

    if (
      !customer_name ||
      !customer_email ||
      !customer_phone ||
      !shipping_address ||
      !shipping_address.postal_code ||
      !courier_code ||
      !courier_service_code ||
      !Array.isArray(items) ||
      items.length === 0
    ) {
      return res.status(400).json({
        message:
          'Please complete your checkout information and select a courier.',
      });
    }

    const destinationPostalCode = String(shipping_address.postal_code).trim();

    if (!/^\d{5}$/.test(destinationPostalCode)) {
      return res.status(400).json({
        message: 'Invalid destination postal code.',
      });
    }

    if (!process.env.BITESHIP_API_KEY || !process.env.ORIGIN_POSTAL_CODE) {
      return res.status(500).json({
        message: 'Shipping service is not configured.',
      });
    }

    const discountAmount = Number(discount);

    if (!Number.isFinite(discountAmount) || discountAmount < 0) {
      return res.status(400).json({
        message: 'Invalid discount.',
      });
    }

    // Consolidate duplicate variant + warehouse combinations.
    const itemMap = new Map();

    for (const item of items) {
      const variantId = item.variant_id;
      const warehouseId = item.warehouse_id || ONLINE_SHOP_WAREHOUSE_ID;
      const quantity = Number(item.quantity);

      if (!variantId || !Number.isInteger(quantity) || quantity <= 0) {
        return res.status(400).json({
          message: 'Invalid product variant or quantity.',
        });
      }

      const key = `${variantId}:${warehouseId}`;

      if (!itemMap.has(key)) {
        itemMap.set(key, {
          variant_id: variantId,
          warehouse_id: warehouseId,
          quantity: 0,
        });
      }

      itemMap.get(key).quantity += quantity;
    }

    const checkoutItems = Array.from(itemMap.values());

    await client.query('BEGIN');
    transactionStarted = true;

    let subtotal = 0;
    const preparedItems = [];

    for (const item of checkoutItems) {
      // Lock variant and retrieve authoritative product information.
      const variantResult = await client.query(
        `
        SELECT
          pv.id,
          pv.product_id,
          pv.sku,
          pv.color,
          pv.quantity,
          pv.shipping_weight_grams,
          COALESCE(pv.unit_price, p.unit_price, 0) AS unit_price,
          p.name AS product_name
        FROM product_variants pv
        JOIN products p ON p.id = pv.product_id
        WHERE pv.id = $1
          AND pv.archived_at IS NULL
        FOR UPDATE OF pv
        `,
        [item.variant_id]
      );

      if (variantResult.rows.length === 0) {
        throw new Error(`Product variant ${item.variant_id} was not found.`);
      }

      const variant = variantResult.rows[0];

      const warehouse = await resolveWarehouse(client, item.warehouse_id);

      // Lock warehouse inventory row.
      const inventoryResult = await client.query(
        `
        SELECT quantity
        FROM product_inventory
        WHERE variant_id = $1
          AND warehouse_id = $2
        FOR UPDATE
        `,
        [variant.id, warehouse.id]
      );

      const physicalQuantity = inventoryResult.rows.length
        ? Number(inventoryResult.rows[0].quantity)
        : 0;

      // Count active reservations that have not expired.
      const reservationResult = await client.query(
        `
        SELECT COALESCE(SUM(quantity), 0) AS reserved_quantity
        FROM ecommerce_reservations
        WHERE variant_id = $1
          AND warehouse_id = $2
          AND reservation_status = 'active'
          AND expires_at > NOW()
        `,
        [variant.id, warehouse.id]
      );

      const reservedQuantity = Number(
        reservationResult.rows[0].reserved_quantity
      );

      const availableQuantity = physicalQuantity - reservedQuantity;

      if (item.quantity > availableQuantity) {
        throw new Error(
          `Insufficient stock for ${variant.product_name} (${variant.color || variant.sku}). Available: ${Math.max(
            availableQuantity,
            0
          )}`
        );
      }

      const unitPrice = Number(variant.unit_price);
      const weight = Number(variant.shipping_weight_grams);

      if (!Number.isFinite(unitPrice) || unitPrice < 0) {
        throw new Error(`Invalid price for ${variant.product_name}.`);
      }

      if (!Number.isFinite(weight) || weight <= 0) {
        throw new Error(
          `Shipping weight is missing for ${variant.product_name} (${variant.color || variant.sku}).`
        );
      }

      const lineTotal = unitPrice * item.quantity;

      subtotal += lineTotal;

      preparedItems.push({
        product_id: variant.product_id,
        variant_id: variant.id,
        product_name: variant.product_name,
        sku: variant.sku,
        color: variant.color,
        quantity: item.quantity,
        unit_price: unitPrice,
        line_total: lineTotal,
        weight,
        warehouse_id: warehouse.id,
      });
    }

    if (discountAmount > subtotal) {
      throw new Error('Discount cannot exceed the subtotal.');
    }

    // Verify the selected courier and shipping fee with Biteship.
    // The browser-supplied shipping_cost is deliberately ignored.
    const biteshipResponse = await fetch(
      'https://api.biteship.com/v1/rates/couriers',
      {
        method: 'POST',
        headers: {
          Authorization: process.env.BITESHIP_API_KEY,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          origin_postal_code: Number(process.env.ORIGIN_POSTAL_CODE),
          destination_postal_code: Number(destinationPostalCode),
          couriers: 'jne,sicepat,jnt,anteraja,tiki,pos',
          items: preparedItems.map((item) => ({
            name: item.product_name,
            description: item.color || item.sku || item.product_name,
            value: Math.round(item.unit_price),
            weight: Math.ceil(item.weight),
            quantity: item.quantity,
          })),
        }),
      }
    );

    const biteshipData = await biteshipResponse.json();

    if (!biteshipResponse.ok) {
      console.error('Biteship checkout verification error:', biteshipData);

      throw new Error(
        biteshipData.error ||
          biteshipData.message ||
          'Unable to verify shipping rate with Biteship.'
      );
    }

    const selectedRate = (biteshipData.pricing || []).find(
      (rate) =>
        String(rate.courier_code).toLowerCase() ===
          String(courier_code).toLowerCase() &&
        String(rate.courier_service_code).toLowerCase() ===
          String(courier_service_code).toLowerCase()
    );

    if (!selectedRate) {
      throw new Error(
        'The selected courier service is no longer available. Please calculate shipping again.'
      );
    }

    const shippingAmount = Number(selectedRate.price);

    if (!Number.isFinite(shippingAmount) || shippingAmount < 0) {
      throw new Error('Invalid shipping price returned by Biteship.');
    }

    const total = subtotal + shippingAmount - discountAmount;

    const orderId = randomUUID();
    const orderNumber = generateOrderNumber();
    const primaryWarehouse = preparedItems[0];

    // Save order and verified courier information.
    await client.query(
      `
      INSERT INTO ecommerce_orders (
        id,
        order_number,
        customer_user_id,
        customer_name,
        customer_email,
        customer_phone,
        customer_company,
        order_status,
        payment_status,
        subtotal,
        shipping_cost,
        discount,
        total_amount,
        currency,
        shipping_address,
        shipping_provider,
        courier_company,
        courier_type,
        shipping_quote,
        warehouse_id,
        reservation_expires_at,
        notes,
        created_date,
        updated_date
      )
      VALUES (
        $1, $2, $3, $4, $5, $6, $7,
        'pending',
        'pending',
        $8, $9, $10, $11,
        'IDR',
        $12, $13, $14, $15, $16,
        $17,
        NOW() + INTERVAL '${RESERVATION_MINUTES} minutes',
        $18,
        NOW(),
        NOW()
      )
      `,
      [
        orderId,
        orderNumber,
        req.user.id,
        customer_name,
        customer_email,
        customer_phone,
        customer_company || null,
        subtotal,
        shippingAmount,
        discountAmount,
        total,
        JSON.stringify(shipping_address),
        'biteship',
        selectedRate.courier_code,
        selectedRate.courier_service_code,
        JSON.stringify(selectedRate),
        primaryWarehouse.warehouse_id,
        shipping_notes || null,
      ]
    );

    // Create order items and stock reservations.
    for (const item of preparedItems) {
      await client.query(
        `
        INSERT INTO ecommerce_order_items (
          id,
          order_id,
          product_id,
          variant_id,
          product_name,
          sku,
          color,
          quantity,
          unit_price,
          line_total,
          created_date
        )
        VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW()
        )
        `,
        [
          randomUUID(),
          orderId,
          item.product_id,
          item.variant_id,
          item.product_name,
          item.sku,
          item.color,
          item.quantity,
          item.unit_price,
          item.line_total,
        ]
      );

      await client.query(
        `
        INSERT INTO ecommerce_reservations (
          id,
          order_id,
          product_id,
          variant_id,
          warehouse_id,
          quantity,
          reservation_status,
          expires_at,
          created_date,
          updated_date
        )
        VALUES (
          $1, $2, $3, $4, $5, $6,
          'active',
          NOW() + INTERVAL '${RESERVATION_MINUTES} minutes',
          NOW(),
          NOW()
        )
        `,
        [
          randomUUID(),
          orderId,
          item.product_id,
          item.variant_id,
          item.warehouse_id,
          item.quantity,
        ]
      );
    }

    await client.query('COMMIT');
    transactionStarted = false;

    return res.status(201).json({
      success: true,
      message: 'Order created successfully',
      order: {
        id: orderId,
        order_number: orderNumber,
        order_status: 'pending',
        payment_status: 'pending',
        subtotal,
        shipping_cost: shippingAmount,
        shipping_provider: 'biteship',
        courier_company: selectedRate.courier_code,
        courier_type: selectedRate.courier_service_code,
        courier_name: selectedRate.courier_name,
        courier_service_name: selectedRate.courier_service_name,
        shipping_duration: selectedRate.duration,
        discount: discountAmount,
        total,
        currency: 'IDR',
        reservation_minutes: RESERVATION_MINUTES,
      },
    });
  } catch (error) {
    if (transactionStarted) {
      await client.query('ROLLBACK');
    }

    console.error('Ecommerce checkout error:', error);

    return res.status(400).json({
      success: false,
      message: error.message || 'Checkout failed.',
    });
  } finally {
    client.release();
  }
});

// --------------------------------------------------
// CUSTOMER: MY ORDERS
// GET /api/ecommerce/my-orders
// --------------------------------------------------

router.get('/my-orders', async (req, res) => {
  try {
    const pool = req.app.locals.pool;

    const result = await pool.query(
      `
      SELECT *
      FROM ecommerce_orders
      WHERE customer_user_id = $1
      ORDER BY created_date DESC
      `,
      [req.user.id]
    );

    return res.json(result.rows);
  } catch (error) {
    console.error('My orders error:', error);

    return res.status(500).json({
      message: 'Could not load your orders',
    });
  }
});

// --------------------------------------------------
// CUSTOMER: ORDER DETAILS
// GET /api/ecommerce/orders/:id
// --------------------------------------------------

router.get('/orders/:id', async (req, res) => {
  try {
    const pool = req.app.locals.pool;

    const orderResult = await pool.query(
      `
      SELECT *
      FROM ecommerce_orders
      WHERE id = $1
        AND customer_user_id = $2
      LIMIT 1
      `,
      [req.params.id, req.user.id]
    );

    if (orderResult.rows.length === 0) {
      return res.status(404).json({
        message: 'Order not found',
      });
    }

    const itemsResult = await pool.query(
      `
      SELECT *
      FROM ecommerce_order_items
      WHERE order_id = $1
      ORDER BY created_date ASC
      `,
      [req.params.id]
    );

    return res.json({
      order: orderResult.rows[0],
      items: itemsResult.rows,
    });
  } catch (error) {
    console.error('Order details error:', error);

    return res.status(500).json({
      message: 'Could not load order details',
    });
  }
});

// --------------------------------------------------
// ADMIN: ALL ORDERS
// GET /api/ecommerce/admin/orders
// --------------------------------------------------

router.get('/admin/orders', requireAdmin, async (req, res) => {
  try {
    const pool = req.app.locals.pool;

    const result = await pool.query(
      `
      SELECT *
      FROM ecommerce_orders
      ORDER BY created_date DESC
      `
    );

    return res.json(result.rows);
  } catch (error) {
    console.error('Admin orders error:', error);

    return res.status(500).json({
      message: 'Could not load orders',
    });
  }
});

// --------------------------------------------------
// ADMIN: CONFIRM PAYMENT AND DEDUCT STOCK
// POST /api/ecommerce/admin/orders/:id/confirm-payment
// --------------------------------------------------

router.post(
  '/admin/orders/:id/confirm-payment',
  requireAdmin,
  async (req, res) => {
    const pool = req.app.locals.pool;
    const client = await pool.connect();

    let transactionStarted = false;

    try {
      await client.query('BEGIN');
      transactionStarted = true;

      const orderResult = await client.query(
        `
        SELECT *
        FROM ecommerce_orders
        WHERE id = $1
        FOR UPDATE
        `,
        [req.params.id]
      );

      if (orderResult.rows.length === 0) {
        throw new Error('Order not found');
      }

      const order = orderResult.rows[0];

      if (order.payment_status === 'paid') {
        throw new Error('This order has already been paid');
      }

      if (
        order.order_status === 'cancelled' ||
        !order.reservation_expires_at ||
        new Date(order.reservation_expires_at) <= new Date()
      ) {
        throw new Error('Order reservation has expired or was cancelled');
      }

      const reservationsResult = await client.query(
        `
        SELECT *
        FROM ecommerce_reservations
        WHERE order_id = $1
          AND reservation_status = 'active'
          AND expires_at > NOW()
        FOR UPDATE
        `,
        [order.id]
      );

      const reservations = reservationsResult.rows;

      if (reservations.length === 0) {
        throw new Error('No active stock reservations found');
      }

      const itemsResult = await client.query(
        `
        SELECT *
        FROM ecommerce_order_items
        WHERE order_id = $1
        `,
        [order.id]
      );

      for (const reservation of reservations) {
        const warehouse = await resolveWarehouse(
          client,
          reservation.warehouse_id
        );

        // Deduct actual stock from the selected warehouse.
        await changeWarehouseStock(client, {
          productId: reservation.product_id,
          variantId: reservation.variant_id,
          warehouse,
          delta: -Number(reservation.quantity),
        });

        // Recalculate total variant quantity.
        await client.query(
          `
          UPDATE product_variants
          SET
            quantity = COALESCE((
              SELECT SUM(quantity)
              FROM product_inventory
              WHERE variant_id = $1
            ), 0),
            updated_date = NOW()
          WHERE id = $1
          `,
          [reservation.variant_id]
        );

        // Recalculate parent product quantity.
        await client.query(
          `
          UPDATE products
          SET
            quantity = COALESCE((
              SELECT SUM(quantity)
              FROM product_variants
              WHERE product_id = $1
            ), 0),
            updated_date = NOW()
          WHERE id = $1
          `,
          [reservation.product_id]
        );

        const matchingItem = itemsResult.rows.find(
          (item) => item.variant_id === reservation.variant_id
        );

        await client.query(
          `
          INSERT INTO stock_movements (
            id,
            product_id,
            variant_id,
            product_name,
            type,
            quantity,
            reference,
            customer_name,
            sale_price,
            purpose,
            notes,
            created_by_id,
            warehouse_id,
            warehouse_name,
            created_date,
            updated_date
          )
          VALUES (
            $1, $2, $3, $4,
            'outbound',
            $5, $6, $7, $8,
            'sale',
            $9, $10, $11, $12,
            NOW(), NOW()
          )
          `,
          [
            randomUUID(),
            reservation.product_id,
            reservation.variant_id,
            matchingItem?.product_name || 'Online order',
            -Number(reservation.quantity),
            order.order_number,
            order.customer_name,
            matchingItem?.unit_price || 0,
            `Online ecommerce order ${order.order_number}`,
            req.user.id,
            warehouse.id,
            warehouse.name,
          ]
        );

        await client.query(
          `
          UPDATE ecommerce_reservations
          SET
            reservation_status = 'consumed',
            updated_date = NOW()
          WHERE id = $1
          `,
          [reservation.id]
        );
      }

      // Use the existing notes column instead of payment_notes.
      await client.query(
        `
        UPDATE ecommerce_orders
        SET
          payment_status = 'paid',
          order_status = 'processing',
          paid_at = NOW(),
          notes = CONCAT_WS(
            E'\\n',
            NULLIF(notes, ''),
            $2
          ),
          updated_date = NOW()
        WHERE id = $1
        `,
        [
          order.id,
          req.body.payment_notes || 'Payment confirmed by administrator',
        ]
      );

      await client.query('COMMIT');
      transactionStarted = false;

      return res.json({
        success: true,
        message: 'Payment confirmed and stock deducted',
        order_id: order.id,
        order_number: order.order_number,
      });
    } catch (error) {
      if (transactionStarted) {
        await client.query('ROLLBACK');
      }

      console.error('Confirm payment error:', error);

      return res.status(400).json({
        message: error.message || 'Could not confirm payment',
      });
    } finally {
      client.release();
    }
  }
);

// --------------------------------------------------
// ADMIN: CANCEL ORDER
// POST /api/ecommerce/admin/orders/:id/cancel
// --------------------------------------------------

router.post('/admin/orders/:id/cancel', requireAdmin, async (req, res) => {
  const pool = req.app.locals.pool;
  const client = await pool.connect();

  let transactionStarted = false;

  try {
    await client.query('BEGIN');
    transactionStarted = true;

    const orderResult = await client.query(
      `
        SELECT *
        FROM ecommerce_orders
        WHERE id = $1
        FOR UPDATE
        `,
      [req.params.id]
    );

    if (orderResult.rows.length === 0) {
      throw new Error('Order not found');
    }

    const order = orderResult.rows[0];

    if (order.payment_status === 'paid') {
      throw new Error('Paid orders cannot be cancelled using this endpoint');
    }

    if (order.order_status === 'cancelled') {
      throw new Error('Order is already cancelled');
    }

    // Release active reservations.
    await client.query(
      `
        UPDATE ecommerce_reservations
        SET
          reservation_status = 'released',
          updated_date = NOW()
        WHERE order_id = $1
          AND reservation_status = 'active'
        `,
      [order.id]
    );

    // Use existing notes column instead of cancelled_at.
    await client.query(
      `
        UPDATE ecommerce_orders
        SET
          order_status = 'cancelled',
          updated_date = NOW(),
          notes = CONCAT_WS(
            E'\\n',
            NULLIF(notes, ''),
            $2
          )
        WHERE id = $1
        `,
      [order.id, req.body.notes || 'Order cancelled by administrator']
    );

    await client.query('COMMIT');
    transactionStarted = false;

    return res.json({
      success: true,
      message: 'Order cancelled and stock reservation released',
    });
  } catch (error) {
    if (transactionStarted) {
      await client.query('ROLLBACK');
    }

    console.error('Cancel order error:', error);

    return res.status(400).json({
      message: error.message || 'Could not cancel order',
    });
  } finally {
    client.release();
  }
});

export default router;
