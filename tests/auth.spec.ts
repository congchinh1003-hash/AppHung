import { test, expect } from "@playwright/test";

test("login offers one Google button and no developer configuration", async ({ page }) => {
  test.setTimeout(60000);
  await page.goto("/");
  await expect(page.getByRole("button", {name:"Đăng nhập bằng Google"})).toBeDisabled();
  await expect(page.getByRole("button", {name:"Công việc", exact:true})).toHaveCount(0);
  await expect(page.getByRole("button", {name:/Cài đặt kết nối/})).toHaveCount(0);
  await expect(page.locator("input[type=file]")).toHaveCount(0);
  await expect(page.getByText(/Client ID|Client secret|OAuth/)).toHaveCount(0);
  await page.screenshot({path:"artifacts/easynote-login.png",fullPage:true});
});

test("failed saved session and cancelled login never load workspace", async ({ page }) => {
  await page.addInitScript(() => {
    const calls: string[] = [];
    Object.assign(window, {
      isTauri: true, authCalls: calls,
      __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => {} },
      __TAURI_INTERNALS__: { transformCallback: () => 0, invoke: async (cmd: string) => {
        calls.push(cmd);
        if(cmd === "google_session") throw new Error("Phiên Google đã hết hạn");
        if(cmd === "google_connect") throw new Error("Đã hủy đăng nhập Google");
        return 0;
      }},
    });
  });
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText("Phiên Google đã hết hạn");
  await page.getByRole("button", {name:"Đăng nhập bằng Google"}).click();
  await expect(page.getByRole("alert")).toContainText("Đã hủy đăng nhập Google");
  expect(await page.evaluate(() => (window as any).authCalls.includes("load_workspace"))).toBe(false);
  await expect(page.getByRole("button", {name:"Công việc",exact:true})).toHaveCount(0);
});
