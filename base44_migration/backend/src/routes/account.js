import express from 'express';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';

const router = express.Router();

const getPool = (req) => req.app.locals.pool;

const getUserId = (req) => req.user?.id;

const asyncHandler = (handler) => async (req, res, next) => {
  try {
    await handler(req, res, next);
  } catch (error) {
    console.error('Account API error:', error);
    res.status(500).json({
      success: false,
      message: 'An account operation failed.',
      details: error.message,
    });
  }
};

// GET /api/account/me
// Customer profile and preferred payment method.
router.get(
  '/me',
  asyncHandler(async (req, res) => {
    const pool = getPool(req);
    const userId = getUserId(req);

    const userResult = await pool.query(
      `SELECT id, name, email, role, profile_picture, bio, status,
            created_date, updated_date
     FROM app_users
     WHERE id = $1
     LIMIT 1`,
      [userId]
    );

    if (!userResult.rows.length) {
      return res.status(404).json({
        success: false,
        message: 'User not found.',
      });
    }

    const paymentResult = await pool.query(
      `SELECT preferred_method, updated_at
     FROM customer_payment_preferences
     WHERE user_id = $1
     LIMIT 1`,
      [userId]
    );

    res.json({
      success: true,
      profile: userResult.rows[0],
      preferred_payment: paymentResult.rows[0] || null,
    });
  })
);

// PATCH /api/account/profile
// Update profile picture URL, bio and status.
router.patch(
  '/profile',
  asyncHandler(async (req, res) => {
    const pool = getPool(req);
    const userId = getUserId(req);

    const { name, profile_picture, bio, status } = req.body;

    const result = await pool.query(
      `UPDATE app_users
     SET
       name = COALESCE($2, name),
       profile_picture = COALESCE($3, profile_picture),
       bio = COALESCE($4, bio),
       status = COALESCE($5, status),
       updated_date = NOW()
     WHERE id = $1
     RETURNING id, name, email, profile_picture, bio, status`,
      [
        userId,
        name ?? null,
        profile_picture ?? null,
        bio ?? null,
        status ?? null,
      ]
    );

    res.json({
      success: true,
      message: 'Profile updated.',
      profile: result.rows[0],
    });
  })
);

// PATCH /api/account/email
// Change the customer's email address.
router.patch(
  '/email',
  asyncHandler(async (req, res) => {
    const pool = getPool(req);
    const userId = getUserId(req);

    const email = String(req.body.email || '')
      .trim()
      .toLowerCase();

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address.',
      });
    }

    const existing = await pool.query(
      `SELECT id FROM app_users
       WHERE LOWER(email) = $1 AND id <> $2
       LIMIT 1`,
      [email, userId]
    );

    if (existing.rows.length) {
      return res.status(409).json({
        success: false,
        message: 'This email address is already registered.',
      });
    }

    try {
      const result = await pool.query(
        `UPDATE app_users
         SET email = $2, updated_date = NOW()
         WHERE id = $1
         RETURNING id, name, email, profile_picture, bio, status`,
        [userId, email]
      );

      if (!result.rows.length) {
        return res.status(404).json({
          success: false,
          message: 'User not found.',
        });
      }

      return res.json({
        success: true,
        message: 'Email address updated successfully.',
        profile: result.rows[0],
      });
    } catch (error) {
      if (error.code === '23505') {
        return res.status(409).json({
          success: false,
          message: 'This email address is already registered.',
        });
      }

      throw error;
    }
  })
);

