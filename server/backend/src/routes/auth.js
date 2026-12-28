import express from 'express';
import db from '../db.js';
import { login, memberSession, requireSession, logout } from '../middleware/auth.js';
import { matches, validPassword } from '../password.js';
import accounts from './accounts.js';

const router = express.Router();
router.use('/accounts', accounts);

const attempts = new Map();
const windowMs = 60000;
setInterval(() => {
  for (const [key, item] of attempts) if (item.until <= Date.now()) attempts.delete(key);
}, windowMs).unref();

function throttle(req, res, next) {
  const key = req.route.path + ':' + req.ip;
  let item = attempts.get(key);
  if (!item || item.until <= Date.now()) {
    item = { count: 0, until: Date.now() + windowMs };
    attempts.set(key, item);
  }
  if (item.count >= 30) return res.status(429).json({ message: 'Thử lại sau một phút.' });
  item.count++;
  res.once('finish', () => {
    if (res.statusCode === 200) item.count--;
  });
  next();
}

function respond(res, token, role) {
  if (!token) return res.status(401).json({ message: 'Thông tin đăng nhập không đúng.' });
  res.json({ status: 'success', data: { token, role } });
}

router.post('/login', throttle, (req, res) => {
  respond(res, login(req.body?.password), 'admin');
});

const lookup = db.prepare('SELECT password_hash FROM viewer_accounts WHERE email = ? AND enabled = 1');
router.post('/member', throttle, async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || !validPassword(password)) return respond(res);
    const key = email.trim().toLowerCase();
    const hash = lookup.get(key)?.password_hash;
    const ok = await matches(password, hash || 's1:' + '0'.repeat(32) + ':' + '0'.repeat(64));
    // Recheck after async work in case an admin locked/reset the account.
    const token = hash && ok && lookup.get(key)?.password_hash === hash && memberSession(key);
    respond(res, token, 'member');
  } catch (err) { next(err); }
});

router.get('/session', requireSession, (req, res) => res.json({ data: { role: req.session.role } }));
router.post('/logout', requireSession, (req, res) => {
  logout(req.token);
  res.sendStatus(204);
});
export default router;
