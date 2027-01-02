import { Store } from './store.js';
import { expiryInfo, toISODate } from './dates.js';
import { cleanBarcode, lookupName } from './products.js';
import { scanBarcode } from './scanner.js';
import { scanDate } from './date-scanner.js';
import { makeXlsx } from './xlsx.js';
import { notifyDays, notifyText, packDays } from './notify.js';
import { Sync, parseLink, makeLink } from './sync.js';

const LOCATIONS = ['Kyl', 'Frys', 'Skafferi', 'Övrigt'];
const CATEGORIES = ['Mejeri', 'Kött och fisk', 'Frukt och grönt', 'Bröd', 'Torrvaror', 'Konserver', 'Färdigmat', 'Dryck', 'Övrigt'];

const NOTIFY_DAYS = [0, 1, 7, 14, 30];

const $ = id => document.getElementById(id);
const store = new Store();
const form = $('item-form');
const field = form.elements;
let editing = null;      // the item in the form; has an id when it already exists
let stopScanner = null;
let stopDateScanner = null;
let lookup = null;
let notices = new Set(); // days before the expiry date, chosen in the form
let toastTimer;

const fill = (select, values, all) => select.replaceChildren(
  ...(all ? [new Option(all, '')] : []), ...values.map(v => new Option(v, v)));
fill($('filter-location'), LOCATIONS, 'Alla platser');
fill($('filter-category'), CATEGORIES, 'Alla kategorier');
fill(field.location, LOCATIONS, 'Ej vald');
fill(field.category, CATEGORIES, 'Ej vald');

// The sheet may hold values that are not in the list, so add them instead of losing them.
function choose(select, value, label = value) {
  if (![...select.options].some(o => o.value === String(value))) select.add(new Option(label, value));
  select.value = value;
}

const sync = new Sync(store, { onData: render, onStatus: showStatus });
store.onChange = () => { if (store.link) sync.soon(); };

function el(tag, text, className = '') {
  const e = document.createElement(tag);
  e.textContent = text;
  e.className = className;
  return e;
}

function render() {
  const all = store.list();
  const q = $('search').value.trim().toLocaleLowerCase('sv');
  const shown = all.filter(i => i.name.toLocaleLowerCase('sv').includes(q)
    && (!$('filter-location').value || i.location === $('filter-location').value)
    && (!$('filter-category').value || i.category === $('filter-category').value));
  $('items').replaceChildren(...shown.map(item => {
    const expiry = expiryInfo(item.expiry);
    const open = el('button', '', 'item');
    open.append(el('strong', item.quantity > 1 ? `${item.name} (${item.quantity} st)` : item.name),
      el('span', expiry.text, expiry.level));
    const notice = item.expiry && item.notify != null && `Notis ${notifyText(item.notify)}`;
    const place = [item.location, item.category, notice].filter(Boolean).join(' · ');
    if (place) open.append(el('span', place));
    open.onclick = () => openEditor(item);
    const last = item.quantity <= 1;
    const use = el('button', '', 'use');
    use.append(el('span', last ? '✕' : '−1'));
    use.setAttribute('aria-label', last ? `Ta bort ${item.name}` : `Ta bort en ${item.name}`);
    use.onclick = () => changeWithUndo(item, () => store.useOne(item.id),
      last ? `${item.name} är borttagen` : `${item.name}: ${item.quantity - 1} st kvar`);
    const li = el('li', '');
    li.append(open, use);
    return li;
  }));
  $('empty').hidden = shown.length > 0;
  $('empty').textContent = all.length ? 'Inga varor matchar.' : 'Lagret är tomt. Skanna din första vara.';
  $('export').disabled = !all.length;
}

// Runs a change that writes to storage. Returns false and tells the user when it fails.
function attempt(change) {
  try {
    change();
    render();
    return true;
  } catch (e) {
    console.error(e);
    toast('Det gick inte att spara i telefonen.');
    return false;
  }
}

