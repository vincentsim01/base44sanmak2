import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import pg from 'pg';
import ecommerceRoutes from './routes/ecommerce.js';
import shippingRoutes from './routes/shipping.js';
import xenditRoutes from './routes/xendit.js';
import accountRoutes from './routes/account.js';
import reviewRoutes from './routes/reviews.js';
import contactRoutes from './routes/contact.js';
import productMediaRoutes from './routes/productMedia.js';
import blogRoutes from './routes/blog.js';
import websiteAboutRoutes from './routes/websiteAbout.js';
import { randomUUID } from 'node:crypto';

import authRoutes from './routes/auth.js';
import {
  authenticateApiRequest,
  requireAdmin,
  restrictUserAccess,
} from './middleware/auth.js';
import posRoutes from './routes/pos.js';
import { deleteProductVariants } from './deleteProductVariants.js';
import websiteBannersRoutes from './routes/websiteBanners.js';

import {
  changeWarehouseStock,
  ensureWarehouseSchema,
  reconcileProductInventory,
  reconcileVariantInventory,
  resolveWarehouse,
  updateWarehouseQuantities,
  warehouseStockJson,
} from './warehouseStock.js';

import {
  deleteStockMovement,
  updateStockMovement,
} from './updateStockMovement.js';

const { Pool } = pg;

const app = express();
const PORT = process.env.PORT || 3000;

// --------------------------------------
// DATABASE CONNECTION
// --------------------------------------

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is required');
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: false,
  },
});

app.locals.pool = pool;

// --------------------------------------
// CORS CONFIGURATION
// --------------------------------------

// --------------------------------------
// CORS CONFIGURATION
// --------------------------------------

const defaultOrigins = [
  'http://localhost:5173',
  'http://localhost:3001',
  'https://base44sanmak2.vercel.app',
  'https://base44sanmak2-l6uw.vercel.app',
  'https://sanmakfork2.vercel.app',
];

// Combine Render environment variable with default origins.
// Do not let FRONTEND_ORIGIN override the default list.

const environmentOrigins = (process.env.FRONTEND_ORIGIN || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

const allowedOrigins = [
  ...new Set(
    [...defaultOrigins, ...environmentOrigins].map((origin) =>
      origin.replace(/\/+$/, '')
    )
  ),
];

console.log('Allowed CORS origins:', allowedOrigins);

const corsOptions = {
  origin: (origin, callback) => {
    // Allow server-to-server requests and requests without an Origin.
    if (!origin) {
      return callback(null, true);
    }

    const normalizedOrigin = origin.replace(/\/+$/, '');

    if (allowedOrigins.includes(normalizedOrigin)) {
      return callback(null, true);
    }

    console.error('Blocked CORS origin:', origin);

    return callback(new Error('Origin not allowed by CORS'));
  },

  methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],

  allowedHeaders: ['Content-Type', 'Authorization'],

  optionsSuccessStatus: 204,
};

// CORS must run BEFORE authentication and API routes.
app.use(cors(corsOptions));

// Explicitly handle browser preflight requests.
app.options(/.*/, cors(corsOptions));

app.use(express.json({ limit: '10mb' }));

// --------------------------------------
// PUBLIC HEALTH CHECK
// --------------------------------------

app.get('/', (req, res) => {
  res.json({
    message: 'StockFlow API is running',
    authentication: 'enabled',
  });
});

app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');

    res.json({
      status: 'ok',
      database: 'connected',
      authentication: 'enabled',
    });
  } catch (error) {
    res.status(500).json({
      status: 'error',
      database: 'disconnected',
      message: error.message,
    });
  }
});

// --------------------------------------
// AUTHENTICATION
// --------------------------------------

app.use('/api/contact', contactRoutes);
app.use('/api/auth', authRoutes);

// Website banner routes
app.use('/api/website-banners', websiteBannersRoutes);
app.use('/api/website-about', websiteAboutRoutes);
app.use('/api/blog', blogRoutes);

