use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use rand::{rngs::OsRng, RngCore};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    sync::atomic::{AtomicBool, Ordering},
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpListener,
    sync::Mutex,
};
use url::Url;

const SERVICE: &str = "vn.apphung.easynote.google";
const ACCOUNT: &str = "google-oauth";
const SCOPES: &str = "https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/drive.appdata";
#[derive(Default)]
pub struct GoogleState {
    pub(crate) gate: Mutex<()>,
    cancelled: AtomicBool,
    authenticated: AtomicBool,
}
pub fn require_session(state: &GoogleState) -> Result<(), String> {
    if state.authenticated.load(Ordering::SeqCst) {
        Ok(())
    } else {
        Err("Vui lòng đăng nhập Google để tiếp tục".into())
    }
}
pub fn has_session(state: &GoogleState) -> bool {
    state.authenticated.load(Ordering::SeqCst)
}
pub fn account_email(state: &GoogleState) -> Result<String, String> {
    require_session(state)?;
    read_credentials()?
        .map(|c| c.email)
        .ok_or("Chưa đăng nhập Google".into())
}
#[derive(Deserialize)]
struct ClientConfig {
    client_id: String,
    #[serde(default)]
    client_secret: String,
}
#[derive(Deserialize)]
struct BundledClient {
    installed: ClientConfig,
}
fn client_config() -> Result<ClientConfig, String> {
    let raw = option_env!("EASYNOTE_GOOGLE_CLIENT_JSON").unwrap_or("");
    if raw.trim().is_empty() {
        return Err("Bản EasyNote này chưa được nhà phát triển kích hoạt đăng nhập Google. Vui lòng dùng bản phát hành đã cấu hình đăng nhập.".into());
    }
    let config = serde_json::from_str::<BundledClient>(raw)
        .map_err(|_| {
            "Cấu hình đăng nhập trong bản phát hành không hợp lệ. Vui lòng liên hệ nhà phát triển."
        })?
        .installed;
    validate_client(&config.client_id)?;
    Ok(config)
}
#[tauri::command]
pub async fn google_session(state: tauri::State<'_, GoogleState>) -> Result<Status, String> {
    let _guard = state
        .gate
        .try_lock()
        .map_err(|_| "Google đang xử lý yêu cầu khác".to_string())?;
    state.authenticated.store(false, Ordering::SeqCst);
    if read_credentials()?.is_none() {
        return Ok(Status {
            connected: false,
            email: String::new(),
        });
    }
    let client = http()?;
    let credentials = access_token(&client).await?;
    let profile = get(
        &client,
        &credentials.access_token,
        "https://www.googleapis.com/oauth2/v2/userinfo",
    )
    .await?;
    let email = profile["email"]
        .as_str()
        .filter(|email| *email == credentials.email)
        .ok_or("Không xác thực được tài khoản Google. Vui lòng đăng nhập lại.")?
        .to_string();
    state.authenticated.store(true, Ordering::SeqCst);
    Ok(Status {
        connected: true,
        email,
    })
}
#[derive(Serialize, Deserialize)]
pub(crate) struct Credentials {
    client_id: String,
    client_secret: String,
    pub(crate) access_token: String,
    refresh_token: String,
    expires_at: u64,
    pub(crate) email: String,
}
#[derive(Serialize)]
pub struct Status {
    connected: bool,
    email: String,
}
fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}
pub(crate) fn http() -> Result<Client, String> {
    Client::builder()
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|_| "Không thể khởi tạo kết nối HTTPS".into())
}
fn entry() -> Result<keyring::Entry, String> {
    keyring::Entry::new(SERVICE, ACCOUNT)
        .map_err(|_| "Không mở được Windows Credential Manager".into())
}
fn read_credentials() -> Result<Option<Credentials>, String> {
    match entry()?.get_password() {
        Ok(text) => serde_json::from_str(&text).map(Some).map_err(|_| {
            "Thông tin kết nối Google không hợp lệ. Hãy ngắt kết nối rồi đăng nhập lại.".into()
        }),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(_) => Err("Không đọc được thông tin Google trong kho xác thực của hệ điều hành".into()),
    }
}
fn write_credentials(value: &Credentials) -> Result<(), String> {
    let text = serde_json::to_string(value)
        .map_err(|_| "Không chuẩn bị được thông tin kết nối".to_string())?;
    entry()?
        .set_password(&text)
        .map_err(|_| "Không lưu được kết nối vào Windows Credential Manager".into())
}
fn random_urlsafe() -> String {
    let mut bytes = [0u8; 32];
    OsRng.fill_bytes(&mut bytes);
    URL_SAFE_NO_PAD.encode(bytes)
}
fn validate_client(client_id: &str) -> Result<(), String> {
    if client_id.len() > 250
        || !client_id.ends_with(".apps.googleusercontent.com")
        || !client_id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"-._".contains(&b))
    {
        return Err(
            "Google Client ID không hợp lệ. Hãy nhập cấu hình OAuth Desktop từ Google Cloud."
                .into(),
        );
    }
    Ok(())
}
async fn json_response(response: reqwest::Response) -> Result<Value, String> {
    let status = response.status();
    if !status.is_success() {
        return Err(match status.as_u16() {
            400 => "Google từ chối yêu cầu. Vui lòng đăng nhập lại hoặc liên hệ nhà phát triển.".into(),
            401 => "Phiên Google hết hạn hoặc đã bị thu hồi. Hãy ngắt kết nối và đăng nhập lại.".into(),
            403 => "Google chưa cho phép truy cập. Hãy cấp các quyền được yêu cầu khi đăng nhập; nếu vẫn lỗi, liên hệ nhà phát triển.".into(),
            429 => "Đã vượt giới hạn Google API. Vui lòng thử lại sau.".into(),
            _ => format!("Google API trả lỗi HTTP {}. Vui lòng thử lại.", status.as_u16()),
        });
    }
    response
        .json()
        .await
        .map_err(|_| "Google trả dữ liệu không hợp lệ".into())
}
async fn get(client: &Client, token: &str, url: &str) -> Result<Value, String> {
    let response = client
        .get(url)
        .bearer_auth(token)
        .send()
        .await
        .map_err(|_| "Không kết nối được Google. Kiểm tra Internet rồi thử lại.".to_string())?;
    json_response(response).await
}
fn callback_code(target: &str, expected_state: &str) -> Result<Option<String>, String> {
    let url = Url::parse(&format!("http://127.0.0.1{target}"))
        .map_err(|_| "Callback OAuth không hợp lệ".to_string())?;
    if url.path() != "/oauth/callback" {
        return Ok(None);
    }
    let values: std::collections::HashMap<_, _> = url.query_pairs().into_owned().collect();
    if values.get("state").map(String::as_str) != Some(expected_state) {
        return Ok(None);
    }
    if values.contains_key("error") {
        return Err("Bạn đã hủy hoặc chưa cấp quyền truy cập Google".into());
    }
    match values.get("code") {
        Some(code) if !code.is_empty() && code.len() < 4096 => Ok(Some(code.clone())),
        _ => Err("Google không trả mã xác thực".into()),
    }
}
async fn wait_for_code(
    listener: TcpListener,
    state: &str,
    app_state: &GoogleState,
) -> Result<String, String> {
    let deadline = tokio::time::Instant::now() + Duration::from_secs(180);
    loop {
        if app_state.cancelled.load(Ordering::SeqCst) {
            return Err("Đã hủy đăng nhập Google".into());
        }
        if tokio::time::Instant::now() >= deadline {
            return Err("Hết thời gian chờ đăng nhập Google (3 phút). Vui lòng thử lại.".into());
        }
        let accepted = tokio::time::timeout(Duration::from_millis(300), listener.accept()).await;
        let Ok(Ok((mut stream, _))) = accepted else {
            continue;
        };
        let mut request = Vec::new();
        let read = tokio::time::timeout(Duration::from_secs(3), async {
            let mut buf = [0u8; 1024];
            while request.len() < 16384 {
                let size = stream.read(&mut buf).await?;
                if size == 0 {
                    break;
                }
                request.extend_from_slice(&buf[..size]);
                if request.windows(4).any(|w| w == b"\r\n\r\n") {
                    break;
                }
            }
            Ok::<(), std::io::Error>(())
        })
        .await;
        if !matches!(read, Ok(Ok(()))) {
            continue;
        }
        let request = String::from_utf8_lossy(&request);
        let mut line = request.lines().next().unwrap_or("").split_whitespace();
        if line.next() != Some("GET") {
            continue;
        }
        let result = callback_code(line.next().unwrap_or(""), state);
        let accepted = !matches!(result, Ok(None));
        let body = if accepted {
            "<!doctype html><html lang='vi'><meta charset='utf-8'><title>EasyNote</title><body style='font:16px system-ui;background:#132723;color:#d7efe7;padding:64px'><h1>EasyNote</h1><p>Da nhan ket qua dang nhap. Ban co the dong tab nay va tro ve EasyNote.</p></body></html>"
        } else {
            "Invalid OAuth callback"
        };
        let response = format!("HTTP/1.1 {}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nContent-Security-Policy: default-src 'none'; style-src 'unsafe-inline'\r\nConnection: close\r\n\r\n{}", if accepted { "200 OK" } else { "400 Bad Request" }, body.len(), body);
        let _ = tokio::time::timeout(
            Duration::from_secs(2),
            stream.write_all(response.as_bytes()),
        )
        .await;
        match result {
            Ok(Some(code)) => return Ok(code),
            Err(error) => return Err(error),
            Ok(None) => continue,
        }
    }
}

