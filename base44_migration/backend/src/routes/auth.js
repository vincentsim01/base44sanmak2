
import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import {
  authenticateToken,
  requireAdmin,
} from "../middleware/auth.js";

const router = express.Router();

// --------------------------------------
// LOGIN
// POST /api/auth/login
// --------------------------------------

router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body || {};

    if (!email || !password) {
      return res.status(400).json({
        message: "Email and password are required",
      });
    }

    if (!process.env.JWT_SECRET) {
      console.error("JWT_SECRET is not configured");

      return res.status(500).json({
        message: "Authentication is not configured",
      });
    }

    const pool = req.app.locals.pool;

    if (!pool) {
      return res.status(500).json({
        message: "Database connection unavailable",
      });
    }

    const result = await pool.query(
      `SELECT id, name, email, password_hash, role, is_active
       FROM app_users
       WHERE LOWER(email) = LOWER($1)
       LIMIT 1`,
      [String(email).trim()]
    );

    const user = result.rows[0];

    if (!user || !user.is_active) {
      return res.status(401).json({
        message: "Invalid email or password",
      });
    }

    const passwordMatches = await bcrypt.compare(
      String(password),
      user.password_hash
    );

    if (!passwordMatches) {
      return res.status(401).json({
        message: "Invalid email or password",
      });
    }

    const token = jwt.sign(
      {
        id: user.id,
      },
      process.env.JWT_SECRET,
      {
        expiresIn: "8h",
      }
    );

    return res.json({
      message: "Login successful",
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });

  } catch (error) {
    console.error("POST /api/auth/login:", error);

    return res.status(500).json({
      message: "Could not log in",
    });
  }
});

// --------------------------------------
// CURRENT USER
// GET /api/auth/me
// --------------------------------------

router.get(
  "/me",
  authenticateToken,
  (req, res) => {
    return res.json({
      user: req.user,
    });
  }
);

// --------------------------------------
// REGISTER USER
// POST /api/auth/register
// ADMIN ONLY
// --------------------------------------

router.post(
  "/register",
  authenticateToken,
  requireAdmin,
  async (req, res) => {
    try {
      const {
        name,
        email,
        password,
        role = "user",
      } = req.body || {};

      if (!name || !email || !password) {
        return res.status(400).json({
          message: "Name, email, and password are required",
        });
      }

      if (String(password).length < 8) {
        return res.status(400).json({
          message: "Password must contain at least 8 characters",
        });
      }

      if (!["admin", "user"].includes(role)) {
        return res.status(400).json({
          message: "Invalid user role",
        });
      }

      const pool = req.app.locals.pool;

      if (!pool) {
        return res.status(500).json({
          message: "Database connection unavailable",
        });
      }

      const cleanName = String(name).trim();
      const cleanEmail = String(email).trim().toLowerCase();

      if (!cleanName || !cleanEmail) {
        return res.status(400).json({
          message: "Name and email cannot be empty",
        });
      }

      const passwordHash = await bcrypt.hash(
        String(password),
        12
      );

      const result = await pool.query(
        `INSERT INTO app_users (
          id,
          name,
          email,
          password_hash,
          role,
          is_active,
          created_date,
          updated_date
        )
        VALUES (
          gen_random_uuid()::text,
          $1,
          $2,
          $3,
          $4,
          TRUE,
          NOW(),
          NOW()
        )
        RETURNING
          id,
          name,
          email,
          role,
          is_active,
          created_date`,
        [
          cleanName,
          cleanEmail,
          passwordHash,
          role,
        ]
      );

      return res.status(201).json({
        message: "User created successfully",
        user: result.rows[0],
      });

    } catch (error) {
      if (error.code === "23505") {
        return res.status(409).json({
          message: "Email address is already registered",
        });
      }

      console.error("POST /api/auth/register:", error);

      return res.status(500).json({
        message: "Could not create user",
      });
    }
  }
);

export default router;
