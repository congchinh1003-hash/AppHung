import { test, expect } from "@playwright/test";
import { browserSession } from "./auth-fixture";
import { demoWorkspace, validateWorkspace } from "../src/model";

test("old workspaces stay compatible and invalid task checklist/reminder imports fail", () => {
  const ws = demoWorkspace();
  expect(validateWorkspace(ws)).toBe(true);
  expect(validateWorkspace({...ws,tasks:[{...ws.tasks[0],items:[null]}]})).toBe(false);
  expect(validateWorkspace({...ws,tasks:[{...ws.tasks[0],remindAt:"invalid"}]})).toBe(false);
});

test("task checklist and reminder persist, popup opens task, completing task clears alert", async ({ page }) => {
  test.setTimeout(60000);
  await browserSession(page);
  await page.goto("/");
  await page.getByRole("button",{name:"Thêm công việc",exact:true}).click();
  await page.getByLabel("Tiêu đề *").fill("Bàn giao PC cá nhân");
  await page.getByRole("button",{name:"Thêm bước"}).click();
  await page.getByLabel("Nội dung bước 1").fill("Test RAM");
  await page.getByLabel("Hoàn thành bước 1").check();
  await page.getByRole("button",{name:"Thêm bước"}).click();
  await page.getByLabel("Nội dung bước 2").fill("Gọi khách nhận máy");
  await page.getByLabel("Thời gian nhắc việc",{exact:true}).fill("2099-12-10T14:00");
  await page.getByRole("button",{name:"Lưu công việc"}).click();
  await expect(page.getByText("Checklist 1/2")).toBeVisible();
  await page.reload();
  await page.getByRole("button",{name:/^Bàn giao PC cá nhân Checklist/}).click();
  await expect(page.getByLabel("Hoàn thành bước 1")).toBeChecked();
  await expect(page.getByLabel("Hoàn thành bước 2")).not.toBeChecked();
  await expect(page.getByLabel("Thời gian nhắc việc",{exact:true})).toHaveValue("2099-12-10T14:00");
  await page.screenshot({path:"artifacts/easynote-task-checklist.png",fullPage:true});
  await page.getByLabel("Thời gian nhắc việc",{exact:true}).fill("2020-01-01T09:00");
  await page.getByRole("button",{name:"Lưu công việc"}).click();
  const popup = page.getByRole("region",{name:"Cửa sổ nhắc việc EasyNote"});
  await expect(popup.getByText("Bàn giao PC cá nhân")).toBeVisible();
  await popup.getByRole("button",{name:"Mở trong EasyNote"}).click();
  await expect(page.getByLabel("Nội dung bước 1")).toHaveValue("Test RAM");
  await page.getByRole("combobox", {name:"Trạng thái",exact:true}).selectOption("done");
  await page.getByRole("button",{name:"Lưu công việc"}).click();
  await expect(popup.getByText("Bàn giao PC cá nhân")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("easynote-workspace-v1") || "{}").tasks[0].status)).toBe("done");
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("easynote-reminder-state") || "{}").pending?.length)).toBe(0);
});
