//! Focus — local Minecraft server host. Created by toNyCertified.

mod backups;
mod client_api;
mod custom_plugins;
mod engines;
mod files;
mod instances;
mod island;
mod java;
mod launcher;
mod modrinth;
mod msauth;
mod playit;
mod remote;
mod scheduler;
mod server_process;
mod sftp_client;
mod sftp_server;
mod spotify;
mod tray;
mod viz;
mod worlds;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{Manager, RunEvent, WindowEvent};

pub const CREATE_NO_WINDOW: u32 = 0x0800_0000;
pub const USER_AGENT: &str = "toNyCertified/Focus/1.0.0 (local Minecraft server host)";

/// UI language for backend messages (true = Polish, the default).
static LANG_PL: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(true);

pub fn is_pl() -> bool {
    LANG_PL.load(std::sync::atomic::Ordering::Relaxed)
}

/// Picks the Polish or English variant of a user-facing message.
pub fn tr(pl: &str, en: &str) -> String {
    if is_pl() { pl } else { en }.to_string()
}

fn apply_language(lang: &str) {
    LANG_PL.store(lang != "en", std::sync::atomic::Ordering::Relaxed);
}

// ---------------------------------------------------------------------------
// Paths
// ---------------------------------------------------------------------------

pub fn focus_root() -> PathBuf {
    dirs::document_dir()
        .unwrap_or_else(|| dirs::home_dir().unwrap_or_else(|| PathBuf::from(".")).join("Documents"))
        .join("Focus")
}
pub fn servers_dir() -> PathBuf {
    focus_root().join("servers")
}
pub fn backups_dir() -> PathBuf {
    focus_root().join("backups")
}
pub fn bin_dir() -> PathBuf {
    focus_root().join("bin")
}
pub fn app_data_path() -> PathBuf {
    focus_root().join("app_data.json")
}

/// Validates a server name so it can never escape `servers/`.
pub fn sanitize_server_name(name: &str) -> Result<String, String> {
    let n = name.trim();
    if n.is_empty() || n.len() > 48 {
        return Err(tr("Nazwa serwera musi mieć 1–48 znaków", "Server name must be 1–48 characters"));
    }
    if !n.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == ' ' || c == '.') || n.starts_with('.') {
        return Err(tr("Nazwa serwera może zawierać tylko litery, cyfry, spacje, '-', '_' i '.'", "Server name may only contain letters, numbers, spaces, '-', '_' and '.'"));
    }
    Ok(n.to_string())
}

pub fn server_path(name: &str) -> Result<PathBuf, String> {
    let n = sanitize_server_name(name)?;
    Ok(servers_dir().join(n))
}

pub fn ensure_dirs() {
    for d in [focus_root(), servers_dir(), backups_dir(), bin_dir()] {
        let _ = std::fs::create_dir_all(d);
    }
}

