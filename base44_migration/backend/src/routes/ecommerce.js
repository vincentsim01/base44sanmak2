import express from 'express';
import { randomUUID } from 'node:crypto';
import {
  sendOrderConfirmationEmail,
  sendPaymentConfirmationEmail,
} from '../email.js';

import {
  ONLINE_SHOP_WAREHOUSE_ID,
  resolveWarehouse,
  changeWarehouseStock,
} from '../warehouseStock.js';

import { requireAdmin } from '../middleware/auth.js';

const router = express.Router();

const RESERVATION_MINUTES = 30;
const FIXED_SHIPPING_COST = 30000;
const BITESHIP_API_URL = 'https://api.biteship.com/v1';
const COURIERS = 'jne,sicepat,jnt,anteraja,tiki,pos';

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
// HELPER: GET SHIPPING RATE
// --------------------------------------------------

const getShippingRate = async ({
  courier_code,
  courier_service_code,
  destinationPostalCode,
  preparedItems,
}) => {
  // Customer selected fixed shipping.
  if (
    String(courier_code).toLowerCase() === 'fixed' &&
    String(courier_service_code).toLowerCase() === 'fixed'
  ) {
    return {
      fallback: true,
      amount: FIXED_SHIPPING_COST,
      provider: 'fixed',
      courier_code: 'fixed',
      courier_service_code: 'fixed',
      courier_name: 'Sanmak',
      courier_service_name: 'Fixed Shipping Fee',
      duration: 'Estimated separately',
    };
  }

  const apiKey = process.env.BITESHIP_API_KEY;
  const originPostalCode = String(process.env.ORIGIN_POSTAL_CODE || '').trim();

  // Missing configuration: use fixed shipping.
  if (!apiKey || !/^\d{5}$/.test(originPostalCode)) {
    return {
      fallback: true,
      amount: FIXED_SHIPPING_COST,
      provider: 'fixed',
      courier_code: 'fixed',
      courier_service_code: 'fixed',
      courier_name: 'Sanmak',
      courier_service_name: 'Fixed Shipping Fee',
      duration: 'Estimated separately',
    };
  }

  try {
    const response = await fetch(`${BITESHIP_API_URL}/rates/couriers`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        origin_postal_code: Number(originPostalCode),
        destination_postal_code: Number(destinationPostalCode),
        couriers: COURIERS,
        items: preparedItems.map((item) => ({
          name: item.product_name,
          description: item.color || item.sku || item.product_name,
          value: Math.round(item.unit_price),
          weight: Math.ceil(item.weight),
          quantity: item.quantity,
        })),
      }),
    });

    const data = await response.json();

    if (!response.ok || !Array.isArray(data.pricing)) {
      console.error('Biteship error:', data);
      throw new Error('Biteship rates unavailable');
    }

    const selectedRate = data.pricing.find(
      (rate) =>
        String(rate.courier_code).toLowerCase() ===
          String(courier_code).toLowerCase() &&
        String(rate.courier_service_code).toLowerCase() ===
          String(courier_service_code).toLowerCase()
    );

    if (!selectedRate) {
      throw new Error('Selected Biteship courier unavailable');
    }

    const amount = Number(selectedRate.price);

    if (!Number.isFinite(amount) || amount < 0) {
      throw new Error('Invalid Biteship shipping price');
    }

    return {
      fallback: false,
      amount,
      provider: 'biteship',
      courier_code: selectedRate.courier_code,
      courier_service_code: selectedRate.courier_service_code,
      courier_name: selectedRate.courier_name,
      courier_service_name: selectedRate.courier_service_name,
      duration: selectedRate.duration,
      quote: selectedRate,
    };
  } catch (error) {
    console.error('Biteship unavailable. Using fixed shipping:', error.message);

    return {
      fallback: true,
      amount: FIXED_SHIPPING_COST,
      provider: 'fixed',
      courier_code: 'fixed',
      courier_service_code: 'fixed',
      courier_name: 'Sanmak',
      courier_service_name: 'Fixed Shipping Fee',
      duration: 'Estimated separately',
    };
  }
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
          'Please complete your checkout information and select a shipping option.',
      });
    }

    const destinationPostalCode = String(shipping_address.postal_code).trim();

    if (!/^\d{5}$/.test(destinationPostalCode)) {
      return res.status(400).json({
        message: 'Invalid destination postal code.',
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
          `Insufficient stock for ${variant.product_name} (${variant.color || variant.sku}). Available: ${Math.max(availableQuantity, 0)}`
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

    // Calculate shipping. Biteship failure automatically uses Rp30,000.
    const shipping = await getShippingRate({
      courier_code,
      courier_service_code,
      destinationPostalCode,
      preparedItems,
    });

    const shippingAmount = shipping.amount;
    const total = subtotal + shippingAmount - discountAmount;

    const orderId = randomUUID();
    const orderNumber = generateOrderNumber();
    const primaryWarehouse = preparedItems[0];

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
        shipping.provider,
        shipping.courier_code,
        shipping.courier_service_code,
        JSON.stringify(shipping.quote || shipping),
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
    await sendOrderConfirmationEmail(
      {
        customer_name,
        customer_email,
        order_number: orderNumber,
        subtotal,
        shipping_cost: shippingAmount,
        discount: discountAmount,
        total_amount: total,
      },
      preparedItems
    );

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
        shipping_provider: shipping.provider,
        courier_company: shipping.courier_code,
        courier_type: shipping.courier_service_code,
        courier_name: shipping.courier_name,
        courier_service_name: shipping.courier_service_name,
        shipping_duration: shipping.duration,
        shipping_fallback: shipping.fallback,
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
// CUSTOMER: DUMMY PAYMENT (TESTING ONLY)
// POST /api/ecommerce/test-payment/:orderId
// --------------------------------------------------

router.post('/test-payment/:orderId', async (req, res) => {
  if (process.env.ENABLE_DUMMY_PAYMENT !== 'true') {
    return res.status(403).json({
      success: false,
      message: 'Dummy payments are disabled.',
    });
  }

  const pool = req.app.locals.pool;
  const client = await pool.connect();

  let transactionStarted = false;

  try {
    if (!req.user?.id) {
      return res.status(401).json({
        success: false,
        message: 'Please log in before making a test payment.',
      });
    }

    await client.query('BEGIN');
    transactionStarted = true;

    // Only allow the customer who owns this order to pay it.
    const orderResult = await client.query(
      `
      SELECT *
      FROM ecommerce_orders
      WHERE id = $1
        AND customer_user_id = $2
      FOR UPDATE
      `,
      [req.params.orderId, req.user.id]
    );

    if (orderResult.rows.length === 0) {
      throw new Error('Order not found.');
    }

    const order = orderResult.rows[0];

    if (order.payment_status === 'paid' || order.order_status !== 'pending') {
      throw new Error('This order is not available for test payment.');
    }

    if (
      !order.reservation_expires_at ||
      new Date(order.reservation_expires_at) <= new Date()
    ) {
      throw new Error('Order reservation has expired. Please checkout again.');
    }

    // Lock and validate every reservation.
    const reservationsResult = await client.query(
      `
      SELECT *
      FROM ecommerce_reservations
      WHERE order_id = $1
      FOR UPDATE
      `,
      [order.id]
    );

    const reservations = reservationsResult.rows;

    const reservationsAreValid =
      reservations.length > 0 &&
      reservations.every(
        (reservation) =>
          reservation.reservation_status === 'active' &&
          new Date(reservation.expires_at) > new Date()
      );

    if (!reservationsAreValid) {
      throw new Error(
        'Stock reservations are missing or expired. Please create a new order.'
      );
    }

    const itemsResult = await client.query(
      `
      SELECT *
      FROM ecommerce_order_items
      WHERE order_id = $1
      `,
      [order.id]
    );

    // Deduct stock from the exact warehouse reserved at checkout.
    for (const reservation of reservations) {
      const warehouse = await resolveWarehouse(
        client,
        reservation.warehouse_id
      );

      await changeWarehouseStock(client, {
        productId: reservation.product_id,
        variantId: reservation.variant_id,
        warehouse,
        delta: -Number(reservation.quantity),
      });

      // Refresh aggregate variant quantity.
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

      // Refresh aggregate product quantity.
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

      // Record the test sale in stock movements.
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
          matchingItem?.product_name || 'Online test order',
          -Number(reservation.quantity),
          order.order_number,
          order.customer_name,
          matchingItem?.unit_price || 0,
          `DUMMY TEST PAYMENT - ${order.order_number}`,
          req.user.id,
          warehouse.id,
          warehouse.name,
        ]
      );

      // Consume the reservation so it cannot be used again.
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

    // Mark the order as paid using the dummy payment method.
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
          'DUMMY TEST PAYMENT - No real money was transferred.'
        ),
        updated_date = NOW()
      WHERE id = $1
      `,
      [order.id]
    );

    await client.query('COMMIT');
    transactionStarted = false;

    await sendPaymentConfirmationEmail(order, 'Dummy test payment');

    return res.json({
      success: true,
      message: 'Dummy payment successful. Stock deducted.',
      order_id: order.id,
      order_number: order.order_number,
      payment_status: 'paid',
      order_status: 'processing',
      payment_method: 'dummy',
    });
  } catch (error) {
    if (transactionStarted) {
      await client.query('ROLLBACK');
    }

    console.error('Dummy payment error:', error);

    return res.status(400).json({
      success: false,
      message: error.message || 'Dummy payment failed.',
    });
  } finally {
    client.release();
  }
});

// --------------------------------------------------
// CUSTOMER: MY ORDERS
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

        await changeWarehouseStock(client, {
          productId: reservation.product_id,
          variantId: reservation.variant_id,
          warehouse,
          delta: -Number(reservation.quantity),
        });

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
