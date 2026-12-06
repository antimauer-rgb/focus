//! Spawning and supervising the Minecraft server JVM.

use crate::{kill_tree, server_path, AppState, CREATE_NO_WINDOW};
use serde::Serialize;
use std::collections::VecDeque;
use std::process::Stdio;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::{ChildStdin, Command};
use tokio::sync::Mutex;
use std::sync::Arc;

const LOG_CAP: usize = 1000;

/// Reads one line, tolerating non-UTF-8 bytes (Windows code pages, plugin colour codes).
/// `lines().next_line()` errors on invalid UTF-8, which silently killed the log reader.
pub async fn read_line_lossy<R: tokio::io::AsyncBufRead + Unpin>(r: &mut R, buf: &mut Vec<u8>) -> Option<String> {
    buf.clear();
    match r.read_until(b'\n', buf).await {
        Ok(0) | Err(_) => None,
        Ok(_) => {
            while matches!(buf.last(), Some(b'\n') | Some(b'\r')) {
                buf.pop();
            }
            Some(String::from_utf8_lossy(buf).into_owned())
        }
    }
}

pub const AIKAR_FLAGS: &[&str] = &[
    "-XX:+UseG1GC",
    "-XX:+ParallelRefProcEnabled",
    "-XX:MaxGCPauseMillis=200",
    "-XX:+UnlockExperimentalVMOptions",
    "-XX:+DisableExplicitGC",
    "-XX:+AlwaysPreTouch",
    "-XX:G1NewSizePercent=30",
    "-XX:G1MaxNewSizePercent=40",
    "-XX:G1HeapRegionSize=8M",
    "-XX:G1ReservePercent=20",
    "-XX:G1HeapWastePercent=5",
    "-XX:G1MixedGCCountTarget=4",
    "-XX:InitiatingHeapOccupancyPercent=15",
    "-XX:G1MixedGCLiveThresholdPercent=90",
    "-XX:G1RSetUpdatingPauseTimePercent=5",
    "-XX:SurvivorRatio=32",
    "-XX:+PerfDisableSharedMem",
    "-XX:MaxTenuringThreshold=1",
    "-Dusing.aikars.flags=https://mcflags.emc.gs",
    "-Daikars.new.flags=true",
];

