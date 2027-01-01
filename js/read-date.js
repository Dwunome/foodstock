import { inkMap, findLines, clean } from './text-lines.js';
import { readLine } from './line-reader.js';
import { findDates } from './parse-date.js';

// Ways of looking for text, used in turn: dotted print and uneven light, thick print, light text on dark,
// dots on shiny metal.
export const LOOKS = [{ thin: true }, {}, { thin: true, light: true }, { metal: true }];

// Returns { dates, whole } for a picture, see findDates. Every character in a date must have been read surely.
export function readDates(image, look, now) {
  const found = findLines(inkMap(image, look)).map(line => findDates(readLine(clean(line)).sure, now)).filter(f => f.dates.length);
  const whole = found.some(f => f.whole);
  return { dates: [...new Set(found.filter(f => f.whole === whole).flatMap(f => f.dates))].sort(), whole };
}
