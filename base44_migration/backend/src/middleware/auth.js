
import jwt from "jsonwebtoken";

export function authenticateApiRequest(req, res, next) {
  const isProductRead =
    (req.method === "GET" || req.method === "HEAD") &&
    /^\/products(?:\/[^/]+)?\/?$/i.test(req.path);

  if (isProductRead && !req.headers.authorization) return next();
  return authenticateToken(req, res, next);
}

export async function authenticateToken(req, res, next) {
  try {
    const header = req.headers.authorization || "";

    if (!header.startsWith("Bearer ")) {
      return res.status(401).json({
        message: "Authentication required",
      });
    }

    const token = header.slice(7);

    if (!process.env.JWT_SECRET) {
      throw new Error("JWT_SECRET is not configured");
    }

    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET
    );

    const pool = req.app.locals.pool;

    if (!pool) {
      return res.status(500).json({
        message: "Database connection unavailable",
      });
    }

    // Get the latest user information from Neon
    const result = await pool.query(
      `SELECT id, name, email, role, is_active
       FROM app_users
       WHERE id = $1`,
      [decoded.id]
    );

    if (
      result.rows.length === 0 ||
      !result.rows[0].is_active
    ) {
      return res.status(401).json({
        message: "Account is unavailable",
      });
    }

    // Make authenticated user available to API routes
    req.user = result.rows[0];

    next();

  } catch (error) {
    if (error.name === "TokenExpiredError") {
      return res.status(401).json({
        message: "Session expired. Please log in again.",
      });
    }

    if (error.name === "JsonWebTokenError") {
      return res.status(401).json({
        message: "Invalid authentication token",
      });
    }

    console.error("Authentication error:", error);

    return res.status(500).json({
      message: "Authentication failed",
    });
  }
}

const hiddenFromUsers = new Set([
  "suppliers",
  "customers",
  "customer_transactions",
  "product_suppliers",
]);

function stripSupplierFields(value) {
  if (Array.isArray(value)) return value.map(stripSupplierFields);
  if (!value || typeof value !== "object") return value;

  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !/supplier/i.test(key))
      .map(([key, item]) => [key, stripSupplierFields(item)])
  );
}

// Regular users can use POS and view products, but cannot change data
// or see supplier and customer information.
export function restrictUserAccess(req, res, next) {
  if (req.user?.role === "admin") return next();

  const [resource] = req.path.split("/").filter(Boolean);
  const isRead = req.method === "GET" || req.method === "HEAD";

  if (resource === "pos") return next();

  if (req.method === "POST" && resource === "warehouses") return next();

  if (req.method === "POST" && resource === "stock_movements") {
    req.body = Object.fromEntries(
      Object.entries(req.body || {}).filter(
        ([key]) => !/^(supplier|customer)_/.test(key)
      )
    );
    return next();
  }

  if (!isRead || hiddenFromUsers.has(resource)) {
    return res.status(403).json({
      message: "Administrator access required",
    });
  }

  if (resource === "products") {
    const json = res.json.bind(res);
    res.json = (body) => json(stripSupplierFields(body));
  }

  next();
}

// Only administrators can access protected admin routes
export function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== "admin") {
    return res.status(403).json({
      message: "Administrator access required",
    });
  }

  next();
}
