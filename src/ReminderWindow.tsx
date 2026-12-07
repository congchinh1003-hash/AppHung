import { useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import {
  BellRing,
  Check,
  Clock3,
  ExternalLink,
  LoaderCircle,
  Volume2,
  X,
} from "lucide-react";
import {
  openReminderInMain,
  reminderAction,
  useReminderService,
  type ReminderSnapshot,
} from "./reminders";
import { useTheme } from "./theme";
export function ReminderSurface({
  snapshot,
  onHide,
  onOpen,
  error = "",
}: {
  snapshot: ReminderSnapshot;
  onHide: () => void;
  onOpen: (id: string) => void;
  error?: string;
}) {
  const [busy, setBusy] = useState("");
  const [actionError, setActionError] = useState("");
  async function act(key: string, action: "dismiss" | "snooze") {
    setBusy(key);
    setActionError("");
    try {
      await reminderAction(key, action);
    } catch (e) {
      setActionError(String(e));
    } finally {
      setBusy("");
    }
  }
  return (
    <section
      className="reminder-surface"
      aria-label="Cửa sổ nhắc việc EasyNote"
    >
      <header className="reminder-window-heading">
        <span className="reminder-bell">
          <BellRing size={25} />
        </span>
        <div>
          <span className="eyebrow">EASYNOTE · NHẮC VIỆC</span>
          <h1>Đã đến giờ rồi!</h1>
        </div>
        <button
          className="icon-btn"
          aria-label="Ẩn cửa sổ nhắc việc"
          onClick={onHide}
        >
          <X size={19} />
        </button>
      </header>
      <p className="reminder-intro">
        Dành một chút thời gian cho việc quan trọng.
      </p>
      <div className="reminder-alerts">
        {snapshot.pending.map((alert) => (
          <article className="reminder-alert" key={alert.key}>
            <div className="row">
              <span className="reminder-label">
                {alert.isTest ? "THÔNG BÁO THỬ" : "ĐẾN HẠN"}
              </span>
              <span className="reminder-at">
                <Clock3 size={12} />
                {new Date(alert.at).toLocaleString("vi-VN", {
                  day: "2-digit",
                  month: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
            </div>
            <h2>{alert.title}</h2>
            <div className="reminder-alert-actions">
              <button
                className="btn primary"
                disabled={!!busy}
                onClick={() => act(alert.key, "dismiss")}
              >
                {busy === alert.key ? (
                  <LoaderCircle className="spin" size={15} />
                ) : (
                  <Check size={15} />
                )}
                Đã xem
              </button>
              {!alert.isTest && (
                <button
                  className="btn"
                  disabled={!!busy}
                  onClick={() => act(alert.key, "snooze")}
                >
                  <Clock3 size={15} />
                  Nhắc lại 5 phút
                </button>
              )}
            </div>
            {!alert.isTest && (
              <button className="text-btn" onClick={() => onOpen(alert.id)}>
                Mở trong EasyNote
                <ExternalLink size={13} />
              </button>
            )}
          </article>
        ))}
        {!snapshot.pending.length && (
          <div className="quiet-empty">
            <Check size={32} />
            <strong>Bạn đã xem hết nhắc việc</strong>
            <p>Cửa sổ sẽ xuất hiện khi có việc mới đến hạn.</p>
          </div>
        )}
      </div>
      {(error || actionError) && (
        <p className="reminder-error" role="alert">
          {error || actionError}
        </p>
      )}
      {!!snapshot.lastErrors.length && (
        <details className="reminder-diagnostics">
          <summary>Kiểm tra thông báo / âm thanh</summary>
          {snapshot.lastErrors.map((message, i) => (
            <p key={i}>{message}</p>
          ))}
        </details>
      )}
      <footer className="reminder-window-footer">
        <Volume2 size={14} />
        <span>
          {snapshot.settings.sound ? "Âm báo đang bật" : "Âm báo đang tắt"}
          {snapshot.snoozedCount > 0
            ? ` · ${snapshot.snoozedCount} việc đang chờ nhắc lại`
            : ""}
        </span>
      </footer>
    </section>
  );
}
export default function ReminderWindow() {
  useTheme();
  const service = useReminderService();
  return (
    <div className="reminder-native-root">
      <ReminderSurface
        snapshot={service.snapshot}
        error={service.error}
        onHide={() => service.hide().catch(() => {})}
        onOpen={(id) => {
          if (isTauri()) void openReminderInMain(id);
        }}
      />
    </div>
  );
}
