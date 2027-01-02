import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeGoogle } from './fake-google.js';
import { Store } from '../js/store.js';
import { Sync, parseLink, makeLink } from '../js/sync.js';

const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const url = 'https://script.google.com/macros/s/abc_-1/exec';
const item = (name, expiry = '', notify = null, more = {}) => ({ name, expiry, notify, quantity: 1, location: '', category: '', barcode: '', ...more });

function setup(t, start = '2027-01-01T12:00:00Z') {
  const clock = { now: new Date(start) };
  const google = fakeGoogle(() => clock.now);
  google.run('setup');
  const net = { online: true };
  t.mock.method(globalThis, 'fetch', async (_u, { body }) => {
    if (!net.online) throw new TypeError('offline');
    const reply = google.post(body);
    await net.afterReply?.();
    return new Response(JSON.stringify(reply));
  });
  const phone = () => {
    const store = new Store(memory());
    const status = [];
    const sync = new Sync(store, { onData() {}, onStatus: (...s) => status.push(s) });
    return { store, sync, status, names: () => store.list().map(i => i.name) };
  };
  return { clock, google, net, phone, link: { url, key: google.props.KEY }, events: () => google.events.map(e => [e.start.toISOString(), e.title]) };
}

test('connection links', () => {
  const link = { url, key: 'k1' };
  assert.deepEqual(parseLink(makeLink(link, 'https://x.io/foodstock/')), link);
  assert.equal(parseLink('#connect=https%3A%2F%2Fevil.example%2Fexec&key=k'), null);
  assert.equal(parseLink('nonsense'), null);
});

test('two phones share one stock', async t => {
  const { phone, link, google } = setup(t);
  const a = phone(), b = phone();
  a.store.save(item('Mjölk', '2027-01-05', null, { barcode: '0012345678905', quantity: 2 }));
  b.store.save(item('Ost'));
  for (const p of [a, b, a]) { if (!p.store.link) p.store.connect(link); await p.sync.now(); }
  assert.deepEqual(a.names(), ['Mjölk', 'Ost']);
  assert.deepEqual(b.names(), ['Mjölk', 'Ost']);
  assert.equal(b.store.product('0012345678905').name, 'Mjölk');

  const id = b.store.list()[0].id;
  b.store.useOne(id); await b.sync.now(); await a.sync.now();
  assert.equal(a.store.get(id).quantity, 1);
  const before = { ...a.store.get(id) };
  a.store.useOne(id); await a.sync.now(); await b.sync.now();
  assert.deepEqual(b.names(), ['Ost']);
  assert.equal(google.rows.length, 2);
  a.store.restore(before); await a.sync.now(); await b.sync.now();
  assert.deepEqual(b.names(), ['Mjölk', 'Ost']);
});

test('changes made offline or during a sync are not lost', async t => {
  const { phone, link, net } = setup(t);
  const a = phone(), b = phone();
  a.store.connect(link); b.store.connect(link);
  net.online = false;
  a.store.save(item('Smör')); await a.sync.now();
  assert.equal(a.status.at(-1)[0], 'offline');
  assert.equal(a.store.pending, 1);
  net.online = true;
  const { id } = a.store.list()[0];
  net.afterReply = () => { net.afterReply = null; a.store.save({ ...a.store.get(id), name: 'Bregott' }); };
  await a.sync.now();
  assert.deepEqual(a.names(), ['Bregott']);
  assert.equal(a.store.pending, 1);
  await a.sync.now(); await b.sync.now();
  assert.deepEqual(b.names(), ['Bregott']);
  assert.equal(a.store.pending, 0);
});

test('a wrong key gives no data', async t => {
  const { phone, google } = setup(t);
  assert.deepEqual(google.post({ key: 'wrong' }), { ok: false, error: 'key' });
  assert.equal(google.post('not json').ok, false);
  const a = phone();
  a.store.save(item('Mjölk'));
  a.store.connect({ url, key: 'wrong' }); await a.sync.now();
  assert.deepEqual(a.status.at(-1), ['refused', 'key']);
  assert.deepEqual(a.names(), ['Mjölk']);
});

test('the sheet can be edited by hand', async t => {
  const { phone, link, google } = setup(t);
  google.rows.push(['Pasta', '', '2027-3-5', '4'], ['Ris', 'x', 'snart'], ['Kex', '3', new Date('2027-02-01T23:00:00Z')]);
  const a = phone(); a.store.connect(link); await a.sync.now();
  assert.deepEqual(a.store.list().map(i => [i.name, i.quantity, i.expiry, i.notify]),
    [['Kex', 3, '2027-02-02', null], ['Pasta', 1, '2027-03-05', 4], ['Ris', 1, '', null]]);
  google.rows.push([...google.rows[1]]); // a copied row gets its own id
  await a.sync.now();
  assert.equal(new Set(a.store.list().map(i => i.id)).size, 4);
  google.rows.splice(1, 1); await a.sync.now();
  assert.equal(a.store.list().length, 3);
  google.rows[0][2] = 'Datum'; await a.sync.now();
  assert.match(a.status.at(-1)[1], /Bäst före/);
  assert.equal(a.store.list().length, 3);
});

test('formulas are not written to the sheet', async t => {
  const { phone, link, google } = setup(t);
  const a = phone(); a.store.connect(link);
  a.store.save(item('=IMPORTXML("x")')); a.store.save(item('='));
  await a.sync.now();
  assert.deepEqual(google.rows.slice(1).map(r => r[0]), ['IMPORTXML("x")', 'Namnlös vara']);
});

