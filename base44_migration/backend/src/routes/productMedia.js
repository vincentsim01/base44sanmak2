import express from 'express';
import { v2 as cloudinary } from 'cloudinary';
import { authenticateApiRequest, requireAdmin } from '../middleware/auth.js';

const router = express.Router();

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const CLOUDINARY_FOLDER = 'stockflow/products';

function getPool(req) {
  return req.app.locals.pool;
}

function isCloudinaryConfigured() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET
  );
}

function getResourceType(mediaType) {
  if (mediaType === 'image') return 'image';
  if (mediaType === 'video') return 'video';
  return null;
}

// --------------------------------------
// PUBLIC: GET PRODUCT MEDIA
// --------------------------------------

router.get('/product/:productId', async (req, res) => {
  try {
    const result = await getPool(req).query(
      `
        SELECT *
        FROM product_media
        WHERE product_id = $1
        ORDER BY
          is_primary DESC,
          sort_order ASC,
          created_at ASC
      `,
      [req.params.productId]
    );

    res.json(result.rows);
  } catch (error) {
    console.error('GET product media:', error);

    res.status(500).json({
      message: 'Could not retrieve product media',
    });
  }
});

// --------------------------------------
// ADMIN: GENERATE UPLOAD SIGNATURE
// --------------------------------------

router.post(
  '/signature',
  authenticateApiRequest,
  requireAdmin,
  async (req, res) => {
    try {
      if (!isCloudinaryConfigured()) {
        return res.status(500).json({
          message: 'Cloudinary environment variables are missing',
        });
      }

      const { media_type } = req.body || {};
      const resourceType = getResourceType(media_type);

      if (!resourceType) {
        return res.status(400).json({
          message: 'Media type must be image or video',
        });
      }

      const timestamp = Math.floor(Date.now() / 1000);

      const paramsToSign = {
        folder: CLOUDINARY_FOLDER,
        timestamp,
      };

      const signature = cloudinary.utils.api_sign_request(
        paramsToSign,
        process.env.CLOUDINARY_API_SECRET
      );

      return res.json({
        cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
        api_key: process.env.CLOUDINARY_API_KEY,
        timestamp,
        signature,
        folder: CLOUDINARY_FOLDER,
        resource_type: resourceType,
        upload_url: `https://api.cloudinary.com/v1_1/${process.env.CLOUDINARY_CLOUD_NAME}/${resourceType}/upload`,
      });
    } catch (error) {
      console.error('Cloudinary signature error:', error);

      return res.status(500).json({
        message: 'Could not generate upload signature',
      });
    }
  }
);

// --------------------------------------
// ADMIN: SAVE UPLOADED MEDIA IN NEON
// --------------------------------------

