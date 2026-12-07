import { browserSession } from "./auth-fixture";
import { expect, test, type Page } from '@playwright/test';
import { emptyWorkspace } from '../src/model';

test.beforeEach(async ({ page }) => { await browserSession(page); });

async function browserChannels(page: Page, permission: 'granted' | 'denied' = 'granted') {
  // Record channel requests; headless tests do not prove a physical speaker or Windows toast is visible.
  await page.addInitScript(permission => {
    const record = (key: string) => localStorage.setItem(key, String(Number(localStorage.getItem(key) || 0) + 1));
    class FakeNotification {
      static permission = permission;
      static requestPermission = async () => permission;
      constructor() { record('test-toast-count'); }
    }
    class FakeAudio {
      state = 'running'; currentTime = 0; destination = {};
      resume = async () => {};
      createOscillator = () => ({ type: '', frequency: { value: 0 }, connect: () => {}, disconnect: () => {}, start: () => record('test-sound-count'), stop: () => {}, onended: null });
      createGain = () => ({ gain: { setValueAtTime: () => {}, linearRampToValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} }, connect: () => {}, disconnect: () => {} });
    }
    Object.defineProperty(window, 'Notification', { value: FakeNotification, configurable: true });
    Object.defineProperty(window, 'AudioContext', { value: FakeAudio, configurable: true });
  }, permission);
}
async function overdue(page: Page) {
  await page.addInitScript(workspace => {
    if (!localStorage.getItem('easynote-workspace-v1')) localStorage.setItem('easynote-workspace-v1', JSON.stringify(workspace));
  }, { ...emptyWorkspace(), reminders: [{ id: 'reminder-one', title: 'Gọi khách nhận PC', at: '2020-01-01T09:00', done: false }] });
}
const popup = (page: Page) => page.getByRole('region', { name: 'Cửa sổ nhắc việc EasyNote' });
const count = (page: Page, key: string) => page.evaluate(key => Number(localStorage.getItem(key) || 0), key);

test('test popup and sound work independently of denied system notification permission', async ({ page }) => {
  await browserChannels(page, 'denied');
  await page.goto('/');
  await page.getByRole('button', { name: 'Cài đặt & sao lưu' }).click();
  await page.getByRole('button', { name: 'Thử popup & âm báo' }).click();
  await expect(popup(page).getByText('Thử nhắc việc · Popup và âm báo EasyNote')).toBeVisible();
  await expect.poll(() => count(page, 'test-sound-count')).toBe(3);
  await expect.poll(() => count(page, 'test-toast-count')).toBe(0);
  await expect(page.locator('.notification-errors')).toContainText('Thông báo hệ thống chưa được cấp quyền');
  await popup(page).getByRole('button', { name: 'Đã xem', exact: true }).click();
  await expect(popup(page)).toHaveCount(0);
  await page.getByLabel('Phát âm báo', { exact: false }).uncheck();
  await page.getByRole('button', { name: 'Thử popup & âm báo' }).click();
  await expect(popup(page)).toBeVisible();
  expect(await count(page, 'test-sound-count')).toBe(3);
});

test('due reminder dispatches once, survives reload, and stays acknowledged', async ({ page }) => {
  await browserChannels(page); await overdue(page);
  await page.goto('/');
  await expect(popup(page).getByText('Gọi khách nhận PC')).toBeVisible();
  await expect.poll(() => count(page, 'test-toast-count')).toBe(1);
  await page.reload();
  await expect(popup(page).getByText('Gọi khách nhận PC')).toBeVisible();
  expect(await count(page, 'test-toast-count')).toBe(1);
  await popup(page).getByRole('button', { name: 'Đã xem', exact: true }).click();
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(popup(page)).toHaveCount(0);
  expect(await count(page, 'test-toast-count')).toBe(1);
});

test('snooze waits five minutes and then dispatches a second alert', async ({ page }) => {
  await browserChannels(page); await overdue(page);
  await page.clock.install({ time: new Date('2026-12-04T08:00:00Z') });
  await page.clock.pauseAt(new Date('2026-12-04T08:00:01Z'));
  await page.goto('/');
  await expect(popup(page)).toBeVisible();
  await popup(page).getByRole('button', { name: 'Nhắc lại 5 phút' }).click();
  await expect(popup(page)).toHaveCount(0);
  await page.clock.fastForward(299000);
  await expect(popup(page)).toHaveCount(0);
  expect(await count(page, 'test-toast-count')).toBe(1);
  await page.clock.fastForward(1000);
  await expect(popup(page).getByText('Gọi khách nhận PC')).toBeVisible();
  expect(await count(page, 'test-toast-count')).toBe(2);
});

