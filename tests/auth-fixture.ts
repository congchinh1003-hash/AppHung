import type { Page } from "@playwright/test";
// Auth bridge used only by browser workspace tests. Production has no bypass.
export async function browserSession(page: Page) {
  await page.addInitScript(() => {
    const w = window as any;
    w.isTauri = true;
    w.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };
    w.__TAURI_INTERNALS__ = { transformCallback: () => 0, invoke: async (cmd: string) => {
      if (cmd === "google_session") { w.isTauri = false; return {connected:true,email:"test@example.com"}; }
      return 0;
    }};
  });
}