// Public shipping rates
app.use('/api/shipping', shippingRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/product-media', productMediaRoutes);

// Public Xendit webhook
app.use('/api/xendit', xenditRoutes);

// Public product GET requests
app.use('/api', (req, res, next) => {
  const isPublicProductRead =
    req.method === 'GET' &&
    (req.path === '/products' ||
      req.path === '/products/count' ||
      /^\/products\/[^/]+\/?$/.test(req.path) ||
      /^\/product-media\/product\/[^/]+\/?$/.test(req.path));

  if (isPublicProductRead) {
    return next();
  }

  return authenticateApiRequest(req, res, next);
});

// Customer account routes
app.use('/api/account', accountRoutes);

// Apply user restrictions
app.use('/api', (req, res, next) => {
  const isPublicProductRead =
    req.method === 'GET' &&
    (req.path === '/products' ||
      req.path === '/products/count' ||
      /^\/products\/[^/]+\/?$/.test(req.path));

  if (isPublicProductRead) {
    return next();
  }

  return restrictUserAccess(req, res, next);
});

app.use('/api/ecommerce', ecommerceRoutes);
app.use('/api/pos', posRoutes);

// Public shipping rate calculation.
app.use('/api/shipping', shippingRoutes);

// Xendit webhook - must be public (Xendit does not log in).
app.use('/api/xendit', xenditRoutes);

const isPublicProductRead = (req) => {
  return (
    req.method === 'GET' &&
    (req.path === '/products' || /^\/products\/[^/]+\/?$/.test(req.path))
  );
};

// app.use('/api', (req, res, next) => {
//   if (isPublicProductRead(req)) {
//     return next();
//   }

//   return authenticateApiRequest(req, res, next);
// });

// app.use('/api', (req, res, next) => {
//   if (isPublicProductRead(req)) {
//     return next();
//   }

//   return restrictUserAccess(req, res, next);
// });

// Authenticate protected API requests.
app.use('/api', (req, res, next) => {
  if (isPublicProductRead(req)) {
    return next();
  }

  return authenticateApiRequest(req, res, next);
});

// Customer account routes must be mounted AFTER authentication
// but BEFORE the general user access restriction.
app.use('/api/account', accountRoutes);

// Apply general restrictions to the remaining API routes.
app.use('/api', (req, res, next) => {
  if (isPublicProductRead(req)) {
    return next();
  }

  return restrictUserAccess(req, res, next);
});

app.use('/api/ecommerce', ecommerceRoutes);
app.use('/api/pos', posRoutes);

// --------------------------------------
// DATABASE TABLES
// --------------------------------------

const TABLES = {
  suppliers: [
    'id',
    'name',
    'type',
    'contact_name',
    'email',
    'phone',
    'address',
    'website',
    'payment_terms',
    'status',
    'notes',
    'is_favourite',
    'created_date',
    'updated_date',
    'created_by_id',
  ],

  customers: [
    'id',
    'name',
    'email',
    'phone',
    'company',
    'address',
    'customer_type',
    'status',
    'notes',
    'is_favourite',
    'created_date',
    'updated_date',
    'created_by_id',
  ],

  supplier_categories: [
    'id',
    'name',
    'value',
    'created_date',
    'updated_date',
    'created_by_id',
  ],

  product_suppliers: [
    'id',
    'product_id',
    'product_name',
    'supplier_id',
    'supplier_name',
    'unit_price',
    'lead_time_days',
    'min_order_qty',
    'notes',
    'created_date',
    'updated_date',
    'created_by_id',
  ],

  products: [
    'id',
    'name',
    'sku',
    'brand',
    'category',
    'quantity',
    'min_stock_level',
    'warehouse_location',
    'unit_price',
    'supplier',
    'image_url',
    'status',
    'is_favourite',
    'created_date',
    'updated_date',
    'created_by_id',
  ],

  product_variants: [
    'id',
    'product_id',
    'sku',
    'color',
    'quantity',
    'unit_price',
    'warehouse_location',
    'supplier',
    'image_url',
    'status',
    'created_date',
    'updated_date',
  ],

  stock_movements: [
    'id',
    'product_id',
    'variant_id',
    'product_name',
    'type',
    'quantity',
    'reference',
    'supplier_id',
    'supplier_name',
    'customer_id',
    'customer_name',
    'unit_price',
    'purpose',
    'destination',
    'sale_price',
    'purchase_price',
    'profit',
    'admin_fee_percent',
    'notes',
    'created_date',
    'updated_date',
    'created_by_id',
    'warehouse_id',
    'warehouse_name',
  ],

  warehouses: [
    'id',
    'name',
    'address',
    'description',
    'is_active',
    'created_date',
    'updated_date',
  ],

  product_categories: [
    'id',
    'name',
    'value',
    'color',
    'created_date',
    'updated_date',
    'created_by_id',
  ],
};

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
        key !== 'id' &&
        value !== undefined
    )
  );
}

// --------------------------------------
// GET ALL PRODUCTS WITH VARIANTS
// --------------------------------------

app.get('/api/products', async (req, res) => {
  console.log('GET /api/products called');

  try {
    const result = await pool.query(`
      SELECT
        p.*,

        COALESCE(
          (
            SELECT COALESCE(pm.thumbnail_url, pm.media_url)
            FROM product_media pm
            WHERE pm.product_id = p.id
              AND pm.variant_id IS NULL
  
            ORDER BY
              pm.is_primary DESC,
              pm.sort_order ASC,
              pm.created_at ASC
            LIMIT 1
          ),
          p.image_url
        ) AS general_image_url,

        COALESCE(
          json_agg(
            json_build_object(
              'id', pv.id,
              'product_id', pv.product_id,
              'sku', pv.sku,
              'color', pv.color,
              'quantity', pv.quantity,
              'unit_price', pv.unit_price,
              'warehouse_location', pv.warehouse_location,
              'supplier', pv.supplier,
              'image_url', pv.image_url,
              'status', pv.status,
              'created_date', pv.created_date,
              'updated_date', pv.updated_date,
              'warehouse_stock', ${warehouseStockJson}
            )
            ORDER BY pv.color
          ) FILTER (WHERE pv.id IS NOT NULL),
          '[]'::json
        ) AS variants

      FROM products p

      LEFT JOIN product_variants pv
        ON pv.product_id = p.id
        AND pv.archived_at IS NULL

      GROUP BY p.id
      ORDER BY p.created_date DESC NULLS LAST
    `);

    res.json(result.rows);
  } catch (error) {
    console.error('GET /api/products:', error);

    res.status(500).json({
      message: 'Could not fetch products with variants',
      error: error.message,
    });
  }
});

// --------------------------------------
// GET ONE PRODUCT WITH VARIANTS
// --------------------------------------

