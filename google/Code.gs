/**
 * Foodstock: delat matlager i Google Sheets med påminnelser i Google Kalender.
 * Installation: se google/README.md.
 * @OnlyCurrentDoc
 */
const APP_URL = 'https://dwunome.github.io/foodstock/';
const SHEET = 'Lager';
const CALENDAR = 'Foodstock';
const REMIND_AT = '09:00';
// The app uses columns A to I. Columns further to the right are left alone.
const HEADERS = ['Vara', 'Antal', 'Bäst före', 'Notis (dagar innan)', 'Plats', 'Kategori', 'Streckkod', 'ID', 'Påminnelse'];
const ID = 7, PLAN = 8;
// Tells the app what this script can do. 2: several reminders per item.
const VERSION = 2;

/** Run once from the editor. Safe to run again. */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('KEY')) props.setProperty('KEY', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''));

  const sheet = ss.getSheetByName(SHEET) || ss.insertSheet(SHEET, 0);
  if (sheet.getLastRow() === 0) {
    // Text format keeps dates as 2027-01-31 and zeros at the start of barcodes.
    sheet.getRange(1, 1, sheet.getMaxRows(), HEADERS.length).setNumberFormat('@');
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold');
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(1, 240);
    sheet.hideColumns(ID + 1, 2);
  }

  const calendarId = props.getProperty('CALENDAR');
  if (!calendarId || !CalendarApp.getCalendarById(calendarId)) {
    const calendar = CalendarApp.createCalendar(CALENDAR, { timeZone: ss.getSpreadsheetTimeZone() });
    props.setProperty('CALENDAR', calendar.getId());
  }

  // Picks up changes made directly in the sheet, also when nobody opens the app.
  if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'daily')) {
    ScriptApp.newTrigger('daily').timeBased().everyDays(1).atHour(4).create();
  }
  daily();
  console.log('Klart! Fortsätt med steg 3 i guiden.');
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Foodstock')
    .addItem('1. Installera', 'install')
    .addItem('2. Anslut appen', 'connectApp')
    .addToUi();
}

/** The same as setup, for the menu in the sheet. */
function install() {
  setup();
  const html = `<div style="font:15px/1.5 sans-serif"><p><b>Installationen är klar.</b> Nu ska skriptet publiceras, så att telefonen når det:</p>
    <ol><li>Välj <b>Tillägg &gt; Apps Script</b> i arkets meny.</li>
    <li>Klicka på <b>Implementera &gt; Ny implementering</b>.</li>
    <li>Klicka på kugghjulet och välj <b>Webbapp</b>.</li>
    <li>Kör som: <b>Jag</b>. Vem har åtkomst: <b>Alla</b>.</li>
    <li>Klicka på <b>Implementera</b> och kopiera adressen som slutar på <b>/exec</b>.</li>
    <li>Gå tillbaka hit och välj <b>Foodstock &gt; 2. Anslut appen</b>.</li></ol></div>`;
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(html).setWidth(460).setHeight(360), 'Nästa steg');
}

function connectApp() {
  const ui = SpreadsheetApp.getUi();
  const key = PropertiesService.getScriptProperties().getProperty('KEY');
  if (!key) return ui.alert('Välj Foodstock > 1. Installera först.');
  const answer = ui.prompt('Anslut appen', 'Klistra in webbappens URL (slutar på /exec):', ui.ButtonSet.OK_CANCEL);
  if (answer.getSelectedButton() !== ui.Button.OK) return;
  const url = answer.getResponseText().trim();
  if (!/^https:\/\/script\.google\.com\/[\w\-./]+\/exec$/.test(url)) {
    return ui.alert('Det är inte rätt adress. Den ska börja med https://script.google.com/ och sluta på /exec.');
  }
  const link = `${APP_URL}#connect=${encodeURIComponent(url)}&key=${key}`;
  // The link still works if the QR code cannot be drawn.
  const html = `<div style="font:15px/1.5 sans-serif"><div id="qr" style="width:260px;margin:auto"></div>
    <p>Skanna koden med telefonens vanliga kamera, öppna länken i Chrome och tryck <b>Anslut</b>. Visa den bara för dem som ska ha tillgång till lagret.</p>
    <p><a href="${link.replace(/&/g, '&amp;')}" target="_blank">Öppna Foodstock på den här datorn</a></p></div>
    <script type="module">
      import qrcode from '${APP_URL}vendor/qrcode/qrcode.js';
      const qr = qrcode(0, 'M');
      qr.addData('${link}');
      qr.make();
      document.getElementById('qr').innerHTML = qr.createSvgTag({ scalable: true, margin: 4 });
    </script>`;
  ui.showModalDialog(HtmlService.createHtmlOutput(html).setWidth(420).setHeight(460), 'Anslut appen');
}

