const express = require('express');
const bcrypt = require('bcryptjs');
const path = require('path');
const rateLimit = require('express-rate-limit');
const pool = require('../config/db');
const { sendMail } = require('../utils/mailer');
const { normalizeEmail } = require('../utils/validate');
const { todayStr, parseDate } = require('../utils/slots');
const { issue, clear, read, requireAdmin } = require('../middleware/auth');

const router = express.Router();
const UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads');
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 12); // keeps login timing equal for unknown emails

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'too_many_requests' },
});

const BRANCH_AR = { abha: 'أبها', jazan: 'جازان' };

function formatDateAr(dateStr) {
  const d = parseDate(dateStr);
  return d
    ? new Intl.DateTimeFormat('ar-SA-u-ca-gregory', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(d)
    : dateStr;
}
function formatTimeAr(time) {
  const h = Number(String(time).slice(0, 2));
  return `${h}:00 ${h < 12 ? 'صباحاً' : 'ظهراً'}`;
}

// ---- session ----
router.post('/login', loginLimiter, async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body.email) || '';
    const password = String(req.body.password || '');
    const [rows] = await pool.query('SELECT id, email, password_hash FROM admins WHERE email = ?', [email]);
    const ok = await bcrypt.compare(password, rows[0] ? rows[0].password_hash : DUMMY_HASH);
    if (!rows.length || !ok) return res.status(401).json({ error: 'invalid_credentials' });
    issue(res, 'admin_token', { role: 'admin', id: rows[0].id, email: rows[0].email }, 8);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.get('/me', (req, res) => {
  const p = read(req, 'admin_token', 'admin');
  if (!p) return res.status(401).json({ error: 'unauthorized' });
  res.json({ email: p.email });
});

router.post('/logout', (req, res) => {
  clear(res, 'admin_token');
  res.json({ ok: true });
});

// everything below needs the lawyer's session
router.use(requireAdmin);

// ---- dashboard summary: profile, branches, counters ----
router.get('/summary', async (req, res, next) => {
  try {
    const today = todayStr();
    const [[profile]] = await pool.query(
      'SELECT full_name, doc_number, membership_no, license_no FROM lawyer_profile WHERE id = 1'
    );
    const [[counts]] = await pool.query(
      `SELECT
         SUM(status = 'new') AS new_count,
         SUM(status = 'review') AS review_count,
         SUM(status = 'rejected' OR (status = 'accepted' AND appointment_date < ?)) AS previous_count,
         SUM(status = 'accepted' AND appointment_date >= ?) AS booked_count
       FROM requests`,
      [today, today]
    );
    const [branchRows] = await pool.query(
      "SELECT branch, COUNT(*) AS c FROM requests WHERE consultation_type = 'in_person' AND status <> 'rejected' GROUP BY branch"
    );
    const branches = { abha: 0, jazan: 0 };
    branchRows.forEach((r) => (branches[r.branch] = r.c));
    res.json({
      profile: profile || null,
      counts: {
        new: Number(counts.new_count || 0),
        review: Number(counts.review_count || 0),
        previous: Number(counts.previous_count || 0),
        booked: Number(counts.booked_count || 0),
      },
      branches,
    });
  } catch (err) {
    next(err);
  }
});

// ---- lists: new / review / previous / booked ----
router.get('/requests', async (req, res, next) => {
  try {
    const today = todayStr();
    const tabs = {
      new: { where: "status = 'new'", params: [], order: 'created_at DESC' },
      review: { where: "status = 'review'", params: [], order: 'created_at DESC' },
      previous: {
        where: "(status = 'rejected' OR (status = 'accepted' AND appointment_date < ?))",
        params: [today],
        order: 'appointment_date DESC, appointment_time DESC',
      },
      booked: {
        where: "status = 'accepted' AND appointment_date >= ?",
        params: [today],
        order: 'appointment_date ASC, appointment_time ASC',
      },
    };
    const tab = tabs[req.query.tab];
    if (!tab) return res.status(400).json({ error: 'invalid_tab' });
    const [rows] = await pool.query(
      `SELECT id, full_name, email, consultation_type, branch, status, appointment_date,
              TIME_FORMAT(appointment_time, '%H:%i') AS appointment_time, created_at
       FROM requests WHERE ${tab.where} ORDER BY ${tab.order} LIMIT 200`,
      tab.params
    );
    res.json({ requests: rows });
  } catch (err) {
    next(err);
  }
});

// ---- one request in full (opening a "new" one moves it to "review") ----
router.get('/requests/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const [rows] = await pool.query(
      `SELECT id, full_name, national_id, email, phone, consultation_type, branch, description, status,
              appointment_date, TIME_FORMAT(appointment_time, '%H:%i') AS appointment_time, zoom_link, created_at
       FROM requests WHERE id = ?`,
      [id]
    );
    if (!rows.length) return res.status(404).json({ error: 'not_found' });
    const request = rows[0];
    if (request.status === 'new') {
      await pool.query("UPDATE requests SET status = 'review' WHERE id = ? AND status = 'new'", [id]);
      request.status = 'review';
    }
    const [attachments] = await pool.query(
      'SELECT id, original_name, mime_type, size_bytes FROM attachments WHERE request_id = ?',
      [id]
    );
    res.json({ request, attachments });
  } catch (err) {
    next(err);
  }
});

