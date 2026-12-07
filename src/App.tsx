import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Bell,
  CalendarDays,
  Check,
  CheckCheck,
  CheckSquare2,
  ChevronLeft,
  ChevronRight,
  Circle,
  CircleCheck,
  ClipboardList,
  Clock3,
  Download,
  FolderKanban,
  LayoutDashboard,
  LayoutGrid,
  List,
  ListTodo,
  LoaderCircle,
  Monitor,
  Moon,
  Sun,
  Link2,
  MoreHorizontal,
  Pin,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  StickyNote,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import {
  dateLabel,
  demoWorkspace,
  emptyWorkspace,
  localDate,
  priorityLabels,
  statusLabels,
  uid,
  validateWorkspace,
  type Checklist,
  type Meeting,
  type Note,
  type Priority,
  type Project,
  type Reminder,
  type Status,
  type Task,
  type Workspace,
} from "./model";
import { loadWorkspace, requestNotifications, saveWorkspace } from "./storage";
import { useTheme, ThemeSelector } from "./theme";
import GooglePanel from "./GooglePanel";
import {
  eventReminderAt,
  eventSourceId,
  mailSourceId,
  type GoogleEvent,
  type GoogleMail,
} from "./google";
import { isTauri } from "@tauri-apps/api/core";
import { useReminderService } from "./reminders";
import { ReminderSurface } from "./ReminderWindow";
import NotificationSettings from "./NotificationSettings";
import TaskChecklist from "./TaskChecklist";
import GoogleSettings from "./GoogleSettings";
import SyncSettings from "./SyncSettings";
import { useDriveSync } from "./useDriveSync";
import { sameWorkspace } from "./sync";

type Page =
  | "dashboard"
  | "tasks"
  | "projects"
  | "notes"
  | "checklists"
  | "calendar"
  | "meetings"
  | "google"
  | "settings";
type Editor =
  | { kind: "task"; value?: Task }
  | { kind: "project"; value?: Project }
  | { kind: "note"; value?: Note }
  | { kind: "checklist"; value?: Checklist }
  | { kind: "meeting"; value?: Meeting }
  | { kind: "reminder"; value?: Reminder };
const navigation = [
  { id: "dashboard", label: "Tổng quan", icon: LayoutDashboard },
  { id: "tasks", label: "Công việc", icon: CheckSquare2 },
  { id: "projects", label: "Dự án", icon: FolderKanban },
  { id: "notes", label: "Ghi chú", icon: StickyNote },
  { id: "checklists", label: "Checklist", icon: ClipboardList },
  { id: "calendar", label: "Lịch & nhắc việc", icon: CalendarDays },
  { id: "meetings", label: "Biên bản họp", icon: Users },
  { id: "google", label: "Google & Gmail", icon: Link2 },
] as const;
const colors = ["#218977", "#8573ce", "#dc9b44", "#5689cc", "#d17788"];
const getError = (error: unknown) =>
  error instanceof Error ? error.message : String(error);
const initials = (name: string) =>
  name
    .split(" ")
    .filter(Boolean)
    .slice(-2)
    .map((s) => s[0])
    .join("")
    .toUpperCase() || "?";
const timeLabel = (s: string) =>
  new Date(s).toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
  });

