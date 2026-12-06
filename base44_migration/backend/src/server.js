
import "dotenv/config";
import express from "express";
import cors from "cors";
import pg from "pg";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

const { Pool } = pg;
const app = express();

const PORT = process.env.PORT || 3000;

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is required");
}

if (!process.env.JWT_SECRET) {
  throw new Error("JWT_SECRET is required");
}

// ========================================
// 1. NEON DATABASE
// ========================================

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: false,
  },
});

pool.on("error", (error) => {
  console.error("Unexpected database error:", error);
});

// ========================================
// 2. GLOBAL CORS CONFIGURATION
// ========================================

const configuredOrigins = (
  process.env.FRONTEND_ORIGIN || ""
)
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const allowedOrigins = new Set([
  "http://localhost:5173",
  "http://localhost:3001",
  "https://base44sanmak2.onrender.com",
  ...configuredOrigins,
]);

const corsOptions = {
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.has(origin)) {
      return callback(null, true);
    }

    console.error("Blocked CORS origin:", origin);

    return callback(new Error("Origin not allowed by CORS"));
  },
  methods: [
    "GET",
    "HEAD",
    "POST",
    "PUT",
    "PATCH",
    "DELETE",
    "OPTIONS",
  ],
  allowedHeaders: [
    "Content-Type",
    "Authorization",
  ],
  credentials: true,
  optionsSuccessStatus: 204,
};

// MUST BE BEFORE ALL API ROUTES
app.use(cors(corsOptions));

app.use(express.json({ limit: "5mb" }));

// ========================================
// 3. DATABASE TABLE WHITELIST
// ========================================

const TABLES = {
  products: [
    "id", "name", "sku", "brand", "category",
    "quantity", "min_stock_level", "warehouse_location",
    "unit_price", "supplier", "image_url", "status",
    "is_favourite", "created_date", "updated_date",
    "created_by_id"
  ],

  product_categories: [
    "id", "name", "value", "color",
    "created_date", "updated_date", "created_by_id"
  ],

  suppliers: [
    "id", "name", "type", "category",
    "contact_name", "email", "phone", "address",
    "website", "payment_terms", "status", "notes",
    "is_favourite", "created_date", "updated_date",
    "created_by_id"
  ],

  supplier_categories: [
    "id", "name", "value",
    "created_date", "updated_date", "created_by_id"
  ],

  product_suppliers: [
    "id", "product_id", "product_name",
    "supplier_id", "supplier_name", "unit_price",
    "lead_time_days", "min_order_qty", "notes",
    "created_date", "updated_date", "created_by_id"
  ],

  customers: [
    "id", "name", "email", "phone", "company",
    "address", "customer_type", "status", "notes",
    "is_favourite", "created_date", "updated_date",
    "created_by_id"
  ],

  stock_movements: [
    "id", "product_id", "product_name", "type",
    "quantity", "reference", "supplier_id",
    "supplier_name", "customer_id", "customer_name",
    "unit_price", "purpose", "destination",
    "sale_price", "purchase_price", "profit",
    "notes", "created_date", "updated_date",
    "created_by_id"
  ],

  customer_transactions: [
    "id", "customer_id", "customer_name",
    "purpose", "date", "reference", "status",
    "notes", "items", "total_value",
    "created_date", "updated_date", "created_by_id"
  ],

  warehouse_zones: [
    "id", "name", "code", "description",
    "capacity", "created_date", "updated_date",
    "created_by_id"
  ],
};

// ========================================
// 4. AUTHENTICATION
// ========================================

const auth = (req, res, next) => {
  try {
    const header = req.headers.authorization || "";
    const token = header.replace(/^Bearer\s+/i, "");

    if (!token) {
      return res.status(401).json({
        message: "Sign in required",
      });
    }

    req.user = jwt.verify(
      token,
      process.env.JWT_SECRET
    );

    next();
  } catch (error) {
    return res.status(401).json({
      message: "Session expired. Please sign in again.",
    });
  }
};

const requireAdmin = (req, res, next) => {
  if (req.user?.role !== "admin") {
    return res.status(403).json({
      message: "Administrator access required",
    });
  }

  next();
};

const tokenFor = (user) => {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
    },
    process.env.JWT_SECRET,
    { expiresIn: "7d" }
  );
};

const asyncHandler = (fn) => {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

// ========================================
// 5. HEALTH CHECK
// ========================================

app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "StockFlow API is running",
  });
});

app.get(
  "/api/health",
  asyncHandler(async (req, res) => {
    await pool.query("SELECT 1");

    res.json({
      success: true,
      database: "connected",
    });
  })
);

// ========================================
// 6. REGISTER
// ========================================

