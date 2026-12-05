//! Timestamped .zip backups of a server folder.

use crate::{backups_dir, sanitize_server_name, server_path, AppState};
use serde::Serialize;
use std::io::{Read, Write};
use std::path::PathBuf;
use tauri::{AppHandle, Emitter, Manager};
use walkdir::WalkDir;
use zip::write::SimpleFileOptions;

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct BackupProgress {
    server: String,
    kind: String,
    percent: f64,
    current: String,
    done: bool,
    error: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupInfo {
    file: String,
    size: u64,
    created: i64,
}

fn backup_file(server: &str, file: &str) -> Result<PathBuf, String> {
    let s = sanitize_server_name(server)?;
    let f = std::path::Path::new(file).file_name().ok_or_else(|| crate::tr("Nieprawidłowa kopia zapasowa", "Invalid backup"))?.to_string_lossy().to_string();
    if !f.ends_with(".zip") {
        return Err(crate::tr("Nieprawidłowa kopia zapasowa", "Invalid backup"));
    }
    Ok(backups_dir().join(s).join(f))
}

fn emit(app: &AppHandle, p: BackupProgress) {
    let _ = app.emit("backup-progress", p);
}

pub async fn run_backup(app: &AppHandle, server: &str) -> Result<String, String> {
    let src = server_path(server)?;
    if !src.exists() {
        return Err(crate::tr("Nie znaleziono folderu serwera", "Server folder not found"));
    }
    let state = app.state::<AppState>();
    // Flush the world to disk first if the server is running.
    if state.servers.lock().await.contains_key(server) {
        let _ = crate::server_process::write_stdin(app, server, "save-all flush").await;
        tokio::time::sleep(std::time::Duration::from_secs(3)).await;
    }
    let dest_dir = backups_dir().join(sanitize_server_name(server)?);
    tokio::fs::create_dir_all(&dest_dir).await.map_err(|e| e.to_string())?;
    let file_name = format!("{}_{}.zip", server.replace(' ', "_"), chrono::Local::now().format("%Y-%m-%d_%H-%M-%S"));
    let dest = dest_dir.join(&file_name);
    let app2 = app.clone();
    let server_s = server.to_string();
    let result = tokio::task::spawn_blocking(move || -> Result<(), String> {
        let files: Vec<_> = WalkDir::new(&src).into_iter().filter_map(|e| e.ok()).collect();
        let total = files.len().max(1);
        let out = std::fs::File::create(&dest).map_err(|e| e.to_string())?;
        let mut zip = zip::ZipWriter::new(std::io::BufWriter::new(out));
        let opts = SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated).large_file(true);
        let mut buf = Vec::with_capacity(1 << 20);
        for (i, entry) in files.iter().enumerate() {
            let path = entry.path();
            let rel = match path.strip_prefix(&src) {
                Ok(r) if !r.as_os_str().is_empty() => r.to_string_lossy().replace('\\', "/"),
                _ => continue,
            };
            if entry.file_type().is_dir() {
                zip.add_directory(format!("{rel}/"), opts).map_err(|e| e.to_string())?;
            } else {
                // session.lock is held open by a running server — skip unreadable files.
                buf.clear();
                match std::fs::File::open(path).and_then(|mut f| f.read_to_end(&mut buf)) {
                    Ok(_) => {
                        zip.start_file(rel.clone(), opts).map_err(|e| e.to_string())?;
                        zip.write_all(&buf).map_err(|e| e.to_string())?;
                    }
                    Err(_) => continue,
                }
            }
            if i % 15 == 0 || i + 1 == total {
                emit(&app2, BackupProgress { server: server_s.clone(), kind: "create".into(), percent: (i + 1) as f64 / total as f64 * 100.0, current: rel, done: false, error: None });
            }
        }
        zip.finish().map_err(|e| e.to_string())?;
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?;
    match result {
        Ok(()) => {
            emit(app, BackupProgress { server: server.into(), kind: "create".into(), percent: 100.0, current: file_name.clone(), done: true, error: None });
            Ok(file_name)
        }
        Err(e) => {
            let _ = tokio::fs::remove_file(dest_dir.join(&file_name)).await;
            emit(app, BackupProgress { server: server.into(), kind: "create".into(), percent: 0.0, current: String::new(), done: true, error: Some(e.clone()) });
            Err(e)
        }
    }
}

#[tauri::command]
pub async fn create_backup(app: AppHandle, server: String) -> Result<String, String> {
    run_backup(&app, &server).await
}

#[tauri::command(async)]
pub fn list_backups(server: String) -> Result<Vec<BackupInfo>, String> {
    let dir = backups_dir().join(sanitize_server_name(&server)?);
    let mut out = vec![];
    if let Ok(rd) = std::fs::read_dir(dir) {
        for e in rd.flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            if !name.ends_with(".zip") {
                continue;
            }
            let md = e.metadata().map_err(|e| e.to_string())?;
            let created = md.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_millis() as i64).unwrap_or(0);
            out.push(BackupInfo { file: name, size: md.len(), created });
        }
    }
    out.sort_by(|a, b| b.created.cmp(&a.created));
    Ok(out)
}

