import express from 'express';
import { authenticateApiRequest, requireAdmin } from '../middleware/auth.js';

const router = express.Router();

// Always use the same Neon pool as server.js
function getPool(req) {
  const pool = req.app.locals.pool;

  if (!pool) {
    throw new Error('Database connection pool not found in app.locals.pool');
  }

  return pool;
}

// ==========================================
// POST: Submit Contact Us message
// PUBLIC - No authentication required
// ==========================================

router.post('/', async (req, res) => {
  try {
    const pool = getPool(req);

    const { name, email, subject, message } = req.body;

    if (!name || !email || !subject || !message) {
      return res.status(400).json({
        success: false,
        message: 'Please complete all required fields.',
      });
    }

    const cleanName = String(name).trim();
    const cleanEmail = String(email).trim().toLowerCase();
    const cleanSubject = String(subject).trim();
    const cleanMessage = String(message).trim();

    if (
      cleanName.length > 150 ||
      cleanEmail.length > 255 ||
      cleanSubject.length > 255 ||
      cleanMessage.length > 10000
    ) {
      return res.status(400).json({
        success: false,
        message: 'One or more fields exceed the allowed length.',
      });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid email address.',
      });
    }

    const result = await pool.query(
      `INSERT INTO public.contact_messages
       (name, email, subject, message)
       VALUES ($1, $2, $3, $4)
       RETURNING id, created_at`,
      [cleanName, cleanEmail, cleanSubject, cleanMessage]
    );

    return res.status(201).json({
      success: true,
      message: 'Your message has been sent successfully.',
      data: result.rows[0],
    });
  } catch (error) {
    console.error('Contact submission error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to submit your message.',
      error: error.message,
    });
  }
});

// ==========================================
// GET: Retrieve all contact messages
// ADMIN ONLY
// ==========================================

router.get('/', authenticateApiRequest, requireAdmin, async (req, res) => {
  try {
    const pool = getPool(req);

    const result = await pool.query(
      `SELECT *
       FROM public.contact_messages
       ORDER BY created_at DESC`
    );

    res.json({
      success: true,
      data: result.rows,
    });
  } catch (error) {
    console.error('Get contact messages error:', error);

    res.status(500).json({
      success: false,
      message: 'Failed to retrieve messages.',
    });
  }
});

// ==========================================
// GET: Retrieve one message
// ADMIN ONLY
// ==========================================

router.get('/:id', authenticateApiRequest, requireAdmin, async (req, res) => {
  try {
    const pool = getPool(req);

    const result = await pool.query(
      `SELECT *
       FROM public.contact_messages
       WHERE id = $1`,
      [req.params.id]
    );

    if (!result.rows.length) {
      return res.status(404).json({
        success: false,
        message: 'Message not found.',
      });
    }

    res.json({
      success: true,
      data: result.rows[0],
    });
  } catch (error) {
    console.error('Get contact message error:', error);

    res.status(500).json({
      success: false,
      message: 'Failed to retrieve message.',
    });
  }
});

// ==========================================
// PATCH: Update message status / notes
// ADMIN ONLY
// ==========================================

router.patch('/:id', authenticateApiRequest, requireAdmin, async (req, res) => {
  try {
    const pool = getPool(req);

    const { status, admin_notes } = req.body;

    const allowedStatuses = ['unread', 'in_progress', 'resolved', 'spam'];

    if (status !== undefined && !allowedStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid message status.',
      });
    }

    if (
      admin_notes !== undefined &&
      (typeof admin_notes !== 'string' || admin_notes.length > 10000)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid admin notes.',
      });
    }

    if (status === undefined && admin_notes === undefined) {
      return res.status(400).json({
        success: false,
        message: 'No fields provided for update.',
      });
    }

    const result = await pool.query(
      `UPDATE public.contact_messages
       SET status = COALESCE($1, status),
           admin_notes = COALESCE($2, admin_notes),
           updated_at = NOW()
       WHERE id = $3
       RETURNING *`,
      [status ?? null, admin_notes ?? null, req.params.id]
    );

    if (!result.rows.length) {
      return res.status(404).json({
        success: false,
        message: 'Message not found.',
      });
    }

    res.json({
      success: true,
      data: result.rows[0],
    });
  } catch (error) {
    console.error('Update contact message error:', error);

    res.status(500).json({
      success: false,
      message: 'Failed to update message.',
    });
  }
});

// ==========================================
// DELETE: Delete contact message
// ADMIN ONLY
// ==========================================

router.delete(
  '/:id',
  authenticateApiRequest,
  requireAdmin,
  async (req, res) => {
    try {
      const pool = getPool(req);

      const result = await pool.query(
        `DELETE FROM public.contact_messages
       WHERE id = $1
       RETURNING id`,
        [req.params.id]
      );

      if (!result.rows.length) {
        return res.status(404).json({
          success: false,
          message: 'Message not found.',
        });
      }

      res.json({
        success: true,
        message: 'Contact message deleted successfully.',
      });
    } catch (error) {
      console.error('Delete contact message error:', error);

      res.status(500).json({
        success: false,
        message: 'Failed to delete message.',
      });
    }
  }
);

export default router;
