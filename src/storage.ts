import { invoke, isTauri } from "@tauri-apps/api/core";
import { emptyWorkspace, validateWorkspace, type Workspace } from "./model";
const key = "easynote-workspace-v1";
export async function loadWorkspace(): Promise<Workspace> {
  const raw = isTauri()
    ? await invoke<unknown>("load_workspace")
    : JSON.parse(
        localStorage.getItem(key) ||
          localStorage.getItem("hung-pm-workspace-v1") ||
          "null",
      );
  if (raw === null) return emptyWorkspace();
  if (!validateWorkspace(raw))
    throw new Error("Dữ liệu không đúng định dạng. Hãy khôi phục bản sao lưu.");
  return raw;
}
export async function saveWorkspace(data: Workspace) {
  if (isTauri()) await invoke("save_workspace", { data });
  else localStorage.setItem(key, JSON.stringify(data));
}
export async function requestNotifications(): Promise<boolean> {
  if (isTauri()) {
    const { isPermissionGranted, requestPermission } =
      await import("@tauri-apps/plugin-notification");
    return (
      (await isPermissionGranted()) || (await requestPermission()) === "granted"
    );
  }
  if (!("Notification" in window)) return false;
  return (await Notification.requestPermission()) === "granted";
}
