//! Sharing a server with a friend ("Ekipa").
//!
//! Owner side: every share has a random token + a permission set (or full control). Focus runs a tiny
//! HTTP/JSON API on `SHARE_PORT` (LAN, or the internet through a Playit.gg TCP tunnel) and executes
//! only whitelisted, permission-checked actions for that one server.
//! Friend side: the invite code (`FOCUS-…`) holds host, port, token and server name; the friend's Focus
//! stores it and talks to the owner's API with `remote_call`.

use crate::{random_string, server_process, tr, AppState};
use base64::Engine as _;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use tauri::{AppHandle, Manager};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};

pub const DEFAULT_SHARE_PORT: u16 = 25590;
pub const PERMS: &[&str] = &["console", "power", "plugins", "config", "files", "backups"];
static API_RUNNING: AtomicBool = AtomicBool::new(false);

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Share {
    pub id: String,
    pub server: String,
    pub label: String,
    pub token: String,
    pub perms: Vec<String>,
    pub full: bool,
    pub enabled: bool,
    pub created: String,
    pub last_used: Option<i64>,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct RemoteServer {
    pub id: String,
    pub server: String,
    pub owner: String,
    pub host: String,
    pub port: u16,
    pub token: String,
    pub perms: Vec<String>,
    pub full: bool,
    pub engine: String,
    pub mc_version: String,
    pub added: String,
}

#[derive(Serialize, Deserialize)]
struct Invite {
    h: String,
    p: u16,
    t: String,
    s: String,
}

fn share_port(app: &AppHandle) -> u16 {
    let p = app.state::<AppState>().with_data(|d| d.share_port);
    if p == 0 {
        DEFAULT_SHARE_PORT
    } else {
        p
    }
}

fn allowed(share: &Share, perm: &str) -> bool {
    share.full || share.perms.iter().any(|p| p == perm)
}

fn ct_eq(a: &str, b: &str) -> bool {
    a.len() == b.len() && a.bytes().zip(b.bytes()).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

// ---------------------------------------------------------------------------
// Owner: HTTP API
// ---------------------------------------------------------------------------

/// Starts the share API once (if not running). Safe to call repeatedly.
pub fn ensure_api(app: &AppHandle) {
    let has = app.state::<AppState>().with_data(|d| d.shares.iter().any(|s| s.enabled));
    if !has || API_RUNNING.swap(true, Ordering::SeqCst) {
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let port = share_port(&app);
        let listener = match TcpListener::bind(("0.0.0.0", port)).await {
            Ok(l) => l,
            Err(e) => {
                API_RUNNING.store(false, Ordering::SeqCst);
                eprintln!("share api bind {port}: {e}");
                return;
            }
        };
        loop {
            let Ok((sock, _)) = listener.accept().await else { continue };
            let app = app.clone();
            tauri::async_runtime::spawn(async move {
                let _ = tokio::time::timeout(Duration::from_secs(60), handle_conn(app, sock)).await;
            });
        }
    });
}

async fn respond(sock: &mut TcpStream, code: u16, body: &Value) {
    let text = body.to_string();
    let reason = match code {
        200 => "OK",
        401 => "Unauthorized",
        404 => "Not Found",
        _ => "Bad Request",
    };
    let head = format!("HTTP/1.1 {code} {reason}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", text.len());
    let _ = sock.write_all(head.as_bytes()).await;
    let _ = sock.write_all(text.as_bytes()).await;
    let _ = sock.shutdown().await;
}

async fn handle_conn(app: AppHandle, mut sock: TcpStream) {
    const MAX: usize = 8 * 1024 * 1024;
    let mut buf = Vec::with_capacity(4096);
    let mut tmp = [0u8; 8192];
    let header_end = loop {
        match sock.read(&mut tmp).await {
            Ok(0) | Err(_) => return,
            Ok(n) => buf.extend_from_slice(&tmp[..n]),
        }
        if let Some(i) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
            break i + 4;
        }
        if buf.len() > 64 * 1024 {
            return respond(&mut sock, 400, &json!({"ok": false, "error": "headers too large"})).await;
        }
    };
    let head = String::from_utf8_lossy(&buf[..header_end]).to_string();
    let mut lines = head.lines();
    let request_line = lines.next().unwrap_or_default().to_string();
    let mut content_length = 0usize;
    let mut auth = String::new();
    for l in lines {
        if let Some((k, v)) = l.split_once(':') {
            match k.trim().to_ascii_lowercase().as_str() {
                "content-length" => content_length = v.trim().parse().unwrap_or(0),
                "authorization" => auth = v.trim().trim_start_matches("Bearer ").trim().to_string(),
                _ => {}
            }
        }
    }
    if content_length > MAX {
        return respond(&mut sock, 400, &json!({"ok": false, "error": "body too large"})).await;
    }
    while buf.len() < header_end + content_length {
        match sock.read(&mut tmp).await {
            Ok(0) | Err(_) => return,
            Ok(n) => buf.extend_from_slice(&tmp[..n]),
        }
    }
    if !request_line.starts_with("POST /rpc ") {
        return respond(&mut sock, 404, &json!({"ok": false, "error": "not found"})).await;
    }
    let state = app.state::<AppState>();
    let share = state.with_data(|d| {
        let s = d.shares.iter_mut().find(|s| s.enabled && ct_eq(&s.token, &auth))?;
        s.last_used = Some(chrono::Utc::now().timestamp_millis());
        Some(s.clone())
    });
    let Some(share) = share else {
        tokio::time::sleep(Duration::from_millis(400)).await;
        return respond(&mut sock, 401, &json!({"ok": false, "error": tr("Nieprawidłowy albo cofnięty kod dostępu", "Invalid or revoked access code")})).await;
    };
    let body: Value = serde_json::from_slice(&buf[header_end..header_end + content_length]).unwrap_or(Value::Null);
    let cmd = body["cmd"].as_str().unwrap_or_default().to_string();
    let args = body.get("args").cloned().unwrap_or(Value::Null);
    match dispatch(&app, &share, &cmd, &args).await {
        Ok(data) => respond(&mut sock, 200, &json!({"ok": true, "data": data})).await,
        Err(e) => respond(&mut sock, 200, &json!({"ok": false, "error": e})).await,
    }
}

