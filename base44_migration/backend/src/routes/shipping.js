import express from 'express';

const router = express.Router();

// Biteship configuration
const BITESHIP_API_URL = 'https://api.biteship.com/v1';

// Your Sanmak warehouse postal code
const ORIGIN_POSTAL_CODE = process.env.ORIGIN_POSTAL_CODE;

// Couriers activated in your Biteship dashboard
const COURIERS = 'jne,sicepat,jnt,anteraja,tiki,pos';

router.post('/rates', async (req, res) => {
  try {
    const { destination_postal_code, items } = req.body;

    // Check API key
    if (!process.env.BITESHIP_API_KEY) {
      return res.status(500).json({
        success: false,
        message: 'Biteship API key is not configured.',
      });
    }

    // Check warehouse postal code
    if (!ORIGIN_POSTAL_CODE) {
      return res.status(500).json({
        success: false,
        message: 'Warehouse postal code is not configured.',
      });
    }

    // Validate destination
    const destination = String(destination_postal_code || '').trim();

    if (!/^\d{5}$/.test(destination)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid 5-digit destination postal code.',
      });
    }

    // Validate cart items
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Your cart is empty.',
      });
    }

    // Validate and prepare parcel information
    const shippingItems = items.map((item) => {
      const quantity = Number(item.quantity);
      const weight = Number(item.weight);
      const value = Number(item.value);

      if (
        !Number.isInteger(quantity) ||
        quantity <= 0 ||
        !Number.isFinite(weight) ||
        weight <= 0 ||
        !Number.isFinite(value) ||
        value < 0
      ) {
        throw new Error('Invalid item quantity, weight, or value.');
      }

      return {
        name: String(item.name || 'Sanmak Product').slice(0, 100),
        description: String(item.description || 'Wholesale product').slice(
          0,
          200
        ),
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
        origin_postal_code: Number(ORIGIN_POSTAL_CODE),
        destination_postal_code: Number(destination),
        couriers: COURIERS,
        items: shippingItems,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      console.error('Biteship error:', data);

      return res.status(response.status).json({
        success: false,
        message: data.message || 'Unable to calculate shipping rates.',
        details: data,
      });
    }

    // Return available courier services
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
