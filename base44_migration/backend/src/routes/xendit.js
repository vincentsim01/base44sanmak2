import express from 'express';
import { randomUUID } from 'node:crypto';

import { authenticateApiRequest } from '../middleware/auth.js';

import { resolveWarehouse, changeWarehouseStock } from '../warehouseStock.js';

const router = express.Router();

const FRONTEND_URL = (
  process.env.FRONTEND_URL || 'https://sanmakfork2.vercel.app'
).replace(/\/$/, '');

const XENDIT_API_URL = 'https://api.xendit.co';

// --------------------------------------------------
// CREATE XENDIT PAYMENT SESSION
// POST /api/xendit/create-session/:orderId
// --------------------------------------------------

router.post(
  '/create-session/:orderId',
  authenticateApiRequest,
  async (req, res) => {
    const pool = req.app.locals.pool;
    const client = await pool.connect();

    try {
      const secretKey = process.env.XENDIT_SECRET_KEY;

      if (!secretKey) {
        return res.status(500).json({
          success: false,
          message: 'Xendit secret key is not configured.',
        });
      }

      await client.query('BEGIN');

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

      if (!orderResult.rows.length) {
        await client.query('ROLLBACK');

        return res.status(404).json({
          success: false,
          message: 'Order not found.',
        });
      }

      const order = orderResult.rows[0];

      if (order.payment_status === 'paid') {
        await client.query('ROLLBACK');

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

        return res.status(400).json({
          success: false,
          message: 'Your order reservation has expired. Please checkout again.',
        });
      }

      // Reuse an existing active session if one exists.
      if (
        order.xendit_payment_session_id &&
        order.xendit_payment_url &&
        order.xendit_payment_status === 'ACTIVE'
      ) {
        await client.query('COMMIT');

        return res.json({
          success: true,
          payment_session_id: order.xendit_payment_session_id,
          payment_url: order.xendit_payment_url,
        });
      }

      const reservationResult = await client.query(
        `
        SELECT COUNT(*) AS active_count
        FROM ecommerce_reservations
        WHERE order_id = $1
          AND reservation_status = 'active'
          AND expires_at > NOW()
        `,
        [order.id]
      );

      if (Number(reservationResult.rows[0].active_count) === 0) {
        await client.query('ROLLBACK');

        return res.status(400).json({
          success: false,
          message: 'No active stock reservation found.',
        });
      }

      const amount = Number(order.total_amount);

      if (!Number.isFinite(amount) || amount <= 0) {
        await client.query('ROLLBACK');

        return res.status(400).json({
          success: false,
          message: 'Invalid order amount.',
        });
      }

      const payload = {
        reference_id: order.id,
        session_type: 'PAY',
        mode: 'PAYMENT_LINK',
        amount,
        currency: 'IDR',
        country: 'ID',
        customer: {
          reference_id: String(order.customer_user_id),
          type: 'INDIVIDUAL',
          email: order.customer_email,
          individual_detail: {
            given_names: order.customer_name,
          },
        },
        description: `Sanmak order ${order.order_number}`,
        success_return_url: `${FRONTEND_URL}/payment/success?order_id=${encodeURIComponent(order.id)}`,
        cancel_return_url: `${FRONTEND_URL}/payment/cancel?order_id=${encodeURIComponent(order.id)}`,
      };

      const xenditResponse = await fetch(`${XENDIT_API_URL}/sessions`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${secretKey}:`).toString('base64')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const session = await xenditResponse.json();

      if (!xenditResponse.ok) {
        console.error('Xendit create session error:', session);

        await client.query('ROLLBACK');

        return res.status(502).json({
          success: false,
          message:
            session.message ||
            session.error_code ||
            'Xendit could not create the payment session.',
        });
      }

      if (!session.payment_session_id || !session.payment_link_url) {
        await client.query('ROLLBACK');

        return res.status(502).json({
          success: false,
          message: 'Xendit returned an incomplete payment session.',
        });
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
          session.payment_session_id,
          session.payment_link_url,
          session.status || 'ACTIVE',
        ]
      );

      await client.query('COMMIT');

      return res.json({
        success: true,
        payment_session_id: session.payment_session_id,
        payment_url: session.payment_link_url,
      });
    } catch (error) {
      await client.query('ROLLBACK');

      console.error('Create Xendit session error:', error);

      return res.status(500).json({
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
// --------------------------------------------------

router.post('/webhook', async (req, res) => {
  const pool = req.app.locals.pool;
  const client = await pool.connect();

  let transactionStarted = false;

  try {
    const webhookToken = process.env.XENDIT_WEBHOOK_TOKEN;
    const receivedToken = req.headers['x-callback-token'];

    if (!webhookToken || receivedToken !== webhookToken) {
      return res.status(401).json({
        success: false,
        message: 'Invalid webhook token.',
      });
    }

    const { event, data } = req.body || {};

    if (
      !['payment_session.completed', 'payment_session.expired'].includes(
        event
      ) ||
      !data?.payment_session_id
    ) {
      return res.json({
        success: true,
        message: 'Event ignored.',
      });
    }

    await client.query('BEGIN');
    transactionStarted = true;

    const orderResult = await client.query(
      `
      SELECT *
      FROM ecommerce_orders
      WHERE xendit_payment_session_id = $1
      FOR UPDATE
      `,
      [data.payment_session_id]
    );

    if (!orderResult.rows.length) {
      await client.query('ROLLBACK');
      transactionStarted = false;

      console.error(
        'Xendit webhook: order not found for session',
        data.payment_session_id
      );

      return res.status(404).json({
        success: false,
        message: 'Order not found.',
      });
    }

    const order = orderResult.rows[0];

    // Duplicate webhook protection.
    if (order.payment_status === 'paid') {
      await client.query('COMMIT');
      transactionStarted = false;

      return res.json({
        success: true,
        message: 'Payment was already processed.',
      });
    }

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
          updated_date = NOW()
        WHERE id = $1
        `,
        [order.id]
      );

      await client.query('COMMIT');
      transactionStarted = false;

      return res.json({
        success: true,
        message: 'Expired payment session processed.',
      });
    }

    // Verify the completed session amount and currency.
    if (
      Number(data.amount) !== Number(order.total_amount) ||
      String(data.currency).toUpperCase() !== 'IDR' ||
      data.status !== 'COMPLETED'
    ) {
      await client.query('ROLLBACK');
      transactionStarted = false;

      console.error('Xendit webhook amount/status mismatch:', {
        orderId: order.id,
        receivedAmount: data.amount,
        expectedAmount: order.total_amount,
        currency: data.currency,
        status: data.status,
      });

      return res.status(400).json({
        success: false,
        message: 'Payment details do not match the order.',
      });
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

    // A payment can complete after the reservation expires.
    // Record it for manual review rather than deducting unreserved stock.
    if (
      order.order_status === 'cancelled' ||
      !order.reservation_expires_at ||
      new Date(order.reservation_expires_at) <= new Date() ||
      reservations.length === 0
    ) {
      await client.query(
        `
        UPDATE ecommerce_orders
        SET
          payment_status = 'paid',
          order_status = 'payment_review',
          paid_at = NOW(),
          xendit_payment_id = $2,
          xendit_payment_status = 'COMPLETED',
          notes = CONCAT_WS(
            E'\\n',
            NULLIF(notes, ''),
            'Xendit payment received after stock reservation expired. Manual review required.'
          ),
          updated_date = NOW()
        WHERE id = $1
        `,
        [order.id, data.payment_id || null]
      );

      await client.query('COMMIT');
      transactionStarted = false;

      return res.json({
        success: true,
        message: 'Payment received. Manual order review required.',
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

    // Deduct stock using the same warehouse logic as admin confirmation.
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
          $9, NULL, $10, $11,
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
          `Online order paid through Xendit: ${order.order_number}`,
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
        notes = CONCAT_WS(
          E'\\n',
          NULLIF(notes, ''),
          'Payment confirmed automatically through Xendit webhook.'
        ),
        updated_date = NOW()
      WHERE id = $1
      `,
      [order.id, data.payment_id || null]
    );

    await client.query('COMMIT');
    transactionStarted = false;

    console.log('Xendit payment processed:', order.order_number);

    return res.json({
      success: true,
      message: 'Payment confirmed and stock deducted.',
      order_number: order.order_number,
    });
  } catch (error) {
    if (transactionStarted) {
      await client.query('ROLLBACK');
    }

    console.error('Xendit webhook error:', error);

    return res.status(500).json({
      success: false,
      message: 'Webhook processing failed.',
    });
  } finally {
    client.release();
  }
});

export default router;