fn arg(args: &Value, k: &str) -> String {
    args[k].as_str().unwrap_or_default().to_string()
}

fn to_value<T: Serialize>(v: T) -> Result<Value, String> {
    serde_json::to_value(v).map_err(|e| e.to_string())
}

async fn dispatch(app: &AppHandle, share: &Share, cmd: &str, args: &Value) -> Result<Value, String> {
    let s = share.server.clone();
    let state = app.state::<AppState>();
    let need = |perm: &str| -> Result<(), String> {
        if allowed(share, perm) {
            Ok(())
        } else {
            Err(tr(&format!("Brak uprawnienia: {perm}"), &format!("Missing permission: {perm}")))
        }
    };
    let audit = |what: &str| server_process::system_log(app, &s, format!("[{}] {} → {what}", tr("Ekipa", "Crew"), share.label));
    let meta = state.server_meta(&s).ok_or_else(|| tr("Serwer już nie istnieje", "The server no longer exists"))?;
    match cmd {
        "info" => {
            let owner = state.with_data(|d| d.last_profile.as_ref().and_then(|id| d.profiles.iter().find(|p| &p.id == id)).map(|p| p.username.clone()).unwrap_or_default());
            Ok(json!({
                "server": s, "engine": meta.engine, "mcVersion": meta.mc_version, "port": meta.port,
                "owner": owner, "perms": share.perms, "full": share.full, "label": share.label,
            }))
        }
        "status" => to_value(server_process::server_status(app.state::<AppState>(), s.clone())),
        "stats" => to_value(server_process::server_stats(app.state::<AppState>(), s.clone()).await?),
        "logs" => {
            need("console")?;
            let logs = server_process::server_logs(app.state::<AppState>(), s.clone());
            let skip = logs.len().saturating_sub(400);
            to_value(&logs[skip..])
        }
        "command" => {
            need("console")?;
            let line = arg(args, "line");
            audit(&format!("/{line}"));
            server_process::write_stdin(app, &s, &line).await.map(|_| Value::Null)
        }
        "start" | "stop" | "restart" => {
            need("power")?;
            audit(cmd);
            match cmd {
                "start" => server_process::start(app, &s).await,
                "stop" => server_process::stop(app, &s).await,
                _ => server_process::restart(app, &s).await,
            }
            .map(|_| Value::Null)
        }
        "properties" => {
            need("config")?;
            to_value(crate::files::read_properties(s.clone())?)
        }
        "save_properties" => {
            need("config")?;
            let props: Vec<crate::files::Prop> = serde_json::from_value(args["props"].clone()).map_err(|e| e.to_string())?;
            audit("server.properties");
            crate::files::write_properties(app.clone(), s.clone(), props).map(|_| Value::Null)
        }
        "ls" => {
            need("files")?;
            to_value(crate::files::list_dir(s.clone(), arg(args, "path"))?)
        }
        "read" => {
            need("files")?;
            to_value(crate::files::read_text_file(s.clone(), arg(args, "path"))?)
        }
        "write" => {
            need("files")?;
            let path = arg(args, "path");
            audit(&format!("{} {path}", tr("zapis", "write")));
            crate::files::write_text_file(s.clone(), path, arg(args, "content")).map(|_| Value::Null)
        }
        "delete" => {
            need("files")?;
            let path = arg(args, "path");
            audit(&format!("{} {path}", tr("usunięcie", "delete")));
            crate::files::delete_path(s.clone(), path).map(|_| Value::Null)
        }
        "mkdir" => {
            need("files")?;
            crate::files::create_folder(s.clone(), arg(args, "path")).map(|_| Value::Null)
        }
        "plugins" => {
            need("plugins")?;
            to_value(crate::custom_plugins::PLUGINS.iter().map(|p| crate::custom_plugins::info_for(app, p, Some(&s))).collect::<Vec<_>>())
        }
        "plugin_set" => {
            need("plugins")?;
            let id = arg(args, "id");
            let on = args["enabled"].as_bool().unwrap_or(false);
            audit(&format!("{id} {}", if on { "ON" } else { "OFF" }));
            to_value(crate::custom_plugins::set_enabled(app, &s, &id, on)?)
        }
        "backups" => {
            need("backups")?;
            to_value(crate::backups::list_backups(s.clone())?)
        }
        "backup" => {
            need("backups")?;
            audit(&tr("kopia zapasowa", "backup"));
            to_value(crate::backups::run_backup(app, &s).await?)
        }
        _ => Err(tr("Nieznana akcja", "Unknown action")),
    }
}

