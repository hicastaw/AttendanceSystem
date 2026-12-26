# yirlodt-attendance — triển khai server

Gói này chạy phần server của hệ thống điểm danh phòng lab: trang quản trị + API
(backend Express, SQLite) và AI service trích embedding khuôn mặt. Thiết bị biên
(Raspberry Pi) không nằm ở đây — nó gọi về server này qua internet.

Server đích là máy dùng chung: một **nginx** của server giữ cổng 80/443 cho mọi tên
miền, mỗi dự án chỉ nghe ở `127.0.0.1:<cổng riêng>`. Gói này theo đúng cách đó:

```
Internet ──► nginx của server (80/443, HTTPS certbot) ──► 127.0.0.1:18096 ──► web :3001 ──► ai :8001
                                                                              (API + UI)    (nội bộ)
```

Không container nào mở cổng ra internet. AI service không có xác thực nên chỉ chạy
trong mạng nội bộ Docker.

## Yêu cầu

- Linux có Docker Engine + plugin `docker compose`; user thuộc nhóm `docker`.
- Quyền `sudo` để thêm một site nginx và chạy certbot (một lần).
- Tên miền có bản ghi A trỏ về IP server (mặc định `attendance.yirlodt.org`, đổi trong `.env`).

## Triển khai lần đầu

Từ máy phát triển, trong repo (Git Bash trên Windows):

```bash
bash scripts/make-deploy-bundle.sh            # tạo yirlodt-attendance/ và yirlodt-attendance.tar.gz
ssh <user>@<server> 'mkdir -p ~/yirlodt-attendance'
ssh <user>@<server> 'tar -xzf - -C ~/yirlodt-attendance' < yirlodt-attendance.tar.gz
```

Trên server:

```bash
cd ~/yirlodt-attendance
bash scripts/deploy.sh
```

Lần đầu script tạo `.env`, sinh **mật khẩu admin** và **khoá thiết bị** ngẫu nhiên và in ra
**một lần duy nhất** — lưu lại ngay. Muốn đổi tên miền hoặc cổng: sửa `DOMAIN`/`WEB_PORT`
trong `.env` rồi chạy lại script.

Cuối cùng script in các lệnh cài site nginx và HTTPS — chạy chúng một lần:

```bash
sudo cp ~/yirlodt-attendance/nginx/<tên miền> /etc/nginx/sites-available/<tên miền>
sudo ln -s /etc/nginx/sites-available/<tên miền> /etc/nginx/sites-enabled/<tên miền>
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d <tên miền>
sudo certbot certonly --webroot -w /var/www/html -d <tên miền>
sudo certbot install --nginx --cert-name <tên miền> --redirect
```

`nginx -t` phải báo OK trước khi reload: nginx này phục vụ cả các dự án khác.

## Kết nối Raspberry Pi

Trên Pi, sửa `~/face-attendance-edge/.env`:

```
SERVER_BASE_URL=https://<tên miền>
EDGE_DEVICE_KEY=<giá trị EDGE_DEVICE_KEY trong .env của server>
```

rồi `sudo systemctl restart face-attendance-edge`. Kiểm tra: `curl https://<tên miền>/api/health`
trên Pi trả `{"status":"ok",...}`; trang quản trị hiện thiết bị **online**.

## Cập nhật phiên bản mới

### Tự động (CI/CD) — cách mặc định

Merge PR vào `main` là xong. Workflow `.github/workflows/ci-cd.yml`:

1. Test backend, build frontend, test edge (chạy cả trên mọi PR — PR chỉ merge được khi xanh).
2. Build image `web`, `ai` và đẩy lên `ghcr.io/hicastaw/attendancesystem/{web,ai}:<commit sha>`.
3. SSH vào server bằng khoá riêng của CI, chạy `scripts/ci-deploy.sh deploy <sha>`: pull image,
   khởi động lại, chờ healthy. Bản mới lỗi thì **tự quay lại bản trước**.

- Khoá SSH của CI bị ép chỉ chạy `scripts/ci-deploy.sh` (`restrict,command=` trong
  `~/.ssh/authorized_keys`, dòng có chú thích `github-actions-deploy@yirlodt-attendance`).
- Secret nằm trong environment `production` của repo (chỉ nhánh `main` dùng được):
  `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS`, `DEPLOY_HOST`, `DEPLOY_USER`.
- Quay lại bản cũ: tab **Actions** → mở lượt chạy của commit muốn quay về → **Re-run jobs** → `deploy`.
- `.env`, dữ liệu, nginx không bị đụng tới. Phiên bản đang chạy: `IMAGE_TAG` trong `.env`, `cat VERSION`.

CI chỉ cập nhật **image**. Khi sửa `docker-compose.yml` hoặc `scripts/` trong `deploy/`, chép
các file đó lên server một lần (bằng cách tay bên dưới hoặc `scp`).

### Tay (dự phòng)

Trên máy phát triển chạy lại `make-deploy-bundle.sh` và đẩy lên giống lần đầu (lệnh `tar`
ghi đè code, **không đụng** `.env`, `backups/`). Trên server: `bash scripts/deploy.sh` — build
ngay trên server, gắn tag `local`. Dữ liệu nằm trong Docker volume nên không mất.

## Vận hành

| Việc | Lệnh (trong `~/yirlodt-attendance`) |
|---|---|
| Trạng thái | `docker compose ps` |
| Xem log | `docker compose logs -f --tail=100` |
| Khởi động lại | `docker compose restart` |
| Dừng | `docker compose down` — **không** thêm `-v` (sẽ xoá dữ liệu) |
| Sao lưu database | `bash scripts/backup.sh` → `backups/attendance-<thời điểm>.db` |
| Khôi phục | `docker compose cp backups/<file>.db web:/app/backend/data/attendance.db && docker compose restart web` |

Nên đặt sao lưu định kỳ bằng cron (`crontab -e`), ví dụ mỗi đêm 2 giờ:
`0 2 * * * cd ~/yirlodt-attendance && bash scripts/backup.sh >> backups/backup.log 2>&1`

## Bảo mật

- `.env` chứa mật khẩu và khoá — quyền 600, không commit, không gửi qua chat.
- Chỉ đưa vào dùng thật sau khi certbot đã bật HTTPS: qua HTTP, mật khẩu admin và khoá
  thiết bị đi dạng rõ.
- Đổi mật khẩu admin hoặc khoá thiết bị: sửa `.env`, chạy `docker compose up -d`; với khoá
  thiết bị thì cập nhật cả `.env` trên Pi.
