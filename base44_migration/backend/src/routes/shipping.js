import express from 'express';

const router = express.Router();

const BITESHIP_API_URL = 'https://api.biteship.com/v1';
const FIXED_SHIPPING_COST = 30000;
const COURIERS = 'jne,sicepat,jnt,anteraja,tiki,pos';

function fixedShippingResponse() {
  return {
    success: true,
    fallback: true,
    message: 'Biteship unavailable. Fixed shipping fee applied.',
    pricing: [
      {
        courier_code: 'fixed',
        courier_service_code: 'fixed',
        courier_name: 'Sanmak',
        courier_service_name: 'Fixed Shipping Fee',
        price: FIXED_SHIPPING_COST,
        duration: 'Estimated separately',
      },
    ],
  };
}

router.post('/rates', async (req, res) => {
  try {
    const pool = req.app.locals.pool;

    const { destination_postal_code, items } = req.body;

    const originPostalCode = String(
      process.env.ORIGIN_POSTAL_CODE || ''
    ).trim();

    const apiKey = process.env.BITESHIP_API_KEY;

    if (!/^\d{5}$/.test(String(destination_postal_code || ''))) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid 5-digit destination postal code.',
      });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Your cart is empty.',
      });
    }

    // If Biteship is not configured, use fixed shipping.
    if (!apiKey || !/^\d{5}$/.test(originPostalCode)) {
      return res.json(fixedShippingResponse());
    }

    if (!pool) {
      return res.json(fixedShippingResponse());
    }

    const consolidated = new Map();

    for (const item of items) {
      const variantId = String(item.variant_id || '').trim();
      const quantity = Number(item.quantity);

      if (!variantId || !Number.isInteger(quantity) || quantity <= 0) {
        return res.status(400).json({
          success: false,
          message: 'Invalid cart item.',
        });
      }

      consolidated.set(
        variantId,
        (consolidated.get(variantId) || 0) + quantity
      );
    }

    const variantIds = [...consolidated.keys()];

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

    const biteshipItems = result.rows.map((variant) => {
      const quantity = consolidated.get(variant.id);
      const weight = Number(variant.shipping_weight_grams);
      const value = Number(variant.unit_price);

      if (!Number.isFinite(weight) || weight <= 0) {
        throw new Error(
          `Shipping weight is missing for ${variant.product_name}.`
        );
      }

      if (!Number.isFinite(value) || value < 0) {
        throw new Error(`Invalid product price for ${variant.product_name}.`);
      }

      return {
        name: variant.product_name,
        description: variant.color || variant.sku || '',
        value: Math.round(value),
        quantity,
        weight: Math.round(weight),
      };
    });

    try {
      const response = await fetch(`${BITESHIP_API_URL}/rates/couriers`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          origin_postal_code: Number(originPostalCode),
          destination_postal_code: Number(destination_postal_code),
          couriers: COURIERS,
          items: biteshipItems,
        }),
      });

      const data = await response.json();

      if (
        !response.ok ||
        !Array.isArray(data.pricing) ||
        data.pricing.length === 0
      ) {
        console.error('Biteship rates unavailable:', data);
        return res.json(fixedShippingResponse());
      }

      return res.json({
        success: true,
        fallback: false,
        pricing: data.pricing,
      });
    } catch (biteshipError) {
      console.error('Biteship request failed:', biteshipError);
      return res.json(fixedShippingResponse());
    }
  } catch (error) {
    console.error('Shipping rates error:', error);

    return res.json(fixedShippingResponse());
  }
});

export default router;
