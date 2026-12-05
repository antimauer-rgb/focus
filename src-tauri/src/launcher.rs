//! Built-in Minecraft client launcher: vanilla + Fabric + Sodium + Iris + shaderpacks,
//! auto-joining the active local server.

use crate::engines::http;
use crate::{focus_root, kill_tree, tr, AppState, CREATE_NO_WINDOW};
use futures_util::StreamExt;
use serde::Serialize;
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use tauri::{AppHandle, Emitter, Manager, State};

const MODS: &[(&str, &str)] = &[("fabric-api", "Fabric API"), ("sodium", "Sodium"), ("iris", "Iris")];
/// Shaderpacks (first one = enabled by default; lightest first for weak PCs).
const SHADERS: &[(&str, &str)] = &[
    ("makeup-ultra-fast-shaders", "MakeUp Ultra Fast"),
    ("miniature-shader", "Miniature"),
    ("complementary-reimagined", "Complementary Reimagined"),
    ("complementary-unbound", "Complementary Unbound"),
    ("bsl-shaders", "BSL Shaders"),
    ("sildurs-vibrant-shaders", "Sildur's Vibrant"),
    ("solas-shader", "Solas"),
    ("photon-shader", "Photon"),
    ("bliss-shader", "Bliss"),
];
/// Vanilla-compatible resource packs (no OptiFine/CIT needed). Order = priority (last wins).
/// `true` = enabled on first launch.
const RESOURCE_PACKS: &[(&str, &str, bool)] = &[
    ("faithful-32x", "Faithful 32x", true),
    ("simple-grass-flowers", "Simple Grass Flowers", false),
    ("fast-better-grass", "Fast Better Grass", true),
    ("better-leaves", "Better Leaves", true),
    ("fancy-crops", "Fancy Crops", true),
    ("new-glowing-ores", "New Glowing Ores", true),
    ("enhanced-boss-bars", "Enhanced Boss Bars", true),
    ("default-dark-mode", "Default Dark Mode", true),
    ("low-shield-pack", "Low Shield", true),
    ("low-on-fire", "Low On Fire", true),
];
/// Bump to re-apply the Focus game-settings preset once on existing instances.
const OPTIONS_PRESET: u32 = 1;

#[derive(Default)]
pub struct ClientRuntime {
    pub pid: Option<u32>,
    pub busy: bool,
    pub version: Option<String>,
}

#[derive(Serialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct ClientState {
    /// idle | preparing | running
    pub state: String,
    pub stage: String,
    pub done: u64,
    pub total: u64,
    pub version: Option<String>,
    pub error: Option<String>,
    pub mods: Vec<String>,
    pub shaders: Vec<String>,
    pub packs: Vec<String>,
}

fn emit(app: &AppHandle, s: ClientState) {
    let _ = app.emit("client-state", s);
}

fn stage(app: &AppHandle, version: &str, stage: String, done: u64, total: u64) {
    emit(app, ClientState { state: "preparing".into(), stage, done, total, version: Some(version.into()), ..Default::default() });
}

pub fn mc_root() -> PathBuf {
    focus_root().join("minecraft")
}

async fn get_json(url: &str) -> Result<Value, String> {
    let r = http().get(url).send().await.map_err(|e| format!("{}: {e}", tr("Błąd sieci", "Network error")))?;
    if !r.status().is_success() {
        return Err(format!("{url} → HTTP {}", r.status()));
    }
    r.json().await.map_err(|e| e.to_string())
}

