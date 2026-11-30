import assert from 'node:assert/strict';
import test from 'node:test';
import { filterProducts } from '../src/product-filters.js';
import { toProduct } from '../supabase/functions/catalog/product.ts';

const record = {
  productName: 'Fragancia Citrus',
  link: '/fragancia/p',
  brand: 'Ejemplo',
  items: [{ sellers: [{ commertialOffer: { AvailableQuantity: 2, Price: 25 } }] }],
};

test('catalog uses structured attributes and keeps an unknown audience unknown', () => {
  const product = toProduct({
    ...record, 'Género': ['Mujer'], Capacidad: ['100 ml'], Concentración: ['Eau de parfum'],
  });
  assert.equal(product.audience, 'women');
  assert.equal(product.brand, 'Ejemplo');
  assert.equal(product.description, 'Capacidad: 100 ml · Concentración: Eau de parfum');
  assert.equal(toProduct({ ...record, productName: 'Spider-Man' }).audience, null);
  assert.equal(toProduct({ ...record, categories: ['/Moda/Hombres/'] }).audience, 'men');
  assert.equal(toProduct({ ...record, description: '<p>Notas&nbsp;de limón &amp; menta.</p>' }).description,
    'Notas de limón & menta.');
  assert.equal(toProduct({ ...record, link: 'https://example.com/product' }), null);
});

test('product filters combine inclusive price and explicit audience', () => {
  const products = [
    { audience: 'women', price: 25 },
    { audience: 'unisex', price: 40 },
    { audience: 'men', price: 38 },
    { audience: null, price: 30 },
    { audience: 'women', price: null },
  ];
  assert.deepEqual(filterProducts(products, { audience: 'women', min: 25, max: 40 }), products.slice(0, 2));
  assert.deepEqual(filterProducts(products, { audience: '', min: null, max: 30 }), [products[0], products[3]]);
  assert.deepEqual(filterProducts(products, { audience: '', min: null, max: null }), products);
});


test('Walmart products keep the price, stock and links for the selected storefront', () => {
  const walmart = 'https://www.walmart.com.sv';
  const item = { ...record, productName: 'Café molido', link: '/cafe-molido/p' };
  assert.equal(toProduct(item, walmart).url, walmart + item.link);
  assert.equal(toProduct(item, walmart).price, 25);
  assert.equal(toProduct({ ...item, items: [] }, walmart), null);
  assert.equal(toProduct({ ...item, link: 'https://sv.siman.com/cafe/p' }, walmart), null);
});

test('catalog excludes products without an available price and uses a priced seller when possible', () => {
  const unavailable = { commertialOffer: { AvailableQuantity: 1 } };
  const priced = { commertialOffer: { AvailableQuantity: 2, Price: 12.50 } };
  assert.equal(toProduct({ ...record, items: [{ sellers: [unavailable] }] }), null);
  const product = toProduct({ ...record, items: [{ sellers: [unavailable, priced] }] });
  assert.equal(product.price, 12.50);
});
