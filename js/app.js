import { Store } from './store.js';
import { expiryInfo, toISODate } from './dates.js';
import { cleanBarcode, lookupName } from './products.js';
import { scanBarcode } from './scanner.js';
import { scanDate } from './date-scanner.js';
import { makeXlsx } from './xlsx.js';

const LOCATIONS = ['Kyl', 'Frys', 'Skafferi', 'Övrigt'];
const CATEGORIES = ['Mejeri', 'Kött och fisk', 'Frukt och grönt', 'Bröd', 'Torrvaror', 'Konserver', 'Färdigmat', 'Dryck', 'Övrigt'];

const $ = id => document.getElementById(id);
const store = new Store();
const form = $('item-form');
const field = form.elements;
let editing = null;      // the item in the form; has an id when it already exists
let stopScanner = null;
let stopDateScanner = null;
let lookup = null;
let toastTimer;

const fill = (select, values, all) => select.replaceChildren(
  ...(all ? [new Option(all, '')] : []), ...values.map(v => new Option(v, v)));
fill($('filter-location'), LOCATIONS, 'Alla platser');
fill($('filter-category'), CATEGORIES, 'Alla kategorier');
fill(field.location, LOCATIONS, 'Ej vald');
fill(field.category, CATEGORIES, 'Ej vald');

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
    const place = [item.location, item.category].filter(Boolean).join(' · ');
    if (place) open.append(el('span', place));
    open.onclick = () => openEditor(item);
    const use = el('button', 'Använd', 'use');
    use.setAttribute('aria-label', `Använd en ${item.name}`);
    use.onclick = () => changeWithUndo(item, () => store.useOne(item.id), `${item.name}: en använd`);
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
  const { quantity, deletedAt } = item;
  if (attempt(change)) toast(message, () => attempt(() => store.update(item.id, { quantity, deletedAt })));
}

function toast(message, undo) {
  clearTimeout(toastTimer);
  $('toast').firstElementChild.textContent = message;
  $('undo').hidden = !undo;
  $('undo').onclick = () => { $('toast').hidden = true; undo(); };
  $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 6000);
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
  field.location.value = item.location ?? '';
  field.category.value = item.category ?? '';
  field.quantity.value = item.quantity ?? 1;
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
$('scan-cancel').onclick = () => $('scanner').close();
$('edit-cancel').onclick = () => $('editor').close();
$('code-form').onsubmit = e => { e.preventDefault(); scanned($('code').value); };
for (const id of ['search', 'filter-location', 'filter-category']) $(id).oninput = render;

form.onsubmit = e => {
  e.preventDefault();
  const name = field.name.value.trim();
  if (!name) { field.name.value = ''; form.reportValidity(); return; }
  const next = e.submitter?.value === 'next' && !$('save-next').hidden;
  const saved = attempt(() => store.save({
    id: editing.id, barcode: editing.barcode ?? '', name, expiry: field.expiry.value,
    location: field.location.value, category: field.category.value, quantity: field.quantity.valueAsNumber,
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
  const rows = store.list().map(i => [i.name, i.quantity, i.expiry ? new Date(i.expiry) : '', i.location, i.category, i.barcode]);
  const blob = makeXlsx([['Vara', 'Antal', 'Bäst före', 'Plats', 'Kategori', 'Streckkod'], ...rows], [32, 8, 12, 12, 18, 16]);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `foodstock-${toISODate(new Date())}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
};

// Refresh "days left" and changes from other tabs when the app comes back into view.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { for (const id of ['scanner', 'date-scanner']) if ($(id).open) $(id).close(); return; }
  store.reload();
  render();
});

render();
navigator.storage?.persist?.();
navigator.serviceWorker?.register('sw.js').catch(console.error);
