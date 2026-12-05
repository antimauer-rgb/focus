//! Sandboxed file explorer + server.properties editor, rooted at a server folder.

use crate::server_path;
use serde::{Deserialize, Serialize};
use std::path::{Component, Path, PathBuf};

/// Resolves `rel` inside the server root, rejecting any traversal outside it.
pub fn resolve(server: &str, rel: &str) -> Result<(PathBuf, PathBuf), String> {
    let root = server_path(server)?;
    std::fs::create_dir_all(&root).map_err(|e| e.to_string())?;
    let root = root.canonicalize().map_err(|e| e.to_string())?;
    let target = safe_join(&root, rel)?;
    Ok((root, target))
}

/// Lexically joins a client-supplied path onto `root` (".." can never climb above root),
/// then verifies with canonicalization that symlinks/junctions don't escape.
pub fn safe_join(root: &Path, rel: &str) -> Result<PathBuf, String> {
    let mut out = root.to_path_buf();
    let rel = rel.replace('\\', "/");
    for comp in Path::new(rel.trim_start_matches('/')).components() {
        match comp {
            Component::Normal(c) => {
                let s = c.to_string_lossy();
                if s.contains(':') {
                    return Err(crate::tr("Nieprawidłowa ścieżka", "Invalid path"));
                }
                out.push(c)
            }
            Component::ParentDir => {
                if out != root {
                    out.pop();
                }
            }
            Component::CurDir => {}
            _ => return Err(crate::tr("Nieprawidłowa ścieżka", "Invalid path")),
        }
    }
    // Canonicalize the deepest existing ancestor and make sure it's still within root.
    let mut probe = out.clone();
    loop {
        if probe.exists() {
            let canon = probe.canonicalize().map_err(|e| e.to_string())?;
            if !canon.starts_with(root) {
                return Err(crate::tr("Odmowa dostępu: ścieżka wychodzi poza folder serwera", "Access denied: path escapes the server folder"));
            }
            break;
        }
        if !probe.pop() {
            break;
        }
    }
    Ok(out)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    name: String,
    path: String,
    is_dir: bool,
    size: u64,
    modified: i64,
}

fn rel_of(root: &Path, p: &Path) -> String {
    p.strip_prefix(root).map(|r| r.to_string_lossy().replace('\\', "/")).unwrap_or_default()
}

