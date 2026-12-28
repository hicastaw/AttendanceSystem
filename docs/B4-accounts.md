# B4.1 • Tài khoản thành viên

## Triển khai

1. Sao lưu SQLite bằng `bash scripts/backup.sh` trong thư mục triển khai trước khi cập nhật production. Kiểm tra bản sao. Workflow hiện tại không tự sao lưu dữ liệu.
2. Khi web khởi động, SQLite tạo bảng `viewer_accounts` nếu chưa tồn tại. Tài khoản hiện có được đánh dấu cần đổi mật khẩu một lần khi nâng cấp từ B4. Không cần sửa biến môi trường hay cập nhật Pi.
3. Đăng nhập tab **Quản trị** bằng `ADMIN_PASSWORD` hiện tại. Mở **Tài khoản → Nhập tài khoản**. Chọn JSON đã băm hoặc CSV UTF-8 với dòng đầu `full_name,email,password`. Tệp thật phải được lưu ngoài Git và thư mục build. Không gửi tệp qua GitHub.
4. Kiểm tra tên và email trước khi xác nhận. Mỗi lần nhập tối đa 100 dòng. Email được chuẩn hóa về chữ thường. Trùng email hoặc sai định dạng sẽ hủy toàn bộ lần nhập. Không nhập lại sau mỗi lần deploy.
5. Kiểm tra bằng một phiên trình duyệt riêng. Quyền quản trị luôn tách khỏi danh sách tài khoản. Khóa hoặc đặt lại mật khẩu sẽ thu hồi phiên của tài khoản đó. Mở khóa không khôi phục phiên cũ.

## Đổi mật khẩu và liên kết hồ sơ

- Lần đầu và sau khi Admin đặt lại mật khẩu, thành viên chỉ có thể tạo mật khẩu mới hoặc đăng xuất. Để đổi những lần sau, chọn **Ảnh đại diện → Đổi mật khẩu** và nhập mật khẩu hiện tại. Mật khẩu dài 10–256 ký tự.
- Ai biết mật khẩu tạm cũng có thể đổi trước. Nếu mật khẩu đã công khai, hãy cấp lại mật khẩu tạm riêng và kiểm tra đúng chủ tài khoản trước khi liên kết dữ liệu thật.
- Admin nhập email tài khoản tại **Thành viên → Thêm/Sửa**. Hệ thống tự ghép hồ sơ hoạt động có email duy nhất, bỏ khoảng trắng hai đầu và không phân biệt chữ hoa/thường. Có thể nhập tài khoản trước hoặc sau khi tạo hồ sơ. Thay đổi email sẽ cập nhật liên kết tự động. Hồ sơ cũ có email trùng cần xử lý thủ công.
- Để chọn ngoại lệ tại **Tài khoản → Liên kết hồ sơ**, chọn tên và mã đúng rồi xác nhận. Xóa lựa chọn để gỡ. Sau khi chọn hoặc gỡ thủ công, bấm **Chuyển về liên kết theo email** để bật lại chế độ tự động. Mỗi hồ sơ chỉ được liên kết một lần. Thay đổi liên kết sẽ đăng xuất tài khoản đó. Hồ sơ bị khóa không trả dữ liệu cá nhân. Xóa hồ sơ tự gỡ liên kết.
- Khi chưa liên kết, thành viên vẫn đổi được mật khẩu và xem thống kê chung. Khi đã liên kết, **Hoạt động của tôi** hiển thị lịch sử, lịch hoạt động và giờ có mặt gồm phiên đang mở. Chọn bộ lọc thiếu lượt ra để lọc bảng lịch sử. Chỉ số và biểu đồ so sánh với khoảng liền trước có cùng số ngày. Lịch 365 ngày luôn hiển thị một năm gần nhất.
- **Tổng quan** hiển thị tình hình hiện tại và thống kê lab theo khoảng ngày. **Bảng xếp hạng** chỉ tính phiên đủ vào và ra. Khi có liên kết, hạng của bạn vẫn hiển thị dù đang tìm kiếm hoặc chuyển trang.

## Giới hạn

- Thành viên xem số liệu tổng hợp, danh sách mã và tên đang hoạt động, xếp hạng tuần/tháng hiện tại theo ngày trên server. Bảng xếp hạng có giờ hợp lệ, số ngày, trung bình và biến động hạng. Không dùng tài khoản công khai để xác thực chủ hồ sơ.
- Phiên lưu trong RAM của một tiến trình web, tối đa 8 giờ. Khi khởi động lại, cần đăng nhập lại. Token trình duyệt lưu theo tab. Đăng xuất khi dùng máy chung.
- Chạy `node --test test/*.test.js` trong `server/backend` và `npm run build` trong `server/frontend`. Lần push nhánh tính năng không tự deploy. Khi mở PR, CI kiểm thử trước khi merge.
