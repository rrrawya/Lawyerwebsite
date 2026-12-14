const mysql = require('mysql2/promise');
const { db } = require('./env');

const pool = mysql.createPool({
  ...db,
  waitForConnections: true,
  connectionLimit: 10,
  charset: 'utf8mb4',
  // return DATE/TIME columns as plain strings so there are no timezone surprises
  dateStrings: true,
});

module.exports = pool;
