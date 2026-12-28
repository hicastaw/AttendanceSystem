import express from 'express';
import db, { syncEmailLinks } from '../db.js';
import { requireAdmin, revoke } from '../middleware/auth.js';
import { hashPassword, validHash, validPassword } from '../password.js';

const router = express.Router();
router.use(requireAdmin);
const list = db.prepare('SELECT a.email, a.full_name, a.enabled, a.must_change, a.auto_link, a.user_id, u.user_code FROM viewer_accounts a LEFT JOIN users u ON u.user_id=a.user_id ORDER BY a.email');
router.get('/', (req, res) => res.json({ data: list.all() }));

const insert = db.prepare('INSERT INTO viewer_accounts(email,full_name,password_hash) VALUES (?,?,?)');
const save = db.transaction(rows => {
  for (const row of rows) insert.run(row.email, row.full_name, row.password_hash);
  syncEmailLinks();
});

// Validate the whole batch before writing. Never update existing credentials on import.
router.post('/', async (req, res, next) => {
  const rows = req.body?.rows;
  if (!Array.isArray(rows) || !rows.length || rows.length > 100)
    return res.status(400).json({ message: 'Mỗi lần nhập từ 1 đến 100 tài khoản.' });
  const seen = new Set(list.all().map(row => row.email));
  const batch = [];
  for (const [index, row] of rows.entries()) {
    const email = typeof row?.email === 'string' && row.email.trim().toLowerCase();
    const name = typeof row?.full_name === 'string' && row.full_name.trim();
    const password = row?.password;
    if (!email || email.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ||
        !name || name.length > 150 || row.role !== undefined ||
        !(password === undefined ? validHash(row.password_hash) : validPassword(password) && row.password_hash === undefined))
      return res.status(400).json({ message: 'Dữ liệu không hợp lệ tại mục ' + (index + 1) });
    if (seen.has(email)) return res.status(409).json({ message: 'Email trùng tại mục ' + (index + 1) });
    seen.add(email);
    batch.push({ email, full_name: name, password_hash: row.password_hash });
  }
  try {
    for (const [index, item] of batch.entries()) item.password_hash ??= await hashPassword(rows[index].password);
    save(batch);
    res.status(201).json({ count: batch.length });
  } catch (err) {
    if (err.code === 'SQLITE_CONSTRAINT_PRIMARYKEY') return res.status(409).json({ message: 'Email đã tồn tại.' });
    next(err);
  }
});

router.patch('/', async (req, res, next) => {
  const { email, enabled, password, role } = req.body || {};
  if (typeof email !== 'string' || role !== undefined || !(password === undefined
      ? typeof enabled === 'boolean' : validPassword(password) && enabled === undefined))
    return res.status(400).json({ message: 'Chọn trạng thái hoặc mật khẩu từ 10 đến 256 ký tự.' });
  try {
    const key = email.trim().toLowerCase();
    const result = password === undefined
      ? db.prepare('UPDATE viewer_accounts SET enabled=? WHERE email=?').run(Number(enabled), key)
      : db.prepare('UPDATE viewer_accounts SET password_hash=?, must_change=1 WHERE email=?').run(await hashPassword(password), key);
    if (!result.changes) return res.status(404).json({ message: 'Không tìm thấy tài khoản.' });
    revoke(key);
    res.sendStatus(204);
  } catch (err) { next(err); }
});

router.patch('/profile', (req, res) => {
  const { email, user_id, auto_link } = req.body || {};
  if (auto_link === true && typeof email === 'string') {
    const key = email.trim().toLowerCase();
    const result = db.transaction(() => {
      const info = db.prepare('UPDATE viewer_accounts SET auto_link=1 WHERE email=?').run(key);
      syncEmailLinks();
      return info;
    })();
    if (!result.changes) return res.status(404).json({ message: 'Không tìm thấy tài khoản.' });
    revoke(key);
    return res.sendStatus(204);
  }
  if (typeof email !== 'string' || !(user_id === null || Number.isSafeInteger(user_id)))
    return res.status(400).json({ message: 'Liên kết không hợp lệ.' });
  const key = email.trim().toLowerCase();
  if (user_id !== null) {
    if (!db.prepare("SELECT 1 FROM users WHERE user_id=? AND status='active'").get(user_id))
      return res.status(404).json({ message: 'Hồ sơ không còn hoạt động.' });
    if (db.prepare('SELECT 1 FROM viewer_accounts WHERE user_id=? AND email<>?').get(user_id, key))
      return res.status(409).json({ message: 'Hồ sơ đã được liên kết với tài khoản khác.' });
  }
  if (!db.prepare('UPDATE viewer_accounts SET user_id=?, auto_link=0 WHERE email=?').run(user_id, key).changes)
    return res.status(404).json({ message: 'Không tìm thấy tài khoản.' });
  revoke(key);
  res.sendStatus(204);
});

export default router;