#[tauri::command]
pub async fn restore_backup(app: AppHandle, server: String, file: String) -> Result<(), String> {
    let state = app.state::<AppState>();
    if state.servers.lock().await.contains_key(&server) {
        return Err(crate::tr("Zatrzymaj serwer przed przywróceniem kopii", "Stop the server before restoring a backup"));
    }
    let zip_path = backup_file(&server, &file)?;
    let dest = server_path(&server)?;
    let app2 = app.clone();
    let server_s = server.clone();
    let r = tokio::task::spawn_blocking(move || -> Result<(), String> {
        let f = std::fs::File::open(&zip_path).map_err(|e| e.to_string())?;
        let mut archive = zip::ZipArchive::new(f).map_err(|e| e.to_string())?;
        // Replace world folders entirely so stale region files don't linger.
        for i in 0..archive.len() {
            let name = archive.by_index(i).map_err(|e| e.to_string())?.name().to_string();
            let top = name.split('/').next().unwrap_or_default().to_string();
            if top.starts_with("world") && name.ends_with('/') && name.matches('/').count() == 1 {
                let _ = std::fs::remove_dir_all(dest.join(&top));
            }
        }
        let total = archive.len().max(1);
        for i in 0..archive.len() {
            let mut entry = archive.by_index(i).map_err(|e| e.to_string())?;
            // enclosed_name() rejects absolute paths and `..` (zip-slip).
            let Some(rel) = entry.enclosed_name() else { continue };
            let out = dest.join(&rel);
            if entry.is_dir() {
                std::fs::create_dir_all(&out).map_err(|e| e.to_string())?;
            } else {
                if let Some(p) = out.parent() {
                    std::fs::create_dir_all(p).map_err(|e| e.to_string())?;
                }
                let mut w = std::fs::File::create(&out).map_err(|e| format!("{}: {e}", out.display()))?;
                std::io::copy(&mut entry, &mut w).map_err(|e| e.to_string())?;
            }
            if i % 15 == 0 {
                emit(&app2, BackupProgress { server: server_s.clone(), kind: "restore".into(), percent: (i + 1) as f64 / total as f64 * 100.0, current: rel.to_string_lossy().to_string(), done: false, error: None });
            }
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?;
    emit(&app, BackupProgress { server: server.clone(), kind: "restore".into(), percent: 100.0, current: file, done: true, error: r.clone().err() });
    r
}

#[tauri::command(async)]
pub fn delete_backup(server: String, file: String) -> Result<(), String> {
    std::fs::remove_file(backup_file(&server, &file)?).map_err(|e| e.to_string())
}