/// Downloads `url` to `path` unless it already exists with the expected size.
async fn fetch(client: &reqwest::Client, url: &str, path: &Path, size: Option<u64>) -> Result<(), String> {
    if let Ok(md) = tokio::fs::metadata(path).await {
        if size.map(|s| s == md.len()).unwrap_or(md.len() > 0) {
            return Ok(());
        }
    }
    if let Some(p) = path.parent() {
        tokio::fs::create_dir_all(p).await.map_err(|e| e.to_string())?;
    }
    let mut last = String::new();
    for _attempt in 0..3 {
        match client.get(url).send().await {
            Ok(r) if r.status().is_success() => match r.bytes().await {
                Ok(bytes) => {
                    let tmp = path.with_extension("dl");
                    tokio::fs::write(&tmp, &bytes).await.map_err(|e| e.to_string())?;
                    tokio::fs::rename(&tmp, path).await.map_err(|e| e.to_string())?;
                    return Ok(());
                }
                Err(e) => last = e.to_string(),
            },
            Ok(r) => last = format!("HTTP {}", r.status()),
            Err(e) => last = e.to_string(),
        }
    }
    Err(format!("{url}: {last}"))
}

/// Mojang rule evaluation (os + features) for Windows x64.
fn rules_allow(rules: Option<&Value>, features: &HashMap<&str, bool>) -> bool {
    let Some(rules) = rules.and_then(|r| r.as_array()) else { return true };
    let mut allowed = false;
    for r in rules {
        let allow = r["action"] == "allow";
        let mut matches = true;
        if let Some(os) = r.get("os") {
            if let Some(n) = os["name"].as_str() {
                if n != "windows" {
                    matches = false;
                }
            }
            if let Some(a) = os["arch"].as_str() {
                if a != "x86_64" && a != "x64" && a != "amd64" {
                    matches = false;
                }
            }
        }
        if let Some(f) = r.get("features").and_then(|f| f.as_object()) {
            for (k, v) in f {
                if features.get(k.as_str()).copied().unwrap_or(false) != v.as_bool().unwrap_or(false) {
                    matches = false;
                }
            }
        }
        if matches {
            allowed = allow;
        }
    }
    allowed
}

fn collect_args(list: Option<&Value>, features: &HashMap<&str, bool>) -> Vec<String> {
    let mut out = vec![];
    for a in list.and_then(|l| l.as_array()).into_iter().flatten() {
        match a {
            Value::String(s) => out.push(s.clone()),
            Value::Object(_) => {
                if rules_allow(a.get("rules"), features) {
                    match &a["value"] {
                        Value::String(s) => out.push(s.clone()),
                        Value::Array(v) => out.extend(v.iter().filter_map(|x| x.as_str().map(String::from))),
                        _ => {}
                    }
                }
            }
            _ => {}
        }
    }
    out
}

/// "group:artifact:version[:classifier]" → relative maven path.
fn maven_path(name: &str) -> Option<String> {
    let parts: Vec<&str> = name.split(':').collect();
    if parts.len() < 3 {
        return None;
    }
    let (g, a, v) = (parts[0].replace('.', "/"), parts[1], parts[2]);
    let classifier = parts.get(3).map(|c| format!("-{c}")).unwrap_or_default();
    Some(format!("{g}/{a}/{v}/{a}-{v}{classifier}.jar"))
}

/// group:artifact[:classifier] (version stripped) for de-duplication.
fn lib_key(name: &str) -> String {
    let p: Vec<&str> = name.split(':').collect();
    match p.len() {
        0..=2 => name.to_string(),
        3 => format!("{}:{}", p[0], p[1]),
        _ => format!("{}:{}:{}", p[0], p[1], p[3]),
    }
}

struct Lib {
    key: String,
    path: PathBuf,
    url: String,
    size: Option<u64>,
    extract: bool,
}

async fn install_modrinth(client: &reqwest::Client, slug: &str, loaders: &[&str], game: Option<&str>, dir: &Path) -> Result<String, String> {
    install_modrinth_as(client, slug, loaders, game, dir, None).await
}