pub struct RunningServer {
    pub pid: u32,
    pub stdin: Arc<Mutex<ChildStdin>>,
    pub allocated_mb: u32,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct LogLine {
    pub server: String,
    pub line: String,
    pub stream: String,
    pub ts: i64,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct StatusInfo {
    pub server: String,
    /// OFFLINE | STARTING | ONLINE | STOPPING
    pub status: String,
    pub started_at: Option<i64>,
    pub players: u32,
}

impl StatusInfo {
    fn offline(server: &str) -> Self {
        Self { server: server.into(), status: "OFFLINE".into(), started_at: None, players: 0 }
    }
}

pub fn set_status(app: &AppHandle, server: &str, status: &str) {
    let state = app.state::<AppState>();
    let info = {
        let mut map = state.statuses.lock().unwrap();
        let entry = map.entry(server.to_string()).or_insert_with(|| StatusInfo::offline(server));
        entry.status = status.to_string();
        match status {
            "STARTING" => {
                entry.started_at = Some(chrono::Utc::now().timestamp_millis());
                entry.players = 0;
            }
            "OFFLINE" => {
                entry.started_at = None;
                entry.players = 0;
            }
            _ => {}
        }
        entry.clone()
    };
    let _ = app.emit("server-status", info);
    crate::tray::refresh(app);
}

fn push_log(app: &AppHandle, server: &str, line: String, stream: &str) {
    let state = app.state::<AppState>();
    let entry = LogLine { server: server.to_string(), line, stream: stream.to_string(), ts: chrono::Utc::now().timestamp_millis() };
    {
        let mut logs = state.logs.lock().unwrap();
        let q = logs.entry(server.to_string()).or_insert_with(VecDeque::new);
        q.push_back(entry.clone());
        while q.len() > LOG_CAP {
            q.pop_front();
        }
    }
    let _ = app.emit("server-log", entry);
}

pub fn system_log(app: &AppHandle, server: &str, line: impl Into<String>) {
    push_log(app, server, line.into(), "focus");
}

fn status_of(app: &AppHandle, server: &str) -> String {
    app.state::<AppState>().statuses.lock().unwrap().get(server).map(|s| s.status.clone()).unwrap_or_else(|| "OFFLINE".into())
}

fn track_players(app: &AppHandle, server: &str, line: &str) {
    let delta: i32 = if line.contains(" joined the game") {
        1
    } else if line.contains(" left the game") {
        -1
    } else {
        return;
    };
    let state = app.state::<AppState>();
    let info = {
        let mut map = state.statuses.lock().unwrap();
        let Some(e) = map.get_mut(server) else { return };
        e.players = (e.players as i32 + delta).max(0) as u32;
        e.clone()
    };
    let _ = app.emit("server-status", info);
}

pub async fn start(app: &AppHandle, name: &str) -> Result<(), String> {
    let state = app.state::<AppState>();
    let meta = state.server_meta(name).ok_or_else(|| crate::tr("Nieznany serwer", "Unknown server"))?;
    if state.servers.lock().await.contains_key(name) {
        return Err(crate::tr("Serwer już działa", "Server is already running"));
    }
    let dir = server_path(name)?;
    let jar = dir.join(&meta.jar);
    if !jar.exists() {
        return Err(crate::tr(&format!("Brak pliku '{}' — zainstaluj ponownie silnik w zakładce Silniki i Pluginy", meta.jar), &format!("Server jar '{}' is missing — reinstall the engine in Engines & Plugins", meta.jar)));
    }
    let settings = state.settings();

    // EULA
    let eula = dir.join("eula.txt");
    let accepted = std::fs::read_to_string(&eula).map(|s| s.contains("eula=true")).unwrap_or(false);
    if !accepted {
        if settings.auto_eula {
            std::fs::write(&eula, "# Accepted via Focus (https://aka.ms/MinecraftEULA)\neula=true\n").map_err(|e| e.to_string())?;
        } else {
            return Err(crate::tr("EULA Minecrafta nie została zaakceptowana. Włącz „Auto-akceptacja EULA” w ustawieniach lub edytuj eula.txt.", "The Minecraft EULA is not accepted. Enable “Auto-accept EULA” in settings or edit eula.txt."));
        }
    }

    let ram = meta.ram_mb.unwrap_or(settings.ram_mb).max(512);
    // Use the configured Java, otherwise auto-pick (or download) the version this MC release needs.
    let java = match settings.java_path.clone().filter(|p| !p.trim().is_empty()) {
        Some(p) => p,
        None => crate::java::ensure_java(app, crate::java::required_java_for(&meta.mc_version)).await?.to_string_lossy().to_string(),
    };
    // Small initial heap: on 8 GB machines committing the full heap up-front causes stutter.
    let mut args: Vec<String> = vec![format!("-Xms{}M", (ram / 4).clamp(512, 1024)), format!("-Xmx{}M", ram)];
    if settings.aikar_flags {
        args.extend(
            AIKAR_FLAGS
                .iter()
                .filter(|f| !(settings.performance_mode && **f == "-XX:+AlwaysPreTouch"))
                .map(|s| s.to_string()),
        );
    }
    args.extend(settings.jvm_args.split_whitespace().map(|s| s.to_string()));
    args.push("-Dfile.encoding=UTF-8".into());
    args.push("-Dstdout.encoding=UTF-8".into());
    args.push("-Dstderr.encoding=UTF-8".into());
    args.push("-jar".into());
    args.push(meta.jar.clone());
    args.push("nogui".into());

    let mut cmd = Command::new(&java);
    cmd.args(&args).current_dir(&dir).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).kill_on_drop(false);
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let mut servers = state.servers.lock().await;
    if servers.contains_key(name) {
        return Err(crate::tr("Serwer już działa", "Server is already running"));
    }
    let mut child = cmd.spawn().map_err(|e| crate::tr(&format!("Nie udało się uruchomić Javy ({java}): {e}. Wybierz instalację Javy w ustawieniach."), &format!("Failed to launch Java ({java}): {e}. Pick a Java installation in Settings.")))?;
    let pid = child.id().unwrap_or(0);
    let stdin = child.stdin.take().ok_or("no stdin")?;
    let stdout = child.stdout.take().ok_or("no stdout")?;
    let stderr = child.stderr.take().ok_or("no stderr")?;

    servers.insert(name.to_string(), RunningServer { pid, stdin: Arc::new(Mutex::new(stdin)), allocated_mb: ram });
    drop(servers);

    state.logs.lock().unwrap().insert(name.to_string(), VecDeque::new());
    set_status(app, name, "STARTING");
    system_log(app, name, crate::tr(&format!("Uruchamiam {} {} z {} MB RAM ({})", meta.engine, meta.mc_version, ram, java), &format!("Launching {} {} with {} MB RAM ({})", meta.engine, meta.mc_version, ram, java)));

    // stdout reader
    {
        let app = app.clone();
        let name = name.to_string();
        tauri::async_runtime::spawn(async move {
            let mut reader = BufReader::new(stdout);
            let mut buf = Vec::new();
            while let Some(raw) = read_line_lossy(&mut reader, &mut buf).await {
                let line = crate::playit::strip_ansi(&raw);
                if line.contains("Done (") && line.contains(")!") && status_of(&app, &name) == "STARTING" {
                    set_status(&app, &name, "ONLINE");
                }
                if line.contains("Stopping server") || line.contains("Stopping the server") {
                    if status_of(&app, &name) != "OFFLINE" {
                        set_status(&app, &name, "STOPPING");
                    }
                }
                track_players(&app, &name, &line);
                push_log(&app, &name, line, "stdout");
            }
        });
    }
    // stderr reader
    {
        let app = app.clone();
        let name = name.to_string();
        tauri::async_runtime::spawn(async move {
            let mut reader = BufReader::new(stderr);
            let mut buf = Vec::new();
            while let Some(raw) = read_line_lossy(&mut reader, &mut buf).await {
                let line = crate::playit::strip_ansi(&raw);
                push_log(&app, &name, line, "stderr");
            }
        });
    }
    // Fallback readiness probe: if the "Done (" line is missed (custom log format, plugins
    // rewriting output…), flip to ONLINE as soon as the game port accepts connections.
    {
        let app = app.clone();
        let name = name.to_string();
        let port = meta.port;
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(Duration::from_secs(5)).await;
            loop {
                if status_of(&app, &name) != "STARTING" {
                    break;
                }
                let ok = tokio::time::timeout(Duration::from_secs(2), tokio::net::TcpStream::connect(("127.0.0.1", port))).await.map(|r| r.is_ok()).unwrap_or(false);
                if ok && status_of(&app, &name) == "STARTING" {
                    set_status(&app, &name, "ONLINE");
                    break;
                }
                tokio::time::sleep(Duration::from_secs(3)).await;
            }
        });
    }
    // exit watcher
    {
        let app = app.clone();
        let name = name.to_string();
        tauri::async_runtime::spawn(async move {
            let status = child.wait().await;
            let state = app.state::<AppState>();
            state.servers.lock().await.remove(&name);
            let code = status.map(|s| s.code().unwrap_or(-1)).unwrap_or(-1);
            system_log(&app, &name, crate::tr(&format!("Proces serwera zakończony (kod {code})"), &format!("Server process exited (code {code})")));
            set_status(&app, &name, "OFFLINE");
        });
    }
    Ok(())
}

