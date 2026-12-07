use chrono::{Local, NaiveDateTime, TimeZone};
use serde::{Deserialize, Serialize};
use std::{
    collections::{HashMap, HashSet},
    fs,
    path::PathBuf,
    sync::Mutex,
    time::Duration,
};
use tauri::{AppHandle, Emitter, Manager};

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub popup: bool,
    pub sound: bool,
    pub system_toast: bool,
}
impl Default for Settings {
    fn default() -> Self {
        Self {
            popup: true,
            sound: true,
            system_toast: true,
        }
    }
}
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Alert {
    pub key: String,
    pub id: String,
    pub title: String,
    pub at: String,
    pub created_at: i64,
    pub is_test: bool,
}
#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Saved {
    settings: Settings,
    delivered: HashSet<String>,
    pending: Vec<Alert>,
    snoozed: HashMap<String, i64>,
}
#[derive(Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub settings: Settings,
    pub pending: Vec<Alert>,
    pub snoozed_count: usize,
    pub last_errors: Vec<String>,
    pub last_dispatch_at: Option<i64>,
}
struct Inner {
    path: PathBuf,
    saved: Saved,
    last_errors: Vec<String>,
    last_dispatch_at: Option<i64>,
}
pub struct ReminderService {
    inner: Mutex<Inner>,
}
#[derive(Deserialize)]
struct ScheduledReminder {
    id: String,
    title: String,
    at: String,
    done: bool,
}
#[derive(Deserialize)]
struct Workspace {
    reminders: Vec<ScheduledReminder>,
    #[serde(default)]
    tasks: Vec<ScheduledTask>,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ScheduledTask {
    id: String,
    title: String,
    status: String,
    #[serde(default)]
    remind_at: String,
}

fn now() -> i64 {
    chrono::Utc::now().timestamp_millis()
}
fn reminder_key(id: &str, at: &str) -> String {
    format!("{id}\u{1f}{at}")
}
fn timestamp(at: &str) -> Option<i64> {
    chrono::DateTime::parse_from_rfc3339(at)
        .map(|d| d.timestamp_millis())
        .ok()
        .or_else(|| {
            ["%Y-%m-%dT%H:%M", "%Y-%m-%dT%H:%M:%S%.f"]
                .iter()
                .find_map(|format| {
                    NaiveDateTime::parse_from_str(at, format)
                        .ok()
                        .and_then(|d| Local.from_local_datetime(&d).earliest())
                        .map(|d| d.timestamp_millis())
                })
        })
}
impl ReminderService {
    pub fn new(app: &AppHandle) -> Result<Self, String> {
        let directory = app.path().app_data_dir().map_err(|e| e.to_string())?;
        fs::create_dir_all(&directory).map_err(|e| e.to_string())?;
        let path = directory.join("reminder-state.json");
        let (saved, errors) = match fs::read(&path) {
            Ok(bytes) => match serde_json::from_slice(&bytes) { Ok(saved) => (saved, vec![]), Err(_) => return Err("Trạng thái nhắc việc không hợp lệ. Hãy kiểm tra reminder-state.json; dữ liệu gốc được giữ nguyên.".into()) },
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => (Saved::default(), vec![]),
            Err(e) => return Err(format!("Không mở được trạng thái nhắc việc: {e}")),
        };
        Ok(Self {
            inner: Mutex::new(Inner {
                path: path.clone(),
                saved,
                last_errors: errors,
                last_dispatch_at: None,
            }),
        })
    }
    fn activate(&self, app: &AppHandle) -> Result<(), String> {
        let path = crate::account_directory(app)?.join("reminder-state.json");
        let mut inner = self.inner.lock().map_err(|e| e.to_string())?;
        if inner.path != path {
            let saved = match fs::read(&path) {
                Ok(bytes) => serde_json::from_slice(&bytes)
                    .map_err(|_| "Trạng thái nhắc việc tài khoản không hợp lệ")?,
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => Saved::default(),
                Err(e) => return Err(e.to_string()),
            };
            inner.path = path;
            inner.saved = saved;
            inner.last_errors.clear();
            inner.last_dispatch_at = None;
            let snapshot = Self::snapshot(&inner);
            drop(inner);
            let _ = app.emit("reminders:changed", snapshot);
        }
        Ok(())
    }
    fn persist(&self, inner: &Inner) -> Result<(), String> {
        use std::io::Write;
        let temp = inner.path.with_extension("tmp");
        let bytes = serde_json::to_vec_pretty(&inner.saved).map_err(|e| e.to_string())?;
        let mut file = fs::File::create(&temp).map_err(|e| e.to_string())?;
        file.write_all(&bytes).map_err(|e| e.to_string())?;
        file.sync_all().map_err(|e| e.to_string())?;
        drop(file);
        fs::rename(temp, &inner.path).map_err(|e| e.to_string())
    }
    fn snapshot(inner: &Inner) -> Snapshot {
        Snapshot {
            settings: inner.saved.settings.clone(),
            pending: inner.saved.pending.clone(),
            snoozed_count: inner.saved.snoozed.len(),
            last_errors: inner.last_errors.clone(),
            last_dispatch_at: inner.last_dispatch_at,
        }
    }
    fn publish(&self, app: &AppHandle) {
        if !crate::google::has_session(&app.state::<crate::google::GoogleState>()) {
            return;
        }
        if let Ok(inner) = self.inner.lock() {
            let _ = app.emit("reminders:changed", Self::snapshot(&inner));
        }
    }
}

// All channels run independently: blocked Windows toasts never suppress the native popup or sound.
fn dispatch(app: &AppHandle, title: &str, settings: &Settings) {
    if !crate::google::has_session(&app.state::<crate::google::GoogleState>()) {
        return;
    }
    let mut errors = Vec::new();
    if settings.popup {
        if let Err(e) = show_popup(app) {
            errors.push(e);
        }
    }
    if settings.sound {
        if let Err(e) = play_sound() {
            errors.push(e);
        }
    }
    if settings.system_toast {
        if let Err(e) = system_toast(app, title) {
            errors.push(e);
        }
    }
    let service = app.state::<ReminderService>();
    if let Ok(mut inner) = service.inner.lock() {
        inner.last_dispatch_at = Some(now());
        inner.last_errors.extend(errors);
    }
    service.publish(app);
}
pub fn show_main(app: &AppHandle) -> Result<(), String> {
    let window = app
        .get_webview_window("main")
        .ok_or("Không tìm thấy cửa sổ EasyNote")?;
    window.show().map_err(|e| e.to_string())?;
    window.unminimize().map_err(|e| e.to_string())?;
    window.set_focus().map_err(|e| e.to_string())
}
fn show_popup(app: &AppHandle) -> Result<(), String> {
    crate::google::require_session(&app.state::<crate::google::GoogleState>())?;
    let window = app
        .get_webview_window("reminder")
        .ok_or("Không tìm thấy cửa sổ nhắc việc")?;
    window.set_always_on_top(true).map_err(|e| e.to_string())?;
    window.show().map_err(|e| e.to_string())?;
    window.unminimize().map_err(|e| e.to_string())?;
    window.set_focus().map_err(|e| e.to_string())
}
#[cfg(windows)]
fn play_sound() -> Result<(), String> {
    // Use Windows' configured alert sound independently of toast/Focus Assist settings.
    let result = unsafe {
        windows_sys::Win32::System::Diagnostics::Debug::MessageBeep(
            windows_sys::Win32::UI::WindowsAndMessaging::MB_ICONEXCLAMATION,
        )
    };
    if result == 0 {
        Err("Windows không phát được âm báo. Kiểm tra âm lượng và System Sounds.".into())
    } else {
        Ok(())
    }
}
#[cfg(not(windows))]
fn play_sound() -> Result<(), String> {
    Err("Âm báo desktop hiện hỗ trợ Windows".into())
}
#[cfg(windows)]
fn system_toast(app: &AppHandle, title: &str) -> Result<(), String> {
    use tauri_winrt_notification::Toast;
    let app_id = if cfg!(debug_assertions) {
        Toast::POWERSHELL_APP_ID
    } else {
        &app.config().identifier
    };
    // The explicit MessageBeep above owns the sound setting; keep the toast itself silent.
    Toast::new(app_id)
        .title("EasyNote · Đến giờ nhắc việc")
        .text1(title)
        .sound(None)
        .show()
        .map_err(|e| format!("Không gửi được thông báo Windows: {e}"))
}
#[cfg(not(windows))]
fn system_toast(app: &AppHandle, title: &str) -> Result<(), String> {
    use tauri_plugin_notification::NotificationExt;
    app.notification()
        .builder()
        .title("EasyNote · Đến giờ nhắc việc")
        .body(title)
        .show()
        .map_err(|e| e.to_string())
}

fn scan(saved: &mut Saved, reminders: &[ScheduledReminder], current: i64) -> Vec<Alert> {
    let keys: HashSet<String> = reminders
        .iter()
        .filter(|r| !r.done)
        .map(|r| reminder_key(&r.id, &r.at))
        .collect();
    saved.delivered.retain(|key| keys.contains(key));
    saved.snoozed.retain(|key, _| keys.contains(key));
    saved.pending.retain(|a| a.is_test || keys.contains(&a.key));
    for alert in saved.pending.iter_mut().filter(|a| !a.is_test) {
        if let Some(reminder) = reminders
            .iter()
            .find(|r| reminder_key(&r.id, &r.at) == alert.key)
        {
            alert.title.clone_from(&reminder.title);
        }
    }
    let mut alerts = Vec::new();
    for reminder in reminders.iter().filter(|r| !r.done) {
        let key = reminder_key(&reminder.id, &reminder.at);
        let due = match saved.snoozed.get(&key) {
            Some(until) => current >= *until,
            None => {
                !saved.delivered.contains(&key)
                    && timestamp(&reminder.at).is_some_and(|at| current >= at)
            }
        };
        if !due {
            continue;
        }
        saved.snoozed.remove(&key);
        saved.delivered.insert(key.clone());
        let alert = Alert {
            key: key.clone(),
            id: reminder.id.clone(),
            title: reminder.title.clone(),
            at: reminder.at.clone(),
            created_at: current,
            is_test: false,
        };
        saved.pending.retain(|a| a.key != key);
        saved.pending.push(alert.clone());
        alerts.push(alert);
    }
    alerts
}
pub fn start(app: AppHandle) {
    std::thread::spawn(move || {
        let mut first = true;
        loop {
            std::thread::sleep(Duration::from_secs(1));
            if !crate::google::has_session(&app.state::<crate::google::GoogleState>()) {
                continue;
            }
            let service = app.state::<ReminderService>();
            if service.activate(&app).is_err() {
                continue;
            }
            let Ok(directory) = crate::account_directory(&app) else {
                continue;
            };
            let path = directory.join("workspace.json");
            let workspace = fs::read(&path)
                .ok()
                .and_then(|bytes| serde_json::from_slice::<Workspace>(&bytes).ok());
            if let Some(mut workspace) = workspace {
                workspace.reminders.extend(
                    workspace
                        .tasks
                        .into_iter()
                        .filter(|t| !t.remind_at.is_empty())
                        .map(|t| ScheduledReminder {
                            id: format!("task:{}", t.id),
                            title: t.title,
                            at: t.remind_at,
                            done: t.status == "done",
                        }),
                );
                let Ok(mut inner) = service.inner.lock() else {
                    continue;
                };
                let before = serde_json::to_vec(&inner.saved).unwrap_or_default();
                let alerts = scan(&mut inner.saved, &workspace.reminders, now());
                let changed = before != serde_json::to_vec(&inner.saved).unwrap_or_default();
                if changed {
                    if let Err(e) = service.persist(&inner) {
                        inner.last_errors =
                            vec![format!("Không lưu được trạng thái nhắc việc: {e}")];
                    }
                }
                let settings = inner.saved.settings.clone();
                let restore_popup = first && !inner.saved.pending.is_empty() && settings.popup;
                first = false;
                drop(inner);
                if changed {
                    service.publish(&app);
                }
                if !alerts.is_empty() {
                    let title = if alerts.len() == 1 {
                        alerts[0].title.clone()
                    } else {
                        format!("{} việc đến hạn · {}", alerts.len(), alerts[0].title)
                    };
                    dispatch(&app, &title, &settings);
                } else if restore_popup {
                    let _ = show_popup(&app);
                }
            }
        }
    });
}
#[tauri::command]
pub fn reminders_snapshot(
    app: AppHandle,
    service: tauri::State<ReminderService>,
    auth: tauri::State<crate::google::GoogleState>,
) -> Result<Snapshot, String> {
    crate::google::require_session(&auth)?;
    service.activate(&app)?;
    service
        .inner
        .lock()
        .map(|inner| ReminderService::snapshot(&inner))
        .map_err(|e| e.to_string())
}
#[tauri::command]
pub fn reminders_settings(
    app: AppHandle,
    service: tauri::State<ReminderService>,
    settings: Settings,
) -> Result<Snapshot, String> {
    crate::google::require_session(&app.state::<crate::google::GoogleState>())?;
    service.activate(&app)?;
    let mut inner = service.inner.lock().map_err(|e| e.to_string())?;
    let previous = inner.saved.settings.clone();
    inner.saved.settings = settings;
    if let Err(e) = service.persist(&inner) {
        inner.saved.settings = previous;
        return Err(e);
    }
    let snapshot = ReminderService::snapshot(&inner);
    drop(inner);
    service.publish(&app);
    Ok(snapshot)
}
#[tauri::command]
pub fn reminders_test(
    auth: tauri::State<crate::google::GoogleState>,
    app: AppHandle,
    service: tauri::State<ReminderService>,
) -> Result<Snapshot, String> {
    crate::google::require_session(&auth)?;
    service.activate(&app)?;
    let at = now();
    let mut inner = service.inner.lock().map_err(|e| e.to_string())?;
    let alert = Alert {
        key: format!("test:{at}"),
        id: String::new(),
        title: "Thử nhắc việc · Popup và âm báo EasyNote".into(),
        at: Local::now().to_rfc3339(),
        created_at: at,
        is_test: true,
    };
    inner.saved.pending.retain(|a| !a.is_test);
    inner.saved.pending.push(alert);
    inner.last_errors.clear();
    if let Err(e) = service.persist(&inner) {
        inner.last_errors.push(e);
    }
    let settings = inner.saved.settings.clone();
    drop(inner);
    dispatch(
        &app,
        "Đây là thông báo thử. Hãy kiểm tra cửa sổ nhắc việc và âm báo.",
        &settings,
    );
    reminders_snapshot(app, service, auth)
}
#[tauri::command]
pub fn reminders_action(
    app: AppHandle,
    service: tauri::State<ReminderService>,
    key: String,
    action: String,
) -> Result<Snapshot, String> {
    crate::google::require_session(&app.state::<crate::google::GoogleState>())?;
    service.activate(&app)?;
    if action != "dismiss" && action != "snooze" {
        return Err("Thao tác nhắc việc không hợp lệ".into());
    }
    let mut inner = service.inner.lock().map_err(|e| e.to_string())?;
    let alert = inner
        .saved
        .pending
        .iter()
        .find(|a| a.key == key)
        .cloned()
        .ok_or("Nhắc việc này đã được xử lý")?;
    if action == "snooze" && alert.is_test {
        return Err("Thông báo thử không cần nhắc lại".into());
    }
    let previous = inner.saved.clone();
    inner.saved.pending.retain(|a| a.key != key);
    if action == "snooze" {
        inner.saved.snoozed.insert(key, now() + 5 * 60 * 1000);
    }
    if let Err(e) = service.persist(&inner) {
        inner.saved = previous;
        return Err(e);
    }
    let snapshot = ReminderService::snapshot(&inner);
    drop(inner);
    service.publish(&app);
    if snapshot.pending.is_empty() {
        if let Some(window) = app.get_webview_window("reminder") {
            let _ = window.hide();
        }
    }
    Ok(snapshot)
}
#[tauri::command]
pub fn reminders_show(app: AppHandle) -> Result<(), String> {
    show_popup(&app)
}
#[tauri::command]
pub fn reminders_hide(app: AppHandle) -> Result<(), String> {
    app.get_webview_window("reminder")
        .ok_or("Không tìm thấy cửa sổ nhắc việc")?
        .hide()
        .map_err(|e| e.to_string())
}
#[tauri::command]
pub fn reminders_open_main(app: AppHandle, id: String) -> Result<(), String> {
    show_main(&app)?;
    app.emit_to("main", "reminders:open", id)
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn reminder() -> ScheduledReminder {
        ScheduledReminder {
            id: "one".into(),
            title: "Gọi khách".into(),
            at: "2026-12-04T09:00:00+07:00".into(),
            done: false,
        }
    }
    #[test]
    fn due_once_across_restart_and_snooze() {
        let r = reminder();
        let current = timestamp(&r.at).unwrap();
        let mut saved = Saved::default();
        assert!(scan(&mut saved, &[reminder()], current - 1).is_empty());
        assert_eq!(scan(&mut saved, &[reminder()], current).len(), 1);
        let mut restarted: Saved =
            serde_json::from_slice(&serde_json::to_vec(&saved).unwrap()).unwrap();
        assert!(scan(&mut restarted, &[reminder()], current + 1000).is_empty());
        let key = reminder_key(&r.id, &r.at);
        restarted.pending.clear();
        restarted.snoozed.insert(key, current + 300000);
        assert!(scan(&mut restarted, &[reminder()], current + 299999).is_empty());
        assert_eq!(
            scan(&mut restarted, &[reminder()], current + 300000).len(),
            1
        );
    }
    #[test]
    fn completed_deleted_or_rescheduled_reminders_clear_stale_alerts() {
        let mut saved = Saved::default();
        let current = timestamp(&reminder().at).unwrap();
        scan(&mut saved, &[reminder()], current);
        let mut done = reminder();
        done.done = true;
        assert!(scan(&mut saved, &[done], current).is_empty());
        assert!(saved.pending.is_empty());
        scan(&mut saved, &[reminder()], current);
        assert!(scan(&mut saved, &[], current).is_empty());
        assert!(saved.pending.is_empty());
        let mut later = reminder();
        later.at = "2099-01-01T10:00:00+07:00".into();
        assert!(scan(&mut saved, &[later], current).is_empty());
    }
}
