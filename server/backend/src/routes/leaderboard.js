import express from 'express';
import { enroll, enrollmentStatus } from '../self-enrollment.js';
import db from '../db.js';
import { requireAdmin, requireSession } from '../middleware/auth.js';
import { buildSessions, dayRange, loadEvents, todayKey } from '../sessions.js';

const router = express.Router();
const DAY = 86400000;
const shift = (key, n) => new Date(Date.parse(key) + n * DAY).toISOString().slice(0, 10);
const valid = (key) =>
  typeof key === 'string' &&
  /^\d{4}-\d\d-\d\d$/.test(key) &&
  key >= '1900-01-01' &&
  Number.isFinite(Date.parse(key)) &&
  shift(key, 0) === key;

function comparison(from, to, preset) {
  const span = (Date.parse(to) - Date.parse(from)) / DAY;
  if (preset === 'week') {
    if (new Date(from).getUTCDay() !== 1 || span > 6) return null;
    return { from: shift(from, -7), to: shift(to, -7) };
  }
  if (preset === 'month') {
    if (!from.endsWith('-01') || from.slice(0, 7) !== to.slice(0, 7)) return null;
    const end = shift(from, -1);
    const start = end.slice(0, 8) + '01';
    const sameDay = shift(start, span);
    return { from: start, to: shift(to, 1).endsWith('-01') || sameDay > end ? end : sameDay };
  }
  return { from: shift(from, -span - 1), to: shift(from, -1) };
}

function totals() {
  return { seconds: 0, complete: 0, missing: 0, ongoing: 0 };
}

function add(row, session) {
  if (session.status === 'complete' && session.duration_seconds > 0) {
    row.seconds += session.duration_seconds;
    row.complete++;
  } else if (session.status === 'missing_out') row.missing++;
  else if (session.status === 'ongoing') row.ongoing++;
}

function rank(users, sessions) {
  const rows = new Map(users.map((u) => [u.user_code, { ...u, ...totals(), dates: new Set() }]));
  for (const session of sessions) {
    const row = rows.get(session.user_code);
    if (!row) continue;
    add(row, session);
    if (session.status === 'complete' && session.duration_seconds > 0) row.dates.add(session.day);
  }
  const sorted = Array.from(rows.values()).sort(
    (a, b) => b.seconds - a.seconds || a.user_code.localeCompare(b.user_code, 'vi'),
  );
  let position = null;
  return sorted.map(({ dates, ...row }, i) => {
    if (row.seconds && sorted[i - 1]?.seconds !== row.seconds) position = i + 1;
    const settled = row.complete + row.missing;
    return {
      ...row,
      rank: row.seconds ? position : null,
      days: dates.size,
      average: dates.size ? Math.round(row.seconds / dates.size) : 0,
      completion: settled ? Math.round((100 * row.complete) / settled) : null,
    };
  });
}

router.get('/leaderboard', requireSession, (req, res) => {
  const { preset } = req.query;
  let { from, to } = req.query;
  const now = new Date();
  if (req.session.role === 'member') {
    const today = todayKey(now);
    const start = preset === 'month' ? today.slice(0, 8) + '01'
      : preset === 'week' ? shift(today, -((new Date(today).getUTCDay() + 6) % 7)) : null;
    if (!start || (from !== undefined && from !== start) || (to !== undefined && to !== today))
      return res.status(403).json({ message: 'Chỉ xem được bảng xếp hạng tuần và tháng hiện tại.' });
    from = start;
    to = today;
  }
  const previous =
    valid(from) &&
    valid(to) &&
    from <= to &&
    to <= todayKey(now) &&
    Date.parse(to) - Date.parse(from) < 366 * DAY &&
    comparison(from, to, preset);
  if (!previous)
    return res.status(400).json({ message: 'Chọn khoảng ngày hợp lệ, tối đa 366 ngày đến hôm nay.' });
  const users = db.prepare("SELECT user_code, full_name FROM users WHERE status = 'active'").all();
  const sessions = buildSessions(loadEvents({ from: previous.from, to }), now);
  const prior = rank(
    users,
    sessions.filter((s) => s.day <= previous.to),
  );
  const before = new Map(prior.map((row) => [row.user_code, row.rank]));
  const members = rank(
    users,
    sessions.filter((s) => s.day >= from),
  ).map((row) => {
    const previous_rank = before.get(row.user_code);
    const { user_code, full_name, rank, seconds, days, average } = row;
    const visible = req.session.role === 'admin' ? row : { user_code, full_name, rank, seconds, days, average };
    return { ...visible, previous_rank, delta: previous_rank && row.rank ? previous_rank - row.rank : null };
  });
  res.json({ status: 'success', data: { from, to, previous, members } });
});

