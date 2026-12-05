//! Embedded SFTP server (russh + russh-sftp) jailed to a single server folder.

use crate::{bin_dir, random_string, server_path, AppState, SftpSettings};
use russh::keys::{Algorithm, PrivateKey};
use russh::server::{Auth, Msg, Session};
use russh::{Channel, ChannelId};
use russh_sftp::protocol::{Attrs, Data, File, FileAttributes, Handle, Name, OpenFlags, SftpHandle, Status, StatusCode, Version};
use serde::Serialize;
use std::collections::HashMap;
use std::io::SeekFrom;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State};
use tokio::io::{AsyncReadExt, AsyncSeekExt, AsyncWriteExt};
use tokio::task::JoinHandle;

pub struct SftpRuntime {
    accept: JoinHandle<()>,
    sessions: Arc<std::sync::Mutex<Vec<JoinHandle<()>>>>,
    pub clients: Arc<AtomicUsize>,
    pub server: String,
    pub port: u16,
}

impl SftpRuntime {
    pub fn shutdown(self) {
        self.accept.abort();
        for s in self.sessions.lock().unwrap().drain(..) {
            s.abort();
        }
    }
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SftpStatus {
    running: bool,
    server: Option<String>,
    port: u16,
    username: String,
    password: String,
    clients: usize,
    expose_playit: bool,
}

async fn status_of(state: &AppState) -> SftpStatus {
    let s: SftpSettings = state.with_data(|d| d.sftp.clone());
    let rt = state.sftp.lock().await;
    SftpStatus {
        running: rt.is_some(),
        server: rt.as_ref().map(|r| r.server.clone()),
        port: rt.as_ref().map(|r| r.port).unwrap_or(s.port),
        username: s.username,
        password: s.password,
        clients: rt.as_ref().map(|r| r.clients.load(Ordering::SeqCst)).unwrap_or(0),
        expose_playit: s.expose_playit,
    }
}

fn emit_clients(app: &AppHandle, n: usize) {
    let _ = app.emit("sftp-clients", n);
}

fn host_key() -> Result<PrivateKey, String> {
    let path = bin_dir().join("sftp_host_ed25519");
    if let Ok(text) = std::fs::read_to_string(&path) {
        if let Ok(k) = PrivateKey::from_openssh(&text) {
            return Ok(k);
        }
    }
    let key = PrivateKey::random(&mut rand10::rng(), Algorithm::Ed25519).map_err(|e| e.to_string())?;
    if let Ok(text) = key.to_openssh(russh::keys::ssh_key::LineEnding::LF) {
        let _ = std::fs::write(&path, text.as_bytes());
    }
    Ok(key)
}

// ---------------------------------------------------------------------------
// SSH layer
// ---------------------------------------------------------------------------

struct SshSession {
    app: AppHandle,
    root: PathBuf,
    username: String,
    password: String,
    clients: Arc<AtomicUsize>,
    channels: HashMap<ChannelId, Channel<Msg>>,
    authed: bool,
}

impl Drop for SshSession {
    fn drop(&mut self) {
        if self.authed {
            let n = self.clients.fetch_sub(1, Ordering::SeqCst).saturating_sub(1);
            emit_clients(&self.app, n);
        }
    }
}

/// Constant-time-ish comparison for credentials.
fn eq_ct(a: &str, b: &str) -> bool {
    let (a, b) = (a.as_bytes(), b.as_bytes());
    if a.len() != b.len() {
        return false;
    }
    a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

impl russh::server::Handler for SshSession {
    type Error = anyhow::Error;

    async fn auth_password(&mut self, user: &str, password: &str) -> Result<Auth, Self::Error> {
        if eq_ct(user, &self.username) & eq_ct(password, &self.password) {
            if !self.authed {
                self.authed = true;
                let n = self.clients.fetch_add(1, Ordering::SeqCst) + 1;
                emit_clients(&self.app, n);
            }
            Ok(Auth::Accept)
        } else {
            Ok(Auth::reject())
        }
    }

    async fn channel_open_session(&mut self, channel: Channel<Msg>, reply: russh::server::ChannelOpenHandle, _session: &mut Session) -> Result<(), Self::Error> {
        self.channels.insert(channel.id(), channel);
        reply.accept().await;
        Ok(())
    }

    async fn channel_eof(&mut self, channel: ChannelId, session: &mut Session) -> Result<(), Self::Error> {
        session.close(channel)?;
        Ok(())
    }

    async fn subsystem_request(&mut self, channel_id: ChannelId, name: &str, session: &mut Session) -> Result<(), Self::Error> {
        if name == "sftp" {
            if let Some(channel) = self.channels.remove(&channel_id) {
                session.channel_success(channel_id)?;
                let fs = SftpFs { root: self.root.clone(), handles: HashMap::new(), next: 1, version: None };
                russh_sftp::server::run(channel.into_stream(), fs).await;
                return Ok(());
            }
        }
        session.channel_failure(channel_id)?;
        Ok(())
    }
}

// ---------------------------------------------------------------------------
// SFTP layer with a strict chroot
// ---------------------------------------------------------------------------

enum OpenHandle {
    File(tokio::fs::File),
    Dir(PathBuf, bool),
}

struct SftpFs {
    root: PathBuf,
    handles: HashMap<String, OpenHandle>,
    next: u64,
    version: Option<u32>,
}

fn ok(id: u32) -> Status {
    Status { id, status_code: StatusCode::Ok, error_message: "Ok".into(), language_tag: "en-US".into() }
}

fn io_err(e: std::io::Error) -> StatusCode {
    match e.kind() {
        std::io::ErrorKind::NotFound => StatusCode::NoSuchFile,
        std::io::ErrorKind::PermissionDenied => StatusCode::PermissionDenied,
        _ => StatusCode::Failure,
    }
}

/// Lexically normalises an SFTP path into an absolute virtual path ("/a/b").
fn normalize_virtual(p: &str) -> String {
    let mut parts: Vec<String> = vec![];
    for comp in Path::new(&p.replace('\\', "/")).components() {
        match comp {
            Component::Normal(c) => parts.push(c.to_string_lossy().to_string()),
            Component::ParentDir => {
                parts.pop();
            }
            _ => {}
        }
    }
    format!("/{}", parts.join("/"))
}

impl SftpFs {
    fn real(&self, p: &str) -> Result<PathBuf, StatusCode> {
        crate::files::safe_join(&self.root, &normalize_virtual(p)).map_err(|_| StatusCode::PermissionDenied)
    }
    fn key(h: &SftpHandle) -> String {
        String::from_utf8_lossy(h.as_bytes()).to_string()
    }
    fn insert(&mut self, h: OpenHandle) -> String {
        let k = format!("h{}", self.next);
        self.next += 1;
        self.handles.insert(k.clone(), h);
        k
    }
}

impl russh_sftp::server::Handler for SftpFs {
    type Error = StatusCode;

    fn unimplemented(&self) -> Self::Error {
        StatusCode::OpUnsupported
    }

    async fn init(&mut self, version: u32, _ext: HashMap<String, String>) -> Result<Version, Self::Error> {
        if self.version.is_some() {
            return Err(StatusCode::ConnectionLost);
        }
        self.version = Some(version);
        Ok(Version::new())
    }

    async fn realpath(&mut self, id: u32, path: String) -> Result<Name, Self::Error> {
        let v = normalize_virtual(&path);
        Ok(Name { id, files: vec![File::dummy(v)] })
    }

    async fn open(&mut self, id: u32, filename: String, pflags: OpenFlags, _attrs: FileAttributes) -> Result<Handle, Self::Error> {
        let p = self.real(&filename)?;
        if p == self.root {
            return Err(StatusCode::PermissionDenied);
        }
        let mut o = tokio::fs::OpenOptions::new();
        o.read(pflags.contains(OpenFlags::READ))
            .write(pflags.contains(OpenFlags::WRITE) || pflags.contains(OpenFlags::APPEND))
            .append(pflags.contains(OpenFlags::APPEND));
        if pflags.contains(OpenFlags::CREATE) {
            if pflags.contains(OpenFlags::EXCLUDE) {
                o.create_new(true);
            } else {
                o.create(true);
            }
        }
        if pflags.contains(OpenFlags::TRUNCATE) {
            o.truncate(true);
        }
        let f = o.open(&p).await.map_err(io_err)?;
        let k = self.insert(OpenHandle::File(f));
        Ok(Handle { id, handle: k.into() })
    }

    async fn close(&mut self, id: u32, handle: SftpHandle) -> Result<Status, Self::Error> {
        if let Some(OpenHandle::File(mut f)) = self.handles.remove(&Self::key(&handle)) {
            let _ = f.flush().await;
        }
        Ok(ok(id))
    }

    async fn read(&mut self, id: u32, handle: SftpHandle, offset: u64, len: u32) -> Result<Data, Self::Error> {
        let Some(OpenHandle::File(f)) = self.handles.get_mut(&Self::key(&handle)) else { return Err(StatusCode::Failure) };
        f.seek(SeekFrom::Start(offset)).await.map_err(io_err)?;
        let mut buf = vec![0u8; len.min(256 * 1024) as usize];
        let n = f.read(&mut buf).await.map_err(io_err)?;
        if n == 0 {
            return Err(StatusCode::Eof);
        }
        buf.truncate(n);
        Ok(Data { id, data: buf })
    }

    async fn write(&mut self, id: u32, handle: SftpHandle, offset: u64, data: Vec<u8>) -> Result<Status, Self::Error> {
        let Some(OpenHandle::File(f)) = self.handles.get_mut(&Self::key(&handle)) else { return Err(StatusCode::Failure) };
        f.seek(SeekFrom::Start(offset)).await.map_err(io_err)?;
        f.write_all(&data).await.map_err(io_err)?;
        Ok(ok(id))
    }

    async fn lstat(&mut self, id: u32, path: String) -> Result<Attrs, Self::Error> {
        let p = self.real(&path)?;
        let md = tokio::fs::metadata(&p).await.map_err(io_err)?;
        Ok(Attrs { id, attrs: FileAttributes::from(&md) })
    }

    async fn stat(&mut self, id: u32, path: String) -> Result<Attrs, Self::Error> {
        let p = self.real(&path)?;
        let md = tokio::fs::metadata(&p).await.map_err(io_err)?;
        Ok(Attrs { id, attrs: FileAttributes::from(&md) })
    }

    async fn fstat(&mut self, id: u32, handle: SftpHandle) -> Result<Attrs, Self::Error> {
        match self.handles.get(&Self::key(&handle)) {
            Some(OpenHandle::File(f)) => Ok(Attrs { id, attrs: FileAttributes::from(&f.metadata().await.map_err(io_err)?) }),
            Some(OpenHandle::Dir(p, _)) => Ok(Attrs { id, attrs: FileAttributes::from(&tokio::fs::metadata(p).await.map_err(io_err)?) }),
            None => Err(StatusCode::Failure),
        }
    }

    async fn setstat(&mut self, id: u32, path: String, attrs: FileAttributes) -> Result<Status, Self::Error> {
        let p = self.real(&path)?;
        if let Some(size) = attrs.size {
            if p.is_file() {
                let f = tokio::fs::OpenOptions::new().write(true).open(&p).await.map_err(io_err)?;
                f.set_len(size).await.map_err(io_err)?;
            }
        }
        Ok(ok(id))
    }

    async fn fsetstat(&mut self, id: u32, handle: SftpHandle, attrs: FileAttributes) -> Result<Status, Self::Error> {
        if let (Some(size), Some(OpenHandle::File(f))) = (attrs.size, self.handles.get(&Self::key(&handle))) {
            f.set_len(size).await.map_err(io_err)?;
        }
        Ok(ok(id))
    }

    async fn opendir(&mut self, id: u32, path: String) -> Result<Handle, Self::Error> {
        let p = self.real(&path)?;
        if !p.is_dir() {
            return Err(StatusCode::NoSuchFile);
        }
        let k = self.insert(OpenHandle::Dir(p, false));
        Ok(Handle { id, handle: k.into() })
    }

    async fn readdir(&mut self, id: u32, handle: SftpHandle) -> Result<Name, Self::Error> {
        let Some(OpenHandle::Dir(p, done)) = self.handles.get_mut(&Self::key(&handle)) else { return Err(StatusCode::Failure) };
        if *done {
            return Err(StatusCode::Eof);
        }
        *done = true;
        let mut files = vec![];
        let mut rd = tokio::fs::read_dir(&*p).await.map_err(io_err)?;
        while let Ok(Some(e)) = rd.next_entry().await {
            if let Ok(md) = e.metadata().await {
                files.push(File::new(e.file_name().to_string_lossy().to_string(), FileAttributes::from(&md)));
            }
        }
        if files.is_empty() {
            return Err(StatusCode::Eof);
        }
        Ok(Name { id, files })
    }

    async fn remove(&mut self, id: u32, filename: String) -> Result<Status, Self::Error> {
        let p = self.real(&filename)?;
        tokio::fs::remove_file(&p).await.map_err(io_err)?;
        Ok(ok(id))
    }

    async fn mkdir(&mut self, id: u32, path: String, _attrs: FileAttributes) -> Result<Status, Self::Error> {
        let p = self.real(&path)?;
        tokio::fs::create_dir(&p).await.map_err(io_err)?;
        Ok(ok(id))
    }

    async fn rmdir(&mut self, id: u32, path: String) -> Result<Status, Self::Error> {
        let p = self.real(&path)?;
        if p == self.root {
            return Err(StatusCode::PermissionDenied);
        }
        tokio::fs::remove_dir(&p).await.map_err(io_err)?;
        Ok(ok(id))
    }

    async fn rename(&mut self, id: u32, oldpath: String, newpath: String) -> Result<Status, Self::Error> {
        let a = self.real(&oldpath)?;
        let b = self.real(&newpath)?;
        if a == self.root || b == self.root {
            return Err(StatusCode::PermissionDenied);
        }
        tokio::fs::rename(&a, &b).await.map_err(io_err)?;
        Ok(ok(id))
    }
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

#[tauri::command]
pub async fn sftp_status(state: State<'_, AppState>) -> Result<SftpStatus, String> {
    Ok(status_of(&state).await)
}

#[tauri::command]
pub async fn sftp_start(app: AppHandle, server: String) -> Result<SftpStatus, String> {
    let state = app.state::<AppState>();
    if let Some(rt) = state.sftp.lock().await.take() {
        rt.shutdown();
    }
    let root = server_path(&server)?.canonicalize().map_err(|_| crate::tr("Nie znaleziono folderu serwera", "Server folder not found"))?;
    let settings = state.with_data(|d| d.sftp.clone());
    let key = host_key()?;
    let config = Arc::new(russh::server::Config {
        auth_rejection_time: Duration::from_secs(2),
        auth_rejection_time_initial: Some(Duration::from_millis(0)),
        inactivity_timeout: Some(Duration::from_secs(1800)),
        keys: vec![key],
        ..Default::default()
    });
    let listener = tokio::net::TcpListener::bind(("0.0.0.0", settings.port)).await.map_err(|e| format!("{} {}: {e}", crate::tr("Port niedostępny", "Port unavailable"), settings.port))?;
    let clients = Arc::new(AtomicUsize::new(0));
    let sessions: Arc<std::sync::Mutex<Vec<JoinHandle<()>>>> = Default::default();

    let accept = {
        let (app, clients, sessions, settings) = (app.clone(), clients.clone(), sessions.clone(), settings.clone());
        tokio::spawn(async move {
            loop {
                let Ok((socket, _addr)) = listener.accept().await else { continue };
                let _ = socket.set_nodelay(true);
                let handler = SshSession {
                    app: app.clone(),
                    root: root.clone(),
                    username: settings.username.clone(),
                    password: settings.password.clone(),
                    clients: clients.clone(),
                    channels: HashMap::new(),
                    authed: false,
                };
                let config = config.clone();
                let task = tokio::spawn(async move {
                    if let Ok(session) = russh::server::run_stream(config, socket, handler).await {
                        let _ = session.await;
                    }
                });
                let mut s = sessions.lock().unwrap();
                s.retain(|t| !t.is_finished());
                s.push(task);
            }
        })
    };
    *state.sftp.lock().await = Some(SftpRuntime { accept, sessions, clients, server, port: settings.port });
    let st = status_of(&state).await;
    let _ = app.emit("sftp-state", st.clone());
    Ok(st)
}

#[tauri::command]
pub async fn sftp_stop(app: AppHandle) -> Result<SftpStatus, String> {
    let state = app.state::<AppState>();
    if let Some(rt) = state.sftp.lock().await.take() {
        rt.shutdown();
    }
    emit_clients(&app, 0);
    let st = status_of(&state).await;
    let _ = app.emit("sftp-state", st.clone());
    Ok(st)
}

#[tauri::command]
pub async fn sftp_update_settings(state: State<'_, AppState>, username: String, port: u16, expose_playit: bool) -> Result<SftpStatus, String> {
    let username = username.trim().to_string();
    if username.is_empty() || !username.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') {
        return Err(crate::tr("Nazwa użytkownika może zawierać tylko litery, cyfry, '-' i '_'", "Username may only contain letters, numbers, '-' and '_'"));
    }
    if port < 1024 {
        return Err(crate::tr("Wybierz port od 1024 do 65535", "Pick a port between 1024 and 65535"));
    }
    state.mutate_data(|d| {
        d.sftp.username = username;
        d.sftp.port = port;
        d.sftp.expose_playit = expose_playit;
    })?;
    Ok(status_of(&state).await)
}

#[tauri::command]
pub async fn sftp_regenerate_password(state: State<'_, AppState>) -> Result<SftpStatus, String> {
    state.mutate_data(|d| d.sftp.password = random_string(14))?;
    Ok(status_of(&state).await)
}
