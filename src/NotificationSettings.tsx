import { useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { Bell, BellRing, Check, LoaderCircle, Volume2 } from "lucide-react";
import { requestNotifications } from "./storage";
import {
  saveReminderSettings,
  testReminder,
  type ReminderSettings,
  type ReminderSnapshot,
} from "./reminders";
export default function NotificationSettings({
  snapshot,
  error,
  onMessage,
  onShow,
}: {
  snapshot: ReminderSnapshot;
  error: string;
  onMessage: (message: string) => void;
  onShow: () => void;
}) {
  const [busy, setBusy] = useState(false);
  async function setting(key: keyof ReminderSettings, value: boolean) {
    setBusy(true);
    try {
      await saveReminderSettings({ ...snapshot.settings, [key]: value });
    } catch (e) {
      onMessage(`Không lưu được cài đặt: ${String(e)}`);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel settings-panel notification-settings">
      <div className="section-heading">
        <div>
          <h2>Thông báo nhắc lịch</h2>
          <p>Popup riêng, thông báo Windows và âm báo</p>
        </div>
        <BellRing size={22} />
      </div>
      <div className="notification-options">
        {(
          [
            {
              key: "popup",
              title: "Cửa sổ popup nhắc việc",
              text: "Cửa sổ riêng luôn nổi trên các ứng dụng khác.",
            },
            {
              key: "sound",
              title: "Phát âm báo",
              text: "Phát âm báo của Windows khi có việc đến hạn.",
            },
            {
              key: "systemToast",
              title: "Thông báo hệ thống",
              text: "Gửi thêm thông báo vào Windows Notification Center.",
            },
          ] as const
        ).map((option) => (
          <label key={option.key}>
            <span>
              <strong>{option.title}</strong>
              <small>{option.text}</small>
            </span>
            <input
              type="checkbox"
              checked={snapshot.settings[option.key]}
              disabled={busy}
              onChange={(e) => setting(option.key, e.target.checked)}
            />
          </label>
        ))}
      </div>
      <div className="settings-buttons">
        <button
          className="btn primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const result = await testReminder();
              onMessage(
                result.lastErrors.length
                  ? result.lastErrors.join(" ")
                  : "Đã gửi nhắc việc thử theo các kênh đang bật. Kiểm tra popup và âm thanh.",
              );
            } catch (e) {
              onMessage(String(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? (
            <LoaderCircle className="spin" size={16} />
          ) : (
            <Volume2 size={16} />
          )}
          Thử popup & âm báo
        </button>
        <button
          className="btn"
          onClick={() =>
            requestNotifications()
              .then((ok) =>
                onMessage(
                  ok
                    ? "Đã được cấp quyền thông báo hệ thống"
                    : "Chưa được cấp quyền thông báo. Popup riêng vẫn hoạt động.",
                ),
              )
              .catch((e) => onMessage(String(e)))
          }
        >
          <Bell size={16} />
          Cho phép thông báo
        </button>
      </div>
      {snapshot.pending.length > 0 && (
        <button className="text-btn pending-reminders-link" onClick={onShow}>
          Xem {snapshot.pending.length} nhắc việc chưa xem
          <BellRing size={14} />
        </button>
      )}
      {snapshot.snoozedCount > 0 && (
        <p className="snooze-status">
          <ClockIcon />
          {snapshot.snoozedCount} việc đang chờ nhắc lại sau 5 phút.
        </p>
      )}
      {(error || snapshot.lastErrors.length > 0) && (
        <div className="notification-errors" role="alert">
          {error && <p>{error}</p>}
          {snapshot.lastErrors.map((message, i) => (
            <p key={i}>{message}</p>
          ))}
        </div>
      )}
      <div className="info-inline">
        {isTauri()
          ? "Đóng cửa sổ chính sẽ ẩn EasyNote xuống khay hệ thống và tiếp tục nhắc việc. Chọn Thoát EasyNote ở biểu tượng khay để dừng app. Sau khi thoát hoặc tắt máy, lịch quá hạn sẽ được nhắc bù khi mở lại."
          : "Bản xem thử chỉ nhắc khi trang còn mở. Popup và âm thanh Windows cần kiểm tra trên bản desktop đã cài đặt."}
        <br />
        Âm báo phụ thuộc âm lượng / System Sounds. Windows có thể ẩn toast khi
        bật Không làm phiền; popup riêng vẫn được yêu cầu mở.
      </div>
    </section>
  );
}
function ClockIcon() {
  return <Check size={13} />;
}