app.get('/api/products/:id', async (req, res) => {
  console.log(`GET /api/products/${req.params.id} called`);

  if (req.params.id === 'count') {
    try {
      const result = await pool.query(
        'SELECT COUNT(*)::int AS count FROM products'
      );

      return res.json(result.rows[0]);
    } catch (error) {
      return res.status(500).json({
        message: 'Could not count products',
        error: error.message,
      });
    }
  }

  try {
    const result = await pool.query(
      `
        SELECT
          p.*,

          COALESCE(
            (
              SELECT COALESCE(pm.thumbnail_url, pm.media_url)
              FROM product_media pm
              WHERE pm.product_id = p.id
                AND pm.variant_id IS NULL
                AND pm.media_type = 'image'
              ORDER BY
                pm.is_primary DESC,
                pm.sort_order ASC,
                pm.created_at ASC
              LIMIT 1
            ),
            p.image_url
          ) AS general_image_url,

          COALESCE(
            json_agg(
              json_build_object(
                'id', pv.id,
                'product_id', pv.product_id,
                'sku', pv.sku,
                'color', pv.color,
                'quantity', pv.quantity,
                'unit_price', pv.unit_price,
                'warehouse_location', pv.warehouse_location,
                'supplier', pv.supplier,
                'image_url', pv.image_url,
                'status', pv.status,
                'created_date', pv.created_date,
                'updated_date', pv.updated_date,
                'warehouse_stock', ${warehouseStockJson}
              )
              ORDER BY pv.color
            ) FILTER (WHERE pv.id IS NOT NULL),
            '[]'::json
          ) AS variants

        FROM products p

        LEFT JOIN product_variants pv
          ON pv.product_id = p.id
          AND pv.archived_at IS NULL

        WHERE p.id = $1
        GROUP BY p.id
      `,
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: 'Product not found',
      });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('GET /api/products/:id:', error);

    res.status(500).json({
      message: 'Could not fetch product',
      error: error.message,
    });
  }
});

// --------------------------------------
// CREATE PARENT PRODUCT + VARIANTS
// --------------------------------------

app.post('/api/products', async (req, res) => {
  console.log('POST /api/products called');

  const client = await pool.connect();

  try {
    const { variants = [], ...productBody } = req.body || {};

    const data = filterFields('products', productBody, [
      'created_date',
      'updated_date',
      'created_by_id',
    ]);

    data.created_by_id = req.user.id;

    if (!data.name || !String(data.name).trim()) {
      return res.status(400).json({
        message: 'Name is required',
      });
    }

    if (!Array.isArray(variants)) {
      return res.status(400).json({
        message: 'Variants must be an array',
      });
    }

    data.name = String(data.name).trim();

    const productId = randomUUID();

    await client.query('BEGIN');

    const productColumns = ['id', ...Object.keys(data)];
    const productValues = [productId, ...Object.values(data)];
    const productPlaceholders = productValues.map((_, i) => `$${i + 1}`);

    const productResult = await client.query(
      `
        INSERT INTO products (${productColumns.map((c) => `"${c}"`).join(', ')})
        VALUES (${productPlaceholders.join(', ')})
        RETURNING *
      `,
      productValues
    );

    const createdVariants = [];

    for (const variant of variants) {
      if (!variant || !String(variant.sku || '').trim()) {
        throw new Error('Every variant must have a SKU');
      }

      if (!String(variant.color || '').trim()) {
        throw new Error('Every variant must have a color');
      }

      const variantData = filterFields('product_variants', variant, [
        'created_date',
        'updated_date',
      ]);

      variantData.product_id = productId;
      variantData.sku = String(variantData.sku).trim();
      variantData.color = String(variantData.color).trim();

      const columns = Object.keys(variantData);
      const values = Object.values(variantData);
      const placeholders = values.map((_, i) => `$${i + 1}`);

      const result = await client.query(
        `
          INSERT INTO product_variants (${columns.map((c) => `"${c}"`).join(', ')})
          VALUES (${placeholders.join(', ')})
          RETURNING *
        `,
        values
      );

      createdVariants.push(result.rows[0]);
    }

    let createdProduct = productResult.rows[0];

    if (createdVariants.length > 0) {
      const totalResult = await client.query(
        `
          SELECT COALESCE(SUM(quantity), 0)::int AS total
          FROM product_variants
          WHERE product_id = $1
        `,
        [productId]
      );

      const totalQuantity = Number(totalResult.rows[0].total || 0);

      const updatedProduct = await client.query(
        `
          UPDATE products
          SET quantity = $1,
              status = $2,
              updated_date = NOW()
          WHERE id = $3
          RETURNING *
        `,
        [
          totalQuantity,
          totalQuantity <= 0 ? 'out_of_stock' : 'active',
          productId,
        ]
      );

      createdProduct = updatedProduct.rows[0];
    }

    await reconcileProductInventory(client, productId);

    await client.query('COMMIT');

    res.status(201).json({
      ...createdProduct,
      variants: createdVariants,
    });
  } catch (error) {
    await client.query('ROLLBACK');

    console.error('POST /api/products:', error);

    res.status(400).json({
      message: 'Could not create product',
      error: error.message,
    });
  } finally {
    client.release();
  }
});

// --------------------------------------
// ADD VARIANT TO EXISTING PRODUCT
// --------------------------------------

