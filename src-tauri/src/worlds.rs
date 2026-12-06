//! Free Minecraft maps from CurseForge (class "Worlds"): search, then install into an
//! instance's `saves` folder or as a server's main world.

use crate::launcher::{client, fetch, urlenc};
use crate::{focus_root, server_path, tr, AppState};
use serde::Serialize;
use serde_json::Value;
use std::io::Read;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter, Manager};

const CF: &str = "https://api.curseforge.com/v1";
const MINECRAFT: u32 = 432;
const WORLDS_CLASS: u32 = 17;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorldHit {
    id: u64,
    name: String,
    summary: String,
    author: String,
    downloads: u64,
    logo: Option<String>,
    screenshot: Option<String>,
    url: Option<String>,
    versions: Vec<String>,
    updated: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorldSearch {
    hits: Vec<WorldHit>,
    total: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorldFile {
    id: u64,
    name: String,
    file_name: String,
    /// None when the author disabled third-party downloads — the UI links to CurseForge instead.
    download_url: Option<String>,
    versions: Vec<String>,
    date: String,
    size: u64,
}

fn api_key(app: &AppHandle) -> Result<String, String> {
    let k = app.state::<AppState>().settings().curseforge_key.trim().to_string();
    if k.is_empty() {
        return Err(tr("Brak klucza CurseForge — wklej go w ustawieniach (Profil i ustawienia → Integracje).", "No CurseForge key — paste it in Settings (Profile & settings → Integrations)."));
    }
    Ok(k)
}

async fn cf_get(app: &AppHandle, path: &str) -> Result<Value, String> {
    let key = api_key(app)?;
    let r = client()?.get(format!("{CF}{path}")).header("x-api-key", key).header("Accept", "application/json").send().await.map_err(|e| format!("{}: {e}", tr("Błąd sieci", "Network error")))?;
    match r.status().as_u16() {
        200 => r.json().await.map_err(|e| e.to_string()),
        401 | 403 => Err(tr("CurseForge odrzucił klucz API — sprawdź go w ustawieniach.", "CurseForge rejected the API key — check it in Settings.")),
        s => Err(format!("CurseForge HTTP {s}")),
    }
}

fn str_list(v: &Value) -> Vec<String> {
    v.as_array().into_iter().flatten().filter_map(|x| x.as_str().map(String::from)).collect()
}

/// Keeps only Minecraft version numbers (CurseForge mixes in loaders / "Java").
fn mc_versions(v: &Value) -> Vec<String> {
    let mut out: Vec<String> = str_list(v).into_iter().filter(|s| s.chars().next().map(|c| c.is_ascii_digit()).unwrap_or(false)).collect();
    out.sort_by(|a, b| version_key(b).cmp(&version_key(a)));
    out.dedup();
    out
}

fn version_key(s: &str) -> Vec<u32> {
    s.split('.').map(|p| p.parse().unwrap_or(0)).collect()
}

#[tauri::command]
pub async fn cf_worlds_search(app: AppHandle, query: String, game_version: Option<String>, sort: Option<String>, offset: Option<u32>) -> Result<WorldSearch, String> {
    // sortField: 2 = popularity, 3 = last updated, 4 = name, 6 = total downloads
    let sort_field = match sort.as_deref() {
        Some("updated") => 3,
        Some("downloads") => 6,
        Some("name") => 4,
        _ => 2,
    };
    let order = if sort_field == 4 { "asc" } else { "desc" };
    let offset = offset.unwrap_or(0).min(9_950);
    let mut path = format!("/mods/search?gameId={MINECRAFT}&classId={WORLDS_CLASS}&sortField={sort_field}&sortOrder={order}&pageSize=24&index={offset}");
    if !query.trim().is_empty() {
        path.push_str(&format!("&searchFilter={}", urlenc(query.trim())));
    }
    if let Some(v) = game_version.filter(|v| !v.is_empty()) {
        path.push_str(&format!("&gameVersion={}", urlenc(&v)));
    }
    let v = cf_get(&app, &path).await?;
    let hits = v["data"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|m| {
            let mut versions = vec![];
            for f in m["latestFilesIndexes"].as_array().into_iter().flatten() {
                if let Some(gv) = f["gameVersion"].as_str() {
                    versions.push(gv.to_string());
                }
            }
            if versions.is_empty() {
                for f in m["latestFiles"].as_array().into_iter().flatten() {
                    versions.extend(mc_versions(&f["gameVersions"]));
                }
            }
            versions.sort_by(|a, b| version_key(b).cmp(&version_key(a)));
            versions.dedup();
            versions.truncate(4);
            WorldHit {
                id: m["id"].as_u64().unwrap_or(0),
                name: m["name"].as_str().unwrap_or_default().into(),
                summary: m["summary"].as_str().unwrap_or_default().into(),
                author: m["authors"].as_array().and_then(|a| a.first()).and_then(|a| a["name"].as_str()).unwrap_or_default().into(),
                downloads: m["downloadCount"].as_f64().unwrap_or(0.0) as u64,
                logo: m["logo"]["thumbnailUrl"].as_str().filter(|s| !s.is_empty()).map(String::from),
                screenshot: m["screenshots"].as_array().and_then(|s| s.first()).and_then(|s| s["url"].as_str()).map(String::from),
                url: m["links"]["websiteUrl"].as_str().map(String::from),
                versions,
                updated: m["dateModified"].as_str().unwrap_or_default().into(),
            }
        })
        .collect();
    let total = v["pagination"]["totalCount"].as_u64().unwrap_or(0).min(10_000);
    Ok(WorldSearch { hits, total })
}

#[tauri::command]
pub async fn cf_world_files(app: AppHandle, id: u64) -> Result<Vec<WorldFile>, String> {
    let v = cf_get(&app, &format!("/mods/{id}/files?pageSize=30")).await?;
    Ok(v["data"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|f| f["isAvailable"].as_bool().unwrap_or(true))
        .map(|f| WorldFile {
            id: f["id"].as_u64().unwrap_or(0),
            name: f["displayName"].as_str().unwrap_or_default().into(),
            file_name: f["fileName"].as_str().unwrap_or_default().into(),
            download_url: f["downloadUrl"].as_str().filter(|s| !s.is_empty()).map(String::from),
            versions: mc_versions(&f["gameVersions"]),
            date: f["fileDate"].as_str().unwrap_or_default().into(),
            size: f["fileLength"].as_u64().unwrap_or(0),
        })
        .collect())
}

fn folder_name(title: &str) -> String {
    let s: String = title.chars().map(|c| if c.is_alphanumeric() || c == ' ' || c == '-' || c == '_' { c } else { ' ' }).collect();
    let s = s.split_whitespace().collect::<Vec<_>>().join(" ");
    if s.is_empty() {
        "Map".into()
    } else {
        s.chars().take(60).collect()
    }
}

fn unique_dir(parent: &Path, name: &str) -> PathBuf {
    let mut p = parent.join(name);
    let mut i = 2;
    while p.exists() {
        p = parent.join(format!("{name} ({i})"));
        i += 1;
    }
    p
}

/// Extracts the world (the folder holding level.dat) from a map archive into `dest`.
fn extract_world(zip_path: &Path, dest: &Path) -> Result<(), String> {
    let file = std::fs::File::open(zip_path).map_err(|e| e.to_string())?;
    let mut zip = zip::ZipArchive::new(file).map_err(|_| tr("Plik mapy nie jest archiwum ZIP", "The map file is not a ZIP archive"))?;
    // Find the shallowest level.dat — its folder is the world root.
    let mut root: Option<String> = None;
    for i in 0..zip.len() {
        let Ok(f) = zip.by_index_raw(i) else { continue };
        let name = f.name().replace('\\', "/");
        if name == "level.dat" || name.ends_with("/level.dat") {
            let prefix = name[..name.len() - "level.dat".len()].to_string();
            if root.as_ref().map(|r| prefix.matches('/').count() < r.matches('/').count()).unwrap_or(true) {
                root = Some(prefix);
            }
        }
    }
    let root = root.ok_or_else(|| tr("W archiwum nie ma świata (brak level.dat) — to może być mapa Bedrock albo inny format.", "No world in the archive (no level.dat) — it may be a Bedrock map or another format."))?;
    std::fs::create_dir_all(dest).map_err(|e| e.to_string())?;
    for i in 0..zip.len() {
        let mut f = zip.by_index(i).map_err(|e| e.to_string())?;
        let name = f.name().replace('\\', "/");
        let Some(rel) = name.strip_prefix(&root) else { continue };
        if rel.is_empty() {
            continue;
        }
        // reject path traversal
        let rel_path = Path::new(rel);
        if rel_path.components().any(|c| !matches!(c, std::path::Component::Normal(_))) {
            continue;
        }
        let out = dest.join(rel_path);
        if f.is_dir() {
            std::fs::create_dir_all(&out).map_err(|e| e.to_string())?;
        } else {
            if let Some(p) = out.parent() {
                std::fs::create_dir_all(p).map_err(|e| e.to_string())?;
            }
            let mut buf = Vec::with_capacity(f.size() as usize);
            f.read_to_end(&mut buf).map_err(|e| e.to_string())?;
            std::fs::write(&out, buf).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

fn level_name(server_dir: &Path) -> String {
    std::fs::read_to_string(server_dir.join("server.properties"))
        .ok()
        .and_then(|s| s.lines().find_map(|l| l.strip_prefix("level-name=").map(|v| v.trim().to_string())))
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "world".into())
}

/// target: "instance" (target_id = instance id) or "server" (target_id = server name, becomes the main world).
#[tauri::command]
pub async fn world_install(app: AppHandle, url: String, file_name: String, title: String, target: String, target_id: String) -> Result<String, String> {
    if !url.starts_with("https://") {
        return Err("bad url".into());
    }
    let tmp_dir = focus_root().join("tmp");
    tokio::fs::create_dir_all(&tmp_dir).await.map_err(|e| e.to_string())?;
    let safe_file: String = file_name.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-' || *c == '_').collect();
    let zip_path = tmp_dir.join(format!("map-{}-{}", crate::random_string(6), if safe_file.is_empty() { "map.zip".into() } else { safe_file }));
    let _ = app.emit("world-install", serde_json::json!({ "stage": "download", "title": title }));
    let _ = tokio::fs::remove_file(&zip_path).await;
    fetch(&client()?, &url, &zip_path, None).await?;
    let _ = app.emit("world-install", serde_json::json!({ "stage": "extract", "title": title }));

    let result = match target.as_str() {
        "instance" => {
            let saves = crate::instances::instance_dir(&target_id).join("saves");
            std::fs::create_dir_all(&saves).map_err(|e| e.to_string())?;
            let dest = unique_dir(&saves, &folder_name(&title));
            let (z, d) = (zip_path.clone(), dest.clone());
            tokio::task::spawn_blocking(move || extract_world(&z, &d)).await.map_err(|e| e.to_string())??;
            Ok(dest.file_name().unwrap_or_default().to_string_lossy().to_string())
        }
        "server" => {
            let status = app.state::<AppState>().statuses.lock().unwrap().get(&target_id).map(|s| s.status.clone()).unwrap_or_else(|| "OFFLINE".into());
            if status != "OFFLINE" {
                Err(tr("Zatrzymaj serwer przed podmianą świata.", "Stop the server before replacing its world."))
            } else {
                let dir = server_path(&target_id)?;
                let level = level_name(&dir);
                let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S");
                // Keep the old world (and Paper's split nether/end folders) as a backup.
                for suffix in ["", "_nether", "_the_end"] {
                    let p = dir.join(format!("{level}{suffix}"));
                    if p.exists() {
                        std::fs::rename(&p, dir.join(format!("{level}{suffix}-backup-{stamp}"))).map_err(|e| format!("{}: {e}", tr("Nie mogę przenieść starego świata", "Can't move the old world")))?;
                    }
                }
                let dest = dir.join(&level);
                let (z, d) = (zip_path.clone(), dest.clone());
                tokio::task::spawn_blocking(move || extract_world(&z, &d)).await.map_err(|e| e.to_string())??;
                Ok(level)
            }
        }
        _ => Err("bad target".into()),
    };
    let _ = tokio::fs::remove_file(&zip_path).await;
    let _ = app.emit("world-install", serde_json::json!({ "stage": "done", "title": title }));
    result
}