// ---------------------------------------------------------------------------
// Persistent app data (Documents/Focus/app_data.json)
// ---------------------------------------------------------------------------

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    pub id: String,
    pub username: String,
    #[serde(default)]
    pub password_hash: String,
    #[serde(default)]
    pub salt: String,
    #[serde(default)]
    pub avatar: Option<String>,
    #[serde(default)]
    pub local_only: bool,
    /// Remembered accounts log in with one click (and automatically on start-up).
    #[serde(default)]
    pub remember: bool,
    #[serde(default)]
    pub microsoft: Option<MsAccount>,
    pub created: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct MsAccount {
    pub uuid: String,
    pub refresh_token: String,
    pub access_token: String,
    pub expires_at: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub java_path: Option<String>,
    pub ram_mb: u32,
    pub aikar_flags: bool,
    pub jvm_args: String,
    pub auto_eula: bool,
    pub sounds: bool,
    pub volume: f32,
    pub blur: u32,
    pub glow: bool,
    pub minimize_to_tray: bool,
    /// "pl" | "en"
    pub language: String,
    /// Disables expensive glass/blur effects — auto-enabled on ≤ 8 GB RAM.
    pub performance_mode: bool,
    pub client_ram_mb: u32,
    pub perf_auto_set: bool,
    /// CurseForge API key (free, console.curseforge.com) — needed for the map browser.
    pub curseforge_key: String,
    /// Client ID of the user's own Spotify app (developer.spotify.com/dashboard).
    pub spotify_client_id: String,
    /// When the game window is minimised, rewind Spotify this many ms as control returns to the app.
    pub spotify_handoff_ms: u32,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            java_path: None,
            ram_mb: 4096,
            aikar_flags: true,
            jvm_args: String::new(),
            auto_eula: true,
            sounds: true,
            volume: 0.5,
            blur: 40,
            glow: true,
            minimize_to_tray: false,
            language: "pl".into(),
            performance_mode: false,
            client_ram_mb: 3072,
            perf_auto_set: false,
            curseforge_key: String::new(),
            spotify_client_id: String::new(),
            spotify_handoff_ms: 3000,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ServerMeta {
    pub name: String,
    pub engine: String,
    pub mc_version: String,
    #[serde(default)]
    pub build: String,
    pub jar: String,
    pub port: u16,
    #[serde(default)]
    pub ram_mb: Option<u32>,
    pub created: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ScheduleRule {
    pub id: String,
    pub server: String,
    /// "restart" | "backup" | "command"
    pub kind: String,
    #[serde(default)]
    pub command: String,
    /// "interval" | "daily"
    pub mode: String,
    #[serde(default)]
    pub interval_minutes: u32,
    /// "HH:MM"
    #[serde(default)]
    pub time: String,
    /// 0 = Monday … 6 = Sunday
    #[serde(default)]
    pub days: Vec<u8>,
    pub enabled: bool,
    #[serde(default)]
    pub last_run: Option<i64>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase", default)]
pub struct SftpSettings {
    pub username: String,
    pub password: String,
    pub port: u16,
    pub expose_playit: bool,
}

impl Default for SftpSettings {
    fn default() -> Self {
        Self {
            username: format!("focus-{}", random_string(4).to_lowercase()),
            password: random_string(14),
            port: 2022,
            expose_playit: false,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct AppData {
    pub profiles: Vec<Profile>,
    pub last_profile: Option<String>,
    pub settings: Settings,
    pub servers: Vec<ServerMeta>,
    pub active_server: Option<String>,
    pub schedules: Vec<ScheduleRule>,
    pub sftp: SftpSettings,
    pub sftp_profiles: Vec<sftp_client::SftpProfile>,
    pub sftp_known_hosts: std::collections::HashMap<String, String>,
    pub shares: Vec<remote::Share>,
    pub remotes: Vec<remote::RemoteServer>,
    /// 0 = default (remote::DEFAULT_SHARE_PORT)
    pub share_port: u16,
    pub instances: Vec<instances::Instance>,
    pub launcher: instances::LauncherSettings,
}

impl AppData {
    pub fn load() -> Self {
        ensure_dirs();
        let mut data: AppData = std::fs::read_to_string(app_data_path())
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();
        // Drop servers whose folder was removed by hand.
        data.servers.retain(|s| servers_dir().join(&s.name).exists());
        data
    }

    pub fn save(&self) -> Result<(), String> {
        ensure_dirs();
        let tmp = app_data_path().with_extension("json.tmp");
        let json = serde_json::to_string_pretty(self).map_err(|e| e.to_string())?;
        std::fs::write(&tmp, json).map_err(|e| e.to_string())?;
        std::fs::rename(&tmp, app_data_path()).map_err(|e| e.to_string())
    }
}

pub struct AppState {
    pub data: Mutex<AppData>,
    pub sys: Mutex<sysinfo::System>,
    pub servers: tokio::sync::Mutex<HashMap<String, server_process::RunningServer>>,
    pub logs: Mutex<HashMap<String, std::collections::VecDeque<server_process::LogLine>>>,
    pub statuses: Mutex<HashMap<String, server_process::StatusInfo>>,
    pub playit: tokio::sync::Mutex<playit::PlayitState>,
    pub sftp: tokio::sync::Mutex<Option<sftp_server::SftpRuntime>>,
    pub client: tokio::sync::Mutex<launcher::ClientRuntime>,
    pub quitting: std::sync::atomic::AtomicBool,
}

impl AppState {
    pub fn with_data<R>(&self, f: impl FnOnce(&mut AppData) -> R) -> R {
        let mut g = self.data.lock().unwrap();
        f(&mut g)
    }
    pub fn mutate_data<R>(&self, f: impl FnOnce(&mut AppData) -> R) -> Result<R, String> {
        let mut g = self.data.lock().unwrap();
        let r = f(&mut g);
        g.save()?;
        Ok(r)
    }
    pub fn settings(&self) -> Settings {
        self.data.lock().unwrap().settings.clone()
    }
    pub fn server_meta(&self, name: &str) -> Option<ServerMeta> {
        self.data.lock().unwrap().servers.iter().find(|s| s.name == name).cloned()
    }
}

pub fn random_string(len: usize) -> String {
    use rand::Rng;
    const CHARS: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
    let mut rng = rand::thread_rng();
    (0..len).map(|_| CHARS[rng.gen_range(0..CHARS.len())] as char).collect()
}

pub fn now_iso() -> String {
    chrono::Local::now().to_rfc3339()
}

/// Applies CREATE_NO_WINDOW to std commands on Windows.
pub fn no_window_std(cmd: &mut std::process::Command) -> &mut std::process::Command {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

/// Kills a process tree (java.exe / playit.exe) without flashing a console.
pub fn kill_tree(pid: u32) {
    #[cfg(windows)]
    {
        let _ = no_window_std(&mut std::process::Command::new("taskkill"))
            .args(["/PID", &pid.to_string(), "/T", "/F"])
            .status();
    }
    #[cfg(not(windows))]
    {
        let _ = std::process::Command::new("kill").args(["-9", &pid.to_string()]).status();
    }
}

// ---------------------------------------------------------------------------
// Auth / profiles
// ---------------------------------------------------------------------------

fn hash_password(password: &str, salt: &str) -> String {
    // Iterated salted SHA-256 (local-only profiles).
    let mut digest = Sha256::digest(format!("{salt}:{password}").as_bytes()).to_vec();
    for _ in 0..120_000 {
        let mut h = Sha256::new();
        h.update(&digest);
        h.update(salt.as_bytes());
        digest = h.finalize().to_vec();
    }
    hex::encode(digest)
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct PublicProfile {
    pub id: String,
    pub username: String,
    pub avatar: Option<String>,
    pub local_only: bool,
    pub premium: bool,
    pub uuid: Option<String>,
    pub remember: bool,
    pub created: String,
}

impl From<&Profile> for PublicProfile {
    fn from(p: &Profile) -> Self {
        Self {
            id: p.id.clone(),
            username: p.username.clone(),
            avatar: p.avatar.clone(),
            local_only: p.local_only,
            premium: p.microsoft.is_some(),
            uuid: p.microsoft.as_ref().map(|m| m.uuid.clone()),
            remember: p.remember || p.local_only || p.microsoft.is_some(),
            created: p.created.clone(),
        }
    }
}

#[tauri::command(async)]
fn list_profiles(state: tauri::State<'_, AppState>) -> Vec<PublicProfile> {
    state.with_data(|d| d.profiles.iter().map(PublicProfile::from).collect())
}

#[tauri::command]
async fn register(state: tauri::State<'_, AppState>, username: String, password: String, remember: Option<bool>) -> Result<PublicProfile, String> {
    let username = username.trim().to_string();
    if username.len() < 3 || username.len() > 24 {
        return Err(tr("Nazwa użytkownika musi mieć 3–24 znaki", "Username must be 3–24 characters"));
    }
    if password.len() < 4 {
        return Err(tr("Hasło musi mieć co najmniej 4 znaki", "Password must be at least 4 characters"));
    }
    if state.with_data(|d| d.profiles.iter().any(|p| p.username.eq_ignore_ascii_case(&username))) {
        return Err(tr("Ta nazwa użytkownika jest już zajęta", "That username is already taken"));
    }
    let salt = random_string(16);
    let hash = tokio::task::spawn_blocking({
        let (p, s) = (password.clone(), salt.clone());
        move || hash_password(&p, &s)
    })
    .await
    .map_err(|e| e.to_string())?;
    let profile = Profile { id: random_string(12), username, password_hash: hash, salt, avatar: None, local_only: false, remember: remember.unwrap_or(true), microsoft: None, created: now_iso() };
    let public = PublicProfile::from(&profile);
    state.mutate_data(|d| {
        d.last_profile = Some(profile.id.clone());
        d.profiles.push(profile);
    })?;
    Ok(public)
}

#[tauri::command]
async fn login(state: tauri::State<'_, AppState>, username: String, password: String, remember: Option<bool>) -> Result<PublicProfile, String> {
    let profile = state
        .with_data(|d| d.profiles.iter().find(|p| p.username.eq_ignore_ascii_case(username.trim())).cloned())
        .ok_or_else(|| tr("Nie ma profilu o tej nazwie", "No profile with that username"))?;
    if profile.local_only {
        return Err(tr("To profil lokalny bez hasła — wybierz go z listy kont", "This is a password-less local profile — pick it from the account list"));
    }
    let (p, s) = (password.clone(), profile.salt.clone());
    let hash = tokio::task::spawn_blocking(move || hash_password(&p, &s)).await.map_err(|e| e.to_string())?;
    if hash != profile.password_hash {
        return Err(tr("Nieprawidłowe hasło", "Incorrect password"));
    }
    let remember = remember.unwrap_or(true);
    state.mutate_data(|d| {
        d.last_profile = Some(profile.id.clone());
        if let Some(p) = d.profiles.iter_mut().find(|p| p.id == profile.id) {
            p.remember = remember;
        }
    })?;
    let mut p = profile.clone();
    p.remember = remember;
    Ok(PublicProfile::from(&p))
}

/// Logs into the last used account on start-up if it is remembered.
#[tauri::command(async)]
fn auto_login(state: tauri::State<'_, AppState>) -> Option<PublicProfile> {
    state.with_data(|d| {
        let id = d.last_profile.clone()?;
        let p = d.profiles.iter().find(|p| p.id == id)?;
        let public = PublicProfile::from(p);
        public.remember.then_some(public)
    })
}

/// One-click login from the account switcher (remembered accounts only).
#[tauri::command(async)]
fn login_saved(state: tauri::State<'_, AppState>, id: String) -> Result<PublicProfile, String> {
    let p = state.with_data(|d| d.profiles.iter().find(|p| p.id == id).cloned()).ok_or_else(|| tr("Nie znaleziono profilu", "Profile not found"))?;
    let public = PublicProfile::from(&p);
    if !public.remember {
        return Err(tr("Wymagane hasło", "Password required"));
    }
    state.mutate_data(|d| d.last_profile = Some(id))?;
    Ok(public)
}

/// Removes an account from this PC.
#[tauri::command(async)]
fn remove_profile(state: tauri::State<'_, AppState>, id: String) -> Result<(), String> {
    state.mutate_data(|d| {
        d.profiles.retain(|p| p.id != id);
        if d.last_profile.as_deref() == Some(id.as_str()) {
            d.last_profile = None;
        }
    })
}

#[tauri::command(async)]
fn continue_local(state: tauri::State<'_, AppState>) -> Result<PublicProfile, String> {
    state.mutate_data(|d| {
        if let Some(p) = d.profiles.iter().find(|p| p.local_only) {
            d.last_profile = Some(p.id.clone());
            return PublicProfile::from(p);
        }
        let user = std::env::var("USERNAME").unwrap_or_else(|_| "Player".into());
        let p = Profile { id: random_string(12), username: user, password_hash: String::new(), salt: String::new(), avatar: None, local_only: true, remember: true, microsoft: None, created: now_iso() };
        let public = PublicProfile::from(&p);
        d.last_profile = Some(p.id.clone());
        d.profiles.push(p);
        public
    })
}

#[tauri::command(async)]
fn switch_profile(state: tauri::State<'_, AppState>, id: String) -> Result<PublicProfile, String> {
    // Only local (password-less) profiles can be switched to without login.
    let p = state.with_data(|d| d.profiles.iter().find(|p| p.id == id).cloned()).ok_or_else(|| tr("Nie znaleziono profilu", "Profile not found"))?;
    if !PublicProfile::from(&p).remember {
        return Err(tr("Wymagane hasło", "Password required"));
    }
    state.mutate_data(|d| d.last_profile = Some(id))?;
    Ok(PublicProfile::from(&p))
}

#[tauri::command(async)]
fn update_profile(state: tauri::State<'_, AppState>, id: String, username: Option<String>, avatar: Option<String>) -> Result<PublicProfile, String> {
    state.mutate_data(|d| {
        if let Some(u) = &username {
            let u = u.trim();
            if u.len() < 3 || u.len() > 24 {
                return Err(tr("Nazwa użytkownika musi mieć 3–24 znaki", "Username must be 3–24 characters"));
            }
            if d.profiles.iter().any(|p| p.id != id && p.username.eq_ignore_ascii_case(u)) {
                return Err(tr("Ta nazwa użytkownika jest już zajęta", "That username is already taken"));
            }
        }
        let p = d.profiles.iter_mut().find(|p| p.id == id).ok_or_else(|| tr("Nie znaleziono profilu", "Profile not found"))?;
        if let Some(u) = username {
            p.username = u.trim().to_string();
        }
        if let Some(a) = avatar {
            if a.len() > 3_000_000 {
                return Err(tr("Avatar jest za duży (maks. ~2 MB)", "Avatar image is too large (max ~2 MB)"));
            }
            p.avatar = if a.is_empty() { None } else { Some(a) };
        }
        Ok(PublicProfile::from(&*p))
    })?
}

#[tauri::command(async)]
fn logout(state: tauri::State<'_, AppState>) -> Result<(), String> {
    state.mutate_data(|d| d.last_profile = None)
}

// ---------------------------------------------------------------------------
// Settings & bootstrap
// ---------------------------------------------------------------------------

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Bootstrap {
    settings: Settings,
    servers: Vec<ServerMeta>,
    active_server: Option<String>,
    focus_root: String,
    total_ram_mb: u64,
}

#[tauri::command(async)]
fn bootstrap(state: tauri::State<'_, AppState>) -> Bootstrap {
    let total = state.sys.lock().unwrap().total_memory() / 1024 / 1024;
    state.with_data(|d| Bootstrap {
        settings: d.settings.clone(),
        servers: d.servers.clone(),
        active_server: d.active_server.clone(),
        focus_root: focus_root().to_string_lossy().to_string(),
        total_ram_mb: total,
    })
}

#[tauri::command(async)]
fn save_settings(app: tauri::AppHandle, state: tauri::State<'_, AppState>, settings: Settings) -> Result<Settings, String> {
    apply_language(&settings.language);
    let r = state.mutate_data(|d| {
        d.settings = settings;
        d.settings.ram_mb = d.settings.ram_mb.max(512);
        d.settings.volume = d.settings.volume.clamp(0.0, 1.0);
        d.settings.client_ram_mb = d.settings.client_ram_mb.max(1024);
        d.settings.clone()
    });
    tray::refresh(&app);
    r
}

#[tauri::command(async)]
fn set_active_server(app: tauri::AppHandle, state: tauri::State<'_, AppState>, name: Option<String>) -> Result<(), String> {
    state.mutate_data(|d| d.active_server = name)?;
    tray::refresh(&app);
    Ok(())
}

#[tauri::command(async)]
fn list_servers(state: tauri::State<'_, AppState>) -> Vec<ServerMeta> {
    state.with_data(|d| d.servers.clone())
}

#[tauri::command(async)]
fn set_server_ram(state: tauri::State<'_, AppState>, name: String, ram_mb: Option<u32>) -> Result<(), String> {
    state.mutate_data(|d| {
        if let Some(s) = d.servers.iter_mut().find(|s| s.name == name) {
            s.ram_mb = ram_mb.map(|r| r.max(512));
        }
    })
}

#[tauri::command]
async fn delete_server(app: tauri::AppHandle, state: tauri::State<'_, AppState>, name: String) -> Result<(), String> {
    if state.servers.lock().await.contains_key(&name) {
        return Err(tr("Zatrzymaj serwer przed usunięciem", "Stop the server before deleting it"));
    }
    let path = server_path(&name)?;
    if path.exists() {
        tokio::fs::remove_dir_all(&path).await.map_err(|e| e.to_string())?;
    }
    state.mutate_data(|d| {
        d.servers.retain(|s| s.name != name);
        d.schedules.retain(|s| s.server != name);
        if d.active_server.as_deref() == Some(&name) {
            d.active_server = d.servers.first().map(|s| s.name.clone());
        }
    })?;
    tray::refresh(&app);
    Ok(())
}

#[tauri::command(async)]
fn open_path(path: String) -> Result<(), String> {
    // Only allow opening things inside Documents/Focus.
    let p = PathBuf::from(&path);
    let root = focus_root();
    let canon = p.canonicalize().map_err(|e| e.to_string())?;
    if !canon.starts_with(root.canonicalize().map_err(|e| e.to_string())?) {
        return Err(tr("Ścieżka jest poza folderem Focus", "Path is outside the Focus folder"));
    }
    no_window_std(&mut std::process::Command::new("explorer")).arg(canon).spawn().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command(async)]
fn open_url(url: String) -> Result<(), String> {
    open_url_external(&url)
}

pub fn open_url_external(url: &str) -> Result<(), String> {
    if !(url.starts_with("https://") || url.starts_with("http://") || url == "spotify:" || url.starts_with("spotify:")) {
        return Err(tr("Nieprawidłowy adres URL", "Invalid URL"));
    }
    #[cfg(windows)]
    {
        no_window_std(&mut std::process::Command::new("rundll32")).args(["url.dll,FileProtocolHandler", url]).spawn().map_err(|e| e.to_string())?;
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// Host system
// ---------------------------------------------------------------------------

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct HostStats {
    cpu: f32,
    used_mb: u64,
    total_mb: u64,
}

#[tauri::command(async)]
fn host_stats(state: tauri::State<'_, AppState>) -> HostStats {
    let mut sys = state.sys.lock().unwrap();
    sys.refresh_cpu_usage();
    sys.refresh_memory();
    HostStats { cpu: sys.global_cpu_usage(), used_mb: sys.used_memory() / 1024 / 1024, total_mb: sys.total_memory() / 1024 / 1024 }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct NetworkInfo {
    lan_ip: Option<String>,
    online: bool,
}

#[tauri::command]
async fn network_info() -> NetworkInfo {
    let lan_ip = local_ip_address::local_ip().ok().map(|ip| ip.to_string());
    let online = tokio::time::timeout(std::time::Duration::from_secs(3), tokio::net::TcpStream::connect("1.1.1.1:443"))
        .await
        .map(|r| r.is_ok())
        .unwrap_or(false);
    NetworkInfo { lan_ip, online }
}

// ---------------------------------------------------------------------------
// Window helpers
// ---------------------------------------------------------------------------

#[tauri::command(async)]
fn close_window(app: tauri::AppHandle, state: tauri::State<'_, AppState>) {
    if state.settings().minimize_to_tray {
        if let Some(w) = app.get_webview_window("main") {
            let _ = w.hide();
        }
    } else {
        quit_app(&app);
    }
}

pub fn quit_app(app: &tauri::AppHandle) {
    let state = app.state::<AppState>();
    state.quitting.store(true, std::sync::atomic::Ordering::SeqCst);
    cleanup_children(app);
    app.exit(0);
}

/// Terminates every child process (java.exe, playit.exe) and the SFTP server.
pub fn cleanup_children(app: &tauri::AppHandle) {
    let state = app.state::<AppState>();
    tauri::async_runtime::block_on(async {
        let mut servers = state.servers.lock().await;
        for (_, s) in servers.drain() {
            kill_tree(s.pid);
        }
        let mut p = state.playit.lock().await;
        if let Some(pid) = p.pid.take() {
            kill_tree(pid);
        }
        if let Some(rt) = state.sftp.lock().await.take() {
            rt.shutdown();
        }
    });
}

// ---------------------------------------------------------------------------
// Entry
// ---------------------------------------------------------------------------

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    ensure_dirs();
    let mut sys = sysinfo::System::new();
    sys.refresh_memory();
    sys.refresh_cpu_usage();
    let state = AppState {
        data: Mutex::new(AppData::load()),
        sys: Mutex::new(sys),
        servers: Default::default(),
        logs: Default::default(),
        statuses: Default::default(),
        playit: Default::default(),
        sftp: Default::default(),
        client: Default::default(),
        quitting: Default::default(),
    };
    {
        // First launch: tune defaults to the machine (8 GB PCs get performance mode + smaller heaps).
        let total_mb = state.sys.lock().unwrap().total_memory() / 1024 / 1024;
        let mut d = state.data.lock().unwrap();
        if !d.settings.perf_auto_set {
            d.settings.perf_auto_set = true;
            d.settings.performance_mode = total_mb <= 8800;
            if total_mb <= 8800 {
                d.settings.ram_mb = d.settings.ram_mb.min(2560);
                d.settings.client_ram_mb = 2048;
                d.settings.blur = 24;
            }
        }
        apply_language(&d.settings.language);
    }
    // Persist defaults (e.g. generated SFTP credentials) on first launch.
    let _ = state.data.lock().unwrap().save();

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(state)
        .setup(|app| {
            tray::create(app.handle())?;
            if let Err(e) = island::create(app.handle()) {
                eprintln!("[Focus] island window: {e}");
            }
            scheduler::spawn(app.handle().clone());
            remote::ensure_api(app.handle());
            client_api::start(app.handle());
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            let app = window.app_handle();
            match event {
                WindowEvent::CloseRequested { api, .. } => {
                    let state = app.state::<AppState>();
                    if state.settings().minimize_to_tray && !state.quitting.load(std::sync::atomic::Ordering::SeqCst) {
                        api.prevent_close();
                        let _ = window.hide();
                        island::set_main_away(app, true);
                    }
                }
                WindowEvent::Resized(_) => {
                    let away = window.is_minimized().unwrap_or(false) || !window.is_visible().unwrap_or(true);
                    island::set_main_away(app, away);
                }
                WindowEvent::Focused(true) => island::set_main_away(app, false),
                // The island window would otherwise keep the process alive after main closes.
                WindowEvent::Destroyed => quit_app(app),
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            list_profiles,
            auto_login,
            login_saved,
            remove_profile,
            register,
            login,
            continue_local,
            switch_profile,
            update_profile,
            logout,
            bootstrap,
            save_settings,
            set_active_server,
            list_servers,
            set_server_ram,
            delete_server,
            open_path,
            open_url,
            host_stats,
            network_info,
            java::scan_java,
            java::check_java,
            close_window,
            server_process::start_server,
            server_process::stop_server,
            server_process::restart_server,
            server_process::send_command,
            server_process::server_status,
            server_process::all_statuses,
            server_process::server_logs,
            server_process::server_stats,
            engines::engine_versions,
            engines::create_server,
            engines::install_engine,
            modrinth::modrinth_search,
            modrinth::modrinth_install,
            modrinth::installed_addons,
            files::list_dir,
            files::read_text_file,
            files::write_text_file,
            files::create_folder,
            files::rename_path,
            files::delete_path,
            files::upload_files,
            files::read_properties,
            files::write_properties,
            backups::create_backup,
            backups::list_backups,
            backups::restore_backup,
            backups::delete_backup,
            playit::playit_status,
            playit::playit_start,
            playit::playit_stop,
            custom_plugins::custom_plugins_list,
            custom_plugins::custom_plugin_set,
            custom_plugins::custom_plugin_export_source,
            sftp_client::sftp_client_connect,
            sftp_client::sftp_client_disconnect,
            sftp_client::sftp_client_ls,
            sftp_client::sftp_client_upload,
            sftp_client::sftp_client_download,
            sftp_client::sftp_client_delete,
            sftp_client::sftp_client_rename,
            sftp_client::sftp_client_mkdir,
            sftp_client::sftp_client_read_text,
            sftp_client::sftp_client_write_text,
            sftp_client::sftp_profiles_list,
            sftp_client::sftp_profile_save,
            sftp_client::sftp_profile_delete,
            sftp_client::sftp_forget_host,
            sftp_client::local_ls,
            remote::share_list,
            remote::share_create,
            remote::share_update,
            remote::share_delete,
            remote::share_set_port,
            remote::share_invite_code,
            remote::remote_add,
            remote::remote_list,
            remote::remote_remove,
            remote::remote_call,
            sftp_server::sftp_status,
            sftp_server::sftp_start,
            sftp_server::sftp_stop,
            sftp_server::sftp_update_settings,
            sftp_server::sftp_regenerate_password,
            scheduler::list_schedules,
            scheduler::save_schedule,
            scheduler::delete_schedule,
            msauth::ms_login,
            launcher::launch_minecraft,
            launcher::kill_minecraft,
            launcher::client_status,
            launcher::launch_instance,
            launcher::mc_console,
            launcher::mc_send,
            launcher::mc_clear_console,
            instances::instances_list,
            instances::instance_create,
            instances::instance_update,
            instances::instance_delete,
            instances::instance_duplicate,
            instances::launcher_settings,
            instances::launcher_settings_save,
            instances::mc_versions,
            instances::loader_versions,
            instances::instance_content,
            instances::instance_content_toggle,
            instances::instance_content_delete,
            instances::instance_content_add,
            instances::instance_check_updates,
            instances::instance_update_content,
            instances::mr_search,
            instances::mr_project,
            instances::mr_versions,
            instances::mr_tags,
            instances::instance_install,
            instances::mrpack_install,
            instances::inst_ls,
            instances::inst_read,
            instances::inst_write,
            instances::inst_delete,
            instances::inst_rename,
            instances::inst_mkdir,
            instances::inst_open,
            instances::instance_worlds,
            client_api::account_skin_info,
            client_api::account_skin_upload,
            client_api::account_cape_set,
            worlds::cf_worlds_search,
            worlds::cf_world_files,
            worlds::world_install,
            spotify::spotify_status,
            spotify::spotify_login,
            spotify::spotify_logout,
            spotify::spotify_call,
            spotify::spotify_handoff,
            spotify::spotify_play,
            island::island_content,
            island::island_resize,
            island::island_open_main,
            spotify::lyrics_get,
            viz::viz_start,
            viz::viz_stop,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Focus");

    app.run(|handle, event| {
        if let RunEvent::Exit = event {
            cleanup_children(handle);
        }
    });
}
