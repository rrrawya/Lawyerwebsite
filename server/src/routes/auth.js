const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const pool = require('../config/db');
const { sendMail } = require('../utils/mailer');
const { normalizeEmail, normalizeDigits } = require('../utils/validate');
const { issue, clear, read } = require('../middleware/auth');

const router = express.Router();
const limiter = (limit) =>
  rateLimit({ windowMs: 15 * 60 * 1000, limit, standardHeaders: true, legacyHeaders: false, message: { error: 'too_many_requests' } });

// 1) client enters email -> we email a 6-digit code (valid 10 minutes)
router.post('/request-otp', limiter(8), async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body.email);
    if (!email) return res.status(400).json({ error: 'invalid_email' });

    const [recent] = await pool.query(
      'SELECT id FROM otp_codes WHERE email = ? AND created_at > (NOW() - INTERVAL 60 SECOND) LIMIT 1',
      [email]
    );
    if (recent.length) return res.status(429).json({ error: 'wait_before_resend' });

    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    const hash = await bcrypt.hash(code, 8);
    await pool.query(
      'INSERT INTO otp_codes (email, code_hash, expires_at) VALUES (?, ?, NOW() + INTERVAL 10 MINUTE)',
      [email, hash]
    );

  await sendMail({
  to: email,
  subject: 'رمز الدخول | Verification code',
  text: `رمز الدخول الخاص بك: ${code}\nصالح لمدة 10 دقائق. لا تشاركه مع أحد.\n\nYour verification code: ${code}\nValid for 10 minutes. Do not share it with anyone.`,
});

console.log('OTP email send completed for:', email);

res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
// 2) client enters the code -> session cookie
router.post('/verify-otp', limiter(20), async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body.email);
    const code = normalizeDigits(req.body.code).trim();
    if (!email) return res.status(400).json({ error: 'invalid_email' });
    if (!/^\d{6}$/.test(code)) return res.status(400).json({ error: 'invalid_code' });

    const [rows] = await pool.query(
      'SELECT id, code_hash, attempts FROM otp_codes WHERE email = ? AND used_at IS NULL AND expires_at > NOW() ORDER BY id DESC LIMIT 1',
      [email]
    );
    if (!rows.length) return res.status(400).json({ error: 'code_expired' });

    const row = rows[0];
    if (row.attempts >= 5) return res.status(429).json({ error: 'too_many_attempts' });

    const ok = await bcrypt.compare(code, row.code_hash);
    if (!ok) {
      await pool.query('UPDATE otp_codes SET attempts = attempts + 1 WHERE id = ?', [row.id]);
      return res.status(400).json({ error: 'wrong_code' });
    }
    await pool.query('UPDATE otp_codes SET used_at = NOW() WHERE id = ?', [row.id]);

    issue(res, 'client_token', { role: 'client', email }, 12);
    res.json({ ok: true, email });
  } catch (err) {
    next(err);
  }
});

router.get('/me', (req, res) => {
  const p = read(req, 'client_token', 'client');
  if (!p) return res.status(401).json({ error: 'unauthorized' });
  res.json({ email: p.email });
});

router.post('/logout', (req, res) => {
  clear(res, 'client_token');
  res.json({ ok: true });
});

module.exports = router;
