// Booking rules: 9:00 AM to 1:00 PM, hourly slots (9, 10, 11, 12), every day except Friday.
// All calculations use Saudi time (UTC+3) regardless of the server's timezone.
const SLOT_HOURS = [9, 10, 11, 12];
const WINDOW_DAYS = 365;      // how many days ahead can be booked
const MIN_LEAD_MINUTES = 60;  // a slot must start at least 1 hour from now
const RIYADH_OFFSET_MS = 3 * 60 * 60 * 1000;

const pad = (n) => String(n).padStart(2, '0');
const riyadhNow = () => new Date(Date.now() + RIYADH_OFFSET_MS);
const fmtDate = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

function todayStr() {
  return fmtDate(riyadhNow());
}

function parseDate(str) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str || '')) return null;
  const [y, m, d] = str.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return fmtDate(date) === str ? date : null;
}

const isFriday = (str) => parseDate(str)?.getUTCDay() === 5;

// hours of this day that can still be booked (ignores already-taken slots)
function openHours(dateStr) {
  if (dateStr !== todayStr()) return [...SLOT_HOURS];
  const now = riyadhNow();
  const minutesNow = now.getUTCHours() * 60 + now.getUTCMinutes();
  return SLOT_HOURS.filter((h) => h * 60 >= minutesNow + MIN_LEAD_MINUTES);
}

function bookableDays() {
  const base = riyadhNow();
  const days = [];
  for (let i = 0; i < WINDOW_DAYS; i++) {
    const s = fmtDate(new Date(base.getTime() + i * 86400000));
    if (!isFriday(s) && openHours(s).length) days.push(s);
  }
  return days;
}

function isValidSlot(dateStr, timeStr) {
  const m = /^(\d{2}):00$/.exec(timeStr || '');
  if (!m) return false;
  return bookableDays().includes(dateStr) && openHours(dateStr).includes(Number(m[1]));
}

module.exports = { SLOT_HOURS, todayStr, parseDate, openHours, bookableDays, isValidSlot };
