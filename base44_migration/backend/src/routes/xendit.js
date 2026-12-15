import express from 'express';
import { timingSafeEqual } from 'node:crypto';
import { randomUUID } from 'node:crypto';

import { resolveWarehouse, changeWarehouseStock } from '../warehouseStock.js';

import { authenticateApiRequest } from '../middleware/auth.js';

const router = express.Router();

const XENDIT_API_URL = 'https://api.xendit.co';

const getFrontendUrl = () =>
  (process.env.FRONTEND_URL || 'https://sanmakfork2.vercel.app').replace(
    /\/$/,
    ''
  );

const isValidWebhookToken = (receivedToken) => {
  const expectedToken = process.env.XENDIT_WEBHOOK_TOKEN;

  if (!expectedToken || !receivedToken) return false;

  const received = Buffer.from(receivedToken);
  const expected = Buffer.from(expectedToken);

  if (received.length !== expected.length) return false;

  return timingSafeEqual(received, expected);
};

const normalizePhoneNumber = (value) => {
  let phone = String(value || '').replace(/[^\d+]/g, '');

  if (phone.startsWith('0')) {
    phone = `+62${phone.slice(1)}`;
  } else if (phone.startsWith('62')) {
    phone = `+${phone}`;
  } else if (!phone.startsWith('+')) {
    phone = `+62${phone}`;
  }

  return /^\+[1-9]\d{7,14}$/.test(phone) ? phone : undefined;
};

