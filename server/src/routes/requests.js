const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const pool = require('../config/db');
const { lawyerEmail } = require('../config/env');
const { sendMail } = require('../utils/mailer');
const { bookableDays, openHours, isValidSlot, SLOT_HOURS } = require('../utils/slots');
const { normalizeNationalId, normalizePhone, normalizeFullName } = require('../utils/validate');
const { requireClient } = require('../middleware/auth');

const router = express.Router();
const UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads');
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_FILES = 5;
const MAX_PENDING_PER_EMAIL = 3;

// allowed types -> the extension WE choose (never trust the client's file name/extension)
const ALLOWED = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
};

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOAD_DIR),
    filename: (req, file, cb) => cb(null, crypto.randomBytes(16).toString('hex') + ALLOWED[file.mimetype]),
  }),
  limits: { fileSize: MAX_FILE_BYTES, files: MAX_FILES },
  fileFilter: (req, file, cb) =>
    ALLOWED[file.mimetype] ? cb(null, true) : cb(new multer.MulterError('LIMIT_UNEXPECTED_FILE', 'type')),
});

function fixFileName(name) {
  // some multer versions hand back UTF-8 names decoded as latin1 (Arabic names turn into garbage)
  let out = String(name || 'file');
  if (!/[^\x00-\xFF]/.test(out)) {
    const decoded = Buffer.from(out, 'latin1').toString('utf8');
    if (!decoded.includes('\uFFFD')) out = decoded;
  }
  return out.slice(0, 255);
}

const removeFiles = (files) =>
  (files || []).forEach((f) => fs.unlink(f.path, () => {}));

// days the client can choose from
router.get('/days', requireClient, (req, res) => {
  res.json({ days: bookableDays() });
});

// hours of a given day with availability
router.get('/slots', requireClient, async (req, res, next) => {
  try {
    const date = String(req.query.date || '');
    if (!bookableDays().includes(date)) return res.status(400).json({ error: 'invalid_slot' });

    const [taken] = await pool.query(
      "SELECT TIME_FORMAT(appointment_time, '%H:%i') AS t FROM requests WHERE appointment_date = ? AND status <> 'rejected'",
      [date]
    );
    const takenSet = new Set(taken.map((r) => r.t));
    const open = new Set(openHours(date));
    const slots = SLOT_HOURS.map((h) => {
      const time = `${String(h).padStart(2, '0')}:00`;
      return { time, available: open.has(h) && !takenSet.has(time) };
    });
    res.json({ slots });
  } catch (err) {
    next(err);
  }
});

// submit a consultation request (multipart form, because of the attachments)
router.post(
  '/',
  requireClient,
  (req, res, next) => {
    upload.array('attachments', MAX_FILES)(req, res, (err) => {
      if (!err) return next();
      removeFiles(req.files);
      if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: 'file_too_large' });
      if (err.code === 'LIMIT_FILE_COUNT') return res.status(400).json({ error: 'too_many_files' });
      if (err.code === 'LIMIT_UNEXPECTED_FILE') return res.status(400).json({ error: 'file_type' });
      next(err);
    });
  },
  async (req, res, next) => {
    const files = req.files || [];
    const fail = (status, error) => {
      removeFiles(files);
      return res.status(status).json({ error });
    };

    try {
      const b = req.body;
      const email = req.user.email; // always the logged-in email, never from the form
      const fullName = normalizeFullName(b.full_name);
      const nationalId = normalizeNationalId(b.national_id);
      const phone = normalizePhone(b.phone);
      const type = b.consultation_type;
      const branch = b.branch;
      const description = String(b.description || '').trim();
      const date = String(b.appointment_date || '');
      const time = String(b.appointment_time || '');

      if (!fullName) return fail(400, 'invalid_name');
      if (!nationalId) return fail(400, 'invalid_national_id');
      if (!phone) return fail(400, 'invalid_phone');
      if (!['in_person', 'online'].includes(type)) return fail(400, 'invalid_type');
      if (type === 'in_person' && !['abha', 'jazan'].includes(branch)) return fail(400, 'invalid_branch');
      if (!description || description.length > 3000) return fail(400, 'invalid_description');
      if (!isValidSlot(date, time)) return fail(400, 'invalid_slot');

      const [pending] = await pool.query(
        "SELECT COUNT(*) AS c FROM requests WHERE email = ? AND status IN ('new','review')",
        [email]
      );
      if (pending[0].c >= MAX_PENDING_PER_EMAIL) return fail(429, 'too_many_pending');

      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const [result] = await conn.query(
          `INSERT INTO requests
            (full_name, national_id, email, phone, consultation_type, branch, description, appointment_date, appointment_time)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [fullName, nationalId, email, phone, type, type === 'in_person' ? branch : null, description, date, `${time}:00`]
        );
        for (const f of files) {
          await conn.query(
            'INSERT INTO attachments (request_id, file_path, original_name, mime_type, size_bytes) VALUES (?, ?, ?, ?, ?)',
            [result.insertId, f.filename, fixFileName(f.originalname), f.mimetype, f.size]
          );
        }
        await conn.commit();
      } catch (err) {
        await conn.rollback();
        removeFiles(files);
        if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'slot_taken' });
        throw err;
      } finally {
        conn.release();
      }

      // best-effort notification to the lawyer (a mail problem must not fail the request)
      if (lawyerEmail) {
        sendMail({
          to: lawyerEmail,
          subject: 'طلب استشارة جديد',
          text: `وصل طلب استشارة جديد من ${fullName} (${email}) بتاريخ ${date} الساعة ${time}.\nادخل لوحة التحكم لمراجعته.`,
        }).catch((e) => console.error('Lawyer notification failed:', e.message));
      }
      res.status(201).json({ ok: true });
    } catch (err) {
      removeFiles(files);
      next(err);
    }
  }
);

// the logged-in client's own requests (for the "under review" page)
router.get('/mine', requireClient, async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT status, consultation_type, branch, appointment_date,
              TIME_FORMAT(appointment_time, '%H:%i') AS appointment_time, created_at
       FROM requests WHERE email = ? ORDER BY id DESC LIMIT 10`,
      [req.user.email]
    );
    res.json({ requests: rows });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