app.post('/api/products/:id/variants', async (req, res) => {
  console.log(`POST /api/products/${req.params.id}/variants called`);

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const productCheck = await client.query(
      'SELECT id FROM products WHERE id = $1 FOR UPDATE',
      [req.params.id]
    );

    if (productCheck.rows.length === 0) {
      await client.query('ROLLBACK');

      return res.status(404).json({
        message: 'Parent product not found',
      });
    }

    const data = filterFields('product_variants', req.body, [
      'created_date',
      'updated_date',
    ]);

    data.product_id = req.params.id;

    if (!data.sku || !String(data.sku).trim()) {
      await client.query('ROLLBACK');

      return res.status(400).json({
        message: 'Variant SKU is required',
      });
    }

    if (!data.color || !String(data.color).trim()) {
      await client.query('ROLLBACK');

      return res.status(400).json({
        message: 'Variant color is required',
      });
    }

    data.sku = String(data.sku).trim();
    data.color = String(data.color).trim();

    const columns = Object.keys(data);
    const values = Object.values(data);
    const placeholders = values.map((_, i) => `$${i + 1}`);

    const result = await client.query(
      `
        INSERT INTO product_variants (${columns.map((c) => `"${c}"`).join(', ')})
        VALUES (${placeholders.join(', ')})
        RETURNING *
      `,
      values
    );

    await reconcileProductInventory(client, req.params.id);

    await client.query(
      `
        UPDATE products
        SET quantity = (
          SELECT COALESCE(SUM(quantity), 0)::int
          FROM product_variants
          WHERE product_id = $1
        ),
        updated_date = NOW()
        WHERE id = $1
      `,
      [req.params.id]
    );

    await client.query('COMMIT');

    res.status(201).json(result.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK');

    console.error('POST /api/products/:id/variants:', error);

    res.status(400).json({
      message: 'Could not create product variant',
      error: error.message,
    });
  } finally {
    client.release();
  }
});

// --------------------------------------
// GET ALL RECORDS
// --------------------------------------

app.get('/api/:table', async (req, res) => {
  console.log(`GET /api/${req.params.table} called`);

  const { table } = req.params;

  if (!isValidTable(table)) {
    return res.status(404).json({
      message: 'Table not found',
    });
  }

  try {
    const allowedColumns = getAllowedColumns(table);

    let sql = `SELECT * FROM "${table}"`;

    const values = [];
    const conditions = [];

    if (table === 'product_variants') {
      conditions.push('archived_at IS NULL');
    }

    if (req.query.filter) {
      let filter;

      try {
        filter = JSON.parse(req.query.filter);
      } catch {
        return res.status(400).json({
          message: 'Invalid filter JSON',
        });
      }

      for (const [key, value] of Object.entries(filter)) {
        if (!allowedColumns.includes(key)) continue;

        values.push(value);
        conditions.push(`"${key}" = $${values.length}`);
      }
    }

    if (conditions.length > 0) {
      sql += ` WHERE ${conditions.join(' AND ')}`;
    }

    const sortValue = req.query.sort || '-created_date';
    const descending = sortValue.startsWith('-');
    const sortColumn = descending ? sortValue.slice(1) : sortValue;

    if (allowedColumns.includes(sortColumn)) {
      sql += ` ORDER BY "${sortColumn}" ${descending ? 'DESC' : 'ASC'}`;
    } else if (allowedColumns.includes('created_date')) {
      sql += ` ORDER BY "created_date" DESC`;
    }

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
      message: 'Could not fetch records',
      error: error.message,
    });
  }
});

// --------------------------------------
// GET RECORD COUNT
// --------------------------------------

app.get('/api/:table/count', async (req, res) => {
  console.log(`GET /api/${req.params.table}/count called`);

  const { table } = req.params;

  if (!isValidTable(table)) {
    return res.status(404).json({
      message: 'Table not found',
    });
  }

  try {
    const result = await pool.query(
      `SELECT COUNT(*)::int AS count FROM "${table}"${
        table === 'product_variants' ? ' WHERE archived_at IS NULL' : ''
      }`
    );

    res.json(result.rows[0]);
  } catch (error) {
    console.error(`COUNT /api/${table}:`, error);

    res.status(500).json({
      message: 'Could not count records',
      error: error.message,
    });
  }
});

// --------------------------------------
// STOCK MOVEMENT EDIT CAPABILITIES
// --------------------------------------

app.get('/api/stock_movements/edit-capabilities', (req, res) => {
  console.log('GET /api/stock_movements/edit-capabilities called');

  res.json({
    atomicStockMovementEdit: true,
  });
});

// --------------------------------------
// GET ONE RECORD
// --------------------------------------

app.get('/api/:table/:id', async (req, res) => {
  const { table, id } = req.params;

  if (!isValidTable(table)) {
    return res.status(404).json({
      message: 'Table not found',
    });
  }

  try {
    const result = await pool.query(
      `SELECT * FROM "${table}" WHERE id = $1${
        table === 'product_variants' ? ' AND archived_at IS NULL' : ''
      }`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: 'Record not found',
      });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error(`GET /api/${table}/${id}:`, error);

    res.status(500).json({
      message: 'Could not fetch record',
      error: error.message,
    });
  }
});

// --------------------------------------
// CREATE RECORD
// --------------------------------------