#[tauri::command]
pub async fn google_status(state: tauri::State<'_, GoogleState>) -> Result<Status, String> {
    let _guard = state
        .gate
        .try_lock()
        .map_err(|_| "Google đang xử lý yêu cầu khác".to_string())?;
    Ok(match read_credentials()? {
        Some(c) => Status {
            connected: true,
            email: c.email,
        },
        None => Status {
            connected: false,
            email: String::new(),
        },
    })
}
#[tauri::command]
pub fn google_cancel(state: tauri::State<GoogleState>) {
    state.cancelled.store(true, Ordering::SeqCst);
}
#[tauri::command]
pub async fn google_connect(state: tauri::State<'_, GoogleState>) -> Result<Status, String> {
    let config = client_config()?;
    let (client_id, client_secret) = (config.client_id, config.client_secret);
    let _guard = state
        .gate
        .try_lock()
        .map_err(|_| "Google đang xử lý yêu cầu khác".to_string())?;
    validate_client(&client_id)?;
    if client_secret.len() > 1024 {
        return Err("Client secret không hợp lệ".into());
    }
    state.cancelled.store(false, Ordering::SeqCst);
    let listener = TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|_| "Không mở được cổng đăng nhập cục bộ".to_string())?;
    let redirect = format!(
        "http://127.0.0.1:{}/oauth/callback",
        listener
            .local_addr()
            .map_err(|_| "Không đọc được cổng đăng nhập".to_string())?
            .port()
    );
    let verifier = random_urlsafe();
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
    let nonce = random_urlsafe();
    let mut auth = Url::parse("https://accounts.google.com/o/oauth2/v2/auth").unwrap();
    auth.query_pairs_mut().extend_pairs([
        ("client_id", client_id.as_str()),
        ("redirect_uri", redirect.as_str()),
        ("response_type", "code"),
        ("scope", SCOPES),
        ("state", nonce.as_str()),
        ("code_challenge", challenge.as_str()),
        ("code_challenge_method", "S256"),
        ("access_type", "offline"),
        ("prompt", "consent select_account"),
    ]);
    webbrowser::open(auth.as_str())
        .map_err(|_| "Không mở được trình duyệt đăng nhập Google".to_string())?;
    let code = wait_for_code(listener, &nonce, &state).await?;
    if state.cancelled.load(Ordering::SeqCst) {
        return Err("Đã hủy đăng nhập Google".into());
    }
    let client = http()?;
    let response = client
        .post("https://oauth2.googleapis.com/token")
        .form(&[
            ("client_id", client_id.as_str()),
            ("client_secret", client_secret.as_str()),
            ("code", code.as_str()),
            ("redirect_uri", redirect.as_str()),
            ("code_verifier", verifier.as_str()),
            ("grant_type", "authorization_code"),
        ])
        .send()
        .await
        .map_err(|_| "Không đổi được mã đăng nhập Google. Vui lòng thử lại.".to_string())?;
    let token = json_response(response).await?;
    let access_token = token["access_token"]
        .as_str()
        .filter(|s| !s.is_empty())
        .ok_or("Google không trả access token")?
        .to_string();
    let refresh_token = token["refresh_token"].as_str().filter(|s| !s.is_empty()).ok_or("Google không trả refresh token. Hãy thu hồi quyền cũ trong tài khoản Google và kết nối lại.")?.to_string();
    let profile = get(
        &client,
        &access_token,
        "https://www.googleapis.com/oauth2/v2/userinfo",
    )
    .await?;
    let email = profile["email"]
        .as_str()
        .filter(|s| !s.is_empty())
        .ok_or("Chưa được cấp quyền xem địa chỉ email tài khoản Google")?
        .to_string();
    if state.cancelled.load(Ordering::SeqCst) {
        return Err("Đã hủy đăng nhập Google".into());
    }
    write_credentials(&Credentials {
        client_id,
        client_secret,
        access_token,
        refresh_token,
        expires_at: now()
            + token["expires_in"]
                .as_u64()
                .unwrap_or(3600)
                .saturating_sub(60),
        email: email.clone(),
    })?;
    state.authenticated.store(true, Ordering::SeqCst);
    Ok(Status {
        connected: true,
        email,
    })
}
#[tauri::command]
pub async fn google_disconnect(
    app: tauri::AppHandle,
    state: tauri::State<'_, GoogleState>,
) -> Result<(), String> {
    let _guard = state
        .gate
        .try_lock()
        .map_err(|_| "Hãy chờ yêu cầu Google hiện tại hoàn tất hoặc hủy đăng nhập".to_string())?;
    match entry()?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(_) => Err("Không xóa được kết nối Google khỏi kho xác thực".into()),
    }?;
    state.authenticated.store(false, Ordering::SeqCst);
    use tauri::{Emitter, Manager};
    if let Some(window) = app.get_webview_window("reminder") {
        let _ = window.hide();
    }
    let _ = app.emit("auth:logout", ());
    let _ = app.emit("reminders:changed", crate::reminders::Snapshot::default());
    Ok(())
}
pub(crate) async fn access_token(client: &Client) -> Result<Credentials, String> {
    let mut c = read_credentials()?.ok_or("Chưa kết nối Google")?;
    if c.expires_at <= now() {
        let response = client
            .post("https://oauth2.googleapis.com/token")
            .form(&[
                ("client_id", c.client_id.as_str()),
                ("client_secret", c.client_secret.as_str()),
                ("refresh_token", c.refresh_token.as_str()),
                ("grant_type", "refresh_token"),
            ])
            .send()
            .await
            .map_err(|_| "Không làm mới được phiên Google. Kiểm tra Internet.".to_string())?;
        let token = json_response(response).await?;
        c.access_token = token["access_token"]
            .as_str()
            .filter(|s| !s.is_empty())
            .ok_or("Phiên Google không hợp lệ. Hãy kết nối lại.")?
            .to_string();
        c.expires_at = now()
            + token["expires_in"]
                .as_u64()
                .unwrap_or(3600)
                .saturating_sub(60);
        if let Some(refresh) = token["refresh_token"].as_str() {
            c.refresh_token = refresh.to_string();
        }
        write_credentials(&c)?;
    }
    Ok(c)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    email: String,
    calendars: Vec<Value>,
    events: Vec<Value>,
    messages: Vec<Value>,
    synced_at: String,
    warnings: Vec<String>,
}
async fn calendars(client: &Client, token: &str) -> Result<Vec<Value>, String> {
    let mut values = Vec::new();
    let mut page = String::new();
    loop {
        let mut url =
            Url::parse("https://www.googleapis.com/calendar/v3/users/me/calendarList").unwrap();
        url.query_pairs_mut().append_pair("maxResults", "250");
        if !page.is_empty() {
            url.query_pairs_mut().append_pair("pageToken", &page);
        }
        let result = get(client, token, url.as_str()).await?;
        if let Some(items) = result["items"].as_array() {
            for c in items {
                if let Some(id) = c["id"].as_str() {
                    values.push(json!({"id": id, "summary": c["summary"].as_str().unwrap_or(id), "backgroundColor": c["backgroundColor"].as_str().unwrap_or("#629d8d"), "primary": c["primary"].as_bool().unwrap_or(false) }));
                }
            }
        }
        page = result["nextPageToken"].as_str().unwrap_or("").to_string();
        if page.is_empty() {
            break;
        }
        if values.len() >= 1000 {
            return Err(
                "Tài khoản có quá nhiều lịch (trên 1000). Hãy giảm số lịch theo dõi.".into(),
            );
        }
    }
    Ok(values)
}
async fn events(
    client: &Client,
    token: &str,
    id: &str,
    name: &str,
) -> Result<(Vec<Value>, bool), String> {
    let mut url = Url::parse("https://www.googleapis.com/calendar/v3/calendars/").unwrap();
    url.path_segments_mut()
        .map_err(|_| "Đường dẫn lịch không hợp lệ")?
        .pop_if_empty()
        .push(id)
        .push("events");
    let from = chrono::Utc::now();
    let until = from + chrono::Duration::days(90);
    url.query_pairs_mut().extend_pairs([
        ("singleEvents", "true"),
        ("orderBy", "startTime"),
        ("maxResults", "250"),
        ("timeMin", from.to_rfc3339().as_str()),
        ("timeMax", until.to_rfc3339().as_str()),
    ]);
    let mut values = Vec::new();
    loop {
        let result = get(client, token, url.as_str()).await?;
        if let Some(items) = result["items"].as_array() {
            for e in items {
                if e["status"].as_str() == Some("cancelled") {
                    continue;
                }
                let Some(event_id) = e["id"].as_str() else {
                    continue;
                };
                let start = e["start"]["dateTime"]
                    .as_str()
                    .or_else(|| e["start"]["date"].as_str())
                    .unwrap_or("");
                if start.is_empty() {
                    continue;
                }
                values.push(json!({ "id": event_id, "calendarId": id, "calendarName": name, "summary": e["summary"].as_str().unwrap_or("(Không có tiêu đề)"), "start": start, "end": e["end"]["dateTime"].as_str().or_else(|| e["end"]["date"].as_str()).unwrap_or(""), "location": e["location"].as_str().unwrap_or(""), "link": e["htmlLink"].as_str().unwrap_or("") }));
            }
        }
        let next = result["nextPageToken"].as_str().unwrap_or("");
        if values.len() > 500 {
            values.truncate(500);
            return Ok((values, true));
        }
        if next.is_empty() {
            return Ok((values, false));
        }
        if values.len() >= 500 {
            return Ok((values, true));
        }
        let mut pairs: Vec<(String, String)> = url
            .query_pairs()
            .into_owned()
            .filter(|(k, _)| k != "pageToken")
            .collect();
        pairs.push(("pageToken".into(), next.into()));
        url.set_query(None);
        url.query_pairs_mut().extend_pairs(pairs);
    }
}
fn mail_header(message: &Value, name: &str) -> String {
    message["payload"]["headers"]
        .as_array()
        .and_then(|headers| {
            headers.iter().find(|h| {
                h["name"]
                    .as_str()
                    .is_some_and(|n| n.eq_ignore_ascii_case(name))
            })
        })
        .and_then(|h| h["value"].as_str())
        .unwrap_or("")
        .to_string()
}
async fn mails(client: &Client, token: &str) -> Result<(Vec<Value>, usize), String> {
    let list = get(
        client,
        token,
        "https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=10&labelIds=INBOX",
    )
    .await?;
    let mut values = Vec::new();
    let mut failed = 0;
    if let Some(messages) = list["messages"].as_array() {
        for m in messages {
            let Some(id) = m["id"]
                .as_str()
                .filter(|s| s.bytes().all(|b| b.is_ascii_hexdigit()))
            else {
                continue;
            };
            let url = format!("https://gmail.googleapis.com/gmail/v1/users/me/messages/{id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date");
            let message = match get(client, token, &url).await {
                Ok(m) => m,
                Err(_) => {
                    failed += 1;
                    continue;
                }
            };
            let timestamp = message["internalDate"]
                .as_str()
                .and_then(|s| s.parse::<i64>().ok())
                .and_then(chrono::DateTime::from_timestamp_millis)
                .map(|d| d.to_rfc3339())
                .unwrap_or_default();
            values.push(json!({"id": id, "threadId": message["threadId"].as_str().unwrap_or(id), "subject": mail_header(&message, "Subject"), "from": mail_header(&message, "From"), "snippet": message["snippet"].as_str().unwrap_or(""), "date": timestamp, "unread": message["labelIds"].as_array().is_some_and(|ids| ids.iter().any(|id| id.as_str() == Some("UNREAD"))) }));
        }
    }
    Ok((values, failed))
}
#[tauri::command]
pub async fn google_sync(
    state: tauri::State<'_, GoogleState>,
    calendar_ids: Vec<String>,
) -> Result<Snapshot, String> {
    require_session(&state)?;
    let _guard = state
        .gate
        .try_lock()
        .map_err(|_| "Google đang xử lý yêu cầu khác".to_string())?;
    if calendar_ids.len() > 20 || calendar_ids.iter().any(|id| id.len() > 1024) {
        return Err("Mỗi lần có thể lấy tối đa 20 lịch".into());
    }
    let client = http()?;
    let credentials = access_token(&client).await?;
    let token = credentials.access_token.as_str();
    let mut snapshot = Snapshot {
        email: credentials.email,
        calendars: vec![],
        events: vec![],
        messages: vec![],
        synced_at: chrono::Utc::now().to_rfc3339(),
        warnings: vec![],
    };
    match calendars(&client, token).await {
        Ok(list) => snapshot.calendars = list,
        Err(e) => snapshot.warnings.push(format!("Google Calendar: {e}")),
    }
    let ids: std::collections::BTreeSet<_> = calendar_ids
        .into_iter()
        .map(|id| {
            if id == "primary" {
                snapshot
                    .calendars
                    .iter()
                    .find(|c| c["primary"].as_bool() == Some(true))
                    .and_then(|c| c["id"].as_str())
                    .unwrap_or("primary")
                    .to_string()
            } else {
                id
            }
        })
        .collect();
    for id in ids {
        let name = snapshot
            .calendars
            .iter()
            .find(|c| c["id"].as_str() == Some(&id))
            .and_then(|c| c["summary"].as_str())
            .unwrap_or(&id)
            .to_string();
        match events(&client, token, &id, &name).await {
            Ok((events, truncated)) => {
                snapshot.events.extend(events);
                if truncated {
                    snapshot.warnings.push(format!(
                        "Lịch {name}: chỉ lấy 500 sự kiện đầu tiên trong 90 ngày."
                    ));
                }
            }
            Err(e) => snapshot.warnings.push(format!("Lịch {name}: {e}")),
        }
    }
    snapshot
        .events
        .sort_by_key(|event| event_time(event["start"].as_str().unwrap_or("")));
    match mails(&client, token).await {
        Ok((messages, failed)) => {
            snapshot.messages = messages;
            if failed > 0 {
                snapshot.warnings.push(format!(
                    "Không đọc được {failed} email. Vui lòng thử lấy dữ liệu lại."
                ));
            }
        }
        Err(e) => snapshot.warnings.push(format!("Gmail: {e}")),
    }
    Ok(snapshot)
}
#[tauri::command]
pub fn google_open_link(url: String) -> Result<(), String> {
    let parsed = Url::parse(&url).map_err(|_| "Liên kết không hợp lệ".to_string())?;
    let allowed = [
        "accounts.google.com",
        "myaccount.google.com",
        "console.cloud.google.com",
        "developers.google.com",
        "mail.google.com",
        "calendar.google.com",
        "www.google.com",
    ];
    if parsed.scheme() != "https"
        || parsed.port().is_some_and(|port| port != 443)
        || !parsed.host_str().is_some_and(|h| allowed.contains(&h))
        || !parsed.username().is_empty()
        || parsed.password().is_some()
    {
        return Err("Liên kết Google không được hỗ trợ".into());
    }
    webbrowser::open(parsed.as_str())
        .map(|_| ())
        .map_err(|_| "Không mở được trình duyệt".into())
}

