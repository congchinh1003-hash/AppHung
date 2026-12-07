# Thiết lập Google một lần cho chủ ứng dụng

Người cài EasyNote không nhập API key, Client ID hay Client secret. Họ chỉ bấm **Đăng nhập bằng Google** và chọn tài khoản trên trình duyệt. EasyNote cần OAuth client nhận diện ứng dụng; Google không cung cấp đăng nhập cho một ứng dụng chưa đăng ký.

## Làm một lần trước khi phát hành

1. Mở https://console.cloud.google.com/ bằng tài khoản Google sở hữu ứng dụng. Tạo một project EasyNote, giữ cùng project cho các bản phát hành.
2. Vào **APIs & Services → Library**, bật **Google Drive API**, **Google Calendar API**, **Gmail API**.
3. Mở **Google Auth Platform** (hoặc OAuth consent screen). Khai báo tên EasyNote, email hỗ trợ và email liên hệ. Nếu app chỉ dùng cá nhân, chọn External / Testing và thêm Gmail của mình trong **Audience → Test users**.
4. Trong **Data Access**, khai báo các scope: `userinfo.email`, `drive.appdata`, `calendar.readonly`, `gmail.readonly`. Google có thể yêu cầu xác minh cho quyền Gmail khi phát hành công khai. Chế độ Testing phù hợp dùng thử với các tài khoản đã thêm, token có thể hết hạn sau 7 ngày.
5. Vào **Clients → Create client**, chọn **Desktop app**, tên EasyNote Windows, tải tệp JSON (phải có phần `installed`). Không chọn Web application; OAuth desktop dùng PKCE và cổng loopback ngẫu nhiên trên máy người dùng, không cần khai báo URL web.
6. Trong https://github.com/congchinh1003-hash/AppHung/settings/secrets/actions, chọn **New repository secret**. Name: `EASYNOTE_GOOGLE_CLIENT_JSON`. Value: toàn bộ nội dung JSON vừa tải. Không dán file vào issue, không commit file và không đặt trong frontend.
7. Vào https://github.com/congchinh1003-hash/AppHung/actions/workflows/windows.yml, chọn **Run workflow**, bỏ chọn `allow_unconfigured`. Khi build thành công, tải artifact **EasyNote-Windows** gồm bộ cài và portable ZIP.

Có thể gửi đường dẫn file JSON đã tải trên máy cho Codex để thực hiện bước đưa cấu hình lên secret và build lại. Không cần cài Build Tools hay SDK trên máy công ty.

## Cách phát hành

OAuth JSON được nhúng lúc biên dịch Rust từ GitHub Actions secret; không gửi về React. OAuth Desktop client không phải bí mật có thể bảo vệ tuyệt đối trong binary phân phối. Cơ chế bảo vệ phiên người dùng là PKCE, state, Google consent và kho token Windows Credential Manager. Không dùng service account hoặc nhúng tài khoản/mật khẩu cá nhân vào app.

Bản build kiểm tra đóng gói có tên **EasyNote-Windows-PREVIEW-no-Google-login**, tạo bằng input `allow_unconfigured=true`, chưa đăng nhập được. Build thông thường sẽ dừng nếu thiếu OAuth để tránh phát hành nhầm bản chưa kích hoạt.

Máy người dùng chỉ cần Windows x64 + WebView2 đã có sẵn; bộ cài theo tài khoản Windows hiện tại, không yêu cầu cài Rust/MSVC hay runtime hệ thống. Bản portable mở trực tiếp nhưng dữ liệu vẫn ở hồ sơ Windows. Nếu công ty chặn EXE ngoài hoặc WebView2 chưa có, cần IT cho phép/cung cấp runtime.
