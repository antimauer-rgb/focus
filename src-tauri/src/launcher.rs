//! Built-in Minecraft launcher: per-instance vanilla / Fabric / Quilt / Forge / NeoForge,
//! Focus Client mod, performance pack (Sodium + Iris + shaders), live game console.

use crate::engines::http;
use crate::instances::{self, Instance};
use crate::{focus_root, kill_tree, tr, AppState, CREATE_NO_WINDOW};
use futures_util::StreamExt;
use serde::Serialize;
use serde_json::Value;
use std::collections::{HashMap, HashSet, VecDeque};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use tauri::{AppHandle, Emitter, Manager, State};
use tokio::io::BufReader;

const PERF_MODS: &[(&str, &str)] = &[("fabric-api", "Fabric API"), ("sodium", "Sodium"), ("iris", "Iris")];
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
/// Vanilla-compatible resource packs. Order = priority (last wins). `true` = enabled on first launch.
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
/// Minecraft versions the embedded Focus Client mod is built for.
pub const FOCUS_CLIENT_VERSIONS: &[&str] = &["1.21.11"];
static FOCUS_CLIENT_JAR: &[u8] = include_bytes!("../resources/mods/focus-client.jar");
const LOG_CAP: usize = 4000;

#[derive(Default)]
pub struct ClientRuntime {
    pub pid: Option<u32>,
    pub busy: bool,
    pub version: Option<String>,
    pub instance: Option<String>,
    pub started: Option<i64>,
    pub logs: VecDeque<McLog>,
    /// Chat lines / commands typed in the Focus console, picked up by the Focus Client mod.
    pub outbox: Vec<String>,
    pub mod_connected: bool,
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
    pub instance: Option<String>,
    pub instance_name: Option<String>,
    pub loader: Option<String>,
    pub error: Option<String>,
    pub mods: Vec<String>,
    pub shaders: Vec<String>,
    pub packs: Vec<String>,
    /// The game window is up (main menu loaded).
    pub ready: bool,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct McLog {
    pub ts: i64,
    pub line: String,
    /// info | warn | error | chat | focus
    pub level: String,
}

fn emit(app: &AppHandle, s: ClientState) {
    let _ = app.emit("client-state", s);
}

struct Ctx {
    app: AppHandle,
    inst: Instance,
}
impl Ctx {
    fn stage(&self, stage: String, done: u64, total: u64) {
        emit(
            &self.app,
            ClientState {
                state: "preparing".into(),
                stage,
                done,
                total,
                version: Some(self.inst.mc_version.clone()),
                instance: Some(self.inst.id.clone()),
                instance_name: Some(self.inst.name.clone()),
                loader: Some(self.inst.loader.clone()),
                ..Default::default()
            },
        );
    }
}

pub fn mc_root() -> PathBuf {
    focus_root().join("minecraft")
}

pub async fn get_json(url: &str) -> Result<Value, String> {
    let r = http().get(url).send().await.map_err(|e| format!("{}: {e}", tr("Błąd sieci", "Network error")))?;
    if !r.status().is_success() {
        return Err(format!("{url} → HTTP {}", r.status()));
    }
    r.json().await.map_err(|e| e.to_string())
}

pub fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder().user_agent(crate::USER_AGENT).connect_timeout(std::time::Duration::from_secs(15)).build().map_err(|e| e.to_string())
}

