import express from 'express';
import db from '../db.js';
import { login, memberSession, requireLogin, logout, revoke, stillActive } from '../middleware/auth.js';
import { hashPassword, matches, validPassword } from '../password.js';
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

const lookup = db.prepare('SELECT password_hash, must_change FROM viewer_accounts WHERE email = ? AND enabled = 1');
router.post('/member', throttle, async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || !validPassword(password)) return respond(res);
    const key = email.trim().toLowerCase();
    const hash = lookup.get(key)?.password_hash;
    const ok = await matches(password, hash || 's1:' + '0'.repeat(32) + ':' + '0'.repeat(64));
    // Recheck after async work in case an admin locked/reset the account.
    const account = lookup.get(key);
    if (!hash || !ok || account?.password_hash !== hash) return respond(res);
    respond(res, memberSession(key, account.must_change), account.must_change ? 'pending' : 'member');
  } catch (err) { next(err); }
});

router.post('/password', requireLogin, throttle, async (req, res, next) => {
  const { email, role } = req.session;
  if (role === 'admin') return res.status(403).json({ message: 'Chỉ dành cho thành viên.' });
  const { current, password } = req.body || {};
  if (!validPassword(password) || !password.trim())
    return res.status(400).json({ message: 'Mật khẩu mới cần từ 10 đến 256 ký tự.' });
  try {
    const hash = lookup.get(email)?.password_hash;
    if (!hash) return res.sendStatus(401);
    if (role === 'member' && (!validPassword(current) || !await matches(current, hash)))
      return res.status(400).json({ message: 'Mật khẩu hiện tại không đúng.' });
    if (await matches(password, hash))
      return res.status(400).json({ message: 'Hãy chọn mật khẩu khác mật khẩu hiện tại.' });
    const nextHash = await hashPassword(password);
    if (!stillActive(req)) return res.sendStatus(401);
    const result = db.prepare(`UPDATE viewer_accounts SET password_hash=?, must_change=0
      WHERE email=? AND enabled=1 AND password_hash=?`).run(nextHash, email, hash);
    if (!result.changes) return res.sendStatus(401);
    revoke(email);
    respond(res, memberSession(email), 'member');
  } catch (err) { next(err); }
});

router.get('/session', requireLogin, (req, res) => res.json({ data: { role: req.session.role } }));
router.post('/logout', requireLogin, (req, res) => {
  logout(req.token);
  res.sendStatus(204);
});
export default router;
