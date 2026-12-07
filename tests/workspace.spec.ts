import { browserSession } from "./auth-fixture";
import { test, expect, type Page } from "@playwright/test";
import { demoWorkspace, validateWorkspace } from "../src/model";

test.beforeEach(async ({ page }) => { await browserSession(page); });

async function seed(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Xem minh họa" }).click();
  await page.getByRole("button", { name: "Xác nhận", exact: true }).click();
  await expect(page.getByRole("heading", { name: /Chào Chính/ })).toBeVisible();
}

test("backup validation rejects malformed records and accepts the demo", () => {
  const ws = demoWorkspace();
  expect(validateWorkspace(ws)).toBe(true);
  expect(
    validateWorkspace({
      ...ws,
      checklists: [{ id: "x", title: "Invalid", items: [null] }],
    }),
  ).toBe(false);
  expect(
    validateWorkspace({
      ...ws,
      tasks: [{ ...ws.tasks[0], status: "invalid" }],
    }),
  ).toBe(false);
  expect(
    validateWorkspace({
      ...ws,
      reminders: [{ id: "x", title: "Invalid", done: false, at: "bad-date" }],
    }),
  ).toBe(false);
  expect(validateWorkspace({ ...ws, notes: [ws.notes[0], ws.notes[0]] })).toBe(
    false,
  );
});

test("create a task, complete it, and persist across reload", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Thêm công việc", exact: true })
    .click();
  await page.getByLabel("Tiêu đề *").fill("Kiểm tra tồn kho SSD");
  await page.getByLabel("Người phụ trách").fill("Minh");
  await page.getByRole("button", { name: "Lưu công việc" }).click();
  await expect(
    page.getByRole("button", { name: /Kiểm tra tồn kho SSD Chưa có dự án/ }),
  ).toBeVisible();
  await expect(page.getByText("Đã lưu trên máy")).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("button", {
      name: "Hoàn thành Kiểm tra tồn kho SSD",
      exact: true,
    }),
  ).toBeVisible();
  await page
    .getByRole("button", {
      name: "Hoàn thành Kiểm tra tồn kho SSD",
      exact: true,
    })
    .click();
  await page.getByRole("button", { name: "Công việc", exact: true }).click();
  await expect(
    page.getByRole("button", {
      name: "Mở lại Kiểm tra tồn kho SSD",
      exact: true,
    }),
  ).toBeVisible();
});

test("kanban creation and moving status", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Công việc", exact: true }).click();
  await page.getByRole("button", { name: "Xem bảng Kanban" }).click();
  await page
    .locator(".kanban-column.doing")
    .getByRole("button", { name: "Thêm công việc" })
    .click();
  await page.getByLabel("Tiêu đề *").fill("Lắp PC khách hàng");
  await page.getByRole("button", { name: "Lưu công việc" }).click();
  await expect(
    page.locator(".kanban-column.doing").getByText("Lắp PC khách hàng"),
  ).toBeVisible();
  await page.getByLabel("Trạng thái Lắp PC khách hàng").selectOption("done");
  await expect(
    page.locator(".kanban-column.done").getByText("Lắp PC khách hàng"),
  ).toBeVisible();
});

test("checklists preserve completed items when edited and can reset", async ({
  page,
}) => {
  await seed(page);
  await page.getByRole("button", { name: "Checklist", exact: true }).click();
  const panel = page.locator(".checklist-panel").first();
  await expect(panel.getByText("2/4 mục hoàn thành")).toBeVisible();
  await panel.getByLabel("Kiểm tra đơn hàng cần giao trong ngày").check();
  await panel.getByRole("button", { name: "Sửa Mở cửa hàng mỗi ngày" }).click();
  await page
    .getByLabel("Các mục cần kiểm tra")
    .fill(
      "Kiểm tra điện, mạng và camera\nKiểm tra đơn hàng cần giao trong ngày\nKiểm tra máy POS",
    );
  await page.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(panel.getByText("2/3 mục hoàn thành")).toBeVisible();
  await panel.getByRole("button", { name: "Bắt đầu lượt mới" }).click();
  await expect(panel.getByText("0/3 mục hoàn thành")).toBeVisible();
});

