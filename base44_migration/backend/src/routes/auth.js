import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { authenticateToken } from '../middleware/auth.js';
import { sendWelcomeEmail } from '../email.js';

const router = express.Router();

// ========================================
// PUBLIC REGISTER
// POST /api/auth/register
// ========================================

router.post('/register', async (req, res) => {
  try {
    const pool = req.app.locals.pool;
    const { name, email, password } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({
        message: 'Name, email and password are required',
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        message: 'Password must contain at least 8 characters',
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const hash = await bcrypt.hash(password, 10);

    const result = await pool.query(
      `INSERT INTO app_users (
        id, name, email, password_hash, role,
        is_active, created_date, updated_date
      )
      VALUES ($1, $2, $3, $4, 'user', TRUE, NOW(), NOW())
      RETURNING id, name, email, role`,
      [randomUUID(), name.trim(), normalizedEmail, hash]
    );

    await sendWelcomeEmail(result.rows[0]);

    return res.status(201).json({
      success: true,
      message: 'Registration successful',
      user: result.rows[0],
    });
  } catch (error) {
    console.error('REGISTER ERROR:', error);

    if (error.code === '23505') {
      return res.status(409).json({
        message: 'Email already registered',
      });
    }

    return res.status(500).json({
      message: 'Registration failed',
      error: error.message,
    });
  }
});

// ========================================
// PUBLIC LOGIN
// POST /api/auth/login
// ========================================

router.post('/login', async (req, res) => {
  try {
    const pool = req.app.locals.pool;
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        message: 'Email and password are required',
      });
    }

    const result = await pool.query(
      `SELECT *
       FROM app_users
       WHERE LOWER(email) = LOWER($1)
       LIMIT 1`,
      [email.trim()]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({
        message: 'Invalid email or password',
      });
    }

    const user = result.rows[0];

    if (!user.is_active) {
      return res.status(403).json({
        message: 'Account is inactive',
      });
    }

    const validPassword = await bcrypt.compare(password, user.password_hash);

    if (!validPassword) {
      return res.status(401).json({
        message: 'Invalid email or password',
      });
    }

    if (!process.env.JWT_SECRET) {
      throw new Error('JWT_SECRET is missing');
    }

    const token = jwt.sign(
      {
        id: user.id,
        role: user.role,
      },
      process.env.JWT_SECRET,
      { expiresIn: '8h' }
    );

    return res.json({
      success: true,
      message: 'Login successful',
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    console.error('LOGIN ERROR:', error);

    return res.status(500).json({
      message: 'Login failed',
      error: error.message,
    });
  }
});

// ========================================
// GET CURRENT USER
// GET /api/auth/me
// ========================================

router.get('/me', authenticateToken, async (req, res) => {
  try {
    const pool = req.app.locals.pool;

    const result = await pool.query(
      `SELECT id, name, email, role, is_active
       FROM app_users
       WHERE id = $1`,
      [req.user.id]
    );

    if (result.rows.length === 0 || !result.rows[0].is_active) {
      return res.status(401).json({
        message: 'User not found or inactive',
      });
    }

    return res.json({
      success: true,
      user: result.rows[0],
    });
  } catch (error) {
    console.error('GET CURRENT USER ERROR:', error);

    return res.status(500).json({
      message: 'Could not retrieve user',
    });
  }
});

export default router;
