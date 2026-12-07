use crate::google::{self, GoogleState};
use serde_json::{json, Value};
use std::{fs, io::Write};
use tauri::{AppHandle, State};

const NAME: &str = "easynote-snapshot-v1.json";
const MAX_BYTES: usize = 10 * 1024 * 1024;

async fn response(response: reqwest::Response) -> Result<Value, String> {
    let status = response.status();
    if !status.is_success() {
        return Err(match status.as_u16() {
            401 | 403 => "Google Drive chưa được cấp quyền hoặc API chưa bật. Bật Google Drive API, đăng xuất rồi đăng nhập lại để cấp quyền đồng bộ.".into(),
            429 => "Google Drive đang giới hạn lượt gọi. Dữ liệu vẫn lưu trên máy; sẽ thử lại sau.".into(),
            _ => format!("Google Drive trả lỗi {status}. Dữ liệu trên máy được giữ nguyên."),
        });
    }
    if response
        .content_length()
        .is_some_and(|size| size > MAX_BYTES as u64)
    {
        return Err("Phiên bản Drive vượt giới hạn 10 MB".into());
    }
    let bytes = response
        .bytes()
        .await
        .map_err(|_| "Không tải được dữ liệu Drive")?;
    if bytes.len() > MAX_BYTES {
        return Err("Phiên bản Drive vượt giới hạn 10 MB".into());
    }
    serde_json::from_slice(&bytes).map_err(|_| "Dữ liệu Google Drive không hợp lệ".into())
}
fn check_account(state: &GoogleState, email: &str) -> Result<(), String> {
    if google::account_email(state)? != email {
        return Err("Tài khoản đã thay đổi. Hãy mở lại EasyNote.".into());
    }
    Ok(())
}
fn valid_id(id: &str) -> Result<(), String> {
    if id.is_empty()
        || id.len() > 200
        || !id
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || c == b'_' || c == b'-')
    {
        return Err("ID phiên bản Drive không hợp lệ".into());
    }
    Ok(())
}

