//! Playit.gg public tunnel: auto-download the official agent, run it hidden, parse stdout.

use crate::engines::{download_file, emit_error};
use crate::{bin_dir, kill_tree, AppState, CREATE_NO_WINDOW};
use serde::Serialize;
use std::process::Stdio;
use tauri::{AppHandle, Emitter, Manager, State};
use tokio::io::BufReader;

const PLAYIT_URL: &str = "https://github.com/playit-cloud/playit-agent/releases/latest/download/playit-windows-x86_64-signed.exe";

#[derive(Default, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayitState {
    #[serde(skip)]
    pub pid: Option<u32>,
    pub running: bool,
    pub installed: bool,
    pub claim_url: Option<String>,
    pub addresses: Vec<String>,
    pub last_lines: Vec<String>,
}

fn exe_path() -> std::path::PathBuf {
    bin_dir().join("playit.exe")
}

pub fn strip_ansi(s: &str) -> String {
    let re = regex::Regex::new(r"\x1b\[[0-9;?]*[A-Za-z]").unwrap();
    re.replace_all(s, "").to_string()
}

fn emit_state(app: &AppHandle, st: &PlayitState) {
    let _ = app.emit("playit-state", st.clone());
}

#[tauri::command]
pub async fn playit_status(state: State<'_, AppState>) -> Result<PlayitState, String> {
    let mut st = state.playit.lock().await.clone();
    st.installed = exe_path().exists();
    Ok(st)
}

#[tauri::command]
pub async fn playit_start(app: AppHandle) -> Result<PlayitState, String> {
    let state = app.state::<AppState>();
    if state.playit.lock().await.running {
        return Ok(state.playit.lock().await.clone());
    }
    let exe = exe_path();
    if !exe.exists() {
        if let Err(e) = download_file(&app, PLAYIT_URL, &exe, "playit", "playit.exe").await {
            emit_error(&app, "playit", "playit.exe", &e);
            return Err(e);
        }
    }
    let mut cmd = tokio::process::Command::new(&exe);
    cmd.arg("--stdout").current_dir(bin_dir()).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).env("PLAYIT_LOG", "info");
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);
    let mut child = cmd.spawn().map_err(|e| format!("{}: {e}", crate::tr("Nie udało się uruchomić playit", "Failed to start playit")))?;
    let pid = child.id();
    let stdout = child.stdout.take().unwrap();
    let stderr = child.stderr.take().unwrap();
    {
        let mut st = state.playit.lock().await;
        *st = PlayitState { pid, running: true, installed: true, ..Default::default() };
        emit_state(&app, &st);
    }

    let claim_re = regex::Regex::new(r"https://playit\.gg/claim/[A-Za-z0-9]+").unwrap();
    let addr_re = regex::Regex::new(r"\b([a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:joinmc\.link|ply\.gg|playit\.gg|playit\.plus|at\.ply\.gg)(?::\d{2,5})?)\b").unwrap();

    type Reader = Box<dyn tokio::io::AsyncBufRead + Unpin + Send>;
    let readers: [Reader; 2] = [Box::new(BufReader::new(stdout)), Box::new(BufReader::new(stderr))];
    for reader in readers {
        let app = app.clone();
        let claim_re = claim_re.clone();
        let addr_re = addr_re.clone();
        tauri::async_runtime::spawn(async move {
            let mut reader = reader;
            let mut buf = Vec::new();
            while let Some(raw) = crate::server_process::read_line_lossy(&mut reader, &mut buf).await {
                let line = strip_ansi(&raw);
                if line.trim().is_empty() {
                    continue;
                }
                let state = app.state::<AppState>();
                let mut st = state.playit.lock().await;
                if let Some(m) = claim_re.find(&line) {
                    st.claim_url = Some(m.as_str().to_string());
                }
                for c in addr_re.captures_iter(&line) {
                    let a = c[1].to_string();
                    if !a.starts_with("api.") && !a.starts_with("www.") && a != "playit.gg" && !st.addresses.contains(&a) {
                        st.addresses.push(a);
                        st.claim_url = None;
                    }
                }
                st.last_lines.push(line);
                if st.last_lines.len() > 40 {
                    st.last_lines.remove(0);
                }
                emit_state(&app, &st);
            }
        });
    }
    {
        let app = app.clone();
        tauri::async_runtime::spawn(async move {
            let _ = child.wait().await;
            let state = app.state::<AppState>();
            let mut st = state.playit.lock().await;
            st.running = false;
            st.pid = None;
            emit_state(&app, &st);
        });
    }
    let st = state.playit.lock().await.clone();
    Ok(st)
}

#[tauri::command]
pub async fn playit_stop(app: AppHandle) -> Result<(), String> {
    let state = app.state::<AppState>();
    let mut st = state.playit.lock().await;
    if let Some(pid) = st.pid.take() {
        kill_tree(pid);
    }
    st.running = false;
    emit_state(&app, &st);
    Ok(())
}
