import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';

import authRouter from './routes/auth.js';
import usersRouter from './routes/users.js';
import accessEventsRouter from './routes/access-events.js';
import devicesRouter from './routes/devices.js';
import statsRouter from './routes/stats.js';

// Đảm bảo file DB + schema được tạo trước khi routes dùng tới.
import './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3001;

// Chạy sau reverse proxy (nginx của server -> docker): tin X-Forwarded-For từ địa chỉ
// nội bộ để req.ip là IP thật của thiết bị/người dùng (devices.last_ip).
app.set('trust proxy', 'loopback, linklocal, uniquelocal');
app.use(cors());
app.use(express.json({ limit: '10mb' }));

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'AIOT Lab Access Server', timestamp: new Date().toISOString() });
});

app.use('/api/auth', authRouter);
app.use('/api/users', usersRouter);
app.use('/api/devices', devicesRouter);
app.use('/api', accessEventsRouter); // /api/access-events(/batch), /api/last-state, /api/face-data
app.use('/api', statsRouter); // /api/stats, /api/sessions, /api/presence

// Trang quản trị: bản build của server/frontend (npm run build) — 1 process duy
// nhất phục vụ cả API lẫn giao diện. Khi phát triển, dùng Vite dev server (5173).
const FRONTEND_DIST = path.join(__dirname, '..', '..', 'frontend', 'dist');
app.use(express.static(FRONTEND_DIST));

// SPA fallback: mọi đường dẫn không phải /api trả về index.html để React Router xử lý.
app.get(/^\/(?!api\/).*/, (req, res) => {
  res.sendFile(path.join(FRONTEND_DIST, 'index.html'), (err) => {
    if (err) res.status(404).send('Chưa build frontend: chạy `npm run build` trong server/frontend.');
  });
});

app.listen(PORT, () => {
  console.log(`✅ AIOT Lab Access Server: http://localhost:${PORT}`);
  console.log(`📋 Health check: http://localhost:${PORT}/api/health`);
});
