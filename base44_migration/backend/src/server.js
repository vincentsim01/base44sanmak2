
import "dotenv/config";
import express from "express";
import cors from "cors";
import pg from "pg";
import { randomUUID } from "node:crypto";
import { deleteStockMovement, updateStockMovement } from "./updateStockMovement.js";

const { Pool } = pg;

const app = express();
const PORT = process.env.PORT || 3000;

// --------------------------------------
// DATABASE CONNECTION
// --------------------------------------

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is required");
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: false,
  },
});

// --------------------------------------
// CORS CONFIGURATION
// --------------------------------------

const allowedOrigins = (
  process.env.FRONTEND_ORIGIN ||
  "http://localhost:5173,http://localhost:3001,https://base44sanmak2.vercel.app,https://base44sanmak2-l6uw.vercel.app"
)
  .split(",")
  .map((origin) => origin.trim().replace(/\/+$/, ""));

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests without an Origin header, such as server-to-server
      // requests and health checks.
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      return callback(new Error("Origin not allowed by CORS"));
    },
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type"],
  })
);

app.use(express.json({ limit: "10mb" }));

// --------------------------------------
// AUTHENTICATION DISABLED
// --------------------------------------

// Authentication is intentionally disabled in this version.
//
// The following are NOT being used:
// - JWT authentication
// - Login route
// - Registration route
// - Authorization middleware
// - Admin role restrictions
//
// If you enable authentication in the future, add the middleware
// and protect the relevant routes before making the API public.

// --------------------------------------
// DATABASE TABLES AND ALLOWED COLUMNS
// --------------------------------------

const TABLES = {
  suppliers: [
    "id",
    "name",
    "type",
    "contact_name",
    "email",
    "phone",
    "address",
    "website",
    "payment_terms",
    "status",
    "notes",
    "is_favourite",
    "created_date",
    "updated_date",
    "created_by_id",
  ],

  customers: [
  "id",
  "name",
  "email",
  "phone",
  "company",
  "address",
  "customer_type",
  "status",
  "notes",
  "is_favourite",
  "created_date",
  "updated_date",
  "created_by_id",
  ],

  supplier_categories: [
    "id",
    "name",
    "value",
    "created_date",
    "updated_date",
    "created_by_id",
  ],

  product_suppliers: [
    "id",
    "product_id",
    "product_name",
    "supplier_id",
    "supplier_name",
    "unit_price",
    "lead_time_days",
    "min_order_qty",
    "notes",
    "created_date",
    "updated_date",
    "created_by_id",
  ],

  products: [
    "id",
    "name",
    "sku",
    "brand",
    "category",
    "quantity",
    "min_stock_level",
    "warehouse_location",
    "unit_price",
    "supplier",
    "image_url",
    "status",
    "is_favourite",
    "created_date",
    "updated_date",
    "created_by_id",
  ],
  stock_movements: [
  "id",
  "product_id",
  "product_name",
  "movement_type",
  "quantity",
  "previous_quantity",
  "new_quantity",
  "reference",
  "notes",
  "warehouse_location",
  "created_date",
  "updated_date",
  "created_by_id",
],

  product_categories: [
    "id",
    "name",
    "value",
    "color",
    "created_date",
    "updated_date",
    "created_by_id",
  ],
};

// --------------------------------------
// HEALTH CHECK
// --------------------------------------

app.get("/", (req, res) => {
  res.json({
    message: "StockFlow API is running",
    authentication: "disabled",
  });
});

app.get("/api/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");

    res.json({
      status: "ok",
      database: "connected",
      authentication: "disabled",
    });
  } catch (error) {
    res.status(500).json({
      status: "error",
      database: "disconnected",
      message: error.message,
    });
  }
});

// --------------------------------------
// HELPER FUNCTIONS
// --------------------------------------

function isValidTable(table) {
  return Object.prototype.hasOwnProperty.call(TABLES, table);
}

function getAllowedColumns(table) {
  return TABLES[table];
}

function filterFields(table, body, exclude = []) {
  const allowedColumns = getAllowedColumns(table);

  return Object.fromEntries(
    Object.entries(body || {}).filter(
      ([key, value]) =>
        allowedColumns.includes(key) &&
        !exclude.includes(key) &&
        key !== "id" &&
        value !== undefined
    )
  );
}

