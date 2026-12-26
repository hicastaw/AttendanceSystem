#!/usr/bin/env bash
# Deploy do CI (GitHub Actions) gọi qua SSH. Khoá SSH của CI bị ép chạy đúng script này
# (command= trong ~/.ssh/authorized_keys), nên CI không có shell trên server.
#
#   ssh <server> "deploy <sha 40 ký tự>"  <<< "$GITHUB_TOKEN"   # pull image theo sha và chạy
#   ssh <server> "status"                                        # xem phiên bản đang chạy
#
# Token GHCR (GITHUB_TOKEN của lượt chạy CI, chỉ có quyền đọc package) đọc từ stdin và chỉ
# dùng trong một thư mục cấu hình Docker tạm — không ghi vào ~/.docker của user.
# Nếu bản mới không healthy, tự quay lại bản đang chạy trước đó.
set -euo pipefail

cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/.."

read -r action tag extra <<<"${SSH_ORIGINAL_COMMAND:-${*:-}}" || true

current_tag() { grep -m1 '^IMAGE_TAG=' .env 2>/dev/null | cut -d= -f2- || true; }

wait_healthy() {
  local status=starting id
  for _ in $(seq 1 40); do
    id=$(docker compose ps -q web 2>/dev/null || true)
    status=$(docker inspect -f '{{.State.Health.Status}}' "$id" 2>/dev/null || echo starting)
    [ "$status" = healthy ] && return 0
    sleep 3
  done
  return 1
}

case "${action:-}" in
  status)
    echo "IMAGE_TAG=$(current_tag)"
    docker compose ps --format '{{.Service}}: {{.Status}}'
    exit 0
    ;;
  deploy) ;;
  *)
    echo "Dùng: deploy <sha 40 ký tự> | status" >&2
    exit 2
    ;;
esac

[[ "${tag:-}" =~ ^[0-9a-f]{40}$ ]] || { echo "LỖI: tag phải là commit sha 40 ký tự hex." >&2; exit 2; }
[ -z "${extra:-}" ] || { echo "LỖI: thừa tham số." >&2; exit 2; }
[ -f .env ] || { echo "LỖI: chưa có .env — chạy scripts/deploy.sh một lần trước." >&2; exit 1; }

# Đăng nhập GHCR trong thư mục cấu hình tạm (nếu CI gửi token qua stdin).
DOCKER_CONFIG=$(mktemp -d)
export DOCKER_CONFIG
trap 'rm -rf "$DOCKER_CONFIG"' EXIT
token=""
[ -t 0 ] || read -r token || true
if [ -n "$token" ]; then
  printf '%s' "$token" | docker login ghcr.io -u github-actions --password-stdin >/dev/null
fi

prev=$(current_tag)
echo "== Deploy ${tag:0:7} (đang chạy: ${prev:-không rõ}) =="

export IMAGE_TAG="$tag"
docker compose pull web ai
docker compose up -d --no-build --remove-orphans

if ! wait_healthy; then
  echo "LỖI: bản ${tag:0:7} không healthy. Log web:" >&2
  docker compose logs --tail=60 web >&2 || true
  if [ -n "$prev" ]; then
    echo "== Quay lại bản trước: ${prev:0:7} ==" >&2
    IMAGE_TAG="$prev" docker compose up -d --no-build --remove-orphans
    wait_healthy && echo "Đã quay lại ${prev:0:7}." >&2
  fi
  exit 1
fi

# Ghi phiên bản đang chạy để các lệnh docker compose sau (restart, ps...) dùng đúng image.
if grep -q '^IMAGE_TAG=' .env; then
  sed -i "s|^IMAGE_TAG=.*|IMAGE_TAG=${tag}|" .env
else
  printf '\n# Phiên bản image đang chạy — do scripts/ci-deploy.sh cập nhật.\nIMAGE_TAG=%s\n' "$tag" >> .env
fi
printf 'commit: %s\ndeployed: %s (CI)\n' "${tag:0:7}" "$(date '+%Y-%m-%d %H:%M:%S %z')" > VERSION

# Dọn image cũ của riêng dự án này, giữ bản hiện tại và bản trước để quay lại.
repo="${IMAGE_REPO:-ghcr.io/hicastaw/attendancesystem}"
for svc in web ai; do
  docker images "$repo/$svc" --format '{{.Tag}}' | while read -r t; do
    case "$t" in "$tag"|"$prev"|local) ;; *) docker rmi "$repo/$svc:$t" >/dev/null 2>&1 || true ;; esac
  done
done

docker compose ps --format '{{.Service}}: {{.Status}}'
echo "Xong: đang chạy ${tag:0:7}."
