function invalid(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

export async function deleteProductVariants(client, productId, variantIds) {
  if (!Array.isArray(variantIds) || variantIds.some((id) => typeof id !== "string" || !id.trim())) {
    throw invalid("Invalid variants to remove");
  }
  if (new Set(variantIds).size !== variantIds.length) {
    throw invalid("Duplicate variants to remove");
  }
  if (variantIds.length === 0) return;

  const variants = await client.query(
    `SELECT id, color, sku, quantity
     FROM product_variants
     WHERE product_id = $1 AND id = ANY($2::text[]) AND archived_at IS NULL
     ORDER BY id
     FOR UPDATE`,
    [productId, variantIds]
  );
  if (variants.rows.length !== variantIds.length) {
    throw invalid("A variant to remove no longer exists or belongs to another product", 409);
  }

  const stock = await client.query(
    `SELECT variant_id FROM product_inventory
     WHERE variant_id = ANY($1::text[]) AND quantity <> 0`,
    [variantIds]
  );
  const stocked = new Set(stock.rows.map((row) => row.variant_id));
  const blocked = variants.rows.find((variant) => Number(variant.quantity) !== 0 || stocked.has(variant.id));
  if (blocked) {
    throw invalid(`Cannot remove variant ${blocked.color || blocked.sku}: stock must be zero in every warehouse.`, 409);
  }

  const remaining = await client.query(
    `SELECT id FROM product_variants
     WHERE product_id = $1 AND archived_at IS NULL AND NOT (id = ANY($2::text[]))
     LIMIT 1`,
    [productId, variantIds]
  );
  if (!remaining.rows.length) {
    throw invalid("A product must have at least one variant.");
  }

  try {
    await client.query(
      `UPDATE stock_movements AS movement
       SET deleted_variant_id = variant.id,
           variant_color = COALESCE(movement.variant_color, variant.color),
           variant_sku = COALESCE(movement.variant_sku, variant.sku),
           variant_id = NULL
       FROM product_variants AS variant
       WHERE movement.variant_id = variant.id AND variant.id = ANY($1::text[])`,
      [variantIds]
    );
  } catch (error) {
    if (error.code === "23502") throw invalid("Cannot unlink movement history: the database requires a variant ID.", 409);
    throw error;
  }
  const salesTable = await client.query("SELECT to_regclass('sale_items') AS name");
  if (salesTable.rows[0].name) {
    try {
      await client.query(
        `UPDATE sale_items SET variant_id = NULL WHERE variant_id = ANY($1::text[])`,
        [variantIds]
      );
    } catch (error) {
      if (error.code === "23502") throw invalid("Cannot unlink sales history: the database requires a variant ID.", 409);
      throw error;
    }
  }

  await client.query(
    `DELETE FROM product_inventory WHERE variant_id = ANY($1::text[]) AND quantity = 0`,
    [variantIds]
  );

  const references = await client.query(
    `SELECT n.nspname AS schema_name, t.relname AS table_name,
            array_agg(a.attname::text ORDER BY k.ordinality) AS columns,
            array_agg(target.attname::text ORDER BY k.ordinality) AS target_columns
     FROM pg_constraint c
     JOIN pg_class t ON t.oid = c.conrelid
     JOIN pg_namespace n ON n.oid = t.relnamespace
     JOIN LATERAL unnest(c.conkey, c.confkey) WITH ORDINALITY AS k(source_num, target_num, ordinality) ON true
     JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.source_num
     JOIN pg_attribute target ON target.attrelid = c.confrelid AND target.attnum = k.target_num
     WHERE c.contype = 'f' AND c.confrelid = 'product_variants'::regclass
     GROUP BY c.oid, n.nspname, t.relname`
  );
  const quote = (name) => `"${name.replaceAll('"', '""')}"`;
  for (const reference of references.rows) {
    if (reference.columns.length !== 1 || reference.target_columns[0] !== "id") {
      throw invalid("Cannot safely delete a variant with an unsupported database reference.", 409);
    }
    const linked = await client.query(
      `SELECT 1 FROM ${quote(reference.schema_name)}.${quote(reference.table_name)}
       WHERE ${quote(reference.columns[0])} = ANY($1::text[]) LIMIT 1`,
      [variantIds]
    );
    if (linked.rows.length) {
      throw invalid("Cannot delete a variant referenced by existing records.", 409);
    }
  }

  await client.query(
    `DELETE FROM product_variants WHERE product_id = $1 AND id = ANY($2::text[])`,
    [productId, variantIds]
  );
}
