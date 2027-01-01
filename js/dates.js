const DAY = 86400000;

export function toISODate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Compares calendar dates in UTC so that daylight saving never shifts the result.
export function daysLeft(expiry, now = new Date()) {
  return Math.round((Date.parse(expiry) - Date.parse(toISODate(now))) / DAY);
}

export function expiryInfo(expiry, now = new Date()) {
  if (!expiry) return { text: 'Inget datum', level: '' };
  const n = daysLeft(expiry, now);
  if (n < 0) return { text: n === -1 ? 'Gick ut i går' : `Gick ut för ${-n} dagar sedan`, level: 'expired' };
  if (n === 0) return { text: 'Går ut i dag', level: 'soon' };
  if (n === 1) return { text: 'Går ut i morgon', level: 'soon' };
  return { text: n <= 30 ? `${n} dagar kvar` : `Bäst före ${expiry}`, level: n <= 3 ? 'soon' : '' };
}
