# Kiểm tra popup và âm báo EasyNote trên Windows

## Luồng triển khai

- Rust đọc các lịch nhắc đã lưu trong `workspace.json` mỗi giây, độc lập với timer của WebView. Khi máy thức lại, lịch đến hạn trong thời gian ngủ được xử lý ở lần kiểm tra kế tiếp.
- Popup là cửa sổ Tauri native riêng, có `alwaysOnTop`, được show/unminimize khi đến hạn. Popup và cửa sổ chính dùng chung trạng thái nhắc việc qua Rust/events.
- Âm báo gọi Windows `MessageBeep(MB_ICONEXCLAMATION)` theo System Sounds, độc lập với toast. Toast dùng WinRT và được đặt silent để không phát âm thanh hai lần và để công tắc tắt âm báo có hiệu lực.
- Popup, âm thanh, toast chạy độc lập; lỗi một kênh được ghi lại và không ngăn kênh còn lại. Cài đặt có hiển thị lỗi được API trả về. Windows vẫn có thể chặn hiển thị toast hoặc phát âm theo cài đặt hệ thống mà không trả lỗi cho app.
- Trạng thái đã gửi/đã xem/nhắc lại được lưu trên đĩa. Giữ nguyên ID và thời gian sẽ không phát lại mỗi giây hay sau mỗi lần tải lại giao diện. Thay thời gian là một lần nhắc mới; lịch đã hoàn tất hoặc đã xóa sẽ dọn các popup/lượt nhắc lại cũ.
- Đóng cửa sổ chính bằng X chỉ ẩn app về khay. Chọn **Thoát EasyNote (dừng nhắc việc)** ở menu khay để thoát hẳn. Mở thêm app sẽ đưa về tiến trình đã có.

## Các bước kiểm tra trên bản desktop đã cài

1. Cài bộ NSIS, rồi mở EasyNote. Kiểm tra biểu tượng ở khay Windows. Nên kiểm tra bản cài để AppUserModelID/shortcut Windows đã được đăng ký; toast bản dev có thể hiển thị dưới danh tính PowerShell.
2. Vào **Cài đặt & sao lưu → Thông báo nhắc lịch**. Bật cả ba công tắc, cấp quyền thông báo, bấm **Thử popup & âm báo**.
3. Xác nhận cửa sổ **EasyNote — Đến giờ nhắc việc** xuất hiện phía trên ứng dụng khác, có nút **Đã xem**; nghe âm báo; kiểm tra thông báo trong Windows Notification Center. Nội dung thử không tạo công việc hoặc lịch nhắc thật.
4. Tắt **Phát âm báo** rồi thử lại. Popup và toast vẫn hiện; không có âm báo từ EasyNote. Bật lại âm báo để thử các bước tiếp theo.
5. Tạo lịch cách hiện tại 1–2 phút. Thu nhỏ app hoặc bấm X cửa sổ chính. Khi đến hạn, popup phải hiện và có âm báo dù cửa sổ chính đang ẩn. Không được phát lại mỗi giây.
6. Chọn **Nhắc lại 5 phút**. Popup biến mất nếu không còn mục khác. Sau 5 phút phải nhận lại đúng một lượt popup/âm báo. Xóa hoặc hoàn tất lịch trước khi hết 5 phút thì không nhận lại.
7. Chọn **Đã xem**. Mở lại app hoặc mở thêm phiên bản EasyNote: lịch đó không phát lại nếu ID/thời gian không đổi. Đã xem không đánh dấu hoàn tất lịch; vào **Mở trong EasyNote** để đánh dấu hoàn tất khi đã làm xong.
8. Bấm X popup để ẩn nhưng chưa đánh dấu Đã xem. Bấm biểu tượng chuông hoặc **Xem nhắc việc** trong menu khay để mở lại.
9. Thử nhiều lịch cùng hạn: một lượt âm báo và toast tổng hợp, danh sách popup chứa các mục để xử lý riêng.
10. Thử bật Không làm phiền/Focus Assist: Windows có thể ẩn toast, nhưng cửa sổ nhắc riêng vẫn được yêu cầu mở. Kiểm tra riêng trường hợp âm lượng hoặc System Sounds bị tắt; app không tự thay đổi âm lượng của máy.
11. Chọn Thoát ở khay và để một lịch đến hạn. App không chạy khi đã thoát/tắt máy; khi mở lại, lịch chưa từng gửi sẽ được nhắc bù. Lịch đã Đã xem không phát lại.

## Kiểm thử tự động và giới hạn xác nhận

`npm test` bao gồm popup/âm báo giả lập, bị từ chối quyền toast nhưng popup còn hoạt động, tắt từng kênh, lưu trạng thái sau reload, chống trùng, nhắc lại đúng 5 phút bằng đồng hồ giả lập và hợp đồng lệnh Rust của cửa sổ nhắc riêng. Unit test Rust kiểm tra lịch đến hạn, nhắc lại và loại bỏ lịch đã xóa/hoàn tất.

Đây là kiểm thử logic/UI; chưa chứng minh loa thực tế có âm thanh hoặc Windows đã hiển thị toast. Cần chạy các bước thủ công ở trên trên bộ cài. Trên máy đang thiếu MSVC `link.exe`, không thể biên dịch/chạy native để xác nhận những bước đó.