// PUT /api/account/password
// Change password after verifying the current password.
router.put(
  '/password',
  asyncHandler(async (req, res) => {
    const pool = getPool(req);
    const userId = getUserId(req);

    const { current_password, new_password, confirm_password } = req.body;

    if (!current_password || !new_password || !confirm_password) {
      return res.status(400).json({
        success: false,
        message: 'All password fields are required.',
      });
    }

    if (new_password.length < 8) {
      return res.status(400).json({
        success: false,
        message: 'New password must contain at least 8 characters.',
      });
    }

    if (new_password !== confirm_password) {
      return res.status(400).json({
        success: false,
        message: 'New passwords do not match.',
      });
    }

    const result = await pool.query(
      `SELECT password_hash
       FROM app_users
       WHERE id = $1
       LIMIT 1`,
      [userId]
    );

    if (!result.rows.length) {
      return res.status(404).json({
        success: false,
        message: 'User not found.',
      });
    }

    const validPassword = await bcrypt.compare(
      current_password,
      result.rows[0].password_hash
    );

    if (!validPassword) {
      return res.status(401).json({
        success: false,
        message: 'Current password is incorrect.',
      });
    }

    const newHash = await bcrypt.hash(new_password, 10);

    await pool.query(
      `UPDATE app_users
       SET password_hash = $2, updated_date = NOW()
       WHERE id = $1`,
      [userId, newHash]
    );

    return res.json({
      success: true,
      message: 'Password changed successfully.',
    });
  })
);

// GET /api/account/orders
// Order history, order items and payment information.
router.get(
  '/orders',
  asyncHandler(async (req, res) => {
    const pool = getPool(req);
    const userId = getUserId(req);

    const result = await pool.query(
      `SELECT
       o.id,
       o.order_number,
       o.order_status,
       o.payment_status,
       o.subtotal,
       o.shipping_cost,
       o.discount,
       o.total_amount,
       o.shipping_address,
       o.created_date,
       o.paid_at,

       COALESCE(
         (
           SELECT json_agg(
             json_build_object(
               'id', i.id,
               'product_id', i.product_id,
               'variant_id', i.variant_id,
               'product_name', i.product_name,
               'sku', i.sku,
               'color', i.color,
               'quantity', i.quantity,
               'unit_price', i.unit_price,
               'line_total', i.line_total
             )
           )
           FROM ecommerce_order_items i
           WHERE i.order_id = o.id
         ),
         '[]'::json
       ) AS items,

       COALESCE(
         (
           SELECT json_agg(
             json_build_object(
               'payment_method', p.payment_method,
               'payment_status', p.payment_status,
               'amount', p.amount,
               'paid_at', p.paid_at
             )
           )
           FROM ecommerce_payments p
           WHERE p.order_id = o.id
         ),
         '[]'::json
       ) AS payments

     FROM ecommerce_orders o
     WHERE o.customer_user_id = $1
     ORDER BY o.created_date DESC`,
      [userId]
    );

    res.json({
      success: true,
      orders: result.rows,
    });
  })
);

// GET /api/account/favorites
router.get(
  '/favorites',
  asyncHandler(async (req, res) => {
    const pool = getPool(req);
    const userId = getUserId(req);

    const result = await pool.query(
      `SELECT
       f.id AS favorite_id,
       f.created_at AS favorited_at,
       p.id AS product_id,
       p.name,
       p.sku,
       p.category,
       p.image_url,
       p.unit_price,
       p.status,
       p.quantity
     FROM customer_favorites f
     JOIN products p ON p.id = f.product_id
     WHERE f.user_id = $1
     ORDER BY f.created_at DESC`,
      [userId]
    );

    res.json({
      success: true,
      favorites: result.rows,
    });
  })
);

// POST /api/account/favorites
router.post(
  '/favorites',
  asyncHandler(async (req, res) => {
    const pool = getPool(req);
    const userId = getUserId(req);
    const { product_id } = req.body;

    if (!product_id) {
      return res.status(400).json({
        success: false,
        message: 'product_id is required.',
      });
    }

    const product = await pool.query(
      'SELECT id FROM products WHERE id = $1 LIMIT 1',
      [product_id]
    );

    if (!product.rows.length) {
      return res.status(404).json({
        success: false,
        message: 'Product not found.',
      });
    }

    const result = await pool.query(
      `INSERT INTO customer_favorites
       (id, user_id, product_id, created_at)
     VALUES ($1, $2, $3, NOW())
     ON CONFLICT (user_id, product_id) DO NOTHING
     RETURNING *`,
      [randomUUID(), userId, product_id]
    );

    res.json({
      success: true,
      message: 'Favorite saved.',
      favorite: result.rows[0] || null,
    });
  })
);