app.post('/api/:table', async (req, res) => {
  const { table } = req.params;

  console.log(`POST /api/${table} called`);

  if (!isValidTable(table)) {
    return res.status(404).json({
      message: 'Table not found',
    });
  }

  // ------------------------------------
  // STOCK MOVEMENT: ATOMIC STOCK UPDATE
  // ------------------------------------

  if (table === 'stock_movements') {
    const client = await pool.connect();

    try {
      const {
        id,
        product_id,
        variant_id,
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
        admin_fee_percent,
        notes,
        warehouse_id,
      } = req.body;

      if (!product_id) {
        return res.status(400).json({
          message: 'Product ID is required',
        });
      }

      if (!['inbound', 'outbound'].includes(type)) {
        return res.status(400).json({
          message: 'Movement type must be inbound or outbound',
        });
      }

      const amount = Math.abs(Number(quantity));

      const adminFeePercent =
        admin_fee_percent === undefined ||
        admin_fee_percent === null ||
        admin_fee_percent === ''
          ? null
          : Number(admin_fee_percent);

      if (
        adminFeePercent !== null &&
        (!Number.isFinite(adminFeePercent) ||
          adminFeePercent < 0 ||
          adminFeePercent >= 100)
      ) {
        return res.status(400).json({
          message: 'Admin fee must be at least 0 and below 100 percent',
        });
      }

      if (!Number.isFinite(amount) || amount <= 0) {
        return res.status(400).json({
          message: 'Quantity must be greater than zero',
        });
      }

      await client.query('BEGIN');

      const signedQuantity = type === 'inbound' ? amount : -amount;

      let product;
      let variant = null;
      let previousQuantity;
      let newQuantity;
      let warehouse = null;

      // VARIANT-LEVEL STOCK
      if (
        variant_id !== null &&
        variant_id !== undefined &&
        String(variant_id).trim() !== ''
      ) {
        warehouse = await resolveWarehouse(client, warehouse_id);

        const variantResult = await client.query(
          `
            SELECT
              pv.id AS variant_id,
              pv.product_id,
              pv.sku,
              pv.color,
              pv.quantity AS variant_quantity,
              p.id,
              p.name,
              p.quantity AS parent_quantity
            FROM product_variants pv
            JOIN products p ON p.id = pv.product_id
            WHERE pv.id = $1
              AND pv.product_id = $2
              AND pv.archived_at IS NULL
              AND COALESCE(pv.status, 'active') <> 'deleted'
            FOR UPDATE OF pv
          `,
          [String(variant_id).trim(), product_id]
        );

        if (variantResult.rows.length === 0) {
          await client.query('ROLLBACK');

          return res.status(404).json({
            message: 'Product variant not found for this product',
          });
        }

        const row = variantResult.rows[0];

        product = {
          id: row.id,
          name: row.name,
          quantity: row.parent_quantity,
        };

        variant = {
          id: row.variant_id,
          sku: row.sku,
          color: row.color,
        };

        previousQuantity = Number(row.variant_quantity || 0);
        newQuantity = previousQuantity + signedQuantity;

        if (newQuantity < 0) {
          await client.query('ROLLBACK');

          return res.status(400).json({
            message: `Insufficient variant stock. Available: ${previousQuantity}`,
          });
        }

        await changeWarehouseStock(client, {
          productId: product_id,
          variantId: variant.id,
          warehouse,
          delta: signedQuantity,
        });

        await client.query(
          `
            UPDATE product_variants
            SET quantity = $1,
                status = $2,
                updated_date = NOW()
            WHERE id = $3
          `,
          [
            newQuantity,
            newQuantity <= 0 ? 'out_of_stock' : 'active',
            variant.id,
          ]
        );

        await client.query(
          `
            UPDATE products AS p
            SET
              quantity = totals.total,
              status = CASE
                WHEN p.status IN ('active', 'out_of_stock')
                  THEN CASE
                    WHEN totals.total <= 0 THEN 'out_of_stock'
                    ELSE 'active'
                  END
                ELSE p.status
              END,
              updated_date = NOW()
            FROM (
              SELECT COALESCE(SUM(quantity), 0)::int AS total
              FROM product_variants
              WHERE product_id = $1
                AND archived_at IS NULL
            ) AS totals
            WHERE p.id = $1
          `,
          [product_id]
        );

        const parentResult = await client.query(
          'SELECT quantity FROM products WHERE id = $1',
          [product_id]
        );

        product.quantity = parentResult.rows[0].quantity;
      } else {
        // --------------------------------
        // LEGACY PRODUCT-LEVEL STOCK
        // --------------------------------
        // Only allow this when the product has NO active variants.
        // This prevents missing variant_id from changing parent stock.

        const productResult = await client.query(
          `
            SELECT id, name, quantity
            FROM products
            WHERE id = $1
            FOR UPDATE
          `,
          [product_id]
        );

        if (productResult.rows.length === 0) {
          await client.query('ROLLBACK');

          return res.status(404).json({
            message: 'Product not found',
          });
        }

        product = productResult.rows[0];

        const variantCheck = await client.query(
          `
            SELECT id
            FROM product_variants
            WHERE product_id = $1
              AND archived_at IS NULL
              AND COALESCE(status, 'active') <> 'deleted'
            LIMIT 1
          `,
          [product_id]
        );

        if (variantCheck.rows.length > 0) {
          await client.query('ROLLBACK');

          return res.status(400).json({
            message:
              'This product has variants. Please select a specific variant before recording Stock In or Stock Out.',
          });
        }

        previousQuantity = Number(product.quantity || 0);
        newQuantity = previousQuantity + signedQuantity;

        if (newQuantity < 0) {
          await client.query('ROLLBACK');

          return res.status(400).json({
            message: `Insufficient stock. Available: ${previousQuantity}`,
          });
        }

        await client.query(
          `
            UPDATE products
            SET quantity = $1,
                status = $2,
                updated_date = NOW()
            WHERE id = $3
          `,
          [
            newQuantity,
            newQuantity <= 0 ? 'out_of_stock' : 'active',
            product_id,
          ]
        );

        product.quantity = newQuantity;
      }

      const movementResult = await client.query(
        `
          INSERT INTO stock_movements (
            id, product_id, variant_id, product_name, type, quantity,
            reference, supplier_id, supplier_name, customer_id,
            customer_name, unit_price, purpose, destination, sale_price,
            purchase_price, profit, notes, created_date, updated_date,
            created_by_id, warehouse_id, warehouse_name, admin_fee_percent
          )
          VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11,
            $12, $13, $14, $15, $16, $17, $18, NOW(), NOW(),
            $19, $20, $21, $22
          )
          RETURNING *
        `,
        [
          id || randomUUID(),
          product_id,
          variant?.id || null,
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
          req.user.id,
          warehouse?.id || null,
          warehouse?.name || null,
          adminFeePercent,
        ]
      );

      await client.query('COMMIT');

      return res.status(201).json({
        message: 'Stock movement recorded successfully',
        movement: movementResult.rows[0],
        product: { ...product },
        variant: variant ? { ...variant, quantity: newQuantity } : null,
      });
    } catch (error) {
      await client.query('ROLLBACK');

      console.error('Stock movement error:', error);

      return res.status(error.status || 500).json({
        message: error.status
          ? error.message
          : 'Could not record stock movement',
        error: error.message,
      });
    } finally {
      client.release();
    }
  }

  // ------------------------------------
  // NORMAL CREATE
  // ------------------------------------

  try {
    const data = filterFields(table, req.body, [
      'created_date',
      'updated_date',
      'created_by_id',
    ]);

    if (getAllowedColumns(table).includes('created_by_id')) {
      data.created_by_id = req.user.id;
    }

    if (
      table === 'suppliers' ||
      table === 'products' ||
      table === 'warehouses'
    ) {
      if (!data.name || !String(data.name).trim()) {
        return res.status(400).json({
          message: 'Name is required',
        });
      }

      data.name = String(data.name).trim();
    }

    if (table === 'warehouses') {
      data.id = `warehouse-${randomUUID()}`;
      data.is_active = true;
    }

    if (Object.keys(data).length === 0) {
      return res.status(400).json({
        message: 'No valid fields provided',
      });
    }

    const columns = Object.keys(data);
    const values = Object.values(data);

    const sql = `
      INSERT INTO "${table}" (${columns.map((c) => `"${c}"`).join(', ')})
      VALUES (${values.map((_, i) => `$${i + 1}`).join(', ')})
      RETURNING *
    `;

    const result = await pool.query(sql, values);

    res.status(201).json(result.rows[0]);
  } catch (error) {
    if (table === 'warehouses' && error.code === '23505') {
      return res.status(409).json({
        message: 'A warehouse with this name already exists',
      });
    }

    console.error(`POST /api/${table}:`, error);

    res.status(500).json({
      message: 'Could not create record',
      error: error.message,
    });
  }
});