#[tauri::command(async)]
pub fn list_dir(server: String, path: String) -> Result<Vec<Entry>, String> {
    let (root, dir) = resolve(&server, &path)?;
    let mut out = vec![];
    for e in std::fs::read_dir(&dir).map_err(|e| e.to_string())?.flatten() {
        let md = match e.metadata() {
            Ok(m) => m,
            Err(_) => continue,
        };
        let modified = md.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_millis() as i64).unwrap_or(0);
        out.push(Entry { name: e.file_name().to_string_lossy().to_string(), path: rel_of(&root, &e.path()), is_dir: md.is_dir(), size: md.len(), modified });
    }
    out.sort_by(|a, b| b.is_dir.cmp(&a.is_dir).then(a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    Ok(out)
}

#[tauri::command(async)]
pub fn read_text_file(server: String, path: String) -> Result<String, String> {
    let (_, p) = resolve(&server, &path)?;
    let md = std::fs::metadata(&p).map_err(|e| e.to_string())?;
    if md.len() > 5 * 1024 * 1024 {
        return Err(crate::tr("Plik jest za duży do edycji tutaj (> 5 MB)", "File is too large to edit here (> 5 MB)"));
    }
    let bytes = std::fs::read(&p).map_err(|e| e.to_string())?;
    Ok(String::from_utf8_lossy(&bytes).to_string())
}

#[tauri::command(async)]
pub fn write_text_file(server: String, path: String, content: String) -> Result<(), String> {
    let (root, p) = resolve(&server, &path)?;
    if p == root {
        return Err(crate::tr("Nieprawidłowy plik", "Invalid file"));
    }
    std::fs::write(&p, content).map_err(|e| e.to_string())
}

#[tauri::command(async)]
pub fn create_folder(server: String, path: String) -> Result<(), String> {
    let (_, p) = resolve(&server, &path)?;
    std::fs::create_dir_all(&p).map_err(|e| e.to_string())
}

#[tauri::command(async)]
pub fn rename_path(server: String, from: String, to: String) -> Result<(), String> {
    let (root, a) = resolve(&server, &from)?;
    let (_, b) = resolve(&server, &to)?;
    if a == root || b == root {
        return Err(crate::tr("Nie można zmienić nazwy głównego folderu serwera", "Cannot rename the server root"));
    }
    if b.exists() {
        return Err(crate::tr("Plik o tej nazwie już istnieje", "A file with that name already exists"));
    }
    std::fs::rename(&a, &b).map_err(|e| e.to_string())
}

#[tauri::command(async)]
pub fn delete_path(server: String, path: String) -> Result<(), String> {
    let (root, p) = resolve(&server, &path)?;
    if p == root {
        return Err(crate::tr("Nie można usunąć głównego folderu serwera", "Cannot delete the server root"));
    }
    if p.is_dir() {
        std::fs::remove_dir_all(&p).map_err(|e| e.to_string())
    } else {
        std::fs::remove_file(&p).map_err(|e| e.to_string())
    }
}

fn copy_recursive(src: &Path, dst: &Path) -> std::io::Result<()> {
    if src.is_dir() {
        std::fs::create_dir_all(dst)?;
        for e in std::fs::read_dir(src)?.flatten() {
            copy_recursive(&e.path(), &dst.join(e.file_name()))?;
        }
    } else {
        std::fs::copy(src, dst)?;
    }
    Ok(())
}

/// Copies local files (from the dialog or drag & drop) into a server folder.
#[tauri::command]
pub async fn upload_files(server: String, path: String, sources: Vec<String>) -> Result<u32, String> {
    let (_, dir) = resolve(&server, &path)?;
    tokio::task::spawn_blocking(move || {
        let mut n = 0;
        for s in sources {
            let src = PathBuf::from(&s);
            let name = src.file_name().ok_or_else(|| crate::tr("Nieprawidłowe źródło", "Invalid source"))?;
            copy_recursive(&src, &dir.join(name)).map_err(|e| format!("{}: {e}", src.display()))?;
            n += 1;
        }
        Ok(n)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Prop {
    key: String,
    value: String,
}

#[tauri::command(async)]
pub fn read_properties(server: String) -> Result<Vec<Prop>, String> {
    let (_, p) = resolve(&server, "server.properties")?;
    let text = std::fs::read_to_string(&p).unwrap_or_default();
    Ok(text
        .lines()
        .filter(|l| !l.trim_start().starts_with('#') && l.contains('='))
        .map(|l| {
            let (k, v) = l.split_once('=').unwrap();
            Prop { key: k.trim().to_string(), value: v.to_string() }
        })
        .collect())
}

/// Updates keys in-place (keeping comments/order) and appends new ones.
#[tauri::command(async)]
pub fn write_properties(app: tauri::AppHandle, server: String, props: Vec<Prop>) -> Result<(), String> {
    let (_, p) = resolve(&server, "server.properties")?;
    let text = std::fs::read_to_string(&p).unwrap_or_default();
    let mut pending: Vec<Prop> = props.clone();
    let mut lines: Vec<String> = text
        .lines()
        .map(|l| {
            if !l.trim_start().starts_with('#') {
                if let Some((k, _)) = l.split_once('=') {
                    if let Some(idx) = pending.iter().position(|pr| pr.key == k.trim()) {
                        let pr = pending.remove(idx);
                        return format!("{}={}", pr.key, pr.value.replace(['\n', '\r'], ""));
                    }
                }
            }
            l.to_string()
        })
        .collect();
    for pr in pending {
        lines.push(format!("{}={}", pr.key, pr.value.replace(['\n', '\r'], "")));
    }
    std::fs::write(&p, lines.join("\n") + "\n").map_err(|e| e.to_string())?;
    // Keep the server's port in metadata in sync.
    if let Some(port) = props.iter().find(|p| p.key == "server-port").and_then(|p| p.value.trim().parse::<u16>().ok()) {
        use tauri::Manager;
        let state = app.state::<crate::AppState>();
        state.mutate_data(|d| {
            if let Some(s) = d.servers.iter_mut().find(|s| s.name == server) {
                s.port = port;
            }
        })?;
    }
    Ok(())
}
