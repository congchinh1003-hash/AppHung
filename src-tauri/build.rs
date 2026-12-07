fn main() {
    println!("cargo:rerun-if-env-changed=EASYNOTE_GOOGLE_CLIENT_JSON");
    if let Ok(raw) = std::env::var("EASYNOTE_GOOGLE_CLIENT_JSON") {
        if !raw.trim().is_empty() {
            // Only validate shape; never print OAuth credentials into build logs.
            let data: serde_json::Value =
                serde_json::from_str(&raw).expect("OAuth JSON is invalid");
            let installed = &data["installed"];
            assert!(
                installed["client_id"]
                    .as_str()
                    .is_some_and(|id| id.ends_with(".apps.googleusercontent.com")),
                "OAuth client must be a Desktop app"
            );
        }
    }
    tauri_build::build()
}
