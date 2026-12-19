import express from 'express';
import { pool } from '../db.js';
import { authenticateToken, requireAdmin } from '../middleware/auth.js';

const router = express.Router();

// ==========================================
// POST: Submit Contact Us message
// Public endpoint
// ==========================================

router.post('/', async (req, res) => {
  try {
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
      `INSERT INTO contact_messages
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
    });
  }
});

// ==========================================
// GET: Retrieve all contact messages
// Admin only
// ==========================================

router.get('/', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT *
       FROM contact_messages
       ORDER BY created_at DESC`
    );

    res.json({
      success: true,
      data: result.rows,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Failed to retrieve messages.' });
  }
});

// ==========================================
// GET: Retrieve one message
// Admin only
// ==========================================

router.get('/:id', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM contact_messages WHERE id = $1',
      [req.params.id]
    );

    if (!result.rows.length) {
      return res.status(404).json({
        message: 'Message not found.',
      });
    }

    res.json({ success: true, data: result.rows[0] });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Failed to retrieve message.' });
  }
});

// ==========================================
// PATCH: Update message status / notes
// Admin only
// ==========================================

router.patch('/:id', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const { status, admin_notes } = req.body;

    const allowedStatuses = ['unread', 'in_progress', 'resolved', 'spam'];

    if (status !== undefined && !allowedStatuses.includes(status)) {
      return res.status(400).json({
        message: 'Invalid message status.',
      });
    }

    if (
      admin_notes !== undefined &&
      (typeof admin_notes !== 'string' || admin_notes.length > 10000)
    ) {
      return res.status(400).json({
        message: 'Invalid admin notes.',
      });
    }

    if (status === undefined && admin_notes === undefined) {
      return res.status(400).json({
        message: 'No fields provided for update.',
      });
    }

    const result = await pool.query(
      `UPDATE contact_messages
       SET status = COALESCE($1, status),
           admin_notes = COALESCE($2, admin_notes),
           updated_at = NOW()
       WHERE id = $3
       RETURNING *`,
      [status ?? null, admin_notes ?? null, req.params.id]
    );

    if (!result.rows.length) {
      return res.status(404).json({
        message: 'Message not found.',
      });
    }

    res.json({
      success: true,
      data: result.rows[0],
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Failed to update message.' });
  }
});

// ==========================================
// DELETE: Delete contact message
// Admin only
// ==========================================

router.delete('/:id', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const result = await pool.query(
      'DELETE FROM contact_messages WHERE id = $1 RETURNING id',
      [req.params.id]
    );

    if (!result.rows.length) {
      return res.status(404).json({
        message: 'Message not found.',
      });
    }

    res.json({
      success: true,
      message: 'Contact message deleted successfully.',
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Failed to delete message.' });
  }
});

export default router;