function doGet() {
  return ContentService.createTextOutput('Foodstock är igång.');
}

/** The app sends its changes and gets the whole stock back. */
function doPost(e) {
  let result;
  try {
    const request = JSON.parse(e.postData.contents);
    const key = PropertiesService.getScriptProperties().getProperty('KEY');
    result = key && request.key === key ? sync(request.changes || []) : { ok: false, error: 'key' };
  } catch (err) {
    console.error(err);
    result = { ok: false, error: String(err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}

function daily() { sync([], true); }

function sync(changes, always) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sheet = openSheet();
    if (changes.length) writeChanges(sheet, changes);
    const rows = readRows(sheet);
    const planned = planReminders(sheet, rows);
    let calendar = true;
    const props = PropertiesService.getScriptProperties();
    if (changes.length || planned || always || props.getProperty('CALENDAR_FAILED')) {
      // A calendar problem must not stop the stock from being shared.
      try {
        updateCalendar(rows);
        props.deleteProperty('CALENDAR_FAILED');
      } catch (err) {
        console.error(err);
        props.setProperty('CALENDAR_FAILED', '1');
        calendar = false;
      }
    }
    SpreadsheetApp.flush();
    return { ok: true, version: VERSION, calendar, items: rows.map(r => r.item) };
  } finally {
    lock.releaseLock();
  }
}

function openSheet() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET);
  if (!sheet) throw new Error(`Fliken ${SHEET} saknas. Kör setup.`);
  const headers = sheet.getRange(1, 1, 1, HEADERS.length).getValues()[0];
  const wrong = HEADERS.find((h, i) => headers[i] !== h);
  if (wrong) throw new Error(`Kolumnen "${wrong}" saknas eller har flyttats i arket.`);
  return sheet;
}

function readRows(sheet) {
  const count = sheet.getLastRow() - 1;
  if (count < 1) return [];
  const seen = new Set();
  const rows = [];
  sheet.getRange(2, 1, count, HEADERS.length).getValues().forEach((v, i) => {
    const name = String(v[0]).trim();
    if (!name) return;
    let id = String(v[ID]);
    if (!id || seen.has(id)) { // typed or copied by hand
      id = Utilities.getUuid();
      sheet.getRange(i + 2, ID + 1).setValue(id);
    }
    seen.add(id);
    rows.push({
      row: i + 2,
      plan: String(v[PLAN]),
      item: {
        id, name,
        quantity: Math.max(1, Math.round(Number(v[1])) || 1),
        expiry: isoDate(v[2]),
        notify: packDays(/^\s*\d{1,3}([\s,;]+\d{1,3})*\s*$/.test(v[3]) ? String(v[3]).match(/\d+/g).map(Number) : []),
        location: String(v[4]), category: String(v[5]), barcode: String(v[6]),
      },
    });
  });
  return rows;
}

function writeChanges(sheet, changes) {
  const count = sheet.getLastRow() - 1;
  const ids = count < 1 ? [] : sheet.getRange(2, ID + 1, count, 1).getValues().map(r => String(r[0]));
  const added = [], removed = [];
  changes.forEach(c => {
    if (!/^[\w-]{1,64}$/.test(c.id)) throw new Error('Ogiltigt ID');
    const index = ids.indexOf(c.id);
    if (c.deletedAt) {
      if (index >= 0) removed.push(index + 2);
      return;
    }
    const values = [text(c.name, 120), Math.max(1, Math.round(Number(c.quantity)) || 1), isoDate(c.expiry),
      listDays(packDays(listDays(c.notify).filter(n => Number.isInteger(n) && n >= 0 && n <= 999))).join(', '), text(c.location, 60), text(c.category, 60), text(c.barcode, 20), c.id];
    if (!values[0]) values[0] = 'Namnlös vara';
    if (index >= 0) sheet.getRange(index + 2, 1, 1, values.length).setValues([values]);
    else added.push(values);
  });
  if (added.length) {
    const first = sheet.getLastRow() + 1;
    const missing = first + added.length - 1 - sheet.getMaxRows();
    if (missing > 0) sheet.insertRowsAfter(sheet.getMaxRows(), missing);
    sheet.getRange(first, 1, added.length, added[0].length).setNumberFormat('@').setValues(added);
  }
  removed.sort((a, b) => b - a).forEach(row => sheet.deleteRow(row));
}