router.post('/', authenticateApiRequest, requireAdmin, async (req, res) => {
  const pool = getPool(req);
  const client = await pool.connect();

  try {
    if (!isCloudinaryConfigured()) {
      return res.status(500).json({
        message: 'Cloudinary is not configured',
      });
    }

    const {
      product_id,
      variant_id = null,
      media_type,
      public_id,
      resource_type,
      alt_text = null,
      is_primary = false,
      sort_order = 0,
    } = req.body || {};

    const expectedResourceType = getResourceType(media_type);

    if (
      !product_id ||
      !public_id ||
      !expectedResourceType ||
      resource_type !== expectedResourceType
    ) {
      return res.status(400).json({
        message: 'Invalid product or media information',
      });
    }

    // Confirm the product exists.
    const productCheck = await client.query(
      'SELECT id FROM products WHERE id = $1',
      [product_id]
    );

    if (productCheck.rows.length === 0) {
      return res.status(404).json({
        message: 'Product not found',
      });
    }

    // If a variant is specified, confirm it belongs to this product.
    if (variant_id) {
      const variantCheck = await client.query(
        `
            SELECT id
            FROM product_variants
            WHERE id = $1
              AND product_id = $2
          `,
        [variant_id, product_id]
      );

      if (variantCheck.rows.length === 0) {
        return res.status(400).json({
          message: 'Variant does not belong to this product',
        });
      }
    }

    // Verify the asset directly with Cloudinary.
    const asset = await cloudinary.api.resource(public_id, {
      resource_type: expectedResourceType,
    });

    if (
      !asset.public_id.startsWith(`${CLOUDINARY_FOLDER}/`) &&
      asset.folder !== CLOUDINARY_FOLDER
    ) {
      return res.status(403).json({
        message: 'This Cloudinary asset is not in the authorized folder',
      });
    }

    if (asset.resource_type !== expectedResourceType) {
      return res.status(400).json({
        message: 'Cloudinary resource type does not match',
      });
    }

    const mediaUrl = asset.secure_url;

    if (!mediaUrl) {
      return res.status(400).json({
        message: 'Cloudinary did not return a secure URL',
      });
    }

    const thumbnailUrl =
      expectedResourceType === 'video'
        ? cloudinary.url(asset.public_id, {
            resource_type: 'video',
            format: 'jpg',
            secure: true,
          })
        : cloudinary.url(asset.public_id, {
            resource_type: 'image',
            transformation: [
              { width: 500, height: 500, crop: 'limit' },
              { quality: 'auto', fetch_format: 'auto' },
            ],
            secure: true,
          });

    await client.query('BEGIN');

    if (is_primary) {
      await client.query(
        `
            UPDATE product_media
            SET is_primary = FALSE,
                updated_at = NOW()
            WHERE product_id = $1
              AND variant_id IS NOT DISTINCT FROM $2
          `,
        [product_id, variant_id]
      );
    }

    const result = await client.query(
      `
          INSERT INTO product_media (
            product_id,
            variant_id,
            media_type,
            provider,
            public_id,
            resource_type,
            media_url,
            thumbnail_url,
            format,
            file_size,
            width,
            height,
            duration,
            alt_text,
            is_primary,
            sort_order
          )
          VALUES (
            $1, $2, $3, 'cloudinary', $4, $5, $6, $7,
            $8, $9, $10, $11, $12, $13, $14, $15
          )
          RETURNING *
        `,
      [
        product_id,
        variant_id,
        media_type,
        asset.public_id,
        asset.resource_type,
        mediaUrl,
        thumbnailUrl,
        asset.format || null,
        asset.bytes || null,
        asset.width || null,
        asset.height || null,
        asset.duration || null,
        alt_text,
        Boolean(is_primary),
        Number.isInteger(Number(sort_order)) ? Number(sort_order) : 0,
      ]
    );

    await client.query('COMMIT');

    return res.status(201).json(result.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK');

    if (error.http_code === 404) {
      return res.status(404).json({
        message: 'Cloudinary asset not found. Upload it before saving.',
      });
    }

    if (error.code === '23505') {
      return res.status(409).json({
        message: 'This Cloudinary asset is already registered',
      });
    }

    console.error('SAVE product media:', error);

    return res.status(500).json({
      message: 'Could not save product media',
      error: error.message,
    });
  } finally {
    client.release();
  }
});

// --------------------------------------
// ADMIN: UPDATE MEDIA
// --------------------------------------

router.patch('/:id', authenticateApiRequest, requireAdmin, async (req, res) => {
  const pool = getPool(req);
  const client = await pool.connect();

  try {
    const { alt_text, sort_order, is_primary } = req.body || {};

    await client.query('BEGIN');

    const existing = await client.query(
      'SELECT * FROM product_media WHERE id = $1 FOR UPDATE',
      [req.params.id]
    );

    if (existing.rows.length === 0) {
      await client.query('ROLLBACK');

      return res.status(404).json({
        message: 'Media not found',
      });
    }

    const media = existing.rows[0];

    if (is_primary === true) {
      await client.query(
        `
            UPDATE product_media
            SET is_primary = FALSE,
                updated_at = NOW()
            WHERE product_id = $1
              AND variant_id IS NOT DISTINCT FROM $2
          `,
        [media.product_id, media.variant_id]
      );
    }

    const result = await client.query(
      `
          UPDATE product_media
          SET
            alt_text = COALESCE($1, alt_text),
            sort_order = COALESCE($2, sort_order),
            is_primary = COALESCE($3, is_primary),
            updated_at = NOW()
          WHERE id = $4
          RETURNING *
        `,
      [
        alt_text === undefined ? null : alt_text,
        sort_order === undefined ? null : Number(sort_order),
        is_primary === undefined ? null : Boolean(is_primary),
        req.params.id,
      ]
    );

    await client.query('COMMIT');

    return res.json(result.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK');

    console.error('UPDATE product media:', error);

    return res.status(500).json({
      message: 'Could not update product media',
    });
  } finally {
    client.release();
  }
});

// --------------------------------------
// ADMIN: DELETE MEDIA
// --------------------------------------

router.delete(
  '/:id',
  authenticateApiRequest,
  requireAdmin,
  async (req, res) => {
    const pool = getPool(req);

    try {
      const result = await pool.query(
        'SELECT * FROM product_media WHERE id = $1',
        [req.params.id]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({
          message: 'Media not found',
        });
      }

      const media = result.rows[0];

      await cloudinary.uploader.destroy(media.public_id, {
        resource_type: media.resource_type,
        invalidate: true,
      });

      await pool.query('DELETE FROM product_media WHERE id = $1', [
        req.params.id,
      ]);

      return res.json({
        message: 'Product media deleted successfully',
      });
    } catch (error) {
      console.error('DELETE product media:', error);

      return res.status(500).json({
        message: 'Could not delete product media',
        error: error.message,
      });
    }
  }
);

export default router;
