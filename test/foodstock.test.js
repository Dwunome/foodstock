import test from 'node:test';
import assert from 'node:assert/strict';
import { daysLeft, expiryInfo } from '../js/dates.js';
import { Store } from '../js/store.js';
import { cleanBarcode, lookupName } from '../js/products.js';

const memory = () => {
  const m = new Map();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
};
const milk = { barcode: '7310865004703', name: 'Mjölk', expiry: '2027-01-05', location: 'Kyl', category: 'Mejeri', quantity: 2 };

test('days left counts calendar days', () => {
  const late = new Date(2027, 0, 1, 23, 59);
  assert.equal(daysLeft('2027-01-02', late), 1);
  assert.equal(daysLeft('2026-12-31', late), -1);
  assert.equal(daysLeft('2027-03-29', new Date(2027, 2, 27, 12)), 2);
  assert.equal(expiryInfo('2027-01-01', late).text, 'Går ut i dag');
  assert.equal(expiryInfo('', late).level, '');
});

test('items persist, are used up and can be restored', () => {
  const storage = memory();
  const store = new Store(storage);
  store.save(milk);
  store.save({ ...milk, name: 'Salt', expiry: '', barcode: '' });
  const { id } = store.list()[0];
  assert.deepEqual(new Store(storage).list().map(i => i.name), ['Mjölk', 'Salt']);
  store.useOne(id);
  assert.equal(store.get(id).quantity, 1);
  store.useOne(id);
  assert.equal(store.list().length, 1);
  store.restore({ ...store.get(id), deletedAt: null });
  assert.equal(store.list().length, 2);
  assert.equal(store.product(milk.barcode).location, 'Kyl');
});

test('a failed write leaves the list unchanged', () => {
  const store = new Store({ getItem: () => null, setItem: () => { throw new Error('full'); } });
  assert.throws(() => store.save(milk));
  assert.equal(store.list().length, 0);
});

test('barcodes are validated', () => {
  assert.equal(cleanBarcode(' 7310865 004703'), '7310865004703');
  assert.equal(cleanBarcode('12ab'), null);
});

test('product lookup', async t => {
  const reply = (status, body) => t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify(body), { status }));
  reply(200, { product: { product_name: 'Milk', product_name_sv: 'Mjölk', brands: 'Arla,Other' } });
  assert.equal(await lookupName('1'), 'Arla Mjölk');
  reply(404, {});
  assert.equal(await lookupName('1'), null);
  reply(500, {});
  await assert.rejects(lookupName('1'));
});
