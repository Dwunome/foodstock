// An item's notices: null for none, a number of days before the expiry date, or a list of several.
export const notifyDays = notify => notify == null ? [] : [notify].flat();

// The shortest form of a list of days, most days first. One notice stays a plain number.
export function packDays(days) {
  const list = [...new Set(days)].sort((a, b) => b - a);
  return list.length > 1 ? list : list[0] ?? null;
}

export function notifyText(notify) {
  const days = notifyDays(notify);
  const before = days.filter(n => n > 0);
  const parts = before.length ? [`${join(before)} ${before.length === 1 && before[0] === 1 ? 'dag' : 'dagar'} innan`] : [];
  if (days.includes(0)) parts.push('samma dag');
  return parts.join(' och ');
}

const join = list => list.length > 1 ? `${list.slice(0, -1).join(', ')} och ${list.at(-1)}` : String(list[0]);