// ---------------------------------------------------------------------------
// Owner: managing shares
// ---------------------------------------------------------------------------

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShareOverview {
    shares: Vec<Share>,
    port: u16,
    running: bool,
    lan_ip: Option<String>,
}

#[tauri::command(async)]
pub fn share_list(app: AppHandle) -> ShareOverview {
    ensure_api(&app);
    ShareOverview {
        shares: app.state::<AppState>().with_data(|d| d.shares.clone()),
        port: share_port(&app),
        running: API_RUNNING.load(Ordering::SeqCst),
        lan_ip: local_ip_address::local_ip().ok().map(|i| i.to_string()),
    }
}

fn clean_perms(perms: Vec<String>) -> Vec<String> {
    perms.into_iter().filter(|p| PERMS.contains(&p.as_str())).collect()
}

#[tauri::command(async)]
pub fn share_create(app: AppHandle, server: String, label: String, perms: Vec<String>, full: bool) -> Result<Share, String> {
    let state = app.state::<AppState>();
    state.server_meta(&server).ok_or_else(|| tr("Nieznany serwer", "Unknown server"))?;
    let label = label.trim().to_string();
    if label.is_empty() {
        return Err(tr("Podaj nazwę ziomka", "Enter your friend's name"));
    }
    let share = Share {
        id: random_string(8),
        server,
        label,
        token: random_string(32),
        perms: clean_perms(perms),
        full,
        enabled: true,
        created: crate::now_iso(),
        last_used: None,
    };
    let s = share.clone();
    state.mutate_data(move |d| d.shares.push(s))?;
    ensure_api(&app);
    Ok(share)
}

#[tauri::command(async)]
pub fn share_update(app: AppHandle, id: String, perms: Vec<String>, full: bool, enabled: bool) -> Result<Share, String> {
    let perms = clean_perms(perms);
    let r = app.state::<AppState>().mutate_data(|d| {
        let s = d.shares.iter_mut().find(|s| s.id == id).ok_or_else(|| tr("Nie znaleziono", "Not found"))?;
        s.perms = perms;
        s.full = full;
        s.enabled = enabled;
        Ok::<Share, String>(s.clone())
    })??;
    ensure_api(&app);
    Ok(r)
}

#[tauri::command(async)]
pub fn share_delete(app: AppHandle, id: String) -> Result<(), String> {
    app.state::<AppState>().mutate_data(|d| d.shares.retain(|s| s.id != id))
}

#[tauri::command(async)]
pub fn share_set_port(app: AppHandle, port: u16) -> Result<(), String> {
    app.state::<AppState>().mutate_data(|d| d.share_port = port)?;
    Ok(())
}

