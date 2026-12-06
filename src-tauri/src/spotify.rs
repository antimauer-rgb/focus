//! Spotify integration (Authorization Code + PKCE, user's own Client ID).
//! Focus is a Spotify Connect remote: playback happens in the user's Spotify app / device,
//! so the launcher and the in-game player can never play two songs at once.
//! Also: lyrics (LRCLIB synced → Genius fallback).

use crate::{focus_root, tr, AppState};
use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::sync::{Mutex, OnceLock};
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::{AsyncReadExt, AsyncWriteExt};

pub const REDIRECT_PORT: u16 = 8898;
const SCOPES: &str = "user-read-playback-state user-modify-playback-state user-read-currently-playing playlist-read-private playlist-read-collaborative user-library-read user-read-recently-played user-read-private";

#[derive(Serialize, Deserialize, Clone, Default)]
struct Tokens {
    access_token: String,
    refresh_token: String,
    expires_at: i64,
}

fn tokens() -> &'static Mutex<Option<Tokens>> {
    static T: OnceLock<Mutex<Option<Tokens>>> = OnceLock::new();
    T.get_or_init(|| Mutex::new(std::fs::read(token_file()).ok().and_then(|b| serde_json::from_slice(&b).ok())))
}

fn token_file() -> std::path::PathBuf {
    focus_root().join("spotify.json")
}

fn save_tokens(t: Option<Tokens>) {
    match &t {
        Some(t) => {
            let _ = std::fs::write(token_file(), serde_json::to_vec(t).unwrap_or_default());
        }
        None => {
            let _ = std::fs::remove_file(token_file());
        }
    }
    *tokens().lock().unwrap() = t;
}

pub fn redirect_uri() -> String {
    format!("http://127.0.0.1:{REDIRECT_PORT}/callback")
}

fn client_id(app: &AppHandle) -> Result<String, String> {
    let id = app.state::<AppState>().settings().spotify_client_id.trim().to_string();
    if id.is_empty() {
        return Err(tr("Najpierw wklej Client ID aplikacji Spotify.", "Paste your Spotify app Client ID first."));
    }
    Ok(id)
}

fn http() -> reqwest::Client {
    static C: OnceLock<reqwest::Client> = OnceLock::new();
    C.get_or_init(|| reqwest::Client::builder().user_agent(crate::USER_AGENT).timeout(std::time::Duration::from_secs(20)).build().unwrap()).clone()
}

