const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const pool = require('./config/db');

const app = express();

// CSP is off for now because the design loads Tailwind/fonts/icons from CDNs.
// We tighten it at the end once all external sources are known.
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// ---- API routes (added phase by phase) ----
app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true, db: 'up' });
  } catch (err) {
    console.error('Health check failed:', err.message);
    res.status(500).json({ ok: false, db: 'down' });
  }
});
// ---- Legal Library PDF Files ----
const fs = require('fs');

const booksPath = path.join(__dirname, '..', '..', 'client', 'books');

const libraryCategories = [
  'الأنظمة واللوائح',
  'السوابق القضائية',
  'ملفات متنوعة',
  'الكتب القانونية'
];

app.get('/api/library', async (req, res) => {
  try {
    const category = req.query.category;

    if (typeof category !== 'string' ||
        !libraryCategories.includes(category)) {
      return res.status(400).json({ error: 'Invalid category' });
    }

    const folderPath = path.join(booksPath, category);

    if (!fs.existsSync(folderPath)) {
      return res.json([]);
    }

    const entries = await fs.promises.readdir(folderPath, {
      withFileTypes: true
    });

    const files = entries
      .filter(entry =>
        entry.isFile() &&
        entry.name.toLowerCase().endsWith('.pdf')
      )
      .map(entry => ({
        name: entry.name,
        url: '/books/' +
          encodeURIComponent(category) + '/' +
          encodeURIComponent(entry.name)
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'ar'));

    res.json(files);

  } catch (err) {
    console.error('Library error:', err);
    res.status(500).json({ error: 'Could not load library' });
  }
});
app.use('/api/auth', require('./routes/auth'));
app.use('/api/requests', require('./routes/requests'));
app.use('/api/admin', require('./routes/admin'));

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// ---- Frontend (static) ----
app.use(express.static(path.join(__dirname, '..', '..', 'client')));

// ---- Error handler ----
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Server error' });
});

module.exports = app;
