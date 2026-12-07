import { browserSession } from "./auth-fixture";
import { expect, test, type Page } from "@playwright/test";
import { demoWorkspace, emptyWorkspace } from "../src/model";
import {
  eventReminderAt,
  eventSourceId,
  parseGoogleClient,
  safeGoogleLink,
} from "../src/google";

const snapshot = {
  email: "manager@example.com",
  calendars: [
    {
      id: "primary-calendar",
      summary: "Công việc",
      primary: true,
      backgroundColor: "#218977",
    },
    {
      id: "team-calendar",
      summary: "Đội kỹ thuật",
      primary: false,
      backgroundColor: "#8573ce",
    },
  ],
  events: [
    {
      id: "ev1",
      calendarId: "primary-calendar",
      calendarName: "Công việc",
      summary: "Hẹn khách bàn giao PC",
      start: "2099-12-10T14:00:00+07:00",
      end: "2099-12-10T15:00:00+07:00",
      location: "Cửa hàng",
      link: "https://www.google.com/calendar/event?eid=example",
    },
  ],
  messages: [
    {
      id: "ab123",
      threadId: "ab123",
      subject: "Yêu cầu báo giá laptop",
      from: "Khách hàng <customer@example.com>",
      snippet: "Nhờ tư vấn cấu hình laptop cho phòng kế toán.",
      date: "2026-12-04T08:00:00Z",
      unread: true,
    },
  ],
  syncedAt: "2026-12-04T08:00:00Z",
  warnings: [],
};

async function mockDesktop(page: Page, connected = true) {
  // Test the UI-to-Rust contract without using real Google accounts or OS credentials.
  await page.addInitScript(
    ({ workspace, data, initiallyConnected }) => {
      const w = window as unknown as {
        isTauri: boolean;
        __TAURI_INTERNALS__: {
          transformCallback: () => number;
          invoke: (
            cmd: string,
            args?: Record<string, unknown>,
          ) => Promise<unknown>;
        };
        googleCalls: { cmd: string; args: Record<string, unknown> }[];
        failNextGoogleSync: boolean;
      };
      w.isTauri = true;
      w.googleCalls = [];
      w.failNextGoogleSync = false;
      let linked = initiallyConnected;
      (
        window as unknown as { __TAURI_EVENT_PLUGIN_INTERNALS__: unknown }
      ).__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };
      w.__TAURI_INTERNALS__ = {
        transformCallback: () => 0,
        invoke: async (cmd, args = {}) => {
          w.googleCalls.push({ cmd, args });
          if (cmd === "reminders_snapshot")
            return {
              settings: { popup: true, sound: true, systemToast: true },
              pending: [],
              snoozedCount: 0,
              lastErrors: [],
              lastDispatchAt: null,
            };
          if (cmd.startsWith("plugin:event|")) return 0;
          if (cmd === "load_workspace")
            return JSON.parse(
              localStorage.getItem("test-workspace") ||
                JSON.stringify(workspace),
            );
          if (cmd === "save_workspace") {
            localStorage.setItem("test-workspace", JSON.stringify(args.data));
            return;
          }
          if (cmd === "google_status" || cmd === "google_session")
            return { connected: linked, email: linked ? data.email : "" };
          if (cmd === "google_config_status") return {configured:true,clientId:"123-test.apps.googleusercontent.com"};
          if (cmd === "google_config_save") return {configured:true,clientId:args.clientId};
          if (cmd === "google_connect") {
            linked = true;
            return { connected: true, email: data.email };
          }
          if (cmd === "google_disconnect") {
            linked = false;
            return;
          }
          if (cmd === "google_sync") {
            if (w.failNextGoogleSync) {
              w.failNextGoogleSync = false;
              throw new Error("Không kết nối được Google.");
            }
            return data;
          }
          if (cmd === "google_open_link" || cmd === "google_cancel") return;
          if (cmd.includes("is_permission_granted")) return false;
          throw new Error(`Unexpected native command: ${cmd}`);
        },
      };
    },
    {
      workspace: emptyWorkspace(),
      data: snapshot,
      initiallyConnected: connected,
    },
  );
}

test("theme persists and system theme follows live OS changes", async ({
  page,
}) => {
  await browserSession(page);
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await expect(page).toHaveTitle(/EasyNote/);
  await page.getByRole("button", { name: "Cài đặt & sao lưu" }).click();
  await page.getByRole("button", { name: "Tối", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Cài đặt & sao lưu" }).click();
  await page
    .getByRole("button", { name: "Theo hệ thống", exact: true })
    .click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page
    .getByRole("button", { name: "Sáng", exact: true })
    .click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("previous workspace remains available after the EasyNote rename", async ({
  page,
}) => {
  await browserSession(page);
  await page.addInitScript(
    (ws) => localStorage.setItem("hung-pm-workspace-v1", JSON.stringify(ws)),
    demoWorkspace(),
  );
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Chào Chính/ })).toBeVisible();
  await page
    .getByRole("button", { name: "Thêm công việc", exact: true })
    .click();
  await page.getByLabel("Tiêu đề *").fill("Việc sau khi đổi tên app");
  await page.getByRole("button", { name: "Lưu công việc" }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("easynote-workspace-v1") || "{}")
            .tasks?.length,
      ),
    )
    .toBe(6);
  await page.reload();
  await expect(
    page.getByRole("button", { name: /^Việc sau khi đổi tên app/ }),
  ).toBeVisible();
});

