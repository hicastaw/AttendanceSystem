# Triển khai yirlodt-attendance

Code đã có tại `/home/diepnh/yirlodt-attendance` trên server `171.226.10.153`.
Ứng dụng chỉ nghe ở `127.0.0.1:18096`.

## 1. DNS

GoDaddy, tên miền `yirlodt.org`, thêm bản ghi:

| Type | Name | Value |
|---|---|---|
| A | `attendance` | `171.226.10.153` |

## 2. Chạy container

```bash
cd /home/diepnh/yirlodt-attendance
bash scripts/deploy.sh
```

Script in ra **mật khẩu admin** và **`EDGE_DEVICE_KEY`** một lần duy nhất — lưu lại và gửi
`EDGE_DEVICE_KEY` cho người phụ trách dự án để cấu hình Raspberry Pi.

## 3. Nginx + HTTPS

```bash
sudo cp /home/diepnh/yirlodt-attendance/nginx/attendance.yirlodt.org /etc/nginx/sites-available/
sudo ln -s /etc/nginx/sites-available/attendance.yirlodt.org /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot certonly --webroot -w /var/www/html -d attendance.yirlodt.org
sudo certbot install --nginx --cert-name attendance.yirlodt.org --redirect
```

## 4. Kiểm tra

Mở `https://attendance.yirlodt.org/` và đăng nhập bằng mật khẩu ở bước 2.
