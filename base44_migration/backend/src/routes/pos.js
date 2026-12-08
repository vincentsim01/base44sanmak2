import express from "express";
import { randomUUID } from "node:crypto";

const router = express.Router();

// POST /api/pos/checkout
// Creates a sale, sale items, deducts product stock, and records
// one outbound stock movement per product in a single DB transaction.
router.post("/checkout", async (req, res) => {
  const pool = req.app.locals.pool;

  if (!pool) {
    return res.status(500).json({
      success: false,
      message: "Database connection is not configured",
    });
  }

  const {
    items,
    customer_id = null,
    customer_name = null,
    payment_method = "cash",
    amount_paid,
    discount = 0,
    notes = null,
    created_by_id = null,
  } = req.body || {};

  // Validate request before acquiring a database connection.
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({
      success: false,
      message: "Shopping cart cannot be empty",
    });
  }

  if (!["cash", "qris", "transfer", "card"].includes(payment_method)) {
    return res.status(400).json({
      success: false,
      message: "Invalid payment method",
    });
  }

  const discountNumber = Number(discount);
  const paidNumber = Number(amount_paid);

  if (!Number.isFinite(discountNumber) || discountNumber < 0) {
    return res.status(400).json({
      success: false,
      message: "Discount must be a valid non-negative amount",
    });
  }

  if (!Number.isFinite(paidNumber) || paidNumber < 0) {
    return res.status(400).json({
      success: false,
      message: "Amount paid must be a valid non-negative amount",
    });
  }

  // Work in integer cents to avoid common floating-point money errors.
  const discountCents = Math.round(discountNumber * 100);
  const paidCents = Math.round(paidNumber * 100);

  // Combine duplicate product IDs so each product is locked and updated once.
  const cart = new Map();

  for (const item of items) {
    const productId = String(item?.product_id || "").trim();
    const quantity = Number(item?.quantity);

    if (!productId || !Number.isSafeInteger(quantity) || quantity <= 0) {
      return res.status(400).json({
        success: false,
        message:
          "Each cart item needs a product_id and a positive whole-number quantity",
      });
    }

    const combinedQuantity = (cart.get(productId) || 0) + quantity;

    if (!Number.isSafeInteger(combinedQuantity)) {
      return res.status(400).json({
        success: false,
        message: "Combined product quantity is invalid",
      });
    }

    cart.set(productId, combinedQuantity);
  }

  const client = await pool.connect();
  let transactionStarted = false;

  try {
    await client.query("BEGIN");
    transactionStarted = true;

    const saleId = randomUUID();
    const receiptNumber = `POS-${Date.now()}-${randomUUID()
      .slice(0, 6)
      .toUpperCase()}`;

    const saleItems = [];
    let subtotalCents = 0;

    // Lock product rows in a stable order to reduce deadlock risk.
    const productIds = [...cart.keys()].sort();

    for (const productId of productIds) {
      const requestedQuantity = cart.get(productId);

      const productResult = await client.query(
        `SELECT id, name, sku, quantity, unit_price, warehouse_location
         FROM products
         WHERE id = $1
         FOR UPDATE`,
        [productId]
      );

      if (productResult.rows.length === 0) {
        const error = new Error(`Product ${productId} was not found`);
        error.status = 404;
        throw error;
      }

      const product = productResult.rows[0];
      const availableStock = Number(product.quantity);
      const unitPrice = Number(product.unit_price);

      if (
        !Number.isSafeInteger(availableStock) ||
        availableStock < 0 ||
        !Number.isFinite(unitPrice) ||
        unitPrice < 0
      ) {
        throw new Error(
          `Invalid stock quantity or unit price for ${product.name}`
        );
      }

      if (availableStock < requestedQuantity) {
        const error = new Error(
          `Insufficient stock for ${product.name}. Available: ${availableStock}, requested: ${requestedQuantity}`
        );
        error.status = 400;
        throw error;
      }

      const unitPriceCents = Math.round(unitPrice * 100);
      const itemSubtotalCents = unitPriceCents * requestedQuantity;

      if (!Number.isSafeInteger(itemSubtotalCents)) {
        throw new Error(`Sale amount is too large for ${product.name}`);
      }

      subtotalCents += itemSubtotalCents;

      if (!Number.isSafeInteger(subtotalCents)) {
        throw new Error("Sale subtotal is too large");
      }

      saleItems.push({
        product_id: product.id,
        product_name: product.name,
        sku: product.sku || null,
        quantity: requestedQuantity,
        unit_price: unitPriceCents / 100,
        subtotal: itemSubtotalCents / 100,
        previous_quantity: availableStock,
        new_quantity: availableStock - requestedQuantity,
        warehouse_location: product.warehouse_location || null,
      });
    }

    if (discountCents > subtotalCents) {
      throw new Error("Discount cannot exceed the subtotal");
    }

    const totalCents = subtotalCents - discountCents;

    if (paidCents < totalCents) {
      throw new Error("Insufficient payment amount");
    }

    const subtotal = subtotalCents / 100;
    const discountAmount = discountCents / 100;
    const total = totalCents / 100;
    const paid = paidCents / 100;
    const changeAmount = (paidCents - totalCents) / 100;

    // Insert the main sale record.
    await client.query(
      `INSERT INTO sales (
        id,
        receipt_number,
        customer_id,
        customer_name,
        subtotal,
        discount,
        total,
        payment_method,
        amount_paid,
        change_amount,
        status,
        notes,
        created_date,
        created_by_id
      )
      VALUES (
        $1, $2, $3, $4, $5, $6, $7,
        $8, $9, $10, 'completed', $11, NOW(), $12
      )`,
      [
        saleId,
        receiptNumber,
        customer_id,
        customer_name,
        subtotal,
        discountAmount,
        total,
        payment_method,
        paid,
        changeAmount,
        notes,
        created_by_id,
      ]
    );

    // Insert each product sold.
    for (const item of saleItems) {
      await client.query(
        `INSERT INTO sale_items (
          id,
          sale_id,
          product_id,
          product_name,
          sku,
          quantity,
          unit_price,
          subtotal,
          created_date
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())`,
        [
          randomUUID(),
          saleId,
          item.product_id,
          item.product_name,
          item.sku,
          item.quantity,
          item.unit_price,
          item.subtotal,
        ]
      );
    }

    // Deduct product stock and update product status.
    for (const item of saleItems) {
      const updateResult = await client.query(
        `UPDATE products
         SET quantity = $1,
             status = $2,
             updated_date = NOW()
         WHERE id = $3`,
        [
          item.new_quantity,
          item.new_quantity <= 0 ? "out_of_stock" : "active",
          item.product_id,
        ]
      );

      if (updateResult.rowCount !== 1) {
        throw new Error(
          `Could not update inventory for ${item.product_name}`
        );
      }
    }

    // Record outbound stock movements.
    // The quantity is negative because stock is leaving the warehouse.
    for (const item of saleItems) {
      await client.query(
        `INSERT INTO stock_movements (
          id,
          product_id,
          product_name,
          movement_type,
          quantity,
          previous_quantity,
          new_quantity,
          reference,
          notes,
          warehouse_location,
          created_date,
          updated_date,
          created_by_id
        )
        VALUES (
          $1, $2, $3, 'outbound', $4, $5, $6,
          $7, $8, $9, NOW(), NOW(), $10
        )`,
        [
          randomUUID(),
          item.product_id,
          item.product_name,
          -item.quantity,
          item.previous_quantity,
          item.new_quantity,
          receiptNumber,
          `POS Sale - ${receiptNumber}`,
          item.warehouse_location,
          created_by_id,
        ]
      );
    }

    await client.query("COMMIT");
    transactionStarted = false;

    return res.status(201).json({
      success: true,
      message: "POS sale completed successfully",
      sale: {
        id: saleId,
        receipt_number: receiptNumber,
        customer_id,
        customer_name,
        items: saleItems,
        subtotal,
        discount: discountAmount,
        total,
        payment_method,
        amount_paid: paid,
        change_amount: changeAmount,
        status: "completed",
      },
    });
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("POS rollback error:", rollbackError);
      }
    }

    console.error("POS checkout error:", error);

    return res.status(error.status || 400).json({
      success: false,
      message: error.message || "Could not complete POS sale",
    });
  } finally {
    client.release();
  }
});

export default router; 