const cleanCustomerName = (value) => {
  const cleaned = String(value || 'Sanmak Customer')
    .replace(/[^a-zA-Z0-9 ]/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');

  return cleaned || 'Sanmak Customer';
};

// --------------------------------------------------
// CREATE XENDIT PAYMENT SESSION
// POST /api/xendit/create-session/:orderId
// Requires customer authentication.
// --------------------------------------------------

router.post(
  '/create-session/:orderId',
  authenticateApiRequest,
  async (req, res) => {
    const pool = req.app.locals.pool;
    const client = await pool.connect();

    let transactionStarted = false;

    try {
      if (!process.env.XENDIT_SECRET_KEY) {
        throw new Error('XENDIT_SECRET_KEY is not configured on the server.');
      }

      if (!req.user?.id) {
        return res.status(401).json({
          success: false,
          message: 'Please log in before making payment.',
        });
      }

      await client.query('BEGIN');
      transactionStarted = true;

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
        await client.query('ROLLBACK');
        transactionStarted = false;

        return res.status(404).json({
          success: false,
          message: 'Order not found.',
        });
      }

      const order = orderResult.rows[0];

      if (order.payment_status === 'paid') {
        await client.query('ROLLBACK');
        transactionStarted = false;

        return res.status(400).json({
          success: false,
          message: 'This order has already been paid.',
        });
      }

      if (
        order.order_status === 'cancelled' ||
        !order.reservation_expires_at ||
        new Date(order.reservation_expires_at) <= new Date()
      ) {
        await client.query('ROLLBACK');
        transactionStarted = false;

        return res.status(400).json({
          success: false,
          message:
            'Your order reservation has expired. Please create a new order.',
        });
      }

      // Reuse an existing payment session instead of creating duplicates.
      if (order.xendit_payment_session_id && order.xendit_payment_url) {
        await client.query('COMMIT');
        transactionStarted = false;

        return res.json({
          success: true,
          payment_session_id: order.xendit_payment_session_id,
          payment_url: order.xendit_payment_url,
          order_id: order.id,
          order_number: order.order_number,
        });
      }

      if (order.xendit_payment_session_id) {
        throw new Error(
          'A Xendit payment session already exists for this order. Please contact Sanmak support.'
        );
      }

      const amount = Math.round(Number(order.total_amount));

      if (!Number.isFinite(amount) || amount <= 0) {
        throw new Error('Invalid order payment amount.');
      }

      const frontendUrl = getFrontendUrl();
      const customerName = cleanCustomerName(order.customer_name);
      const nameParts = customerName.split(' ');
      const givenNames = nameParts.shift() || 'Customer';
      const surname = nameParts.join(' ');

      const customer = {
        // Generate a unique reference for every customer creation attempt.
        reference_id: `sanmak-${order.id}-${randomUUID()}`.slice(0, 64),
        type: 'INDIVIDUAL',
        email: order.customer_email,
        individual_detail: {
          given_names: givenNames,
          ...(surname ? { surname } : {}),
        },
      };

      // const customer = {
      //   reference_id: customerReference || `cust${order.id.replace(/-/g, '')}`,
      //   type: 'INDIVIDUAL',
      //   email: order.customer_email,
      //   individual_detail: {
      //     given_names: givenNames,
      //     ...(surname ? { surname } : {}),
      //   },
      // };

      const mobileNumber = normalizePhoneNumber(order.customer_phone);

      if (mobileNumber) {
        customer.mobile_number = mobileNumber;
      }

      const sessionPayload = {
        reference_id: order.id,
        session_type: 'PAY',
        mode: 'PAYMENT_LINK',
        amount,
        currency: 'IDR',
        country: 'ID',
        customer,
        capture_method: 'AUTOMATIC',
        locale: 'id',
        description: `Sanmak order ${order.order_number}`,
        expires_at: new Date(order.reservation_expires_at).toISOString(),
        success_return_url: `${frontendUrl}/payment/success?order=${encodeURIComponent(order.id)}`,
        cancel_return_url: `${frontendUrl}/payment/cancel?order=${encodeURIComponent(order.id)}`,
      };

      const xenditResponse = await fetch(`${XENDIT_API_URL}/sessions`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(
            `${process.env.XENDIT_SECRET_KEY}:`
          ).toString('base64')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(sessionPayload),
      });

      const sessionData = await xenditResponse.json();

      if (
        !xenditResponse.ok ||
        !sessionData.payment_session_id ||
        !sessionData.payment_link_url
      ) {
        console.error('Xendit create session error:', sessionData);

        throw new Error(
          sessionData.message ||
            sessionData.error_code ||
            'Unable to create Xendit payment session.'
        );
      }

      await client.query(
        `
        UPDATE ecommerce_orders
        SET
          xendit_payment_session_id = $2,
          xendit_payment_url = $3,
          xendit_payment_status = $4,
          updated_date = NOW()
        WHERE id = $1
        `,
        [
          order.id,
          sessionData.payment_session_id,
          sessionData.payment_link_url,
          sessionData.status || 'ACTIVE',
        ]
      );

      await client.query('COMMIT');
      transactionStarted = false;

      return res.status(201).json({
        success: true,
        message: 'Xendit payment session created.',
        order_id: order.id,
        order_number: order.order_number,
        payment_session_id: sessionData.payment_session_id,
        payment_url: sessionData.payment_link_url,
        amount,
        currency: 'IDR',
      });
    } catch (error) {
      if (transactionStarted) {
        await client.query('ROLLBACK');
      }

      console.error('Create Xendit session error:', error);

      return res.status(400).json({
        success: false,
        message: error.message || 'Could not create payment session.',
      });
    } finally {
      client.release();
    }
  }
);

// --------------------------------------------------
// XENDIT WEBHOOK
// POST /api/xendit/webhook
// Public route: authenticated using x-callback-token.
// --------------------------------------------------