// Reminders are null, a number of days, or a list with most days first.
function listDays(notify) { return notify == null ? [] : [].concat(notify); }

function packDays(days) {
  const list = [...new Set(days)].sort((a, b) => b - a);
  return list.length > 1 ? list : list.length ? list[0] : null;
}

// A value that starts with = or + would become a formula.
function text(value, max) { return String(value == null ? '' : value).replace(/^[\s=+]+/, '').trim().slice(0, max); }

function timeZone() { return SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone(); }

function isoDate(value) {
  if (value instanceof Date) return Utilities.formatDate(value, timeZone(), 'yyyy-MM-dd');
  const m = /^\s*(\d{4})-(\d{1,2})-(\d{1,2})\s*$/.exec(value);
  if (!m) return '';
  const iso = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  return addDays(iso, 0) === iso ? iso : '';
}

function addDays(iso, days) {
  const t = Date.parse(iso + 'T00:00:00Z');
  return isNaN(t) ? '' : new Date(t + days * 86400000).toISOString().slice(0, 10);
}

/**
 * Stores "expiry|days|reminder dates" per row, with a date for each number of days. A date is only worked
 * out once for an expiry date, so an item that is added late gets one reminder, not one every day.
 */
function planReminders(sheet, rows) {
  const now = new Date();
  const today = Utilities.formatDate(now, timeZone(), 'yyyy-MM-dd');
  const first = Utilities.formatDate(now, timeZone(), 'HH:mm') < REMIND_AT ? today : addDays(today, 1);
  let changed = false;
  rows.forEach(r => {
    const { expiry, notify } = r.item;
    const days = listDays(notify);
    let plan = '';
    if (expiry && days.length) {
      const [oldExpiry, oldDays = '', oldDates = ''] = r.plan.split('|');
      const known = oldExpiry === expiry ? oldDays.split(',') : [];
      const dates = days.map(n => {
        const index = known.indexOf(String(n));
        if (index >= 0) return oldDates.split(',')[index] || '';
        const wanted = addDays(expiry, -n);
        const date = wanted < first ? first : wanted;
        return date <= expiry ? date : '';
      });
      plan = [expiry, days, dates].join('|');
    }
    if (plan === r.plan) return;
    sheet.getRange(r.row, PLAN + 1).setValue(plan);
    r.plan = plan;
    changed = true;
  });
  return changed;
}

/** Makes the coming events match the stock: one event per day, listing what to use up. */
function updateCalendar(rows) {
  const calendar = CalendarApp.getCalendarById(PropertiesService.getScriptProperties().getProperty('CALENDAR'));
  if (!calendar) throw new Error('Kalendern saknas. Kör setup.');
  const now = new Date();
  const days = {};
  rows.forEach(r => {
    new Set((r.plan.split('|')[2] || '').split(',')).forEach(date => {
      if (date) (days[date] = days[date] || []).push(r.item);
    });
  });

  const wanted = new Map();
  Object.keys(days).forEach(date => {
    const start = Utilities.parseDate(`${date} ${REMIND_AT}`, timeZone(), 'yyyy-MM-dd HH:mm');
    if (start <= now) return;
    const items = days[date].sort((a, b) => a.expiry < b.expiry ? -1 : a.expiry > b.expiry ? 1 : 0);
    const lines = items.map(i => `${i.name} går ut ${when(date, i.expiry)}`);
    const title = items.length === 1 ? lines[0] : `${items.length} varor går ut snart: ${items.map(i => i.name).join(', ')}`;
    const event = { start, title: title.slice(0, 250), description: lines.join('\n') };
    wanted.set(eventKey(start, event.title, event.description), event);
  });

  calendar.getEvents(now, new Date(now.getTime() + 11 * 366 * 86400000)).forEach(ev => {
    if (ev.getTag('foodstock') !== '1' || ev.getStartTime() <= now) return;
    if (!wanted.delete(eventKey(ev.getStartTime(), ev.getTitle(), ev.getDescription()))) ev.deleteEvent();
  });
  wanted.forEach(({ start, title, description }) => {
    const ev = calendar.createEvent(title, start, new Date(start.getTime() + 15 * 60000), { description });
    ev.setTag('foodstock', '1');
    ev.removeAllReminders();
    ev.addPopupReminder(0);
  });
}

function eventKey(start, title, description) { return [start.getTime(), title, description].join('\n'); }

function when(from, expiry) {
  const n = Math.round((Date.parse(expiry) - Date.parse(from)) / 86400000);
  return n === 0 ? 'i dag' : n === 1 ? 'i morgon' : `om ${n} dagar`;
}