router.get('/activity/:code', requireAdmin, (req, res) => {
  const userCode = req.params.code.trim().toUpperCase();
  if (!db.prepare('SELECT 1 FROM users WHERE user_code = ?').get(userCode)) {
    return res.status(404).json({ message: 'Không tìm thấy thành viên.' });
  }
  sendCalendar(res, userCode);
});

function sendCalendar(res, userCode) {
  const now = new Date();
  const to = todayKey(now);
  const from = shift(to, -364);
  const days = dayRange(from, to).map((day) => ({ day, ...totals() }));
  const byDay = new Map(days.map((d) => [d.day, d]));
  for (const s of buildSessions(loadEvents({ from, to, userCode }), now)) add(byDay.get(s.day), s);
  let longest = 0,
    current = 0;
  for (const d of days) {
    if (d.complete) current++;
    else if (d.day !== to) current = 0; // Today can still be completed.
    longest = Math.max(longest, current);
  }
  res.json({ status: 'success', data: { days, current, longest } });
}

// Never use client-supplied IDs to resolve a member's personal records.
function ownAccount(req, res, next) {
  if (req.session.role !== 'member') return res.sendStatus(403);
  const account = db.prepare(`SELECT a.email, a.full_name, u.user_code, u.full_name AS profile_name
    FROM viewer_accounts a LEFT JOIN users u ON a.user_id=u.user_id AND u.status='active'
    WHERE a.email=? AND a.enabled=1 AND a.must_change=0`).get(req.session.email);
  if (!account) return res.sendStatus(401);
  account.enrollment = enrollmentStatus(account.email);
  req.account = account;
  next();
}

router.post('/me/face', requireSession, ownAccount, enroll);
router.put('/me/face', requireSession, ownAccount, enroll);

router.get('/me/activity', requireSession, ownAccount, (req, res) => {
  if (!req.account.user_code) return res.status(404).json({ message: 'Chưa liên kết hồ sơ.' });
  sendCalendar(res, req.account.user_code);
});

router.get('/me', requireSession, ownAccount, (req, res) => {
  const account = req.account;
  if (!account.user_code) return res.json({ data: { account } });
  const now = new Date();
  const today = todayKey(now);
  const monday = shift(today, -((new Date(today).getUTCDay() + 6) % 7));
  const month = today.slice(0, 8) + '01';
  const lastWeek = comparison(monday, today, 'week');
  const lastMonth = comparison(month, today, 'month');
  const sessions = buildSessions(loadEvents({
    userCode: account.user_code, from: lastMonth.from, to: today,
  }), now);
  const hours = (from, to = today) => sessions.reduce((n, s) =>
    n + (s.day >= from && s.day <= to ? s.duration_seconds : 0), 0);
  const missing = sessions.filter(s => s.status === 'missing_out' && s.day >= month);
  res.json({ data: {
    account, since: sessions.find(s => s.status === 'ongoing')?.check_in,
    today: hours(today), week: hours(monday), month: hours(month),
    previousWeek: hours(lastWeek.from, lastWeek.to), previousMonth: hours(lastMonth.from, lastMonth.to),
    missing: missing.length, lastMissing: missing.at(-1)?.day,
  } });
});

router.get('/me/sessions', requireSession, ownAccount, (req, res) => {
  const { from, to } = req.query;
  if (!req.account.user_code) return res.status(404).json({ message: 'Chưa liên kết hồ sơ.' });
  if (!valid(from) || !valid(to) || from > to || Date.parse(to) - Date.parse(from) >= 366 * DAY)
    return res.status(400).json({ message: 'Chọn khoảng ngày hợp lệ, tối đa 366 ngày.' });
  const sessions = buildSessions(loadEvents({ from, to, userCode: req.account.user_code }));
  res.json({ data: sessions.reverse() });
});

export default router;