function changeWithUndo(item, change, message) {
  const before = { ...store.get(item.id) };
  if (attempt(change)) toast(message, () => attempt(() => store.restore(before)));
}

function toast(message, undo) {
  clearTimeout(toastTimer);
  $('toast').firstElementChild.textContent = message;
  $('undo').hidden = !undo;
  $('undo').onclick = () => { $('toast').hidden = true; undo(); };
  $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 10000);
}

function openScanner() {
  $('code').value = '';
  $('scanner').showModal();
  stopScanner = scanBarcode($('video'), scanned, text => { $('scan-status').textContent = text; });
}

function scanned(text) {
  const barcode = cleanBarcode(text);
  if (!barcode) {
    $('scan-status').textContent = 'Koden ska ha 8 till 14 siffror.';
    return;
  }
  $('scanner').close();
  openEditor({ barcode, ...store.product(barcode) });
  openDateScanner();
}

function openEditor(item) {
  editing = item;
  const isNew = !item.id;
  $('editor-title').textContent = isNew ? 'Ny vara' : 'Ändra vara';
  field.name.value = item.name ?? '';
  field.expiry.value = item.expiry ?? '';
  $('names').replaceChildren(...store.names().map(n => new Option(n)));
  choose(field.location, item.location ?? '');
  choose(field.category, item.category ?? '');
  notices = new Set(notifyDays(isNew ? item.notify ?? store.lastNotify : item.notify));
  field.days.value = '';
  showNotices();
  showTips(false);
  setQuantity(item.quantity ?? 1);
  $('save-next').hidden = !isNew;
  $('delete').hidden = isNew;
  $('lookup').textContent = '';
  $('editor').showModal();
  if (isNew && !item.barcode) field.name.focus();
  if (isNew && item.barcode && !item.name) findName(item.barcode);
}

function openDateScanner() {
  $('date-choices').replaceChildren();
  $('date-frame').hidden = false;
  $('date-scanner').showModal();
  stopDateScanner = scanDate($('date-video'), dates => {
    if (dates.length === 1) return pickDate(dates[0]);
    $('date-frame').hidden = true;
    $('date-status').textContent = 'Datumet kan läsas på flera sätt. Vilket stämmer?';
    $('date-choices').replaceChildren(...dates.map(iso => {
      const b = el('button', new Date(iso).toLocaleDateString('sv-SE', { dateStyle: 'long', timeZone: 'UTC' }));
      b.onclick = () => pickDate(iso);
      return b;
    }));
  }, text => { $('date-status').textContent = text; });
}

function pickDate(iso) {
  field.expiry.value = iso;
  if (expiryInfo(iso).level === 'expired') $('lookup').textContent = 'Obs! Datumet har redan passerat.';
  $('date-scanner').close();
}

async function findName(barcode) {
  const controller = lookup = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  $('lookup').textContent = 'Söker efter varan …';
  let name, message;
  try {
    name = await lookupName(barcode, controller.signal);
    message = name ? 'Namnet kommer från Open Food Facts.' : 'Varan är okänd. Skriv namnet, så minns appen det.';
  } catch {
    message = 'Kunde inte söka efter varan. Skriv namnet själv.';
  }
  clearTimeout(timer);
  if (lookup !== controller) return; // the form was closed or reused
  $('lookup').textContent = message;
  if (name && !field.name.value) field.name.value = name;
}

