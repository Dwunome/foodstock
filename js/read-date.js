import { inkMap, findLines, clean } from './text-lines.js';
import { readLine } from './line-reader.js';
import { parseDates } from './parse-date.js';

// Ways of looking for text, used in turn: dotted print and uneven light, thick print, light text on dark.
export const LOOKS = [{ thin: true }, {}, { thin: true, light: true }];

// Returns the possible dates in a picture. A date counts only when every character in it was read surely.
export function readDates(image, look, now) {
  const found = new Set();
  for (const line of findLines(inkMap(image, look))) parseDates(readLine(clean(line)).sure, now).forEach(d => found.add(d));
  return [...found].sort();
}
