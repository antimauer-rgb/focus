//! Focus — local Minecraft server host. Created by toNyCertified.

mod backups;
mod engines;
mod files;
mod modrinth;
mod playit;
mod scheduler;
mod server_process;
mod sftp_server;
mod tray;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{Manager, RunEvent, WindowEvent};

pub const CREATE_NO_WINDOW: u32 = 0x0800_0000;
pub const USER_AGENT: &str = "toNyCertified/Focus/1.0.0 (local Minecraft server host)";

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
        return Err("Server name must be 1–48 characters".into());
    }
    if !n.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == ' ' || c == '.') || n.starts_with('.') {
        return Err("Server name may only contain letters, numbers, spaces, '-', '_' and '.'".into());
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
    pub created: String,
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
    pub created: String,
}

impl From<&Profile> for PublicProfile {
    fn from(p: &Profile) -> Self {
        Self { id: p.id.clone(), username: p.username.clone(), avatar: p.avatar.clone(), local_only: p.local_only, created: p.created.clone() }
    }
}

#[tauri::command]
fn list_profiles(state: tauri::State<'_, AppState>) -> Vec<PublicProfile> {
    state.with_data(|d| d.profiles.iter().map(PublicProfile::from).collect())
}

#[tauri::command]
async fn register(state: tauri::State<'_, AppState>, username: String, password: String) -> Result<PublicProfile, String> {
    let username = username.trim().to_string();
    if username.len() < 3 || username.len() > 24 {
        return Err("Username must be 3–24 characters".into());
    }
    if password.len() < 4 {
        return Err("Password must be at least 4 characters".into());
    }
    if state.with_data(|d| d.profiles.iter().any(|p| p.username.eq_ignore_ascii_case(&username))) {
        return Err("That username is already taken".into());
    }
    let salt = random_string(16);
    let hash = tokio::task::spawn_blocking({
        let (p, s) = (password.clone(), salt.clone());
        move || hash_password(&p, &s)
    })
    .await
    .map_err(|e| e.to_string())?;
    let profile = Profile { id: random_string(12), username, password_hash: hash, salt, avatar: None, local_only: false, created: now_iso() };
    let public = PublicProfile::from(&profile);
    state.mutate_data(|d| {
        d.last_profile = Some(profile.id.clone());
        d.profiles.push(profile);
    })?;
    Ok(public)
}

#[tauri::command]
async fn login(state: tauri::State<'_, AppState>, username: String, password: String) -> Result<PublicProfile, String> {
    let profile = state
        .with_data(|d| d.profiles.iter().find(|p| p.username.eq_ignore_ascii_case(username.trim())).cloned())
        .ok_or("No profile with that username")?;
    if profile.local_only {
        return Err("This is a password-less local profile — use “Continue with Local Profile”".into());
    }
    let (p, s) = (password.clone(), profile.salt.clone());
    let hash = tokio::task::spawn_blocking(move || hash_password(&p, &s)).await.map_err(|e| e.to_string())?;
    if hash != profile.password_hash {
        return Err("Incorrect password".into());
    }
    state.mutate_data(|d| d.last_profile = Some(profile.id.clone()))?;
    Ok(PublicProfile::from(&profile))
}

#[tauri::command]
fn continue_local(state: tauri::State<'_, AppState>) -> Result<PublicProfile, String> {
    state.mutate_data(|d| {
        if let Some(p) = d.profiles.iter().find(|p| p.local_only) {
            d.last_profile = Some(p.id.clone());
            return PublicProfile::from(p);
        }
        let user = std::env::var("USERNAME").unwrap_or_else(|_| "Player".into());
        let p = Profile { id: random_string(12), username: user, password_hash: String::new(), salt: String::new(), avatar: None, local_only: true, created: now_iso() };
        let public = PublicProfile::from(&p);
        d.last_profile = Some(p.id.clone());
        d.profiles.push(p);
        public
    })
}

#[tauri::command]
fn switch_profile(state: tauri::State<'_, AppState>, id: String) -> Result<PublicProfile, String> {
    // Only local (password-less) profiles can be switched to without login.
    let p = state.with_data(|d| d.profiles.iter().find(|p| p.id == id).cloned()).ok_or("Profile not found")?;
    if !p.local_only {
        return Err("Password required".into());
    }
    state.mutate_data(|d| d.last_profile = Some(id))?;
    Ok(PublicProfile::from(&p))
}

