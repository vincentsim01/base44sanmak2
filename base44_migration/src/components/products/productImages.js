export function buildProductImageLookup(products) {
  const variants = new Map();
  const productImages = new Map();

  (products || []).forEach((product) => {
    const variantList = Array.isArray(product.variants) ? product.variants : [];
    variantList.forEach((variant) => {
      if (variant.image_url) variants.set(String(variant.id), variant.image_url);
    });
    const fallback = product.image_url || variantList.find((variant) => variant.image_url)?.image_url;
    if (fallback) productImages.set(String(product.id), fallback);
  });

  return { variants, productImages };
}

export function getMovementImage(movement, lookup) {
  if (movement.variant_id != null && lookup.variants.has(String(movement.variant_id))) {
    return lookup.variants.get(String(movement.variant_id));
  }
  if (movement.product_id != null) return lookup.productImages.get(String(movement.product_id)) || "";
  return "";
}
