#!/usr/bin/env bash
# Chạy TRÊN server, trong thư mục yirlodt-attendance:
#   bash scripts/deploy.sh
# Lần đầu: tạo .env (sinh mật khẩu admin + khoá thiết bị ngẫu nhiên), build và chạy, rồi
# in lệnh cài site nginx + HTTPS. Các lần sau (sau khi đẩy bản mới lên): build lại và
# khởi động lại; .env và dữ liệu (Docker volume) được giữ nguyên.
#
# Script KHÔNG tự sửa nginx của server (dùng chung với dự án khác): chỉ in lệnh sudo để
# người vận hành tự chạy.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

echo "== [1/5] Kiểm tra Docker =="
command -v docker >/dev/null || { echo "LỖI: chưa cài Docker."; exit 1; }
docker compose version >/dev/null 2>&1 || { echo "LỖI: chưa có plugin 'docker compose'."; exit 1; }
docker info >/dev/null 2>&1 || { echo "LỖI: không gọi được Docker (cần thuộc nhóm docker)."; exit 1; }
echo "OK: $(docker compose version)"

echo
echo "== [2/5] Cấu hình .env =="
if [ ! -f .env ]; then
  cp .env.example .env
  admin_password=$(openssl rand -base64 18 | tr -d '/+=')
  device_key=$(openssl rand -hex 24)
  sed -i "s|^ADMIN_PASSWORD=.*|ADMIN_PASSWORD=${admin_password}|; s|^EDGE_DEVICE_KEY=.*|EDGE_DEVICE_KEY=${device_key}|" .env
  chmod 600 .env
  echo "Đã tạo .env với mật khẩu và khoá ngẫu nhiên. LƯU LẠI ngay (chỉ in một lần):"
  echo "  ADMIN_PASSWORD  = ${admin_password}"
  echo "  EDGE_DEVICE_KEY = ${device_key}   (dán vào .env trên Raspberry Pi)"
else
  echo ".env đã có, giữ nguyên."
fi
if grep -qE '=(__GENERATE__|change-me)' .env; then
  echo "LỖI: .env còn giá trị mặc định (__GENERATE__/change-me). Sửa trước khi chạy."; exit 1
fi
web_port=$(grep '^WEB_PORT=' .env | cut -d= -f2-); web_port=${web_port:-18096}
domain=$(grep '^DOMAIN=' .env | cut -d= -f2-)
echo "WEB_PORT = 127.0.0.1:${web_port} | DOMAIN = ${domain:-(chưa đặt)}"

echo
echo "== [3/5] Kiểm tra cổng ${web_port} =="
own=$(docker compose ps -q web 2>/dev/null || true)
if ss -tlnH "sport = :${web_port}" 2>/dev/null | grep -q . && [ -z "$own" ]; then
  echo "LỖI: cổng ${web_port} đã có chương trình khác dùng. Đổi WEB_PORT trong .env."; exit 1
fi
echo "OK"

echo
echo "== [4/5] Build và khởi động container =="
# Deploy tay: build image ngay trên server, gắn tag "local" (CI dùng tag commit sha).
export IMAGE_TAG=local
if grep -q '^IMAGE_TAG=' .env; then sed -i 's|^IMAGE_TAG=.*|IMAGE_TAG=local|' .env; else printf '\nIMAGE_TAG=local\n' >> .env; fi
docker compose up -d --build --remove-orphans

echo
echo "== [5/5] Chờ dịch vụ sẵn sàng =="
status=starting
for i in $(seq 1 60); do
  status=$(docker inspect -f '{{.State.Health.Status}}' "$(docker compose ps -q web)" 2>/dev/null || echo starting)
  [ "$status" = healthy ] && break
  sleep 3
done
docker compose ps
if [ "$status" != healthy ]; then
  echo "LỖI: web chưa healthy. Xem log: docker compose logs --tail=100 web ai"; exit 1
fi
echo "Health qua 127.0.0.1:${web_port}: $(curl -s -m 5 "http://127.0.0.1:${web_port}/api/health" | head -c 60)"

# Site nginx từ mẫu, điền tên miền + cổng.
if [ -n "$domain" ]; then
  mkdir -p nginx
  sed "s|__DOMAIN__|${domain}|g; s|__WEB_PORT__|${web_port}|g" nginx/attendance.conf.template > "nginx/${domain}"
  dns_ip=$(getent ahostsv4 "$domain" 2>/dev/null | awk 'NR==1{print $1}')
  server_ip=$(curl -s -m 5 https://api.ipify.org || true)
  echo
  echo "Ứng dụng đã chạy ở 127.0.0.1:${web_port}."
  if [ -f "/etc/nginx/sites-enabled/${domain}" ]; then
    echo "Site nginx ${domain} đã có — truy cập https://${domain}/"
  else
    echo "Còn bước cuối: cài site nginx + HTTPS (cần sudo, chạy một lần):"
    [ "$dns_ip" = "$server_ip" ] || echo "  CHÚ Ý: ${domain} đang trỏ tới '${dns_ip:-chưa có bản ghi}', IP server là ${server_ip}. Sửa DNS trước khi chạy certbot."
    echo "  sudo cp $(pwd)/nginx/${domain} /etc/nginx/sites-available/${domain}"
    echo "  sudo ln -s /etc/nginx/sites-available/${domain} /etc/nginx/sites-enabled/${domain}"
    echo "  sudo nginx -t && sudo systemctl reload nginx"
    echo "  sudo certbot certonly --webroot -w /var/www/html -d ${domain}"
    echo "  sudo certbot install --nginx --cert-name ${domain} --redirect"
  fi
  echo
  echo "Trên Raspberry Pi đặt: SERVER_BASE_URL=https://${domain}  và EDGE_DEVICE_KEY giống .env ở đây,"
  echo "rồi chạy: sudo systemctl restart face-attendance-edge"
fi
