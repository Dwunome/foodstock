import { inkMap, findLines, clean, toCanvas } from './text-lines.js';
import { readDigits } from './digits.js';
import { parseDates } from './parse-date.js';

// Drops words with anything unsure in them.
const sureWords = text => text.split(' ').filter(w => !w.includes('X')).join(' ');

// Tesseract often mistakes dotted digits, so the digit reader must have seen the same ones.
function confirmed(iso, text, guess) {
  const [year, month, day] = iso.split('-').map(Number);
  const has = n => guess.includes(String(n));
  const lastDay = new Date(year, month, 0).getDate() === day; // may come from a date without a day
  return has(year % 100) && (has(month) || /[A-Z]{3}/i.test(text)) && (has(day) || lastDay);
}

// Takes numbers from the digit reader and the rest, such as month names, from Tesseract.
function combine(text, sure) {
  const words = text.trim().split(/\s+/), numbers = sure.split(' ');
  if (words.length !== numbers.length) return text;
  return words.map((w, i) => /^\d+$/.test(w) && /^\d+$/.test(numbers[i]) ? numbers[i] : w).join(' ');
}

// Returns the possible dates in a picture. recognize(canvas) is Tesseract, which also reads month names.
export async function readDates(image, recognize, light = false) {
  const lines = findLines(inkMap(image, light)).map(clean).map(line => ({ line, ...readDigits(line) }));
  const found = new Set(lines.flatMap(({ sure }) => parseDates(sureWords(sure))));
  if (!found.size) {
    for (const { line, sure, guess } of lines.slice(0, 2)) {
      const text = combine(await recognize(toCanvas(line)), sure);
      const dates = parseDates(text);
      if (dates.every(iso => confirmed(iso, text, guess))) dates.forEach(iso => found.add(iso));
    }
  }
  return [...found].sort();
}
