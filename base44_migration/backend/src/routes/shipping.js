import express from 'express';

const router = express.Router();

// Biteship configuration
const BITESHIP_API_URL = 'https://api.biteship.com/v1';
const COURIERS = 'jne,sicepat,jnt,anteraja,tiki,pos';

router.post('/rates', async (req, res) => {
  try {
    const pool = req.app.locals.pool;

    const { destination_postal_code, items } = req.body;

    // Check Biteship configuration
    if (!process.env.BITESHIP_API_KEY) {
      return res.status(500).json({
        success: false,
        message: 'Biteship API key is not configured.',
      });
    }

    const originPostalCode = String(
      process.env.ORIGIN_POSTAL_CODE || ''
    ).trim();

    if (!/^\d{5}$/.test(originPostalCode)) {
      return res.status(500).json({
        success: false,
        message: 'Invalid warehouse postal code configuration.',
      });
    }

    // Validate destination postal code
    const destination = String(destination_postal_code || '').trim();

    if (!/^\d{5}$/.test(destination)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid 5-digit destination postal code.',
      });
    }

    // Validate cart
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Your cart is empty.',
      });
    }

    // Validate and consolidate cart items
    const itemMap = new Map();

    for (const item of items) {
      const variantId = String(item.variant_id || '').trim();
      const quantity = Number(item.quantity);

      if (!variantId || !Number.isInteger(quantity) || quantity <= 0) {
        return res.status(400).json({
          success: false,
          message: 'Invalid product variant or quantity.',
        });
      }

      itemMap.set(variantId, (itemMap.get(variantId) || 0) + quantity);
    }

    const variantIds = Array.from(itemMap.keys());

    // Retrieve actual product details from Neon
    const result = await pool.query(
      `
      SELECT
        pv.id,
        pv.sku,
        pv.color,
        pv.shipping_weight_grams,
        COALESCE(pv.unit_price, p.unit_price, 0) AS unit_price,
        p.name AS product_name
      FROM product_variants pv
      JOIN products p ON p.id = pv.product_id
      WHERE pv.id = ANY($1::text[])
        AND pv.archived_at IS NULL
      `,
      [variantIds]
    );

    if (result.rows.length !== variantIds.length) {
      return res.status(400).json({
        success: false,
        message: 'One or more products could not be found.',
      });
    }

    // Prepare Biteship parcel items
    const shippingItems = result.rows.map((variant) => {
      const quantity = itemMap.get(variant.id);
      const weight = Number(variant.shipping_weight_grams);
      const value = Number(variant.unit_price);

      if (!Number.isFinite(weight) || weight <= 0) {
        throw new Error(
          `Shipping weight is missing for ${variant.product_name} (${variant.color || variant.sku}).`
        );
      }

      if (!Number.isFinite(value) || value < 0) {
        throw new Error(`Invalid product price for ${variant.product_name}.`);
      }

      return {
        name: String(variant.product_name).slice(0, 100),
        description: String(
          variant.color || variant.sku || variant.product_name
        ).slice(0, 200),
        value: Math.round(value),
        quantity,
        weight: Math.ceil(weight),
      };
    });

    // Request shipping rates from Biteship
    const response = await fetch(`${BITESHIP_API_URL}/rates/couriers`, {
      method: 'POST',
      headers: {
        Authorization: process.env.BITESHIP_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        origin_postal_code: Number(originPostalCode),
        destination_postal_code: Number(destination),
        couriers: COURIERS,
        items: shippingItems,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      console.error('Biteship shipping error:', data);

      return res.status(response.status).json({
        success: false,
        message:
          data.message || data.error || 'Unable to calculate shipping rates.',
      });
    }

    // Return courier services
    return res.json({
      success: true,
      origin: data.origin,
      destination: data.destination,
      pricing: data.pricing || [],
    });
  } catch (error) {
    console.error('Shipping calculation error:', error);

    return res.status(500).json({
      success: false,
      message: error.message || 'Internal shipping error.',
    });
  }
});

export default router;