// ---- accept: online requests need the lawyer's Zoom link, then the client is emailed ----
router.post('/requests/:id/accept', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const [rows] = await pool.query(
      "SELECT id, email, full_name, consultation_type, branch, status, appointment_date, TIME_FORMAT(appointment_time, '%H:%i') AS t FROM requests WHERE id = ?",
      [id]
    );
    if (!rows.length) return res.status(404).json({ error: 'not_found' });
    const r = rows[0];
    if (!['new', 'review'].includes(r.status)) return res.status(409).json({ error: 'already_processed' });

    let zoom = null;
    if (r.consultation_type === 'online') {
      try {
        const url = new URL(String(req.body.zoom_link || '').trim());
        const host = url.hostname.toLowerCase();
        const isZoom = host === 'zoom.us' || host.endsWith('.zoom.us');
        if (url.protocol !== 'https:' || !isZoom || url.href.length > 500) throw new Error('bad');
        zoom = url.href;
      } catch {
        return res.status(400).json({ error: 'invalid_zoom_link' });
      }
    }

    await pool.query("UPDATE requests SET status = 'accepted', zoom_link = ? WHERE id = ?", [zoom, id]);

    const when = `${formatDateAr(r.appointment_date)}، الساعة ${formatTimeAr(r.t)}`;
    const text =
      r.consultation_type === 'online'
        ? `مرحباً ${r.full_name}،\n\nتم قبول طلب الاستشارة الخاص بك (أونلاين).\nالموعد: ${when}\nرابط اجتماع Zoom: ${zoom}\n\nنرجو الدخول في الوقت المحدد.\nمكتب المحامي عبدالرحمن مبارك القحطاني`
        : `مرحباً ${r.full_name}،\n\nتم قبول طلب الاستشارة الخاص بك (حضوري).\nالموعد: ${when}\nالفرع: ${BRANCH_AR[r.branch] || ''}\n\nنرجو الحضور في الوقت المحدد.\nمكتب المحامي عبدالرحمن مبارك القحطاني`;

    let mailSent = false;
    try {
      mailSent = await sendMail({ to: r.email, subject: 'تم قبول طلب الاستشارة', text });
    } catch (e) {
      console.error('Accept email failed:', e.message);
    }
    res.json({ ok: true, mail_sent: mailSent });
  } catch (err) {
    next(err);
  }
});

// ---- reject: frees the appointment slot ----
router.post('/requests/:id/reject', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const [rows] = await pool.query('SELECT email, full_name, status FROM requests WHERE id = ?', [id]);
    if (!rows.length) return res.status(404).json({ error: 'not_found' });
    if (!['new', 'review'].includes(rows[0].status)) return res.status(409).json({ error: 'already_processed' });

    await pool.query("UPDATE requests SET status = 'rejected' WHERE id = ?", [id]);
    let mailSent = false;
    try {
      mailSent = await sendMail({
        to: rows[0].email,
        subject: 'بخصوص طلب الاستشارة',
        text: `مرحباً ${rows[0].full_name}،\n\nنعتذر، تعذّر قبول طلب الاستشارة في الموعد المحدد. يمكنك حجز موعد آخر من الموقع.\nمكتب المحامي عبدالرحمن مبارك القحطاني`,
      });
    } catch (e) {
      console.error('Reject email failed:', e.message);
    }
    res.json({ ok: true, mail_sent: mailSent });
  } catch (err) {
    next(err);
  }
});

// ---- download an attachment (always forced as a download, never rendered in the browser) ----
router.get('/attachments/:id', async (req, res, next) => {
  try {
    const [rows] = await pool.query('SELECT file_path, original_name FROM attachments WHERE id = ?', [Number(req.params.id)]);
    if (!rows.length) return res.status(404).json({ error: 'not_found' });
    res.download(path.join(UPLOAD_DIR, path.basename(rows[0].file_path)), rows[0].original_name);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