test("browser preview explains desktop connection without OAuth setup", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByText(/Hãy mở bản EasyNote desktop/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Đăng nhập bằng Google" }),
  ).toBeDisabled();
  await expect(page.locator("input[type=file]")).toHaveCount(0);
  await expect(page.getByRole("button", {name:/Cài đặt kết nối/})).toHaveCount(0);
});

test("Google mapping deduplicates events and emails and keeps data after disconnect", async ({
  page,
}) => {
  await mockDesktop(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Google & Gmail" }).click();
  await expect(
    page.getByText("manager@example.com", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Lấy dữ liệu Google" }).click();
  await page
    .getByRole("button", { name: "Tạo lịch nhắc", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Cập nhật lịch nhắc" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Cập nhật lịch nhắc" }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("test-workspace") || "{}").reminders
            ?.length,
      ),
    )
    .toBe(1);
  await page.getByRole("button", { name: /Gmail 1/ }).click();
  await page
    .getByRole("button", { name: "Tạo công việc", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Đã tạo công việc" }),
  ).toBeDisabled();
  await page.getByRole("link", { name: "Mở trong Gmail" }).click();
  await expect
    .poll(() =>
      page.evaluate(() =>
        (
          window as unknown as { googleCalls: { cmd: string }[] }
        ).googleCalls.some((c) => c.cmd === "google_open_link"),
      ),
    )
    .toBe(true);
  await page.getByRole("button", { name: "Cài đặt & sao lưu" }).click();
  await page.getByRole("button", { name: "Đăng xuất Google", exact: true }).click();
  await page.getByRole("button", { name: "Xác nhận đăng xuất" }).click();
  await expect(page.getByRole("button", { name: "Đăng nhập bằng Google" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Công việc", exact: true })).toHaveCount(0);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("test-workspace") || "{}"));
  expect(saved.tasks).toHaveLength(1);
  expect(saved.reminders).toHaveLength(1);
});

test("desktop Google connect contract and recoverable sync failure", async ({
  page,
}) => {
  await mockDesktop(page, false);
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Công việc", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Đăng nhập bằng Google" }).click();
  await page.getByRole("button", { name: "Google & Gmail" }).click();
  await expect(page.getByText("Đã kết nối", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Lấy dữ liệu Google" }).click();
  await expect(page.getByText("Hẹn khách bàn giao PC")).toBeVisible();
  await page.getByLabel("Đội kỹ thuật", { exact: true }).check();
  await page.getByRole("button", { name: "Áp dụng lịch đã chọn" }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            window as unknown as {
              googleCalls: { cmd: string; args: { calendarIds?: string[] } }[];
            }
          ).googleCalls
            .filter((c) => c.cmd === "google_sync")
            .at(-1)?.args.calendarIds,
      ),
    )
    .toEqual(["primary", "team-calendar"]);
  await page.evaluate(() => {
    (window as unknown as { failNextGoogleSync: boolean }).failNextGoogleSync =
      true;
  });
  await page.getByRole("button", { name: "Lấy dữ liệu Google" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Không kết nối được Google",
  );
  await expect(page.getByText("Hẹn khách bàn giao PC")).toBeVisible();
  const connect = await page.evaluate(() => (window as any).googleCalls.find((c:any) => c.cmd === "google_connect"));
  expect(connect.args).toEqual({});
  await page.getByRole("button", {name:"Cài đặt & sao lưu"}).click();
  await expect(page.getByRole("heading", {name:"Tài khoản Google",exact:true})).toBeVisible();
  await expect(page.getByText(/Google OAuth Client ID|Client secret/)).toHaveCount(0);
});

test("Google helpers reject unsafe links and preserve event timezones", () => {
  expect(
    parseGoogleClient(
      '{"installed":{"client_id":"123.apps.googleusercontent.com","client_secret":"dummy"}}',
    ).clientId,
  ).toBe("123.apps.googleusercontent.com");
  expect(() =>
    parseGoogleClient('{"web":{"client_id":"123.apps.googleusercontent.com"}}'),
  ).toThrow();
  expect(safeGoogleLink("javascript:alert(1)", "calendar")).toBeUndefined();
  expect(
    safeGoogleLink(
      "https://www.google.com.evil.com/calendar/event",
      "calendar",
    ),
  ).toBeUndefined();
  expect(
    safeGoogleLink("https://www.google.com/calendar/event?eid=1", "calendar"),
  ).toBeDefined();
  expect(eventReminderAt("2026-12-10")).toBe("2026-12-10T09:00");
  const timestamp = "2026-12-10T14:00:00+07:00";
  expect(new Date(eventReminderAt(timestamp)).getTime()).toBe(
    new Date(timestamp).getTime(),
  );
  expect(eventSourceId(snapshot.events[0], "a@example.com")).not.toBe(
    eventSourceId(snapshot.events[0], "b@example.com"),
  );
});

test("EasyNote light and dark visual review", async ({ page }) => {
  await browserSession(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Xem minh họa" }).click();
  await page.getByRole("button", { name: "Xác nhận", exact: true }).click();
  await page.getByRole("button", { name: "Cài đặt & sao lưu" }).click();
  await page.getByRole("button", { name: "Tối", exact: true }).click();
  await page.getByRole("button", { name: "Tổng quan", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.screenshot({
    path: "artifacts/easynote-dark.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Google & Gmail" }).click();
  await page.screenshot({
    path: "artifacts/easynote-google-dark.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Cài đặt & sao lưu" }).click();
  await page.getByRole("button", { name: "Sáng", exact: true }).click();
  await page.screenshot({
    path: "artifacts/easynote-google-light.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1000, height: 800 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBe(1000);
});
