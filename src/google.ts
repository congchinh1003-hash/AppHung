import { invoke, isTauri } from "@tauri-apps/api/core";
export interface GoogleStatus {
  connected: boolean;
  email: string;
}
export interface GoogleCalendar {
  id: string;
  summary: string;
  backgroundColor?: string;
  primary?: boolean;
}
export interface GoogleEvent {
  id: string;
  calendarId: string;
  calendarName: string;
  summary: string;
  start: string;
  end: string;
  location: string;
  link: string;
}
export interface GoogleMail {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  snippet: string;
  date: string;
  unread: boolean;
}
export interface GoogleSnapshot {
  email: string;
  calendars: GoogleCalendar[];
  events: GoogleEvent[];
  messages: GoogleMail[];
  syncedAt: string;
  warnings: string[];
}
export const desktopGoogle = () => isTauri();
export const googleStatus = () =>
  isTauri()
    ? invoke<GoogleStatus>("google_status")
    : Promise.resolve({ connected: false, email: "" });
export const googleConnect = () => invoke<GoogleStatus>("google_connect");
export const googleDisconnect = () => invoke("google_disconnect");
export const googleSync = (calendarIds: string[]) =>
  invoke<GoogleSnapshot>("google_sync", { calendarIds });
export const googleCancel = () => invoke("google_cancel");
export const openGoogleLink = (url: string) =>
  invoke("google_open_link", { url });
export function parseGoogleClient(text: string): {
  clientId: string;
  clientSecret: string;
} {
  const raw = JSON.parse(text);
  if (
    !raw ||
    typeof raw !== "object" ||
    !raw.installed ||
    typeof raw.installed.client_id !== "string" ||
    !/^[a-zA-Z0-9._-]+\.apps\.googleusercontent\.com$/.test(raw.installed.client_id)
  )
    throw new Error("Chọn tệp OAuth loại Desktop app (có phần installed).");
  return {
    clientId: raw.installed.client_id,
    clientSecret:
      typeof raw.installed.client_secret === "string"
        ? raw.installed.client_secret
        : "",
  };
}
export function safeGoogleLink(
  link: string,
  kind: "mail" | "calendar",
): string | undefined {
  try {
    const u = new URL(link);
    if (
      u.protocol === "https:" &&
      (kind === "mail" ? u.hostname === "mail.google.com" : ["www.google.com", "calendar.google.com"].includes(u.hostname)) &&
      !u.username && !u.password && (!u.port || u.port === '443') &&
      (kind === "mail" || u.pathname.startsWith("/calendar/"))
    )
      return u.href;
  } catch {
    /* Ignore untrusted links from remote content. */
  }
}
export function eventReminderAt(start: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(start)) return `${start}T09:00`;
  const d = new Date(start);
  if (!Number.isFinite(d.getTime()))
    throw new Error("Sự kiện có thời gian không hợp lệ");
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export const eventSourceId = (event: GoogleEvent, email: string) =>
  `google:calendar:${email}:${event.calendarId}:${event.id}`;
export const mailSourceId = (mail: GoogleMail, email: string) =>
  `google:gmail:${email}:${mail.id}`;
