# EasyNote

Ứng dụng desktop dành cho quản lý cửa hàng máy tính, dùng **Rust + Tauri 2 + React + TypeScript**. Giao diện tiếng Việt, font đóng gói cục bộ. Đăng nhập Google là bắt buộc trước khi tải dữ liệu công việc; phiên lưu được kiểm tra với Google mỗi lần mở app nên cần mạng khi đăng nhập. Dữ liệu công việc lưu cục bộ theo tài khoản và tự đồng bộ Google Drive trên desktop khi đã cấp quyền.

## Tính năng bản 0.2

- Đồng bộ Google Drive: tải dữ liệu trên máy mới, tự đẩy thay đổi, giữ lịch sử phiên bản, chọn bản dùng tiếp khi xung đột; tách dữ liệu trên máy theo tài khoản Google.
- Thương hiệu **EasyNote**. Tên cửa sổ, bộ cài, thông báo và tệp sao lưu đã được cập nhật.
- Giao diện Sáng / Tối / Theo hệ thống; ghi nhớ lựa chọn, cập nhật theo hệ điều hành và áp dụng trước khi tải trang để tránh chớp sáng.
- Google Calendar: OAuth trên trình duyệt hệ thống, chọn nhiều lịch, xem sự kiện 90 ngày tới (tối đa 500 sự kiện/lịch), nhập/cập nhật thành lịch nhắc cục bộ.
- Gmail: xem metadata, người gửi và trích đoạn của 10 email mới nhất trong INBOX; mở email trong Gmail, chuyển email thành công việc. Nhập lặp không tạo trùng, phân biệt theo tài khoản.

- Tổng quan số việc, công việc hôm nay, quá hạn, tiến độ và lịch.
- Công việc: tạo/sửa/xóa, checklist con có tick từng bước, thời gian nhắc riêng, người phụ trách, hạn, ưu tiên, trạng thái, dự án; xem danh sách hoặc Kanban; tìm kiếm và lọc.
- Dự án: mô tả, màu, thời hạn, tiến độ tự tính. Xóa dự án giữ nguyên công việc.
- Ghi chú: văn bản nhiều dòng, nhãn, ghim, tìm kiếm.
- Checklist: đánh dấu từng mục, tiến độ, khởi động lại một lượt; sửa danh sách giữ trạng thái các mục không đổi nội dung.
- Lịch: xem tháng, xem công việc/biên bản/lịch nhắc theo ngày, lịch nhắc chưa hoàn tất.
- Nhắc việc: bộ kiểm tra hạn chạy trong Rust mỗi giây, popup desktop luôn nổi + âm báo Windows + toast hệ thống (bật/tắt từng kênh). Đóng cửa sổ chính ẩn app về khay hệ thống và tiếp tục nhắc. Chọn Thoát ở khay mới dừng app; lịch chưa gửi sẽ được nhắc bù khi mở lại. Có Đã xem, Nhắc lại 5 phút và nút thử popup/âm báo.
- Biên bản họp: ngày, người tham dự, thảo luận, quyết định, công việc tiếp theo; tìm kiếm toàn bộ nội dung.
- Cài đặt tên cửa hàng/người quản lý, xuất/nhập JSON có kiểm tra định dạng và xác nhận thay thế.
- Dữ liệu thật bắt đầu trống. Có thể nạp dữ liệu minh họa trong tổng quan/cài đặt (thao tác này thay thế dữ liệu hiện tại và luôn yêu cầu xác nhận).

## Chạy giao diện để dùng thử

Cần Node.js 22+:

```powershell
npm ci
npm run dev
```

Mở http://127.0.0.1:1420 để xem màn hình đăng nhập. Trình duyệt không có cầu nối OAuth native nên không vào dữ liệu công việc. Kiểm thử workspace dùng bridge giả trong thư mục tests, không có nút bỏ qua đăng nhập trong app.

## Chạy desktop Windows

