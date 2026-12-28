import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import Database from 'better-sqlite3';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const DATA_DIR = process.env.DB_DIR || path.join(__dirname, '..', 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = process.env.DB_PATH || path.join(DATA_DIR, 'attendance.db');
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Only match one active profile with a unique email. A manual link or unlink
// always takes priority. Run inside the same transaction as the source edit.
export function syncEmailLinks() {
  db.exec(`
    UPDATE viewer_accounts SET user_id = NULL WHERE auto_link=1 AND user_id IS NOT NULL;
    WITH candidates AS (
      SELECT lower(trim(email)) AS address, min(user_id) AS id
      FROM users WHERE trim(email) <> ''
      GROUP BY lower(trim(email)) HAVING count(*)=1 AND min(status)='active'
    )
    UPDATE viewer_accounts AS a SET user_id=c.id
    FROM candidates AS c
    WHERE a.auto_link=1 AND a.email=c.address
      AND NOT EXISTS (SELECT 1 FROM viewer_accounts m WHERE m.auto_link=0 AND m.user_id=c.id);
  `);
}

const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf-8');
db.transaction(() => {
  db.exec(schema);
  const fields = db.prepare('PRAGMA table_info(viewer_accounts)').all().map(c => c.name);
  if (!fields.includes('must_change'))
    db.exec('ALTER TABLE viewer_accounts ADD COLUMN must_change INTEGER NOT NULL DEFAULT 1 CHECK (must_change IN (0,1))');
  if (!fields.includes('user_id'))
    db.exec('ALTER TABLE viewer_accounts ADD COLUMN user_id INTEGER REFERENCES users(user_id) ON DELETE SET NULL');
  if (!fields.includes('auto_link')) {
    db.exec('ALTER TABLE viewer_accounts ADD COLUMN auto_link INTEGER NOT NULL DEFAULT 1 CHECK (auto_link IN (0,1))');
    db.exec('UPDATE viewer_accounts SET auto_link=0 WHERE user_id IS NOT NULL');
  }
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS viewer_profile ON viewer_accounts(user_id)');
  syncEmailLinks();
})();

// Migration cho DB tạo trước khi có cột pipeline (CREATE TABLE IF NOT EXISTS không
// tự thêm cột mới). Embedding cũ giữ pipeline = NULL -> cần đăng ký lại.
const faceColumns = db.prepare('PRAGMA table_info(face_profiles)').all().map((c) => c.name);
if (!faceColumns.includes('pipeline')) {
  db.exec('ALTER TABLE face_profiles ADD COLUMN pipeline TEXT');
}

// Pipeline "hiện tại" = pipeline của khuôn mặt được đăng ký/cập nhật gần nhất.
// Khi đổi model nhận diện, chỉ cần đăng ký lại: các embedding pipeline cũ tự bị
// loại khỏi /api/face-data và hiện "Cần đăng ký lại" trên trang quản trị.
export function getCurrentPipeline() {
  const row = db.prepare(`
    SELECT pipeline FROM face_profiles
    WHERE pipeline IS NOT NULL
    ORDER BY updated_at DESC, face_profile_id DESC
    LIMIT 1
  `).get();
  return row ? row.pipeline : null;
}

console.log(`✅ SQLite sẵn sàng tại ${DB_PATH}`);

export default db;
