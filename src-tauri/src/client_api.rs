//! Local (127.0.0.1 only) API used by the Focus Client mod inside the running game:
//! account list + in-game account switching, console chat outbox, skin upload, ready ping.
//! Also: Mojang skin / cape commands for the launcher UI.

use crate::{tr, AppState};
use serde::Serialize;
use serde_json::{json, Value};
use std::sync::OnceLock;
use tauri::{AppHandle, Manager};
use tokio::io::{AsyncReadExt, AsyncWriteExt};

static ENDPOINT: OnceLock<(u16, String)> = OnceLock::new();

pub fn endpoint() -> Option<(u16, String)> {
    ENDPOINT.get().cloned()
}

pub fn start(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let Ok(listener) = tokio::net::TcpListener::bind("127.0.0.1:0").await else { return };
        let Ok(addr) = listener.local_addr() else { return };
        let _ = ENDPOINT.set((addr.port(), crate::random_string(40)));
        loop {
            let Ok((sock, peer)) = listener.accept().await else { continue };
            if !peer.ip().is_loopback() {
                continue;
            }
            let app = app.clone();
            tauri::async_runtime::spawn(async move {
                let _ = tokio::time::timeout(std::time::Duration::from_secs(30), handle(app, sock)).await;
            });
        }
    });
}

async fn handle(app: AppHandle, mut sock: tokio::net::TcpStream) -> Result<(), String> {
    let mut buf = Vec::with_capacity(4096);
    let mut tmp = [0u8; 4096];
    let header_end;
    loop {
        let n = sock.read(&mut tmp).await.map_err(|e| e.to_string())?;
        if n == 0 {
            return Ok(());
        }
        buf.extend_from_slice(&tmp[..n]);
        if let Some(p) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
            header_end = p + 4;
            break;
        }
        if buf.len() > 64 * 1024 {
            return Ok(());
        }
    }
    let head = String::from_utf8_lossy(&buf[..header_end]).to_string();
    let mut lines = head.split("\r\n");
    let req = lines.next().unwrap_or_default().to_string();
    let mut parts = req.split_whitespace();
    let (method, path) = (parts.next().unwrap_or("").to_string(), parts.next().unwrap_or("").to_string());
    let mut len = 0usize;
    let mut token = String::new();
    for l in lines {
        if let Some((k, v)) = l.split_once(':') {
            match k.trim().to_ascii_lowercase().as_str() {
                "content-length" => len = v.trim().parse().unwrap_or(0),
                "x-focus-token" => token = v.trim().to_string(),
                _ => {}
            }
        }
    }
    if len > 8 * 1024 * 1024 {
        return Ok(());
    }
    let mut body = buf[header_end..].to_vec();
    while body.len() < len {
        let n = sock.read(&mut tmp).await.map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        body.extend_from_slice(&tmp[..n]);
    }
    let expected = endpoint().map(|e| e.1).unwrap_or_default();
    let ok_token = !expected.is_empty() && token.len() == expected.len() && token.bytes().zip(expected.bytes()).fold(0u8, |a, (x, y)| a | (x ^ y)) == 0;
    let (status, out) = if !ok_token {
        (401, json!({"error": "unauthorized"}))
    } else {
        let args: Value = serde_json::from_slice(&body).unwrap_or(Value::Null);
        match route(&app, &method, &path, args).await {
            Ok(v) => (200, v),
            Err(e) => (400, json!({ "error": e })),
        }
    };
    let payload = out.to_string();
    let resp = format!("HTTP/1.1 {status} OK\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{payload}", payload.len());
    sock.write_all(resp.as_bytes()).await.map_err(|e| e.to_string())?;
    Ok(())
}

