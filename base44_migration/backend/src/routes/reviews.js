import express from 'express';
import { randomUUID } from 'crypto';
import { authenticateApiRequest } from '../middleware/auth.js';

const router = express.Router();

const getPool = (req) => req.app.locals.pool;

const isAdmin = (user) => ['admin', 'super_admin'].includes(user?.role);

// GET: Retrieve published reviews
router.get('/', async (req, res) => {
  try {
    const pool = getPool(req);
    const { product_id } = req.query;

    let query = `
      SELECT *
      FROM public.reviews
      WHERE status = 'published'
    `;

    const values = [];

    if (product_id) {
      values.push(product_id);
      query += ` AND product_id = $1`;
    }

    query += ` ORDER BY created_date DESC`;

    const result = await pool.query(query, values);
    res.json(result.rows);
  } catch (error) {
    console.error('Get reviews error:', error);
    res.status(500).json({ error: 'Failed to retrieve reviews' });
  }
});

// GET: Retrieve reviews for a specific product
router.get('/product/:productId', async (req, res) => {
  try {
    const result = await getPool(req).query(
      `SELECT *
       FROM public.reviews
       WHERE product_id = $1
       AND status = 'published'
       ORDER BY created_date DESC`,
      [req.params.productId]
    );

    res.json(result.rows);
  } catch (error) {
    console.error('Get product reviews error:', error);
    res.status(500).json({ error: 'Failed to retrieve product reviews' });
  }
});

// GET: Retrieve one published review
router.get('/:id', async (req, res) => {
  try {
    const result = await getPool(req).query(
      `SELECT *
       FROM public.reviews
       WHERE id = $1 AND status = 'published'`,
      [req.params.id]
    );

    if (!result.rows.length) {
      return res.status(404).json({ error: 'Review not found' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Get review error:', error);
    res.status(500).json({ error: 'Failed to retrieve review' });
  }
});

// POST: Create a review (login required)
router.post('/', authenticateApiRequest, async (req, res) => {
  try {
    const pool = getPool(req);
    const { product_id, rating, title, comment } = req.body;

    if (!product_id || !rating || !comment?.trim()) {
      return res.status(400).json({
        error: 'Product, rating and comment are required',
      });
    }

    const numericRating = Number(rating);

    if (
      !Number.isInteger(numericRating) ||
      numericRating < 1 ||
      numericRating > 5
    ) {
      return res.status(400).json({
        error: 'Rating must be between 1 and 5',
      });
    }

    const product = await pool.query(
      `SELECT id FROM public.products WHERE id = $1`,
      [product_id]
    );

    if (!product.rows.length) {
      return res.status(404).json({ error: 'Product not found' });
    }

    const userId = req.user.id;
    const userName =
      req.user.name || req.user.full_name || req.user.email || 'Customer';

    const result = await pool.query(
      `INSERT INTO public.reviews
       (id, product_id, user_id, user_name, rating, title, comment, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'published')
       RETURNING *`,
      [
        randomUUID(),
        product_id,
        userId,
        userName,
        numericRating,
        title || null,
        comment.trim(),
      ]
    );

    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('Create review error:', error);
    res.status(500).json({ error: 'Failed to create review' });
  }
});

// PATCH: Update own review (admin can update any review)
router.patch('/:id', authenticateApiRequest, async (req, res) => {
  try {
    const pool = getPool(req);
    const { rating, title, comment } = req.body;

    const existing = await pool.query(
      `SELECT * FROM public.reviews WHERE id = $1`,
      [req.params.id]
    );

    if (!existing.rows.length) {
      return res.status(404).json({ error: 'Review not found' });
    }

    const review = existing.rows[0];
    const admin = isAdmin(req.user);

    if (String(review.user_id) !== String(req.user.id) && !admin) {
      return res.status(403).json({ error: 'Not allowed to edit this review' });
    }

    if (
      rating !== undefined &&
      (!Number.isInteger(Number(rating)) ||
        Number(rating) < 1 ||
        Number(rating) > 5)
    ) {
      return res.status(400).json({
        error: 'Rating must be between 1 and 5',
      });
    }

    if (comment !== undefined && !comment.trim()) {
      return res.status(400).json({ error: 'Comment cannot be empty' });
    }

    const result = await pool.query(
      `UPDATE public.reviews
       SET rating = COALESCE($1, rating),
           title = COALESCE($2, title),
           comment = COALESCE($3, comment),
           updated_date = NOW()
       WHERE id = $4
       RETURNING *`,
      [
        rating === undefined ? null : Number(rating),
        title === undefined ? null : title,
        comment === undefined ? null : comment.trim(),
        req.params.id,
      ]
    );

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Update review error:', error);
    res.status(500).json({ error: 'Failed to update review' });
  }
});

// DELETE: Delete own review (admin can delete any review)
router.delete('/:id', authenticateApiRequest, async (req, res) => {
  try {
    const pool = getPool(req);

    const existing = await pool.query(
      `SELECT user_id FROM public.reviews WHERE id = $1`,
      [req.params.id]
    );

    if (!existing.rows.length) {
      return res.status(404).json({ error: 'Review not found' });
    }

    const review = existing.rows[0];

    if (String(review.user_id) !== String(req.user.id) && !isAdmin(req.user)) {
      return res.status(403).json({
        error: 'Not allowed to delete this review',
      });
    }

    await pool.query(`DELETE FROM public.reviews WHERE id = $1`, [
      req.params.id,
    ]);

    res.json({ success: true, message: 'Review deleted successfully' });
  } catch (error) {
    console.error('Delete review error:', error);
    res.status(500).json({ error: 'Failed to delete review' });
  }
});

export default router;