/// Invite code for a share; `host` is the LAN IP or a public (Playit.gg) address, optionally with :port.
#[tauri::command(async)]
pub fn share_invite_code(app: AppHandle, id: String, host: String) -> Result<String, String> {
    let share = app.state::<AppState>().with_data(|d| d.shares.iter().find(|s| s.id == id).cloned()).ok_or_else(|| tr("Nie znaleziono", "Not found"))?;
    let host = host.trim().trim_start_matches("http://").trim_end_matches('/').to_string();
    let (h, p) = match host.rsplit_once(':') {
        Some((h, p)) if p.parse::<u16>().is_ok() => (h.to_string(), p.parse().unwrap()),
        _ => (host.clone(), share_port(&app)),
    };
    if h.is_empty() {
        return Err(tr("Podaj adres (IP w LAN albo adres Playit.gg)", "Enter an address (LAN IP or Playit.gg address)"));
    }
    let json = serde_json::to_vec(&Invite { h, p, t: share.token, s: share.server }).map_err(|e| e.to_string())?;
    Ok(format!("FOCUS-{}", base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(json)))
}

// ---------------------------------------------------------------------------
// Friend: remote servers
// ---------------------------------------------------------------------------

async fn call(host: &str, port: u16, token: &str, cmd: &str, args: Value) -> Result<Value, String> {
    let url = format!("http://{host}:{port}/rpc");
    let r = crate::engines::http()
        .post(&url)
        .bearer_auth(token)
        .timeout(Duration::from_secs(20))
        .json(&json!({"cmd": cmd, "args": args}))
        .send()
        .await
        .map_err(|e| {
            if e.is_connect() || e.is_timeout() {
                tr("Nie można połączyć z Focusem właściciela — sprawdź czy ma włączoną aplikację, adres i zaporę", "Can't reach the owner's Focus — check that it's running, the address and the firewall")
            } else {
                e.to_string()
            }
        })?;
    let v: Value = r.json().await.map_err(|e| e.to_string())?;
    if v["ok"].as_bool() == Some(true) {
        Ok(v["data"].clone())
    } else {
        Err(v["error"].as_str().unwrap_or("error").to_string())
    }
}

#[tauri::command]
pub async fn remote_add(app: AppHandle, code: String) -> Result<RemoteServer, String> {
    let raw = code.trim().trim_start_matches("FOCUS-");
    let bytes = base64::engine::general_purpose::URL_SAFE_NO_PAD.decode(raw).map_err(|_| tr("To nie jest poprawny kod zaproszenia", "That is not a valid invite code"))?;
    let inv: Invite = serde_json::from_slice(&bytes).map_err(|_| tr("To nie jest poprawny kod zaproszenia", "That is not a valid invite code"))?;
    let info = call(&inv.h, inv.p, &inv.t, "info", Value::Null).await?;
    let remote = RemoteServer {
        id: random_string(8),
        server: inv.s,
        owner: info["owner"].as_str().unwrap_or_default().to_string(),
        host: inv.h,
        port: inv.p,
        token: inv.t,
        perms: serde_json::from_value(info["perms"].clone()).unwrap_or_default(),
        full: info["full"].as_bool().unwrap_or(false),
        engine: info["engine"].as_str().unwrap_or_default().to_string(),
        mc_version: info["mcVersion"].as_str().unwrap_or_default().to_string(),
        added: crate::now_iso(),
    };
    let r = remote.clone();
    app.state::<AppState>().mutate_data(move |d| {
        d.remotes.retain(|x| !(x.host == r.host && x.port == r.port && x.server == r.server));
        d.remotes.push(r);
    })?;
    Ok(remote)
}

#[tauri::command(async)]
pub fn remote_list(state: tauri::State<'_, AppState>) -> Vec<RemoteServer> {
    state.with_data(|d| d.remotes.clone())
}

#[tauri::command(async)]
pub fn remote_remove(state: tauri::State<'_, AppState>, id: String) -> Result<(), String> {
    state.mutate_data(|d| d.remotes.retain(|r| r.id != id))
}

#[tauri::command]
pub async fn remote_call(app: AppHandle, id: String, cmd: String, args: Option<Value>) -> Result<Value, String> {
    let r = app.state::<AppState>().with_data(|d| d.remotes.iter().find(|r| r.id == id).cloned()).ok_or_else(|| tr("Nie znaleziono serwera", "Server not found"))?;
    let out = call(&r.host, r.port, &r.token, &cmd, args.unwrap_or(Value::Null)).await?;
    if cmd == "info" {
        // Keep the cached permissions in sync with what the owner currently allows.
        let perms: Vec<String> = serde_json::from_value(out["perms"].clone()).unwrap_or_default();
        let full = out["full"].as_bool().unwrap_or(false);
        let _ = app.state::<AppState>().mutate_data(|d| {
            if let Some(x) = d.remotes.iter_mut().find(|x| x.id == id) {
                x.perms = perms;
                x.full = full;
            }
        });
    }
    Ok(out)
}
