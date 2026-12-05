//! Launcher instances (game profiles), their content (mods / resource packs / shaders),
//! the Modrinth browser (search, versions, dependencies, .mrpack modpacks) and an
//! instance file manager.

use crate::launcher::{client, fetch, get_json, offline_safe_name, urlenc};
use crate::{focus_root, tr, AppState};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::path::{Component, Path, PathBuf};
use tauri::{AppHandle, Emitter, Manager};

const MR: &str = "https://api.modrinth.com/v2";

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase", default)]
pub struct Instance {
    pub id: String,
    pub name: String,
    pub mc_version: String,
    /// vanilla | fabric | quilt | forge | neoforge
    pub loader: String,
    pub loader_version: Option<String>,
    /// Accent / icon: an emoji or a short word, rendered by the UI.
    pub icon: String,
    pub color: String,
    pub ram_mb: Option<u32>,
    pub jvm_args: String,
    pub java_path: Option<String>,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub fullscreen: Option<bool>,
    /// Install the embedded Focus Client mod (Fabric/Quilt, supported versions only).
    pub focus_client: bool,
    /// Sodium + Iris + shaderpacks + texture packs.
    pub perf_pack: bool,
    /// Apply the Focus options.txt preset (FOV 85, 25% sensitivity…) once.
    pub apply_preset: bool,
    pub server: Option<String>,
    pub created: i64,
    pub last_played: Option<i64>,
    pub play_seconds: u64,
    /// Auto-managed Quick Play instance.
    pub quick: bool,
    pub modpack: Option<String>,
}