// --------------------------------------
// UPDATE PRODUCT VARIANT
// --------------------------------------

app.patch('/api/product-variants/:id', async (req, res) => {
  console.log(`PATCH /api/product-variants/${req.params.id} called`);

  const data = filterFields('product_variants', req.body, [
    'id',
    'product_id',
    'created_date',
    'updated_date',
  ]);

  if (Object.keys(data).length === 0) {
    return res.status(400).json({
      message: 'No valid variant fields provided',
    });
  }

  try {
    const columns = Object.keys(data);
    const values = Object.values(data);

    const setSQL = columns
      .map((column, i) => `"${column}" = $${i + 1}`)
      .join(', ');

    values.push(req.params.id);

    const result = await pool.query(
      `
        UPDATE product_variants
        SET ${setSQL}, updated_date = NOW()
        WHERE id = $${values.length}
          AND archived_at IS NULL
        RETURNING *
      `,
      values
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: 'Variant not found',
      });
    }

    await reconcileVariantInventory(pool, result.rows[0].id);

    res.json(result.rows[0]);
  } catch (error) {
    console.error('PATCH /api/product-variants/:id:', error);

    res.status(500).json({
      message: 'Could not update variant',
      error: error.message,
    });
  }
});

// --------------------------------------
// UPDATE PARENT PRODUCT + VARIANTS
// --------------------------------------