$('editor').addEventListener('close', () => { lookup?.abort(); lookup = null; });
$('scanner').addEventListener('close', () => stopScanner?.());
$('date-scanner').addEventListener('close', () => stopDateScanner?.());
$('scan').onclick = openScanner;
$('scan-date').onclick = openDateScanner;
$('date-cancel').onclick = () => $('date-scanner').close();
$('add').onclick = () => openEditor({});
// Enter after the name goes on to the date instead of saving without one.
field.name.onkeydown = e => {
  if (e.key !== 'Enter' || e.isComposing) return;
  e.preventDefault();
  field.name.blur();
  if (field.name.value.trim() && !field.expiry.value) openDateScanner();
};
const daysText = n => n === 0 ? 'Samma dag' : n === 1 ? '1 dag innan' : `${n} dagar innan`;
function showNotices() {
  const chosen = notifyDays(packDays(notices));
  $('add-notice').replaceChildren(new Option(chosen.length ? 'Lägg till fler' : 'Ingen notis', ''),
    ...NOTIFY_DAYS.filter(n => !notices.has(n)).map(n => new Option(daysText(n), n)));
  $('notices').replaceChildren(...chosen.map(n => {
    const b = el('button', `${daysText(n)} ✕`, 'chip');
    b.type = 'button';
    b.setAttribute('aria-label', `Ta bort notis: ${daysText(n)}`);
    b.onclick = () => { notices.delete(n); showNotices(); $('add-notice').focus(); };
    return b;
  }));
  $('notify-hint').textContent = !store.link ? 'Notiser börjar fungera när lagret är delat.'
    : store.severalNotices ? '' : 'Uppdatera skriptet i arket för att kunna välja flera notiser.';
}
function addNotice(n) {
  if (!store.severalNotices) notices.clear();
  notices.add(n);
}
// Takes the number of days that was typed. Returns false when it is not valid.
function takeTypedDays() {
  if (!field.days.reportValidity()) return false;
  if (field.days.value !== '') addNotice(field.days.valueAsNumber);
  field.days.value = '';
  showNotices();
  return true;
}
function showTips(open) {
  $('notice-tips').hidden = !open;
  $('notice-info').setAttribute('aria-expanded', open);
}
$('notice-info').onclick = () => showTips($('notice-tips').hidden);
$('add-notice').onchange = () => { addNotice(Number($('add-notice').value)); showNotices(); };
$('add-days').onclick = takeTypedDays;
field.days.onkeydown = e => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  takeTypedDays();
};
function limitSteps() {
  const n = field.quantity.valueAsNumber;
  $('fewer').disabled = n <= 1;
  $('more').disabled = n >= 9999;
}
function setQuantity(n) {
  field.quantity.value = n;
  limitSteps();
}
const stepQuantity = by => setQuantity(Math.min(9999, Math.max(1, Math.round(field.quantity.valueAsNumber || 0) + by)));
$('fewer').onclick = () => stepQuantity(-1);
$('more').onclick = () => stepQuantity(1);
field.quantity.oninput = limitSteps;
// Typing replaces the number.
field.quantity.onfocus = () => field.quantity.select();
$('no-barcode').onclick = () => { $('scanner').close(); openEditor({}); };
$('scan-cancel').onclick = () => $('scanner').close();
$('edit-cancel').onclick = () => $('editor').close();
$('code-form').onsubmit = e => { e.preventDefault(); scanned($('code').value); };
for (const id of ['search', 'filter-location', 'filter-category']) $(id).oninput = render;

form.onsubmit = e => {
  e.preventDefault();
  const name = field.name.value.trim();
  if (!name) { field.name.value = ''; form.reportValidity(); return; }
  if (!takeTypedDays()) return;
  const next = e.submitter?.value === 'next' && !$('save-next').hidden;
  const saved = attempt(() => store.save({
    id: editing.id, barcode: editing.barcode ?? '', name, expiry: field.expiry.value,
    location: field.location.value, category: field.category.value, quantity: field.quantity.valueAsNumber,
    notify: packDays(notices),
  }));
  if (!saved) { $('lookup').textContent = 'Det gick inte att spara i telefonen.'; return; }
  $('editor').close();
  if (next) openScanner();
};

$('delete').onclick = () => {
  const item = editing;
  $('editor').close();
  changeWithUndo(item, () => store.remove(item.id), `${item.name} togs bort`);
};