async fn route(app: &AppHandle, method: &str, path: &str, args: Value) -> Result<Value, String> {
    let state = app.state::<AppState>();
    match (method, path) {
        ("GET", "/v1/hello") => Ok(json!({"name": "Focus", "version": env!("CARGO_PKG_VERSION"), "lang": if crate::is_pl() { "pl" } else { "en" }})),
        ("GET", "/v1/poll") => {
            let mut rt = state.client.lock().await;
            if !rt.mod_connected {
                rt.mod_connected = true;
                drop(rt);
                crate::launcher::push_log(app, "[Focus] Focus Client połączony z launcherem".into(), "focus").await;
                rt = state.client.lock().await;
            }
            let out: Vec<String> = rt.outbox.drain(..).collect();
            Ok(json!({ "send": out }))
        }
        ("POST", "/v1/ready") => {
            crate::launcher::push_log(app, "[Focus] ready".into(), "focus").await;
            Ok(json!({}))
        }
        ("GET", "/v1/accounts") => {
            let (list, current) = state.with_data(|d| {
                (
                    d.profiles
                        .iter()
                        .filter(|p| p.microsoft.is_some())
                        .map(|p| json!({"id": p.id, "name": p.username, "uuid": p.microsoft.as_ref().map(|m| m.uuid.clone())}))
                        .collect::<Vec<_>>(),
                    d.last_profile.clone(),
                )
            });
            Ok(json!({ "accounts": list, "current": current }))
        }
        ("POST", "/v1/session") => {
            let id = args["id"].as_str().ok_or("id")?.to_string();
            let (name, uuid, token) = crate::msauth::fresh_session(app, &id).await?;
            crate::launcher::push_log(app, format!("[Focus] {} → {name}", tr("Przelogowano w grze na", "Switched in-game account to")), "focus").await;
            Ok(json!({ "name": name, "uuid": uuid, "token": token }))
        }
        ("POST", "/v1/skin") => {
            let id = match args["id"].as_str() {
                Some(i) => i.to_string(),
                None => state.with_data(|d| d.last_profile.clone()).ok_or("no account")?,
            };
            let path = args["path"].as_str().ok_or("path")?.to_string();
            let slim = args["slim"].as_bool().unwrap_or(false);
            upload_skin(app, &id, &path, slim).await?;
            Ok(json!({}))
        }
        ("GET", "/v1/spotify") => crate::spotify::now_playing(app).await,
        ("POST", p) if p.starts_with("/v1/spotify/") => {
            let action = &p["/v1/spotify/".len()..];
            let args = if action == "handoff" && args["backMs"].is_null() {
                json!({ "backMs": state.settings().spotify_handoff_ms })
            } else {
                args
            };
            crate::spotify::control(app, action, &args).await?;
            Ok(json!({}))
        }
        _ => Err("not found".into()),
    }
}

// ---------------------------------------------------------------------------
// Mojang skins & capes
// ---------------------------------------------------------------------------

async fn upload_skin(app: &AppHandle, profile_id: &str, path: &str, slim: bool) -> Result<(), String> {
    let bytes = tokio::fs::read(path).await.map_err(|e| e.to_string())?;
    if bytes.len() < 8 || &bytes[1..4] != b"PNG" {
        return Err(tr("Skin musi być plikiem PNG (64×64 lub 64×32)", "A skin must be a PNG file (64×64 or 64×32)"));
    }
    let (_, _, token) = crate::msauth::fresh_session(app, profile_id).await?;
    let part = reqwest::multipart::Part::bytes(bytes).file_name("skin.png").mime_str("image/png").map_err(|e| e.to_string())?;
    let form = reqwest::multipart::Form::new().text("variant", if slim { "slim" } else { "classic" }).part("file", part);
    let r = crate::engines::http().post("https://api.minecraftservices.com/minecraft/profile/skins").bearer_auth(token).multipart(form).send().await.map_err(|e| e.to_string())?;
    if !r.status().is_success() {
        return Err(format!("Mojang: HTTP {} {}", r.status(), r.text().await.unwrap_or_default()));
    }
    Ok(())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SkinInfo {
    name: String,
    uuid: String,
    skin_url: Option<String>,
    slim: bool,
    capes: Vec<Value>,
}

#[tauri::command]
pub async fn account_skin_info(app: AppHandle, profile_id: String) -> Result<SkinInfo, String> {
    let (_, _, token) = crate::msauth::fresh_session(&app, &profile_id).await?;
    let v: Value = crate::engines::http().get("https://api.minecraftservices.com/minecraft/profile").bearer_auth(token).send().await.map_err(|e| e.to_string())?.json().await.map_err(|e| e.to_string())?;
    let skin = v["skins"].as_array().and_then(|s| s.iter().find(|x| x["state"] == "ACTIVE").cloned());
    Ok(SkinInfo {
        name: v["name"].as_str().unwrap_or_default().into(),
        uuid: v["id"].as_str().unwrap_or_default().into(),
        skin_url: skin.as_ref().and_then(|s| s["url"].as_str()).map(String::from),
        slim: skin.as_ref().map(|s| s["variant"] == "SLIM").unwrap_or(false),
        capes: v["capes"].as_array().cloned().unwrap_or_default().into_iter().map(|c| json!({"id": c["id"], "alias": c["alias"], "url": c["url"], "active": c["state"] == "ACTIVE"})).collect(),
    })
}

#[tauri::command]
pub async fn account_skin_upload(app: AppHandle, profile_id: String, path: String, slim: bool) -> Result<(), String> {
    upload_skin(&app, &profile_id, &path, slim).await
}

#[tauri::command]
pub async fn account_cape_set(app: AppHandle, profile_id: String, cape_id: Option<String>) -> Result<(), String> {
    let (_, _, token) = crate::msauth::fresh_session(&app, &profile_id).await?;
    let http = crate::engines::http();
    let r = match cape_id {
        Some(id) => http.put("https://api.minecraftservices.com/minecraft/profile/capes/active").bearer_auth(token).json(&json!({ "capeId": id })).send().await,
        None => http.delete("https://api.minecraftservices.com/minecraft/profile/capes/active").bearer_auth(token).send().await,
    }
    .map_err(|e| e.to_string())?;
    if !r.status().is_success() {
        return Err(format!("Mojang: HTTP {}", r.status()));
    }
    Ok(())
}