app.post(
  "/api/auth/register",
  asyncHandler(async (req, res) => {
    const { name, email, password } = req.body || {};

    if (!name || !email || !password || password.length < 8) {
      return res.status(400).json({
        message: "Name, email and password (minimum 8 characters) are required",
      });
    }

    const count = await pool.query(
      "SELECT COUNT(*)::int AS count FROM app_users"
    );

    const role =
      count.rows[0].count === 0 ? "admin" : "user";

    const hash = await bcrypt.hash(password, 12);

    const result = await pool.query(
      `INSERT INTO app_users
       (name, email, password_hash, role)
       VALUES ($1, LOWER($2), $3, $4)
       RETURNING id, name, email, role`,
      [name, email, hash, role]
    );

    const user = result.rows[0];

    res.status(201).json({
      user,
      token: tokenFor(user),
    });
  })
);

// ========================================
// 7. LOGIN
// ========================================

app.post(
  "/api/auth/login",
  asyncHandler(async (req, res) => {
    const { email, password } = req.body || {};

    const result = await pool.query(
      `SELECT id, name, email, role, password_hash
       FROM app_users
       WHERE email = LOWER($1)`,
      [email || ""]
    );

    const user = result.rows[0];

    if (
      !user ||
      !(await bcrypt.compare(password || "", user.password_hash))
    ) {
      return res.status(401).json({
        message: "Incorrect email or password",
      });
    }

    delete user.password_hash;

    res.json({
      user,
      token: tokenFor(user),
    });
  })
);

// ========================================
// 8. CURRENT USER
// ========================================

app.get(
  "/api/auth/me",
  auth,
  asyncHandler(async (req, res) => {
    const result = await pool.query(
      `SELECT id, name, email, role
       FROM app_users
       WHERE id = $1`,
      [req.user.id]
    );

    if (!result.rowCount) {
      return res.status(401).json({
        message: "Account no longer exists",
      });
    }

    res.json({
      user: result.rows[0],
    });
  })
);

// ========================================
// 9. DATABASE HELPERS
// ========================================

function safeWhere(table, filter = {}, start = 1) {
  const columns = TABLES[table];

  const entries = Object.entries(filter).filter(
    ([key, value]) =>
      columns.includes(key) &&
      value !== undefined &&
      value !== null
  );

  return {
    sql: entries.length
      ? " WHERE " +
        entries
          .map(([key], index) => `"${key}" = $${start + index}`)
          .join(" AND ")
      : "",

    values: entries.map(([, value]) => value),
  };
}

function validTable(req, res, next) {
  if (!TABLES[req.params.table]) {
    return res.status(404).json({
      message: "Unknown data resource",
    });
  }

  next();
}

function getFilter(req) {
  try {
    return JSON.parse(req.query.filter || "{}");
  } catch {
    throw new Error("Invalid filter JSON");
  }
}

// ========================================
// 10. GENERIC DATABASE API
// ========================================

// 
app.use("/api/:table", validTable);

// GET COUNT
app.get(
  "/api/:table/count",
  asyncHandler(async (req, res) => {
    const table = req.params.table;

    const { sql, values } = safeWhere(
      table,
      getFilter(req)
    );

    const result = await pool.query(
      `SELECT COUNT(*)::int AS count FROM "${table}"${sql}`,
      values
    );

    res.json({
      count: result.rows[0].count,
    });
  })
);

// GET ALL RECORDS
app.get(
  "/api/:table",
  asyncHandler(async (req, res) => {
    const table = req.params.table;

    const { sql, values } = safeWhere(
      table,
      getFilter(req)
    );

    let order = "";

    if (req.query.sort) {
      const raw = String(req.query.sort);
      const descending = raw.startsWith("-");
      const column = raw.replace(/^[-+]/, "");

      if (TABLES[table].includes(column)) {
        order = ` ORDER BY "${column}" ${
          descending ? "DESC" : "ASC"
        }`;
      }
    }

    const limit = Math.min(
      Math.max(parseInt(req.query.limit || "500", 10) || 500, 1),
      1000
    );

    const result = await pool.query(
      `SELECT * FROM "${table}"${sql}${order} LIMIT ${limit}`,
      values
    );

    res.json(result.rows);
  })
);

// GET ONE RECORD
app.get(
  "/api/:table/:id",
  asyncHandler(async (req, res) => {
    const result = await pool.query(
      `SELECT * FROM "${req.params.table}" WHERE id = $1`,
      [req.params.id]
    );

    if (!result.rowCount) {
      return res.status(404).json({
        message: "Record not found",
      });
    }

    res.json(result.rows[0]);
  })
);

