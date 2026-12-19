import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomUUID, randomBytes, createHash } from 'node:crypto';

import { authenticateToken } from '../middleware/auth.js';
import { sendWelcomeEmail } from '../email.js';

const router = express.Router();

const ACCESS_TOKEN_EXPIRY = '15m';
const REFRESH_TOKEN_DAYS = 30;

function hashRefreshToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function createAccessToken(user) {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET is missing');
  }

  return jwt.sign(
    {
      id: user.id,
      role: user.role,
    },
    process.env.JWT_SECRET,
    { expiresIn: ACCESS_TOKEN_EXPIRY }
  );
}

function createRefreshToken() {
  return randomBytes(48).toString('base64url');
}

function getRefreshExpiry() {
  const expiry = new Date();
  expiry.setDate(expiry.getDate() + REFRESH_TOKEN_DAYS);
  return expiry;
}

async function createSession(pool, user) {
  const accessToken = createAccessToken(user);
  const refreshToken = createRefreshToken();

  const accessTokenExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
  const refreshTokenExpiresAt = getRefreshExpiry();

  await pool.query(
    `INSERT INTO app_user_sessions (
      id,
      user_id,
      refresh_token_hash,
      expires_at
    )
    VALUES ($1, $2, $3, $4)`,
    [
      randomUUID(),
      user.id,
      hashRefreshToken(refreshToken),
      refreshTokenExpiresAt,
    ]
  );

  return {
    accessToken,
    // Keep "token" for compatibility with your existing frontend.
    token: accessToken,
    refreshToken,
    expiresIn: 900,
    accessTokenExpiresAt: accessTokenExpiresAt.toISOString(),
    refreshTokenExpiresAt: refreshTokenExpiresAt.toISOString(),
  };
}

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

    const tokens = await createSession(pool, user);

    return res.json({
      success: true,
      message: 'Login successful',
      ...tokens,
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
// REFRESH ACCESS TOKEN
// POST /api/auth/refresh
// ========================================

router.post('/refresh', async (req, res) => {
  try {
    const pool = req.app.locals.pool;
    const { refreshToken } = req.body;

    if (!refreshToken) {
      return res.status(400).json({
        message: 'Refresh token is required',
      });
    }

    const tokenHash = hashRefreshToken(refreshToken);

    const sessionResult = await pool.query(
      `SELECT
        s.id AS session_id,
        s.user_id,
        u.name,
        u.email,
        u.role,
        u.is_active
       FROM app_user_sessions s
       JOIN app_users u ON u.id = s.user_id
       WHERE s.refresh_token_hash = $1
         AND s.expires_at > NOW()
         AND s.revoked_at IS NULL
       LIMIT 1`,
      [tokenHash]
    );

    if (sessionResult.rows.length === 0) {
      return res.status(401).json({
        message: 'Invalid or expired refresh token. Please log in again.',
      });
    }

    const user = sessionResult.rows[0];

    if (!user.is_active) {
      return res.status(403).json({
        message: 'Account is inactive',
      });
    }

    // Rotate the refresh token.
    const newRefreshToken = createRefreshToken();
    const newRefreshExpiry = getRefreshExpiry();

    const updateResult = await pool.query(
      `UPDATE app_user_sessions
       SET refresh_token_hash = $1,
           expires_at = $2
       WHERE id = $3
         AND refresh_token_hash = $4
         AND revoked_at IS NULL
         AND expires_at > NOW()
       RETURNING id`,
      [
        hashRefreshToken(newRefreshToken),
        newRefreshExpiry,
        user.session_id,
        tokenHash,
      ]
    );

    if (updateResult.rows.length === 0) {
      return res.status(401).json({
        message:
          'Refresh token has already been used or expired. Please log in again.',
      });
    }

    const accessToken = createAccessToken(user);
    const accessTokenExpiresAt = new Date(Date.now() + 15 * 60 * 1000);

    return res.json({
      success: true,
      message: 'Token refreshed successfully',
      accessToken,
      token: accessToken,
      refreshToken: newRefreshToken,
      expiresIn: 900,
      accessTokenExpiresAt: accessTokenExpiresAt.toISOString(),
      refreshTokenExpiresAt: newRefreshExpiry.toISOString(),
    });
  } catch (error) {
    console.error('REFRESH TOKEN ERROR:', error);

    return res.status(500).json({
      message: 'Could not refresh token',
    });
  }
});

// ========================================
// LOGOUT
// POST /api/auth/logout
// ========================================

router.post('/logout', async (req, res) => {
  try {
    const pool = req.app.locals.pool;
    const { refreshToken } = req.body;

    if (refreshToken) {
      await pool.query(
        `UPDATE app_user_sessions
         SET revoked_at = NOW()
         WHERE refresh_token_hash = $1
           AND revoked_at IS NULL`,
        [hashRefreshToken(refreshToken)]
      );
    }

    return res.json({
      success: true,
      message: 'Logged out successfully',
    });
  } catch (error) {
    console.error('LOGOUT ERROR:', error);

    return res.status(500).json({
      message: 'Logout failed',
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
