const jwt = require('jsonwebtoken');
const { jwtSecret, isProd } = require('../config/env');

const COOKIE_OPTS = { httpOnly: true, sameSite: 'lax', secure: isProd, path: '/' };

function issue(res, cookieName, payload, hours) {
  const token = jwt.sign(payload, jwtSecret, { algorithm: 'HS256', expiresIn: `${hours}h` });
  res.cookie(cookieName, token, { ...COOKIE_OPTS, maxAge: hours * 3600 * 1000 });
}

function clear(res, cookieName) {
  res.clearCookie(cookieName, COOKIE_OPTS);
}

function read(req, cookieName, role) {
  const token = req.cookies && req.cookies[cookieName];
  if (!token) return null;
  try {
    const payload = jwt.verify(token, jwtSecret, { algorithms: ['HS256'] });
    return payload.role === role ? payload : null;
  } catch {
    return null;
  }
}

const requireClient = (req, res, next) => {
  const p = read(req, 'client_token', 'client');
  if (!p) return res.status(401).json({ error: 'unauthorized' });
  req.user = { email: p.email };
  next();
};

const requireAdmin = (req, res, next) => {
  const p = read(req, 'admin_token', 'admin');
  if (!p) return res.status(401).json({ error: 'unauthorized' });
  req.admin = { id: p.id, email: p.email };
  next();
};

module.exports = { issue, clear, read, requireClient, requireAdmin };