// DELETE /api/account/favorites/:productId
router.delete(
  '/favorites/:productId',
  asyncHandler(async (req, res) => {
    const pool = getPool(req);
    const userId = getUserId(req);

    await pool.query(
      `DELETE FROM customer_favorites
     WHERE user_id = $1 AND product_id = $2`,
      [userId, req.params.productId]
    );

    res.json({
      success: true,
      message: 'Favorite removed.',
    });
  })
);

// GET /api/account/addresses
router.get(
  '/addresses',
  asyncHandler(async (req, res) => {
    const pool = getPool(req);
    const userId = getUserId(req);

    const result = await pool.query(
      `SELECT *
     FROM customer_addresses
     WHERE user_id = $1
     ORDER BY is_default DESC, created_at DESC`,
      [userId]
    );

    res.json({
      success: true,
      addresses: result.rows,
    });
  })
);

// POST /api/account/addresses
router.post(
  '/addresses',
  asyncHandler(async (req, res) => {
    const pool = getPool(req);
    const userId = getUserId(req);

    const {
      recipient_name,
      phone,
      address_label,
      province,
      city,
      district,
      subdistrict,
      postal_code,
      full_address,
      is_default,
    } = req.body;

    if (!recipient_name || !phone || !full_address) {
      return res.status(400).json({
        success: false,
        message: 'Recipient name, phone and full address are required.',
      });
    }

    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      if (is_default) {
        await client.query(
          `UPDATE customer_addresses
         SET is_default = false, updated_at = NOW()
         WHERE user_id = $1`,
          [userId]
        );
      }

      const result = await client.query(
        `INSERT INTO customer_addresses (
         id, user_id, recipient_name, phone, address_label,
         province, city, district, subdistrict, postal_code,
         full_address, is_default, created_at, updated_at
       )
       VALUES (
         $1, $2, $3, $4, $5,
         $6, $7, $8, $9, $10,
         $11, $12, NOW(), NOW()
       )
       RETURNING *`,
        [
          randomUUID(),
          userId,
          recipient_name,
          phone,
          address_label || 'Home',
          province || null,
          city || null,
          district || null,
          subdistrict || null,
          postal_code || null,
          full_address,
          Boolean(is_default),
        ]
      );

      await client.query('COMMIT');

      res.status(201).json({
        success: true,
        message: 'Address saved.',
        address: result.rows[0],
      });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  })
);

// PATCH /api/account/addresses/:id
router.patch(
  '/addresses/:id',
  asyncHandler(async (req, res) => {
    const pool = getPool(req);
    const userId = getUserId(req);
    const addressId = req.params.id;

    const allowedFields = [
      'recipient_name',
      'phone',
      'address_label',
      'province',
      'city',
      'district',
      'subdistrict',
      'postal_code',
      'full_address',
      'is_default',
    ];

    const updates = allowedFields.filter(
      (field) => req.body[field] !== undefined
    );

    if (!updates.length) {
      return res.status(400).json({
        success: false,
        message: 'No valid address fields supplied.',
      });
    }

    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      if (req.body.is_default === true) {
        await client.query(
          `UPDATE customer_addresses
         SET is_default = false, updated_at = NOW()
         WHERE user_id = $1`,
          [userId]
        );
      }

      const values = [addressId, userId];
      const assignments = updates.map((field, index) => {
        values.push(req.body[field]);
        return `${field} = $${index + 3}`;
      });

      assignments.push('updated_at = NOW()');

      const result = await client.query(
        `UPDATE customer_addresses
       SET ${assignments.join(', ')}
       WHERE id = $1 AND user_id = $2
       RETURNING *`,
        values
      );

      await client.query('COMMIT');

      if (!result.rows.length) {
        return res.status(404).json({
          success: false,
          message: 'Address not found.',
        });
      }

      res.json({
        success: true,
        message: 'Address updated.',
        address: result.rows[0],
      });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  })
);