#[tauri::command]
fn update_profile(state: tauri::State<'_, AppState>, id: String, username: Option<String>, avatar: Option<String>) -> Result<PublicProfile, String> {
    state.mutate_data(|d| {
        if let Some(u) = &username {
            let u = u.trim();
            if u.len() < 3 || u.len() > 24 {
                return Err("Username must be 3–24 characters".to_string());
            }
            if d.profiles.iter().any(|p| p.id != id && p.username.eq_ignore_ascii_case(u)) {
                return Err("That username is already taken".to_string());
            }
        }
        let p = d.profiles.iter_mut().find(|p| p.id == id).ok_or("Profile not found")?;
        if let Some(u) = username {
            p.username = u.trim().to_string();
        }
        if let Some(a) = avatar {
            if a.len() > 3_000_000 {
                return Err("Avatar image is too large (max ~2 MB)".to_string());
            }
            p.avatar = if a.is_empty() { None } else { Some(a) };
        }
        Ok(PublicProfile::from(&*p))
    })?
}

#[tauri::command]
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

#[tauri::command]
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

#[tauri::command]
fn save_settings(state: tauri::State<'_, AppState>, settings: Settings) -> Result<Settings, String> {
    state.mutate_data(|d| {
        d.settings = settings;
        d.settings.ram_mb = d.settings.ram_mb.max(512);
        d.settings.volume = d.settings.volume.clamp(0.0, 1.0);
        d.settings.clone()
    })
}

#[tauri::command]
fn set_active_server(app: tauri::AppHandle, state: tauri::State<'_, AppState>, name: Option<String>) -> Result<(), String> {
    state.mutate_data(|d| d.active_server = name)?;
    tray::refresh(&app);
    Ok(())
}

#[tauri::command]
fn list_servers(state: tauri::State<'_, AppState>) -> Vec<ServerMeta> {
    state.with_data(|d| d.servers.clone())
}

#[tauri::command]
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
        return Err("Stop the server before deleting it".into());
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

