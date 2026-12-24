#!/usr/bin/env bash
# Sao lưu database SQLite (người dùng, khuôn mặt, lịch sử ra/vào) ra backups/.
# Chạy trên server, trong thư mục yirlodt-attendance:  bash scripts/backup.sh
# Dùng API backup của SQLite nên an toàn khi server đang chạy (không chép file đang ghi dở).
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."
mkdir -p backups
stamp=$(date +%Y%m%d-%H%M%S)
tmp="/app/backend/data/backup-${stamp}.db"

docker compose exec -T web node -e "
const Database = require('better-sqlite3');
new Database('/app/backend/data/attendance.db', { readonly: true })
  .backup('${tmp}').then(() => console.log('ok'));
"
docker compose cp "web:${tmp}" "backups/attendance-${stamp}.db"
docker compose exec -T web rm -f "${tmp}"
echo "Đã sao lưu: backups/attendance-${stamp}.db"

# Giữ 30 bản gần nhất.
ls -1t backups/attendance-*.db | tail -n +31 | xargs -r rm -f
