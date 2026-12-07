# Kiểm tra đồng bộ EasyNote trên Windows

Phần frontend/bridge có kiểm thử tự động. Cần chạy danh sách dưới đây trên bản desktop có Rust/MSVC build thành công và tài khoản Google thật để xác nhận API/Windows hoạt động. Không coi mock là bằng chứng đã đồng bộ thật.

## Chuẩn bị

- Bật Google Drive API, Calendar API, Gmail API trong cùng dự án Google Cloud.
- OAuth Desktop app, tài khoản có trong Test users nếu ứng dụng đang ở Testing.
- Dùng cùng tài khoản Google và cùng dự án OAuth trên hai máy. Không nhập secret vào tệp sao lưu.
- Đăng xuất/đăng nhập lại tài khoản đã kết nối trước khi thêm quyền Drive; consent có `drive.appdata`.
- Sao lưu workspace hiện tại trước bài thử.

## Các tình huống bắt buộc

1. Máy A tạo công việc với checklist và giờ nhắc, ghi chú, dự án, biên bản, lịch nhắc; đợi thanh trạng thái báo đã đồng bộ. Máy B mới trống đăng nhập cùng tài khoản, kiểm tra toàn bộ mục đã xuất hiện, chỉnh rồi xác nhận máy A nhận thay đổi sau lần kiểm tra tiếp.
2. Xóa một ghi chú trên A, xác nhận B nhận việc xóa. Sau đó vào lịch sử, xem trước và khôi phục bản trước khi xóa. Cả hai máy nhận phiên bản khôi phục; lịch sử trước vẫn còn.
3. Sau khi đăng nhập, ngắt mạng A và sửa công việc. Dữ liệu trên máy phải lưu và mở lại được sau khi xác thực mạng ở lần khởi động sau. Khi nối mạng trong phiên đang chạy, đồng bộ tự thử lại; không được hiện “Đã đồng bộ” khi chưa có xác nhận Drive.
4. Cho A và B cùng sửa khi mất mạng, rồi nối mạng. Cần báo xung đột, không âm thầm ghi đè. Xem trước/tải JSON hai bản, chọn một bản; `sync-backups` phải chứa workspace máy trước khi chọn, các nhánh cũ vẫn tồn tại trên Drive. Thử thêm thay đổi từ máy kia trong lúc mở bảng xác nhận: EasyNote phải yêu cầu xem lại.
5. Trong lúc tải Drive, mở form và nhập chưa lưu. Không được thay dữ liệu form đang soạn. Sau lưu/đóng form app đồng bộ lại, không làm mất phần vừa sửa.
6. Thu hồi quyền Drive hoặc tắt API. App hiển thị hướng dẫn bật API/đăng nhập lại; vẫn lưu công việc trên máy. Cấp quyền lại và bấm Đồng bộ ngay để thử lại.
7. Đăng xuất tài khoản A rồi đăng nhập B khác trên cùng Windows. Workspace, trạng thái đồng bộ và popup nhắc việc của A không được hiện trong B. Đăng nhập lại A để thấy dữ liệu của A. Lần nâng cấp dữ liệu chung cũ chỉ gán cho tài khoản đầu tiên, giữ nguyên file gốc.
8. Đóng cửa sổ chính về khay: Rust tiếp tục nhắc trên dữ liệu đã lưu; đồng bộ frontend vẫn chạy trong WebView. Chọn Thoát thì không còn đồng bộ/nhắc, mở lại sẽ kiểm tra Drive sau đăng nhập. Windows có thể điều tiết WebView khi nền, không cam kết thời gian đồng bộ chính xác.

## Lưu trữ và giới hạn

- `accounts/<hash-email>/workspace.json`: bản làm việc trên máy.
- `accounts/<hash-email>/sync-meta.json`: nội dung đã đồng bộ gần nhất và các ID phiên bản cha.
- `accounts/<hash-email>/sync-backups/`: bản an toàn trước thay thế/khôi phục; có thể nhập qua mục Sao lưu & khôi phục.
- `accounts/<hash-email>/reminder-state.json`: kênh thông báo và trạng thái popup riêng trên máy; không đồng bộ.
- Drive appDataFolder chứa snapshot JSON không thay đổi sau tạo, tối đa 10 MB/bản. Google Drive mã hóa truyền tải HTTPS; EasyNote chưa mã hóa riêng nội dung JSON.
- Xung đột xử lý theo toàn bộ workspace, chưa tự gộp từng trường. Lịch sử giữ nguyên, chưa tự dọn; UI hiển thị 30 bản gần nhất. Không phải ứng dụng cộng tác thời gian thực hoặc dịch vụ đồng bộ khi app đã thoát.