// --------------------------------------
// GET ALL RECORDS
// Example: GET /api/products
// Example: GET /api/suppliers?limit=20
// Example: GET /api/products?sort=-created_date
// --------------------------------------

app.get("/api/:table", async (req, res) => {
  const { table } = req.params;

  if (!isValidTable(table)) {
    return res.status(404).json({
      message: "Table not found",
    });
  }

  try {
    const allowedColumns = getAllowedColumns(table);

    let sql = `SELECT * FROM "${table}"`;
    const values = [];
    const conditions = [];

    // Optional JSON filter:
    // ?filter={"status":"active"}
    if (req.query.filter) {
      let filter;

      try {
        filter = JSON.parse(req.query.filter);
      } catch {
        return res.status(400).json({
          message: "Invalid filter JSON",
        });
      }

      for (const [key, value] of Object.entries(filter)) {
        if (!allowedColumns.includes(key) || key === "id" && value === undefined) {
          continue;
        }

        values.push(value);
        conditions.push(`"${key}" = $${values.length}`);
      }
    }

    if (conditions.length > 0) {
      sql += ` WHERE ${conditions.join(" AND ")}`;
    }

    // Sorting:
    // ?sort=-created_date means newest first.
    // ?sort=name means alphabetical.
    const sortValue = req.query.sort || "-created_date";
    const descending = sortValue.startsWith("-");
    const sortColumn = descending ? sortValue.slice(1) : sortValue;

    if (allowedColumns.includes(sortColumn)) {
      sql += ` ORDER BY "${sortColumn}" ${descending ? "DESC" : "ASC"}`;
    } else if (allowedColumns.includes("created_date")) {
      sql += ` ORDER BY "created_date" DESC`;
    }

    // Optional limit
    const requestedLimit = Number.parseInt(req.query.limit, 10);

    if (Number.isFinite(requestedLimit) && requestedLimit > 0) {
      values.push(Math.min(requestedLimit, 500));
      sql += ` LIMIT $${values.length}`;
    }

    const result = await pool.query(sql, values);

    res.json(result.rows);
  } catch (error) {
    console.error(`GET /api/${table}:`, error);

    res.status(500).json({
      message: "Could not fetch records",
      error: error.message,
    });
  }
});

// --------------------------------------
// GET RECORD COUNT
// Example: GET /api/products/count
// --------------------------------------

app.get("/api/:table/count", async (req, res) => {
  const { table } = req.params;

  if (!isValidTable(table)) {
    return res.status(404).json({
      message: "Table not found",
    });
  }

  try {
    const result = await pool.query(
      `SELECT COUNT(*)::int AS count FROM "${table}"`
    );

    res.json(result.rows[0]);
  } catch (error) {
    console.error(`COUNT /api/${table}:`, error);

    res.status(500).json({
      message: "Could not count records",
      error: error.message,
    });
  }
});

// --------------------------------------
// GET ONE RECORD
// Example: GET /api/products/1
// --------------------------------------

app.get("/api/stock_movements/edit-capabilities", (req, res) => {
  res.json({ atomicStockMovementEdit: true });
});

app.get("/api/:table/:id", async (req, res) => {
  const { table, id } = req.params;

  if (!isValidTable(table)) {
    return res.status(404).json({
      message: "Table not found",
    });
  }

  try {
    const result = await pool.query(
      `SELECT * FROM "${table}" WHERE id = $1`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: "Record not found",
      });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error(`GET /api/${table}/${id}:`, error);

    res.status(500).json({
      message: "Could not fetch record",
      error: error.message,
    });
  }
});

// --------------------------------------
// CREATE RECORD
// Example: POST /api/products
// --------------------------------------


// --------------------------------------
// CREATE RECORD
// SPECIAL STOCK MOVEMENT HANDLING
// --------------------------------------