app.put('/api/products/:id', async (req, res) => {
  const client = await pool.connect();

  console.log('Updating product:', req.params.id);

  try {
    const {
      variants,
      removed_variant_ids = [],
      ...productBody
    } = req.body || {};

    if (variants !== undefined && !Array.isArray(variants)) {
      return res.status(400).json({
        message: 'Variants must be an array',
      });
    }

    const data = filterFields('products', productBody, [
      'created_date',
      'updated_date',
      'created_by_id',
    ]);

    if (data.name !== undefined && !String(data.name).trim()) {
      return res.status(400).json({
        message: 'Product name cannot be empty',
      });
    }

    if (Object.keys(data).length === 0 && variants === undefined) {
      return res.status(400).json({
        message: 'No valid product fields provided',
      });
    }

    if (data.name !== undefined) {
      data.name = String(data.name).trim();
    }

    await client.query('BEGIN');

    const parentCheck = await client.query(
      'SELECT id FROM products WHERE id = $1 FOR UPDATE',
      [req.params.id]
    );

    if (parentCheck.rows.length === 0) {
      const error = new Error('Product not found');
      error.status = 404;
      throw error;
    }

    if (Object.keys(data).length > 0) {
      const columns = Object.keys(data);

      const setSQL = columns
        .map((column, i) => `"${column}" = $${i + 1}`)
        .join(', ');

      const values = Object.values(data);
      values.push(req.params.id);

      await client.query(
        `
          UPDATE products
          SET ${setSQL}, updated_date = NOW()
          WHERE id = $${values.length}
        `,
        values
      );
    }

    for (const variant of variants || []) {
      if (
        !variant ||
        !String(variant.sku || '').trim() ||
        !String(variant.color || '').trim()
      ) {
        throw new Error('Every variant must have a color and SKU');
      }

      const variantData = filterFields('product_variants', variant, [
        'id',
        'product_id',
        'created_date',
        'updated_date',
      ]);

      variantData.sku = String(variantData.sku).trim();
      variantData.color = String(variantData.color).trim();

      if (variant.id) {
        const columns = Object.keys(variantData);

        const setSQL = columns
          .map((column, i) => `"${column}" = $${i + 1}`)
          .join(', ');

        const values = Object.values(variantData);
        values.push(variant.id, req.params.id);

        const result = await client.query(
          `
            UPDATE product_variants
            SET ${setSQL}, updated_date = NOW()
            WHERE id = $${values.length - 1}
              AND product_id = $${values.length}
              AND archived_at IS NULL
            RETURNING *
          `,
          values
        );

        if (result.rows.length === 0) {
          throw new Error(
            `Variant ${variant.id} was not found in this product`
          );
        }

        if (variant.warehouse_changes !== undefined) {
          await updateWarehouseQuantities(
            client,
            req.params.id,
            variant.id,
            variant.warehouse_changes,
            req.user.id
          );
        }
      } else {
        const insertData = {
          product_id: req.params.id,
          ...variantData,
        };

        const columns = Object.keys(insertData);
        const values = Object.values(insertData);
        const placeholders = values.map((_, i) => `$${i + 1}`);

        const result = await client.query(
          `
            INSERT INTO product_variants (${columns.map((c) => `"${c}"`).join(', ')})
            VALUES (${placeholders.join(', ')})
            RETURNING id
          `,
          values
        );

        if (variant.warehouse_changes !== undefined) {
          await updateWarehouseQuantities(
            client,
            req.params.id,
            result.rows[0].id,
            variant.warehouse_changes,
            req.user.id
          );
        }
      }
    }

    await deleteProductVariants(client, req.params.id, removed_variant_ids);

    await reconcileProductInventory(client, req.params.id);

    await client.query(
      `
        UPDATE products AS p
        SET
          quantity = totals.total,
          status = CASE
            WHEN p.status IN ('active', 'out_of_stock')
              THEN CASE
                WHEN totals.total <= 0 THEN 'out_of_stock'
                ELSE 'active'
              END
            ELSE p.status
          END,
          updated_date = NOW()
        FROM (
          SELECT
            COALESCE(SUM(pv.quantity), 0)::int AS total
          FROM product_variants pv
          WHERE pv.product_id = $1
            AND pv.archived_at IS NULL
        ) AS totals
        WHERE p.id = $1
      `,
      [req.params.id]
    );

    const updatedResult = await client.query(
      `
        SELECT
          p.*,
          COALESCE(
            json_agg(
              json_build_object(
                'id', pv.id,
                'product_id', pv.product_id,
                'sku', pv.sku,
                'color', pv.color,
                'quantity', pv.quantity,
                'unit_price', pv.unit_price,
                'warehouse_location', pv.warehouse_location,
                'supplier', pv.supplier,
                'image_url', pv.image_url,
                'status', pv.status,
                'created_date', pv.created_date,
                'updated_date', pv.updated_date,
                'warehouse_stock', ${warehouseStockJson}
              )
              ORDER BY pv.color
            ) FILTER (WHERE pv.id IS NOT NULL),
            '[]'::json
          ) AS variants
        FROM products p
        LEFT JOIN product_variants pv
          ON pv.product_id = p.id
          AND pv.archived_at IS NULL
        WHERE p.id = $1
        GROUP BY p.id
      `,
      [req.params.id]
    );

    await client.query('COMMIT');

    return res.json(updatedResult.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK');

    console.error('PUT /api/products/:id:', error);

    return res.status(error.status || 500).json({
      message: error.status
        ? error.message
        : 'Could not update product and variants',
      error: error.message,
    });
  } finally {
    client.release();
  }
});

// --------------------------------------
// UPDATE RECORD
// --------------------------------------

app.patch('/api/:table/:id', async (req, res) => {
  const { table, id } = req.params;

  console.log('PATCH /api/:table/:id:', table, id);

  if (!isValidTable(table)) {
    return res.status(404).json({
      message: 'Table not found',
    });
  }

  if (table === 'stock_movements') {
    let client;

    try {
      client = await pool.connect();

      const existingMovement = await client.query(
        'SELECT type FROM stock_movements WHERE id = $1',
        [id]
      );

      if (!existingMovement.rows.length) {
        return res.status(404).json({
          message: 'Stock movement not found',
        });
      }

      if (existingMovement.rows[0].type === 'adjustment') {
        return res.status(409).json({
          message:
            'Product adjustment records cannot be edited. Change the quantity through Edit Product instead.',
        });
      }

      const movement = await updateStockMovement(client, id, req.body);

      return res.json(movement);
    } catch (error) {
      if (!error.status) {
        console.error('Stock movement update error:', error);
      }

      return res.status(error.status || 500).json({
        message: error.status
          ? error.message
          : 'Could not update stock movement',
      });
    } finally {
      if (client) client.release();
    }
  }

  try {
    const data = filterFields(table, req.body, [
      'created_date',
      'updated_date',
      'created_by_id',
    ]);

    if (Object.keys(data).length === 0) {
      return res.status(400).json({
        message: 'No valid fields provided',
      });
    }

    const columns = Object.keys(data);
    const values = Object.values(data);

    const setSQL = columns
      .map((column, i) => `"${column}" = $${i + 1}`)
      .join(', ');

    values.push(id);

    const result = await pool.query(
      `
        UPDATE "${table}"
        SET ${setSQL}, "updated_date" = CURRENT_TIMESTAMP
        WHERE id = $${values.length}${
          table === 'product_variants' ? ' AND archived_at IS NULL' : ''
        }
        RETURNING *
      `,
      values
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: 'Record not found',
      });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error(`PATCH /api/${table}/${id}:`, error);

    res.status(500).json({
      message: 'Could not update record',
      error: error.message,
    });
  }
});