/// Downloads `url` to `path` unless it already exists with the expected size.
pub async fn fetch(client: &reqwest::Client, url: &str, path: &Path, size: Option<u64>) -> Result<(), String> {
    if let Ok(md) = tokio::fs::metadata(path).await {
        if size.map(|s| s == md.len()).unwrap_or(md.len() > 0) {
            return Ok(());
        }
    }
    if url.is_empty() {
        return Err(format!("{}: {}", path.display(), tr("brak pliku", "missing file")));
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

/// "group:artifact:version[:classifier][@ext]" → relative maven path.
fn maven_path(name: &str) -> Option<String> {
    let (name, ext) = match name.split_once('@') {
        Some((n, e)) => (n, e),
        None => (name, "jar"),
    };
    let parts: Vec<&str> = name.split(':').collect();
    if parts.len() < 3 {
        return None;
    }
    let (g, a, v) = (parts[0].replace('.', "/"), parts[1], parts[2]);
    let classifier = parts.get(3).map(|c| format!("-{c}")).unwrap_or_default();
    Some(format!("{g}/{a}/{v}/{a}-{v}{classifier}.{ext}"))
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

/// Adds the libraries of a version JSON (vanilla, Fabric, Quilt, Forge, NeoForge). Later calls win.
fn add_libs(libs: &mut Vec<Lib>, list: Option<&Value>, lib_dir: &Path, default_base: &str) {
    let no_features = HashMap::new();
    for l in list.and_then(|l| l.as_array()).into_iter().flatten() {
        if !rules_allow(l.get("rules"), &no_features) {
            continue;
        }
        let Some(name) = l["name"].as_str() else { continue };
        if name.contains("natives-windows-arm64") || name.ends_with("natives-windows-x86") {
            continue;
        }
        let key = lib_key(name);
        if let Some(art) = l.pointer("/downloads/artifact") {
            let path = art["path"].as_str().map(String::from).or_else(|| maven_path(name));
            if let Some(p) = path {
                libs.retain(|x| x.key != key);
                libs.push(Lib { key: key.clone(), path: lib_dir.join(&p), url: art["url"].as_str().unwrap_or_default().to_string(), size: art["size"].as_u64(), extract: false });
            }
        } else if l.get("natives").is_none() {
            if let Some(p) = maven_path(name) {
                let base = l["url"].as_str().unwrap_or(default_base);
                libs.retain(|x| x.key != key);
                libs.push(Lib { key: key.clone(), path: lib_dir.join(&p), url: format!("{}/{}", base.trim_end_matches('/'), p), size: l["size"].as_u64(), extract: false });
            }
        }
        // Legacy natives (pre-1.19): classifier jars that must be extracted.
        if let Some(classifier) = l.pointer("/natives/windows").and_then(|v| v.as_str()) {
            let classifier = classifier.replace("${arch}", "64");
            if let Some(nat) = l.pointer(&format!("/downloads/classifiers/{classifier}")) {
                if let (Some(p), Some(u)) = (nat["path"].as_str(), nat["url"].as_str()) {
                    libs.push(Lib { key: format!("{key}:{classifier}"), path: lib_dir.join(p), url: u.into(), size: nat["size"].as_u64(), extract: true });
                }
            }
        }
    }
}

pub async fn install_modrinth(client: &reqwest::Client, slug: &str, loaders: &[&str], game: Option<&str>, dir: &Path) -> Result<String, String> {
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

pub fn urlenc(s: &str) -> String {
    s.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}

pub fn offline_safe_name(s: &str) -> String {
    s.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-').collect()
}

/// Offline-mode UUID (same idea as vanilla: name-based, deterministic).
fn offline_uuid(name: &str) -> String {
    use sha2::{Digest, Sha256};
    let h = Sha256::digest(format!("OfflinePlayer:{name}").as_bytes());
    let mut b = [0u8; 16];
    b.copy_from_slice(&h[..16]);
    b[6] = (b[6] & 0x0f) | 0x30;
    b[8] = (b[8] & 0x3f) | 0x80;
    hex::encode(b)
}

/// Resolves the mod-loader version JSON (child of the vanilla version) — downloads
/// Fabric/Quilt profiles or runs the Forge/NeoForge installer once.
async fn loader_profile(ctx: &Ctx, java: &Path) -> Result<Option<Value>, String> {
    let inst = &ctx.inst;
    let mc = &inst.mc_version;
    match inst.loader.as_str() {
        "fabric" | "quilt" => {
            let quilt = inst.loader == "quilt";
            ctx.stage(tr(if quilt { "Przygotowuję Quilt…" } else { "Przygotowuję Fabric…" }, if quilt { "Preparing Quilt…" } else { "Preparing Fabric…" }), 0, 0);
            let lv = match &inst.loader_version {
                Some(v) if !v.is_empty() => v.clone(),
                _ => instances::loader_versions_raw(&inst.loader, mc).await?.into_iter().next().ok_or_else(|| tr("Brak wersji loadera dla tej wersji gry", "No loader version for this game version"))?,
            };
            let url = if quilt {
                format!("https://meta.quiltmc.org/v3/versions/loader/{mc}/{lv}/profile/json")
            } else {
                format!("https://meta.fabricmc.net/v2/versions/loader/{mc}/{lv}/profile/json")
            };
            Ok(Some(get_json(&url).await?))
        }
        "forge" | "neoforge" => {
            let neo = inst.loader == "neoforge";
            let lv = match &inst.loader_version {
                Some(v) if !v.is_empty() => v.clone(),
                _ => instances::loader_versions_raw(&inst.loader, mc).await?.into_iter().next().ok_or_else(|| tr("Brak wersji loadera dla tej wersji gry", "No loader version for this game version"))?,
            };
            let root = mc_root();
            let cache = root.join("loaders").join(format!("{}-{lv}.json", inst.loader));
            if let Ok(s) = tokio::fs::read_to_string(&cache).await {
                if let Ok(v) = serde_json::from_str::<Value>(&s) {
                    let id = v["id"].as_str().unwrap_or_default();
                    if root.join("versions").join(id).join(format!("{id}.json")).exists() {
                        return Ok(Some(v));
                    }
                }
            }
            let name = if neo { "NeoForge" } else { "Forge" };
            ctx.stage(format!("{} {name} {lv}…", tr("Instaluję", "Installing")), 0, 0);
            let url = if neo {
                format!("https://maven.neoforged.net/releases/net/neoforged/neoforge/{lv}/neoforge-{lv}-installer.jar")
            } else {
                format!("https://maven.minecraftforge.net/net/minecraftforge/forge/{lv}/forge-{lv}-installer.jar")
            };
            let installer = root.join("loaders").join(format!("{}-{lv}-installer.jar", inst.loader));
            fetch(&client()?, &url, &installer, None).await?;
            // The installer expects an official-launcher layout.
            let profiles = root.join("launcher_profiles.json");
            if !profiles.exists() {
                let _ = tokio::fs::write(&profiles, r#"{"profiles":{},"selectedProfile":"","clientToken":"focus"}"#).await;
            }
            // Read the version id the installer will create.
            let inst_jar = installer.clone();
            let version_json: Value = tokio::task::spawn_blocking(move || -> Result<Value, String> {
                let f = std::fs::File::open(&inst_jar).map_err(|e| e.to_string())?;
                let mut z = zip::ZipArchive::new(f).map_err(|e| e.to_string())?;
                let mut e = z.by_name("version.json").map_err(|e| e.to_string())?;
                let mut s = String::new();
                std::io::Read::read_to_string(&mut e, &mut s).map_err(|e| e.to_string())?;
                serde_json::from_str(&s).map_err(|e| e.to_string())
            })
            .await
            .map_err(|e| e.to_string())??;
            let id = version_json["id"].as_str().ok_or("installer: no id")?.to_string();
            ctx.stage(tr(&format!("{name}: przetwarzam pliki gry (to potrwa chwilę)…"), &format!("{name}: processing game files (takes a while)…")), 0, 0);
            let mut cmd = tokio::process::Command::new(java);
            cmd.arg("-jar").arg(&installer).arg("--installClient").arg(&root).current_dir(root.join("loaders")).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
            #[cfg(windows)]
            cmd.creation_flags(CREATE_NO_WINDOW);
            let out = cmd.output().await.map_err(|e| e.to_string())?;
            let vfile = root.join("versions").join(&id).join(format!("{id}.json"));
            if !vfile.exists() {
                let tail: String = String::from_utf8_lossy(&out.stdout).lines().rev().take(6).collect::<Vec<_>>().into_iter().rev().collect::<Vec<_>>().join("\n");
                return Err(tr(&format!("Instalator {name} nie powiódł się:\n{tail}"), &format!("{name} installer failed:\n{tail}")));
            }
            let v: Value = serde_json::from_str(&tokio::fs::read_to_string(&vfile).await.map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
            let _ = tokio::fs::write(&cache, v.to_string()).await;
            Ok(Some(v))
        }
        _ => Ok(None),
    }
}

/// Session for the active launcher account: Microsoft (premium) or offline.
async fn session(app: &AppHandle) -> Result<(String, String, String, &'static str), String> {
    let state = app.state::<AppState>();
    let profile_id = state.with_data(|d| d.last_profile.clone()).ok_or_else(|| tr("Najpierw się zaloguj", "Sign in first"))?;
    let profile = state.with_data(|d| d.profiles.iter().find(|p| p.id == profile_id).cloned()).ok_or_else(|| tr("Nie znaleziono profilu", "Profile not found"))?;
    if profile.microsoft.is_some() {
        let (n, u, t) = crate::msauth::fresh_session(app, &profile_id).await?;
        Ok((n, u, t, "msa"))
    } else {
        let name: String = profile.username.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '_').take(16).collect();
        let name = if name.len() < 3 { "FocusPlayer".to_string() } else { name };
        Ok((name.clone(), offline_uuid(&name), "0".into(), "legacy"))
    }
}

async fn prepare_and_launch(app: AppHandle, inst: Instance, join: Option<String>) -> Result<(), String> {
    let state = app.state::<AppState>();
    let settings = state.settings();
    let ls = state.with_data(|d| d.launcher.clone());
    let version = inst.mc_version.clone();
    let ctx = Ctx { app: app.clone(), inst: inst.clone() };

    ctx.stage(tr("Logowanie do konta…", "Signing in…"), 0, 0);
    let (player, uuid, token, user_type) = session(&app).await?;

    let root = mc_root();
    let instance = instances::instance_dir(&inst.id);
    for d in ["mods", "shaderpacks", "resourcepacks", "config", "logs", "screenshots", "saves"] {
        tokio::fs::create_dir_all(instance.join(d)).await.map_err(|e| e.to_string())?;
    }
    let client = client()?;

    // 1) Version metadata
    ctx.stage(tr("Pobieram dane wersji…", "Fetching version metadata…"), 0, 0);
    let manifest = get_json("https://piston-meta.mojang.com/mc/game/version_manifest_v2.json").await?;
    let vurl = manifest["versions"].as_array().and_then(|a| a.iter().find(|x| x["id"] == version.as_str())).and_then(|x| x["url"].as_str()).ok_or_else(|| tr("Nieznana wersja Minecrafta", "Unknown Minecraft version"))?.to_string();
    let vjson = get_json(&vurl).await?;
    let vdir = root.join("versions").join(&version);
    tokio::fs::create_dir_all(&vdir).await.map_err(|e| e.to_string())?;
    let _ = tokio::fs::write(vdir.join(format!("{version}.json")), vjson.to_string()).await;

    // 2) Java
    let java_major = vjson.pointer("/javaVersion/majorVersion").and_then(|v| v.as_u64()).unwrap_or(17) as u32;
    let java = match inst.java_path.as_ref().filter(|p| !p.is_empty() && Path::new(p).exists()) {
        Some(p) => PathBuf::from(p),
        None => {
            ctx.stage(format!("Java {java_major}…"), 0, 0);
            crate::java::ensure_java(&app, java_major).await?
        }
    };
    let javaw = java.with_file_name("javaw.exe");
    let java_exec = if javaw.exists() { javaw } else { java.clone() };

    // 3) Mod loader
    let child = loader_profile(&ctx, &java).await?;

    // 4) Libraries (vanilla, then loader — loader wins on conflicts)
    let lib_dir = root.join("libraries");
    let mut libs: Vec<Lib> = vec![];
    add_libs(&mut libs, vjson.get("libraries"), &lib_dir, "https://libraries.minecraft.net/");
    if let Some(c) = &child {
        let base = match inst.loader.as_str() {
            "quilt" => "https://maven.quiltmc.org/repository/release/",
            "forge" => "https://maven.minecraftforge.net/",
            "neoforge" => "https://maven.neoforged.net/releases/",
            _ => "https://maven.fabricmc.net/",
        };
        add_libs(&mut libs, c.get("libraries"), &lib_dir, base);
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
        let label = label.clone();
        let ctx = &ctx;
        async move {
            let r = fetch(&client, &url, &path, size).await;
            let n = counter.fetch_add(1, Ordering::SeqCst) as u64 + 1;
            if n % 40 == 0 || n == total {
                ctx.stage(label, n, total);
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

    // 8) Managed content: Focus Client, performance pack, shaders, resource packs
    let fabricish = inst.loader == "fabric" || inst.loader == "quilt";
    let mods_dir = instance.join("mods");
    let mut mod_names = vec![];
    let mut shader_files: Vec<(String, String)> = vec![];
    let mut packs: Vec<(String, String, bool)> = vec![];
    let focus_mod = fabricish && inst.focus_client && FOCUS_CLIENT_VERSIONS.contains(&version.as_str()) && FOCUS_CLIENT_JAR.len() > 1024;
    let focus_path = mods_dir.join("focus-client.jar");
    if focus_mod {
        tokio::fs::write(&focus_path, FOCUS_CLIENT_JAR).await.map_err(|e| e.to_string())?;
        mod_names.push("Focus Client".to_string());
    } else if focus_path.exists() {
        let _ = tokio::fs::remove_file(&focus_path).await;
    }
    let mut wanted: Vec<(&str, &str)> = vec![];
    if fabricish && (inst.perf_pack || focus_mod) {
        wanted.push(PERF_MODS[0]);
    }
    if fabricish && inst.perf_pack {
        wanted.extend(&PERF_MODS[1..]);
    }
    if !wanted.is_empty() {
        ctx.stage(tr("Instaluję mody Focus…", "Installing Focus mods…"), 0, 0);
        let loader: &str = if inst.loader == "quilt" { "quilt" } else { "fabric" };
        for (slug, title) in wanted {
            let r = match install_modrinth(&client, slug, &[loader], Some(&version), &mods_dir).await {
                Ok(f) => Ok(f),
                Err(_) if loader == "quilt" => install_modrinth(&client, slug, &["fabric"], Some(&version), &mods_dir).await,
                Err(e) => Err(e),
            };
            match r {
                Ok(file) => {
                    // Remove outdated copies of this managed mod.
                    let prefix = match slug {
                        "sodium" => "sodium-",
                        "iris" => "iris-",
                        _ => "fabric-api-",
                    };
                    if let Ok(mut rd) = tokio::fs::read_dir(&mods_dir).await {
                        while let Ok(Some(e)) = rd.next_entry().await {
                            let n = e.file_name().to_string_lossy().to_string();
                            if n.to_lowercase().starts_with(prefix) && n != file && n.ends_with(".jar") {
                                let _ = tokio::fs::remove_file(e.path()).await;
                            }
                        }
                    }
                    mod_names.push(title.to_string());
                }
                Err(e) => push_log(&app, format!("⚠ {title}: {e}"), "warn").await,
            }
        }
        if inst.perf_pack && mod_names.iter().any(|m| m == "Iris") {
            ctx.stage(tr("Pobieram shaderpacki…", "Downloading shaderpacks…"), 0, SHADERS.len() as u64);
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
    if inst.perf_pack {
        ctx.stage(tr("Pobieram paczki tekstur…", "Downloading resource packs…"), 0, RESOURCE_PACKS.len() as u64);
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
        packs = futures_util::future::join_all(jobs).await.into_iter().flatten().collect();
    }

    // Focus game-settings preset: applied once, merged into options.txt.
    let options = instance.join("options.txt");
    let marker = instance.join(format!(".focus-preset-{OPTIONS_PRESET}"));
    if inst.apply_preset && !marker.exists() {
        let lang = if crate::is_pl() { "pl_pl" } else { "en_us" };
        let perf = settings.performance_mode;
        let enabled: Vec<String> = packs.iter().filter(|p| p.2).map(|p| format!("\"file/{}\"", p.1)).collect();
        let mut rp = vec!["\"vanilla\"".to_string()];
        if fabricish {
            rp.push("\"fabric\"".to_string());
        }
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
    features.insert("is_quick_play_multiplayer", quick_play && join.is_some());
    features.insert("has_quick_plays_support", false);
    let width = inst.width.or(ls.width).unwrap_or(1280);
    let height = inst.height.or(ls.height).unwrap_or(720);
    features.insert("has_custom_resolution", true);

    let version_name = child.as_ref().and_then(|f| f["id"].as_str()).unwrap_or(&version).to_string();
    // Forge/NeoForge expect the game jar under the child version's name.
    let game_jar = if matches!(inst.loader.as_str(), "forge" | "neoforge") && version_name != version {
        let p = root.join("versions").join(&version_name).join(format!("{version_name}.jar"));
        if !p.exists() {
            let _ = tokio::fs::copy(&client_jar, &p).await;
        }
        p
    } else {
        client_jar.clone()
    };
    let sep = ";";
    let mut cp: Vec<String> = libs.iter().filter(|l| !l.extract && l.path.exists()).map(|l| l.path.to_string_lossy().to_string()).collect();
    cp.push(game_jar.to_string_lossy().to_string());
    let classpath = cp.join(sep);
    let main_class = child.as_ref().and_then(|f| f["mainClass"].as_str()).or(vjson["mainClass"].as_str()).ok_or("no main class")?.to_string();

    let mut vars: HashMap<&str, String> = HashMap::new();
    vars.insert("auth_player_name", player.clone());
    vars.insert("version_name", version_name.clone());
    vars.insert("game_directory", instance.to_string_lossy().to_string());
    vars.insert("assets_root", assets_dir.to_string_lossy().to_string());
    vars.insert("game_assets", assets_dir.to_string_lossy().to_string());
    vars.insert("assets_index_name", asset_id);
    vars.insert("auth_uuid", uuid.clone());
    vars.insert("auth_access_token", token.clone());
    vars.insert("auth_session", format!("token:{token}:{uuid}"));
    vars.insert("clientid", String::new());
    vars.insert("auth_xuid", "0".into());
    vars.insert("user_type", user_type.into());
    vars.insert("version_type", "Focus".into());
    vars.insert("natives_directory", natives.to_string_lossy().to_string());
    vars.insert("launcher_name", "Focus".into());
    vars.insert("launcher_version", env!("CARGO_PKG_VERSION").into());
    vars.insert("classpath", classpath);
    vars.insert("classpath_separator", sep.into());
    vars.insert("library_directory", lib_dir.to_string_lossy().to_string());
    vars.insert("user_properties", "{}".into());
    vars.insert("resolution_width", width.to_string());
    vars.insert("resolution_height", height.to_string());
    vars.insert("quickPlayMultiplayer", join.clone().unwrap_or_default());
    let subst = |s: &str| {
        let mut out = s.to_string();
        for (k, v) in &vars {
            out = out.replace(&format!("${{{k}}}"), v);
        }
        out
    };

    let ram = inst.ram_mb.unwrap_or(settings.client_ram_mb).max(1024);
    let mut args: Vec<String> = vec![format!("-Xmx{ram}M"), "-Xms512M".into(), "-XX:+UseG1GC".into(), "-XX:MaxGCPauseMillis=50".into(), "-XX:+UnlockExperimentalVMOptions".into()];
    args.extend(ls.jvm_args.split_whitespace().map(String::from));
    args.extend(inst.jvm_args.split_whitespace().map(String::from));
    // Local launcher API for the Focus Client mod (accounts, console, skins).
    if let Some((port, tok)) = crate::client_api::endpoint() {
        args.push(format!("-Dfocus.api.port={port}"));
        args.push(format!("-Dfocus.api.token={tok}"));
    }
    args.push(format!("-Dfocus.instance={}", inst.name.replace(' ', "_")));
    let mut jvm = collect_args(vjson.pointer("/arguments/jvm"), &features);
    if jvm.is_empty() {
        jvm = vec!["-Djava.library.path=${natives_directory}".into(), "-cp".into(), "${classpath}".into()];
    }
    if let Some(f) = &child {
        // Loader JVM args go before -cp.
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
    if let Some(f) = &child {
        game.extend(collect_args(f.pointer("/arguments/game"), &features));
        if let Some(legacy) = f["minecraftArguments"].as_str() {
            game = legacy.split_whitespace().map(String::from).collect();
        }
    }
    let mut game: Vec<String> = game.iter().map(|a| subst(a)).collect();
    if !game.iter().any(|a| a == "--width") {
        game.extend(["--width".into(), width.to_string(), "--height".into(), height.to_string()]);
    }
    if inst.fullscreen.unwrap_or(ls.fullscreen) {
        game.push("--fullscreen".into());
    }
    if let Some(j) = &join {
        if !quick_play {
            let (h, p) = j.rsplit_once(':').unwrap_or((j.as_str(), "25565"));
            game.extend(["--server".to_string(), h.to_string(), "--port".to_string(), p.to_string()]);
        }
    }
    args.extend(game);

    // 10) Launch
    ctx.stage(tr("Uruchamiam Minecrafta…", "Launching Minecraft…"), 0, 0);
    let mut cmd = tokio::process::Command::new(&java_exec);
    cmd.args(&args).current_dir(&instance).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);
    let mut child_proc = cmd.spawn().map_err(|e| tr(&format!("Nie udało się uruchomić gry: {e}"), &format!("Failed to start the game: {e}")))?;
    let pid = child_proc.id();
    {
        let mut rt = state.client.lock().await;
        rt.pid = pid;
        rt.version = Some(version.clone());
        rt.instance = Some(inst.id.clone());
        rt.started = Some(chrono::Utc::now().timestamp());
        rt.outbox.clear();
        rt.mod_connected = false;
        rt.logs.clear();
    }
    let shaders: Vec<String> = shader_files.iter().map(|(t, _)| t.clone()).collect();
    let running = ClientState {
        state: "running".into(),
        version: Some(version.clone()),
        instance: Some(inst.id.clone()),
        instance_name: Some(inst.name.clone()),
        loader: Some(inst.loader.clone()),
        mods: mod_names.clone(),
        shaders,
        packs: packs.iter().map(|p| p.0.clone()).collect(),
        ..Default::default()
    };
    emit(&app, running.clone());
    push_log(&app, tr(&format!("🎮 {} ({version}, {}) uruchomiony dla {player}", inst.name, inst.loader), &format!("🎮 {} ({version}, {}) launched for {player}", inst.name, inst.loader)), "focus").await;
    let _ = instances::touch_played(&app, &inst.id, 0);

    if ls.after_launch == "minimize" {
        if let Some(w) = app.get_webview_window("main") {
            let _ = w.minimize();
        }
    }

    // Console: stream stdout/stderr, detect when the game window is ready.
    let ready = Arc::new(std::sync::atomic::AtomicBool::new(false));
    let file_log = Arc::new(tokio::sync::Mutex::new(tokio::fs::File::create(instance.join("logs").join("focus-launcher.log")).await.ok()));
    for (stream, is_err) in [(child_proc.stdout.take().map(|s| Box::new(s) as Box<dyn tokio::io::AsyncRead + Unpin + Send>), false), (child_proc.stderr.take().map(|s| Box::new(s) as Box<dyn tokio::io::AsyncRead + Unpin + Send>), true)] {
        let Some(stream) = stream else { continue };
        let (app, ready, running, file_log) = (app.clone(), ready.clone(), running.clone(), file_log.clone());
        tauri::async_runtime::spawn(async move {
            let mut reader = BufReader::new(stream);
            let mut buf = Vec::new();
            while let Some(line) = crate::server_process::read_line_lossy(&mut reader, &mut buf).await {
                if let Some(f) = file_log.lock().await.as_mut() {
                    use tokio::io::AsyncWriteExt;
                    let _ = f.write_all(format!("{line}\n").as_bytes()).await;
                }
                let level = classify(&line, is_err);
                if !ready.load(Ordering::SeqCst) && (line.contains("Sound engine started") || line.contains("Created: 1024x") || line.contains("[Focus] ready") || line.contains("Created: 2048x")) {
                    ready.store(true, Ordering::SeqCst);
                    emit(&app, ClientState { ready: true, ..running.clone() });
                }
                push_log(&app, line, level).await;
            }
        });
    }
    // Fallback: never keep the loading screen forever.
    {
        let (app, ready, running) = (app.clone(), ready.clone(), running.clone());
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(std::time::Duration::from_secs(75)).await;
            if !ready.swap(true, Ordering::SeqCst) && app.state::<AppState>().client.lock().await.pid == pid {
                emit(&app, ClientState { ready: true, ..running });
            }
        });
    }

    let app2 = app.clone();
    let inst_id = inst.id.clone();
    tauri::async_runtime::spawn(async move {
        let status = child_proc.wait().await;
        let code = status.ok().and_then(|s| s.code()).unwrap_or(0);
        let state = app2.state::<AppState>();
        let mut rt = state.client.lock().await;
        let played = rt.started.map(|s| (chrono::Utc::now().timestamp() - s).max(0) as u64).unwrap_or(0);
        rt.pid = None;
        rt.busy = false;
        rt.mod_connected = false;
        let _ = instances::touch_played(&app2, &inst_id, played);
        let error = if code != 0 && code != 1 && code != -1 {
            Some(tr(&format!("Gra zakończyła się z kodem {code} — zobacz zakładkę Konsola"), &format!("Game exited with code {code} — see the Console tab")))
        } else {
            None
        };
        emit(&app2, ClientState { state: "idle".into(), version: rt.version.clone(), instance: rt.instance.clone(), error, ..Default::default() });
        drop(rt);
        if app2.state::<AppState>().with_data(|d| d.launcher.after_launch == "minimize") {
            if let Some(w) = app2.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }
    });
    Ok(())
}

fn classify(line: &str, is_err: bool) -> &'static str {
    if line.contains("[CHAT]") {
        "chat"
    } else if line.contains("/ERROR]") || line.contains("/FATAL]") || line.starts_with("Exception") || line.starts_with("\tat ") || line.starts_with("Caused by") {
        "error"
    } else if line.contains("/WARN]") || (is_err && !line.contains("/INFO]")) {
        "warn"
    } else if line.contains("[Focus") {
        "focus"
    } else {
        "info"
    }
}

pub async fn push_log(app: &AppHandle, line: String, level: &str) {
    let entry = McLog { ts: chrono::Utc::now().timestamp_millis(), line, level: level.into() };
    {
        let state = app.state::<AppState>();
        let mut rt = state.client.lock().await;
        if rt.logs.len() >= LOG_CAP {
            rt.logs.pop_front();
        }
        rt.logs.push_back(entry.clone());
    }
    let _ = app.emit("mc-log", entry);
}

async fn launch(app: AppHandle, inst: Instance, join: Option<String>) -> Result<(), String> {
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
    let r = prepare_and_launch(app.clone(), inst.clone(), join).await;
    if let Err(e) = &r {
        let mut rt = state.client.lock().await;
        rt.busy = false;
        emit(&app, ClientState { state: "idle".into(), instance: Some(inst.id.clone()), error: Some(e.clone()), ..Default::default() });
    }
    r
}

/// Quick Play from a server page: auto-managed Fabric instance "Focus <version>" that joins the server.
#[tauri::command]
pub async fn launch_minecraft(app: AppHandle, server: String) -> Result<(), String> {
    let state = app.state::<AppState>();
    let meta = state.server_meta(&server).ok_or_else(|| tr("Nieznany serwer", "Unknown server"))?;
    let inst = instances::quick_instance(&app, &meta.mc_version)?;
    launch(app, inst, Some(format!("localhost:{}", meta.port))).await
}

#[tauri::command]
pub async fn launch_instance(app: AppHandle, id: String, join: Option<String>) -> Result<(), String> {
    let inst = instances::get(&app, &id)?;
    launch(app, inst, join.filter(|j| !j.trim().is_empty())).await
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
        instance: rt.instance.clone(),
        ready: rt.pid.is_some(),
        ..Default::default()
    })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConsoleInfo {
    logs: Vec<McLog>,
    mod_connected: bool,
    running: bool,
}

#[tauri::command]
pub async fn mc_console(state: State<'_, AppState>) -> Result<ConsoleInfo, String> {
    let rt = state.client.lock().await;
    Ok(ConsoleInfo { logs: rt.logs.iter().cloned().collect(), mod_connected: rt.mod_connected, running: rt.pid.is_some() })
}

/// Sends a chat message / command to the running game (needs the Focus Client mod).
#[tauri::command]
pub async fn mc_send(app: AppHandle, text: String) -> Result<(), String> {
    let text = text.trim().to_string();
    if text.is_empty() {
        return Ok(());
    }
    let state = app.state::<AppState>();
    let mut rt = state.client.lock().await;
    if rt.pid.is_none() {
        return Err(tr("Minecraft nie jest uruchomiony", "Minecraft is not running"));
    }
    if !rt.mod_connected {
        return Err(tr("Wysyłanie na czat wymaga moda Focus Client (instancja Fabric 1.21.11)", "Sending chat needs the Focus Client mod (Fabric 1.21.11 instance)"));
    }
    rt.outbox.push(text.clone());
    drop(rt);
    push_log(&app, format!("» {text}"), "focus").await;
    Ok(())
}

#[tauri::command]
pub async fn mc_clear_console(state: State<'_, AppState>) -> Result<(), String> {
    state.client.lock().await.logs.clear();
    Ok(())
}
