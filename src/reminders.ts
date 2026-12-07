import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useRef, useState } from "react";
import type { Reminder } from "./model";

export interface ReminderSettings {
  popup: boolean;
  sound: boolean;
  systemToast: boolean;
}
export interface ReminderAlert {
  key: string;
  id: string;
  title: string;
  at: string;
  createdAt: number;
  isTest: boolean;
}
export interface ReminderSnapshot {
  settings: ReminderSettings;
  pending: ReminderAlert[];
  snoozedCount: number;
  lastErrors: string[];
  lastDispatchAt: number | null;
}
interface BrowserSaved {
  settings: ReminderSettings;
  pending: ReminderAlert[];
  delivered: string[];
  snoozed: Record<string, number>;
}
export const defaultReminderSettings: ReminderSettings = {
  popup: true,
  sound: true,
  systemToast: true,
};
export const emptyReminderSnapshot = (): ReminderSnapshot => ({
  settings: { ...defaultReminderSettings },
  pending: [],
  snoozedCount: 0,
  lastErrors: [],
  lastDispatchAt: null,
});
const storageKey = "easynote-reminder-state";
const changeEvent = "easynote-reminders-changed";
let browserSaved: BrowserSaved = {
  settings: { ...defaultReminderSettings },
  pending: [],
  delivered: [],
  snoozed: {},
};
let browserErrors: string[] = [];
let lastDispatchAt: number | null = null;
try {
  const raw = JSON.parse(localStorage.getItem(storageKey) || "null");
  if (
    raw &&
    Array.isArray(raw.pending) &&
    Array.isArray(raw.delivered) &&
    raw.settings &&
    typeof raw.settings.popup === "boolean" &&
    typeof raw.settings.sound === "boolean" &&
    typeof raw.settings.systemToast === "boolean" &&
    raw.snoozed &&
    typeof raw.snoozed === "object"
  )
    browserSaved = raw;
} catch {
  browserErrors = [
    "Không đọc được trạng thái nhắc việc đã lưu trong trình duyệt.",
  ];
}
const keyFor = (reminder: Reminder) => `${reminder.id}\u001f${reminder.at}`;
const browserSnapshot = (): ReminderSnapshot => ({
  settings: { ...browserSaved.settings },
  pending: [...browserSaved.pending],
  snoozedCount: Object.keys(browserSaved.snoozed).length,
  lastErrors: [...browserErrors],
  lastDispatchAt,
});
function publishBrowser() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(browserSaved));
  } catch {
    browserErrors = [
      "Không lưu được trạng thái nhắc việc. Hãy kiểm tra dung lượng lưu trữ trình duyệt.",
    ];
  }
  window.dispatchEvent(new Event(changeEvent));
}
let audio: AudioContext | null = null;
async function playBrowserSound() {
  audio ||= new AudioContext();
  await Promise.race([
    audio.resume(),
    new Promise<never>((_, reject) =>
      setTimeout(
        () =>
          reject(
            new Error(
              "Trình duyệt chưa cho phát âm thanh. Bấm Thử popup & âm báo để bật.",
            ),
          ),
        1000,
      ),
    ),
  ]);
  if (audio.state !== "running")
    throw new Error(
      "Trình duyệt chưa cho phát âm thanh. Bấm Thử popup & âm báo để bật.",
    );
  const start = audio.currentTime + 0.03;
  [659.25, 880, 1046.5].forEach((frequency, index) => {
    const oscillator = audio!.createOscillator();
    const gain = audio!.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0, start + index * 0.17);
    gain.gain.linearRampToValueAtTime(0.15, start + index * 0.17 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, start + index * 0.17 + 0.32);
    oscillator.connect(gain);
    gain.connect(audio!.destination);
    oscillator.start(start + index * 0.17);
    oscillator.stop(start + index * 0.17 + 0.35);
    oscillator.onended = () => {
      oscillator.disconnect();
      gain.disconnect();
    };
  });
}
async function dispatchBrowser(title: string) {
  browserErrors = [];
  lastDispatchAt = Date.now();
  if (browserSaved.settings.systemToast) {
    try {
      if (!("Notification" in window) || Notification.permission !== "granted")
        browserErrors.push(
          "Thông báo hệ thống chưa được cấp quyền. Popup trong app vẫn hoạt động.",
        );
      else
        new Notification("EasyNote · Đến giờ nhắc việc", {
          body: title,
          silent: true,
        });
    } catch {
      browserErrors.push("Trình duyệt không gửi được thông báo hệ thống.");
    }
  }
  publishBrowser();
  if (browserSaved.settings.sound) {
    try {
      await playBrowserSound();
    } catch (e) {
      browserErrors.push(
        e instanceof Error ? e.message : "Không phát được âm báo.",
      );
      publishBrowser();
    }
  }
}
function scanBrowser(reminders: Reminder[]) {
  const before = JSON.stringify(browserSaved);
  const keys = new Set(reminders.filter((r) => !r.done).map(keyFor));
  browserSaved.delivered = browserSaved.delivered.filter((key) =>
    keys.has(key),
  );
  browserSaved.pending = browserSaved.pending.filter(
    (a) => a.isTest || keys.has(a.key),
  );
  browserSaved.pending = browserSaved.pending.map(alert => {
    const reminder = reminders.find(r => keyFor(r) === alert.key);
    return !alert.isTest && reminder ? { ...alert, title: reminder.title } : alert;
  });
  for (const key of Object.keys(browserSaved.snoozed))
    if (!keys.has(key)) delete browserSaved.snoozed[key];
  const due: ReminderAlert[] = [];
  for (const r of reminders.filter((r) => !r.done)) {
    const key = keyFor(r);
    const wake = browserSaved.snoozed[key];
    if (
      wake !== undefined
        ? Date.now() < wake
        : browserSaved.delivered.includes(key) ||
          Date.now() < Date.parse(r.at) ||
          !Number.isFinite(Date.parse(r.at))
    )
      continue;
    delete browserSaved.snoozed[key];
    if (!browserSaved.delivered.includes(key)) browserSaved.delivered.push(key);
    const alert: ReminderAlert = {
      key,
      id: r.id,
      title: r.title,
      at: r.at,
      createdAt: Date.now(),
      isTest: false,
    };
    browserSaved.pending = [
      ...browserSaved.pending.filter((a) => a.key !== key),
      alert,
    ];
    due.push(alert);
  }
  if (due.length)
    void dispatchBrowser(
      due.length === 1
        ? due[0].title
        : `${due.length} việc đến hạn · ${due[0].title}`,
    );
  else if (before !== JSON.stringify(browserSaved)) publishBrowser();
}
export async function saveReminderSettings(
  settings: ReminderSettings,
): Promise<ReminderSnapshot> {
  if (isTauri()) return invoke("reminders_settings", { settings });
  browserSaved.settings = { ...settings };
  publishBrowser();
  return browserSnapshot();
}
export async function testReminder(): Promise<ReminderSnapshot> {
  if (isTauri()) return invoke("reminders_test");
  browserSaved.pending = [
    ...browserSaved.pending.filter((a) => !a.isTest),
    {
      key: `test:${Date.now()}`,
      id: "",
      title: "Thử nhắc việc · Popup và âm báo EasyNote",
      at: new Date().toISOString(),
      createdAt: Date.now(),
      isTest: true,
    },
  ];
  await dispatchBrowser("Đây là thông báo thử. Hãy kiểm tra popup và âm báo.");
  return browserSnapshot();
}
export async function reminderAction(
  key: string,
  action: "dismiss" | "snooze",
): Promise<ReminderSnapshot> {
  if (isTauri()) return invoke("reminders_action", { key, action });
  const alert = browserSaved.pending.find((a) => a.key === key);
  if (!alert) throw new Error("Nhắc việc này đã được xử lý");
  if (action === "snooze" && alert.isTest)
    throw new Error("Thông báo thử không cần nhắc lại");
  browserSaved.pending = browserSaved.pending.filter((a) => a.key !== key);
  if (action === "snooze")
    browserSaved.snoozed[key] = Date.now() + 5 * 60 * 1000;
  publishBrowser();
  return browserSnapshot();
}
export async function showReminders() {
  if (isTauri()) await invoke("reminders_show");
}
export async function hideReminders() {
  if (isTauri()) await invoke("reminders_hide");
}
export async function openReminderInMain(id: string) {
  if (isTauri()) await invoke("reminders_open_main", { id });
}

