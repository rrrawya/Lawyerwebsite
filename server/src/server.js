const { port } = require('./config/env');
const pool = require('./config/db');
const app = require('./app');

(async () => {
  try {
    await pool.query('SELECT 1');
    console.log('Database connected');
  } catch (err) {
    console.error('Could not connect to the database:', err.message);
    process.exit(1);
  }
  app.listen(port, () => console.log(`Server running on http://localhost:${port}`));
})();