fn event_time(start: &str) -> i64 {
    chrono::DateTime::parse_from_rfc3339(start)
        .map(|d| d.timestamp())
        .ok()
        .or_else(|| {
            chrono::NaiveDate::parse_from_str(start, "%Y-%m-%d")
                .ok()
                .and_then(|d| d.and_hms_opt(0, 0, 0))
                .map(|d| d.and_utc().timestamp())
        })
        .unwrap_or(i64::MAX)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_callback_with_wrong_state_or_path() {
        assert_eq!(
            callback_code("/oauth/callback?state=wrong&code=secret", "expected").unwrap(),
            None
        );
        assert_eq!(
            callback_code("/favicon.ico?state=expected&code=secret", "expected").unwrap(),
            None
        );
        assert_eq!(
            callback_code("/oauth/callback?state=expected&code=valid", "expected").unwrap(),
            Some("valid".into())
        );
        assert!(callback_code(
            "/oauth/callback?state=expected&error=access_denied",
            "expected"
        )
        .is_err());
    }
    #[test]
    fn validates_google_client_and_pkce() {
        assert!(validate_client("123-abc.apps.googleusercontent.com").is_ok());
        assert!(validate_client("https://example.com").is_err());
        let verifier = random_urlsafe();
        assert_eq!(verifier.len(), 43);
        assert_eq!(
            URL_SAFE_NO_PAD.encode(Sha256::digest(
                b"dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
            )),
            "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
        );
    }
    #[test]
    fn compares_events_across_timezones() {
        assert!(event_time("2026-12-10T14:00:00+07:00") < event_time("2026-12-10T09:00:00Z"));
        assert!(event_time("2026-12-10") < event_time("2026-12-10T09:00:00Z"));
    }
}