Cần:

1. [Rust stable MSVC](https://rustup.rs/).
2. [Visual Studio Build Tools 2022](https://visualstudio.microsoft.com/visual-cpp-build-tools/) với workload **Desktop development with C++**, MSVC x64/x86 và Windows SDK.
3. Microsoft Edge WebView2 Runtime (thường đã có trên Windows 10/11).
4. Node.js 22+.

```powershell
npm ci
.\Start-Desktop.ps1
```

Hoặc thêm Cargo vào PATH rồi chạy:

```powershell
$env:PATH = "$env:USERPROFILE\.cargo\bin;$env:PATH"
npm run desktop
```

## Tạo bộ cài

```powershell
$env:PATH = "$env:USERPROFILE\.cargo\bin;$env:PATH"
npm run desktop:build
```

Bộ cài NSIS nằm ở `src-tauri/target/release/bundle/nsis/`. Bộ cài chưa ký số. Workflow `.github/workflows/windows.yml` cũng tạo bộ cài trên runner Windows khi chạy thủ công trong GitHub Actions hoặc push tag `v*`; kết quả nằm ở artifact `EasyNote-Windows`.

## Đăng nhập Google

Người dùng mở app, bấm **Đăng nhập bằng Google**, chọn tài khoản và cấp quyền trên trình duyệt. Không có màn hình nhập Client ID/secret hoặc cấu hình OAuth cho người cài. Thông tin ứng dụng Google được nhà phát triển đóng gói vào binary Rust khi build.

Chủ ứng dụng cần [thiết lập Google một lần](docs/google-release-setup.md): tạo OAuth client Desktop app, bật Drive/Calendar/Gmail API, thêm JSON vào GitHub Actions secret `EASYNOTE_GOOGLE_CLIENT_JSON`, rồi chạy workflow. Tài khoản đang dùng chế độ Testing phải nằm trong danh sách Test users. Không commit JSON vào mã nguồn.

Google Calendar/Gmail giữ quyền chỉ đọc. Workspace EasyNote đồng bộ hai chiều qua Drive appDataFolder. Token cá nhân lưu trong Windows Credential Manager. OAuth Desktop client được phân phối cùng app; không phải service account hay mật khẩu của chủ ứng dụng. PKCE/state và Google consent bảo vệ phiên đăng nhập.

## Tải bộ cài và portable

Vào [GitHub Actions](https://github.com/congchinh1003-hash/AppHung/actions/workflows/windows.yml), chọn lần build thành công và tải artifact **EasyNote-Windows**. Bên trong có bộ cài `.exe`, `EasyNote-Portable-Windows-x64.zip` và SHA256SUMS.txt.

- Bộ cài cài cho tài khoản Windows hiện tại, không cần quyền admin, Rust hoặc Visual Studio Build Tools.
- Portable: giải nén ZIP rồi mở EasyNote.exe. Dữ liệu vẫn nằm trong hồ sơ Windows; mang EXE sang máy khác không tự mang dữ liệu cục bộ, hãy đợi Drive đồng bộ thành công.
- Cần WebView2 có sẵn trên Windows; app không cài/chỉnh runtime hệ thống trên máy công ty. Nếu thiếu, nhờ IT cung cấp.
- Bản **PREVIEW-no-Google-login** chỉ để kiểm tra đóng gói, chưa đăng nhập được. Build phát hành mặc định dừng khi chưa có cấu hình OAuth.

## Dữ liệu và khôi phục

Desktop lưu trong thư mục dữ liệu ứng dụng do Tauri cung cấp, thường nằm trong `%APPDATA%\vn.apphung.pm\accounts\<hash-email>\workspace.json` trên Windows. Token vẫn lưu trong Windows Credential Manager. Lần nâng cấp từ bản lưu chung, workspace cũ được sao chép sang tài khoản đăng nhập đầu tiên và được đánh dấu chủ sở hữu bằng legacy-owner.txt; tài khoản khác bắt đầu bằng vùng dữ liệu riêng. Bản gốc ở thư mục gốc vẫn được giữ. Không đặt cơ sở dữ liệu trong thư mục mã nguồn hoặc OneDrive của dự án.

Identifier desktop được giữ nguyên để bảo toàn dữ liệu từ bản 0.1 khi đổi tên sang EasyNote. Bản trình duyệt đọc khóa dữ liệu cũ `hung-pm-workspace-v1` nếu chưa có dữ liệu EasyNote và lưu lần tiếp theo vào `easynote-workspace-v1`. Thiết lập giao diện độc lập với dữ liệu công việc.

Trạng thái nhắc việc (kênh thông báo, lịch đã gửi, popup chưa xem, lịch chờ nhắc lại) lưu riêng theo tài khoản trên từng máy trong `reminder-state.json` và không đồng bộ qua Drive. Đánh dấu Đã xem không thay đổi trạng thái hoàn thành của mục trong lịch. Popup có nút Mở trong EasyNote để mở đúng ngày hoặc mở form công việc có thời gian nhắc. Checklist con và thời gian nhắc lưu ngay trong công việc; dữ liệu phiên bản cũ vẫn đọc được. Hoàn thành, xóa hoặc bỏ giờ nhắc sẽ dọn thông báo đang chờ cho công việc đó. Cấu hình popup, âm báo và toast chỉ nằm trong Cài đặt → Thông báo nhắc lịch. Bộ nhắc đọc snapshot đã lưu, không ghi đè dữ liệu công việc. Chỉ một tiến trình EasyNote chạy tại một thời điểm để tránh nhắc trùng. Bản xem thử có popup trong trang và Web Audio, cần giữ trang mở; âm báo trình duyệt có thể yêu cầu tương tác bằng nút thử trước.

Xem [kiểm tra thông báo desktop](docs/desktop-notifications.md) để kiểm tra cửa sổ native, âm thanh thực tế, khay hệ thống và Windows Notification Center. Các kiểm thử trình duyệt/bridge không thay thế việc nghe âm báo và kiểm tra toast trên bản cài Windows. Không có tự khởi động cùng Windows hoặc dịch vụ chạy khi người dùng chọn Thoát/tắt máy.

Rust ghi snapshot tạm, flush xuống đĩa, giữ bản trước trong `workspace.backup.json`, rồi thay file chính. Lệnh lưu được xếp hàng để tránh ghi ngược thứ tự. App hiển thị trạng thái lưu và báo lỗi khi lưu thất bại. Nếu dữ liệu hỏng, app dừng tải và không tự ghi đè file lỗi. Đóng app và sao chép bản dự phòng thành `workspace.json` để khôi phục.

Dữ liệu lưu ở dạng JSON thuần, chưa mã hóa. Nên định kỳ xuất sao lưu và bảo quản ở nơi riêng. Có đồng bộ nhiều máy qua Drive; chưa có chia sẻ workspace giữa nhiều tài khoản, phân quyền nhân sự, tích hợp bán hàng/kho thực tế hoặc ghi lịch ra Google Calendar. Người phụ trách hiện là tên tự nhập.

## Kiểm tra

```powershell
npm run build
npx playwright install chromium
npm test
cargo check --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml
```

Kiểm thử bao gồm lưu/tải lại, Kanban, checklist, ghi chú, biên bản, nhắc lịch quá hạn, xuất/nhập sao lưu, xóa dự án an toàn, giao diện sáng/tối/hệ thống, đọc dữ liệu bản cũ và mapping Google không tạo trùng. Kiểm thử Google trong Playwright dùng bridge Rust giả lập với dữ liệu kiểm thử; không đăng nhập tài khoản thật. Unit test Rust kiểm tra callback state/path và PKCE. Ảnh kiểm tra giao diện được tạo trong `artifacts/`.

Hiện chưa thể xác nhận đăng nhập Google thật khi chưa có OAuth client do người dùng cấu hình và bản desktop đã biên dịch. Nếu máy thiếu MSVC `link.exe`, cần cài Visual C++ Build Tools trước khi chạy kiểm tra Rust hoặc tạo bộ cài.

## Đăng nhập và đăng xuất

Google xác thực tài khoản trước khi app gọi load_workspace; lệnh đọc/ghi workspace và nhắc việc native cũng kiểm tra phiên. Đăng xuất trong Cài đặt xóa token, quay về màn hình đăng nhập, ẩn popup và tạm dừng bộ nhắc. Cấu hình OAuth và dữ liệu công việc được giữ lại. Dữ liệu được tách theo tài khoản Google trên máy và đồng bộ vào appDataFolder của chính tài khoản đó; chưa mã hóa file cục bộ, không thay thế quyền truy cập của Windows.

## Đồng bộ giữa các máy

1. Cài bản EasyNote đã kích hoạt Google và dùng cùng tài khoản Google trên các máy. Chủ ứng dụng đóng gói sẵn OAuth trong bản phát hành; người dùng không phải cấu hình API. Tài khoản bản cũ cần đăng xuất/đăng nhập lại nếu chưa có quyền Drive.
2. Mở app: dữ liệu máy được tải trước, sau đó app kiểm tra Drive. Máy mới trống sẽ tải workspace từ Drive; không cần nhập backup thủ công. Nếu máy mới đã có dữ liệu khác, app yêu cầu chọn phiên bản thay vì tự ghi đè.
3. Sửa dữ liệu: lưu máy trước; chờ khoảng 2 giây sau thao tác cuối để tải lên. App kiểm tra lại mỗi phút, khi cửa sổ nhận focus hoặc có sự kiện mạng online. Không thay dữ liệu từ Drive khi đang mở form soạn thảo/xác nhận. Đăng nhập lúc khởi động vẫn cần mạng; mất mạng sau đăng nhập không chặn lưu việc cục bộ.
4. Vào **Cài đặt & sao lưu → Đồng bộ Google Drive** để xem tài khoản, trạng thái, giờ thành công gần nhất, Đồng bộ ngay, tải bản sao và lịch sử khôi phục.
5. Khi cả hai máy có thay đổi, app dừng tự đồng bộ và cho chọn **toàn bộ workspace** máy này hoặc một phiên bản Drive. Có xem tên cửa hàng, số mục, các tiêu đề công việc và tải JSON để kiểm tra. Chưa gộp tự động từng mục. Xác nhận sẽ áp dụng cả việc xóa trong bản đã chọn; bản máy trước đó được lưu ở `accounts/<hash-email>/sync-backups/`, còn các phiên bản Drive cũ vẫn được giữ.

Drive dùng appDataFolder: dữ liệu ứng dụng không hiện trong My Drive. Công việc, checklist con, ghi chú, dự án, biên bản, lịch nhắc và tên cửa hàng/người quản lý được đồng bộ. Token, secret, dữ liệu email/lịch Google chỉ tải để xem, theme và trạng thái đã xem popup/âm báo không được đồng bộ.

Mỗi lần tải lên tạo một file snapshot bất biến với các ID phiên bản cha, tránh việc hai máy cùng ghi đè một file. Nếu hai máy tải lên cùng lúc, app phát hiện nhiều nhánh khi kiểm tra tiếp; các nhánh không bị mất. Nếu mạng đứt sau tải lên nhưng trước khi nhận phản hồi, lần sau app so nội dung để nhận lại phiên bản đã có. Lịch sử chưa tự dọn và có thể tăng dung lượng Drive; giới hạn mỗi snapshot là 10 MB. Nút lịch sử hiển thị 30 bản gần nhất. Tài liệu kiểm tra: [đồng bộ Drive](docs/drive-sync.md).