/// Like `install_modrinth`, optionally saving under a stable file name (so options.txt
/// references survive pack updates).
async fn install_modrinth_as(client: &reqwest::Client, slug: &str, loaders: &[&str], game: Option<&str>, dir: &Path, fixed: Option<&str>) -> Result<String, String> {
    let mut url = format!("https://api.modrinth.com/v2/project/{slug}/version?loaders={}", urlenc(&serde_json::to_string(loaders).unwrap()));
    if let Some(g) = game {
        url.push_str(&format!("&game_versions={}", urlenc(&serde_json::to_string(&[g]).unwrap())));
    }
    let versions: Value = client.get(&url).send().await.map_err(|e| e.to_string())?.json().await.map_err(|e| e.to_string())?;
    let v = versions
        .as_array()
        .and_then(|a| a.iter().find(|v| v["version_type"] == "release").or(a.first()))
        .ok_or_else(|| tr(&format!("{slug}: brak wersji dla {}", game.unwrap_or("?")), &format!("{slug}: no version for {}", game.unwrap_or("?"))))?;
    let files = v["files"].as_array().ok_or("no files")?;
    let f = files.iter().find(|f| f["primary"].as_bool().unwrap_or(false)).or(files.first()).ok_or("no files")?;
    let name = match fixed {
        Some(n) => n.to_string(),
        None => Path::new(f["filename"].as_str().ok_or("no filename")?).file_name().ok_or("bad name")?.to_string_lossy().to_string(),
    };
    fetch(client, f["url"].as_str().ok_or("no url")?, &dir.join(&name), f["size"].as_u64()).await?;
    Ok(name)
}

fn urlenc(s: &str) -> String {
    s.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}

fn offline_safe_name(s: &str) -> String {
    s.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-').collect()
}

