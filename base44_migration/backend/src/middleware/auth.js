import jwt from 'jsonwebtoken';

// --------------------------------------------------
// AUTHENTICATE TOKEN
// --------------------------------------------------

export const authenticateToken = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        message: 'Authentication required',
      });
    }

    const token = authHeader.split(' ')[1];

    if (!process.env.JWT_SECRET) {
      console.error('JWT_SECRET is missing');
      return res.status(500).json({
        message: 'Authentication configuration error',
      });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    if (!decoded.id) {
      return res.status(401).json({
        message: 'Invalid authentication token',
      });
    }

    const pool = req.app.locals.pool;

    const result = await pool.query(
      `SELECT * FROM app_users WHERE id = $1 LIMIT 1`,
      [decoded.id]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({
        message: 'User account not found',
      });
    }

    const user = result.rows[0];

    // Support common active-account fields if present.
    if (
      user.is_active === false ||
      user.active === false ||
      user.status === 'inactive' ||
      user.status === 'disabled'
    ) {
      return res.status(403).json({
        message: 'Your account is inactive',
      });
    }

    req.user = {
      id: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
    };

    next();
  } catch (error) {
    console.error('Authentication error:', error.message);

    return res.status(401).json({
      message: 'Invalid or expired token',
    });
  }
};

// Alias for compatibility with server.js imports.
export const authenticateApiRequest = authenticateToken;

// --------------------------------------------------
// ADMIN ACCESS
// --------------------------------------------------

export const requireAdmin = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({
      message: 'Authentication required',
    });
  }

  const role = String(req.user.role || '').toLowerCase();

  if (role !== 'admin' && role !== 'superadmin') {
    return res.status(403).json({
      message: 'Administrator access required',
    });
  }

  next();
};

// --------------------------------------------------
// USER ACCESS RESTRICTIONS
// --------------------------------------------------

export const restrictUserAccess = (req, res, next) => {
  try {
    if (!req.user) {
      return res.status(401).json({
        message: 'Authentication required',
      });
    }

    const role = String(req.user.role || '').toLowerCase();

    // Administrators can access all API resources.
    if (role === 'admin' || role === 'superadmin') {
      return next();
    }

    const path = req.path || '';
    const resource = path.split('/').filter(Boolean)[0] || '';

    // Ecommerce has its own customer ownership checks
    // and administrator protection inside ecommerce.js.
    if (resource === 'ecommerce') {
      return next();
    }

    // POS routes are available to authenticated users.
    if (resource === 'pos') {
      return next();
    }

    // Ordinary users can only read general API resources.
    if (req.method === 'GET') {
      return next();
    }

    // Block other write operations for ordinary users.
    return res.status(403).json({
      message: 'You do not have permission to perform this action',
    });
  } catch (error) {
    console.error('Access restriction error:', error);

    return res.status(500).json({
      message: 'Internal server error',
    });
  }
};