// --------------------------------------
// REVERSE STOCK MOVEMENT - ADMIN ONLY
// --------------------------------------

app.delete(
  '/api/stock_movements/:id/reverse',
  requireAdmin,
  async (req, res) => {
    let client;

    try {
      client = await pool.connect();

      const existingMovement = await client.query(
        'SELECT type FROM stock_movements WHERE id = $1',
        [req.params.id]
      );

      if (!existingMovement.rows.length) {
        return res.status(404).json({
          message: 'Stock movement not found',
        });
      }

      if (existingMovement.rows[0].type === 'adjustment') {
        return res.status(409).json({
          message:
            'Product adjustment records cannot be reversed here. Change the quantity through Edit Product instead.',
        });
      }

      const record = await deleteStockMovement(client, req.params.id);

      return res.json({
        message: 'Stock movement deleted and stock reversed',
        record,
      });
    } catch (error) {
      if (!error.status) {
        console.error('Stock movement deletion error:', error);
      }

      return res.status(error.status || 500).json({
        message: error.status
          ? error.message
          : 'Could not delete stock movement',
      });
    } finally {
      if (client) client.release();
    }
  }
);

// --------------------------------------
// DELETE PRODUCT VARIANT - ADMIN ONLY
// --------------------------------------

app.delete('/api/product-variants/:id', requireAdmin, async (req, res) => {
  let client;
  let transactionStarted = false;

  try {
    client = await pool.connect();

    await client.query('BEGIN');
    transactionStarted = true;

    const result = await client.query(
      `
        SELECT pv.*, p.id AS parent_id
        FROM products p
        JOIN product_variants pv ON pv.product_id = p.id
        WHERE pv.id = $1
          AND pv.archived_at IS NULL
        FOR UPDATE OF p
      `,
      [req.params.id]
    );

    if (result.rows.length === 0) {
      await client.query('ROLLBACK');
      transactionStarted = false;

      return res.status(404).json({
        message: 'Variant not found',
      });
    }

    await deleteProductVariants(client, result.rows[0].parent_id, [
      req.params.id,
    ]);

    await client.query('COMMIT');
    transactionStarted = false;

    return res.json({
      message: 'Product variant deleted successfully',
      record: result.rows[0],
    });
  } catch (error) {
    if (transactionStarted) {
      await client.query('ROLLBACK');
    }

    if (!error.status) {
      console.error('DELETE /api/product-variants/:id:', error);
    }

    return res.status(error.status || 500).json({
      message: error.status ? error.message : 'Could not delete variant',
    });
  } finally {
    if (client) client.release();
  }
});

// --------------------------------------
// DELETE RECORD - ADMIN ONLY
// --------------------------------------

app.delete('/api/:table/:id', requireAdmin, async (req, res) => {
  const { table, id } = req.params;

  if (!isValidTable(table)) {
    return res.status(404).json({
      message: 'Table not found',
    });
  }

  if (table === 'stock_movements') {
    return res.status(405).json({
      message: 'Use the stock movement reversal endpoint to delete a movement',
    });
  }

  try {
    const result = await pool.query(
      `DELETE FROM "${table}" WHERE id = $1 RETURNING *`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: 'Record not found',
      });
    }

    res.json({
      message: 'Record deleted successfully',
      record: result.rows[0],
    });
  } catch (error) {
    console.error(`DELETE /api/${table}/${id}:`, error);

    res.status(500).json({
      message: 'Could not delete record',
      error: error.message,
    });
  }
});

// --------------------------------------
// ERROR HANDLER
// --------------------------------------

app.use((error, req, res, next) => {
  console.error('Server error:', error);

  if (error.message === 'Origin not allowed by CORS') {
    return res.status(403).json({
      message: 'Origin not allowed by CORS',
    });
  }

  res.status(500).json({
    message: 'Internal server error',
  });
});

// --------------------------------------
// START SERVER
// --------------------------------------

console.log('BACKEND STARTING - process ID:', process.pid);

ensureWarehouseSchema(pool)
  .then(() => {
    console.log('Warehouse tables ready');

    app.listen(PORT, () => {
      console.log(`StockFlow API running on port ${PORT}`);
      console.log('Authentication: ENABLED');
    });
  })
  .catch((error) => {
    console.error('Warehouse setup failed:', error);
    process.exitCode = 1;
    return pool.end();
  });