$('export').onclick = () => {
  const rows = store.list().map(i => [i.name, i.quantity, i.expiry ? new Date(i.expiry) : '', Array.isArray(i.notify) ? i.notify.join(', ') : i.notify ?? '', i.location, i.category, i.barcode]);
  const blob = makeXlsx([['Vara', 'Antal', 'Bäst före', 'Notis (dagar innan)', 'Plats', 'Kategori', 'Streckkod'], ...rows], [32, 8, 12, 20, 12, 18, 16]);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `foodstock-${toISODate(new Date())}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
};

function showStatus(state, detail) {
  const waiting = store.pending ? ` ${store.pending} ${store.pending === 1 ? 'ändring' : 'ändringar'} väntar.` : '';
  const [text, problem] = {
    off: [''],
    syncing: ['Uppdaterar …'],
    ok: [`Delat lager, uppdaterat ${new Date().toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' })}`],
    calendar: ['Lagret är uppdaterat, men notiserna i kalendern kunde inte ändras.', true],
    offline: [`Når inte det delade lagret just nu.${waiting}`, true],
    refused: [detail === 'key' ? 'Arket godkände inte anslutningen. Anslut igen med en ny länk.' : `Fel i arket: ${detail}`, true],
  }[state];
  $('sync-status').textContent = text;
  $('sync-status').hidden = !text;
  $('sync-status').classList.toggle('problem', Boolean(problem));
}

async function openSharing(link) {
  const linked = store.link;
  $('share-off').hidden = Boolean(linked);
  $('share-on').hidden = !linked;
  $('link').value = link ?? '';
  $('link-error').textContent = '';
  if (!$('sharing').open) $('sharing').showModal();
  if (!linked) return;
  $('qr').textContent = '';
  const { default: qrcode } = await import('../vendor/qrcode/qrcode.js');
  const qr = qrcode(0, 'M');
  qr.addData(makeLink(linked, location.origin + location.pathname));
  qr.make();
  $('qr').innerHTML = qr.createSvgTag({ scalable: true, margin: 4 });
}

$('share').onclick = () => openSharing();
$('share-close').onclick = () => $('sharing').close();
$('link-form').onsubmit = e => {
  e.preventDefault();
  const link = parseLink($('link').value);
  if (!link) { $('link-error').textContent = 'Länken stämmer inte. Kopiera hela länken från arket.'; return; }
  if (!attempt(() => store.connect(link))) return;
  $('sharing').close();
  sync.now();
};
$('sync-now').onclick = () => { $('sharing').close(); sync.now(); };
$('disconnect').onclick = () => {
  if (!confirm('Koppla från? Varorna ligger kvar här och i arket, men uppdateras inte längre mellan dem.')) return;
  if (attempt(() => store.disconnect())) { $('sharing').close(); showStatus('off'); }
};

// A connection link opens the app with the address and key after #. The user confirms before anything is sent.
function readLinkFromAddress() {
  const text = location.hash;
  if (!text.includes('connect=')) return;
  history.replaceState(null, '', location.pathname);
  const link = parseLink(text);
  const same = store.link && link?.url === store.link.url && link.key === store.link.key;
  if (store.link && link && !same) {
    if (!confirm('Byta till ett annat delat lager?')) return;
    if (!attempt(() => store.disconnect())) return;
  }
  openSharing(same ? undefined : text);
}
window.addEventListener('hashchange', readLinkFromAddress);
window.addEventListener('online', () => sync.now());
setInterval(() => { if (!document.hidden) sync.now(); }, 60000);

// Refresh "days left" and changes from other tabs when the app comes back into view.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { for (const id of ['scanner', 'date-scanner']) if ($(id).open) $(id).close(); return; }
  store.reload();
  render();
  sync.now();
});

render();
readLinkFromAddress();
sync.now();
navigator.storage?.persist?.();
navigator.serviceWorker?.register('sw.js').catch(console.error);