#[tauri::command]
pub async fn drive_index(state: State<'_, GoogleState>, email: String) -> Result<Value, String> {
    let _guard = state.gate.lock().await;
    check_account(&state, &email)?;
    let client = google::http()?;
    let credentials = google::access_token(&client).await?;
    let mut files = vec![];
    let mut page = String::new();
    loop {
        let mut request = client
            .get("https://www.googleapis.com/drive/v3/files")
            .bearer_auth(&credentials.access_token)
            .query(&[
                ("spaces", "appDataFolder"),
                (
                    "q",
                    "trashed = false and name = 'easynote-snapshot-v1.json'",
                ),
                ("fields", "nextPageToken,files(id,description,createdTime)"),
                ("pageSize", "1000"),
            ]);
        if !page.is_empty() {
            request = request.query(&[("pageToken", &page)]);
        }
        let data = response(
            request
                .send()
                .await
                .map_err(|_| "Không kết nối được Google Drive")?,
        )
        .await?;
        files.extend(
            data["files"]
                .as_array()
                .ok_or("Danh sách Drive không hợp lệ")?
                .iter()
                .cloned(),
        );
        page = data["nextPageToken"]
            .as_str()
            .unwrap_or_default()
            .to_string();
        if page.is_empty() {
            break;
        }
        if files.len() > 50000 {
            return Err("Lịch sử đồng bộ quá lớn. Hãy xuất sao lưu và liên hệ hỗ trợ.".into());
        }
    }
    Ok(json!(files))
}
#[tauri::command]
pub async fn drive_read(
    state: State<'_, GoogleState>,
    email: String,
    id: String,
) -> Result<Value, String> {
    let _guard = state.gate.lock().await;
    check_account(&state, &email)?;
    valid_id(&id)?;
    let client = google::http()?;
    let credentials = google::access_token(&client).await?;
    response(
        client
            .get(format!("https://www.googleapis.com/drive/v3/files/{id}"))
            .bearer_auth(&credentials.access_token)
            .query(&[("alt", "media")])
            .send()
            .await
            .map_err(|_| "Không tải được phiên bản Drive")?,
    )
    .await
}
#[tauri::command]
pub async fn drive_publish(
    state: State<'_, GoogleState>,
    email: String,
    parents: Vec<String>,
    workspace: Value,
) -> Result<Value, String> {
    let _guard = state.gate.lock().await;
    check_account(&state, &email)?;
    if parents.len() > 100 {
        return Err("Quá nhiều phiên bản xung đột; hãy khôi phục từng bản.".into());
    }
    for id in &parents {
        valid_id(id)?;
    }
    if workspace["version"] != 1 {
        return Err("Định dạng workspace không hợp lệ".into());
    }
    let payload = json!({"schema": 1, "workspace":workspace});
    let description = json!({"schema":1,"parents":parents}).to_string();
    if description.len() > 12000 {
        return Err("Lịch sử phiên bản quá lớn".into());
    }
    let metadata = json!({"name": NAME, "parents":["appDataFolder"], "description":description});
    let boundary = format!("easynote-{:x}", rand::random::<u128>());
    let body = format!("--{boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{metadata}\r\n--{boundary}\r\nContent-Type: application/json\r\n\r\n{payload}\r\n--{boundary}--\r\n");
    if body.len() > MAX_BYTES {
        return Err("Dữ liệu vượt giới hạn đồng bộ 10 MB. Hãy xuất sao lưu.".into());
    }
    let client = google::http()?;
    let credentials = google::access_token(&client).await?;
    // Create an immutable version. Simultaneous writers produce branches, never overwrite each other.
    response(
        client
            .post("https://www.googleapis.com/upload/drive/v3/files")
            .query(&[("uploadType", "multipart"), ("fields", "id")])
            .bearer_auth(&credentials.access_token)
            .header(
                "Content-Type",
                format!("multipart/related; boundary={boundary}"),
            )
            .body(body)
            .send()
            .await
            .map_err(|_| {
                "Chưa xác nhận được bản tải lên Drive. Sẽ kiểm tra lại trước khi thử tiếp."
            })?,
    )
    .await
}
#[tauri::command]
pub fn sync_meta_load(
    app: AppHandle,
    state: State<GoogleState>,
    email: String,
) -> Result<Value, String> {
    check_account(&state, &email)?;
    let path = crate::account_directory(&app)?.join("sync-meta.json");
    match fs::read(path) {
        Ok(bytes) => serde_json::from_slice(&bytes)
            .map_err(|_| "Trạng thái đồng bộ hỏng. Dữ liệu được giữ nguyên.".into()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Value::Null),
        Err(e) => Err(e.to_string()),
    }
}
#[tauri::command]
pub fn sync_meta_save(
    app: AppHandle,
    state: State<GoogleState>,
    email: String,
    meta: Value,
) -> Result<(), String> {
    check_account(&state, &email)?;
    let path = crate::account_directory(&app)?.join("sync-meta.json");
    let temporary = path.with_extension("tmp");
    let mut file = fs::File::create(&temporary).map_err(|e| e.to_string())?;
    file.write_all(&serde_json::to_vec(&meta).map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())?;
    file.sync_all().map_err(|e| e.to_string())?;
    drop(file);
    fs::rename(temporary, path).map_err(|e| e.to_string())
}
#[tauri::command]
pub fn sync_backup(
    app: AppHandle,
    state: State<GoogleState>,
    email: String,
    workspace: Value,
) -> Result<(), String> {
    check_account(&state, &email)?;
    let folder = crate::account_directory(&app)?.join("sync-backups");
    fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
    let path = folder.join(format!(
        "{}-{:x}.json",
        chrono::Utc::now().timestamp_millis(),
        rand::random::<u64>()
    ));
    let mut file = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(path)
        .map_err(|e| e.to_string())?;
    file.write_all(&serde_json::to_vec_pretty(&workspace).map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())?;
    file.sync_all().map_err(|e| e.to_string())
}
