# B4 • Tài khoản chỉ xem

## Triển khai

1. Sao lưu SQLite bằng `bash scripts/backup.sh` trong thư mục triển khai trước khi cập nhật production. Kiểm tra bản sao. Workflow hiện tại không tự sao lưu dữ liệu.
2. Khi web khởi động, SQLite tạo bảng `viewer_accounts` nếu chưa tồn tại. Bảng này độc lập với hồ sơ và lượt điểm danh. Không cần sửa biến môi trường hay cập nhật Pi.
3. Đăng nhập tab **Quản trị** bằng `ADMIN_PASSWORD` hiện tại. Mở **Tài khoản → Nhập tài khoản**. Chọn JSON đã băm hoặc CSV UTF-8 với dòng đầu `full_name,email,password`. Tệp thật phải được lưu ngoài Git và thư mục build. Không gửi tệp qua GitHub.
4. Kiểm tra tên và email trước khi xác nhận. Mỗi lần nhập tối đa 100 dòng. Email được chuẩn hóa về chữ thường. Trùng email hoặc sai định dạng sẽ hủy toàn bộ lần nhập. Không nhập lại sau mỗi lần deploy.
5. Kiểm tra bằng một phiên trình duyệt riêng. Quyền quản trị luôn tách khỏi danh sách tài khoản. Khóa hoặc đặt lại mật khẩu sẽ thu hồi phiên của tài khoản đó. Mở khóa không khôi phục phiên cũ.

## Giới hạn

- Thành viên xem số liệu tổng hợp, danh sách mã và tên đang hoạt động, xếp hạng tuần/tháng hiện tại theo ngày trên server. Bảng xếp hạng có giờ hợp lệ, số ngày, trung bình và biến động hạng. Không dùng tài khoản công khai để xác thực chủ hồ sơ.
- Phiên lưu trong RAM của một tiến trình web, tối đa 8 giờ. Khi khởi động lại, cần đăng nhập lại. Token trình duyệt lưu theo tab. Đăng xuất khi dùng máy chung.
- Chạy `node --test test/*.test.js` trong `server/backend` và `npm run build` trong `server/frontend`. Lần push nhánh tính năng không tự deploy. Khi mở PR, CI kiểm thử trước khi merge.