app.post("/api/:table", async (req, res) => {
  const { table } = req.params;

  if (!isValidTable(table)) {
    return res.status(404).json({
      message: "Table not found",
    });
  }

  // --------------------------------------
  // STOCK MOVEMENT: ATOMIC STOCK UPDATE
  // --------------------------------------


if (table === "stock_movements") {
  const client = await pool.connect();

  try {
    const {
      id,
      product_id,
      product_name,
      type,
      quantity,
      reference,
      supplier_id,
      supplier_name,
      customer_id,
      customer_name,
      unit_price,
      purpose,
      destination,
      sale_price,
      purchase_price,
      profit,
      notes,
      created_by_id,
    } = req.body;

    // 1. Validate movement data
    if (!product_id) {
      return res.status(400).json({
        message: "Product ID is required",
      });
    }

    if (!["inbound", "outbound"].includes(type)) {
      return res.status(400).json({
        message: "Movement type must be inbound or outbound",
      });
    }

    const amount = Math.abs(Number(quantity));

    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({
        message: "Quantity must be greater than zero",
      });
    }

    // 2. Start transaction
    await client.query("BEGIN");

    // 3. Lock product row to prevent simultaneous stock updates
    const productResult = await client.query(
      `SELECT id, name, quantity
       FROM products
       WHERE id = $1
       FOR UPDATE`,
      [product_id]
    );

    if (productResult.rows.length === 0) {
      await client.query("ROLLBACK");

      return res.status(404).json({
        message: "Product not found",
      });
    }

    const product = productResult.rows[0];

    const previousQuantity = Number(product.quantity || 0);

    // 4. Calculate new stock quantity
    const signedQuantity =
      type === "inbound" ? amount : -amount;

    const newQuantity = previousQuantity + signedQuantity;

    // 5. Prevent negative inventory
    if (newQuantity < 0) {
      await client.query("ROLLBACK");

      return res.status(400).json({
        message: `Insufficient stock. Available: ${previousQuantity}`,
      });
    }

    // 6. Update product quantity
    await client.query(
      `UPDATE products
       SET quantity = $1,
           status = $2,
           updated_date = NOW()
       WHERE id = $3`,
      [
        newQuantity,
        newQuantity <= 0 ? "out_of_stock" : "active",
        product_id,
      ]
    );

    // 7. Insert stock movement using your ACTUAL database columns
    const movementResult = await client.query(
      `INSERT INTO stock_movements (
        id,
        product_id,
        product_name,
        type,
        quantity,
        reference,
        supplier_id,
        supplier_name,
        customer_id,
        customer_name,
        unit_price,
        purpose,
        destination,
        sale_price,
        purchase_price,
        profit,
        notes,
        created_date,
        updated_date,
        created_by_id
      )
      VALUES (
        $1, $2, $3, $4, $5,
        $6, $7, $8, $9, $10,
        $11, $12, $13, $14, $15,
        $16, $17, NOW(), NOW(), $18
      )
      RETURNING *`,
      [
        id || randomUUID(),
        product_id,
        product_name || product.name,
        type,
        signedQuantity,
        reference || null,
        supplier_id || null,
        supplier_name || null,
        customer_id || null,
        customer_name || null,
        unit_price ?? null,
        purpose || null,
        destination || null,
        sale_price ?? null,
        purchase_price ?? null,
        profit ?? null,
        notes || null,
        created_by_id || null,
      ]
    );

    // 8. Commit both changes
    await client.query("COMMIT");

    return res.status(201).json({
      message: "Stock movement recorded successfully",
      movement: movementResult.rows[0],
      product: {
        ...product,
        quantity: newQuantity,
      },
    });

  } catch (error) {
    await client.query("ROLLBACK");

    console.error("Stock movement error:", error);

    return res.status(500).json({
      message: "Could not record stock movement",
      error: error.message,
    });

  } finally {
    client.release();
  }
}


  // --------------------------------------
  // NORMAL CREATE FOR OTHER TABLES
  // --------------------------------------

  try {
    const data = filterFields(table, req.body, [
      "created_date",
      "updated_date",
      "created_by_id",
    ]);

    if (table === "suppliers" || table === "products") {
      if (!data.name || !String(data.name).trim()) {
        return res.status(400).json({
          message: "Name is required",
        });
      }

      data.name = String(data.name).trim();
    }

    if (Object.keys(data).length === 0) {
      return res.status(400).json({
        message: "No valid fields provided",
      });
    }

    const columns = Object.keys(data);
    const values = Object.values(data);

    const columnSQL = columns
      .map(column => `"${column}"`)
      .join(", ");

    const placeholderSQL = columns
      .map((_, index) => `$${index + 1}`)
      .join(", ");

    const sql = `
      INSERT INTO "${table}" (${columnSQL})
      VALUES (${placeholderSQL})
      RETURNING *
    `;

    const result = await pool.query(sql, values);

    res.status(201).json(result.rows[0]);

  } catch (error) {
    console.error(`POST /api/${table}:`, error);

    res.status(500).json({
      message: "Could not create record",
      error: error.message,
    });
  }
});


