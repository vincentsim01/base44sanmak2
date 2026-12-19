import express from 'express';
import nodemailer from 'nodemailer';
import { authenticateApiRequest, requireAdmin } from '../middleware/auth.js';

const router = express.Router();

// ==========================================
// EMAIL CONFIGURATION
// ==========================================

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT || 587),
  secure: Number(process.env.SMTP_PORT) === 465,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

// ==========================================
// DATABASE CONNECTION
// ==========================================

function getPool(req) {
  const pool = req.app.locals.pool;

  if (!pool) {
    throw new Error('Database connection pool not found in app.locals.pool');
  }

  return pool;
}

// ==========================================
// HTML SECURITY
// ==========================================

function escapeHtml(value) {
  return String(value).replace(
    /[&<>"']/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[char]
  );
}

// ==========================================
// SEND CUSTOMER CONFIRMATION EMAIL
// ==========================================

async function sendContactConfirmation(name, email, subject) {
  if (
    !process.env.SMTP_HOST ||
    !process.env.SMTP_USER ||
    !process.env.SMTP_PASS
  ) {
    throw new Error('SMTP environment variables are not configured.');
  }

  await transporter.sendMail({
    from: process.env.SMTP_FROM || process.env.SMTP_USER,

    to: email,

    subject: 'We have received your message - Sanmak',

    text: `Dear ${name},

Thank you for contacting Santosa Makmur (Sanmak).

We have successfully received your enquiry.

Subject: ${subject}

Our customer service team will review your message and get back to you as soon as possible.

Thank you for your interest in Sanmak!

Best regards,
Sanmak Customer Service Team
https://santosamakmur.com`,

    html: `
      <div style="
        font-family: Arial, sans-serif;
        max-width: 600px;
        margin: auto;
        padding: 30px;
        color: #333;
        line-height: 1.6;
      ">
        <h2 style="color: #02BF2D;">
          Thank you for contacting Sanmak!
        </h2>

        <p>Dear ${escapeHtml(name)},</p>

        <p>
          Thank you for contacting
          <strong>Santosa Makmur (Sanmak)</strong>.
          We have successfully received your enquiry.
        </p>

        <div style="
          background: #f5f5f5;
          padding: 15px;
          border-radius: 8px;
          margin: 20px 0;
        ">
          <strong>Your enquiry subject:</strong><br/>
          ${escapeHtml(subject)}
        </div>

        <p>
          Our customer service team will review your message
          and get back to you as soon as possible.
        </p>

        <p>
          Thank you for your interest in Sanmak!
        </p>

        <p>
          Best regards,<br/>
          <strong>Sanmak Customer Service Team</strong>
        </p>

        <a
          href="https://santosamakmur.com"
          style="
            display: inline-block;
            background: #02BF2D;
            color: white;
            padding: 12px 20px;
            text-decoration: none;
            border-radius: 6px;
          "
        >
          Visit Sanmak
        </a>
      </div>
    `,
  });
}

// ==========================================
// POST: SUBMIT CONTACT MESSAGE
// PUBLIC - NO LOGIN REQUIRED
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

    // Save message to Neon PostgreSQL
    const result = await pool.query(
      `INSERT INTO public.contact_messages
       (name, email, subject, message)
       VALUES ($1, $2, $3, $4)
       RETURNING id, created_at`,
      [cleanName, cleanEmail, cleanSubject, cleanMessage]
    );

    // Send confirmation email to customer
    let emailSent = false;

    try {
      await sendContactConfirmation(cleanName, cleanEmail, cleanSubject);

      emailSent = true;

      console.log('Contact confirmation email sent:', cleanEmail);
    } catch (emailError) {
      console.error('Contact confirmation email failed:', emailError);
    }

    return res.status(201).json({
      success: true,
      message: 'Your message has been received successfully.',
      emailSent,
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
// GET: RETRIEVE ALL CONTACT MESSAGES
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
// GET: RETRIEVE ONE CONTACT MESSAGE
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
// PATCH: UPDATE MESSAGE STATUS / NOTES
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
// DELETE: CONTACT MESSAGE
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
