#!/usr/bin/env bash
# Tạo thư mục yirlodt-attendance/ (và yirlodt-attendance.tar.gz) chứa đủ file để triển
# khai server (web + ai) lên máy chủ. Chạy từ máy phát triển:
#   bash scripts/make-deploy-bundle.sh [thư-mục-đích]
#
# Gói gồm: deploy/* (compose, .env.example, scripts, mẫu nginx, README) + source của
# server/backend, server/frontend, server/ai. KHÔNG gồm .env, dữ liệu, node_modules, .venv.
# Hướng dẫn đưa lên server và chạy: deploy/README.md.
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="${1:-$REPO/yirlodt-attendance}"
MARKER=".yirlodt-bundle"

# Chỉ xoá thư mục đích nếu chính script này đã tạo ra nó (có file đánh dấu).
if [ -e "$OUT" ]; then
  [ -f "$OUT/$MARKER" ] || { echo "LỖI: $OUT đã tồn tại và không phải gói do script này tạo."; exit 1; }
  rm -rf "$OUT"
fi
mkdir -p "$OUT/server"

copy() {  # copy <đường dẫn tương đối trong repo> [đích tương đối trong gói]
  local src="$REPO/$1" dest="$OUT/${2:-$1}"
  mkdir -p "$(dirname "$dest")"
  cp -r "$src" "$dest"
}

echo "== Gói triển khai: $OUT =="
# Cấu hình triển khai (nằm ở gốc gói).
for f in docker-compose.yml .env.example README.md scripts nginx; do copy "deploy/$f" "$f"; done

# Source server — giữ nguyên cấu trúc server/ mà các Dockerfile cần.
copy server/Dockerfile
copy server/.dockerignore
for f in src package.json package-lock.json; do copy "server/backend/$f"; done
for f in src index.html package.json package-lock.json vite.config.js; do copy "server/frontend/$f"; done
for f in Dockerfile .dockerignore requirements.txt main.py core model; do copy "server/ai/$f"; done

# Dọn rác có thể lọt vào khi copy thư mục.
find "$OUT" -name '__pycache__' -type d -prune -exec rm -rf {} +

commit=$(git -C "$REPO" rev-parse --short HEAD 2>/dev/null || echo unknown)
dirty=$(git -C "$REPO" status --porcelain -- server deploy 2>/dev/null | head -1)
printf 'commit: %s%s\nbuilt: %s\n' "$commit" "${dirty:+ (có thay đổi chưa commit)}" "$(date '+%Y-%m-%d %H:%M:%S %z')" > "$OUT/VERSION"
touch "$OUT/$MARKER"

# Đảm bảo script shell dùng LF và chạy được trên Linux.
find "$OUT" -name '*.sh' -exec sed -i 's/\r$//' {} +

tar -C "$OUT" -czf "$OUT.tar.gz" .
echo "Xong: $(du -sh "$OUT" | cut -f1) — $OUT.tar.gz ($(du -h "$OUT.tar.gz" | cut -f1))"
cat "$OUT/VERSION"
[ -n "$dirty" ] && echo "CẢNH BÁO: server/ hoặc deploy/ có thay đổi chưa commit — gói chứa đúng bản trên đĩa."
echo "Tiếp theo: xem $OUT/README.md (mục 'Triển khai lần đầu')."