pub async fn write_stdin(app: &AppHandle, name: &str, command: &str) -> Result<(), String> {
    let state = app.state::<AppState>();
    let stdin = {
        let servers = state.servers.lock().await;
        servers.get(name).map(|s| s.stdin.clone()).ok_or_else(|| crate::tr("Serwer nie działa", "Server is not running"))?
    };
    let cmd = command.trim().trim_start_matches('/');
    let mut s = stdin.lock().await;
    s.write_all(format!("{cmd}\n").as_bytes()).await.map_err(|e| e.to_string())?;
    s.flush().await.map_err(|e| e.to_string())?;
    drop(s);
    push_log(app, name, format!("> {cmd}"), "input");
    Ok(())
}

pub async fn stop(app: &AppHandle, name: &str) -> Result<(), String> {
    let state = app.state::<AppState>();
    let pid = {
        let servers = state.servers.lock().await;
        servers.get(name).map(|s| s.pid)
    };
    let Some(pid) = pid else {
        set_status(app, name, "OFFLINE");
        return Ok(());
    };
    set_status(app, name, "STOPPING");
    let _ = write_stdin(app, name, "stop").await;
    // Wait up to 45s for a graceful shutdown.
    for _ in 0..90 {
        if !state.servers.lock().await.contains_key(name) {
            return Ok(());
        }
        tokio::time::sleep(Duration::from_millis(500)).await;
    }
    system_log(app, name, crate::tr("Łagodne zatrzymanie trwa za długo — ubijam proces JVM", "Graceful stop timed out — force killing the JVM"));
    kill_tree(pid);
    Ok(())
}