async fn prepare_and_launch(app: AppHandle, server: String) -> Result<(), String> {
    let state = app.state::<AppState>();
    let meta = state.server_meta(&server).ok_or_else(|| tr("Nieznany serwer", "Unknown server"))?;
    let version = meta.mc_version.clone();
    let profile_id = state.with_data(|d| d.last_profile.clone()).ok_or_else(|| tr("Najpierw się zaloguj", "Sign in first"))?;
    let settings = state.settings();

    stage(&app, &version, tr("Logowanie do konta Microsoft…", "Signing in to Microsoft…"), 0, 0);
    let (player, uuid, token) = crate::msauth::fresh_session(&app, &profile_id).await?;

    let root = mc_root();
    let instance = focus_root().join("instances").join(format!("{}-fabric", offline_safe_name(&version)));
    for d in ["mods", "shaderpacks", "config", "logs"] {
        tokio::fs::create_dir_all(instance.join(d)).await.map_err(|e| e.to_string())?;
    }
    let client = reqwest::Client::builder().user_agent(crate::USER_AGENT).connect_timeout(std::time::Duration::from_secs(15)).build().map_err(|e| e.to_string())?;

    // 1) Version metadata
    stage(&app, &version, tr("Pobieram dane wersji…", "Fetching version metadata…"), 0, 0);
    let manifest = get_json("https://piston-meta.mojang.com/mc/game/version_manifest_v2.json").await?;
    let vurl = manifest["versions"].as_array().and_then(|a| a.iter().find(|x| x["id"] == version.as_str())).and_then(|x| x["url"].as_str()).ok_or_else(|| tr("Nieznana wersja Minecrafta", "Unknown Minecraft version"))?.to_string();
    let vjson = get_json(&vurl).await?;
    let vdir = root.join("versions").join(&version);
    tokio::fs::create_dir_all(&vdir).await.map_err(|e| e.to_string())?;
    let _ = tokio::fs::write(vdir.join(format!("{version}.json")), vjson.to_string()).await;

    // 2) Java
    let java_major = vjson.pointer("/javaVersion/majorVersion").and_then(|v| v.as_u64()).unwrap_or(17) as u32;
    stage(&app, &version, format!("Java {java_major}…"), 0, 0);
    let java = crate::java::ensure_java(&app, java_major).await?;
    let javaw = java.with_file_name("javaw.exe");
    let java_exec = if javaw.exists() { javaw } else { java };

    // 3) Fabric loader profile (optional — falls back to vanilla)
    stage(&app, &version, tr("Przygotowuję Fabric…", "Preparing Fabric…"), 0, 0);
    let fabric: Option<Value> = async {
        let loaders = get_json(&format!("https://meta.fabricmc.net/v2/versions/loader/{version}")).await.ok()?;
        let loader = loaders.as_array()?.iter().find(|x| x.pointer("/loader/stable").and_then(|s| s.as_bool()).unwrap_or(false)).or(loaders.as_array()?.first())?.pointer("/loader/version")?.as_str()?.to_string();
        get_json(&format!("https://meta.fabricmc.net/v2/versions/loader/{version}/{loader}/profile/json")).await.ok()
    }
    .await;

    // 4) Libraries
    let lib_dir = root.join("libraries");
    let mut libs: Vec<Lib> = vec![];
    let no_features = HashMap::new();
    for l in vjson["libraries"].as_array().into_iter().flatten() {
        if !rules_allow(l.get("rules"), &no_features) {
            continue;
        }
        let name = l["name"].as_str().unwrap_or_default();
        if name.contains("natives-windows-arm64") || name.ends_with("natives-windows-x86") {
            continue;
        }
        if let Some(art) = l.pointer("/downloads/artifact") {
            if let (Some(p), Some(u)) = (art["path"].as_str(), art["url"].as_str()) {
                libs.push(Lib { key: lib_key(name), path: lib_dir.join(p), url: u.into(), size: art["size"].as_u64(), extract: false });
            }
        }
        // Legacy natives (pre-1.19): classifier jars that must be extracted.
        if let Some(classifier) = l.pointer("/natives/windows").and_then(|v| v.as_str()) {
            let classifier = classifier.replace("${arch}", "64");
            if let Some(nat) = l.pointer(&format!("/downloads/classifiers/{classifier}")) {
                if let (Some(p), Some(u)) = (nat["path"].as_str(), nat["url"].as_str()) {
                    libs.push(Lib { key: format!("{}:{classifier}", lib_key(name)), path: lib_dir.join(p), url: u.into(), size: nat["size"].as_u64(), extract: true });
                }
            }
        }
    }
    if let Some(f) = &fabric {
        for l in f["libraries"].as_array().into_iter().flatten() {
            let Some(name) = l["name"].as_str() else { continue };
            let Some(path) = maven_path(name) else { continue };
            let base = l["url"].as_str().unwrap_or("https://maven.fabricmc.net/");
            let key = lib_key(name);
            libs.retain(|x| x.key != key); // Fabric wins (e.g. newer ASM)
            libs.push(Lib { key, path: lib_dir.join(&path), url: format!("{}{}", base.trim_end_matches('/').to_string() + "/", path), size: l["size"].as_u64(), extract: false });
        }
    }
    let client_jar = vdir.join(format!("{version}.jar"));
    let client_url = vjson.pointer("/downloads/client/url").and_then(|v| v.as_str()).ok_or("no client jar")?.to_string();
    let client_size = vjson.pointer("/downloads/client/size").and_then(|v| v.as_u64());

    // 5) Asset index
    let asset_id = vjson.pointer("/assetIndex/id").and_then(|v| v.as_str()).unwrap_or("legacy").to_string();
    let asset_url = vjson.pointer("/assetIndex/url").and_then(|v| v.as_str()).ok_or("no asset index")?;
    let assets_dir = root.join("assets");
    let index_path = assets_dir.join("indexes").join(format!("{asset_id}.json"));
    fetch(&client, asset_url, &index_path, None).await?;
    let index: Value = serde_json::from_slice(&tokio::fs::read(&index_path).await.map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    let mut jobs: Vec<(String, PathBuf, Option<u64>)> = vec![(client_url, client_jar.clone(), client_size)];
    jobs.extend(libs.iter().map(|l| (l.url.clone(), l.path.clone(), l.size)));
    let mut seen = HashSet::new();
    for (_, obj) in index["objects"].as_object().into_iter().flatten() {
        let Some(hash) = obj["hash"].as_str() else { continue };
        if !seen.insert(hash.to_string()) {
            continue;
        }
        let sub = &hash[..2];
        jobs.push((format!("https://resources.download.minecraft.net/{sub}/{hash}"), assets_dir.join("objects").join(sub).join(hash), obj["size"].as_u64()));
    }

    // 6) Parallel download of client, libraries and assets
    let total = jobs.len() as u64;
    let counter = Arc::new(AtomicUsize::new(0));
    let label = tr("Pobieram pliki gry", "Downloading game files");
    let results: Vec<Result<(), String>> = futures_util::stream::iter(jobs.into_iter().map(|(url, path, size)| {
        let client = client.clone();
        let counter = counter.clone();
        let app = app.clone();
        let version = version.clone();
        let label = label.clone();
        async move {
            let r = fetch(&client, &url, &path, size).await;
            let n = counter.fetch_add(1, Ordering::SeqCst) as u64 + 1;
            if n % 40 == 0 || n == total {
                stage(&app, &version, label, n, total);
            }
            r
        }
    }))
    .buffer_unordered(24)
    .collect()
    .await;
    if let Some(Err(e)) = results.into_iter().find(|r| r.is_err()) {
        return Err(tr(&format!("Nie udało się pobrać plików gry: {e}"), &format!("Failed to download game files: {e}")));
    }

    // 7) Extract legacy natives
    let natives = vdir.join("natives");
    tokio::fs::create_dir_all(&natives).await.map_err(|e| e.to_string())?;
    let extract: Vec<PathBuf> = libs.iter().filter(|l| l.extract).map(|l| l.path.clone()).collect();
    if !extract.is_empty() {
        let nd = natives.clone();
        tokio::task::spawn_blocking(move || {
            for jar in extract {
                let Ok(f) = std::fs::File::open(&jar) else { continue };
                let Ok(mut z) = zip::ZipArchive::new(f) else { continue };
                for i in 0..z.len() {
                    let Ok(mut e) = z.by_index(i) else { continue };
                    let Some(rel) = e.enclosed_name() else { continue };
                    if e.is_dir() || rel.starts_with("META-INF") {
                        continue;
                    }
                    let out = nd.join(rel);
                    if let Some(p) = out.parent() {
                        let _ = std::fs::create_dir_all(p);
                    }
                    if let Ok(mut w) = std::fs::File::create(&out) {
                        let _ = std::io::copy(&mut e, &mut w);
                    }
                }
            }
        })
        .await
        .map_err(|e| e.to_string())?;
    }

    // 8) Mods + shaderpacks
    let mut mod_names = vec![];
    let mut shader_files = vec![];
    if fabric.is_some() {
        stage(&app, &version, tr("Instaluję Sodium, Iris i Fabric API…", "Installing Sodium, Iris and Fabric API…"), 0, 0);
        let mods_dir = instance.join("mods");
        let mut keep = HashSet::new();
        for (slug, title) in MODS {
            match install_modrinth(&client, slug, &["fabric"], Some(&version), &mods_dir).await {
                Ok(file) => {
                    keep.insert(file);
                    mod_names.push(title.to_string());
                }
                Err(e) => crate::server_process::system_log(&app, &server, format!("⚠ {title}: {e}")),
            }
        }
        // Remove outdated copies of the managed mods (other user mods are left alone).
        if let Ok(mut rd) = tokio::fs::read_dir(&mods_dir).await {
            while let Ok(Some(e)) = rd.next_entry().await {
                let n = e.file_name().to_string_lossy().to_lowercase();
                let managed = n.starts_with("sodium-fabric") || n.starts_with("iris-fabric") || n.starts_with("fabric-api-");
                if managed && !keep.contains(&e.file_name().to_string_lossy().to_string()) {
                    let _ = tokio::fs::remove_file(e.path()).await;
                }
            }
        }
        if mod_names.iter().any(|m| m == "Iris") {
            stage(&app, &version, tr("Pobieram shaderpacki…", "Downloading shaderpacks…"), 0, SHADERS.len() as u64);
            let dir = instance.join("shaderpacks");
            let jobs = SHADERS.iter().map(|(slug, title)| {
                let (client, dir) = (client.clone(), dir.clone());
                async move { install_modrinth(&client, slug, &["iris"], None, &dir).await.ok().map(|f| (title.to_string(), f)) }
            });
            shader_files = futures_util::future::join_all(jobs).await.into_iter().flatten().collect();
            let iris_cfg = instance.join("config").join("iris.properties");
            if !iris_cfg.exists() {
                if let Some((_, first)) = shader_files.first() {
                    let _ = tokio::fs::write(&iris_cfg, format!("enableShaders=true\nshaderPack={first}\n")).await;
                }
            }
        }
    }
    // Resource packs (texture packs) — try the exact game version first, then any version.
    stage(&app, &version, tr("Pobieram paczki tekstur…", "Downloading resource packs…"), 0, RESOURCE_PACKS.len() as u64);
    let rp_dir = instance.join("resourcepacks");
    let jobs = RESOURCE_PACKS.iter().map(|(slug, title, on)| {
        let (client, dir, version) = (client.clone(), rp_dir.clone(), version.clone());
        async move {
            let fixed = format!("focus-{slug}.zip");
            let ok = match install_modrinth_as(&client, slug, &["minecraft"], Some(&version), &dir, Some(&fixed)).await {
                Ok(_) => true,
                Err(_) => install_modrinth_as(&client, slug, &["minecraft"], None, &dir, Some(&fixed)).await.is_ok(),
            };
            ok.then(|| (title.to_string(), fixed, *on))
        }
    });
    let packs: Vec<(String, String, bool)> = futures_util::future::join_all(jobs).await.into_iter().flatten().collect();

    // Focus game-settings preset: applied once (per preset version), merged into options.txt
    // so the player's other settings are kept. FOV 85, mouse sensitivity 25%, no auto-jump…
    let options = instance.join("options.txt");
    let marker = instance.join(format!(".focus-preset-{OPTIONS_PRESET}"));
    if !marker.exists() {
        let lang = if crate::is_pl() { "pl_pl" } else { "en_us" };
        let perf = settings.performance_mode;
        let enabled: Vec<String> = packs.iter().filter(|p| p.2).map(|p| format!("\"file/{}\"", p.1)).collect();
        let mut rp = vec!["\"vanilla\"".to_string(), "\"fabric\"".to_string()];
        rp.extend(enabled.iter().cloned());
        let preset: Vec<(&str, String)> = vec![
            ("lang", lang.into()),
            ("fov", "0.375".into()),              // 70 + 0.375*40 = 85
            ("mouseSensitivity", "0.125".into()), // slider % = value*200 → 25%
            ("renderDistance", if perf { "8" } else { "12" }.into()),
            ("simulationDistance", if perf { "6" } else { "10" }.into()),
            ("maxFps", "144".into()),
            ("enableVsync", "false".into()),
            ("graphicsMode", if perf { "0" } else { "1" }.into()),
            ("particles", "1".into()),
            ("entityShadows", (!perf).to_string()),
            ("gamma", "1.0".into()),
            ("autoJump", "false".into()),
            ("fovEffectScale", "0.5".into()),
            ("soundCategory_music", "0.25".into()),
            ("narrator", "0".into()),
            ("tutorialStep", "none".into()),
            ("skipMultiplayerWarning", "true".into()),
            ("joinedFirstServer", "true".into()),
            ("onboardAccessibility", "false".into()),
            ("resourcePacks", format!("[{}]", rp.join(","))),
            ("incompatibleResourcePacks", format!("[{}]", enabled.join(","))),
        ];
        let existing = tokio::fs::read_to_string(&options).await.unwrap_or_default();
        let mut lines: Vec<String> = existing.lines().filter(|l| !preset.iter().any(|(k, _)| l.starts_with(&format!("{k}:")))).map(String::from).collect();
        lines.extend(preset.iter().map(|(k, v)| format!("{k}:{v}")));
        if tokio::fs::write(&options, lines.join("\n") + "\n").await.is_ok() {
            let _ = tokio::fs::write(&marker, "").await;
        }
    }

    // 9) Build the command line
    let quick_play = vjson.pointer("/arguments/game").map(|g| g.to_string().contains("quickPlayMultiplayer")).unwrap_or(false);
    let mut features: HashMap<&str, bool> = HashMap::new();
    features.insert("is_quick_play_multiplayer", quick_play);
    features.insert("has_quick_plays_support", false);

    let sep = ";";
    let mut cp: Vec<String> = libs.iter().filter(|l| !l.extract).map(|l| l.path.to_string_lossy().to_string()).collect();
    cp.push(client_jar.to_string_lossy().to_string());
    let classpath = cp.join(sep);
    let version_name = fabric.as_ref().and_then(|f| f["id"].as_str()).unwrap_or(&version).to_string();
    let main_class = fabric.as_ref().and_then(|f| f["mainClass"].as_str()).or(vjson["mainClass"].as_str()).ok_or("no main class")?.to_string();

    let mut vars: HashMap<&str, String> = HashMap::new();
    vars.insert("auth_player_name", player.clone());
    vars.insert("version_name", version_name);
    vars.insert("game_directory", instance.to_string_lossy().to_string());
    vars.insert("assets_root", assets_dir.to_string_lossy().to_string());
    vars.insert("game_assets", assets_dir.to_string_lossy().to_string());
    vars.insert("assets_index_name", asset_id);
    vars.insert("auth_uuid", uuid.clone());
    vars.insert("auth_access_token", token.clone());
    vars.insert("auth_session", format!("token:{token}:{uuid}"));
    vars.insert("clientid", String::new());
    vars.insert("auth_xuid", "0".into());
    vars.insert("user_type", "msa".into());
    vars.insert("version_type", "release".into());
    vars.insert("natives_directory", natives.to_string_lossy().to_string());
    vars.insert("launcher_name", "Focus".into());
    vars.insert("launcher_version", "1.0".into());
    vars.insert("classpath", classpath);
    vars.insert("classpath_separator", sep.into());
    vars.insert("library_directory", lib_dir.to_string_lossy().to_string());
    vars.insert("user_properties", "{}".into());
    vars.insert("quickPlayMultiplayer", format!("localhost:{}", meta.port));
    let subst = |s: &str| {
        let mut out = s.to_string();
        for (k, v) in &vars {
            out = out.replace(&format!("${{{k}}}"), v);
        }
        out
    };

    let ram = settings.client_ram_mb.max(1024);
    let mut args: Vec<String> = vec![format!("-Xmx{ram}M"), "-Xms512M".into(), "-XX:+UseG1GC".into(), "-XX:MaxGCPauseMillis=50".into(), "-XX:+UnlockExperimentalVMOptions".into()];
    let mut jvm = collect_args(vjson.pointer("/arguments/jvm"), &features);
    if jvm.is_empty() {
        jvm = vec!["-Djava.library.path=${natives_directory}".into(), "-cp".into(), "${classpath}".into()];
    }
    if let Some(f) = &fabric {
        // Fabric's JVM args go before -cp.
        let fj = collect_args(f.pointer("/arguments/jvm"), &features);
        let pos = jvm.iter().position(|a| a == "-cp").unwrap_or(jvm.len());
        for (i, a) in fj.into_iter().enumerate() {
            jvm.insert(pos + i, a);
        }
    }
    args.extend(jvm.iter().map(|a| subst(a)));
    args.push(main_class);
    let mut game = collect_args(vjson.pointer("/arguments/game"), &features);
    if game.is_empty() {
        if let Some(legacy) = vjson["minecraftArguments"].as_str() {
            game = legacy.split_whitespace().map(String::from).collect();
        }
    }
    if let Some(f) = &fabric {
        game.extend(collect_args(f.pointer("/arguments/game"), &features));
    }
    args.extend(game.iter().map(|a| subst(a)));
    if !quick_play {
        args.extend(["--server".to_string(), "localhost".to_string(), "--port".to_string(), meta.port.to_string()]);
    }

    // 10) Launch
    stage(&app, &version, tr("Uruchamiam Minecrafta…", "Launching Minecraft…"), 0, 0);
    let log = std::fs::File::create(instance.join("logs").join("focus-launcher.log")).map_err(|e| e.to_string())?;
    let log2 = log.try_clone().map_err(|e| e.to_string())?;
    let mut cmd = tokio::process::Command::new(&java_exec);
    cmd.args(&args).current_dir(&instance).stdin(Stdio::null()).stdout(Stdio::from(log)).stderr(Stdio::from(log2));
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);
    let mut child = cmd.spawn().map_err(|e| tr(&format!("Nie udało się uruchomić gry: {e}"), &format!("Failed to start the game: {e}")))?;
    let pid = child.id();
    {
        let mut rt = state.client.lock().await;
        rt.pid = pid;
        rt.version = Some(version.clone());
    }
    let shaders: Vec<String> = shader_files.iter().map(|(t, _)| t.clone()).collect();
    emit(&app, ClientState { state: "running".into(), stage: String::new(), version: Some(version.clone()), mods: mod_names.clone(), shaders: shaders.clone(), packs: packs.iter().map(|p| p.0.clone()).collect(), ..Default::default() });
    crate::server_process::system_log(&app, &server, tr(&format!("🎮 Minecraft {version} uruchomiony dla {player}"), &format!("🎮 Minecraft {version} launched for {player}")));

    let app2 = app.clone();
    tauri::async_runtime::spawn(async move {
        let status = child.wait().await;
        let code = status.ok().and_then(|s| s.code()).unwrap_or(0);
        let state = app2.state::<AppState>();
        let mut rt = state.client.lock().await;
        rt.pid = None;
        rt.busy = false;
        let error = if code != 0 && code != 1 && code != -1 {
            Some(tr(&format!("Gra zakończyła się z kodem {code} — sprawdź instances/…/logs/focus-launcher.log"), &format!("Game exited with code {code} — see instances/…/logs/focus-launcher.log")))
        } else {
            None
        };
        emit(&app2, ClientState { state: "idle".into(), version: rt.version.clone(), error, ..Default::default() });
    });
    Ok(())
}

