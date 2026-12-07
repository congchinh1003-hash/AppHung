use serde_json::Value;
use std::{fs, path::PathBuf, sync::Mutex};
use tauri::Manager;
mod drive;
mod google;
mod reminders;

struct StorageLock(Mutex<()>);

pub(crate) fn account_directory(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    use sha2::{Digest, Sha256};
    let email = google::account_email(&app.state::<google::GoogleState>())?;
    let root = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let directory = root.join("accounts").join(format!(
        "{:x}",
        Sha256::digest(email.to_lowercase().as_bytes())
    ));
    fs::create_dir_all(&directory).map_err(|e| e.to_string())?;
    Ok(directory)
}
fn data_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(account_directory(app)?.join("workspace.json"))
}

#[tauri::command]
fn load_workspace(
    app: tauri::AppHandle,
    lock: tauri::State<StorageLock>,
    auth: tauri::State<google::GoogleState>,
) -> Result<Option<Value>, String> {
    google::require_session(&auth)?;
    let _guard = lock.0.lock().map_err(|e| e.to_string())?;
    let path = data_path(&app)?;
    // Claim the legacy local workspace for the first account only. Never copy it into another account.
    let root = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let legacy = root.join("workspace.json");
    let owner = root.join("legacy-owner.txt");
    if !path.exists() && legacy.exists() {
        let email = google::account_email(&auth)?;
        use std::io::Write;
        if !owner.exists() {
            let mut marker = fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&owner)
                .map_err(|e| e.to_string())?;
            marker
                .write_all(email.as_bytes())
                .map_err(|e| e.to_string())?;
            marker.sync_all().map_err(|e| e.to_string())?;
        }
        if fs::read_to_string(&owner).map_err(|e| e.to_string())? == email {
            fs::copy(legacy, &path).map_err(|e| e.to_string())?;
        }
    }
    match fs::read_to_string(path) {
        Ok(content) => serde_json::from_str(&content)
            .map(Some)
            .map_err(|e| format!("Không đọc được dữ liệu: {e}")),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
fn save_workspace(
    app: tauri::AppHandle,
    lock: tauri::State<StorageLock>,
    data: Value,
    auth: tauri::State<google::GoogleState>,
) -> Result<(), String> {
    google::require_session(&auth)?;
    let _guard = lock.0.lock().map_err(|e| e.to_string())?;
    if data.get("version").and_then(Value::as_u64) != Some(1)
        || [
            "projects",
            "tasks",
            "notes",
            "checklists",
            "meetings",
            "reminders",
        ]
        .iter()
        .any(|key| !data.get(key).is_some_and(Value::is_array))
    {
        return Err("Định dạng dữ liệu không hợp lệ".into());
    }
    let path = data_path(&app)?;
    let temporary = path.with_extension("tmp");
    let content = serde_json::to_vec_pretty(&data).map_err(|e| e.to_string())?;
    // Flush the new snapshot before replacing the current file. Keep the previous snapshot for recovery.
    use std::io::Write;
    let mut file = fs::File::create(&temporary).map_err(|e| e.to_string())?;
    file.write_all(&content).map_err(|e| e.to_string())?;
    file.sync_all().map_err(|e| e.to_string())?;
    drop(file);
    if path.exists() {
        fs::copy(&path, path.with_extension("backup.json")).map_err(|e| e.to_string())?;
    }
    fs::rename(temporary, path).map_err(|e| e.to_string())
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            let _ = reminders::show_main(app);
        }))
        .manage(StorageLock(Mutex::new(())))
        .manage(google::GoogleState::default())
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            use tauri::{
                menu::{Menu, MenuItem},
                tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
            };
            app.manage(reminders::ReminderService::new(app.handle())?);
            let show = MenuItem::with_id(app, "show", "Mở EasyNote", true, None::<&str>)?;
            let alerts = MenuItem::with_id(app, "alerts", "Xem nhắc việc", true, None::<&str>)?;
            let quit = MenuItem::with_id(
                app,
                "quit",
                "Thoát EasyNote (dừng nhắc việc)",
                true,
                None::<&str>,
            )?;
            let menu = Menu::with_items(app, &[&show, &alerts, &quit])?;
            let mut tray = TrayIconBuilder::with_id("easynote-tray")
                .menu(&menu)
                .tooltip("EasyNote · Nhắc việc đang chạy")
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        let _ = reminders::show_main(app);
                    }
                    "alerts" => {
                        let _ = reminders::reminders_show(app.clone());
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if matches!(
                        event,
                        TrayIconEvent::Click {
                            button: MouseButton::Left,
                            button_state: MouseButtonState::Up,
                            ..
                        }
                    ) {
                        let _ = reminders::show_main(tray.app_handle());
                    }
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;
            reminders::start(app.handle().clone());
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" || window.label() == "reminder" {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            drive::drive_index,
            drive::drive_read,
            drive::drive_publish,
            drive::sync_meta_load,
            drive::sync_meta_save,
            drive::sync_backup,
            load_workspace,
            save_workspace,
            google::google_status,
            google::google_session,
            google::google_connect,
            google::google_cancel,
            google::google_disconnect,
            google::google_sync,
            google::google_open_link,
            reminders::reminders_snapshot,
            reminders::reminders_settings,
            reminders::reminders_test,
            reminders::reminders_action,
            reminders::reminders_show,
            reminders::reminders_hide,
            reminders::reminders_open_main
        ])
        .run(tauri::generate_context!())
        .expect("Không thể khởi chạy EasyNote");
}
