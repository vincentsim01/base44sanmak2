import express from 'express';
import { authenticateApiRequest, requireAdmin } from '../middleware/auth.js';

const router = express.Router();

const ALLOWED_FIELDS = [
  'page_title',
  'hero_label',
  'hero_title',
  'hero_description',
  'hero_image_url',
  'button_text',
  'button_link',
  'focus_title',
  'focus_description',
  'vision_title',
  'vision_description',
  'mission_title',
  'mission_description',
  'is_active',
];

// PUBLIC: GET /api/website-about
router.get('/', async (req, res) => {
  try {
    const result = await req.app.locals.pool.query(
      `SELECT * FROM public.website_about
       WHERE is_active = TRUE
       ORDER BY id ASC
       LIMIT 1`
    );

    res.json(result.rows[0] || null);
  } catch (error) {
    console.error('GET website about:', error);
    res.status(500).json({
      message: 'Could not fetch About Us content',
    });
  }
});

// ADMIN: GET /api/website-about/admin
router.get('/admin', authenticateApiRequest, requireAdmin, async (req, res) => {
  try {
    const result = await req.app.locals.pool.query(
      `SELECT * FROM public.website_about
         ORDER BY id ASC
         LIMIT 1`
    );

    res.json(result.rows[0] || null);
  } catch (error) {
    console.error('GET admin website about:', error);
    res.status(500).json({
      message: 'Could not fetch About Us content',
    });
  }
});

// ADMIN: PUT /api/website-about
router.put('/', authenticateApiRequest, requireAdmin, async (req, res) => {
  try {
    const data = Object.fromEntries(
      Object.entries(req.body || {}).filter(([key]) =>
        ALLOWED_FIELDS.includes(key)
      )
    );

    if (Object.keys(data).length === 0) {
      return res.status(400).json({
        message: 'No valid fields provided',
      });
    }

    if ('is_active' in data && typeof data.is_active !== 'boolean') {
      return res.status(400).json({
        message: 'is_active must be a boolean',
      });
    }

    const existing = await req.app.locals.pool.query(
      `SELECT id FROM public.website_about
         ORDER BY id ASC LIMIT 1`
    );

    let result;

    if (existing.rows.length > 0) {
      const fields = Object.keys(data);
      const values = Object.values(data);

      const assignments = fields
        .map((field, index) => `"${field}" = $${index + 1}`)
        .join(', ');

      result = await req.app.locals.pool.query(
        `UPDATE public.website_about
           SET ${assignments}, updated_at = NOW()
           WHERE id = $${fields.length + 1}
           RETURNING *`,
        [...values, existing.rows[0].id]
      );
    } else {
      const fields = Object.keys(data);
      const values = Object.values(data);

      const columns = fields.map((field) => `"${field}"`).join(', ');
      const placeholders = fields.map((_, index) => `$${index + 1}`).join(', ');

      result = await req.app.locals.pool.query(
        `INSERT INTO public.website_about (${columns})
           VALUES (${placeholders})
           RETURNING *`,
        values
      );
    }

    res.json({
      message: 'About Us content saved successfully',
      about: result.rows[0],
    });
  } catch (error) {
    console.error('SAVE website about:', error);
    res.status(500).json({
      message: 'Could not save About Us content',
    });
  }
});

export default router;