// CREATE RECORD
app.post(
  "/api/:table",
  // requireAdmin,
  asyncHandler(async (req, res) => {
    const table = req.params.table;

    const data = {
      ...req.body,
      // created_by_id: req.user.id,
    };

    const entries = Object.entries(data).filter(
      ([key, value]) =>
        TABLES[table].includes(key) &&
        value !== undefined
    );

    if (!entries.length) {
      return res.status(400).json({
        message: "No valid fields supplied",
      });
    }

    const columns = entries
      .map(([key]) => `"${key}"`)
      .join(", ");

    const placeholders = entries
      .map((_, index) => `$${index + 1}`)
      .join(", ");

    const result = await pool.query(
      `INSERT INTO "${table}" (${columns})
       VALUES (${placeholders})
       RETURNING *`,
      entries.map(([, value]) => value)
    );

    res.status(201).json(result.rows[0]);
  })
);

// BULK CREATE
app.post(
  "/api/:table/bulk",
  // requireAdmin,
  asyncHandler(async (req, res) => {
    const table = req.params.table;
    const rows = Array.isArray(req.body) ? req.body : [];

    if (!rows.length) {
      return res.json([]);
    }

    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      const output = [];

      for (const row of rows) {
        const data = {
          ...row,
          // created_by_id: req.user.id,
        };

        const entries = Object.entries(data).filter(
          ([key, value]) =>
            TABLES[table].includes(key) &&
            value !== undefined
        );

        if (!entries.length) continue;

        const columns = entries
          .map(([key]) => `"${key}"`)
          .join(", ");

        const placeholders = entries
          .map((_, index) => `$${index + 1}`)
          .join(", ");

        const result = await client.query(
          `INSERT INTO "${table}" (${columns})
           VALUES (${placeholders})
           RETURNING *`,
          entries.map(([, value]) => value)
        );

        output.push(result.rows[0]);
      }

      await client.query("COMMIT");

      res.status(201).json(output);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  })
);

// BULK UPDATE
app.patch(
  "/api/:table/bulk",
  // requireAdmin,
  asyncHandler(async (req, res) => {
    const table = req.params.table;

    const { filter = {}, data = {} } = req.body || {};

    const patch = Object.entries(data).filter(
      ([key, value]) =>
        TABLES[table].includes(key) &&
        !["id", "created_date", "created_by_id"].includes(key) &&
        value !== undefined
    );

    if (!patch.length) {
      return res.status(400).json({
        message: "No valid update fields",
      });
    }

    const where = safeWhere(
      table,
      filter,
      patch.length + 1
    );

    const set = patch
      .map(([key], index) => `"${key}" = $${index + 1}`)
      .join(", ");

    const result = await pool.query(
      `UPDATE "${table}" SET ${set}${where.sql} RETURNING *`,
      [
        ...patch.map(([, value]) => value),
        ...where.values,
      ]
    );

    res.json(result.rows);
  })
);

// UPDATE ONE RECORD
app.patch(
  "/api/:table/:id",
  // requireAdmin,
  asyncHandler(async (req, res) => {
    const table = req.params.table;

    const entries = Object.entries(req.body || {}).filter(
      ([key, value]) =>
        TABLES[table].includes(key) &&
        !["id", "created_date", "created_by_id"].includes(key) &&
        value !== undefined
    );

    if (!entries.length) {
      return res.status(400).json({
        message: "No valid update fields",
      });
    }

    const set = entries
      .map(([key], index) => `"${key}" = $${index + 1}`)
      .join(", ");

    const result = await pool.query(
      `UPDATE "${table}"
       SET ${set}
       WHERE id = $${entries.length + 1}
       RETURNING *`,
      [
        ...entries.map(([, value]) => value),
        req.params.id,
      ]
    );

    if (!result.rowCount) {
      return res.status(404).json({
        message: "Record not found",
      });
    }

    res.json(result.rows[0]);
  })
);

// BULK DELETE
app.delete(
  "/api/:table/bulk",
  // requireAdmin,
  asyncHandler(async (req, res) => {
    const table = req.params.table;

    const { sql, values } = safeWhere(
      table,
      req.body?.filter || {}
    );

    await pool.query(
      `DELETE FROM "${table}"${sql}`,
      values
    );

    res.status(204).end();
  })
);

// DELETE ONE RECORD
app.delete(
  "/api/:table/:id",
  // requireAdmin,
  asyncHandler(async (req, res) => {
    await pool.query(
      `DELETE FROM "${req.params.table}" WHERE id = $1`,
      [req.params.id]
    );

    res.status(204).end();
  })
);

// ========================================
// 11. ERROR HANDLER
// ========================================

app.use((error, req, res, next) => {
  console.error("API error:", error);

  if (res.headersSent) {
    return next(error);
  }

  if (error.message === "Origin not allowed by CORS") {
    return res.status(403).json({
      message: "Origin not allowed by CORS",
    });
  }

  res.status(500).json({
    message: "Internal server error",
    error:
      process.env.NODE_ENV === "development"
        ? error.message
        : undefined,
  });
});

// ========================================
// 12. START SERVER
// ========================================

app.listen(PORT, () => {
  console.log(`StockFlow API listening on port ${PORT}`);
  console.log("Allowed frontend origins:", [
    ...allowedOrigins,
  ]);
});