// DELETE /api/account/addresses/:id
router.delete(
  '/addresses/:id',
  asyncHandler(async (req, res) => {
    const pool = getPool(req);
    const userId = getUserId(req);

    const result = await pool.query(
      `DELETE FROM customer_addresses
     WHERE id = $1 AND user_id = $2
     RETURNING id`,
      [req.params.id, userId]
    );

    if (!result.rows.length) {
      return res.status(404).json({
        success: false,
        message: 'Address not found.',
      });
    }

    res.json({
      success: true,
      message: 'Address deleted.',
    });
  })
);

// PUT /api/account/payment-preference
router.put(
  '/payment-preference',
  asyncHandler(async (req, res) => {
    const pool = getPool(req);
    const userId = getUserId(req);
    const { preferred_method } = req.body;

    if (!preferred_method) {
      return res.status(400).json({
        success: false,
        message: 'preferred_method is required.',
      });
    }

    const result = await pool.query(
      `INSERT INTO customer_payment_preferences
       (id, user_id, preferred_method, updated_at)
     VALUES ($1, $2, $3, NOW())
     ON CONFLICT (user_id)
     DO UPDATE SET
       preferred_method = EXCLUDED.preferred_method,
       updated_at = NOW()
     RETURNING *`,
      [randomUUID(), userId, preferred_method]
    );

    res.json({
      success: true,
      message: 'Preferred payment method saved.',
      preference: result.rows[0],
    });
  })
);

// GET /api/account/loyalty
router.get(
  '/loyalty',
  asyncHandler(async (req, res) => {
    const pool = getPool(req);
    const userId = getUserId(req);

    // Lifetime spend is calculated from successful/paid orders.
    const spendResult = await pool.query(
      `SELECT COALESCE(SUM(total_amount), 0) AS lifetime_spend
     FROM ecommerce_orders
     WHERE customer_user_id = $1
       AND LOWER(COALESCE(payment_status, '')) IN
           ('paid', 'settled', 'success', 'completed')`,
      [userId]
    );

    const lifetimeSpend = Number(spendResult.rows[0].lifetime_spend || 0);

    const tiersResult = await pool.query(
      `SELECT *
     FROM customer_loyalty_tiers
     ORDER BY min_lifetime_spend ASC`
    );

    const tiers = tiersResult.rows;
    const currentTier =
      [...tiers]
        .reverse()
        .find((tier) => lifetimeSpend >= Number(tier.min_lifetime_spend)) ||
      null;

    const nextTier =
      tiers.find((tier) => lifetimeSpend < Number(tier.min_lifetime_spend)) ||
      null;

    const pointsResult = await pool.query(
      `SELECT *
     FROM customer_loyalty_points
     WHERE user_id = $1
     ORDER BY created_at DESC`,
      [userId]
    );

    // Assumes points are stored as signed ledger entries:
    // positive for points earned, negative for points spent.
    const pointsBalance = pointsResult.rows.reduce(
      (total, entry) => total + Number(entry.points || 0),
      0
    );

    const rewardsResult = await pool.query(
      `SELECT *
     FROM customer_loyalty_rewards
     WHERE is_active = true
     ORDER BY points_required ASC`
    );

    const redemptionsResult = await pool.query(
      `SELECT
       rr.*,
       r.name AS reward_name,
       r.description AS reward_description
     FROM customer_reward_redemptions rr
     LEFT JOIN customer_loyalty_rewards r ON r.id = rr.reward_id
     WHERE rr.user_id = $1
     ORDER BY rr.created_at DESC`,
      [userId]
    );

    res.json({
      success: true,
      lifetime_spend: lifetimeSpend,
      current_tier: currentTier,
      next_tier: nextTier,
      points_balance: pointsBalance,
      points_history: pointsResult.rows,
      available_rewards: rewardsResult.rows,
      redemptions: redemptionsResult.rows,
    });
  })
);

export default router;