test('reminders follow the stock', async t => {
  const { phone, link, google, events, clock } = setup(t);
  const a = phone(); a.store.connect(link);
  const milk = a.store.save(item('Mjölk', '2027-01-05', 2));
  a.store.save(item('Färs', '2027-01-04', 1));
  a.store.save(item('Glass', '2027-07-10', 3));
  a.store.save(item('Salt', '2027-02-01'));
  await a.sync.now();
  const summer = ['2027-07-07T07:00:00.000Z', 'Glass går ut om 3 dagar'];
  assert.deepEqual(events(), [['2027-01-03T08:00:00.000Z', '2 varor går ut snart: Färs, Mjölk'], summer]);
  assert.equal(google.events[0].description, 'Färs går ut i morgon\nMjölk går ut om 2 dagar');
  assert.deepEqual(google.events[0].reminders, [0]);

  google.calendar.createEvent('Eget', new Date('2027-01-03T10:00:00Z'), new Date('2027-01-03T11:00:00Z'), {});
  a.store.useOne(milk); await a.sync.now();
  assert.deepEqual(events().map(e => e[1]).sort(), ['Eget', 'Färs går ut i morgon', 'Glass går ut om 3 dagar']);

  // Sent reminders stay and are not repeated.
  clock.now = new Date('2027-01-03T12:00:00Z');
  google.run('daily');
  assert.equal(events().length, 3);
});

test('late items get one reminder, expired items none', async t => {
  const { phone, link, events, clock, google } = setup(t);
  const a = phone(); a.store.connect(link);
  a.store.save(item('Fisk', '2027-01-03', 7));
  a.store.save(item('Gammal', '2027-01-01', 1));
  await a.sync.now();
  assert.deepEqual(events(), [['2027-01-02T08:00:00.000Z', 'Fisk går ut i morgon']]);
  clock.now = new Date('2027-01-02T09:00:00Z');
  google.run('daily');
  assert.equal(events().length, 1);
});

test('a calendar problem does not stop sharing and is retried', async t => {
  const { phone, link, google, events } = setup(t);
  const a = phone(); a.store.connect(link);
  const { calendar } = google;
  google.calendar = null;
  a.store.save(item('Mjölk', '2027-01-05', 2)); await a.sync.now();
  assert.equal(a.status.at(-1)[0], 'calendar');
  assert.equal(a.store.pending, 0);
  google.calendar = calendar; await a.sync.now();
  assert.equal(a.status.at(-1)[0], 'ok');
  assert.equal(events().length, 1);
});

test('setup can run twice', t => {
  const { google } = setup(t);
  const key = google.props.KEY;
  google.run('setup');
  assert.equal(google.props.KEY, key);
  assert.equal(google.triggers.length, 1);
  assert.equal(google.rows.length, 1);
});

test('an item can have several reminders', async t => {
  const { phone, link, google, events, clock } = setup(t);
  const a = phone(), b = phone(); a.store.connect(link); b.store.connect(link);
  const id = a.store.save(item('Ost', '2027-01-20', [14, 7, 0]));
  a.store.save(item('Fisk', '2027-01-04', [30, 14, 1]));
  await a.sync.now(); await b.sync.now();
  assert.equal(google.rows[1][3], '14, 7, 0');
  assert.deepEqual(b.store.get(id).notify, [14, 7, 0]);
  assert.equal(b.store.severalNotices, true);
  const days = () => events().map(e => `${e[0].slice(5, 10)} ${e[1]}`).sort();
  // The two that are late for Fisk become one.
  assert.deepEqual(days(), ['01-02 Fisk går ut om 2 dagar', '01-03 Fisk går ut i morgon', '01-06 Ost går ut om 14 dagar',
    '01-13 Ost går ut om 7 dagar', '01-20 Ost går ut i dag']);

  // One that was already sent does not come again when another is added.
  clock.now = new Date('2027-01-07T12:00:00Z');
  b.store.save({ ...b.store.get(id), notify: [14, 7, 1] }); await b.sync.now();
  assert.deepEqual(days().filter(d => d.includes('Ost')), ['01-06 Ost går ut om 14 dagar', '01-13 Ost går ut om 7 dagar', '01-19 Ost går ut i morgon']);

  google.rows[1][3] = '3; 1'; google.run('daily'); await a.sync.now();
  assert.deepEqual(a.store.get(id).notify, [3, 1]);
  google.rows[1][3] = 'ofta'; await a.sync.now();
  assert.equal(a.store.get(id).notify, null);
});

test('reminders planned by the first version of the script stay', async t => {
  const { phone, link, google, events, clock } = setup(t);
  clock.now = new Date('2027-01-10T12:00:00Z');
  google.rows.push(['Ost', '1', '2027-01-12', '7', '', '', '', 'x1', '2027-01-12|7|2027-01-05']);
  const a = phone(); a.store.connect(link); await a.sync.now();
  assert.deepEqual(events(), []);
  assert.equal(google.rows[1][8], '2027-01-12|7|2027-01-05');
});

test('a copy of the sheet can be installed and connected from its menu', t => {
  const google = fakeGoogle();
  google.run('connectApp');
  assert.match(google.alert, /Installera först/);
  google.run('install');
  assert.match(google.dialog, /Ny implementering/);
  assert.equal(google.rows.length, 1);
  google.alert = ''; google.dialog = '';
  google.answer = 'https://docs.google.com/x'; google.run('connectApp');
  assert.match(google.alert, /inte rätt adress/);
  assert.equal(google.dialog, '');
  google.answer = ` ${url} `; google.run('connectApp');
  const link = google.dialog.match(/addData\('(.+)'\)/)[1];
  assert.deepEqual(parseLink(link), { url, key: google.props.KEY });
});
