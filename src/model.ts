export type Status = "todo" | "doing" | "done";
export type Priority = "high" | "medium" | "low";
export interface Project {
  id: string;
  name: string;
  description: string;
  color: string;
  deadline: string;
}
export interface Task {
  id: string;
  title: string;
  description: string;
  projectId: string;
  status: Status;
  priority: Priority;
  assignee: string;
  due: string;
  items?: { id: string; text: string; done: boolean }[];
  remindAt?: string;
}
export interface Note {
  id: string;
  title: string;
  content: string;
  tag: string;
  pinned: boolean;
  updatedAt: string;
}
export interface Checklist {
  id: string;
  title: string;
  items: { id: string; text: string; done: boolean }[];
}
export interface Meeting {
  id: string;
  title: string;
  date: string;
  attendees: string;
  agenda: string;
  decisions: string;
  actions: string;
}
export interface Reminder {
  id: string;
  title: string;
  at: string;
  done: boolean;
}
export interface Workspace {
  version: 1;
  storeName: string;
  owner: string;
  projects: Project[];
  tasks: Task[];
  notes: Note[];
  checklists: Checklist[];
  meetings: Meeting[];
  reminders: Reminder[];
}
export const uid = () => crypto.randomUUID();
export const localDate = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
export const dateLabel = (value: string) =>
  value
    ? new Date(
        value.length === 10 ? value + "T00:00:00" : value,
      ).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" })
    : "Chưa đặt hạn";