#[tauri::command]
fn open_path(path: String) -> Result<(), String> {
    // Only allow opening things inside Documents/Focus.
    let p = PathBuf::from(&path);
    let root = focus_root();
    let canon = p.canonicalize().map_err(|e| e.to_string())?;
    if !canon.starts_with(root.canonicalize().map_err(|e| e.to_string())?) {
        return Err("Path is outside the Focus folder".into());
    }
    no_window_std(&mut std::process::Command::new("explorer")).arg(canon).spawn().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err("Invalid URL".into());
    }
    #[cfg(windows)]
    {
        no_window_std(&mut std::process::Command::new("rundll32")).args(["url.dll,FileProtocolHandler", &url]).spawn().map_err(|e| e.to_string())?;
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

#[tauri::command]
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

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct JavaInstall {
    path: String,
    version: String,
    major: u32,
}

fn java_version(path: &Path) -> Option<(String, u32)> {
    let out = no_window_std(&mut std::process::Command::new(path)).arg("-version").output().ok()?;
    let text = String::from_utf8_lossy(&out.stderr).to_string() + &String::from_utf8_lossy(&out.stdout);
    let first = text.lines().next()?.to_string();
    let re = regex::Regex::new(r#"version "([^"]+)""#).ok()?;
    let v = re.captures(&first).map(|c| c[1].to_string()).unwrap_or_else(|| first.clone());
    let major = if let Some(rest) = v.strip_prefix("1.") { rest.split('.').next()?.parse().ok()? } else { v.split(|c: char| !c.is_ascii_digit()).next()?.parse().ok()? };
    Some((first.trim().to_string(), major))
}

#[tauri::command]
async fn scan_java() -> Vec<JavaInstall> {
    tokio::task::spawn_blocking(|| {
        let mut candidates: Vec<PathBuf> = vec![];
        if let Ok(out) = no_window_std(&mut std::process::Command::new("where")).arg("java").output() {
            for l in String::from_utf8_lossy(&out.stdout).lines() {
                candidates.push(PathBuf::from(l.trim()));
            }
        }
        if let Ok(home) = std::env::var("JAVA_HOME") {
            candidates.push(PathBuf::from(home).join("bin").join("java.exe"));
        }
        // Registry (JavaSoft, Adoptium, Azul, Microsoft)
        for key in [r"HKLM\SOFTWARE\JavaSoft", r"HKLM\SOFTWARE\Eclipse Adoptium", r"HKLM\SOFTWARE\Eclipse Foundation", r"HKLM\SOFTWARE\Azul Systems", r"HKLM\SOFTWARE\Microsoft\JDK"] {
            if let Ok(out) = no_window_std(&mut std::process::Command::new("reg")).args(["query", key, "/s"]).output() {
                for l in String::from_utf8_lossy(&out.stdout).lines() {
                    let l = l.trim();
                    if l.starts_with("JavaHome") || l.starts_with("Path") || l.starts_with("InstallationPath") {
                        if let Some(idx) = l.find("REG_SZ") {
                            let p = l[idx + 6..].trim();
                            candidates.push(PathBuf::from(p).join("bin").join("java.exe"));
                        }
                    }
                }
            }
        }
        let roots = [std::env::var("ProgramFiles").unwrap_or_else(|_| r"C:\Program Files".into()), std::env::var("ProgramFiles(x86)").unwrap_or_else(|_| r"C:\Program Files (x86)".into())];
        for root in roots {
            for vendor in ["Java", "Eclipse Adoptium", "Eclipse Foundation", "AdoptOpenJDK", "Microsoft", "Zulu", "BellSoft", "Amazon Corretto", "Semeru", "GraalVM"] {
                let dir = Path::new(&root).join(vendor);
                if let Ok(rd) = std::fs::read_dir(&dir) {
                    for e in rd.flatten() {
                        candidates.push(e.path().join("bin").join("java.exe"));
                    }
                }
            }
        }
        if let Some(home) = dirs::home_dir() {
            for sub in [".jdks", ".gradle/jdks"] {
                if let Ok(rd) = std::fs::read_dir(home.join(sub)) {
                    for e in rd.flatten() {
                        candidates.push(e.path().join("bin").join("java.exe"));
                    }
                }
            }
        }
        let mut seen = std::collections::HashSet::new();
        let mut out = vec![];
        for c in candidates {
            if !c.exists() {
                continue;
            }
            let key = c.canonicalize().unwrap_or(c.clone()).to_string_lossy().to_lowercase();
            if !seen.insert(key) {
                continue;
            }
            if let Some((version, major)) = java_version(&c) {
                out.push(JavaInstall { path: c.to_string_lossy().to_string(), version, major });
            }
        }
        out.sort_by(|a, b| b.major.cmp(&a.major));
        out
    })
    .await
    .unwrap_or_default()
}

#[tauri::command]
async fn check_java(path: String) -> Result<JavaInstall, String> {
    tokio::task::spawn_blocking(move || {
        let p = PathBuf::from(&path);
        java_version(&p).map(|(version, major)| JavaInstall { path, version, major }).ok_or_else(|| "Not a valid Java executable".to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

// ---------------------------------------------------------------------------
// Window helpers
// ---------------------------------------------------------------------------

#[tauri::command]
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
        quitting: Default::default(),
    };
    // Persist defaults (e.g. generated SFTP credentials) on first launch.
    let _ = state.data.lock().unwrap().save();

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(state)
        .setup(|app| {
            tray::create(app.handle())?;
            scheduler::spawn(app.handle().clone());
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let app = window.app_handle();
                let state = app.state::<AppState>();
                if state.settings().minimize_to_tray && !state.quitting.load(std::sync::atomic::Ordering::SeqCst) {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            list_profiles,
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
            scan_java,
            check_java,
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
            sftp_server::sftp_status,
            sftp_server::sftp_start,
            sftp_server::sftp_stop,
            sftp_server::sftp_update_settings,
            sftp_server::sftp_regenerate_password,
            scheduler::list_schedules,
            scheduler::save_schedule,
            scheduler::delete_schedule,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Focus");

    app.run(|handle, event| {
        if let RunEvent::Exit = event {
            cleanup_children(handle);
        }
    });
}
