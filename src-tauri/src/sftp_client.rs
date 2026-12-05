//! Compact SFTP *client* (FileZilla-style two-pane panel): connect to any SSH/SFTP server,
//! browse, upload/download (recursive), delete, rename, mkdir and quick-edit text files.
//! Host keys are trusted on first use and pinned per host:port.

use crate::{random_string, tr, AppState};
use russh::client::{self, Handle};
use russh::keys::{HashAlg, PrivateKeyWithHashAlg, PublicKeyOrCertificate};
use russh_sftp::client::SftpSession;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, OnceLock};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct SftpProfile {
    pub id: String,
    pub name: String,
    pub host: String,
    pub port: u16,
    pub username: String,
    /// Only stored when the user ticks "remember password".
    pub password: Option<String>,
    pub key_path: Option<String>,
}

struct Conn {
    _handle: Handle<Client>,
    sftp: SftpSession,
}

fn sessions() -> &'static tokio::sync::Mutex<HashMap<String, Arc<Conn>>> {
    static S: OnceLock<tokio::sync::Mutex<HashMap<String, Arc<Conn>>>> = OnceLock::new();
    S.get_or_init(Default::default)
}

async fn conn(id: &str) -> Result<Arc<Conn>, String> {
    sessions().lock().await.get(id).cloned().ok_or_else(|| tr("Połączenie zamknięte — połącz się ponownie", "Connection closed — reconnect"))
}

struct Client {
    expected: Option<String>,
    seen: Arc<std::sync::Mutex<Option<String>>>,
}

impl client::Handler for Client {
    type Error = russh::Error;

