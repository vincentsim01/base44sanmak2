
import express from "express";
import { randomUUID } from "node:crypto";
import { changeWarehouseStock, resolveWarehouse } from "../warehouseStock.js";

const router = express.Router();

function formatRupiah(value) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);
}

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
    customer_name = "Walk-in Customer",
    payment_method = "cash",
    amount_paid,
    discount = 0,
    notes = null,
    created_by_id = null,
    warehouse_id = null,
  } = req.body || {};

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

  if (
    !Number.isFinite(discountNumber) ||
    discountNumber < 0 ||
    !Number.isFinite(paidNumber) ||
    paidNumber < 0
  ) {
    return res.status(400).json({
      success: false,
      message: "Invalid discount or payment amount",
    });
  }

  const discountAmount = Math.round(discountNumber);
  const paidAmount = Math.round(paidNumber);

  // Combine duplicate cart items by product AND variant.
  const cart = new Map();

  for (const item of items) {
    const productId = String(item?.product_id || "").trim();
    const variantId =
      item?.variant_id === null ||
      item?.variant_id === undefined ||
      item?.variant_id === ""
        ? null
        : String(item.variant_id).trim();

    const quantity = Number(item?.quantity);

    if (
      !productId ||
      !Number.isSafeInteger(quantity) ||
      quantity <= 0 ||
      (variantId !== null && !variantId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid product, variant, or quantity",
      });
    }

    const key = `${productId}::${variantId ?? "default"}`;

    const existing = cart.get(key);

    const combinedQuantity =
      (existing?.quantity || 0) + quantity;

    if (!Number.isSafeInteger(combinedQuantity)) {
      return res.status(400).json({
        success: false,
        message: "Invalid combined quantity",
      });
    }

    cart.set(key, {
      product_id: productId,
      variant_id: variantId,
      quantity: combinedQuantity,
    });
  }

  let client;

  try {
    client = await pool.connect();

    await client.query("BEGIN");

    const saleId = randomUUID();

    const receiptNumber = `POS-${Date.now()}-${randomUUID()
      .slice(0, 6)
      .toUpperCase()}`;

    const saleItems = [];

    let subtotal = 0;

    // Sort consistently to reduce deadlock risk.
    const cartItems = [...cart.values()].sort((a, b) => {
      const first = `${a.product_id}::${a.variant_id ?? ""}`;
      const second = `${b.product_id}::${b.variant_id ?? ""}`;
      return first.localeCompare(second);
    });

    // Check and lock every sellable item.
    for (const cartItem of cartItems) {
      let product;
      let availableStock;
      let unitPrice;
      let sku;
      let newQuantity;

      if (cartItem.variant_id !== null) {
        // PRODUCT WITH VARIANT
        const result = await client.query(
          `SELECT
             p.id AS product_id,
             p.name AS product_name,
             p.warehouse_location,
             pv.id AS variant_id,
             pv.color,
             pv.sku,
             pv.quantity,
             pv.unit_price,
             pv.status
           FROM product_variants pv
           INNER JOIN products p
             ON p.id = pv.product_id
           WHERE pv.id = $1
             AND pv.product_id = $2
             AND pv.archived_at IS NULL
           FOR UPDATE OF pv`,
          [cartItem.variant_id, cartItem.product_id]
        );

        if (result.rows.length === 0) {
          throw new Error(
            `Variant ${cartItem.variant_id} was not found`
          );
        }

        product = result.rows[0];

        if (product.status && product.status !== "active") {
          throw new Error(
            `${product.product_name} (${product.color}) is not active`
          );
        }

        availableStock = Number(product.quantity);
        unitPrice = Number(product.unit_price);
        sku = product.sku || null;

        if (
          !Number.isSafeInteger(availableStock) ||
          availableStock < 0
        ) {
          throw new Error(
            `Invalid stock for ${product.product_name} (${product.color})`
          );
        }

        if (
          !Number.isFinite(unitPrice) ||
          unitPrice < 0
        ) {
          throw new Error(
            `Invalid price for ${product.product_name} (${product.color})`
          );
        }

        if (availableStock < cartItem.quantity) {
          throw new Error(
            `Insufficient stock for ${product.product_name} (${product.color}). Available: ${availableStock}, requested: ${cartItem.quantity}`
          );
        }

        newQuantity = availableStock - cartItem.quantity;
      } else {
        // PRODUCT WITHOUT VARIANT
        const result = await client.query(
          `SELECT
             id,
             name,
             sku,
             quantity,
             unit_price,
             warehouse_location,
             status
           FROM products
           WHERE id = $1
           FOR UPDATE`,
          [cartItem.product_id]
        );

        if (result.rows.length === 0) {
          throw new Error(
            `Product ${cartItem.product_id} was not found`
          );
        }

        product = result.rows[0];

        if (product.status && product.status !== "active") {
          throw new Error(
            `${product.name} is not active`
          );
        }

        availableStock = Number(product.quantity);
        unitPrice = Number(product.unit_price);
        sku = product.sku || null;

        if (
          !Number.isSafeInteger(availableStock) ||
          availableStock < 0
        ) {
          throw new Error(
            `Invalid stock for ${product.name}`
          );
        }

        if (
          !Number.isFinite(unitPrice) ||
          unitPrice < 0
        ) {
          throw new Error(
            `Invalid price for ${product.name}`
          );
        }

        if (availableStock < cartItem.quantity) {
          throw new Error(
            `Insufficient stock for ${product.name}. Available: ${availableStock}, requested: ${cartItem.quantity}`
          );
        }

        newQuantity = availableStock - cartItem.quantity;
      }

      const finalUnitPrice = Math.round(unitPrice);

      const itemSubtotal =
        finalUnitPrice * cartItem.quantity;

      if (!Number.isSafeInteger(itemSubtotal)) {
        throw new Error("Sale amount is too large");
      }

      subtotal += itemSubtotal;

      if (!Number.isSafeInteger(subtotal)) {
        throw new Error("Sale subtotal is too large");
      }

      saleItems.push({
        product_id:
          cartItem.variant_id !== null
            ? product.product_id
            : product.id,

        variant_id: cartItem.variant_id,

        product_name:
          cartItem.variant_id !== null
            ? product.product_name
            : product.name,

        color:
          cartItem.variant_id !== null
            ? product.color
            : "Default",

        sku,
        quantity: cartItem.quantity,
        unit_price: finalUnitPrice,
        subtotal: itemSubtotal,

        previous_quantity: availableStock,
        new_quantity: newQuantity,

        warehouse_location: product.warehouse_location || null,
      });
    }

    // Calculate payment.
    if (discountAmount > subtotal) {
      throw new Error("Discount cannot exceed subtotal");
    }

    const total = subtotal - discountAmount;

    if (paidAmount < total) {
      throw new Error(
        `Insufficient payment. Required: ${formatRupiah(total)}. Received: ${formatRupiah(paidAmount)}`
      );
    }

    const changeAmount = paidAmount - total;

    // Create sale.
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
        paidAmount,
        changeAmount,
        notes,
        created_by_id,
      ]
    );

    // Save sale items, including variant_id.
    for (const item of saleItems) {
      await client.query(
        `INSERT INTO sale_items (
           id,
           sale_id,
           product_id,
           variant_id,
           product_name,
           sku,
           quantity,
           unit_price,
           subtotal,
           created_date
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())`,
        [
          randomUUID(),
          saleId,
          item.product_id,
          item.variant_id,
          item.product_name,
          item.sku,
          item.quantity,
          item.unit_price,
          item.subtotal,
        ]
      );
    }

    // Deduct stock from the correct table.
    let warehouse = null;

    for (const item of saleItems) {
      if (item.variant_id !== null) {
        warehouse ??= await resolveWarehouse(client, warehouse_id);
        await changeWarehouseStock(client, {
          productId: item.product_id,
          variantId: item.variant_id,
          warehouse,
          delta: -item.quantity,
        });

        await client.query(
          `UPDATE product_variants
           SET
             quantity = $1,
             status = $2,
             updated_date = NOW()
           WHERE id = $3
             AND product_id = $4`,
          [
            item.new_quantity,
            item.new_quantity <= 0
              ? "out_of_stock"
              : "active",
            item.variant_id,
            item.product_id,
          ]
        );
      } else {
        await client.query(
          `UPDATE products
           SET
             quantity = $1,
             status = $2,
             updated_date = NOW()
           WHERE id = $3`,
          [
            item.new_quantity,
            item.new_quantity <= 0
              ? "out_of_stock"
              : "active",
            item.product_id,
          ]
        );
      }
    }

    // Record stock movements, including variant_id.
    