pub async fn restart(app: &AppHandle, name: &str) -> Result<(), String> {
    stop(app, name).await?;
    for _ in 0..40 {
        if !app.state::<AppState>().servers.lock().await.contains_key(name) {
            break;
        }
        tokio::time::sleep(Duration::from_millis(250)).await;
    }
    start(app, name).await
}

#[tauri::command]
pub async fn start_server(app: AppHandle, name: String) -> Result<(), String> {
    start(&app, &name).await
}

#[tauri::command]
pub async fn stop_server(app: AppHandle, name: String) -> Result<(), String> {
    stop(&app, &name).await
}

#[tauri::command]
pub async fn restart_server(app: AppHandle, name: String) -> Result<(), String> {
    restart(&app, &name).await
}

#[tauri::command]
pub async fn send_command(app: AppHandle, name: String, command: String) -> Result<(), String> {
    write_stdin(&app, &name, &command).await
}

#[tauri::command(async)]
pub fn server_status(state: State<'_, AppState>, name: String) -> StatusInfo {
    state.statuses.lock().unwrap().get(&name).cloned().unwrap_or_else(|| StatusInfo::offline(&name))
}

#[tauri::command(async)]
pub fn all_statuses(state: State<'_, AppState>) -> Vec<StatusInfo> {
    state.statuses.lock().unwrap().values().cloned().collect()
}

#[tauri::command(async)]
pub fn server_logs(state: State<'_, AppState>, name: String) -> Vec<LogLine> {
    state.logs.lock().unwrap().get(&name).map(|q| q.iter().cloned().collect()).unwrap_or_default()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcStats {
    running: bool,
    cpu: f32,
    memory_mb: f64,
    allocated_mb: u32,
}

#[tauri::command]
pub async fn server_stats(state: State<'_, AppState>, name: String) -> Result<ProcStats, String> {
    let (pid, allocated) = {
        let servers = state.servers.lock().await;
        match servers.get(&name) {
            Some(s) => (s.pid, s.allocated_mb),
            None => {
                let alloc = state.server_meta(&name).and_then(|m| m.ram_mb).unwrap_or(state.settings().ram_mb);
                return Ok(ProcStats { running: false, cpu: 0.0, memory_mb: 0.0, allocated_mb: alloc });
            }
        }
    };
    let mut sys = state.sys.lock().unwrap();
    let spid = sysinfo::Pid::from_u32(pid);
    sys.refresh_processes_specifics(
        sysinfo::ProcessesToUpdate::Some(&[spid]),
        true,
        sysinfo::ProcessRefreshKind::nothing().with_cpu().with_memory(),
    );
    let cores = sys.cpus().len().max(1) as f32;
    let (cpu, mem) = sys.process(spid).map(|p| (p.cpu_usage() / cores, p.memory() as f64 / 1024.0 / 1024.0)).unwrap_or((0.0, 0.0));
    Ok(ProcStats { running: true, cpu: cpu.clamp(0.0, 100.0), memory_mb: mem, allocated_mb: allocated })
}
