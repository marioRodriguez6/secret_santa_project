export function filterProducts(products, { audience, min, max }) {
  return products.filter(product => {
    if (audience && product.audience !== audience &&
        !(product.audience === 'unisex' && audience !== 'unisex')) return false;
    if (min === null && max === null) return true;
    return Number.isFinite(product.price) &&
      (min === null || product.price >= min) &&
      (max === null || product.price <= max);
  });
}
