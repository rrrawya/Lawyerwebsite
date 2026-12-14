// Usage: npm run create-admin -- lawyer@example.com "a-strong-password"
const bcrypt = require('bcryptjs');
const pool = require('../src/config/db');

(async () => {
  const [email, password] = process.argv.slice(2);
  if (!email || !password) {
    console.error('Usage: npm run create-admin -- <email> <password>');
    process.exit(1);
  }
  if (password.length < 10) {
    console.error('Password must be at least 10 characters.');
    process.exit(1);
  }
  const hash = await bcrypt.hash(password, 12);
  await pool.query(
    'INSERT INTO admins (email, password_hash) VALUES (?, ?) ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash)',
    [email.trim().toLowerCase(), hash]
  );
  console.log(`Admin saved: ${email}`);
  await pool.end();
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
