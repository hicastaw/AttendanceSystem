import crypto from 'crypto';

const sessions = new Map();
function issue(role, email) {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, { role, email, expires: Date.now() + 8 * 3600_000 });
  return token;
}
setInterval(() => {
  for (const [token, session] of sessions)
    if (session.expires <= Date.now()) sessions.delete(token);
}, 60000).unref();

export const memberSession = (email, pending = false) => issue(pending ? 'pending' : 'member', email);
export const stillActive = req => sessions.get(req.token) === req.session && req.session.expires > Date.now();
export function revoke(email) {
  for (const [token, session] of sessions)
    if (session.email === email) sessions.delete(token);
}
export const logout = (token) => sessions.delete(token);

export function login(password) {
  const expected = process.env.ADMIN_PASSWORD || '';
  if (!expected || password !== expected) {
    return null;
  }
  return issue('admin');
}

export function requireLogin(req, res, next) {
  const header = req.header('authorization') || '';
  const token = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
  const session = sessions.get(token);
  if (!session || session.expires <= Date.now()) {
    return res.status(401).json({ status: 'error', message: 'Vui lòng đăng nhập.' });
  }
  req.session = session;
  req.token = token;
  next();
}

export function requireSession(req, res, next) {
  requireLogin(req, res, () => {
    if (req.session.role === 'pending') return res.status(403).json({ message: 'Cần đổi mật khẩu trước.' });
    next();
  });
}

export function requireAdmin(req, res, next) {
  requireSession(req, res, () => {
    if (req.session.role !== 'admin') return res.status(403).json({ message: 'Chỉ dành cho quản trị viên.' });
    next();
  });
}

// Thiết bị biên không đăng nhập như admin — dùng 1 device key tĩnh chia sẻ trước,
// đủ cho PoC 1 thiết bị (giống hệt cách backend cũ đang làm cho /api/v1/edge/*).
export function requireDeviceKey(req, res, next) {
  const expected = process.env.EDGE_DEVICE_KEY || '';
  if (!expected) {
    return res.status(503).json({ status: 'error', message: 'EDGE_DEVICE_KEY chưa được cấu hình trên server.' });
  }
  const provided = req.header('x-device-key') || '';
  if (provided !== expected) {
    return res.status(401).json({ status: 'error', message: 'Device key không hợp lệ.' });
  }
  next();
}
