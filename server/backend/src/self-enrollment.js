import { randomUUID } from 'node:crypto';
import axios from 'axios';
import FormData from 'form-data';
import db, { getCurrentPipeline, syncEmailLinks } from './db.js';
import { stillActive } from './middleware/auth.js';
import { uploadMemory } from './upload.js';

const lookup = db.prepare(`SELECT a.user_id, a.auto_link, a.full_name, u.status, f.face_profile_id, f.embedding, f.pipeline
  FROM viewer_accounts a LEFT JOIN users u ON a.user_id=u.user_id
  LEFT JOIN face_profiles f ON f.user_id=u.user_id
  WHERE a.email=? AND a.enabled=1 AND a.must_change=0`);
const matchThreshold = 0.60;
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
const save = db.transaction((req, original, ai) => {
  const { email } = req.session;
  const row = lookup.get(email);
  if (!stillActive(req) || !row) reject(401, 'Vui lòng đăng nhập lại.');
  const updating = req.method === 'PUT';
  if (row.user_id !== original.user_id || !canSave(enrollmentStatus(email), updating) ||
      row.face_profile_id !== original.face_profile_id || row.embedding !== original.embedding ||
      row.pipeline !== original.pipeline)
    reject(409, 'Hồ sơ đã thay đổi. Vui lòng tải lại trang.');
  const { embedding, pipeline, sharpness_score } = ai;
  if (!unitVector(embedding) || pipeline?.embedding_dimension !== 512 ||
      !pipeline.recognizer_sha256 || !pipeline.preprocessing || !Number.isFinite(sharpness_score))
    reject(502, 'Kết quả kiểm tra ảnh không hợp lệ.');
  const metadata = JSON.stringify(pipeline);
  const current = getCurrentPipeline();
  if (current && current !== metadata) reject(409, 'Mô hình nhận diện đã thay đổi. Liên hệ quản trị viên.');
  if (updating && row.pipeline !== metadata)
    reject(409, 'Mẫu cũ dùng mô hình khác. Liên hệ quản trị viên để cập nhật.');

  // Check the owner's identity and reject matches to any other profile, including inactive ones.
  const profiles = db.prepare('SELECT user_id, embedding FROM face_profiles WHERE pipeline=?');
  for (const existing of profiles.iterate(metadata)) {
    const other = JSON.parse(existing.embedding);
    if (!unitVector(other)) reject(409, 'Không thể đối chiếu dữ liệu. Liên hệ quản trị viên.');
    const similarity = embedding.reduce((sum, n, i) => sum + n * other[i], 0);
    if (updating && existing.user_id === row.user_id) {
      if (similarity < matchThreshold)
        reject(409, 'Ảnh mới không khớp với khuôn mặt đã đăng ký. Hãy chụp lại hoặc liên hệ quản trị viên.');
      continue;
    }
    if (similarity >= matchThreshold) reject(409, 'Khuôn mặt có thể đã được đăng ký. Liên hệ quản trị viên để kiểm tra.');
  }
  if (updating) {
    db.prepare(`UPDATE face_profiles SET embedding=?, quality_score=?, image_path=NULL,
      updated_at=strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime') WHERE user_id=?`)
      .run(JSON.stringify(embedding), sharpness_score, row.user_id);
    return;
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

function canSave(status, updating) {
  return updating ? status === 'registered' : ['new', 'ready'].includes(status);
}

const upload = uploadMemory.single('face_image');
const pending = new Set();
export function enroll(req, res) {
  const { email } = req.session;
  const updating = req.method === 'PUT';
  if (!canSave(req.account.enrollment, updating))
    return res.status(409).json({ message: 'Trạng thái hồ sơ đã thay đổi. Vui lòng tải lại trang.' });
  if (pending.has(email)) return res.status(429).json({ message: 'Đang xử lý ảnh. Vui lòng đợi.' });
  const original = lookup.get(email);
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
      save.immediate(req, original, data);
      res.status(updating ? 200 : 201).json({ status: 'success' });
    } catch (err) {
      if (err.enrollmentStatus) return res.status(err.enrollmentStatus).json({ message: err.message });
      if (err.response?.status === 400) return res.status(400).json({ message: 'Ảnh không hợp lệ.' });
      res.status(503).json({ message: 'Chưa thể lưu khuôn mặt. Vui lòng thử lại sau.' });
    }
  });
}