#[tauri::command]
pub async fn launch_minecraft(app: AppHandle, server: String) -> Result<(), String> {
    let state = app.state::<AppState>();
    {
        let mut rt = state.client.lock().await;
        if rt.pid.is_some() {
            return Err(tr("Minecraft już działa", "Minecraft is already running"));
        }
        if rt.busy {
            return Err(tr("Gra jest właśnie przygotowywana", "The game is already being prepared"));
        }
        rt.busy = true;
    }
    let r = prepare_and_launch(app.clone(), server).await;
    if let Err(e) = &r {
        let mut rt = state.client.lock().await;
        rt.busy = false;
        emit(&app, ClientState { state: "idle".into(), error: Some(e.clone()), ..Default::default() });
    }
    r
}

#[tauri::command]
pub async fn kill_minecraft(app: AppHandle) -> Result<(), String> {
    let state = app.state::<AppState>();
    let pid = state.client.lock().await.pid;
    match pid {
        Some(pid) => {
            kill_tree(pid);
            Ok(())
        }
        None => Err(tr("Minecraft nie jest uruchomiony", "Minecraft is not running")),
    }
}

#[tauri::command]
pub async fn client_status(state: State<'_, AppState>) -> Result<ClientState, String> {
    let rt = state.client.lock().await;
    Ok(ClientState {
        state: if rt.pid.is_some() { "running" } else if rt.busy { "preparing" } else { "idle" }.into(),
        version: rt.version.clone(),
        ..Default::default()
    })
}