// --------------------------------------
// UPDATE RECORD
// Example: PATCH /api/products/1
// --------------------------------------

app.patch("/api/:table/:id", async (req, res) => {
  const { table, id } = req.params;

  if (!isValidTable(table)) {
    return res.status(404).json({
      message: "Table not found",
    });
  }

  if (table === "stock_movements") {
    let client;
    try {
      client = await pool.connect();
      const movement = await updateStockMovement(client, id, req.body);
      return res.json(movement);
    } catch (error) {
      if (!error.status) console.error("Stock movement update error:", error);
      return res.status(error.status || 500).json({
        message: error.status ? error.message : "Could not update stock movement",
      });
    } finally {
      if (client) client.release();
    }
  }

  try {
    const data = filterFields(table, req.body, [
      "created_date",
      "updated_date",
      "created_by_id",
    ]);

    if (Object.keys(data).length === 0) {
      return res.status(400).json({
        message: "No valid fields provided",
      });
    }

    const columns = Object.keys(data);
    const values = Object.values(data);

    const setSQL = columns
      .map((column, index) => `"${column}" = $${index + 1}`)
      .join(", ");

    values.push(id);

    const result = await pool.query(
      `
        UPDATE "${table}"
        SET ${setSQL},
            "updated_date" = CURRENT_TIMESTAMP
        WHERE id = $${values.length}
        RETURNING *
      `,
      values
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: "Record not found",
      });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error(`PATCH /api/${table}/${id}:`, error);

    res.status(500).json({
      message: "Could not update record",
      error: error.message,
    });
  }
});

// --------------------------------------
// DELETE RECORD
// Example: DELETE /api/products/1
// --------------------------------------

app.delete("/api/stock_movements/:id/reverse", async (req, res) => {
  let client;
  try {
    client = await pool.connect();
    const record = await deleteStockMovement(client, req.params.id);
    return res.json({ message: "Stock movement deleted and stock reversed", record });
  } catch (error) {
    if (!error.status) console.error("Stock movement deletion error:", error);
    return res.status(error.status || 500).json({
      message: error.status ? error.message : "Could not delete stock movement",
    });
  } finally {
    if (client) client.release();
  }
});

app.delete("/api/:table/:id", async (req, res) => {
  const { table, id } = req.params;

  if (!isValidTable(table)) {
    return res.status(404).json({
      message: "Table not found",
    });
  }

  if (table === "stock_movements") {
    return res.status(405).json({
      message: "Use the stock movement reversal endpoint to delete a movement",
    });
  }

  try {
    const result = await pool.query(
      `DELETE FROM "${table}" WHERE id = $1 RETURNING *`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: "Record not found",
      });
    }

    res.json({
      message: "Record deleted successfully",
      record: result.rows[0],
    });
  } catch (error) {
    console.error(`DELETE /api/${table}/${id}:`, error);

    res.status(500).json({
      message: "Could not delete record",
      error: error.message,
    });
  }
});

// --------------------------------------
// ERROR HANDLER
// --------------------------------------

app.use((error, req, res, next) => {
  console.error("Server error:", error);

  if (error.message === "Origin not allowed by CORS") {
    return res.status(403).json({
      message: "Origin not allowed by CORS",
    });
  }

  res.status(500).json({
    message: "Internal server error",
  });
});

// --------------------------------------
// START SERVER
// --------------------------------------

app.listen(PORT, () => {
  console.log(`StockFlow API running on port ${PORT}`);
  console.log("Authentication: DISABLED");
});
