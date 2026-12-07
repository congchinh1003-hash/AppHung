import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CalendarDays,
  Check,
  CheckSquare2,
  ExternalLink,
  Link2,
  Mail,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import { dateLabel } from "./model";
import {
  desktopGoogle,
  eventSourceId,
  googleStatus,
  googleSync,
  mailSourceId,
  openGoogleLink,
  safeGoogleLink,
  type GoogleEvent,
  type GoogleMail,
  type GoogleSnapshot,
} from "./google";

interface Props {
  onMapEvents: (events: GoogleEvent[], email: string) => void;
  onMapMail: (mail: GoogleMail, email: string) => void;
  mappedReminderIds: string[];
  mappedTaskIds: string[];
  onMessage: (message: string) => void;
}
export default function GooglePanel({
  onMapEvents,
  onMapMail,
  mappedReminderIds,
  mappedTaskIds,
  onMessage,
}: Props) {
  const [status, setStatus] = useState({ connected: false, email: "" });
  const [snapshot, setSnapshot] = useState<GoogleSnapshot | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<string[]>(["primary"]);
  const [tab, setTab] = useState<"calendar" | "gmail">("calendar");
  const [search, setSearch] = useState("");
  const [loaded, setLoaded] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    googleStatus()
      .then((s) => {
        if (mounted.current) setStatus(s);
      })
      .catch((e) => {
        if (mounted.current) setError(String(e));
      })
      .finally(() => {
        if (mounted.current) setLoaded(true);
      });
    return () => {
      mounted.current = false;
    };
  }, []);
  async function sync(ids = selected) {
    setBusy("sync");
    setError("");
    try {
      const next = await googleSync(ids);
      if (mounted.current) {
        setSnapshot(next);
        setStatus({ connected: true, email: next.email });
      }
    } catch (e) {
      if (mounted.current) setError(String(e));
    } finally {
      if (mounted.current) setBusy("");
    }
  }
  const matches = (...text: string[]) =>
    text
      .join(" ")
      .toLocaleLowerCase("vi")
      .includes(search.toLocaleLowerCase("vi"));
  const events =
    snapshot?.events.filter((e) =>
      matches(e.summary, e.calendarName, e.location),
    ) || [];
  const messages =
    snapshot?.messages.filter((m) => matches(m.subject, m.from, m.snippet)) ||
    [];

  return (
    <div
      className="google-page"
      onClickCapture={(event) => {
        if (!desktopGoogle() || !(event.target instanceof Element)) return;
        const link = event.target.closest<HTMLAnchorElement>("a[href]");
        if (link) {
          event.preventDefault();
          void openGoogleLink(link.href).catch((e) => setError(String(e)));
        }
      }}
    >
      <section className="panel google-account">
        <div className="google-symbol">G</div>
        <div className="google-account-text">
          <h2>Google Workspace</h2>
          <p>
            {status.connected
              ? status.email
              : "Lịch hẹn, email và công việc trong cùng một không gian."}
          </p>
        </div>
        <span
          className={`connection-badge ${status.connected ? "connected" : ""}`}
        >
          <i />
          {!loaded
            ? "Đang kiểm tra…"
            : status.connected
              ? "Đã kết nối"
              : "Chưa kết nối"}
        </span>
      </section>
      {error && (
        <div className="google-error" role="alert">
          <AlertCircle size={19} />
          <span>{error}</span>
          <button
            className="icon-btn"
            aria-label="Ẩn lỗi Google"
            onClick={() => setError("")}
          >
            <X size={16} />
          </button>
        </div>
      )}
      {!desktopGoogle() && (
        <div className="info-card preview-google">
          <MonitorIcon />
          <div>
            <strong>Kết nối Google trên bản desktop</strong>
            <p>
              Bản xem thử trình duyệt hiển thị cấu hình và cách sử dụng. Đăng
              nhập Google và truy cập tài khoản thật hoạt động trong EasyNote
              desktop.
            </p>
          </div>
        </div>
      )}
      {status.connected && (
        <>
          <section className="panel google-sync-panel">
            <div>
              <h2>Lịch và hộp thư của bạn</h2>
              <p>
                {snapshot
                  ? `Lấy dữ liệu lúc ${new Date(snapshot.syncedAt).toLocaleString("vi-VN")}`
                  : "Bấm Lấy dữ liệu để tải các lịch của bạn, sự kiện 90 ngày tới và 10 email mới nhất trong hộp thư."}
              </p>
            </div>
            <button
              className="btn primary"
              disabled={!!busy}
              onClick={() => sync()}
            >
              <RefreshCw size={16} className={busy === "sync" ? "spin" : ""} />
              {busy === "sync" ? "Đang lấy dữ liệu…" : "Lấy dữ liệu Google"}
            </button>
          </section>
          {!!snapshot?.warnings.length && (
            <div className="google-error" role="alert">
              <AlertCircle size={19} />
              <div>
                {snapshot.warnings.map((w, i) => (
                  <p key={i}>{w}</p>
                ))}
              </div>
            </div>
          )}
          {snapshot && (
            <>
              <div className="google-tabs-toolbar">
                <div className="tabs">
                  <button
                    className={tab === "calendar" ? "selected" : ""}
                    onClick={() => setTab("calendar")}
                  >
                    <CalendarDays size={16} />
                    Google Calendar <b>{snapshot.events.length}</b>
                  </button>
                  <button
                    className={tab === "gmail" ? "selected" : ""}
                    onClick={() => setTab("gmail")}
                  >
                    <Mail size={16} />
                    Gmail <b>{snapshot.messages.length}</b>
                  </button>
                </div>
                <label className="search-field">
                  <input
                    aria-label="Tìm trong dữ liệu Google"
                    placeholder="Tìm trong dữ liệu vừa lấy…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </label>
              </div>
              {tab === "calendar" ? (
                <div className="google-calendar-layout">
                  <aside className="panel calendar-picker">
                    <h3>Lịch của tôi</h3>
                    {snapshot.calendars.map((c) => (
                      <label key={c.id}>
                        <input
                          type="checkbox"
                          checked={
                            selected.includes(c.id) ||
                            (!!c.primary && selected.includes("primary"))
                          }
                          onChange={(e) =>
                            setSelected((current) => {
                              const without = current.filter(
                                (id) =>
                                  id !== c.id &&
                                  !(c.primary && id === "primary"),
                              );
                              return e.target.checked
                                ? [...without, c.id]
                                : without;
                            })
                          }
                        />
                        <i
                          style={{
                            background: /^#[0-9a-f]{6}$/i.test(
                              c.backgroundColor || "",
                            )
                              ? c.backgroundColor
                              : "#629d8d",
                          }}
                        />
                        <span>{c.summary}</span>
                      </label>
                    ))}
                    <button
                      className="btn"
                      disabled={!!busy}
                      onClick={() => sync()}
                    >
                      <RefreshCw size={14} />
                      Áp dụng lịch đã chọn
                    </button>
                    <p>
                      Chọn lịch rồi bấm Áp dụng để tải lại. Danh sách hiển thị
                      tối đa 500 sự kiện mỗi lịch trong 90 ngày tới.
                    </p>
                  </aside>
                  <section className="panel google-events">
                    <div className="section-heading">
                      <div>
                        <h2>Sự kiện sắp tới</h2>
                        <p>Nhập sự kiện thành lịch nhắc trong EasyNote</p>
                      </div>
                      <button
                        className="btn"
                        disabled={!events.length || !!busy}
                        onClick={() => onMapEvents(events, snapshot.email)}
                      >
                        <CalendarDays size={15} />
                        Nhập {events.length} sự kiện
                      </button>
                    </div>
                    {events.map((e) => (
                      <article
                        className="google-event"
                        key={`${e.calendarId}:${e.id}`}
                      >
                        <div className="google-event-date">
                          <CalendarDays size={18} />
                          <strong>{dateLabel(e.start)}</strong>
                        </div>
                        <div className="google-item-content">
                          <h3>{e.summary}</h3>
                          <p>
                            {e.start.length === 10
                              ? "Cả ngày"
                              : new Date(e.start).toLocaleTimeString("vi-VN", {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}{" "}
                            · {e.calendarName}
                            {e.location ? ` · ${e.location}` : ""}
                          </p>
                          {safeGoogleLink(e.link, "calendar") && (
                            <a
                              href={safeGoogleLink(e.link, "calendar")}
                              target="_blank"
                              rel="noreferrer"
                              className="text-btn"
                            >
                              Mở trong Google Calendar
                              <ExternalLink size={12} />
                            </a>
                          )}
                        </div>
                        <button
                          className="btn"
                          onClick={() => onMapEvents([e], snapshot.email)}
                        >
                          {mappedReminderIds.includes(
                            eventSourceId(e, snapshot.email),
                          ) ? (
                            <Check size={15} />
                          ) : (
                            <CalendarDays size={15} />
                          )}{" "}
                          {mappedReminderIds.includes(
                            eventSourceId(e, snapshot.email),
                          )
                            ? "Cập nhật lịch nhắc"
                            : "Tạo lịch nhắc"}
                        </button>
                      </article>
                    ))}
                    {!events.length && (
                      <div className="quiet-empty">
                        <CalendarDays size={30} />
                        <p>Không có sự kiện phù hợp trong các lịch đã lấy.</p>
                      </div>
                    )}
                  </section>
                </div>
              ) : (
                <section className="panel google-inbox">
                  <div className="section-heading">
                    <div>
                      <h2>Hộp thư Gmail</h2>
                      <p>
                        10 email mới nhất trong hộp thư · Chọn email để tạo công
                        việc
                      </p>
                    </div>
                    <Mail size={20} />
                  </div>
                  {messages.map((m) => (
                    <article
                      className={`google-mail ${m.unread ? "unread" : ""}`}
                      key={m.id}
                    >
                      <span className="mail-icon">
                        <Mail size={19} />
                      </span>
                      <div className="google-item-content">
                        <div className="row">
                          <h3>{m.subject || "(Không có tiêu đề)"}</h3>
                          <small>{m.date ? dateLabel(m.date) : ""}</small>
                        </div>
                        <span className="mail-from">{m.from}</span>
                        <p>{m.snippet}</p>
                        <div className="mail-actions">
                          <a
                            className="text-btn"
                            href={`https://mail.google.com/mail/u/${encodeURIComponent(snapshot.email)}/#inbox/${encodeURIComponent(m.id)}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Mở trong Gmail
                            <ExternalLink size={12} />
                          </a>
                          <button
                            className="btn"
                            disabled={mappedTaskIds.includes(
                              mailSourceId(m, snapshot.email),
                            )}
                            onClick={() => onMapMail(m, snapshot.email)}
                          >
                            {mappedTaskIds.includes(
                              mailSourceId(m, snapshot.email),
                            ) ? (
                              <Check size={15} />
                            ) : (
                              <CheckSquare2 size={15} />
                            )}{" "}
                            {mappedTaskIds.includes(
                              mailSourceId(m, snapshot.email),
                            )
                              ? "Đã tạo công việc"
                              : "Tạo công việc"}
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                  {!messages.length && (
                    <div className="quiet-empty">
                      <Mail size={30} />
                      <p>Không có email phù hợp trong dữ liệu vừa lấy.</p>
                    </div>
                  )}
                </section>
              )}
              <div className="info-card">
                <ShieldCheck size={19} />
                <div>
                  <strong>Bạn chủ động chọn dữ liệu đưa vào EasyNote</strong>
                  <p>
                    Dữ liệu Google chỉ tải khi bạn bấm Lấy dữ liệu. Các mục đã
                    nhập được lưu cục bộ. Bấm cập nhật lịch nhắc để nhận giờ hẹn
                    mới; thay đổi trong EasyNote không ghi ngược lên Google.
                  </p>
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
function MonitorIcon() {
  return <Link2 size={22} />;
}
