import { toISODate, daysLeft } from './dates.js';

const MONTHS = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAJ: 5, MAY: 5, MAI: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OKT: 10, OCT: 10, NOV: 11, DEC: 12, DEZ: 12 };
const MON = `(${Object.keys(MONTHS).join('|')})[A-Z]*`;
const GAP = '[\\s.\\-/,]*';
const ALONE = '(?<![.\\-/]\\s*)'; // not the end of a longer date
const SEP = '(\\s*[.\\-/,]\\s*|\\s+)';

const year = y => (y.length === 2 ? 2000 : 0) + Number(y);
function date(y, m, d) {
  const t = new Date(y, m - 1, d);
  return t.getMonth() === m - 1 && t.getDate() === Number(d) ? toISODate(t) : null;
}
// "Best before March 2027" lasts through the last day of the month.
const monthEnd = (y, m) => m >= 1 && m <= 12 ? toISODate(new Date(y, m, 0)) : null;

// Most reliable formats first. Each returns every possible reading of a match.
const TIERS = [
  [[`(\\d{1,2})${GAP}${MON}${GAP}(\\d{4}|\\d{2})`, m => [date(year(m[3]), MONTHS[m[2]], m[1])]]],
  [
    [`(20\\d\\d)${SEP}(\\d{1,2})\\2(\\d{1,2})`, m => [date(+m[1], m[3], m[4])]],
    [`(\\d{1,2})${SEP}(\\d{1,2})\\2(20\\d\\d)`, m => [date(+m[4], m[3], m[1])]],
  ],
  [[`(\\d\\d)${SEP}(\\d\\d)\\2(\\d\\d)`, m => [date(year(m[4]), m[3], m[1]), date(year(m[1]), m[3], m[4])]]],
  [
    ['(20\\d\\d)(\\d\\d)(\\d\\d)', m => [date(+m[1], m[2], m[3])]],
    ['(\\d\\d)(\\d\\d)(20\\d\\d)', m => [date(+m[3], m[2], m[1])]],
  ],
  [['(\\d\\d)(\\d\\d)(\\d\\d)', m => [date(year(m[1]), m[2], m[3]), date(year(m[3]), m[2], m[1])]]],
  [
    [`${MON}${GAP}(20\\d\\d)`, m => [monthEnd(+m[2], MONTHS[m[1]])]],
    [`${ALONE}(\\d{1,2})\\s*[.\\-/]\\s*(20\\d\\d)`, m => [monthEnd(+m[2], +m[1])]],
  ],
  // Day and month only: the next time that date occurs, or the last one if it just passed.
  [
    [`(\\d{1,2})${GAP}${MON}`, (m, now) => [upcoming(MONTHS[m[2]], m[1], now)]],
    [`${ALONE}(\\d{1,2})\\s*[.\\-/]\\s*(\\d{1,2})(?!\\d|\\s*[.\\-/])`, (m, now) => [upcoming(m[2], m[1], now)]],
  ],
];

function upcoming(m, d, now) {
  const y = now.getFullYear();
  return [y - 1, y, y + 1].map(n => date(n, m, d)).find(iso => iso && daysLeft(iso, now) >= -30);
}

// Returns the possible best before dates in the text, as ISO dates. More than one means the user must choose.
export function parseDates(text, now = new Date()) {
  const clean = text.toUpperCase().replace(/(?<=\d)O(?!KT|CT)|(?<![A-Z])O(?=\d)/g, '0');
  for (const tier of TIERS) {
    const found = new Set();
    for (const [pattern, read] of tier) {
      // The lookahead also finds overlapping matches, as in "12 05.01.27".
      for (const m of clean.matchAll(new RegExp(`(?<![^\\s().,:])(?=${pattern}(?![^\\s.,;:)]))`, 'g'))) {
        for (const iso of read(m, now)) {
          if (iso && daysLeft(iso, now) >= -365 && daysLeft(iso, now) <= 3650) found.add(iso);
        }
      }
    }
    if (found.size) {
      const all = [...found].sort();
      const ahead = all.filter(iso => daysLeft(iso, now) >= 0); // drops packing dates
      return ahead.length ? ahead : all;
    }
  }
  return [];
}