export const statusLabels: Record<Status, string> = {
  todo: "Cần làm",
  doing: "Đang thực hiện",
  done: "Hoàn thành",
};
export const priorityLabels: Record<Priority, string> = {
  high: "Cao",
  medium: "Vừa",
  low: "Thấp",
};
export function emptyWorkspace(): Workspace {
  return {
    version: 1,
    storeName: "Cửa hàng máy tính",
    owner: "Quản lý",
    projects: [],
    tasks: [],
    notes: [],
    checklists: [],
    meetings: [],
    reminders: [],
  };
}
export function demoWorkspace(): Workspace {
  const today = localDate();
  const future = new Date();
  future.setDate(future.getDate() + 7);
  return {
    ...emptyWorkspace(),
    storeName: "Hưng Computer",
    owner: "Chính",
    projects: [
      {
        id: "p1",
        name: "Vận hành cửa hàng",
        description:
          "Vận hành mỗi ngày, chăm sóc khách hàng và chất lượng dịch vụ.",
        color: "#218977",
        deadline: localDate(future),
      },
      {
        id: "p2",
        name: "Nâng cấp khu trải nghiệm",
        description: "Làm mới góc gaming và trưng bày các bộ PC nổi bật.",
        color: "#8573ce",
        deadline: localDate(future),
      },
      {
        id: "p3",
        name: "Chiến dịch cuối năm",
        description: "Chuẩn bị sản phẩm, nội dung và ưu đãi cho mùa mua sắm.",
        color: "#dc9b44",
        deadline: localDate(future),
      },
    ],
    tasks: [
      {
        id: "t1",
        title: "Kiểm tra tồn kho linh kiện bán chạy",
        description:
          "Rà soát RAM DDR5, SSD 1TB và card đồ họa. Tổng hợp danh sách cần nhập.",
        projectId: "p1",
        status: "doing",
        priority: "high",
        assignee: "Minh",
        due: today,
      },
      {
        id: "t2",
        title: "Duyệt cấu hình PC cho khu trải nghiệm",
        description: "Chốt cấu hình, ngân sách và tiến độ lắp đặt.",
        projectId: "p2",
        status: "todo",
        priority: "high",
        assignee: "Chính",
        due: today,
      },
      {
        id: "t3",
        title: "Gọi lại khách có phiếu bảo hành",
        description: "Cập nhật tiến độ sửa chữa và lịch hẹn trả máy.",
        projectId: "p1",
        status: "todo",
        priority: "medium",
        assignee: "Linh",
        due: today,
      },
      {
        id: "t4",
        title: "Chuẩn bị nội dung ưu đãi cuối năm",
        description: "Danh sách combo PC, laptop và phụ kiện.",
        projectId: "p3",
        status: "doing",
        priority: "medium",
        assignee: "Linh",
        due: localDate(future),
      },
      {
        id: "t5",
        title: "Sắp xếp lại kệ phụ kiện",
        description: "",
        projectId: "p1",
        status: "done",
        priority: "low",
        assignee: "Minh",
        due: today,
      },
    ],
    notes: [
      {
        id: "n1",
        title: "Ý tưởng nâng trải nghiệm khách hàng",
        content:
          "• Có bàn test máy trước khi bàn giao.\n• Gửi checklist nghiệm thu cho khách.\n• Nhắn hỏi trải nghiệm sau 3 ngày sử dụng.",
        tag: "Ý tưởng",
        pinned: true,
        updatedAt: new Date().toISOString(),
      },
      {
        id: "n2",
        title: "Quy trình tiếp nhận bảo hành",
        content:
          "1. Ghi nhận tình trạng máy và phụ kiện đi kèm.\n2. Chụp ảnh, kiểm tra số serial.\n3. Tạo phiếu hẹn và thông báo thời gian dự kiến.\n4. Cập nhật khách khi có kết quả kiểm tra.",
        tag: "Quy trình",
        pinned: false,
        updatedAt: new Date().toISOString(),
      },
    ],
    checklists: [
      {
        id: "c1",
        title: "Mở cửa hàng mỗi ngày",
        items: [
          { id: "i1", text: "Kiểm tra điện, mạng và camera", done: true },
          {
            id: "i2",
            text: "Vệ sinh bàn trải nghiệm và quầy tiếp nhận",
            done: true,
          },
          {
            id: "i3",
            text: "Kiểm tra đơn hàng cần giao trong ngày",
            done: false,
          },
          { id: "i4", text: "Họp nhanh phân công nhân sự", done: false },
        ],
      },
      {
        id: "c2",
        title: "Bàn giao một bộ PC",
        items: [
          { id: "i5", text: "Kiểm tra cấu hình và số serial", done: false },
          {
            id: "i6",
            text: "Chạy kiểm tra nhiệt độ và độ ổn định",
            done: false,
          },
          {
            id: "i7",
            text: "Cập nhật driver, kích hoạt bảo hành",
            done: false,
          },
          { id: "i8", text: "Hướng dẫn sử dụng và ký bàn giao", done: false },
        ],
      },
    ],
    meetings: [
      {
        id: "m1",
        title: "Họp vận hành đầu tuần",
        date: today,
        attendees: "Chính, Minh, Linh",
        agenda: "Tình hình bán hàng, tồn kho và các phiếu bảo hành đang xử lý.",
        decisions:
          "Ưu tiên xử lý máy bảo hành tồn. Chuẩn bị hai bộ PC cho khu trải nghiệm.",
        actions:
          "Minh: tổng hợp tồn kho.\nLinh: cập nhật khách bảo hành.\nChính: duyệt ngân sách trưng bày.",
      },
    ],
    reminders: [],
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
export function validateWorkspace(value: unknown): value is Workspace {
  if (
    !isRecord(value) ||
    value.version !== 1 ||
    typeof value.storeName !== "string" ||
    typeof value.owner !== "string"
  )
    return false;
  const textFields = {
    projects: ["id", "name", "description", "color", "deadline"],
    tasks: [
      "id",
      "title",
      "description",
      "projectId",
      "status",
      "priority",
      "assignee",
      "due",
    ],
    notes: ["id", "title", "content", "tag", "updatedAt"],
    checklists: ["id", "title"],
    meetings: [
      "id",
      "title",
      "date",
      "attendees",
      "agenda",
      "decisions",
      "actions",
    ],
    reminders: ["id", "title", "at"],
  };
  for (const [key, fields] of Object.entries(textFields)) {
    const entries = value[key];
    if (
      !Array.isArray(entries) ||
      entries.length > 100000 ||
      !entries.every(
        (e) => isRecord(e) && fields.every((f) => typeof e[f] === "string"),
      )
    )
      return false;
    if (new Set(entries.map((e) => e.id)).size !== entries.length) return false;
  }
  const ws = value as unknown as Workspace;
  return (
    ws.tasks.every(
      (t) =>
        ["todo", "doing", "done"].includes(t.status) &&
        ["high", "medium", "low"].includes(t.priority) &&
        (!t.due || /^\d{4}-\d{2}-\d{2}$/.test(t.due)) &&
        (t.remindAt === undefined || t.remindAt === "" || (typeof t.remindAt === "string" && Number.isFinite(Date.parse(t.remindAt)))) &&
        (t.items === undefined || (Array.isArray(t.items) && t.items.every(i => isRecord(i) && typeof i.id === "string" && typeof i.text === "string" && typeof i.done === "boolean") && new Set(t.items.map(i => i.id)).size === t.items.length)),
    ) &&
    ws.notes.every((n) => typeof n.pinned === "boolean") &&
    ws.projects.every((p) => /^#[0-9a-f]{6}$/i.test(p.color)) &&
    ws.reminders.every(
      (r) => typeof r.done === "boolean" && Number.isFinite(Date.parse(r.at)),
    ) &&
    ws.checklists.every(
      (c) =>
        Array.isArray(c.items) &&
        c.items.every(
          (i) =>
            isRecord(i) &&
            typeof i.id === "string" &&
            typeof i.text === "string" &&
            typeof i.done === "boolean",
        ),
    )
  );
}
