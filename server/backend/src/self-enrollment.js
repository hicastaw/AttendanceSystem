import { randomUUID } from 'node:crypto';
import axios from 'axios';
import FormData from 'form-data';
import db, { getCurrentPipeline, syncEmailLinks } from './db.js';
import { stillActive } from './middleware/auth.js';
import { uploadMemory } from './upload.js';

const lookup = db.prepare(`SELECT a.user_id, a.auto_link, a.full_name, u.status, f.face_profile_id
  FROM viewer_accounts a LEFT JOIN users u ON a.user_id=u.user_id
  LEFT JOIN face_profiles f ON f.user_id=u.user_id
  WHERE a.email=? AND a.enabled=1 AND a.must_change=0`);
const emailExists = db.prepare('SELECT 1 FROM users WHERE lower(trim(email))=?');

export function enrollmentStatus(email) {
  const row = lookup.get(email);
  if (!row) return 'blocked';
  if (!row.user_id) return row.auto_link && !emailExists.get(email) ? 'new' : 'blocked';
  if (row.status !== 'active') return 'blocked';
  return row.face_profile_id ? 'registered' : 'ready';
}

function reject(status, message) {
  throw Object.assign(new Error(message), { enrollmentStatus: status });
}

function unitVector(v) {
  if (!Array.isArray(v) || v.length !== 512 || !v.every(Number.isFinite)) return false;
  return Math.abs(Math.hypot(...v) - 1) < 0.001;
}

// Keep identity checks, duplicate detection, account creation and insertion atomic.
const save = db.transaction((req, originalId, ai) => {
  const { email } = req.session;
  const row = lookup.get(email);
  if (!stillActive(req) || !row) reject(401, 'Vui lòng đăng nhập lại.');
  if (row.user_id !== originalId || !['new','ready'].includes(enrollmentStatus(email)))
    reject(409, 'Hồ sơ đã thay đổi. Vui lòng tải lại trang.');
  const { embedding, pipeline, sharpness_score } = ai;
  if (!unitVector(embedding) || pipeline?.embedding_dimension !== 512 ||
      !pipeline.recognizer_sha256 || !pipeline.preprocessing || !Number.isFinite(sharpness_score))
    reject(502, 'Kết quả kiểm tra ảnh không hợp lệ.');
  const metadata = JSON.stringify(pipeline);
  const current = getCurrentPipeline();
  if (current && current !== metadata) reject(409, 'Mô hình nhận diện đã thay đổi. Liên hệ quản trị viên.');
  // Compare only compatible normalized EdgeFace vectors, including inactive members.
  for (const existing of db.prepare('SELECT embedding FROM face_profiles WHERE pipeline=?').iterate(metadata)) {
    const other = JSON.parse(existing.embedding);
    if (!unitVector(other)) reject(409, 'Không thể đối chiếu dữ liệu. Liên hệ quản trị viên.');
    const similarity = embedding.reduce((sum, n, i) => sum + n * other[i], 0);
    if (similarity >= 0.60) reject(409, 'Khuôn mặt có thể đã được đăng ký. Liên hệ quản trị viên để kiểm tra.');
  }
  let id = row.user_id;
  if (!id) {
    const code = 'LAB-' + randomUUID().slice(0, 8).toUpperCase();
    id = db.prepare('INSERT INTO users(user_code,full_name,email) VALUES (?,?,?)')
      .run(code, row.full_name, email).lastInsertRowid;
    syncEmailLinks();
    if (lookup.get(email)?.user_id !== id) reject(409, 'Không thể liên kết hồ sơ.');
  }
  db.prepare('INSERT INTO face_profiles(user_id,embedding,pipeline,quality_score) VALUES (?,?,?,?)')
    .run(id, JSON.stringify(embedding), metadata, sharpness_score);
});

const upload = uploadMemory.single('face_image');
const pending = new Set();
export function enroll(req, res) {
  const { email } = req.session;
  if (!['new','ready'].includes(req.account.enrollment))
    return res.status(409).json({ message: 'Không thể đăng ký lại khuôn mặt.' });
  if (pending.has(email)) return res.status(429).json({ message: 'Đang xử lý ảnh. Vui lòng đợi.' });
  const originalId = lookup.get(email).user_id;
  pending.add(email);
  res.once('close', () => pending.delete(email));
  upload(req, res, async error => {
    if (error || !req.file || Object.keys(req.body || {}).length || req.file.mimetype !== 'image/jpeg')
      return res.status(400).json({ message: 'Vui lòng chụp lại một ảnh JPEG dưới 10 MB.' });
    try {
      const form = new FormData();
      form.append('face_image', req.file.buffer, { filename: 'face.jpg', contentType: 'image/jpeg' });
      const url = process.env.AI_SERVICE_URL || 'http://localhost:8001';
      const { data } = await axios.post(url + '/ai/face/validate', form, {
        headers: form.getHeaders(), timeout: 30000,
      });
      if (res.destroyed) return;
      if (data?.is_valid !== true) return res.status(400).json({ message: data?.message || 'Vui lòng chụp lại.' });
      save.immediate(req, originalId, data);
      res.status(201).json({ status: 'success' });
    } catch (err) {
      if (err.enrollmentStatus) return res.status(err.enrollmentStatus).json({ message: err.message });
      if (err.response?.status === 400) return res.status(400).json({ message: 'Ảnh không hợp lệ.' });
      res.status(503).json({ message: 'Chưa thể đăng ký khuôn mặt. Vui lòng thử lại sau.' });
    }
  });
}
