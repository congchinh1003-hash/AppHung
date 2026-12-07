import { test, expect, type Page } from "@playwright/test";
import { demoWorkspace, emptyWorkspace } from "../src/model";

async function mockDrive(page:Page, conflict = false) {
  const cloud = demoWorkspace(); cloud.storeName = "Cửa hàng trên Drive";
  const local = conflict ? {...demoWorkspace(),storeName:"Cửa hàng máy này"} : emptyWorkspace();
  await page.addInitScript(({cloud,local}) => {
    const w = window as any;
    const files = [{id:"root",parents:[] as string[],workspace:cloud,createdTime:"2026-12-04T09:00:00Z"}];
    let meta:unknown = null;
    let workspace = local;
    const calls: {cmd:string;args:any}[] = [];
    let denied = false;
    let saveDenied = false;
    Object.assign(w, {
      isTauri:true, syncFiles:files, syncCalls:calls, syncBackups:[],
      setDriveDenied: (value:boolean) => {denied = value;},
      setLocalSaveDenied: (value:boolean) => {saveDenied = value;},
      getLocalWorkspace: () => workspace,
      __TAURI_EVENT_PLUGIN_INTERNALS__: {unregisterListener:()=>{}},
      __TAURI_INTERNALS__: {transformCallback:()=>0,invoke:async (cmd:string,args:any={}) => {
        calls.push({cmd,args});
        if(cmd === "google_session" || cmd === "google_status") return {connected:true,email:"manager@example.com"};
        if(cmd === "google_config_status") return {configured:true,clientId:"123.apps.googleusercontent.com"};
        if(cmd.startsWith("plugin:event|")) return 0;
        if(cmd === "load_workspace") return structuredClone(workspace);
        if(cmd === "save_workspace") {if(saveDenied) throw new Error("Không lưu được trên máy");workspace = structuredClone(args.data);return;}
        if(cmd === "reminders_snapshot") return {settings:{popup:true,sound:true,systemToast:true},pending:[],snoozedCount:0,lastErrors:[],lastDispatchAt:null};
        if(cmd === "sync_meta_load") return structuredClone(meta);
        if(cmd === "sync_meta_save") {meta = structuredClone(args.meta);return;}
        if(cmd === "sync_backup") {w.syncBackups.push(structuredClone(args.workspace));return;}
        if(cmd === "drive_index") {
          if(denied) throw new Error("Google Drive chưa được cấp quyền");
          return files.map(f => ({id:f.id,description:JSON.stringify({schema:1,parents:f.parents}),createdTime:f.createdTime}));
        }
        if(cmd === "drive_read") return {schema:1,workspace:structuredClone(files.find(f => f.id === args.id)!.workspace)};
        if(cmd === "drive_publish") {const id = `version${files.length}`;files.push({id,parents:args.parents,workspace:structuredClone(args.workspace),createdTime:new Date().toISOString()});return {id};}
        throw new Error(`Unexpected command ${cmd}`);
      }},
    });
  },{cloud,local});
}

test("desktop restores Drive workspace at startup, then uploads a new task",async ({page}) => {
  await mockDrive(page); await page.goto("/");
  await expect(page.locator(".sync-badge")).toHaveText("Đã đồng bộ Drive");
  await expect(page.getByRole("heading",{name:/Chào Chính/})).toBeVisible();
  expect(await page.evaluate(() => (window as any).getLocalWorkspace().storeName)).toBe("Cửa hàng trên Drive");
  await page.getByRole("button",{name:"Thêm công việc",exact:true}).click();
  await page.getByLabel("Tiêu đề *").fill("Việc từ máy mới");
  await page.getByRole("button",{name:"Lưu công việc"}).click();
  await expect.poll(() => page.evaluate(() => (window as any).syncFiles.length)).toBe(2);
  expect(await page.evaluate(() => (window as any).syncFiles[1].workspace.tasks.at(-1).title)).toBe("Việc từ máy mới");
  expect(await page.evaluate(() => (window as any).syncFiles[1].parents)).toEqual(["root"]);
  const accountCalls = await page.evaluate(() => (window as any).syncCalls.filter((c:any) => c.cmd.startsWith("drive_") || c.cmd.startsWith("sync_")));
  expect(accountCalls.every((c:any) => c.args.email === "manager@example.com")).toBe(true);
});

test("settings show conflict, preview remote content, confirm and retain local backup",async ({page}) => {
  await mockDrive(page,true); await page.goto("/");
  await expect(page.locator(".sync-badge")).toHaveText("Xung đột đồng bộ");
  await page.getByRole("button",{name:"Cài đặt & sao lưu"}).click();
  await expect(page.getByRole("heading",{name:"Cần chọn phiên bản dùng tiếp"})).toBeVisible();
  await page.getByRole("button",{name:"Dùng bản Drive này",exact:true}).click();
  await expect(page.locator(".sync-confirm")).toContainText("Cửa hàng trên Drive");
  await expect(page.locator(".sync-confirm")).toContainText("5 công việc");
  await page.screenshot({path:"artifacts/easynote-drive-conflict.png",fullPage:true});
  await page.getByRole("button",{name:"Xác nhận phiên bản"}).click();
  await expect(page.locator(".sync-badge")).toHaveText("Đã đồng bộ Drive");
  expect(await page.evaluate(() => (window as any).getLocalWorkspace().storeName)).toBe("Cửa hàng trên Drive");
  expect(await page.evaluate(() => (window as any).syncBackups[0].storeName)).toBe("Cửa hàng máy này");
  expect(await page.evaluate(() => (window as any).syncFiles.length)).toBe(2);
  await page.screenshot({path:"artifacts/easynote-drive-settings.png",fullPage:true});
});

test("missing Drive permission shows actionable status without blocking local tasks",async ({page}) => {
  await mockDrive(page); await page.goto("/");
  await expect(page.locator(".sync-badge")).toHaveText("Đã đồng bộ Drive");
  await page.evaluate(() => (window as any).setDriveDenied(true));
  await page.getByRole("button",{name:"Cài đặt & sao lưu"}).click();
  await page.getByRole("button",{name:"Đồng bộ ngay"}).click();
  await expect(page.locator(".sync-status")).toContainText("chưa được cấp quyền");
  await page.getByRole("button",{name:"Công việc",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Công việc",exact:true})).toBeVisible();
  await page.evaluate(() => (window as any).setDriveDenied(false));
  await page.getByRole("button",{name:"Cài đặt & sao lưu"}).click();
  await page.getByRole("button",{name:"Đồng bộ ngay"}).click();
  await expect(page.locator(".sync-status")).toContainText("Đã đồng bộ Google Drive");
});

test("failed local saves do not upload uncommitted UI data",async ({page}) => {
  await mockDrive(page); await page.goto("/");
  await expect(page.locator(".sync-badge")).toHaveText("Đã đồng bộ Drive");
  await page.evaluate(() => (window as any).setLocalSaveDenied(true));
  await page.getByRole("button",{name:"Thêm công việc",exact:true}).click();
  await page.getByLabel("Tiêu đề *").fill("Việc chưa lưu được");
  await page.getByRole("button",{name:"Lưu công việc"}).click();
  await expect(page.locator(".save-indicator")).toHaveText("Lưu thất bại");
  await page.getByRole("button",{name:"Cài đặt & sao lưu"}).click();
  await page.getByRole("button",{name:"Đồng bộ ngay"}).click();
  expect(await page.evaluate(() => (window as any).syncFiles.length)).toBe(1);
  expect(await page.evaluate(() => (window as any).getLocalWorkspace().tasks.length)).toBe(5);
});
