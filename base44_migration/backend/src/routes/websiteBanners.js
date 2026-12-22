import express from 'express';
import { authenticateApiRequest, requireAdmin } from '../middleware/auth.js';

const router = express.Router();

const ALLOWED_FIELDS = [
  'title',
  'subtitle',
  'description',
  'image_url',
  'button_text',
  'button_link',
  'secondary_button_text',
  'secondary_button_link',
  'is_active',
];

// --------------------------------------
// PUBLIC: GET ACTIVE HOME BANNERS
// GET /api/website-banners
// --------------------------------------

router.get('/', async (req, res) => {
  try {
    const result = await req.app.locals.pool.query(
      `SELECT *
       FROM website_banners
       WHERE is_active = TRUE
       ORDER BY id ASC`
    );

    res.json(result.rows);
  } catch (error) {
    console.error('GET website banners:', error);

    res.status(500).json({
      message: 'Could not fetch website banners',
    });
  }
});

// --------------------------------------
// ADMIN: GET ALL BANNERS
// GET /api/website-banners/admin
// --------------------------------------

router.get('/admin', authenticateApiRequest, requireAdmin, async (req, res) => {
  try {
    const result = await req.app.locals.pool.query(
      `SELECT *
         FROM website_banners
         ORDER BY id ASC`
    );

    res.json(result.rows);
  } catch (error) {
    console.error('GET admin website banners:', error);

    res.status(500).json({
      message: 'Could not fetch banners',
    });
  }
});

// --------------------------------------
// ADMIN: CREATE OR UPDATE BANNER
// PUT /api/website-banners/:sectionKey
// --------------------------------------

router.put(
  '/:sectionKey',
  authenticateApiRequest,
  requireAdmin,
  async (req, res) => {
    const { sectionKey } = req.params;

    if (!/^[a-z0-9_-]+$/i.test(sectionKey)) {
      return res.status(400).json({
        message: 'Invalid banner section key',
      });
    }

    const data = Object.fromEntries(
      Object.entries(req.body || {}).filter(([key]) =>
        ALLOWED_FIELDS.includes(key)
      )
    );

    if (Object.keys(data).length === 0) {
      return res.status(400).json({
        message: 'No valid banner fields provided',
      });
    }

    if (data.is_active !== undefined && typeof data.is_active !== 'boolean') {
      return res.status(400).json({
        message: 'is_active must be true or false',
      });
    }

    try {
      const existing = await req.app.locals.pool.query(
        `SELECT id FROM website_banners
         WHERE section_key = $1`,
        [sectionKey]
      );

      let result;

      if (existing.rows.length > 0) {
        const columns = Object.keys(data);
        const values = Object.values(data);

        const setSQL = columns
          .map((column, index) => `"${column}" = $${index + 1}`)
          .join(', ');

        values.push(sectionKey);

        result = await req.app.locals.pool.query(
          `UPDATE website_banners
           SET ${setSQL}, updated_at = NOW()
           WHERE section_key = $${values.length}
           RETURNING *`,
          values
        );
      } else {
        const columns = ['section_key', ...Object.keys(data)];
        const values = [sectionKey, ...Object.values(data)];

        result = await req.app.locals.pool.query(
          `INSERT INTO website_banners
           (${columns.map((column) => `"${column}"`).join(', ')})
           VALUES (${values.map((_, index) => `$${index + 1}`).join(', ')})
           RETURNING *`,
          values
        );
      }

      res.json({
        message: 'Banner saved successfully',
        banner: result.rows[0],
      });
    } catch (error) {
      console.error('SAVE website banner:', error);

      res.status(500).json({
        message: 'Could not save website banner',
        error: error.message,
      });
    }
  }
);

export default router;