test("notes and meeting minutes persist and are searchable", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Ghi chú", exact: true }).click();
  await page.getByRole("button", { name: "Thêm ghi chú", exact: true }).click();
  await page.getByLabel("Tiêu đề *").fill("Quy trình tiếp nhận");
  await page
    .getByLabel("Nội dung", { exact: true })
    .fill("Chụp serial và ghi nhận tình trạng máy.");
  await page.getByLabel("Ghim ghi chú lên đầu").check();
  await page.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(
    page.getByText("Chụp serial và ghi nhận tình trạng máy."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Biên bản họp", exact: true }).click();
  await page.getByRole("button", { name: "Tạo biên bản" }).click();
  await page.getByLabel("Tiêu đề *").fill("Họp kế hoạch nhập hàng");
  await page.getByLabel("Quyết định & kết luận").fill("Nhập thêm SSD 1TB");
  await page
    .getByLabel("Công việc tiếp theo")
    .fill("Minh liên hệ nhà cung cấp trước thứ Sáu");
  await page.getByRole("button", { name: "Lưu", exact: true }).click();
  await page.getByPlaceholder("Tìm kiếm biên bản họp…").fill("SSD");
  await expect(page.getByText("Họp kế hoạch nhập hàng")).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Biên bản họp", exact: true }).click();
  await expect(
    page.getByText("Minh liên hệ nhà cung cấp trước thứ Sáu"),
  ).toBeVisible();
});

test("overdue reminders surface and can be completed", async ({ page }) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Lịch & nhắc việc", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Thêm lịch nhắc", exact: true })
    .click();
  await page.getByLabel("Tiêu đề *").fill("Gọi khách lấy máy");
  await page.getByLabel("Thời gian nhắc *").fill("2026-01-01T09:00");
  await page.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(page.getByRole("status")).toContainText(
    "Đến giờ: Gọi khách lấy máy",
  );
  await page
    .getByRole("region", { name: "Cửa sổ nhắc việc EasyNote" })
    .getByRole("button", { name: "Đã xem", exact: true })
    .click();
  await page
    .locator(".all-reminders")
    .getByRole("button", { name: /Gọi khách lấy máy/ })
    .click();
  await page.getByRole("button", { name: "Hoàn tất lịch nhắc" }).click();
  await expect(
    page.locator(".all-reminders").getByText("Gọi khách lấy máy"),
  ).toHaveCount(0);
});

test("export and import backup round trip", async ({ page }) => {
  await seed(page);
  await page.getByRole("button", { name: "Cài đặt & sao lưu" }).click();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Xuất sao lưu JSON" }).click();
  const download = await downloadPromise;
  const path = await download.path();
  await page.getByRole("button", { name: "Xóa toàn bộ dữ liệu" }).click();
  await page.getByRole("button", { name: "Xác nhận", exact: true }).click();
  await page.locator("section").filter({hasText:"Sao lưu & khôi phục"}).locator("input[type=file]").setInputFiles(path!);
  await page.getByRole("button", { name: "Xác nhận", exact: true }).click();
  await page.getByRole("button", { name: "Công việc", exact: true }).click();
  await expect(
    page.getByRole("button", {
      name: "Kiểm tra tồn kho linh kiện bán chạy",
      exact: true,
    }),
  ).toBeVisible();
});

test("project deletion keeps its tasks and removes the association", async ({
  page,
}) => {
  await seed(page);
  await page.getByRole("button", { name: "Dự án", exact: true }).click();
  await page.getByRole("button", { name: "Xóa Vận hành cửa hàng" }).click();
  await page.getByRole("button", { name: "Xác nhận", exact: true }).click();
  await page.getByRole("button", { name: "Công việc", exact: true }).click();
  await page
    .getByRole("button", {
      name: "Kiểm tra tồn kho linh kiện bán chạy",
      exact: true,
    })
    .click();
  await expect(
    page
      .getByRole("dialog")
      .getByRole("combobox", { name: "Dự án", exact: true }),
  ).toHaveValue("");
});

test("dashboard visual and layout", async ({ page }) => {
  await seed(page);
  await page.screenshot({ path: "artifacts/dashboard.png", fullPage: true });
  await expect(page.locator("body")).toHaveJSProperty("scrollWidth", 1440);
  await page.getByRole("button", { name: "Ghi chú", exact: true }).click();
  await page.screenshot({ path: "artifacts/notes.png", fullPage: true });
});