router.post('/webhook', async (req, res) => {
  const receivedToken = req.get('x-callback-token');

  if (!isValidWebhookToken(receivedToken)) {
    console.error('Rejected Xendit webhook: invalid callback token.');

    return res.status(401).json({
      success: false,
      message: 'Invalid webhook token.',
    });
  }

  const event = req.body?.event;
  const data = req.body?.data;

  if (!event || !data) {
    return res.status(400).json({
      success: false,
      message: 'Invalid webhook payload.',
    });
  }

  // Ignore events this endpoint does not process.
  if (
    event !== 'payment_session.completed' &&
    event !== 'payment_session.expired'
  ) {
    return res.status(200).json({
      success: true,
      message: `Event ${event} ignored.`,
    });
  }

  const pool = req.app.locals.pool;
  const client = await pool.connect();

  let transactionStarted = false;

  try {
    if (!data.reference_id || !data.payment_session_id) {
      return res.status(400).json({
        success: false,
        message: 'Missing payment session reference.',
      });
    }

    await client.query('BEGIN');
    transactionStarted = true;

    const orderResult = await client.query(
      `
      SELECT *
      FROM ecommerce_orders
      WHERE id = $1
      FOR UPDATE
      `,
      [data.reference_id]
    );

    if (orderResult.rows.length === 0) {
      throw new Error('Order referenced by Xendit was not found.');
    }

    const order = orderResult.rows[0];

    // Ensure the webhook belongs to the payment session created for this order.
    if (order.xendit_payment_session_id !== data.payment_session_id) {
      throw new Error('Payment session ID does not match this order.');
    }

    // Check the payment amount and currency against our database.
    if (
      Math.round(Number(data.amount)) !==
        Math.round(Number(order.total_amount)) ||
      String(data.currency).toUpperCase() !== 'IDR'
    ) {
      throw new Error(
        'Xendit payment amount or currency does not match the order.'
      );
    }

    // Duplicate completed webhooks must never deduct stock twice.
    if (order.payment_status === 'paid') {
      await client.query('COMMIT');
      transactionStarted = false;

      return res.status(200).json({
        success: true,
        message: 'Order was already marked as paid. Duplicate webhook ignored.',
      });
    }

    // Handle an expired payment session.
    if (event === 'payment_session.expired') {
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
          payment_status = 'expired',
          order_status = 'expired',
          xendit_payment_status = 'EXPIRED',
          updated_date = NOW(),
          notes = CONCAT_WS(
            E'\\n',
            NULLIF(notes, ''),
            'Xendit payment session expired.'
          )
        WHERE id = $1
        `,
        [order.id]
      );

      await client.query('COMMIT');
      transactionStarted = false;

      return res.status(200).json({
        success: true,
        message: 'Expired payment session processed.',
      });
    }

    // From here, this is payment_session.completed.
    if (data.status !== 'COMPLETED') {
      throw new Error('Xendit session is not completed.');
    }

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

    // Do not deduct stock if any reservation is missing, released, or expired.
    // Payment has succeeded, so flag the order for manual review.
    const reservationsAreValid =
      reservations.length > 0 &&
      reservations.every(
        (reservation) =>
          reservation.reservation_status === 'active' &&
          new Date(reservation.expires_at) > new Date()
      );

    if (!reservationsAreValid) {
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
          payment_status = 'paid',
          order_status = 'payment_review',
          paid_at = NOW(),
          xendit_payment_id = $2,
          xendit_payment_status = 'COMPLETED',
          updated_date = NOW(),
          notes = CONCAT_WS(
            E'\\n',
            NULLIF(notes, ''),
            'Xendit payment received, but stock reservation was no longer valid. Manual review required before fulfillment or refund.'
          )
        WHERE id = $1
        `,
        [order.id, data.payment_id || null]
      );

      await client.query('COMMIT');
      transactionStarted = false;

      console.error(
        `Manual review required: Xendit payment received for order ${order.order_number}, but its stock reservation was no longer valid.`
      );

      return res.status(200).json({
        success: true,
        message: 'Payment received. Order requires manual stock review.',
      });
    }

    const itemsResult = await client.query(
      `
      SELECT *
      FROM ecommerce_order_items
      WHERE order_id = $1
      `,
      [order.id]
    );

    // Deduct inventory using the same warehouse stock function as ecommerce.js.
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
          `Online ecommerce order ${order.order_number}, paid through Xendit`,
          null,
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
        xendit_payment_id = $2,
        xendit_payment_status = 'COMPLETED',
        updated_date = NOW(),
        notes = CONCAT_WS(
          E'\\n',
          NULLIF(notes, ''),
          'Payment automatically confirmed by Xendit webhook.'
        )
      WHERE id = $1
      `,
      [order.id, data.payment_id || null]
    );

    await client.query('COMMIT');
    transactionStarted = false;

    console.log(
      `Xendit payment successful: ${order.order_number}. Stock deducted.`
    );

    return res.status(200).json({
      success: true,
      message: 'Payment confirmed and stock deducted.',
      order_id: order.id,
      order_number: order.order_number,
    });
  } catch (error) {
    if (transactionStarted) {
      await client.query('ROLLBACK');
    }

    console.error('Xendit webhook processing error:', error);

    return res.status(500).json({
      success: false,
      message: 'Webhook processing failed.',
    });
  } finally {
    client.release();
  }
});

export default router;