fn b64url(b: &[u8]) -> String {
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(b)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpotifyStatus {
    configured: bool,
    logged_in: bool,
    redirect_uri: String,
}

#[tauri::command]
pub fn spotify_status(app: AppHandle) -> SpotifyStatus {
    SpotifyStatus {
        configured: !app.state::<AppState>().settings().spotify_client_id.trim().is_empty(),
        logged_in: tokens().lock().unwrap().is_some(),
        redirect_uri: redirect_uri(),
    }
}

#[tauri::command]
pub fn spotify_logout() {
    save_tokens(None);
}

#[tauri::command]
pub async fn spotify_login(app: AppHandle) -> Result<(), String> {
    let cid = client_id(&app)?;
    let verifier = crate::random_string(64);
    let challenge = b64url(&Sha256::digest(verifier.as_bytes()));
    let state = crate::random_string(16);
    let listener = tokio::net::TcpListener::bind(("127.0.0.1", REDIRECT_PORT))
        .await
        .map_err(|e| format!("{} {REDIRECT_PORT}: {e}", tr("Port zajęty", "Port busy")))?;
    let url = format!(
        "https://accounts.spotify.com/authorize?response_type=code&client_id={}&scope={}&redirect_uri={}&state={}&code_challenge_method=S256&code_challenge={}",
        crate::launcher::urlenc(&cid),
        crate::launcher::urlenc(SCOPES),
        crate::launcher::urlenc(&redirect_uri()),
        state,
        challenge
    );
    crate::open_url_external(&url)?;

    // Wait (max 5 min) for the browser redirect.
    let code = tokio::time::timeout(std::time::Duration::from_secs(300), async {
        loop {
            let (mut sock, _) = listener.accept().await.map_err(|e| e.to_string())?;
            let mut buf = vec![0u8; 8192];
            let n = sock.read(&mut buf).await.unwrap_or(0);
            let req = String::from_utf8_lossy(&buf[..n]).to_string();
            let path = req.split_whitespace().nth(1).unwrap_or("").to_string();
            if !path.starts_with("/callback") {
                let _ = sock.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").await;
                continue;
            }
            let q = path.split_once('?').map(|x| x.1).unwrap_or("");
            let mut code = None;
            let mut st = None;
            let mut err = None;
            for kv in q.split('&') {
                if let Some((k, v)) = kv.split_once('=') {
                    match k {
                        "code" => code = Some(v.to_string()),
                        "state" => st = Some(v.to_string()),
                        "error" => err = Some(v.to_string()),
                        _ => {}
                    }
                }
            }
            let ok = code.is_some() && st.as_deref() == Some(state.as_str());
            let page = format!(
                "<!doctype html><meta charset=utf-8><title>Focus × Spotify</title><body style=\"background:#090712;color:#fff;font-family:Segoe UI,sans-serif;display:grid;place-items:center;height:100vh;margin:0\"><div style=\"text-align:center\"><div style=\"font-size:46px\">{}</div><h2>{}</h2><p style=\"color:#94a3b8\">{}</p></div></body>",
                if ok { "🎧" } else { "⚠️" },
                if ok { tr("Połączono ze Spotify", "Connected to Spotify") } else { tr("Logowanie nieudane", "Login failed") },
                tr("Możesz zamknąć tę kartę i wrócić do Focus.", "You can close this tab and return to Focus.")
            );
            let _ = sock.write_all(format!("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{page}", page.len()).as_bytes()).await;
            if let Some(e) = err {
                return Err(format!("Spotify: {e}"));
            }
            if ok {
                return Ok::<String, String>(code.unwrap());
            }
        }
    })
    .await
    .map_err(|_| tr("Przekroczono czas logowania do Spotify", "Spotify login timed out"))??;

    let r = http()
        .post("https://accounts.spotify.com/api/token")
        .form(&[("grant_type", "authorization_code"), ("code", code.as_str()), ("redirect_uri", redirect_uri().as_str()), ("client_id", cid.as_str()), ("code_verifier", verifier.as_str())])
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let v: Value = r.json().await.map_err(|e| e.to_string())?;
    let access = v["access_token"].as_str().ok_or_else(|| format!("Spotify: {}", v["error_description"].as_str().or(v["error"].as_str()).unwrap_or("token error")))?;
    save_tokens(Some(Tokens {
        access_token: access.into(),
        refresh_token: v["refresh_token"].as_str().unwrap_or_default().into(),
        expires_at: chrono::Utc::now().timestamp() + v["expires_in"].as_i64().unwrap_or(3600) - 60,
    }));
    let _ = app.emit("spotify-auth", true);
    Ok(())
}

async fn access_token(app: &AppHandle, force_refresh: bool) -> Result<String, String> {
    let cur = tokens().lock().unwrap().clone().ok_or_else(|| tr("Nie zalogowano do Spotify", "Not logged in to Spotify"))?;
    if !force_refresh && cur.expires_at > chrono::Utc::now().timestamp() {
        return Ok(cur.access_token);
    }
    let cid = client_id(app)?;
    let r = http()
        .post("https://accounts.spotify.com/api/token")
        .form(&[("grant_type", "refresh_token"), ("refresh_token", cur.refresh_token.as_str()), ("client_id", cid.as_str())])
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let v: Value = r.json().await.map_err(|e| e.to_string())?;
    let Some(access) = v["access_token"].as_str() else {
        if v["error"] == "invalid_grant" {
            save_tokens(None);
            let _ = app.emit("spotify-auth", false);
        }
        return Err(tr("Sesja Spotify wygasła — zaloguj się ponownie", "Spotify session expired — log in again"));
    };
    let t = Tokens {
        access_token: access.into(),
        refresh_token: v["refresh_token"].as_str().map(String::from).unwrap_or(cur.refresh_token),
        expires_at: chrono::Utc::now().timestamp() + v["expires_in"].as_i64().unwrap_or(3600) - 60,
    };
    save_tokens(Some(t.clone()));
    Ok(t.access_token)
}

/// Calls the Spotify Web API. `path` is relative to https://api.spotify.com (e.g. "/v1/me/player").
pub async fn call(app: &AppHandle, method: &str, path: &str, body: Option<Value>) -> Result<Value, String> {
    if !path.starts_with("/v1/") || path.contains("..") {
        return Err("bad path".into());
    }
    for attempt in 0..2 {
        let token = access_token(app, attempt == 1).await?;
        let url = format!("https://api.spotify.com{path}");
        let m = reqwest::Method::from_bytes(method.as_bytes()).map_err(|e| e.to_string())?;
        let mut req = http().request(m.clone(), &url).bearer_auth(&token);
        if let Some(b) = &body {
            req = req.json(b);
        } else if m != reqwest::Method::GET {
            req = req.header("Content-Length", "0");
        }
        let r = req.send().await.map_err(|e| format!("{}: {e}", tr("Błąd sieci", "Network error")))?;
        let status = r.status().as_u16();
        if status == 401 && attempt == 0 {
            continue;
        }
        let text = r.text().await.unwrap_or_default();
        if (200..300).contains(&status) {
            return Ok(if text.trim().is_empty() { Value::Null } else { serde_json::from_str(&text).unwrap_or(Value::Null) });
        }
        let v: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
        let reason = v["error"]["reason"].as_str().unwrap_or("");
        let msg = v["error"]["message"].as_str().unwrap_or("");
        return Err(match (status, reason) {
            (404, "NO_ACTIVE_DEVICE") | (404, _) if path.starts_with("/v1/me/player") => tr("Brak aktywnego urządzenia Spotify — otwórz aplikację Spotify (na PC lub telefonie) i puść cokolwiek.", "No active Spotify device — open the Spotify app (PC or phone) and play something."),
            (403, "PREMIUM_REQUIRED") => tr("Sterowanie odtwarzaniem wymaga Spotify Premium.", "Playback control requires Spotify Premium."),
            (403, _) => format!("{} ({msg})", tr("Spotify odmówił dostępu — dodaj swoje konto w User Management aplikacji w Spotify Dashboard", "Spotify denied access — add your account under User Management in the Spotify Dashboard")),
            (429, _) => tr("Za dużo zapytań do Spotify — chwila przerwy", "Too many Spotify requests — slow down a bit"),
            _ => format!("Spotify HTTP {status}{}", if msg.is_empty() { String::new() } else { format!(": {msg}") }),
        });
    }
    Err("Spotify: auth".into())
}

#[tauri::command]
pub async fn spotify_call(app: AppHandle, method: String, path: String, body: Option<Value>) -> Result<Value, String> {
    call(&app, &method, &path, body).await
}

/// Seeks the current track back by `back_ms` (used when control moves game → launcher).
pub async fn handoff(app: &AppHandle, back_ms: i64) -> Result<(), String> {
    let p = call(app, "GET", "/v1/me/player", None).await?;
    if p.is_null() || !p["is_playing"].as_bool().unwrap_or(false) {
        return Ok(());
    }
    let pos = (p["progress_ms"].as_i64().unwrap_or(0) - back_ms).max(0);
    call(app, "PUT", &format!("/v1/me/player/seek?position_ms={pos}"), None).await?;
    let _ = app.emit("spotify-handoff", pos);
    Ok(())
}

#[tauri::command]
pub async fn spotify_handoff(app: AppHandle, back_ms: i64) -> Result<(), String> {
    handoff(&app, back_ms).await
}

/// Compact now-playing info for the in-game player.
pub async fn now_playing(app: &AppHandle) -> Result<Value, String> {
    if tokens().lock().unwrap().is_none() {
        return Ok(json!({ "loggedIn": false }));
    }
    let p = call(app, "GET", "/v1/me/player", None).await?;
    if p.is_null() || p["item"].is_null() {
        return Ok(json!({ "loggedIn": true, "active": false }));
    }
    let item = &p["item"];
    let artists: Vec<&str> = item["artists"].as_array().into_iter().flatten().filter_map(|a| a["name"].as_str()).collect();
    let images = item["album"]["images"].as_array().cloned().unwrap_or_default();
    let cover = images.iter().rev().find(|i| i["width"].as_u64().unwrap_or(0) >= 60).or(images.last()).and_then(|i| i["url"].as_str()).unwrap_or_default().to_string();
    Ok(json!({
        "loggedIn": true,
        "active": true,
        "playing": p["is_playing"],
        "title": item["name"],
        "artist": artists.join(", "),
        "album": item["album"]["name"],
        "cover": cover,
        "progress": p["progress_ms"],
        "duration": item["duration_ms"],
        "shuffle": p["shuffle_state"],
        "repeat": p["repeat_state"],
        "volume": p["device"]["volume_percent"],
        "device": p["device"]["name"],
    }))
}

// ---------------------------------------------------------------------------
// Playback engine: Spotify only lets its own clients stream audio (the Web Playback SDK
// needs browser DRM that the Windows WebView doesn't have), so Focus quietly starts the
// installed Spotify app minimised in the background and plays through it.
// ---------------------------------------------------------------------------

fn spotify_exe() -> Option<std::path::PathBuf> {
    let mut c = vec![];
    if let Some(d) = dirs::data_dir() {
        c.push(d.join("Spotify").join("Spotify.exe")); // classic installer (%APPDATA%)
    }
    if let Some(d) = dirs::data_local_dir() {
        c.push(d.join("Microsoft").join("WindowsApps").join("Spotify.exe")); // Microsoft Store alias
    }
    c.into_iter().find(|p| p.exists())
}

fn this_pc() -> String {
    std::env::var("COMPUTERNAME").unwrap_or_default().to_lowercase()
}

/// Picks the best device to play on: the active one, then this PC, then any computer.
fn pick_device(devs: &Value) -> Option<String> {
    let list = devs["devices"].as_array()?;
    let me = this_pc();
    list.iter()
        .find(|d| d["is_active"].as_bool().unwrap_or(false))
        .or_else(|| list.iter().find(|d| d["type"] == "Computer" && !me.is_empty() && d["name"].as_str().unwrap_or("").to_lowercase() == me))
        .or_else(|| list.iter().find(|d| d["type"] == "Computer"))
        .or_else(|| list.first())
        .and_then(|d| d["id"].as_str().map(String::from))
}

/// Returns a device id ready for playback, launching Spotify in the background if needed.
pub async fn ensure_device(app: &AppHandle) -> Result<String, String> {
    let devs = call(app, "GET", "/v1/me/player/devices", None).await?;
    if let Some(id) = pick_device(&devs) {
        return Ok(id);
    }
    let Some(exe) = spotify_exe() else {
        return Err(tr(
            "Do grania potrzebna jest zainstalowana aplikacja Spotify (Focus uruchamia ją w tle, niewidocznie). Zainstaluj ją z Microsoft Store albo spotify.com.",
            "Playback needs the Spotify app installed (Focus runs it hidden in the background). Install it from the Microsoft Store or spotify.com.",
        ));
    };
    let _ = app.emit("spotify-engine", "starting");
    let mut cmd = std::process::Command::new(&exe);
    cmd.arg("--minimized");
    crate::no_window_std(&mut cmd);
    cmd.spawn().map_err(|e| format!("Spotify: {e}"))?;
    // Wait for it to register as a Connect device.
    for _ in 0..40 {
        tokio::time::sleep(std::time::Duration::from_millis(600)).await;
        if let Ok(d) = call(app, "GET", "/v1/me/player/devices", None).await {
            if let Some(id) = pick_device(&d) {
                let _ = app.emit("spotify-engine", "ready");
                return Ok(id);
            }
        }
    }
    let _ = app.emit("spotify-engine", "failed");
    Err(tr("Spotify uruchomił się, ale nie zgłosił się jako urządzenie — zaloguj się w nim raz na to samo konto.", "Spotify started but didn't show up as a device — sign in to it once with the same account."))
}

/// Starts playback (optionally of a context / uris body) on the best device, launching Spotify if needed.
pub async fn play_on_device(app: &AppHandle, body: Option<Value>) -> Result<(), String> {
    let id = ensure_device(app).await?;
    call(app, "PUT", &format!("/v1/me/player/play?device_id={id}"), body).await?;
    Ok(())
}

#[tauri::command]
pub async fn spotify_play(app: AppHandle, body: Option<Value>) -> Result<(), String> {
    play_on_device(&app, body).await?;
    let _ = app.emit("spotify-changed", "play");
    Ok(())
}

pub async fn control(app: &AppHandle, action: &str, args: &Value) -> Result<(), String> {
    match action {
        "toggle" => {
            let p = call(app, "GET", "/v1/me/player", None).await?;
            let playing = p["is_playing"].as_bool().unwrap_or(false);
            if playing {
                call(app, "PUT", "/v1/me/player/pause", None).await?;
            } else if p.is_null() || p["device"].is_null() {
                play_on_device(app, None).await?;
            } else {
                call(app, "PUT", "/v1/me/player/play", None).await?;
            }
        }
        "play" => {
            play_on_device(app, None).await?;
        }
        "pause" => {
            call(app, "PUT", "/v1/me/player/pause", None).await?;
        }
        "next" => {
            call(app, "POST", "/v1/me/player/next", None).await?;
        }
        "previous" => {
            call(app, "POST", "/v1/me/player/previous", None).await?;
        }
        "seek" => {
            let ms = args["ms"].as_i64().unwrap_or(0).max(0);
            call(app, "PUT", &format!("/v1/me/player/seek?position_ms={ms}"), None).await?;
        }
        "volume" => {
            let v = args["volume"].as_i64().unwrap_or(50).clamp(0, 100);
            call(app, "PUT", &format!("/v1/me/player/volume?volume_percent={v}"), None).await?;
        }
        "shuffle" => {
            let on = args["on"].as_bool().unwrap_or(false);
            call(app, "PUT", &format!("/v1/me/player/shuffle?state={on}"), None).await?;
        }
        "handoff" => handoff(app, args["backMs"].as_i64().unwrap_or(3000)).await?,
        _ => return Err("unknown action".into()),
    }
    let _ = app.emit("spotify-changed", action);
    Ok(())
}

// ---------------------------------------------------------------------------
// Lyrics
// ---------------------------------------------------------------------------

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricLine {
    t: i64,
    text: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Lyrics {
    source: String,
    synced: Vec<LyricLine>,
    plain: Option<String>,
    instrumental: bool,
    url: Option<String>,
}

fn parse_lrc(s: &str) -> Vec<LyricLine> {
    let mut out = vec![];
    for line in s.lines() {
        let mut rest = line.trim();
        let mut stamps = vec![];
        while rest.starts_with('[') {
            let Some(end) = rest.find(']') else { break };
            let tag = &rest[1..end];
            rest = &rest[end + 1..];
            let mut it = tag.split(':');
            let (Some(m), Some(sec)) = (it.next(), it.next()) else { continue };
            if let (Ok(m), Ok(sec)) = (m.parse::<i64>(), sec.parse::<f64>()) {
                stamps.push(m * 60_000 + (sec * 1000.0) as i64);
            }
        }
        for t in stamps {
            out.push(LyricLine { t, text: rest.trim().to_string() });
        }
    }
    out.sort_by_key(|l| l.t);
    out
}

async fn lrclib(artist: &str, title: &str, album: &str, duration_s: u64) -> Option<Lyrics> {
    use crate::launcher::urlenc;
    let url = format!("https://lrclib.net/api/get?artist_name={}&track_name={}&album_name={}&duration={duration_s}", urlenc(artist), urlenc(title), urlenc(album));
    let mut v: Value = match http().get(&url).send().await.ok()? {
        r if r.status().is_success() => r.json().await.ok()?,
        _ => Value::Null,
    };
    if v.is_null() {
        let url = format!("https://lrclib.net/api/search?track_name={}&artist_name={}", urlenc(title), urlenc(artist));
        let list: Value = http().get(&url).send().await.ok()?.json().await.ok()?;
        let arr = list.as_array()?;
        v = arr.iter().find(|x| x["syncedLyrics"].is_string()).or(arr.iter().find(|x| x["plainLyrics"].is_string())).cloned()?;
    }
    let synced = v["syncedLyrics"].as_str().map(parse_lrc).unwrap_or_default();
    let plain = v["plainLyrics"].as_str().map(String::from);
    let instrumental = v["instrumental"].as_bool().unwrap_or(false);
    if synced.is_empty() && plain.is_none() && !instrumental {
        return None;
    }
    Some(Lyrics { source: "LRCLIB".into(), synced, plain, instrumental, url: None })
}

/// Genius has no public lyrics API — offer a link to its search page instead.
fn genius_link(artist: &str, title: &str) -> Lyrics {
    let clean_title = regex::Regex::new(r"(?i)\s*[\(\[-].*?(feat|ft\.|with|remaster|live|version|edit|remix).*$").unwrap().replace(title, "").to_string();
    let first_artist = artist.split(',').next().unwrap_or(artist).trim();
    let q = format!("{first_artist} {clean_title}");
    Lyrics { source: "Genius".into(), synced: vec![], plain: None, instrumental: false, url: Some(format!("https://genius.com/search?q={}", crate::launcher::urlenc(&q))) }
}

#[tauri::command]
pub async fn lyrics_get(artist: String, title: String, album: String, duration_ms: u64) -> Result<Option<Lyrics>, String> {
    if let Some(l) = lrclib(&artist, &title, &album, duration_ms / 1000).await {
        if !l.synced.is_empty() || l.instrumental {
            return Ok(Some(l));
        }
        let mut l = l;
        l.url = genius_link(&artist, &title).url;
        return Ok(Some(l));
    }
    Ok(Some(genius_link(&artist, &title)))
}