impl Default for Instance {
    fn default() -> Self {
        Instance {
            id: String::new(),
            name: String::new(),
            mc_version: String::new(),
            loader: "fabric".into(),
            loader_version: None,
            icon: "cube".into(),
            color: "#a855f7".into(),
            ram_mb: None,
            jvm_args: String::new(),
            java_path: None,
            width: None,
            height: None,
            fullscreen: None,
            focus_client: true,
            perf_pack: true,
            apply_preset: true,
            server: None,
            created: 0,
            last_played: None,
            play_seconds: 0,
            quick: false,
            modpack: None,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase", default)]
pub struct LauncherSettings {
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub fullscreen: bool,
    pub jvm_args: String,
    /// keep | minimize
    pub after_launch: String,
    pub loading_screen: bool,
    pub show_snapshots: bool,
    pub open_console_on_launch: bool,
    pub selected_instance: Option<String>,
}

impl Default for LauncherSettings {
    fn default() -> Self {
        LauncherSettings {
            width: Some(1280),
            height: Some(720),
            fullscreen: false,
            jvm_args: String::new(),
            after_launch: "keep".into(),
            loading_screen: true,
            show_snapshots: false,
            open_console_on_launch: false,
            selected_instance: None,
        }
    }
}

pub fn instances_root() -> PathBuf {
    focus_root().join("instances")
}

pub fn instance_dir(id: &str) -> PathBuf {
    instances_root().join(offline_safe_name(id))
}

pub fn get(app: &AppHandle, id: &str) -> Result<Instance, String> {
    app.state::<AppState>().with_data(|d| d.instances.iter().find(|i| i.id == id).cloned()).ok_or_else(|| tr("Nie znaleziono instancji", "Instance not found"))
}

fn save(app: &AppHandle, inst: Instance) -> Result<Instance, String> {
    let state = app.state::<AppState>();
    state.mutate_data(|d| {
        match d.instances.iter_mut().find(|i| i.id == inst.id) {
            Some(x) => *x = inst.clone(),
            None => d.instances.push(inst.clone()),
        }
    })?;
    Ok(inst)
}

/// Auto-managed Fabric instance used by "Play" on a server page (keeps the old folder layout).
pub fn quick_instance(app: &AppHandle, version: &str) -> Result<Instance, String> {
    let id = format!("{}-fabric", offline_safe_name(version));
    if let Ok(i) = get(app, &id) {
        return Ok(i);
    }
    save(
        app,
        Instance {
            id,
            name: format!("Focus {version}"),
            mc_version: version.into(),
            loader: "fabric".into(),
            icon: "zap".into(),
            quick: true,
            created: chrono::Utc::now().timestamp(),
            ..Default::default()
        },
    )
}

pub fn touch_played(app: &AppHandle, id: &str, seconds: u64) -> Result<(), String> {
    app.state::<AppState>().mutate_data(|d| {
        if let Some(i) = d.instances.iter_mut().find(|i| i.id == id) {
            i.last_played = Some(chrono::Utc::now().timestamp());
            i.play_seconds += seconds;
        }
    })
}

fn new_id(name: &str) -> String {
    let base: String = name.to_lowercase().chars().map(|c| if c.is_ascii_alphanumeric() { c } else { '-' }).collect::<String>().trim_matches('-').chars().take(24).collect();
    let base = if base.is_empty() { "instancja".into() } else { base };
    let mut id = base.clone();
    let mut n = 2;
    while instance_dir(&id).exists() {
        id = format!("{base}-{n}");
        n += 1;
    }
    id
}

// ---------------------------------------------------------------------------
// Instance CRUD
// ---------------------------------------------------------------------------

#[tauri::command]
pub async fn instances_list(app: AppHandle) -> Result<Vec<Instance>, String> {
    let mut list = app.state::<AppState>().with_data(|d| d.instances.clone());
    list.sort_by(|a, b| b.last_played.unwrap_or(b.created).cmp(&a.last_played.unwrap_or(a.created)));
    Ok(list)
}

#[tauri::command]
pub async fn instance_create(app: AppHandle, mut instance: Instance) -> Result<Instance, String> {
    let name = instance.name.trim().to_string();
    if name.is_empty() || name.len() > 40 {
        return Err(tr("Nazwa musi mieć 1–40 znaków", "Name must be 1–40 characters"));
    }
    if instance.mc_version.is_empty() {
        return Err(tr("Wybierz wersję Minecrafta", "Pick a Minecraft version"));
    }
    instance.name = name.clone();
    instance.id = new_id(&name);
    instance.created = chrono::Utc::now().timestamp();
    instance.quick = false;
    tokio::fs::create_dir_all(instance_dir(&instance.id)).await.map_err(|e| e.to_string())?;
    save(&app, instance)
}

#[tauri::command]
pub async fn instance_update(app: AppHandle, instance: Instance) -> Result<Instance, String> {
    let old = get(&app, &instance.id)?;
    let mut next = instance;
    next.created = old.created;
    next.play_seconds = old.play_seconds;
    next.last_played = old.last_played;
    // Changing the game or loader version invalidates the managed mods.
    if next.mc_version != old.mc_version || next.loader != old.loader {
        for f in ["focus-client.jar"] {
            let _ = tokio::fs::remove_file(instance_dir(&next.id).join("mods").join(f)).await;
        }
    }
    save(&app, next)
}

#[tauri::command]
pub async fn instance_delete(app: AppHandle, id: String) -> Result<(), String> {
    let state = app.state::<AppState>();
    let busy = {
        let rt = state.client.lock().await;
        rt.instance.as_deref() == Some(id.as_str()) && rt.pid.is_some()
    };
    if busy {
        return Err(tr("Najpierw zamknij grę", "Close the game first"));
    }
    state.mutate_data(|d| d.instances.retain(|i| i.id != id))?;
    let dir = instance_dir(&id);
    if dir.exists() && dir.starts_with(instances_root()) {
        tokio::fs::remove_dir_all(&dir).await.map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub async fn instance_duplicate(app: AppHandle, id: String) -> Result<Instance, String> {
    let src = get(&app, &id)?;
    let mut copy = src.clone();
    copy.name = format!("{} (kopia)", src.name);
    copy.id = new_id(&copy.name);
    copy.quick = false;
    copy.created = chrono::Utc::now().timestamp();
    copy.last_played = None;
    copy.play_seconds = 0;
    let (from, to) = (instance_dir(&src.id), instance_dir(&copy.id));
    tokio::task::spawn_blocking(move || copy_dir(&from, &to)).await.map_err(|e| e.to_string())??;
    save(&app, copy)
}

fn copy_dir(from: &Path, to: &Path) -> Result<(), String> {
    std::fs::create_dir_all(to).map_err(|e| e.to_string())?;
    if !from.exists() {
        return Ok(());
    }
    for e in walkdir::WalkDir::new(from).into_iter().flatten() {
        let rel = e.path().strip_prefix(from).map_err(|e| e.to_string())?;
        let dest = to.join(rel);
        if e.file_type().is_dir() {
            std::fs::create_dir_all(&dest).map_err(|e| e.to_string())?;
        } else if !rel.starts_with("logs") {
            std::fs::copy(e.path(), &dest).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn launcher_settings(app: AppHandle) -> Result<LauncherSettings, String> {
    Ok(app.state::<AppState>().with_data(|d| d.launcher.clone()))
}

#[tauri::command]
pub async fn launcher_settings_save(app: AppHandle, settings: LauncherSettings) -> Result<LauncherSettings, String> {
    app.state::<AppState>().mutate_data(|d| d.launcher = settings.clone())?;
    Ok(settings)
}

// ---------------------------------------------------------------------------
// Versions
// ---------------------------------------------------------------------------

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct McVersion {
    id: String,
    kind: String,
    released: String,
}

#[tauri::command]
pub async fn mc_versions(snapshots: bool) -> Result<Vec<McVersion>, String> {
    let m = get_json("https://piston-meta.mojang.com/mc/game/version_manifest_v2.json").await?;
    Ok(m["versions"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|v| snapshots || v["type"] == "release")
        .filter_map(|v| Some(McVersion { id: v["id"].as_str()?.into(), kind: v["type"].as_str()?.into(), released: v["releaseTime"].as_str().unwrap_or_default().into() }))
        .collect())
}

/// Newest first. Forge/NeoForge versions come from their Maven metadata.
pub async fn loader_versions_raw(loader: &str, mc: &str) -> Result<Vec<String>, String> {
    match loader {
        "fabric" => {
            let v = get_json(&format!("https://meta.fabricmc.net/v2/versions/loader/{mc}")).await?;
            Ok(v.as_array().into_iter().flatten().filter_map(|x| x.pointer("/loader/version")?.as_str().map(String::from)).collect())
        }
        "quilt" => {
            let v = get_json(&format!("https://meta.quiltmc.org/v3/versions/loader/{mc}")).await?;
            Ok(v.as_array().into_iter().flatten().filter_map(|x| x.pointer("/loader/version")?.as_str().map(String::from)).collect())
        }
        "forge" | "neoforge" => {
            let url = if loader == "forge" {
                "https://maven.minecraftforge.net/net/minecraftforge/forge/maven-metadata.xml"
            } else {
                "https://maven.neoforged.net/releases/net/neoforged/neoforge/maven-metadata.xml"
            };
            let xml = crate::engines::http().get(url).send().await.map_err(|e| e.to_string())?.text().await.map_err(|e| e.to_string())?;
            let re = regex::Regex::new(r"<version>([^<]+)</version>").unwrap();
            let all: Vec<String> = re.captures_iter(&xml).map(|c| c[1].to_string()).collect();
            let mut out: Vec<String> = if loader == "forge" {
                let prefix = format!("{mc}-");
                all.into_iter().filter(|v| v.starts_with(&prefix)).collect()
            } else {
                // NeoForge: MC 1.21.11 → 21.11.x, 1.21 → 21.0.x
                let parts: Vec<&str> = mc.split('.').collect();
                let prefix = match parts.as_slice() {
                    ["1", minor] => format!("{minor}.0."),
                    ["1", minor, patch] => format!("{minor}.{patch}."),
                    _ => format!("{mc}."),
                };
                all.into_iter().filter(|v| v.starts_with(&prefix)).collect()
            };
            out.reverse();
            Ok(out)
        }
        _ => Ok(vec![]),
    }
}

#[tauri::command]
pub async fn loader_versions(loader: String, mc: String) -> Result<Vec<String>, String> {
    let mut v = loader_versions_raw(&loader, &mc).await?;
    v.truncate(60);
    Ok(v)
}

// ---------------------------------------------------------------------------
// Content (mods / resourcepacks / shaderpacks)
// ---------------------------------------------------------------------------

fn kind_dir(kind: &str) -> Result<&'static str, String> {
    match kind {
        "mod" | "mods" => Ok("mods"),
        "resourcepack" | "resourcepacks" => Ok("resourcepacks"),
        "shader" | "shaderpacks" => Ok("shaderpacks"),
        _ => Err("bad kind".into()),
    }
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ContentItem {
    file: String,
    enabled: bool,
    size: u64,
    managed: bool,
    project_id: Option<String>,
    version_id: Option<String>,
    title: Option<String>,
    icon_url: Option<String>,
    version: Option<String>,
    description: Option<String>,
}

fn sha1_file(p: &Path) -> Option<String> {
    use sha1::{Digest, Sha1};
    let bytes = std::fs::read(p).ok()?;
    Some(hex::encode(Sha1::digest(&bytes)))
}

static META_CACHE: std::sync::OnceLock<std::sync::Mutex<HashMap<String, (String, String, String, Option<String>, String)>>> = std::sync::OnceLock::new();

#[tauri::command]
pub async fn instance_content(id: String, kind: String) -> Result<Vec<ContentItem>, String> {
    let dir = instance_dir(&id).join(kind_dir(&kind)?);
    let mut files: Vec<(String, PathBuf, bool, u64)> = vec![];
    if let Ok(mut rd) = tokio::fs::read_dir(&dir).await {
        while let Ok(Some(e)) = rd.next_entry().await {
            let name = e.file_name().to_string_lossy().to_string();
            let md = e.metadata().await.ok();
            let is_dir = md.as_ref().map(|m| m.is_dir()).unwrap_or(false);
            let lower = name.to_lowercase();
            let ok = is_dir || lower.ends_with(".jar") || lower.ends_with(".zip") || lower.ends_with(".disabled");
            if !ok {
                continue;
            }
            files.push((name.clone(), e.path(), !lower.ends_with(".disabled"), md.map(|m| m.len()).unwrap_or(0)));
        }
    }
    // Identify files on Modrinth by SHA-1.
    let hashes: Vec<(String, String)> = tokio::task::spawn_blocking({
        let files = files.clone();
        move || files.iter().filter(|f| f.1.is_file()).filter_map(|f| Some((f.0.clone(), sha1_file(&f.1)?))).collect()
    })
    .await
    .map_err(|e| e.to_string())?;
    let cache = META_CACHE.get_or_init(Default::default);
    let missing: Vec<String> = {
        let c = cache.lock().unwrap();
        hashes.iter().filter(|(_, h)| !c.contains_key(h)).map(|(_, h)| h.clone()).collect()
    };
    if !missing.is_empty() {
        if let Ok(r) = crate::engines::http().post(format!("{MR}/version_files")).json(&json!({"hashes": missing, "algorithm": "sha1"})).send().await {
            if let Ok(map) = r.json::<HashMap<String, Value>>().await {
                let ids: Vec<String> = map.values().filter_map(|v| v["project_id"].as_str().map(String::from)).collect::<HashSet<_>>().into_iter().collect();
                let projects: Vec<Value> = if ids.is_empty() {
                    vec![]
                } else {
                    get_json(&format!("{MR}/projects?ids={}", urlenc(&serde_json::to_string(&ids).unwrap()))).await.ok().and_then(|v| v.as_array().cloned()).unwrap_or_default()
                };
                let mut c = cache.lock().unwrap();
                for (hash, v) in map {
                    let pid = v["project_id"].as_str().unwrap_or_default().to_string();
                    let p = projects.iter().find(|p| p["id"] == pid.as_str());
                    c.insert(
                        hash,
                        (
                            pid,
                            p.and_then(|p| p["title"].as_str()).unwrap_or_default().to_string(),
                            v["version_number"].as_str().unwrap_or_default().to_string(),
                            p.and_then(|p| p["icon_url"].as_str()).map(String::from),
                            format!("{}\u{0}{}", v["id"].as_str().unwrap_or_default(), p.and_then(|p| p["description"].as_str()).unwrap_or_default()),
                        ),
                    );
                }
            }
        }
    }
    let c = cache.lock().unwrap();
    let mut out: Vec<ContentItem> = files
        .into_iter()
        .map(|(file, _, enabled, size)| {
            let meta = hashes.iter().find(|(f, _)| *f == file).and_then(|(_, h)| c.get(h)).cloned();
            let lower = file.to_lowercase();
            let managed = lower == "focus-client.jar" || lower.starts_with("focus-");
            let (vid, desc) = meta.as_ref().map(|m| m.4.split_once('\u{0}').map(|(a, b)| (a.to_string(), b.to_string())).unwrap_or_default()).unwrap_or_default();
            ContentItem {
                file,
                enabled,
                size,
                managed,
                project_id: meta.as_ref().map(|m| m.0.clone()).filter(|s| !s.is_empty()),
                version_id: Some(vid).filter(|s| !s.is_empty()),
                title: meta.as_ref().map(|m| m.1.clone()).filter(|s| !s.is_empty()),
                icon_url: meta.as_ref().and_then(|m| m.3.clone()),
                version: meta.as_ref().map(|m| m.2.clone()).filter(|s| !s.is_empty()),
                description: Some(desc).filter(|s| !s.is_empty()),
            }
        })
        .collect();
    out.sort_by(|a, b| a.title.clone().unwrap_or(a.file.clone()).to_lowercase().cmp(&b.title.clone().unwrap_or(b.file.clone()).to_lowercase()));
    Ok(out)
}

fn safe_name(file: &str) -> Result<&str, String> {
    if file.is_empty() || file.contains('/') || file.contains('\\') || file.contains("..") {
        return Err("bad file name".into());
    }
    Ok(file)
}

#[tauri::command]
pub async fn instance_content_toggle(id: String, kind: String, file: String, enabled: bool) -> Result<String, String> {
    let dir = instance_dir(&id).join(kind_dir(&kind)?);
    let file = safe_name(&file)?;
    let from = dir.join(file);
    let to_name = if enabled { file.trim_end_matches(".disabled").to_string() } else if file.ends_with(".disabled") { file.to_string() } else { format!("{file}.disabled") };
    if to_name != file {
        tokio::fs::rename(&from, dir.join(&to_name)).await.map_err(|e| e.to_string())?;
    }
    Ok(to_name)
}

#[tauri::command]
pub async fn instance_content_delete(id: String, kind: String, files: Vec<String>) -> Result<(), String> {
    let dir = instance_dir(&id).join(kind_dir(&kind)?);
    for f in files {
        let p = dir.join(safe_name(&f)?);
        if p.is_dir() {
            tokio::fs::remove_dir_all(&p).await.map_err(|e| e.to_string())?;
        } else {
            tokio::fs::remove_file(&p).await.map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn instance_content_add(id: String, kind: String, paths: Vec<String>) -> Result<u32, String> {
    let dir = instance_dir(&id).join(kind_dir(&kind)?);
    tokio::fs::create_dir_all(&dir).await.map_err(|e| e.to_string())?;
    let mut n = 0;
    for p in paths {
        let src = PathBuf::from(&p);
        let Some(name) = src.file_name() else { continue };
        if src.is_file() {
            tokio::fs::copy(&src, dir.join(name)).await.map_err(|e| e.to_string())?;
            n += 1;
        }
    }
    Ok(n)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    file: String,
    version_id: String,
    version: String,
}

/// Newer compatible versions for the identified content of an instance.
#[tauri::command]
pub async fn instance_check_updates(app: AppHandle, id: String, kind: String) -> Result<Vec<UpdateInfo>, String> {
    let inst = get(&app, &id)?;
    let dir = instance_dir(&id).join(kind_dir(&kind)?);
    let loaders = loaders_for(&inst, &kind);
    let hashes: Vec<(String, String)> = tokio::task::spawn_blocking(move || {
        std::fs::read_dir(&dir)
            .into_iter()
            .flatten()
            .flatten()
            .filter(|e| e.path().is_file())
            .filter_map(|e| Some((e.file_name().to_string_lossy().to_string(), sha1_file(&e.path())?)))
            .collect()
    })
    .await
    .map_err(|e| e.to_string())?;
    if hashes.is_empty() {
        return Ok(vec![]);
    }
    let body = json!({"hashes": hashes.iter().map(|h| h.1.clone()).collect::<Vec<_>>(), "algorithm": "sha1", "loaders": loaders, "game_versions": [inst.mc_version]});
    let map: HashMap<String, Value> = crate::engines::http().post(format!("{MR}/version_files/update")).json(&body).send().await.map_err(|e| e.to_string())?.json().await.map_err(|e| e.to_string())?;
    let mut out = vec![];
    for (file, hash) in hashes {
        if let Some(v) = map.get(&hash) {
            let primary = v["files"].as_array().and_then(|f| f.iter().find(|x| x["primary"].as_bool().unwrap_or(false)).or(f.first()).cloned());
            let same = primary.as_ref().and_then(|p| p.pointer("/hashes/sha1")).and_then(|h| h.as_str()) == Some(hash.as_str());
            if !same {
                out.push(UpdateInfo { file, version_id: v["id"].as_str().unwrap_or_default().into(), version: v["version_number"].as_str().unwrap_or_default().into() });
            }
        }
    }
    Ok(out)
}

#[tauri::command]
pub async fn instance_update_content(app: AppHandle, id: String, kind: String, file: String, version_id: String) -> Result<String, String> {
    let dir = instance_dir(&id).join(kind_dir(&kind)?);
    let file = safe_name(&file)?.to_string();
    let v = get_json(&format!("{MR}/version/{version_id}")).await?;
    let name = download_version_file(&v, &dir).await?;
    if name != file {
        let _ = tokio::fs::remove_file(dir.join(&file)).await;
    }
    let _ = app;
    Ok(name)
}

fn loaders_for(inst: &Instance, kind: &str) -> Vec<String> {
    match kind_dir(kind).unwrap_or("mods") {
        "resourcepacks" => vec!["minecraft".into()],
        "shaderpacks" => vec!["iris".into(), "optifine".into()],
        _ => match inst.loader.as_str() {
            "quilt" => vec!["quilt".into(), "fabric".into()],
            "vanilla" => vec!["minecraft".into()],
            l => vec![l.into()],
        },
    }
}

async fn download_version_file(v: &Value, dir: &Path) -> Result<String, String> {
    let files = v["files"].as_array().ok_or("no files")?;
    let f = files.iter().find(|f| f["primary"].as_bool().unwrap_or(false)).or(files.first()).ok_or("no files")?;
    let name = Path::new(f["filename"].as_str().ok_or("no filename")?).file_name().ok_or("bad name")?.to_string_lossy().to_string();
    fetch(&client()?, f["url"].as_str().ok_or("no url")?, &dir.join(&name), f["size"].as_u64()).await?;
    Ok(name)
}

// ---------------------------------------------------------------------------
// Modrinth browser
// ---------------------------------------------------------------------------

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BrowseHit {
    project_id: String,
    slug: String,
    title: String,
    author: String,
    description: String,
    downloads: u64,
    follows: u64,
    icon_url: Option<String>,
    categories: Vec<String>,
    project_type: String,
    versions: Vec<String>,
    date_modified: String,
    color: Option<u64>,
    gallery: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BrowseResult {
    hits: Vec<BrowseHit>,
    total: u64,
}

#[tauri::command]
pub async fn mr_search(query: String, project_type: String, game_version: Option<String>, loader: Option<String>, categories: Vec<String>, sort: Option<String>, offset: Option<u32>) -> Result<BrowseResult, String> {
    let mut facets: Vec<Vec<String>> = vec![vec![format!("project_type:{project_type}")]];
    if let Some(v) = game_version.filter(|v| !v.is_empty()) {
        facets.push(vec![format!("versions:{v}")]);
    }
    if let Some(l) = loader.filter(|l| !l.is_empty() && l != "vanilla") {
        if project_type == "mod" || project_type == "modpack" {
            if l == "quilt" {
                facets.push(vec!["categories:quilt".into(), "categories:fabric".into()]);
            } else {
                facets.push(vec![format!("categories:{l}")]);
            }
        }
    }
    for c in categories.into_iter().filter(|c| !c.is_empty()) {
        facets.push(vec![format!("categories:{c}")]);
    }
    if project_type == "mod" {
        facets.push(vec!["client_side:required".into(), "client_side:optional".into()]);
    }
    let url = format!(
        "{MR}/search?query={}&facets={}&index={}&offset={}&limit=24",
        urlenc(&query),
        urlenc(&serde_json::to_string(&facets).unwrap()),
        sort.unwrap_or_else(|| "relevance".into()),
        offset.unwrap_or(0)
    );
    let v = get_json(&url).await?;
    let hits = v["hits"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|h| BrowseHit {
            project_id: h["project_id"].as_str().unwrap_or_default().into(),
            slug: h["slug"].as_str().unwrap_or_default().into(),
            title: h["title"].as_str().unwrap_or_default().into(),
            author: h["author"].as_str().unwrap_or_default().into(),
            description: h["description"].as_str().unwrap_or_default().into(),
            downloads: h["downloads"].as_u64().unwrap_or(0),
            follows: h["follows"].as_u64().unwrap_or(0),
            icon_url: h["icon_url"].as_str().filter(|s| !s.is_empty()).map(String::from),
            categories: h["display_categories"].as_array().or(h["categories"].as_array()).into_iter().flatten().filter_map(|c| c.as_str().map(String::from)).collect(),
            project_type: h["project_type"].as_str().unwrap_or_default().into(),
            versions: h["versions"].as_array().into_iter().flatten().rev().take(3).filter_map(|c| c.as_str().map(String::from)).collect(),
            date_modified: h["date_modified"].as_str().unwrap_or_default().into(),
            color: h["color"].as_u64(),
            gallery: h["featured_gallery"].as_str().or(h["gallery"].as_array().and_then(|g| g.first()).and_then(|g| g.as_str())).map(String::from),
        })
        .collect();
    Ok(BrowseResult { hits, total: v["total_hits"].as_u64().unwrap_or(0) })
}

#[tauri::command]
pub async fn mr_project(id: String) -> Result<Value, String> {
    let p = get_json(&format!("{MR}/project/{id}")).await?;
    Ok(json!({
        "id": p["id"], "slug": p["slug"], "title": p["title"], "description": p["description"], "body": p["body"],
        "iconUrl": p["icon_url"], "downloads": p["downloads"], "followers": p["followers"], "categories": p["categories"],
        "projectType": p["project_type"], "gameVersions": p["game_versions"], "loaders": p["loaders"],
        "gallery": p["gallery"].as_array().map(|g| g.iter().filter_map(|x| x["url"].as_str()).collect::<Vec<_>>()).unwrap_or_default(),
        "sourceUrl": p["source_url"], "issuesUrl": p["issues_url"], "wikiUrl": p["wiki_url"], "discordUrl": p["discord_url"],
        "license": p.pointer("/license/id"), "updated": p["updated"], "clientSide": p["client_side"], "serverSide": p["server_side"],
    }))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VersionInfo {
    id: String,
    name: String,
    version_number: String,
    game_versions: Vec<String>,
    loaders: Vec<String>,
    version_type: String,
    date: String,
    downloads: u64,
    file: String,
    size: u64,
}

#[tauri::command]
pub async fn mr_versions(id: String, game_version: Option<String>, loaders: Option<Vec<String>>) -> Result<Vec<VersionInfo>, String> {
    let mut url = format!("{MR}/project/{id}/version?include_changelog=false");
    if let Some(l) = loaders.filter(|l| !l.is_empty()) {
        url.push_str(&format!("&loaders={}", urlenc(&serde_json::to_string(&l).unwrap())));
    }
    if let Some(g) = game_version.filter(|g| !g.is_empty()) {
        url.push_str(&format!("&game_versions={}", urlenc(&serde_json::to_string(&[g]).unwrap())));
    }
    let v = get_json(&url).await?;
    Ok(v.as_array()
        .into_iter()
        .flatten()
        .take(80)
        .map(|x| {
            let f = x["files"].as_array().and_then(|f| f.iter().find(|y| y["primary"].as_bool().unwrap_or(false)).or(f.first()).cloned()).unwrap_or(Value::Null);
            VersionInfo {
                id: x["id"].as_str().unwrap_or_default().into(),
                name: x["name"].as_str().unwrap_or_default().into(),
                version_number: x["version_number"].as_str().unwrap_or_default().into(),
                game_versions: x["game_versions"].as_array().into_iter().flatten().filter_map(|s| s.as_str().map(String::from)).collect(),
                loaders: x["loaders"].as_array().into_iter().flatten().filter_map(|s| s.as_str().map(String::from)).collect(),
                version_type: x["version_type"].as_str().unwrap_or("release").into(),
                date: x["date_published"].as_str().unwrap_or_default().into(),
                downloads: x["downloads"].as_u64().unwrap_or(0),
                file: f["filename"].as_str().unwrap_or_default().into(),
                size: f["size"].as_u64().unwrap_or(0),
            }
        })
        .collect())
}

#[tauri::command]
pub async fn mr_tags() -> Result<Value, String> {
    let cats = get_json(&format!("{MR}/tag/category")).await?;
    Ok(json!({ "categories": cats }))
}

/// Installs a Modrinth project (mod / resource pack / shader) into an instance,
/// picking the best version for its game version + loader and pulling required dependencies.
#[tauri::command]
pub async fn instance_install(app: AppHandle, id: String, project_id: String, version_id: Option<String>) -> Result<Vec<String>, String> {
    let inst = get(&app, &id)?;
    let mut installed = vec![];
    let mut seen = HashSet::new();
    let mut queue: Vec<(String, Option<String>)> = vec![(project_id, version_id)];
    while let Some((pid, vid)) = queue.pop() {
        if !seen.insert(pid.clone()) || seen.len() > 30 {
            continue;
        }
        let project = get_json(&format!("{MR}/project/{pid}")).await?;
        let ptype = project["project_type"].as_str().unwrap_or("mod");
        let kind = match ptype {
            "resourcepack" => "resourcepacks",
            "shader" => "shaderpacks",
            "mod" => "mods",
            other => return Err(tr(&format!("Ten typ ({other}) instaluje się inaczej"), &format!("This type ({other}) installs differently"))),
        };
        if kind == "mods" && inst.loader == "vanilla" {
            return Err(tr("Mody wymagają loadera (Fabric, Quilt, Forge lub NeoForge) — zmień go w ustawieniach instancji", "Mods need a loader (Fabric, Quilt, Forge or NeoForge) — change it in the instance settings"));
        }
        let version = match vid {
            Some(v) => get_json(&format!("{MR}/version/{v}")).await?,
            None => {
                let loaders = loaders_for(&inst, kind);
                let mut url = format!("{MR}/project/{pid}/version?loaders={}", urlenc(&serde_json::to_string(&loaders).unwrap()));
                url.push_str(&format!("&game_versions={}", urlenc(&serde_json::to_string(&[&inst.mc_version]).unwrap())));
                let list = get_json(&url).await?;
                let mut pick = list.as_array().and_then(|a| a.iter().find(|v| v["version_type"] == "release").or(a.first()).cloned());
                if pick.is_none() && kind != "mods" {
                    // Packs are often version-agnostic: fall back to the newest one.
                    let any = get_json(&format!("{MR}/project/{pid}/version")).await?;
                    pick = any.as_array().and_then(|a| a.first().cloned());
                }
                pick.ok_or_else(|| {
                    tr(
                        &format!("{}: brak wersji dla {} {}", project["title"].as_str().unwrap_or(&pid), inst.loader, inst.mc_version),
                        &format!("{}: no version for {} {}", project["title"].as_str().unwrap_or(&pid), inst.loader, inst.mc_version),
                    )
                })?
            }
        };
        let dir = instance_dir(&id).join(kind);
        tokio::fs::create_dir_all(&dir).await.map_err(|e| e.to_string())?;
        download_version_file(&version, &dir).await?;
        installed.push(project["title"].as_str().unwrap_or(&pid).to_string());
        if kind == "mods" {
            for d in version["dependencies"].as_array().into_iter().flatten() {
                if d["dependency_type"] == "required" {
                    if let Some(dp) = d["project_id"].as_str() {
                        queue.push((dp.to_string(), d["version_id"].as_str().map(String::from)));
                    }
                }
            }
        }
    }
    Ok(installed)
}

/// Installs a Modrinth modpack (.mrpack) as a new instance.
#[tauri::command]
pub async fn mrpack_install(app: AppHandle, project_id: String, version_id: Option<String>) -> Result<Instance, String> {
    let project = get_json(&format!("{MR}/project/{project_id}")).await?;
    let version = match version_id {
        Some(v) => get_json(&format!("{MR}/version/{v}")).await?,
        None => get_json(&format!("{MR}/project/{project_id}/version")).await?.as_array().and_then(|a| a.iter().find(|v| v["version_type"] == "release").or(a.first()).cloned()).ok_or("no versions")?,
    };
    let files = version["files"].as_array().ok_or("no files")?;
    let f = files.iter().find(|f| f["primary"].as_bool().unwrap_or(false)).or(files.first()).ok_or("no files")?;
    let tmp = focus_root().join("cache").join(format!("{}.mrpack", offline_safe_name(version["id"].as_str().unwrap_or("pack"))));
    let _ = app.emit("modpack-progress", json!({"done": 0, "total": 0}));
    fetch(&client()?, f["url"].as_str().ok_or("no url")?, &tmp, f["size"].as_u64()).await?;
    let tmp2 = tmp.clone();
    let index: Value = tokio::task::spawn_blocking(move || -> Result<Value, String> {
        let mut z = zip::ZipArchive::new(std::fs::File::open(&tmp2).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
        let mut e = z.by_name("modrinth.index.json").map_err(|e| e.to_string())?;
        let mut s = String::new();
        std::io::Read::read_to_string(&mut e, &mut s).map_err(|e| e.to_string())?;
        serde_json::from_str(&s).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())??;
    let deps = &index["dependencies"];
    let mc = deps["minecraft"].as_str().ok_or("modpack: no minecraft version")?.to_string();
    let (loader, lv) = if let Some(v) = deps["fabric-loader"].as_str() {
        ("fabric", Some(v))
    } else if let Some(v) = deps["quilt-loader"].as_str() {
        ("quilt", Some(v))
    } else if let Some(v) = deps["neoforge"].as_str() {
        ("neoforge", Some(v))
    } else if let Some(v) = deps["forge"].as_str() {
        ("forge", Some(v))
    } else {
        ("vanilla", None)
    };
    let forge_full = if loader == "forge" { lv.map(|v| format!("{mc}-{v}")) } else { lv.map(String::from) };
    let name = project["title"].as_str().unwrap_or("Modpack").to_string();
    let inst = instance_create(
        app.clone(),
        Instance {
            name: name.chars().take(40).collect(),
            mc_version: mc.clone(),
            loader: loader.into(),
            loader_version: forge_full,
            icon: "package".into(),
            focus_client: loader == "fabric" || loader == "quilt",
            perf_pack: false,
            modpack: Some(project_id.clone()),
            ..Default::default()
        },
    )
    .await?;
    let dir = instance_dir(&inst.id);
    // Files
    let client = client()?;
    let list: Vec<(String, PathBuf, Option<u64>)> = index["files"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|f| f.pointer("/env/client").and_then(|v| v.as_str()) != Some("unsupported"))
        .filter_map(|f| {
            let rel = safe_rel(f["path"].as_str()?)?;
            Some((f["downloads"].as_array()?.first()?.as_str()?.to_string(), dir.join(rel), f["fileSize"].as_u64()))
        })
        .collect();
    let total = list.len();
    let results: Vec<Result<(), String>> = futures_util::future::join_all(list.into_iter().enumerate().map(|(i, (url, path, size))| {
        let client = client.clone();
        let app = app.clone();
        async move {
            let r = fetch(&client, &url, &path, size).await;
            let _ = app.emit("modpack-progress", json!({"done": i + 1, "total": total}));
            r
        }
    }))
    .await;
    if let Some(Err(e)) = results.into_iter().find(|r| r.is_err()) {
        return Err(e);
    }
    // Overrides
    let dir2 = dir.clone();
    tokio::task::spawn_blocking(move || -> Result<(), String> {
        let mut z = zip::ZipArchive::new(std::fs::File::open(&tmp).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
        for i in 0..z.len() {
            let mut e = z.by_index(i).map_err(|e| e.to_string())?;
            let Some(rel) = e.enclosed_name() else { continue };
            let rel = rel.to_path_buf();
            let stripped = rel.strip_prefix("overrides").or_else(|_| rel.strip_prefix("client-overrides"));
            let Ok(stripped) = stripped else { continue };
            let out = dir2.join(stripped);
            if e.is_dir() {
                let _ = std::fs::create_dir_all(&out);
                continue;
            }
            if let Some(p) = out.parent() {
                let _ = std::fs::create_dir_all(p);
            }
            let mut w = std::fs::File::create(&out).map_err(|e| e.to_string())?;
            std::io::copy(&mut e, &mut w).map_err(|e| e.to_string())?;
        }
        let _ = std::fs::remove_file(&tmp);
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())??;
    Ok(inst)
}


fn safe_rel(p: &str) -> Option<PathBuf> {
    let pb = PathBuf::from(p.replace('\\', "/"));
    if pb.components().all(|c| matches!(c, Component::Normal(_))) {
        Some(pb)
    } else {
        None
    }
}

// ---------------------------------------------------------------------------
// Instance file manager
// ---------------------------------------------------------------------------

fn inst_path(id: &str, rel: &str) -> Result<PathBuf, String> {
    let base = instance_dir(id);
    if rel.trim().is_empty() || rel == "/" {
        return Ok(base);
    }
    let r = safe_rel(rel.trim_start_matches('/')).ok_or_else(|| tr("Nieprawidłowa ścieżka", "Invalid path"))?;
    Ok(base.join(r))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstEntry {
    name: String,
    path: String,
    is_dir: bool,
    size: u64,
    modified: Option<i64>,
}

#[tauri::command]
pub async fn inst_ls(id: String, path: String) -> Result<Vec<InstEntry>, String> {
    let dir = inst_path(&id, &path)?;
    tokio::fs::create_dir_all(instance_dir(&id)).await.map_err(|e| e.to_string())?;
    let mut out = vec![];
    let mut rd = tokio::fs::read_dir(&dir).await.map_err(|e| e.to_string())?;
    let prefix = path.trim_matches('/').to_string();
    while let Ok(Some(e)) = rd.next_entry().await {
        let md = e.metadata().await.ok();
        let name = e.file_name().to_string_lossy().to_string();
        out.push(InstEntry {
            path: if prefix.is_empty() { name.clone() } else { format!("{prefix}/{name}") },
            name,
            is_dir: md.as_ref().map(|m| m.is_dir()).unwrap_or(false),
            size: md.as_ref().map(|m| m.len()).unwrap_or(0),
            modified: md.and_then(|m| m.modified().ok()).and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_millis() as i64),
        });
    }
    out.sort_by(|a, b| b.is_dir.cmp(&a.is_dir).then(a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    Ok(out)
}

#[tauri::command]
pub async fn inst_read(id: String, path: String) -> Result<String, String> {
    let p = inst_path(&id, &path)?;
    let md = tokio::fs::metadata(&p).await.map_err(|e| e.to_string())?;
    if md.len() > 3 * 1024 * 1024 {
        return Err(tr("Plik jest za duży do edycji", "File is too large to edit"));
    }
    let bytes = tokio::fs::read(&p).await.map_err(|e| e.to_string())?;
    String::from_utf8(bytes).map_err(|_| tr("To nie jest plik tekstowy", "Not a text file"))
}

#[tauri::command]
pub async fn inst_write(id: String, path: String, content: String) -> Result<(), String> {
    tokio::fs::write(inst_path(&id, &path)?, content).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn inst_delete(id: String, paths: Vec<String>) -> Result<(), String> {
    for p in paths {
        let full = inst_path(&id, &p)?;
        if full == instance_dir(&id) {
            continue;
        }
        if full.is_dir() {
            tokio::fs::remove_dir_all(&full).await.map_err(|e| e.to_string())?;
        } else {
            tokio::fs::remove_file(&full).await.map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn inst_rename(id: String, from: String, to: String) -> Result<(), String> {
    tokio::fs::rename(inst_path(&id, &from)?, inst_path(&id, &to)?).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn inst_mkdir(id: String, path: String) -> Result<(), String> {
    tokio::fs::create_dir_all(inst_path(&id, &path)?).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn inst_open(id: String, path: String) -> Result<(), String> {
    let p = inst_path(&id, &path)?;
    tokio::fs::create_dir_all(&p).await.ok();
    crate::no_window_std(&mut std::process::Command::new("explorer")).arg(p).spawn().map_err(|e| e.to_string())?;
    Ok(())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorldInfo {
    name: String,
    folder: String,
    size: u64,
    modified: Option<i64>,
    icon: Option<String>,
}

#[tauri::command]
pub async fn instance_worlds(id: String) -> Result<Vec<WorldInfo>, String> {
    let dir = instance_dir(&id).join("saves");
    tokio::task::spawn_blocking(move || {
        let mut out = vec![];
        for e in std::fs::read_dir(&dir).into_iter().flatten().flatten() {
            if !e.path().is_dir() {
                continue;
            }
            let folder = e.file_name().to_string_lossy().to_string();
            let size: u64 = walkdir::WalkDir::new(e.path()).into_iter().flatten().filter_map(|f| f.metadata().ok()).filter(|m| m.is_file()).map(|m| m.len()).sum();
            let icon = std::fs::read(e.path().join("icon.png")).ok().map(|b| {
                use base64::Engine;
                format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(b))
            });
            let modified = e.metadata().ok().and_then(|m| m.modified().ok()).and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_millis() as i64);
            out.push(WorldInfo { name: folder.clone(), folder, size, modified, icon });
        }
        out.sort_by(|a, b| b.modified.cmp(&a.modified));
        Ok(out)
    })
    .await
    .map_err(|e| e.to_string())?
}
