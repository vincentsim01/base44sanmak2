import express from 'express';
import { authenticateApiRequest, requireAdmin } from '../middleware/auth.js';

const router = express.Router();

const ALLOWED_FIELDS = [
  'title',
  'slug',
  'category',
  'excerpt',
  'content',
  'cover_image_url',
  'author',
  'status',
  'is_featured',
];

function validatePost(data) {
  if (data.title !== undefined && !String(data.title).trim()) {
    return 'Title cannot be empty';
  }

  if (data.slug !== undefined && !String(data.slug).trim()) {
    return 'Slug cannot be empty';
  }

  if (
    data.status !== undefined &&
    !['draft', 'published'].includes(data.status)
  ) {
    return 'Status must be draft or published';
  }

  return null;
}

// ==========================================
// PUBLIC: GET ALL PUBLISHED BLOG POSTS
// GET /api/blog
// ==========================================

router.get('/', async (req, res) => {
  try {
    const result = await req.app.locals.pool.query(`
      SELECT
        id,
        title,
        slug,
        category,
        excerpt,
        cover_image_url,
        author,
        is_featured,
        published_at,
        created_at
      FROM public.blog_posts
      WHERE status = 'published'
      ORDER BY is_featured DESC, published_at DESC NULLS LAST
    `);

    res.json(result.rows);
  } catch (error) {
    console.error('Fetch public blog posts error:', error);
    res.status(500).json({
      message: 'Could not fetch blog posts',
    });
  }
});

// ==========================================
// ADMIN: GET ALL BLOG POSTS
// GET /api/blog/admin
// ==========================================

router.get('/admin', authenticateApiRequest, requireAdmin, async (req, res) => {
  try {
    const result = await req.app.locals.pool.query(`
        SELECT *
        FROM public.blog_posts
        ORDER BY created_at DESC
      `);

    res.json(result.rows);
  } catch (error) {
    console.error('Fetch admin blog posts error:', error);
    res.status(500).json({
      message: 'Could not fetch admin blog posts',
    });
  }
});

// ==========================================
// ADMIN: CREATE BLOG POST
// POST /api/blog
// ==========================================

router.post('/', authenticateApiRequest, requireAdmin, async (req, res) => {
  try {
    const data = Object.fromEntries(
      Object.entries(req.body || {}).filter(([key]) =>
        ALLOWED_FIELDS.includes(key)
      )
    );

    if (!data.title || !data.slug) {
      return res.status(400).json({
        message: 'Title and slug are required',
      });
    }

    const validationError = validatePost(data);

    if (validationError) {
      return res.status(400).json({
        message: validationError,
      });
    }

    const result = await req.app.locals.pool.query(
      `INSERT INTO public.blog_posts (
          title,
          slug,
          category,
          excerpt,
          content,
          cover_image_url,
          author,
          status,
          is_featured,
          published_at
        )
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,
          CASE WHEN $8 = 'published' THEN NOW() ELSE NULL END
        )
        RETURNING *`,
      [
        data.title.trim(),
        data.slug.trim(),
        data.category || 'Insight Sanmak',
        data.excerpt || '',
        data.content || '',
        data.cover_image_url || '',
        data.author || 'Sanmak',
        data.status || 'draft',
        data.is_featured === true,
      ]
    );

    res.status(201).json({
      message: 'Blog post created successfully',
      post: result.rows[0],
    });
  } catch (error) {
    console.error('Create blog post error:', error);

    if (error.code === '23505') {
      return res.status(409).json({
        message: 'This blog slug already exists',
      });
    }

    res.status(500).json({
      message: 'Could not create blog post',
    });
  }
});

// ==========================================
// ADMIN: UPDATE BLOG POST
// PUT /api/blog/:id
// ==========================================

router.put('/:id', authenticateApiRequest, requireAdmin, async (req, res) => {
  try {
    const data = Object.fromEntries(
      Object.entries(req.body || {}).filter(([key]) =>
        ALLOWED_FIELDS.includes(key)
      )
    );

    if (!Object.keys(data).length) {
      return res.status(400).json({
        message: 'No valid fields provided',
      });
    }

    const validationError = validatePost(data);

    if (validationError) {
      return res.status(400).json({
        message: validationError,
      });
    }

    if (data.title !== undefined) {
      data.title = String(data.title).trim();
    }

    if (data.slug !== undefined) {
      data.slug = String(data.slug).trim();
    }

    const fields = Object.keys(data);
    const values = Object.values(data);

    const assignments = fields.map(
      (field, index) => `"${field}" = $${index + 1}`
    );

    values.push(req.params.id);

    const result = await req.app.locals.pool.query(
      `UPDATE public.blog_posts
         SET ${assignments.join(', ')},
             published_at = CASE
               WHEN $${fields.length + 1} = 'published'
               THEN COALESCE(published_at, NOW())
               ELSE NULL
             END,
             updated_at = NOW()
         WHERE id = $${fields.length + 2}
         RETURNING *`,
      [...values, data.status || null, req.params.id]
    );

    if (!result.rows.length) {
      return res.status(404).json({
        message: 'Blog post not found',
      });
    }

    res.json({
      message: 'Blog post updated successfully',
      post: result.rows[0],
    });
  } catch (error) {
    console.error('Update blog post error:', error);

    if (error.code === '23505') {
      return res.status(409).json({
        message: 'This blog slug already exists',
      });
    }

    res.status(500).json({
      message: 'Could not update blog post',
    });
  }
});

// ==========================================
// ADMIN: DELETE BLOG POST
// DELETE /api/blog/:id
// ==========================================

router.delete(
  '/:id',
  authenticateApiRequest,
  requireAdmin,
  async (req, res) => {
    try {
      const result = await req.app.locals.pool.query(
        `DELETE FROM public.blog_posts
         WHERE id = $1
         RETURNING id`,
        [req.params.id]
      );

      if (!result.rows.length) {
        return res.status(404).json({
          message: 'Blog post not found',
        });
      }

      res.json({
        message: 'Blog post deleted successfully',
      });
    } catch (error) {
      console.error('Delete blog post error:', error);

      res.status(500).json({
        message: 'Could not delete blog post',
      });
    }
  }
);

// ==========================================
// PUBLIC: GET ONE PUBLISHED BLOG POST
// GET /api/blog/:slug
// Keep this route AFTER /admin.
// ==========================================

router.get('/:slug', async (req, res) => {
  try {
    const result = await req.app.locals.pool.query(
      `SELECT *
       FROM public.blog_posts
       WHERE slug = $1 AND status = 'published'
       LIMIT 1`,
      [req.params.slug]
    );

    if (!result.rows.length) {
      return res.status(404).json({
        message: 'Blog post not found',
      });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Fetch blog detail error:', error);

    res.status(500).json({
      message: 'Could not fetch blog post',
    });
  }
});

export default router;