// Record stock movements, including variant_id.
for (const item of saleItems) {
  await client.query(
    `INSERT INTO stock_movements (
       id,
       product_id,
       variant_id,
       product_name,
       type,
       quantity,
       reference,
       customer_id,
       customer_name,
       unit_price,
       purpose,
       destination,
       sale_price,
       notes,
       created_date,
       updated_date,
       created_by_id,
       warehouse_id,
       warehouse_name
     )
     VALUES (
       $1, $2, $3, $4, 'outbound', $5, $6,
       $7, $8, $9, 'sale', $10, $11, $12,
       NOW(), NOW(), $13, $14, $15
     )`,
    [
      randomUUID(),
      item.product_id,
      item.variant_id,
      item.product_name,
      -item.quantity,
      receiptNumber,
      customer_id,
      customer_name,
      item.unit_price,
      customer_name,
      item.unit_price,
      item.variant_id !== null
        ? `POS Sale - ${item.color} - ${receiptNumber}`
        : `POS Sale - ${receiptNumber}`,
      created_by_id,
      item.variant_id !== null ? warehouse.id : null,
      item.variant_id !== null ? warehouse.name : null,
    ]
  );
}


    await client.query("COMMIT");

    return res.status(201).json({
      success: true,
      message: "POS sale completed successfully",
      receipt_number: receiptNumber,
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
        amount_paid: paidAmount,
        change_amount: changeAmount,
        status: "completed",
      },
    });
  } catch (error) {
    if (client) {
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
    if (client) {
      client.release();
    }
  }
});

export default router;
