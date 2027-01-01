import { toISODate, daysLeft } from './dates.js';

const MONTHS = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAJ: 5, MAY: 5, MAI: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OKT: 10, OCT: 10, NOV: 11, DEC: 12, DEZ: 12 };
const MON = `(${Object.keys(MONTHS).join('|')})[A-Z]*`;
const GAP = '[\\s.\\-/,]*';
const ALONE = '(?<![.\\-/]\\s*)'; // not the end of a longer date
const LAST = '(?=\\.?\\s*(?:$|[|A-Z]|\\d\\d:\\d\\d))'; // no year that was hard to read follows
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
  [
    [`(\\d{1,2})${GAP}${MON}${GAP}(\\d{4}|\\d{2})`, m => [date(year(m[3]), MONTHS[m[2]], m[1])]],
    [`${MON}${GAP}(\\d{1,2})[\\s.\\-/,]+(\\d{4}|\\d{2})`, m => [date(year(m[3]), MONTHS[m[1]], m[2])]],
    [`(20\\d\\d)${GAP}${MON}${GAP}(\\d{1,2})`, m => [date(+m[1], MONTHS[m[2]], m[3])]],
  ],
  [
    // With a full year, the separators need not be read right, and one of them may be missing.
    ['(\\d\\d)[\\s.\\-/]?(\\d\\d)[\\s.\\-/]?(20\\d\\d)(?!\\d)', m => /^\d+$/.test(m[0]) ? [] : [date(+m[3], m[2], m[1])]],
    ['(20\\d\\d)[\\s.:\\-/,]+(\\d\\d)[\\s.:\\-/,]+(\\d\\d)', m => [date(+m[1], m[2], m[3])]],
    ['(20\\d\\d)[\\s.\\-/]*(\\d\\d)[\\s.\\-/]*(\\d\\d)', m => [date(+m[1], m[2], m[3])]],
    ['(\\d{1,2})[\\s.:\\-/,]+(\\d{1,2})[\\s.:\\-/,]+(20\\d\\d)', m => [date(+m[3], m[2], m[1])]],
  ],
  [[`(\\d\\d)${SEP}(\\d\\d)\\2(\\d\\d)`, m => [date(year(m[4]), m[3], m[1]), date(year(m[1]), m[3], m[4])]]],
  [
    ['(20\\d\\d)(\\d\\d)(\\d\\d)', m => [date(+m[1], m[2], m[3])]],
    ['(\\d\\d)(\\d\\d)(20\\d\\d)', m => [date(+m[3], m[2], m[1])]],
  ],
  [
    [`${MON}${GAP}(20\\d\\d)`, m => [monthEnd(+m[2], MONTHS[m[1]])]],
    [`${ALONE}(\\d{1,2})\\s*[.\\-/]\\s*(20\\d\\d)`, m => [monthEnd(+m[2], +m[1])]],
  ],
  [['(\\d\\d)(\\d\\d) ?(\\d\\d)', m => [date(year(m[1]), m[2], m[3]), date(year(m[3]), m[2], m[1])]]],
  // Day and month only: the next time that date occurs, or the last one if it just passed.
  [
    [`(\\d{1,2})${GAP}${MON}${LAST}`, (m, now) => [upcoming(MONTHS[m[2]], m[1], now)]],
    [`${ALONE}(\\d\\d)\\s*[.\\-/]\\s*(\\d\\d)${LAST}`, (m, now) => [upcoming(m[2], m[1], now)]],
  ],
];

function upcoming(m, d, now) {
  const y = now.getFullYear();
  return [y - 1, y, y + 1].map(n => date(n, m, d)).find(iso => iso && daysLeft(iso, now) >= -30);
}

// Labels that stand right before a date. They also make it clear where the date starts.
const PACKED = /\b(PKG|PKD|PACK|PACKED|PACKAD|PROD|PRODUCED|PRODUCTION|MFG|MFD|TILLV)\b/;
const LABEL = /\b(BBE|BB|BF|BBD|EXP|EXPIRY|MHD|TMC|DLC|DATE|DATO|DATUM|END|BEFORE|F.RE|PKG|PKD|PROD|MFG|MFD)(?=\d)/g;

export const parseDates = (text, now) => findDates(text, now).dates;

// Returns { dates, whole }: the possible best before dates in the text, as ISO dates. More than one means the
// user must choose. whole is false when only a day and a month were found, which may be a part of a longer date.
// Dates that have passed are only returned when there is no later one. Packing dates are left out when labeled.
export function findDates(text, now = new Date()) {
  const clean = text.toUpperCase()
    .replace(/(?<=\d)O(?!KT|CT)|(?<![A-Z])O(?=\d)/g, '0')
    // The line reader has no letter O.
    .replace(/0(?=KT|CT)/g, 'O').replace(/N0V/g, 'NOV').replace(/M\.?AT(?=[\s.]?\d)/g, 'MAJ').replace(/F0RE/g, 'FORE').replace(/PR0D/g, 'PROD')
    .replace(/\bP(K[?6C]|\?G)(?![A-Z])/g, 'PKG')
    // Missing spaces around a date.
    .replace(/([A-Z]{2})(?=\d\d[.\-/]\d\d[.\-/])/g, '$1 ').replace(/(20\d\d)(?=\d\d:\d\d)/g, '$1 ').replace(/(\d)I?(?=L\d)/g, '$1 ')
    // A complete date with a mark or a letter right next to it.
    .replace(/[^\d\s]?(20\d\d[.\-/]\d\d[.\-/]\d\d)(?=[^\s])/g, ' $1 ').replace(/(\d\d(?:[.\-/]\d\d[.\-/]?|\d\d[.\-/])20\d\d)(?=[^\d\s])/g, '$1 ')
    .replace(LABEL, '$1 ');
  // A packing date and a best before date can share a line.
  const parts = clean.split(new RegExp(`(?=${PACKED.source}|\\b(?:BBE|BB|EXP|BEST|B.ST|MHD)\\b)`)).filter(p => p && !PACKED.test(p));
  if (!parts.length) return { dates: [], whole: false };
  const source = parts.join(' | ');
  for (const tier of TIERS) {
    const found = new Set();
    for (const [pattern, read] of tier) {
      // The lookahead also finds overlapping matches, as in "12 05.01.27".
      for (const m of source.matchAll(new RegExp(`(?<![^\\s().,:])(?=${pattern}(?![^\\s.,;:)]))`, 'g'))) {
        for (const iso of read(m, now)) {
          if (iso && daysLeft(iso, now) >= -365 && daysLeft(iso, now) <= 3650) found.add(iso);
        }
      }
    }
    if (found.size) {
      const all = [...found].sort();
      const ahead = all.filter(iso => daysLeft(iso, now) >= 0);
      return { dates: ahead.length ? ahead : all, whole: tier !== TIERS.at(-1) };
    }
  }
  return { dates: [], whole: false };
}