export function useReminderService(
  reminders?: Reminder[],
  onAlert?: (alert: ReminderAlert) => void,
  onOpen?: (id: string) => void,
) {
  const [snapshot, setSnapshot] = useState<ReminderSnapshot>(
    emptyReminderSnapshot,
  );
  const [error, setError] = useState("");
  const [visible, setVisible] = useState(false);
  const reminderRef = useRef(reminders);
  reminderRef.current = reminders;
  const onAlertRef = useRef(onAlert);
  onAlertRef.current = onAlert;
  const onOpenRef = useRef(onOpen);
  onOpenRef.current = onOpen;
  const seen = useRef(new Set<string>());
  useEffect(() => {
    let disposed = false;
    const unlisteners: (() => void)[] = [];
    function accept(next: ReminderSnapshot) {
      if (disposed) return;
      setSnapshot(next);
      for (const alert of next.pending) {
        const stamp = `${alert.key}:${alert.createdAt}`;
        if (!seen.current.has(stamp)) {
          seen.current.add(stamp);
          onAlertRef.current?.(alert);
          if (next.settings.popup) setVisible(true);
        }
      }
      if (!next.pending.length) setVisible(false);
    }
    if (isTauri()) {
      void (async () => {
        const unlisten = await listen<ReminderSnapshot>(
          "reminders:changed",
          (e) => accept(e.payload),
        );
        if (disposed) {
          unlisten();
          return;
        }
        unlisteners.push(unlisten);
        const unopen = await listen<string>("reminders:open", (e) =>
          onOpenRef.current?.(e.payload),
        );
        if (disposed) {
          unopen();
          return;
        }
        unlisteners.push(unopen);
        accept(await invoke<ReminderSnapshot>("reminders_snapshot"));
      })().catch((e) => {
        if (!disposed) setError(String(e));
      });
    } else {
      const handle = () => accept(browserSnapshot());
      window.addEventListener(changeEvent, handle);
      unlisteners.push(() => window.removeEventListener(changeEvent, handle));
      handle();
    }
    return () => {
      disposed = true;
      unlisteners.forEach((fn) => fn());
    };
  }, []);
  useEffect(() => {
    if (isTauri() || reminders === undefined) return;
    scanBrowser(reminders);
    const timer = setInterval(() => {
      if (reminderRef.current) scanBrowser(reminderRef.current);
    }, 1000);
    return () => clearInterval(timer);
  }, [reminders]);
  return {
    snapshot,
    error,
    visible,
    show: async () => {
      if (isTauri()) await showReminders();
      else setVisible(true);
    },
    hide: async () => {
      if (isTauri()) await hideReminders();
      else setVisible(false);
    },
  };
}
