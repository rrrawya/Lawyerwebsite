const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

function normalizeDigits(value) {
  return String(value ?? '')
    .replace(/[٠-٩]/g, (d) => ARABIC_DIGITS.indexOf(d))
    .replace(/[۰-۹]/g, (d) => PERSIAN_DIGITS.indexOf(d));
}

function normalizeEmail(value) {
  const email = String(value ?? '').trim().toLowerCase();
  if (email.length > 190 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

// Saudi national ID / iqama: 10 digits starting with 1 or 2
function normalizeNationalId(value) {
  const id = normalizeDigits(value).replace(/\s/g, '');
  return /^[12]\d{9}$/.test(id) ? id : null;
}

// Saudi mobile: 05xxxxxxxx, 5xxxxxxxx, +9665xxxxxxxx, 009665xxxxxxxx  -> 05xxxxxxxx
function normalizePhone(value) {
  let digits = normalizeDigits(value).replace(/[^\d]/g, '');
  digits = digits.replace(/^00966/, '').replace(/^966/, '').replace(/^0/, '');
  return /^5\d{8}$/.test(digits) ? `0${digits}` : null;
}

// "four-part name": at least 4 words
function normalizeFullName(value) {
  const name = String(value ?? '').trim().replace(/\s+/g, ' ');
  if (name.length > 190) return null;
  return name.split(' ').length >= 4 ? name : null;
}

module.exports = { normalizeDigits, normalizeEmail, normalizeNationalId, normalizePhone, normalizeFullName };