test('notification settings persist and manual open still works when automatic channels are off', async ({ page }) => {
  await browserChannels(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Cài đặt & sao lưu' }).click();
  await page.getByLabel('Cửa sổ popup nhắc việc', { exact: false }).uncheck();
  await page.getByLabel('Phát âm báo', { exact: false }).uncheck();
  await page.getByLabel('Thông báo hệ thống', { exact: false }).uncheck();
  await page.getByRole('button', { name: 'Thử popup & âm báo' }).click();
  await expect(popup(page)).toHaveCount(0);
  expect(await count(page, 'test-sound-count')).toBe(0);
  expect(await count(page, 'test-toast-count')).toBe(0);
  await page.getByRole('button', { name: 'Mở nhắc việc', exact: true }).click();
  await expect(popup(page)).toBeVisible();
  await popup(page).getByRole('button', { name: 'Đã xem', exact: true }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Cài đặt & sao lưu' }).click();
  await expect(page.getByLabel('Phát âm báo', { exact: false })).not.toBeChecked();
  await expect(page.getByLabel('Cửa sổ popup nhắc việc', { exact: false })).not.toBeChecked();
});

test('native reminder window routes actions through Rust and renders a compact popup', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 460, height: 590 });
  await page.addInitScript(() => {
    const callbacks = new Map<number, (event: unknown) => void>();
    const handlers = new Map<number, { event: string; handler: number }>();
    let next = 0;
    const state = { settings: { popup:true, sound:true, systemToast:true }, pending: [{ key:'one', id:'reminder-one', title:'Bàn giao bộ PC cho khách hàng', at:'2026-12-04T09:00:00+07:00', createdAt:1796349600000, isTest:false }], snoozedCount:0, lastErrors:[], lastDispatchAt:null };
    const calls: { cmd: string; args: Record<string, unknown> }[] = [];
    Object.assign(window, {
      isTauri: true, reminderCalls: calls,
      __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: (_event: string, id: number) => handlers.delete(id) },
      __TAURI_INTERNALS__: {
        transformCallback: (callback: (event: unknown) => void) => { const id = ++next; callbacks.set(id,callback); return id; },
        invoke: async (cmd: string, args: Record<string, unknown> = {}) => {
          calls.push({ cmd, args });
          if (cmd === 'plugin:event|listen') { const id = ++next; handlers.set(id,{ event:String(args.event), handler:Number(args.handler) }); return id; }
          if (cmd === 'plugin:event|unlisten') return;
          if (cmd === 'reminders_snapshot') return structuredClone(state);
          if (cmd === 'reminders_open_main' || cmd === 'reminders_hide') return;
          if (cmd === 'reminders_action') {
            state.pending = []; state.snoozedCount = args.action === 'snooze' ? 1 : 0;
            for (const [id, listener] of handlers) if (listener.event === 'reminders:changed') callbacks.get(listener.handler)?.({ id,event:listener.event,payload:structuredClone(state) });
            return structuredClone(state);
          }
          throw new Error(`Unexpected command: ${cmd}`);
        },
      },
    });
  });
  await page.goto('/?window=reminder');
  await expect(popup(page).getByText('Bàn giao bộ PC cho khách hàng')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tổng quan' })).toHaveCount(0);
  await page.screenshot({ path:'artifacts/easynote-reminder-popup.png', fullPage:true });
  await popup(page).getByRole('button', { name: 'Mở trong EasyNote' }).click();
  await popup(page).getByRole('button', { name: 'Nhắc lại 5 phút' }).click();
  await expect(popup(page).getByText('Bạn đã xem hết nhắc việc')).toBeVisible();
  const calls = await page.evaluate(() => (window as unknown as { reminderCalls: { cmd: string; args: Record<string,unknown> }[] }).reminderCalls);
  expect(calls.some(c => c.cmd === 'reminders_open_main' && c.args.id === 'reminder-one')).toBe(true);
  expect(calls.some(c => c.cmd === 'reminders_action' && c.args.key === 'one' && c.args.action === 'snooze')).toBe(true);
});