export default function App() {
  const [theme, setTheme] = useTheme();
  const [data, setData] = useState<Workspace | null>(null);
  const [loadError, setLoadError] = useState("");
  const [page, setPage] = useState<Page>("dashboard");
  const [query, setQuery] = useState("");
  const [editor, setEditor] = useState<Editor | null>(null);
  const [toast, setToast] = useState("");
  const [saveState, setSaveState] = useState("Đã lưu trên máy");
  const [filter, setFilter] = useState("all");
  const [projectFilter, setProjectFilter] = useState("all");
  const [view, setView] = useState<"list" | "board">("list");
  const [selectedDay, setSelectedDay] = useState(localDate());
  const [month, setMonth] = useState(
    new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  );
  const [confirm, setConfirm] = useState<{
    message: string;
    action: () => void;
  } | null>(null);
  const [clock, setClock] = useState(new Date());
  const dataRef = useRef(data);
  dataRef.current = data;
  const saveQueue = useRef(Promise.resolve());
  const revision = useRef(0);
  const importRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const today = localDate(clock);
  const driveSync = useDriveSync(data, !!editor || !!confirm || saveState !== "Đã lưu trên máy", () => dataRef.current,
    async (next,expected) => {
      const expectedRevision = revision.current;
      if (!dataRef.current || !sameWorkspace(dataRef.current,expected)) return false;
      let applied = false;
      saveQueue.current = saveQueue.current.catch(() => {}).then(async () => {
        if (revision.current !== expectedRevision) return;
        await saveWorkspace(next);
        if (revision.current !== expectedRevision) return;
        dataRef.current = next;
        setData(next);
        setSaveState("Đã lưu trên máy");
        applied = true;
      });
      await saveQueue.current;
      return applied;
    });
  const reminderService = useReminderService(
    data ? [...data.reminders, ...data.tasks.filter(t => t.remindAt).map(t => ({ id: `task:${t.id}`, title: t.title, at: t.remindAt!, done: t.status === "done" }))] : undefined,
    (alert) => setToast(`Đến giờ: ${alert.title}`),
    (id) => {
      if (id.startsWith("task:")) {
        const task = dataRef.current?.tasks.find(t => `task:${t.id}` === id);
        if (task) { setPage("tasks"); setEditor({ kind: "task", value: task }); }
        return;
      }
      const reminder = dataRef.current?.reminders.find((r) => r.id === id);
      if (reminder) {
        setSelectedDay(reminder.at.slice(0, 10));
        const date = new Date(reminder.at);
        setMonth(new Date(date.getFullYear(), date.getMonth(), 1));
      }
      setPage("calendar");
    },
  );
  useEffect(() => {
    loadWorkspace()
      .then(setData)
      .catch((e) => setLoadError(getError(e)));
  }, []);
  useEffect(() => {
    const timer = setInterval(() => setClock(new Date()), 15000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 5000);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    if (!editor && !confirm) return;
    const previous = document.activeElement as HTMLElement;
    const timer = setTimeout(
      () =>
        dialogRef.current
          ?.querySelector<HTMLElement>("input, textarea, button")
          ?.focus(),
      0,
    );
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setEditor(null);
        setConfirm(null);
      }
      if (e.key === "Tab") {
        const elements = dialogRef.current?.querySelectorAll<HTMLElement>(
          'button, input, textarea, select, [tabindex="0"]',
        );
        if (!elements?.length) return;
        const first = elements[0],
          last = elements[elements.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", handler);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", handler);
      previous?.focus();
    };
  }, [editor, confirm]);

  function update(change: (current: Workspace) => Workspace) {
    const current = dataRef.current;
    if (!current) return;
    const next = change(current);
    dataRef.current = next;
    setData(next);
    driveSync.markPending();
    const id = ++revision.current;
    setSaveState("Đang lưu…");
    saveQueue.current = saveQueue.current
      .catch(() => {})
      .then(() => saveWorkspace(next))
      .then(() => {
        if (id === revision.current) setSaveState("Đã lưu trên máy");
      })
      .catch((e) => {
        setSaveState("Lưu thất bại");
        setToast(`Không lưu được: ${getError(e)}. Hãy xuất bản sao lưu.`);
      });
  }
  const go = (target: Page) => {
    setPage(target);
    setQuery("");
    setFilter("all");
    setProjectFilter("all");
  };
  const match = (...values: string[]) =>
    values
      .join(" ")
      .toLocaleLowerCase("vi")
      .includes(query.toLocaleLowerCase("vi"));
  const askDelete = (
    collection:
      "tasks" | "notes" | "projects" | "checklists" | "meetings" | "reminders",
    id: string,
  ) =>
    setConfirm({
      message:
        collection === "projects"
          ? "Xóa dự án này? Các công việc sẽ được giữ lại và bỏ liên kết dự án."
          : "Xóa mục này? Bạn có thể xuất sao lưu trước khi xóa.",
      action: () =>
        update((w) => ({
          ...w,
          [collection]: w[collection].filter((i) => i.id !== id),
          ...(collection === "projects"
            ? {
                tasks: w.tasks.map((t) =>
                  t.projectId === id ? { ...t, projectId: "" } : t,
                ),
              }
            : {}),
        })),
    });
  function exportData() {
    const a = document.createElement("a");
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(dataRef.current, null, 2)], {
        type: "application/json",
      }),
    );
    a.href = url;
    a.download = `easynote-${localDate()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setToast("Đã xuất bản sao lưu JSON");
  }
  async function importData(file?: File) {
    if (!file) return;
    try {
      if (file.size > 20 * 1024 * 1024)
        throw new Error("Tệp vượt quá giới hạn 20 MB");
      const incoming: unknown = JSON.parse(await file.text());
      if (!validateWorkspace(incoming))
        throw new Error("Tệp sao lưu không hợp lệ hoặc không tương thích");
      setConfirm({
        message:
          "Thay thế toàn bộ dữ liệu hiện tại bằng bản sao lưu này? Hãy xuất dữ liệu hiện tại nếu cần giữ lại.",
        action: () => {
          update(() => incoming);
          setToast("Đã khôi phục bản sao lưu");
        },
      });
    } catch (e) {
      setToast(getError(e));
    }
    if (importRef.current) importRef.current.value = "";
  }
  function saveEditor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || !data) return;
    const form = new FormData(event.currentTarget);
    const str = (key: string) => String(form.get(key) || "").trim();
    const id = editor.value?.id || uid();
    const put = <T extends { id: string }>(items: T[], value: T) =>
      items.some((i) => i.id === id)
        ? items.map((i) => (i.id === id ? value : i))
        : [...items, value];
    if (!str("title")) {
      setToast("Vui lòng nhập tiêu đề");
      return;
    }
    switch (editor.kind) {
      case "task":
        update((w) => ({
          ...w,
          tasks: put(w.tasks, {
            id,
            title: str("title"),
            description: str("description"),
            projectId: str("projectId"),
            status: str("status") as Status,
            priority: str("priority") as Priority,
            assignee: str("assignee"),
            due: str("due"),
            remindAt: str("remindAt"),
            items: JSON.parse(str("taskItems") || "[]"),
          }),
        }));
        break;
      case "project":
        update((w) => ({
          ...w,
          projects: put(w.projects, {
            id,
            name: str("title"),
            description: str("description"),
            color: str("color"),
            deadline: str("deadline"),
          }),
        }));
        break;
      case "note":
        update((w) => ({
          ...w,
          notes: put(w.notes, {
            id,
            title: str("title"),
            content: str("content"),
            tag: str("tag"),
            pinned: form.has("pinned"),
            updatedAt: new Date().toISOString(),
          }),
        }));
        break;
      case "checklist": {
        const previousItems = editor.value?.items || [];
        const lines = str("items")
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean);
        if (!lines.length) {
          setToast("Vui lòng thêm ít nhất một mục vào checklist");
          return;
        }
        const used = new Set<string>();
        const items = lines.map((text) => {
          const previous = previousItems.find(
            (i) => i.text === text && !used.has(i.id),
          );
          if (previous) used.add(previous.id);
          return previous || { id: uid(), text, done: false };
        });
        update((w) => ({
          ...w,
          checklists: put(w.checklists, { id, title: str("title"), items }),
        }));
        break;
      }
      case "meeting":
        update((w) => ({
          ...w,
          meetings: put(w.meetings, {
            id,
            title: str("title"),
            date: str("date"),
            attendees: str("attendees"),
            agenda: str("agenda"),
            decisions: str("decisions"),
            actions: str("actions"),
          }),
        }));
        break;
      case "reminder": {
        const at = str("at");
        if (!Number.isFinite(Date.parse(at))) {
          setToast("Thời gian nhắc không hợp lệ");
          return;
        }
        update((w) => ({
          ...w,
          reminders: put(w.reminders, {
            id,
            title: str("title"),
            at,
            done: editor.value?.at === at ? editor.value.done : false,
          }),
        }));
        break;
      }
    }
    setEditor(null);
    setToast(editor.value ? "Đã cập nhật" : "Đã thêm mới");
  }

  if (!data)
    return (
      <div className="loading">
        <div className="brand-icon">
          <Monitor size={27} />
        </div>
        <h2>EasyNote</h2>
        {loadError ? (
          <>
            <p role="alert">Không mở được dữ liệu: {loadError}</p>
            <p>
              Dữ liệu gốc được giữ nguyên. Kiểm tra workspace.json trong thư mục
              dữ liệu ứng dụng.
            </p>
            <button className="btn" onClick={() => window.location.reload()}>
              Thử lại
            </button>
          </>
        ) : (
          <>
            <LoaderCircle className="spin" />
            <p>Đang mở không gian làm việc…</p>
          </>
        )}
      </div>
    );
  const openTasks = data.tasks.filter((t) => t.status !== "done");
  const completed = data.tasks.filter((t) => t.status === "done").length;
  const overdue = openTasks.filter((t) => t.due && t.due < today);
  const todayTasks = openTasks.filter((t) => t.due === today);
  const completion = data.tasks.length
    ? Math.round((completed / data.tasks.length) * 100)
    : 0;
  const projectOf = (id: string) => data.projects.find((p) => p.id === id);
  const filteredTasks = data.tasks.filter(
    (t) =>
      match(
        t.title,
        t.description,
        t.assignee,
        projectOf(t.projectId)?.name || "",
      ) &&
      (filter === "all" ||
        (filter === "overdue" &&
          t.status !== "done" &&
          !!t.due &&
          t.due < today) ||
        (filter === "today" && t.due === today) ||
        t.status === filter) &&
      (projectFilter === "all" || t.projectId === projectFilter),
  );
  const upcoming = data.reminders
    .filter((r) => !r.done)
    .sort((a, b) => a.at.localeCompare(b.at));
  const addForPage = () =>
    setEditor({
      kind:
        (
          {
            projects: "project",
            notes: "note",
            checklists: "checklist",
            meetings: "meeting",
            calendar: "reminder",
          } as Record<string, Editor["kind"]>
        )[page] || "task",
    } as Editor);

  const taskRows = (tasks: Task[], compact = false) =>
    tasks.length ? (
      <div className={`task-list ${compact ? "compact" : ""}`}>
        {!compact && (
          <div className="task-table-head">
            <span>Công việc</span>
            <span>Dự án</span>
            <span>Ưu tiên</span>
            <span>Hạn hoàn thành</span>
            <span>Phụ trách</span>
          </div>
        )}
        {tasks.map((task) => (
          <div
            className={`task-row ${task.status === "done" ? "finished" : ""}`}
            key={task.id}
          >
            <button
              className={`task-check ${task.status === "done" ? "checked" : ""}`}
              aria-label={
                task.status === "done"
                  ? `Mở lại ${task.title}`
                  : `Hoàn thành ${task.title}`
              }
              onClick={() =>
                update((w) => ({
                  ...w,
                  tasks: w.tasks.map((t) =>
                    t.id === task.id
                      ? { ...t, status: t.status === "done" ? "todo" : "done" }
                      : t,
                  ),
                }))
              }
            >
              {task.status === "done" && <Check size={13} />}
            </button>
            <button
              className="task-title"
              onClick={() => setEditor({ kind: "task", value: task })}
            >
              <strong>{task.title}</strong>
              {!!task.items?.length && <small>Checklist {task.items.filter(i => i.done).length}/{task.items.length}</small>}
              {task.remindAt && <small>Nhắc {new Date(task.remindAt).toLocaleString("vi-VN", {day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})}</small>}
              {compact && (
                <span>
                  <i
                    style={{
                      background: projectOf(task.projectId)?.color || "#a9b4b1",
                    }}
                  />
                  {projectOf(task.projectId)?.name || "Chưa có dự án"}
                </span>
              )}
            </button>
            {!compact && (
              <span className="project-tag">
                <i
                  style={{
                    background: projectOf(task.projectId)?.color || "#a9b4b1",
                  }}
                />
                {projectOf(task.projectId)?.name || "—"}
              </span>
            )}
            <span className={`priority ${task.priority}`}>
              <i />
              {priorityLabels[task.priority]}
            </span>
            <span
              className={`due ${task.due && task.due < today && task.status !== "done" ? "late" : ""}`}
            >
              <CalendarDays size={13} />
              {task.due === today ? "Hôm nay" : dateLabel(task.due)}
            </span>
            <span
              className="avatar small"
              title={task.assignee || "Chưa phân công"}
            >
              {initials(task.assignee)}
            </span>
          </div>
        ))}
      </div>
    ) : (
      <Empty
        icon={<CheckSquare2 />}
        title="Không có công việc ở đây"
        text="Thêm công việc mới để bắt đầu sắp xếp ngày làm việc."
        onAdd={() => setEditor({ kind: "task" })}
      />
    );

  const calendar = (large = false) => {
    const start =
      (new Date(month.getFullYear(), month.getMonth(), 1).getDay() + 6) % 7;
    const total = new Date(
      month.getFullYear(),
      month.getMonth() + 1,
      0,
    ).getDate();
    return (
      <div className={large ? "calendar large" : "calendar"}>
        <div className="calendar-heading">
          <strong>
            Tháng {month.getMonth() + 1}, {month.getFullYear()}
          </strong>
          <div>
            <button
              className="icon-btn"
              aria-label="Tháng trước"
              onClick={() =>
                setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))
              }
            >
              <ChevronLeft size={16} />
            </button>
            <button
              className="icon-btn"
              aria-label="Tháng sau"
              onClick={() =>
                setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))
              }
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
        <div className="calendar-grid">
          {["T2", "T3", "T4", "T5", "T6", "T7", "CN"].map((d) => (
            <span className="weekday" key={d}>
              {d}
            </span>
          ))}
          {Array.from({ length: start }, (_, i) => (
            <span key={"blank" + i} />
          ))}
          {Array.from({ length: total }, (_, i) => {
            const day = localDate(
              new Date(month.getFullYear(), month.getMonth(), i + 1),
            );
            const count =
              data.tasks.filter((t) => t.due === day).length +
              data.reminders.filter((r) => r.at.startsWith(day) && !r.done)
                .length +
              data.meetings.filter((m) => m.date === day).length;
            return (
              <button
                key={day}
                className={`day ${day === today ? "is-today" : ""} ${day === selectedDay ? "selected" : ""}`}
                onClick={() => {
                  setSelectedDay(day);
                  if (!large) go("calendar");
                }}
              >
                <span>{i + 1}</span>
                {count > 0 && <i />}
                {large && count > 0 && <small>{count} mục</small>}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button className="brand" onClick={() => go("dashboard")}>
          <span className="brand-icon">
            <Monitor size={23} />
          </span>
          <span>
            Easy<span className="brand-pm">Note</span>
            <small>WORKSPACE</small>
          </span>
        </button>
        <div className="workspace-badge">
          <span className="store-icon">
            <Monitor size={18} />
          </span>
          <div>
            <strong>{data.storeName}</strong>
            <small>Không gian quản lý</small>
          </div>
          <span className="online-dot" />
        </div>
        <p className="nav-label">KHÔNG GIAN LÀM VIỆC</p>
        <nav>
          {navigation.map((item) => (
            <button
              key={item.id}
              aria-label={item.label}
              aria-current={page === item.id ? "page" : undefined}
              className={`nav-item ${page === item.id ? "active" : ""}`}
              onClick={() => go(item.id)}
            >
              <item.icon size={19} />
              <span>{item.label}</span>
              {item.id === "tasks" && openTasks.length > 0 && (
                <b>{openTasks.length}</b>
              )}
            </button>
          ))}
        </nav>
        <div className="nav-section">
          <div className="nav-label row">
            DỰ ÁN CỦA BẠN
            <button
              className="icon-btn"
              aria-label="Thêm dự án"
              onClick={() => setEditor({ kind: "project" })}
            >
              <Plus size={15} />
            </button>
          </div>
          {data.projects.slice(0, 4).map((p) => (
            <button
              className="project-nav"
              key={p.id}
              onClick={() => {
                go("tasks");
                setProjectFilter(p.id);
              }}
            >
              <i style={{ background: p.color }} />
              <span>{p.name}</span>
            </button>
          ))}
          {!data.projects.length && (
            <button
              className="text-btn project-nav"
              onClick={() => setEditor({ kind: "project" })}
            >
              + Tạo dự án đầu tiên
            </button>
          )}
        </div>
        <div className="sidebar-bottom">
          <div className="local-card">
            <ShieldCheck size={20} />
            <div>
              <strong>Dữ liệu của bạn</strong>
              <span>Lưu máy · Đồng bộ Google Drive</span>
            </div>
          </div>
          <button
            className={`nav-item ${page === "settings" ? "active" : ""}`}
            onClick={() => go("settings")}
          >
            <Settings2 size={19} />
            Cài đặt & sao lưu
          </button>
          <div className="profile">
            <span className="avatar">{initials(data.owner)}</span>
            <div>
              <strong>{data.owner}</strong>
              <small>Quản lý cửa hàng</small>
            </div>
            <span className="profile-dot" />
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            Không gian làm việc
            <ChevronRight size={14} />
            <strong>
              {navigation.find((n) => n.id === page)?.label || "Cài đặt"}
            </strong>
          </div>
          <div className="top-actions">
            <span className="save-indicator">
              <i className={saveState === "Lưu thất bại" ? "error-dot" : ""} />
              {saveState}
            </span>
            {isTauri() && <button className={`sync-badge ${driveSync.status.phase}`} title={driveSync.status.message} onClick={() => go("settings")}>
              <span/>{driveSync.status.phase === "conflict" ? "Xung đột đồng bộ" : driveSync.status.phase === "synced" ? "Đã đồng bộ Drive" : driveSync.status.phase === "syncing" ? "Đang đồng bộ…" : "Chưa đồng bộ Drive"}
            </button>}
            <button
              className="icon-btn notification-button"
              aria-label="Mở nhắc việc"
              onClick={() =>
                reminderService.snapshot.pending.length
                  ? reminderService.show().catch((e) => setToast(String(e)))
                  : go("calendar")
              }
            >
              <Bell size={20} />
              {(upcoming.length > 0 ||
                reminderService.snapshot.pending.length > 0) && <i />}
            </button>
            <span className="avatar top-avatar">{initials(data.owner)}</span>
          </div>
        </header>
        <main>
          <div className="page-heading">
            <div>
              <div className="eyebrow">
                {page === "dashboard"
                  ? "MỖI NGÀY MỘT BƯỚC TIẾN"
                  : "EASYNOTE / WORKSPACE"}
              </div>
              <h1>
                {page === "dashboard"
                  ? `Chào ${data.owner}, một ngày hiệu quả!`
                  : navigation.find((n) => n.id === page)?.label ||
                    "Cài đặt & sao lưu"}
                {page === "dashboard" && (
                  <span className="greeting-spark">✦</span>
                )}
              </h1>
              <p>
                {
                  (
                    {
                      dashboard:
                        "Mọi việc trong tầm tay. Cùng giữ cửa hàng vận hành thật tốt.",
                      tasks: "Rõ việc, đúng người, đúng tiến độ.",
                      projects:
                        "Từ kế hoạch nhỏ đến những thay đổi lớn cho cửa hàng.",
                      notes:
                        "Giữ lại ý tưởng hay, thông tin quan trọng và những điều cần nhớ.",
                      checklists:
                        "Chuẩn hóa quy trình. Không bỏ sót những việc nhỏ.",
                      calendar:
                        "Chủ động thời gian, sẵn sàng cho công việc phía trước.",
                      meetings:
                        "Ghi lại trao đổi, quyết định và việc cần làm sau mỗi cuộc họp.",
                      settings:
                        "Cá nhân hóa không gian làm việc và bảo vệ dữ liệu của bạn.",
                      google:
                        "Kết nối lịch hẹn và email với kế hoạch làm việc của bạn.",
                    } as Record<Page, string>
                  )[page]
                }
              </p>
            </div>
            <div className="heading-actions">
              {page === "dashboard" && (
                <span className="date-chip">
                  <CalendarDays size={15} />
                  {clock.toLocaleDateString("vi-VN", {
                    weekday: "short",
                    day: "2-digit",
                    month: "2-digit",
                    year: "numeric",
                  })}
                </span>
              )}
              {page !== "settings" && page !== "google" && (
                <button className="btn primary" onClick={addForPage}>
                  <Plus size={17} />
                  {(
                    {
                      projects: "Tạo dự án",
                      notes: "Thêm ghi chú",
                      checklists: "Tạo checklist",
                      meetings: "Tạo biên bản",
                      calendar: "Thêm lịch nhắc",
                    } as Record<string, string>
                  )[page] || "Thêm công việc"}
                </button>
              )}
            </div>
          </div>

          {page === "dashboard" && (
            <>
              {!data.tasks.length && !data.projects.length && (
                <div className="welcome-strip">
                  <Sparkles size={21} />
                  <div>
                    <strong>Chào mừng đến không gian làm việc của bạn</strong>
                    <span>
                      Bắt đầu với một công việc, hoặc khám phá bằng dữ liệu minh
                      họa.
                    </span>
                  </div>
                  <button
                    className="btn"
                    onClick={() =>
                      setConfirm({
                        message:
                          "Nạp dữ liệu minh họa? Dữ liệu hiện tại sẽ được thay thế. Bạn có thể xuất sao lưu ở Cài đặt.",
                        action: () => update(() => demoWorkspace()),
                      })
                    }
                  >
                    Xem minh họa
                    <ArrowUpRight size={15} />
                  </button>
                </div>
              )}
              <div className="stat-grid">
                <Stat
                  icon={<ListTodo size={21} />}
                  label="Tổng công việc"
                  value={data.tasks.length}
                  footer={`${openTasks.length} công việc đang mở`}
                  color="green"
                />
                <Stat
                  icon={<Clock3 size={21} />}
                  label="Cần làm hôm nay"
                  value={todayTasks.length}
                  footer="Tập trung cho ngày hôm nay"
                  color="amber"
                />
                <Stat
                  icon={<CircleCheck size={21} />}
                  label="Đã hoàn thành"
                  value={completed}
                  footer={`${completion}% tổng số công việc`}
                  color="blue"
                />
                <Stat
                  icon={<Activity size={21} />}
                  label="Công việc quá hạn"
                  value={overdue.length}
                  footer={
                    overdue.length
                      ? "Cần được ưu tiên xử lý"
                      : "Tiến độ đang trong tầm kiểm soát"
                  }
                  color="rose"
                />
              </div>
              <div className="dashboard-columns">
                <div className="dashboard-main">
                  <section className="panel">
                    <div className="section-heading">
                      <div>
                        <h2>
                          Công việc cần chú ý{" "}
                          <span className="count">{openTasks.length}</span>
                        </h2>
                        <p>Ưu tiên những điều quan trọng nhất</p>
                      </div>
                      <button className="text-btn" onClick={() => go("tasks")}>
                        Xem tất cả
                        <ArrowRight size={15} />
                      </button>
                    </div>
                    <div className="tabs">
                      <button
                        className={filter === "all" ? "selected" : ""}
                        onClick={() => setFilter("all")}
                      >
                        Sắp đến hạn
                      </button>
                      <button
                        className={filter === "today" ? "selected" : ""}
                        onClick={() => setFilter("today")}
                      >
                        Hôm nay <b>{todayTasks.length}</b>
                      </button>
                      <button
                        className={filter === "overdue" ? "selected" : ""}
                        onClick={() => setFilter("overdue")}
                      >
                        Quá hạn {overdue.length > 0 && <b>{overdue.length}</b>}
                      </button>
                    </div>
                    {taskRows(
                      (filter === "today"
                        ? todayTasks
                        : filter === "overdue"
                          ? overdue
                          : [...openTasks].sort((a, b) =>
                              (a.due || "9999").localeCompare(b.due || "9999"),
                            )
                      ).slice(0, 5),
                      true,
                    )}
                    <button
                      className="add-line"
                      onClick={() => setEditor({ kind: "task" })}
                    >
                      <Plus size={16} />
                      Thêm một công việc mới
                    </button>
                  </section>
                  <section>
                    <div className="section-heading outside">
                      <h2>Dự án đang triển khai</h2>
                      <button
                        className="text-btn"
                        onClick={() => go("projects")}
                      >
                        Tất cả dự án
                        <ArrowRight size={15} />
                      </button>
                    </div>
                    <div className="project-grid dashboard-projects">
                      {data.projects.slice(0, 3).map((p) => (
                        <ProjectCard
                          key={p.id}
                          project={p}
                          tasks={data.tasks.filter((t) => t.projectId === p.id)}
                          onClick={() => {
                            go("tasks");
                            setProjectFilter(p.id);
                          }}
                        />
                      ))}
                      {!data.projects.length && (
                        <button
                          className="create-card"
                          onClick={() => setEditor({ kind: "project" })}
                        >
                          <FolderKanban />
                          <strong>Dự án đầu tiên của bạn</strong>
                          <span>Gom công việc theo mục tiêu</span>
                          <Plus size={20} />
                        </button>
                      )}
                    </div>
                  </section>
                  <section>
                    <div className="section-heading outside">
                      <h2>
                        <StickyNote size={18} />
                        Ghi chú nhanh
                      </h2>
                      <button className="text-btn" onClick={() => go("notes")}>
                        Mở sổ ghi chú
                        <ArrowRight size={15} />
                      </button>
                    </div>
                    <div className="quick-notes">
                      {[...data.notes]
                        .sort(
                          (a, b) =>
                            Number(b.pinned) - Number(a.pinned) ||
                            b.updatedAt.localeCompare(a.updatedAt),
                        )
                        .slice(0, 2)
                        .map((n, i) => (
                          <button
                            key={n.id}
                            className={`quick-note tone-${i}`}
                            onClick={() =>
                              setEditor({ kind: "note", value: n })
                            }
                          >
                            <div>
                              <span className="note-tag">
                                {n.tag || "Ghi chú"}
                              </span>
                              {n.pinned && <Pin size={14} />}
                            </div>
                            <h3>{n.title}</h3>
                            <p>{n.content}</p>
                            <span className="note-date">
                              Cập nhật {dateLabel(n.updatedAt)}
                            </span>
                          </button>
                        ))}
                      {!data.notes.length && (
                        <button
                          className="create-card note-create"
                          onClick={() => setEditor({ kind: "note" })}
                        >
                          <Plus />
                          <span>Ghi lại ý tưởng đầu tiên</span>
                        </button>
                      )}
                    </div>
                  </section>
                </div>
                <aside className="dashboard-aside">
                  <section className="panel calendar-panel">
                    {calendar()}
                  </section>
                  <section className="panel agenda-panel">
                    <div className="section-heading">
                      <h2>
                        <span className="heading-dot" />
                        Lịch nhắc sắp tới
                      </h2>
                      <button
                        className="icon-btn"
                        aria-label="Thêm lịch nhắc"
                        onClick={() => setEditor({ kind: "reminder" })}
                      >
                        <Plus size={17} />
                      </button>
                    </div>
                    {upcoming.slice(0, 4).map((r) => (
                      <button
                        className="agenda-item"
                        key={r.id}
                        onClick={() =>
                          setEditor({ kind: "reminder", value: r })
                        }
                      >
                        <span className="agenda-time">
                          {timeLabel(r.at)}
                          <small>{dateLabel(r.at)}</small>
                        </span>
                        <span>
                          <strong>{r.title}</strong>
                          <small>
                            {new Date(r.at) < clock
                              ? "Kiểm tra lịch nhắc"
                              : "Nhắc việc"}
                          </small>
                        </span>
                      </button>
                    ))}
                    {!upcoming.length && (
                      <div className="quiet-empty">
                        <CalendarDays size={28} />
                        <strong>Lịch nhắc đang trống</strong>
                        <p>Đặt lịch cho việc bạn muốn nhớ.</p>
                        <button
                          className="text-btn"
                          onClick={() => setEditor({ kind: "reminder" })}
                        >
                          Tạo lịch nhắc
                          <Plus size={14} />
                        </button>
                      </div>
                    )}
                  </section>
                  <section className="focus-card">
                    <span className="focus-icon">
                      <Sparkles size={21} />
                    </span>
                    <span className="eyebrow">MỘT CHÚT TẬP TRUNG</span>
                    <h3>
                      Việc lớn bắt đầu
                      <br />
                      từ những bước nhỏ.
                    </h3>
                    <p>Chọn một việc quan trọng và hoàn thành nó hôm nay.</p>
                    <button
                      onClick={() => {
                        go("tasks");
                        setFilter("today");
                      }}
                    >
                      Xem việc hôm nay
                      <ArrowUpRight size={16} />
                    </button>
                    <div className="focus-decoration">✳</div>
                  </section>
                </aside>
              </div>
            </>
          )}

          {page !== "dashboard" && page !== "settings" && page !== "google" && (
            <div className="toolbar">
              <label className="search-field">
                <Search size={17} />
                <input
                  placeholder={`Tìm kiếm ${navigation.find((n) => n.id === page)?.label.toLowerCase()}…`}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                {query && (
                  <button
                    className="icon-btn"
                    aria-label="Xóa tìm kiếm"
                    onClick={() => setQuery("")}
                  >
                    <X size={14} />
                  </button>
                )}
              </label>
              {page === "tasks" && (
                <>
                  <select
                    aria-label="Lọc trạng thái"
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                  >
                    <option value="all">Tất cả trạng thái</option>
                    {Object.entries(statusLabels).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                    <option value="today">Hôm nay</option>
                    <option value="overdue">Quá hạn</option>
                  </select>
                  <select
                    aria-label="Lọc dự án"
                    value={projectFilter}
                    onChange={(e) => setProjectFilter(e.target.value)}
                  >
                    <option value="all">Tất cả dự án</option>
                    {data.projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <div className="view-toggle">
                    <button
                      className={view === "list" ? "active" : ""}
                      aria-label="Xem danh sách"
                      onClick={() => setView("list")}
                    >
                      <List size={18} />
                    </button>
                    <button
                      className={view === "board" ? "active" : ""}
                      aria-label="Xem bảng Kanban"
                      onClick={() => setView("board")}
                    >
                      <LayoutGrid size={18} />
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
          {page === "tasks" &&
            (view === "list" ? (
              <section className="panel">{taskRows(filteredTasks)}</section>
            ) : (
              <div className="kanban">
                {(["todo", "doing", "done"] as Status[]).map((status) => (
                  <section className={`kanban-column ${status}`} key={status}>
                    <h3>
                      <i />
                      {statusLabels[status]}
                      <span className="count">
                        {
                          filteredTasks.filter((t) => t.status === status)
                            .length
                        }
                      </span>
                    </h3>
                    {filteredTasks
                      .filter((t) => t.status === status)
                      .map((t) => (
                        <article className="kanban-card" key={t.id}>
                          <button
                            className="card-open"
                            onClick={() =>
                              setEditor({ kind: "task", value: t })
                            }
                          >
                            <span className={`priority ${t.priority}`}>
                              <i />
                              {priorityLabels[t.priority]}
                            </span>
                            <h3>{t.title}</h3>
                            <p>
                              {projectOf(t.projectId)?.name || "Chưa có dự án"}
                            </p>
                          </button>
                          <div className="kanban-footer">
                            <span className="due">
                              <CalendarDays size={13} />
                              {dateLabel(t.due)}
                            </span>
                            <span className="avatar small">
                              {initials(t.assignee)}
                            </span>
                          </div>
                          <select
                            aria-label={`Trạng thái ${t.title}`}
                            value={t.status}
                            onChange={(e) =>
                              update((w) => ({
                                ...w,
                                tasks: w.tasks.map((item) =>
                                  item.id === t.id
                                    ? {
                                        ...item,
                                        status: e.target.value as Status,
                                      }
                                    : item,
                                ),
                              }))
                            }
                          >
                            {Object.entries(statusLabels).map(([k, v]) => (
                              <option value={k} key={k}>
                                {v}
                              </option>
                            ))}
                          </select>
                        </article>
                      ))}
                    <button
                      className="add-line"
                      onClick={() =>
                        setEditor({
                          kind: "task",
                          value: {
                            id: "",
                            title: "",
                            description: "",
                            projectId:
                              projectFilter === "all" ? "" : projectFilter,
                            status,
                            priority: "medium",
                            assignee: "",
                            due: "",
                          },
                        })
                      }
                    >
                      <Plus size={15} />
                      Thêm công việc
                    </button>
                  </section>
                ))}
              </div>
            ))}
          {page === "projects" && (
            <div className="project-grid">
              {data.projects
                .filter((p) => match(p.name, p.description))
                .map((p) => (
                  <div key={p.id} className="project-wrapper">
                    <ProjectCard
                      project={p}
                      tasks={data.tasks.filter((t) => t.projectId === p.id)}
                      onClick={() => {
                        go("tasks");
                        setProjectFilter(p.id);
                      }}
                    />
                    <div className="card-actions">
                      <button
                        className="text-btn"
                        onClick={() => setEditor({ kind: "project", value: p })}
                      >
                        Chỉnh sửa
                      </button>
                      <button
                        className="icon-btn danger"
                        aria-label={`Xóa ${p.name}`}
                        onClick={() => askDelete("projects", p.id)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                ))}
              <button
                className="create-card"
                onClick={() => setEditor({ kind: "project" })}
              >
                <Plus />
                <strong>Tạo dự án mới</strong>
                <span>Một mục tiêu, một kế hoạch rõ ràng</span>
              </button>
            </div>
          )}
          {page === "notes" && (
            <div className="notes-grid">
              {data.notes
                .filter((n) => match(n.title, n.content, n.tag))
                .sort(
                  (a, b) =>
                    Number(b.pinned) - Number(a.pinned) ||
                    b.updatedAt.localeCompare(a.updatedAt),
                )
                .map((n, i) => (
                  <article key={n.id} className={`note-card tone-${i % 3}`}>
                    <div className="row">
                      <span className="note-tag">{n.tag || "Ghi chú"}</span>
                      <div>
                        <button
                          className={`icon-btn ${n.pinned ? "pinned" : ""}`}
                          aria-label={n.pinned ? "Bỏ ghim" : "Ghim ghi chú"}
                          onClick={() =>
                            update((w) => ({
                              ...w,
                              notes: w.notes.map((note) =>
                                note.id === n.id
                                  ? { ...note, pinned: !note.pinned }
                                  : note,
                              ),
                            }))
                          }
                        >
                          <Pin size={15} />
                        </button>
                        <button
                          className="icon-btn danger"
                          aria-label={`Xóa ${n.title}`}
                          onClick={() => askDelete("notes", n.id)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                    <button
                      className="card-open"
                      onClick={() => setEditor({ kind: "note", value: n })}
                    >
                      <h3>{n.title}</h3>
                      <p>{n.content || "Chưa có nội dung"}</p>
                    </button>
                    <span className="note-date">
                      Cập nhật {dateLabel(n.updatedAt)}
                    </span>
                  </article>
                ))}
              {!data.notes.filter((n) => match(n.title, n.content, n.tag))
                .length && (
                <Empty
                  icon={<StickyNote />}
                  title="Một nơi cho mọi ý tưởng"
                  text="Ghi chú quy trình, thông tin khách hàng hoặc ý tưởng mới."
                  onAdd={() => setEditor({ kind: "note" })}
                />
              )}
            </div>
          )}
          {page === "checklists" && (
            <div className="checklists-grid">
              {data.checklists
                .filter((c) => match(c.title, ...c.items.map((i) => i.text)))
                .map((c) => {
                  const done = c.items.filter((i) => i.done).length;
                  return (
                    <section className="panel checklist-panel" key={c.id}>
                      <div className="section-heading">
                        <div>
                          <h2>{c.title}</h2>
                          <p>
                            {done}/{c.items.length} mục hoàn thành
                          </p>
                        </div>
                        <div className="row">
                          <button
                            className="icon-btn"
                            aria-label={`Sửa ${c.title}`}
                            onClick={() =>
                              setEditor({ kind: "checklist", value: c })
                            }
                          >
                            <MoreHorizontal size={19} />
                          </button>
                          <button
                            className="icon-btn danger"
                            aria-label={`Xóa ${c.title}`}
                            onClick={() => askDelete("checklists", c.id)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                      <div className="progress">
                        <span
                          style={{
                            width: `${c.items.length ? (done / c.items.length) * 100 : 0}%`,
                          }}
                        />
                      </div>
                      <div className="checklist-items">
                        {c.items.map((item) => (
                          <label
                            key={item.id}
                            className={item.done ? "done" : ""}
                          >
                            <input
                              type="checkbox"
                              checked={item.done}
                              onChange={() =>
                                update((w) => ({
                                  ...w,
                                  checklists: w.checklists.map((list) =>
                                    list.id === c.id
                                      ? {
                                          ...list,
                                          items: list.items.map((i) =>
                                            i.id === item.id
                                              ? { ...i, done: !i.done }
                                              : i,
                                          ),
                                        }
                                      : list,
                                  ),
                                }))
                              }
                            />
                            <span>{item.text}</span>
                          </label>
                        ))}
                      </div>
                      <button
                        className="text-btn"
                        onClick={() =>
                          update((w) => ({
                            ...w,
                            checklists: w.checklists.map((list) =>
                              list.id === c.id
                                ? {
                                    ...list,
                                    items: list.items.map((i) => ({
                                      ...i,
                                      done: false,
                                    })),
                                  }
                                : list,
                            ),
                          }))
                        }
                      >
                        <CheckCheck size={15} />
                        Bắt đầu lượt mới
                      </button>
                    </section>
                  );
                })}
              <button
                className="create-card"
                onClick={() => setEditor({ kind: "checklist" })}
              >
                <Plus />
                <strong>Tạo checklist</strong>
                <span>Biến việc lặp lại thành một quy trình</span>
              </button>
            </div>
          )}
          {page === "calendar" && (
            <div className="calendar-layout">
              <section className="panel">
                {calendar(true)}
                <p className="calendar-legend">
                  <span className="heading-dot" />
                  Có công việc, biên bản hoặc lịch nhắc
                </p>
              </section>
              <div>
                <section className="panel day-panel">
                  <div className="section-heading">
                    <h2>Ngày {dateLabel(selectedDay)}</h2>
                    <button
                      className="text-btn"
                      onClick={() => {
                        setSelectedDay(today);
                        setMonth(
                          new Date(clock.getFullYear(), clock.getMonth(), 1),
                        );
                      }}
                    >
                      Hôm nay
                    </button>
                  </div>
                  {data.tasks
                    .filter((t) => t.due === selectedDay && match(t.title))
                    .map((t) => (
                      <button
                        className="day-item"
                        key={t.id}
                        onClick={() => setEditor({ kind: "task", value: t })}
                      >
                        <CheckSquare2 size={17} />
                        <span>
                          <strong>{t.title}</strong>
                          <small>{statusLabels[t.status]}</small>
                        </span>
                      </button>
                    ))}
                  {data.meetings
                    .filter((m) => m.date === selectedDay && match(m.title))
                    .map((m) => (
                      <button
                        className="day-item"
                        key={m.id}
                        onClick={() => setEditor({ kind: "meeting", value: m })}
                      >
                        <Users size={17} />
                        <span>
                          <strong>{m.title}</strong>
                          <small>Biên bản họp</small>
                        </span>
                      </button>
                    ))}
                  {data.reminders
                    .filter(
                      (r) => r.at.startsWith(selectedDay) && match(r.title),
                    )
                    .map((r) => (
                      <div className="day-item" key={r.id}>
                        <button
                          className="icon-btn"
                          aria-label={
                            r.done ? "Mở lại lịch nhắc" : "Hoàn tất lịch nhắc"
                          }
                          onClick={() =>
                            update((w) => ({
                              ...w,
                              reminders: w.reminders.map((item) =>
                                item.id === r.id
                                  ? { ...item, done: !item.done }
                                  : item,
                              ),
                            }))
                          }
                        >
                          {r.done ? (
                            <CircleCheck size={18} />
                          ) : (
                            <Circle size={18} />
                          )}
                        </button>
                        <button
                          className="card-open"
                          onClick={() =>
                            setEditor({ kind: "reminder", value: r })
                          }
                        >
                          <strong className={r.done ? "strikethrough" : ""}>
                            {r.title}
                          </strong>
                          <small>
                            {timeLabel(r.at)} ·{" "}
                            {r.done ? "Đã hoàn tất" : "Lịch nhắc"}
                          </small>
                        </button>
                        <button
                          className="icon-btn danger"
                          aria-label="Xóa nhắc việc"
                          onClick={() => askDelete("reminders", r.id)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    ))}
                  {!data.tasks.some(
                    (t) => t.due === selectedDay && match(t.title),
                  ) &&
                    !data.meetings.some(
                      (m) => m.date === selectedDay && match(m.title),
                    ) &&
                    !data.reminders.some(
                      (r) => r.at.startsWith(selectedDay) && match(r.title),
                    ) && (
                      <div className="quiet-empty">
                        <CalendarDays size={28} />
                        <p>Chưa có mục nào trong ngày này.</p>
                      </div>
                    )}
                </section>
                <div className="info-card">
                  <Bell size={20} />
                  <div>
                    <strong>Popup và âm báo nhắc việc</strong>
                    <p>
                      {isTauri()
                        ? "Bộ nhắc lịch chạy khi EasyNote thu nhỏ hoặc ẩn trong khay hệ thống. Popup riêng và âm báo được bật trong Cài đặt."
                        : "Bản xem thử nhắc khi trang còn mở. Bản desktop có popup riêng, âm báo và chạy ở khay hệ thống."}
                    </p>
                    <button
                      className="text-btn"
                      onClick={() => go("settings")}
                    >
                      Cài đặt nhắc việc
                      <ArrowRight size={14} />
                    </button>
                  </div>
                </div>
                <section className="panel all-reminders">
                  <h2>Nhắc việc chưa hoàn tất</h2>
                  {upcoming
                    .filter((r) => match(r.title))
                    .map((r) => (
                      <button
                        className="day-item"
                        key={r.id}
                        onClick={() => {
                          setSelectedDay(r.at.slice(0, 10));
                          const d = new Date(r.at);
                          setMonth(new Date(d.getFullYear(), d.getMonth(), 1));
                        }}
                      >
                        <Bell size={15} />
                        <span>
                          <strong>{r.title}</strong>
                          <small>
                            {dateLabel(r.at)} · {timeLabel(r.at)}
                          </small>
                        </span>
                      </button>
                    ))}
                  {!upcoming.length && (
                    <p className="muted">Bạn đã xử lý hết lịch nhắc.</p>
                  )}
                </section>
              </div>
            </div>
          )}
          {page === "meetings" && (
            <div className="meetings-list">
              {data.meetings
                .filter((m) =>
                  match(m.title, m.attendees, m.agenda, m.decisions, m.actions),
                )
                .sort((a, b) => b.date.localeCompare(a.date))
                .map((m) => (
                  <section className="panel meeting-card" key={m.id}>
                    <div className="meeting-date">
                      <strong>{m.date.slice(8, 10) || "—"}</strong>
                      <span>THÁNG {m.date.slice(5, 7)}</span>
                    </div>
                    <div className="meeting-content">
                      <button
                        className="card-open"
                        onClick={() => setEditor({ kind: "meeting", value: m })}
                      >
                        <h2>{m.title}</h2>
                        <span className="meeting-meta">
                          <Users size={14} />
                          {m.attendees || "Chưa ghi người tham dự"}
                          <span>·</span>
                          {m.date}
                        </span>
                        <p>{m.agenda || "Chưa có nội dung thảo luận"}</p>
                      </button>
                      <div className="meeting-decisions">
                        <strong>Quyết định</strong>
                        <p>{m.decisions || "Chưa ghi nhận"}</p>
                        <strong>Việc cần làm</strong>
                        <p>{m.actions || "Chưa ghi nhận"}</p>
                      </div>
                    </div>
                    <button
                      className="icon-btn danger"
                      aria-label={`Xóa ${m.title}`}
                      onClick={() => askDelete("meetings", m.id)}
                    >
                      <Trash2 size={16} />
                    </button>
                  </section>
                ))}
              {!data.meetings.filter((m) =>
                match(m.title, m.attendees, m.agenda, m.decisions, m.actions),
              ).length && (
                <Empty
                  icon={<Users />}
                  title="Mỗi cuộc họp đều có kết quả"
                  text="Lưu nội dung, quyết định và người phụ trách ngay sau cuộc họp."
                  onAdd={() => setEditor({ kind: "meeting" })}
                />
              )}
            </div>
          )}

          {page === "google" && (
            <GooglePanel
              onMessage={setToast}
              mappedReminderIds={data.reminders.map((r) => r.id)}
              mappedTaskIds={data.tasks.map((t) => t.id)}
              onMapEvents={(events: GoogleEvent[], email: string) => {
                try {
                  const incoming = events.map((event) => ({
                    id: eventSourceId(event, email),
                    title: event.summary,
                    at: eventReminderAt(event.start),
                    done: false,
                  }));
                  const ids = new Set(incoming.map((r) => r.id));
                  update((w) => ({
                    ...w,
                    reminders: [
                      ...w.reminders.filter((r) => !ids.has(r.id)),
                      ...incoming.map((r) => ({
                        ...r,
                        done:
                          w.reminders.find((old) => old.id === r.id)?.done ||
                          false,
                      })),
                    ],
                  }));
                  setToast(
                    `Đã nhập / cập nhật ${incoming.length} sự kiện vào Lịch & nhắc việc`,
                  );
                } catch (e) {
                  setToast(getError(e));
                }
              }}
              onMapMail={(mail: GoogleMail, email: string) => {
                const id = mailSourceId(mail, email);
                if (dataRef.current?.tasks.some((t) => t.id === id)) {
                  setToast("Email này đã được tạo thành công việc");
                  return;
                }
                update((w) => ({
                  ...w,
                  tasks: [
                    ...w.tasks,
                    {
                      id,
                      title: mail.subject || "(Email không có tiêu đề)",
                      description: `Từ: ${mail.from}\n\n${mail.snippet}\n\nhttps://mail.google.com/mail/u/${encodeURIComponent(email)}/#inbox/${encodeURIComponent(mail.id)}`,
                      status: "todo",
                      priority: "medium",
                      due: "",
                      assignee: w.owner,
                      projectId: "",
                    },
                  ],
                }));
                setToast(
                  "Đã tạo công việc từ email. Bạn có thể sửa hạn và dự án trong Công việc.",
                );
              }}
            />
          )}
          {page === "settings" && (
            <div className="settings-layout">
              <section className="panel settings-panel appearance-panel">
                <div className="section-heading">
                  <div>
                    <h2>Giao diện</h2>
                    <p>Không gian làm việc thoải mái theo cách của bạn</p>
                  </div>
                  {theme === "dark" ? <Moon size={22} /> : <Sun size={22} />}
                </div>
                <ThemeSelector theme={theme} onChange={setTheme} />
                <p className="theme-description">
                  Lựa chọn được ghi nhớ trên máy này. Chế độ Theo hệ thống tự
                  chuyển theo cài đặt Windows.
                </p>
              </section>
              <GoogleSettings />
              <SyncSettings status={driveSync.status} email={driveSync.email} run={driveSync.run} workspace={data}/>
              <section className="panel settings-panel">
                <div className="section-heading">
                  <div>
                    <h2>Không gian của bạn</h2>
                    <p>Thông tin hiển thị trong ứng dụng</p>
                  </div>
                  <Monitor size={22} />
                </div>
                <form
                  key={`${data.storeName}-${data.owner}`}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    update((w) => ({
                      ...w,
                      storeName:
                        String(f.get("storeName")).trim() ||
                        "Cửa hàng máy tính",
                      owner: String(f.get("owner")).trim() || "Quản lý",
                    }));
                    setToast("Đã cập nhật thông tin");
                  }}
                >
                  <Field label="Tên cửa hàng">
                    <input
                      name="storeName"
                      defaultValue={data.storeName}
                      maxLength={80}
                      required
                    />
                  </Field>
                  <Field label="Tên của bạn">
                    <input
                      name="owner"
                      defaultValue={data.owner}
                      maxLength={50}
                      required
                    />
                  </Field>
                  <button className="btn primary" type="submit">
                    <Check size={16} />
                    Lưu thông tin
                  </button>
                </form>
              </section>
              <section className="panel settings-panel">
                <div className="section-heading">
                  <div>
                    <h2>Sao lưu & khôi phục</h2>
                    <p>Chủ động giữ một bản dữ liệu dự phòng</p>
                  </div>
                  <ShieldCheck size={22} />
                </div>
                <p>
                  Dữ liệu được lưu tự động trên máy này. Bản desktop giữ thêm
                  một phiên bản trước đó trong{" "}
                  <code>workspace.backup.json</code>.
                </p>
                <div className="settings-buttons">
                  <button className="btn" onClick={exportData}>
                    <Download size={16} />
                    Xuất sao lưu JSON
                  </button>
                  <button
                    className="btn"
                    onClick={() => importRef.current?.click()}
                  >
                    <Upload size={16} />
                    Nhập bản sao lưu
                  </button>
                </div>
                <input
                  hidden
                  type="file"
                  accept=".json,application/json"
                  ref={importRef}
                  onChange={(e) => importData(e.target.files?.[0])}
                />
                <div className="info-inline">
                  Nhập sao lưu sẽ thay thế dữ liệu hiện tại. Tệp có thể chứa
                  thông tin riêng của cửa hàng.
                </div>
              </section>
              <NotificationSettings
                snapshot={reminderService.snapshot}
                error={reminderService.error}
                onMessage={setToast}
                onShow={() =>
                  reminderService.show().catch((e) => setToast(String(e)))
                }
              />
              <section className="panel settings-panel">
                <div className="section-heading">
                  <div>
                    <h2>Dữ liệu minh họa</h2>
                    <p>Dùng thử các tình huống quản lý cửa hàng</p>
                  </div>
                  <Sparkles size={22} />
                </div>
                <p>
                  Khám phá công việc tồn kho, checklist bàn giao PC và mẫu biên
                  bản họp.
                </p>
                <div className="settings-buttons">
                  <button
                    className="btn"
                    onClick={() =>
                      setConfirm({
                        message:
                          "Nạp dữ liệu minh họa và thay thế dữ liệu hiện tại? Hãy xuất sao lưu trước nếu cần giữ lại.",
                        action: () => update(() => demoWorkspace()),
                      })
                    }
                  >
                    Nạp minh họa
                  </button>
                  <button
                    className="btn danger"
                    onClick={() =>
                      setConfirm({
                        message:
                          "Xóa toàn bộ công việc, dự án, ghi chú, checklist, biên bản và lịch nhắc? Khi đồng bộ, việc xóa cũng áp dụng sang các máy khác. Lịch sử phiên bản trên Drive và bản sao lưu cũ vẫn được giữ. Hãy xuất sao lưu trước.",
                        action: () => {
                          update(() => ({
                            ...emptyWorkspace(),
                            owner: data.owner,
                            storeName: data.storeName,
                          }));
                        },
                      })
                    }
                  >
                    <Trash2 size={15} />
                    Xóa toàn bộ dữ liệu
                  </button>
                </div>
              </section>
            </div>
          )}
          <footer className="app-footer">
            <span>
              EASYNOTE <i /> Không gian cho những ngày làm việc tốt hơn.
            </span>
            <span>v0.2.0 · Lưu máy & Google Drive</span>
          </footer>
        </main>
      </div>

      {!isTauri() && reminderService.visible && (
        <div className="reminder-floating">
          <ReminderSurface
            snapshot={reminderService.snapshot}
            error={reminderService.error}
            onHide={() => void reminderService.hide()}
            onOpen={(id) => {
              if (id.startsWith("task:")) {
                const task = data.tasks.find(t => `task:${t.id}` === id);
                if (task) { go("tasks"); setEditor({ kind: "task", value: task }); }
                void reminderService.hide();
                return;
              }
              const reminder = data.reminders.find((r) => r.id === id);
              if (reminder) {
                setSelectedDay(reminder.at.slice(0, 10));
                const d = new Date(reminder.at);
                setMonth(new Date(d.getFullYear(), d.getMonth(), 1));
              }
              go("calendar");
              void reminderService.hide();
            }}
          />
        </div>
      )}
      {editor && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setEditor(null);
          }}
        >
          <div
            className={`modal ${editor.kind === "meeting" || editor.kind === "note" ? "wide" : ""}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="editor-title"
            ref={dialogRef}
          >
            <div className="modal-heading">
              <div>
                <span className="eyebrow">KHÔNG GIAN LÀM VIỆC</span>
                <h2 id="editor-title">
                  {editor.value?.id ? "Chỉnh sửa" : "Thêm"}{" "}
                  {
                    {
                      task: "công việc",
                      project: "dự án",
                      note: "ghi chú",
                      checklist: "checklist",
                      meeting: "biên bản họp",
                      reminder: "lịch nhắc",
                    }[editor.kind]
                  }
                </h2>
              </div>
              <button
                className="icon-btn"
                aria-label="Đóng"
                onClick={() => setEditor(null)}
              >
                <X size={21} />
              </button>
            </div>
            <form
              onSubmit={saveEditor}
              key={`${editor.kind}-${editor.value?.id || "new"}`}
            >
              <div className="modal-fields">
                <Field
                  label={
                    editor.kind === "project" ? "Tên dự án *" : "Tiêu đề *"
                  }
                >
                  <input
                    name="title"
                    required
                    maxLength={200}
                    defaultValue={
                      editor.kind === "project"
                        ? editor.value?.name
                        : editor.value?.title
                    }
                    placeholder="Nhập tiêu đề rõ ràng, dễ nhớ…"
                  />
                </Field>
                {editor.kind === "task" && (
                  <>
                    <Field label="Mô tả">
                      <textarea
                        name="description"
                        defaultValue={editor.value?.description}
                        rows={3}
                        placeholder="Chi tiết cần thực hiện…"
                      />
                    </Field>
                    <div className="form-grid">
                      <Field label="Dự án">
                        <select
                          name="projectId"
                          defaultValue={
                            editor.value?.projectId ||
                            (projectFilter === "all" ? "" : projectFilter)
                          }
                        >
                          <option value="">Không thuộc dự án</option>
                          {data.projects.map((p) => (
                            <option value={p.id} key={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </Field>
                      <Field label="Người phụ trách">
                        <input
                          name="assignee"
                          defaultValue={editor.value?.assignee}
                          placeholder="Tên nhân sự"
                          maxLength={80}
                        />
                      </Field>
                      <Field label="Trạng thái">
                        <select
                          name="status"
                          defaultValue={editor.value?.status || "todo"}
                        >
                          {Object.entries(statusLabels).map(([k, v]) => (
                            <option value={k} key={k}>
                              {v}
                            </option>
                          ))}
                        </select>
                      </Field>
                      <Field label="Ưu tiên">
                        <select
                          name="priority"
                          defaultValue={editor.value?.priority || "medium"}
                        >
                          {Object.entries(priorityLabels).map(([k, v]) => (
                            <option value={k} key={k}>
                              {v}
                            </option>
                          ))}
                        </select>
                      </Field>
                      <Field label="Hạn hoàn thành">
                        <input
                          type="date"
                          name="due"
                          defaultValue={editor.value?.due || today}
                        />
                      </Field>
                      <Field label="Thời gian nhắc việc">
                        <input type="datetime-local" name="remindAt" defaultValue={editor.value?.remindAt || ""}/>
                      </Field>
                    </div>
                    <p>Popup và âm báo được cấu hình trong Cài đặt → Thông báo nhắc lịch. Để trống thời gian nếu không cần nhắc.</p>
                    <TaskChecklist key={editor.value?.id || "new"} initial={editor.value?.items}/>
                  </>
                )}
                {editor.kind === "project" && (
                  <>
                    <Field label="Mô tả">
                      <textarea
                        name="description"
                        rows={3}
                        defaultValue={editor.value?.description}
                      />
                    </Field>
                    <div className="form-grid">
                      <Field label="Hạn dự án">
                        <input
                          type="date"
                          name="deadline"
                          defaultValue={editor.value?.deadline}
                        />
                      </Field>
                      <Field label="Màu đại diện">
                        <select
                          name="color"
                          defaultValue={editor.value?.color || colors[0]}
                        >
                          {colors.map((c, i) => (
                            <option key={c} value={c}>
                              {
                                [
                                  "Xanh ngọc",
                                  "Tím",
                                  "Vàng",
                                  "Xanh dương",
                                  "Hồng",
                                ][i]
                              }
                            </option>
                          ))}
                        </select>
                      </Field>
                    </div>
                  </>
                )}
                {editor.kind === "note" && (
                  <>
                    <Field label="Nhãn">
                      <input
                        name="tag"
                        defaultValue={editor.value?.tag}
                        placeholder="Ý tưởng, Quy trình, Khách hàng…"
                        maxLength={60}
                      />
                    </Field>
                    <Field label="Nội dung">
                      <textarea
                        className="note-editor"
                        name="content"
                        rows={12}
                        defaultValue={editor.value?.content}
                        placeholder="Viết những điều bạn muốn lưu lại…"
                      />
                    </Field>
                    <label className="checkbox-label">
                      <input
                        type="checkbox"
                        name="pinned"
                        defaultChecked={editor.value?.pinned}
                      />
                      Ghim ghi chú lên đầu
                    </label>
                  </>
                )}
                {editor.kind === "checklist" && (
                  <Field label="Các mục cần kiểm tra (mỗi dòng một mục)">
                    <textarea
                      name="items"
                      required
                      rows={9}
                      defaultValue={editor.value?.items
                        .map((i) => i.text)
                        .join("\n")}
                      placeholder={
                        "Kiểm tra cấu hình và số serial\nChạy test nhiệt độ\nKý biên bản bàn giao"
                      }
                    />
                  </Field>
                )}
                {editor.kind === "meeting" && (
                  <>
                    <div className="form-grid">
                      <Field label="Ngày họp *">
                        <input
                          type="date"
                          name="date"
                          required
                          defaultValue={editor.value?.date || today}
                        />
                      </Field>
                      <Field label="Người tham dự">
                        <input
                          name="attendees"
                          defaultValue={editor.value?.attendees}
                          placeholder="Chính, Minh, Linh…"
                        />
                      </Field>
                    </div>
                    <Field label="Nội dung thảo luận">
                      <textarea
                        name="agenda"
                        rows={4}
                        defaultValue={editor.value?.agenda}
                        placeholder="Mục tiêu và những nội dung được trao đổi…"
                      />
                    </Field>
                    <Field label="Quyết định & kết luận">
                      <textarea
                        name="decisions"
                        rows={3}
                        defaultValue={editor.value?.decisions}
                        placeholder="Những điều đã thống nhất…"
                      />
                    </Field>
                    <Field label="Công việc tiếp theo / Người phụ trách / Thời hạn">
                      <textarea
                        name="actions"
                        rows={3}
                        defaultValue={editor.value?.actions}
                        placeholder="Minh: kiểm kê kho — hoàn thành thứ Sáu…"
                      />
                    </Field>
                  </>
                )}
                {editor.kind === "reminder" && (
                  <>
                    <Field label="Thời gian nhắc *">
                      <input
                        type="datetime-local"
                        name="at"
                        required
                        defaultValue={
                          editor.value?.at || `${selectedDay}T09:00`
                        }
                      />
                    </Field>
                    <div className="info-inline">
                      {isTauri()
                        ? "EasyNote tiếp tục nhắc khi cửa sổ thu nhỏ hoặc ẩn ở khay hệ thống. Thoát app sẽ dừng nhắc cho đến lần mở tiếp theo."
                        : "Giữ trang xem thử mở để nhận nhắc. Bản desktop có cửa sổ popup riêng và âm báo Windows."}
                    </div>
                  </>
                )}
              </div>
              <div className="modal-footer">
                {editor.value?.id && (
                  <button
                    type="button"
                    className="icon-btn danger"
                    aria-label="Xóa mục này"
                    onClick={() => {
                      const collection = {
                        task: "tasks",
                        project: "projects",
                        note: "notes",
                        checklist: "checklists",
                        meeting: "meetings",
                        reminder: "reminders",
                      } as const;
                      const edit = editor;
                      setEditor(null);
                      askDelete(collection[edit.kind], edit.value!.id);
                    }}
                  >
                    <Trash2 size={18} />
                  </button>
                )}
                <div className="spacer" />
                <button
                  type="button"
                  className="btn"
                  onClick={() => setEditor(null)}
                >
                  Hủy
                </button>
                <button type="submit" className="btn primary">
                  <Check size={16} />
                  Lưu {editor.kind === "task" ? "công việc" : ""}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {confirm && (
        <div className="modal-backdrop">
          <div
            className="modal confirm-modal"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-title"
            ref={dialogRef}
          >
            <h2 id="confirm-title">Xác nhận thay đổi</h2>
            <p>{confirm.message}</p>
            <div className="modal-footer">
              <button className="btn" onClick={() => setConfirm(null)}>
                Hủy
              </button>
              <button
                className="btn primary"
                onClick={() => {
                  confirm.action();
                  setConfirm(null);
                }}
              >
                Xác nhận
              </button>
            </div>
          </div>
        </div>
      )}
      {toast && (
        <div className="toast" role="status">
          <Bell size={18} />
          <span>{toast}</span>
          <button
            className="icon-btn"
            aria-label="Đóng thông báo"
            onClick={() => setToast("")}
          >
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
function Stat({
  icon,
  label,
  value,
  footer,
  color,
}: {
  icon: ReactNode;
  label: string;
  value: number;
  footer: string;
  color: string;
}) {
  return (
    <section className="stat-card">
      <div className="row">
        <span>{label}</span>
        <span className={`stat-icon ${color}`}>{icon}</span>
      </div>
      <strong className="stat-value">{String(value).padStart(2, "0")}</strong>
      <p>
        <span className={`stat-tick ${color}`}>
          <ArrowUpRight size={13} />
        </span>
        {footer}
      </p>
    </section>
  );
}
function Empty({
  icon,
  title,
  text,
  onAdd,
}: {
  icon: ReactNode;
  title: string;
  text: string;
  onAdd: () => void;
}) {
  return (
    <div className="empty-state">
      <span>{icon}</span>
      <h3>{title}</h3>
      <p>{text}</p>
      <button className="btn" onClick={onAdd}>
        <Plus size={15} />
        Thêm mới
      </button>
    </div>
  );
}
function ProjectCard({
  project,
  tasks,
  onClick,
}: {
  project: Project;
  tasks: Task[];
  onClick: () => void;
}) {
  const done = tasks.filter((t) => t.status === "done").length;
  const percent = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
  const members = [...new Set(tasks.map((t) => t.assignee).filter(Boolean))];
  return (
    <button className="project-card" onClick={onClick}>
      <div className="row">
        <span
          className="project-icon"
          style={{ color: project.color, background: project.color + "14" }}
        >
          <FolderKanban size={21} />
        </span>
        <ArrowUpRight size={17} className="muted" />
      </div>
      <h3>{project.name}</h3>
      <p>{project.description || "Sẵn sàng cho công việc mới"}</p>
      <div className="project-progress-label">
        <span>Tiến độ</span>
        <strong>{percent}%</strong>
      </div>
      <div className="progress">
        <span style={{ width: `${percent}%`, background: project.color }} />
      </div>
      <div className="project-card-footer">
        <div className="avatar-stack">
          {members.slice(0, 3).map((m) => (
            <span key={m} className="avatar small" title={m}>
              {initials(m)}
            </span>
          ))}
          {!members.length && (
            <span className="muted">
              <Users size={15} />
            </span>
          )}
        </div>
        <span>
          {done}/{tasks.length} công việc
        </span>
      </div>
      {project.deadline && (
        <div className="project-deadline">
          <CalendarDays size={12} />
          Hạn {dateLabel(project.deadline)}
        </div>
      )}
    </button>
  );
}
