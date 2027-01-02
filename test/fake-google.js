// A small stand-in for the Google services that google/Code.gs uses.
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import vm from 'node:vm';

export function fakeGoogle(now = () => new Date()) {
  const TZ = 'Europe/Stockholm';
  const g = { rows: [], events: [], props: {}, triggers: [], sheet: null, calendar: null };
  const parts = d => Object.fromEntries(new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit',
    day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(d).map(p => [p.type, p.value]));
  const format = (d, _tz, f) => { const p = parts(d); return f.replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day).replace('HH', p.hour).replace('mm', p.minute); };
  const cell = v => v instanceof Date ? new Now(v.getTime()) : v;
  const range = (r, c, h = 1, w = 1) => {
    const self = {
      getValues: () => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => cell(g.rows[r - 1 + i]?.[c - 1 + j] ?? ''))),
      setValues: v => {
        if (v.length !== h || v.some(x => x.length !== w)) throw new Error('Wrong range size');
        v.forEach((row, i) => row.forEach((x, j) => { (g.rows[r - 1 + i] ??= [])[c - 1 + j] = x instanceof Date ? x : String(x); }));
        return self;
      },
      setValue: v => self.setValues([[v]]), setNumberFormat: () => self, setFontWeight: () => self,
    };
    return self;
  };
  const sheet = {
    getRange: range, getLastRow: () => g.rows.length, getMaxRows: () => 1000, insertRowsAfter() {}, setFrozenRows() {},
    setColumnWidth() {}, hideColumns() {}, deleteRow: n => g.rows.splice(n - 1, 1),
  };
  const ss = { getSheetByName: () => g.sheet, insertSheet: () => (g.sheet = sheet), getSpreadsheetTimeZone: () => TZ };
  const calendar = {
    getId: () => 'cal',
    getEvents: (from, to) => g.events.filter(e => e.start < to && e.end > from),
    createEvent: (title, start, end, { description }) => {
      const e = { title, start, end, description, tags: {}, reminders: [] };
      g.events.push(e);
      return Object.assign(e, {
        setTag: (k, v) => { e.tags[k] = v; }, getTag: k => e.tags[k] ?? null, getTitle: () => e.title, getDescription: () => e.description,
        getStartTime: () => e.start, deleteEvent: () => g.events.splice(g.events.indexOf(e), 1),
        removeAllReminders: () => { e.reminders = []; }, addPopupReminder: m => e.reminders.push(m),
      });
    },
  };
  class Now extends Date { constructor(...a) { super(...(a.length ? a : [now().getTime()])); } }
  const ui = {
    ButtonSet: {}, Button: { OK: 'ok' }, alert: m => { g.alert = m; }, showModalDialog: html => { g.dialog = html.body; },
    prompt: () => ({ getSelectedButton: () => 'ok', getResponseText: () => g.answer }),
  };
  const page = body => ({ body, setWidth() { return this; }, setHeight() { return this; } });
  const text = s => ({ body: s, setMimeType() { return this; } });
  const context = vm.createContext({
    console: { log() {}, error() {} }, Date: Now,
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, flush() {}, getUi: () => ui },
    HtmlService: { createHtmlOutput: page },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: k => g.props[k] ?? null, setProperty: (k, v) => { g.props[k] = v; }, deleteProperty: k => { delete g.props[k]; } }) },
    CalendarApp: { createCalendar: () => (g.calendar = calendar), getCalendarById: () => g.calendar },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ScriptApp: { getProjectTriggers: () => g.triggers, newTrigger: f => {
      const t = { getHandlerFunction: () => f, timeBased: () => t, everyDays: () => t, atHour: () => t, create: () => g.triggers.push(t) }; return t; } },
    ContentService: { createTextOutput: text, MimeType: { JSON: 'json' } },
    Utilities: { getUuid: randomUUID, formatDate: format, parseDate: s => {
      const utc = new Date(`${s.replace(' ', 'T')}:00Z`);
      return new Now([1, 2].map(h => utc.getTime() - h * 3600000).find(t => format(new Date(t), TZ, 'yyyy-MM-dd HH:mm') === s)); } },
  });
  vm.runInContext(readFileSync(new URL('../google/Code.gs', import.meta.url), 'utf8'), context);
  g.run = name => vm.runInContext(`${name}()`, context);
  g.post = body => JSON.parse(context.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } }).body);
  return g;
}