    async fn check_server_key(&mut self, key: &PublicKeyOrCertificate) -> Result<bool, Self::Error> {
        let fp = match key {
            PublicKeyOrCertificate::PublicKey { key, .. } => key.fingerprint(HashAlg::Sha256).to_string(),
            PublicKeyOrCertificate::Certificate(c) => c.public_key().fingerprint(HashAlg::Sha256).to_string(),
        };
        *self.seen.lock().unwrap() = Some(fp.clone());
        Ok(self.expected.as_ref().map(|e| *e == fp).unwrap_or(true))
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectResult {
    pub id: String,
    pub home: String,
    pub fingerprint: String,
    pub first_time: bool,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct RemoteEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub size: u64,
    pub modified: Option<i64>,
}

fn join_remote(dir: &str, name: &str) -> String {
    if dir.ends_with('/') {
        format!("{dir}{name}")
    } else {
        format!("{dir}/{name}")
    }
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn sftp_client_connect(
    app: AppHandle,
    host: String,
    port: u16,
    username: String,
    password: Option<String>,
    key_path: Option<String>,
    passphrase: Option<String>,
) -> Result<ConnectResult, String> {
    let host = host.trim().to_string();
    if host.is_empty() || username.trim().is_empty() {
        return Err(tr("Podaj host i login", "Enter host and username"));
    }
    let state = app.state::<AppState>();
    let host_id = format!("{host}:{port}");
    let expected = state.with_data(|d| d.sftp_known_hosts.get(&host_id).cloned());
    let seen = Arc::new(std::sync::Mutex::new(None));
    let config = Arc::new(client::Config {
        inactivity_timeout: Some(Duration::from_secs(3600)),
        keepalive_interval: Some(Duration::from_secs(20)),
        ..Default::default()
    });
    let handler = Client { expected: expected.clone(), seen: seen.clone() };
    let connect = client::connect(config, (host.as_str(), port), handler);
    let mut handle = match tokio::time::timeout(Duration::from_secs(15), connect).await {
        Err(_) => return Err(tr("Przekroczono czas połączenia", "Connection timed out")),
        Ok(Err(e)) => {
            let got = seen.lock().unwrap().clone();
            if let (Some(exp), Some(got)) = (&expected, &got) {
                if exp != got {
                    return Err(tr(
                        &format!("UWAGA: klucz hosta {host_id} się zmienił! Oczekiwano {exp}, jest {got}. Jeśli to Ty przeinstalowałeś serwer, usuń zaufany klucz w profilu."),
                        &format!("WARNING: host key for {host_id} changed! Expected {exp}, got {got}. If you reinstalled the server, forget the trusted key in the profile."),
                    ));
                }
            }
            return Err(format!("{}: {e}", tr("Nie można połączyć", "Could not connect")));
        }
        Ok(Ok(h)) => h,
    };

    let ok = if let Some(kp) = key_path.as_ref().filter(|k| !k.trim().is_empty()) {
        let key = russh::keys::load_secret_key(kp, passphrase.as_deref().filter(|p| !p.is_empty())).map_err(|e| format!("{}: {e}", tr("Nie można wczytać klucza", "Could not load key")))?;
        let hash = handle.best_supported_rsa_hash().await.ok().flatten().flatten();
        handle
            .authenticate_publickey(username.trim(), PrivateKeyWithHashAlg::new(Arc::new(key), hash))
            .await
            .map_err(|e| e.to_string())?
            .success()
    } else {
        handle.authenticate_password(username.trim(), password.unwrap_or_default()).await.map_err(|e| e.to_string())?.success()
    };
    if !ok {
        return Err(tr("Logowanie odrzucone — zły login, hasło albo klucz", "Authentication rejected — wrong username, password or key"));
    }

    let channel = handle.channel_open_session().await.map_err(|e| e.to_string())?;
    channel.request_subsystem(true, "sftp").await.map_err(|e| e.to_string())?;
    let sftp = SftpSession::new(channel.into_stream()).await.map_err(|e| format!("SFTP: {e}"))?;
    let home = sftp.canonicalize(".").await.unwrap_or_else(|_| "/".into());

    let fingerprint = seen.lock().unwrap().clone().unwrap_or_default();
    let first_time = expected.is_none();
    if first_time && !fingerprint.is_empty() {
        state.mutate_data(|d| {
            d.sftp_known_hosts.insert(host_id.clone(), fingerprint.clone());
        })?;
    }
    let id = random_string(10);
    sessions().lock().await.insert(id.clone(), Arc::new(Conn { _handle: handle, sftp }));
    Ok(ConnectResult { id, home, fingerprint, first_time })
}

#[tauri::command]
pub async fn sftp_client_disconnect(id: String) -> Result<(), String> {
    if let Some(c) = sessions().lock().await.remove(&id) {
        let _ = c.sftp.close().await;
        let _ = c._handle.disconnect(russh::Disconnect::ByApplication, "bye", "en").await;
    }
    Ok(())
}

#[tauri::command]
pub async fn sftp_client_ls(id: String, path: String) -> Result<Vec<RemoteEntry>, String> {
    let c = conn(&id).await?;
    let path = if path.is_empty() { ".".to_string() } else { path };
    let dir = c.sftp.read_dir(path.clone()).await.map_err(|e| e.to_string())?;
    let mut out: Vec<RemoteEntry> = dir
        .filter(|e| {
            let n = e.file_name();
            n != "." && n != ".."
        })
        .map(|e| {
            let md = e.metadata();
            RemoteEntry {
                name: e.file_name(),
                path: join_remote(&path, &e.file_name()),
                is_dir: e.file_type().is_dir(),
                size: md.size.unwrap_or(0),
                modified: md.mtime.map(|t| t as i64 * 1000),
            }
        })
        .collect();
    out.sort_by(|a, b| b.is_dir.cmp(&a.is_dir).then(a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    Ok(out)
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct TransferEvent {
    name: String,
    done: u32,
    total: u32,
    finished: bool,
}

fn emit_progress(app: &AppHandle, name: &str, done: u32, total: u32, finished: bool) {
    let _ = app.emit("sftp-transfer", TransferEvent { name: name.into(), done, total, finished });
}

/// Recursively collects (local file, remote target) pairs for an upload.
fn collect_local(src: &Path, remote_base: &str, out: &mut Vec<(PathBuf, String)>, dirs: &mut Vec<String>) {
    let name = src.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    let target = join_remote(remote_base, &name);
    if src.is_dir() {
        dirs.push(target.clone());
        if let Ok(rd) = std::fs::read_dir(src) {
            for e in rd.flatten() {
                collect_local(&e.path(), &target, out, dirs);
            }
        }
    } else {
        out.push((src.to_path_buf(), target));
    }
}

#[tauri::command]
pub async fn sftp_client_upload(app: AppHandle, id: String, local_paths: Vec<String>, remote_dir: String) -> Result<u32, String> {
    let c = conn(&id).await?;
    let mut files = vec![];
    let mut dirs = vec![];
    for p in &local_paths {
        collect_local(Path::new(p), &remote_dir, &mut files, &mut dirs);
    }
    for d in &dirs {
        if !c.sftp.try_exists(d.clone()).await.unwrap_or(false) {
            c.sftp.create_dir(d.clone()).await.map_err(|e| format!("{d}: {e}"))?;
        }
    }
    let total = files.len() as u32;
    for (i, (local, remote)) in files.iter().enumerate() {
        let name = local.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
        emit_progress(&app, &name, i as u32, total, false);
        let data = tokio::fs::read(local).await.map_err(|e| format!("{}: {e}", local.display()))?;
        c.sftp.write(remote.clone(), &data).await.map_err(|e| format!("{remote}: {e}"))?;
    }
    emit_progress(&app, "", total, total, true);
    Ok(total)
}

async fn collect_remote(sftp: &SftpSession, path: &str, local: &Path, out: &mut Vec<(String, PathBuf)>, dirs: &mut Vec<PathBuf>) -> Result<(), String> {
    let md = sftp.metadata(path.to_string()).await.map_err(|e| format!("{path}: {e}"))?;
    if md.is_dir() {
        dirs.push(local.to_path_buf());
        let rd = sftp.read_dir(path.to_string()).await.map_err(|e| e.to_string())?;
        for e in rd {
            let n = e.file_name();
            if n == "." || n == ".." {
                continue;
            }
            let child = join_remote(path, &n);
            Box::pin(collect_remote(sftp, &child, &local.join(&n), out, dirs)).await?;
        }
    } else {
        out.push((path.to_string(), local.to_path_buf()));
    }
    Ok(())
}

#[tauri::command]
pub async fn sftp_client_download(app: AppHandle, id: String, remote_paths: Vec<String>, local_dir: String) -> Result<u32, String> {
    let c = conn(&id).await?;
    let mut files = vec![];
    let mut dirs = vec![];
    for r in &remote_paths {
        let name = r.trim_end_matches('/').rsplit('/').next().unwrap_or("file").to_string();
        collect_remote(&c.sftp, r, &Path::new(&local_dir).join(name), &mut files, &mut dirs).await?;
    }
    for d in &dirs {
        tokio::fs::create_dir_all(d).await.map_err(|e| e.to_string())?;
    }
    let total = files.len() as u32;
    for (i, (remote, local)) in files.iter().enumerate() {
        let name = local.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
        emit_progress(&app, &name, i as u32, total, false);
        let data = c.sftp.read(remote.clone()).await.map_err(|e| format!("{remote}: {e}"))?;
        if let Some(p) = local.parent() {
            tokio::fs::create_dir_all(p).await.map_err(|e| e.to_string())?;
        }
        tokio::fs::write(local, data).await.map_err(|e| e.to_string())?;
    }
    emit_progress(&app, "", total, total, true);
    Ok(total)
}

async fn remove_recursive(sftp: &SftpSession, path: &str) -> Result<(), String> {
    let md = sftp.metadata(path.to_string()).await.map_err(|e| format!("{path}: {e}"))?;
    if md.is_dir() {
        let rd = sftp.read_dir(path.to_string()).await.map_err(|e| e.to_string())?;
        for e in rd {
            let n = e.file_name();
            if n == "." || n == ".." {
                continue;
            }
            Box::pin(remove_recursive(sftp, &join_remote(path, &n))).await?;
        }
        sftp.remove_dir(path.to_string()).await.map_err(|e| format!("{path}: {e}"))
    } else {
        sftp.remove_file(path.to_string()).await.map_err(|e| format!("{path}: {e}"))
    }
}

#[tauri::command]
pub async fn sftp_client_delete(id: String, paths: Vec<String>) -> Result<(), String> {
    let c = conn(&id).await?;
    for p in paths {
        remove_recursive(&c.sftp, &p).await?;
    }
    Ok(())
}

#[tauri::command]
pub async fn sftp_client_rename(id: String, from: String, to: String) -> Result<(), String> {
    conn(&id).await?.sftp.rename(from, to).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn sftp_client_mkdir(id: String, path: String) -> Result<(), String> {
    conn(&id).await?.sftp.create_dir(path).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn sftp_client_read_text(id: String, path: String) -> Result<String, String> {
    let c = conn(&id).await?;
    let md = c.sftp.metadata(path.clone()).await.map_err(|e| e.to_string())?;
    if md.size.unwrap_or(0) > 2 * 1024 * 1024 {
        return Err(tr("Plik jest za duży do edycji (maks. 2 MB)", "File too large to edit (max 2 MB)"));
    }
    let data = c.sftp.read(path).await.map_err(|e| e.to_string())?;
    String::from_utf8(data).map_err(|_| tr("To nie jest plik tekstowy (UTF-8)", "Not a UTF-8 text file"))
}

#[tauri::command]
pub async fn sftp_client_write_text(id: String, path: String, content: String) -> Result<(), String> {
    conn(&id).await?.sftp.write(path, content.as_bytes()).await.map_err(|e| e.to_string())
}

// ---------------------------------------------------------------------------
// Saved connection profiles
// ---------------------------------------------------------------------------

#[tauri::command(async)]
pub fn sftp_profiles_list(state: tauri::State<'_, AppState>) -> Vec<SftpProfile> {
    state.with_data(|d| d.sftp_profiles.clone())
}

#[tauri::command(async)]
pub fn sftp_profile_save(state: tauri::State<'_, AppState>, mut profile: SftpProfile) -> Result<SftpProfile, String> {
    if profile.id.is_empty() {
        profile.id = random_string(8);
    }
    if profile.name.trim().is_empty() {
        profile.name = format!("{}@{}", profile.username, profile.host);
    }
    let p = profile.clone();
    state.mutate_data(move |d| {
        if let Some(x) = d.sftp_profiles.iter_mut().find(|x| x.id == p.id) {
            *x = p;
        } else {
            d.sftp_profiles.push(p);
        }
    })?;
    Ok(profile)
}

#[tauri::command(async)]
pub fn sftp_profile_delete(state: tauri::State<'_, AppState>, id: String) -> Result<(), String> {
    state.mutate_data(|d| d.sftp_profiles.retain(|p| p.id != id))
}

#[tauri::command(async)]
pub fn sftp_forget_host(state: tauri::State<'_, AppState>, host: String, port: u16) -> Result<(), String> {
    state.mutate_data(|d| {
        d.sftp_known_hosts.remove(&format!("{host}:{port}"));
    })
}

// ---------------------------------------------------------------------------
// Local pane
// ---------------------------------------------------------------------------

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub size: u64,
    pub modified: Option<i64>,
}

/// Lists a local folder; an empty path lists drives + common folders.
#[tauri::command(async)]
pub fn local_ls(path: String) -> Result<Vec<LocalEntry>, String> {
    if path.is_empty() {
        let mut out = vec![];
        for (label, p) in [
            (tr("Pulpit", "Desktop"), dirs::desktop_dir()),
            (tr("Dokumenty", "Documents"), dirs::document_dir()),
            (tr("Pobrane", "Downloads"), dirs::download_dir()),
            ("Focus".to_string(), Some(crate::focus_root())),
        ] {
            if let Some(p) = p {
                out.push(LocalEntry { name: label, path: p.to_string_lossy().to_string(), is_dir: true, size: 0, modified: None });
            }
        }
        for letter in b'A'..=b'Z' {
            let root = format!("{}:\\", letter as char);
            if Path::new(&root).exists() {
                out.push(LocalEntry { name: root.clone(), path: root, is_dir: true, size: 0, modified: None });
            }
        }
        return Ok(out);
    }
    let mut out: Vec<LocalEntry> = std::fs::read_dir(&path)
        .map_err(|e| e.to_string())?
        .flatten()
        .filter_map(|e| {
            let md = e.metadata().ok()?;
            Some(LocalEntry {
                name: e.file_name().to_string_lossy().to_string(),
                path: e.path().to_string_lossy().to_string(),
                is_dir: md.is_dir(),
                size: md.len(),
                modified: md.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_millis() as i64),
            })
        })
        .collect();
    out.sort_by(|a, b| b.is_dir.cmp(&a.is_dir).then(a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    Ok(out)
}
