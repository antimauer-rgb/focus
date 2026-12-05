//! Server engine discovery + installation (Paper, Purpur, Folia, Fabric, Vanilla).

use crate::{now_iso, sanitize_server_name, server_path, AppState, ServerMeta, USER_AGENT};
use futures_util::StreamExt;
use serde::Serialize;
use serde_json::Value;
use std::path::Path;
use std::time::Instant;
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::AsyncWriteExt;

pub fn http() -> reqwest::Client {
    reqwest::Client::builder()
        .user_agent(USER_AGENT)
        .connect_timeout(std::time::Duration::from_secs(15))
        .build()
        .expect("http client")
}

async fn get_json(url: &str) -> Result<Value, String> {
    let r = http().get(url).send().await.map_err(|e| format!("{}: {e}", crate::tr("Błąd sieci", "Network error")))?;
    if !r.status().is_success() {
        return Err(format!("{} → HTTP {}", url, r.status()));
    }
    r.json::<Value>().await.map_err(|e| e.to_string())
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    pub id: String,
    pub label: String,
    pub downloaded: u64,
    pub total: u64,
    pub percent: f64,
    pub speed: f64,
    pub done: bool,
    pub error: Option<String>,
}

/// Streams `url` into `dest`, emitting `download-progress` events.
pub async fn download_file(app: &AppHandle, url: &str, dest: &Path, id: &str, label: &str) -> Result<u64, String> {
    let resp = http().get(url).send().await.map_err(|e| format!("{}: {e}", crate::tr("Pobieranie nie powiodło się", "Download failed")))?;
    if !resp.status().is_success() {
        return Err(format!("{}: HTTP {}", crate::tr("Pobieranie nie powiodło się", "Download failed"), resp.status()));
    }
    let total = resp.content_length().unwrap_or(0);
    if let Some(parent) = dest.parent() {
        tokio::fs::create_dir_all(parent).await.map_err(|e| e.to_string())?;
    }
    let tmp = dest.with_extension("part");
    let mut file = tokio::fs::File::create(&tmp).await.map_err(|e| e.to_string())?;
    let mut stream = resp.bytes_stream();
    let mut downloaded = 0u64;
    let start = Instant::now();
    let mut last_emit = Instant::now();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|e| e.to_string())?;
        file.write_all(&chunk).await.map_err(|e| e.to_string())?;
        downloaded += chunk.len() as u64;
        if last_emit.elapsed().as_millis() > 80 {
            last_emit = Instant::now();
            let secs = start.elapsed().as_secs_f64().max(0.001);
            let _ = app.emit(
                "download-progress",
                Progress {
                    id: id.into(),
                    label: label.into(),
                    downloaded,
                    total,
                    percent: if total > 0 { downloaded as f64 / total as f64 * 100.0 } else { 0.0 },
                    speed: downloaded as f64 / secs,
                    done: false,
                    error: None,
                },
            );
        }
    }
    file.flush().await.map_err(|e| e.to_string())?;
    drop(file);
    tokio::fs::rename(&tmp, dest).await.map_err(|e| e.to_string())?;
    let secs = start.elapsed().as_secs_f64().max(0.001);
    let _ = app.emit(
        "download-progress",
        Progress { id: id.into(), label: label.into(), downloaded, total: total.max(downloaded), percent: 100.0, speed: downloaded as f64 / secs, done: true, error: None },
    );
    Ok(downloaded)
}

pub fn emit_error(app: &AppHandle, id: &str, label: &str, err: &str) {
    let _ = app.emit(
        "download-progress",
        Progress { id: id.into(), label: label.into(), downloaded: 0, total: 0, percent: 0.0, speed: 0.0, done: true, error: Some(err.into()) },
    );
}

fn is_release(v: &str) -> bool {
    !v.contains('-') && !v.contains("pre") && !v.contains("rc") && !v.contains('w')
}

/// Sorts semver-ish Minecraft versions newest first.
fn sort_versions(v: &mut Vec<String>) {
    v.sort_by(|a, b| {
        let pa: Vec<u32> = a.split(|c: char| !c.is_ascii_digit()).filter_map(|x| x.parse().ok()).collect();
        let pb: Vec<u32> = b.split(|c: char| !c.is_ascii_digit()).filter_map(|x| x.parse().ok()).collect();
        pb.cmp(&pa)
    });
    v.dedup();
}

/// PaperMC projects (paper/folia). Uses the Fill v3 API with a fallback to the legacy v2 API.
async fn papermc_versions(project: &str) -> Result<Vec<String>, String> {
    if let Ok(v) = get_json(&format!("https://fill.papermc.io/v3/projects/{project}")).await {
        if let Some(map) = v.get("versions").and_then(|x| x.as_object()) {
            let mut out: Vec<String> = map.values().filter_map(|arr| arr.as_array()).flatten().filter_map(|x| x.as_str().map(String::from)).filter(|s| is_release(s)).collect();
            sort_versions(&mut out);
            if !out.is_empty() {
                return Ok(out);
            }
        }
    }
    let v = get_json(&format!("https://api.papermc.io/v2/projects/{project}")).await?;
    let mut out: Vec<String> = v["versions"].as_array().ok_or("bad response")?.iter().filter_map(|x| x.as_str().map(String::from)).filter(|s| is_release(s)).collect();
    sort_versions(&mut out);
    Ok(out)
}

async fn papermc_download(project: &str, version: &str) -> Result<(String, String), String> {
    if let Ok(v) = get_json(&format!("https://fill.papermc.io/v3/projects/{project}/versions/{version}/builds/latest")).await {
        if let Some(url) = v.pointer("/downloads/server:default/url").and_then(|x| x.as_str()) {
            let build = v.get("id").map(|x| x.to_string()).unwrap_or_default();
            return Ok((url.to_string(), build));
        }
    }
    let builds = get_json(&format!("https://api.papermc.io/v2/projects/{project}/versions/{version}/builds")).await?;
    let last = builds["builds"].as_array().and_then(|a| a.last()).ok_or_else(|| crate::tr("Brak buildów dla tej wersji", "No builds found for this version"))?;
    let build = last["build"].as_u64().ok_or("bad build")?;
    let file = last.pointer("/downloads/application/name").and_then(|x| x.as_str()).ok_or("bad build download")?;
    Ok((format!("https://api.papermc.io/v2/projects/{project}/versions/{version}/builds/{build}/downloads/{file}"), build.to_string()))
}

#[tauri::command]
pub async fn engine_versions(engine: String) -> Result<Vec<String>, String> {
    match engine.as_str() {
        "paper" | "folia" => papermc_versions(&engine).await,
        "purpur" => {
            let v = get_json("https://api.purpurmc.org/v2/purpur").await?;
            let mut out: Vec<String> = v["versions"].as_array().ok_or("bad response")?.iter().filter_map(|x| x.as_str().map(String::from)).collect();
            sort_versions(&mut out);
            Ok(out)
        }
        "fabric" => {
            let v = get_json("https://meta.fabricmc.net/v2/versions/game").await?;
            Ok(v.as_array().ok_or("bad response")?.iter().filter(|x| x["stable"].as_bool().unwrap_or(false)).filter_map(|x| x["version"].as_str().map(String::from)).collect())
        }
        "vanilla" => {
            let v = get_json("https://piston-meta.mojang.com/mc/game/version_manifest_v2.json").await?;
            Ok(v["versions"].as_array().ok_or("bad response")?.iter().filter(|x| x["type"] == "release").filter_map(|x| x["id"].as_str().map(String::from)).collect())
        }
        _ => Err(crate::tr("Nieznany silnik", "Unknown engine")),
    }
}

/// Returns (download url, build label, jar filename).
async fn resolve_download(engine: &str, version: &str) -> Result<(String, String, String), String> {
    match engine {
        "paper" | "folia" => {
            let (url, build) = papermc_download(engine, version).await?;
            Ok((url, build, format!("{engine}.jar")))
        }
        "purpur" => {
            let v = get_json(&format!("https://api.purpurmc.org/v2/purpur/{version}")).await?;
            let build = v.pointer("/builds/latest").and_then(|x| x.as_str()).unwrap_or("latest").to_string();
            Ok((format!("https://api.purpurmc.org/v2/purpur/{version}/latest/download"), build, "purpur.jar".into()))
        }
        "fabric" => {
            let loaders = get_json(&format!("https://meta.fabricmc.net/v2/versions/loader/{version}")).await?;
            let loader = loaders
                .as_array()
                .and_then(|a| a.iter().find(|x| x.pointer("/loader/stable").and_then(|s| s.as_bool()).unwrap_or(false)).or(a.first()))
                .and_then(|x| x.pointer("/loader/version").and_then(|s| s.as_str()))
                .ok_or_else(|| crate::tr("Brak Fabric Loadera dla tej wersji", "No Fabric loader for this version"))?
                .to_string();
            let installers = get_json("https://meta.fabricmc.net/v2/versions/installer").await?;
            let installer = installers
                .as_array()
                .and_then(|a| a.iter().find(|x| x["stable"].as_bool().unwrap_or(false)).or(a.first()))
                .and_then(|x| x["version"].as_str())
                .ok_or_else(|| crate::tr("Brak instalatora Fabric", "No Fabric installer"))?
                .to_string();
            Ok((format!("https://meta.fabricmc.net/v2/versions/loader/{version}/{loader}/{installer}/server/jar"), format!("loader {loader}"), "fabric-server-launch.jar".into()))
        }
        "vanilla" => {
            let manifest = get_json("https://piston-meta.mojang.com/mc/game/version_manifest_v2.json").await?;
            let url = manifest["versions"].as_array().and_then(|a| a.iter().find(|x| x["id"] == version)).and_then(|x| x["url"].as_str()).ok_or_else(|| crate::tr("Nieznana wersja", "Unknown version"))?.to_string();
            let meta = get_json(&url).await?;
            let dl = meta.pointer("/downloads/server/url").and_then(|x| x.as_str()).ok_or_else(|| crate::tr("Ta wersja nie ma pliku serwera do pobrania", "This version has no server download"))?;
            Ok((dl.to_string(), "release".into(), "server.jar".into()))
        }
        _ => Err(crate::tr("Nieznany silnik", "Unknown engine")),
    }
}

fn next_free_port(app: &AppHandle) -> u16 {
    let used: Vec<u16> = app.state::<AppState>().with_data(|d| d.servers.iter().map(|s| s.port).collect());
    (25565..26000).find(|p| !used.contains(p)).unwrap_or(25565)
}

fn default_properties(name: &str, port: u16) -> String {
    format!(
        "# Minecraft server properties — generated by Focus\nmotd=\\u00a7d{name} \\u00a77\\u2022 \\u00a7bHosted with Focus\nserver-port={port}\nmax-players=20\ngamemode=survival\ndifficulty=normal\npvp=true\nonline-mode=true\nallow-flight=false\nwhite-list=false\nspawn-protection=16\nview-distance=10\nsimulation-distance=10\nenable-command-block=false\n"
    )
}

async fn install_into(app: &AppHandle, name: &str, engine: &str, version: &str) -> Result<(String, String), String> {
    let dir = server_path(name)?;
    tokio::fs::create_dir_all(&dir).await.map_err(|e| e.to_string())?;
    let id = format!("engine:{name}");
    let label = format!("{} {}", capitalize(engine), version);
    let (url, build, jar) = match resolve_download(engine, version).await {
        Ok(v) => v,
        Err(e) => {
            emit_error(app, &id, &label, &e);
            return Err(e);
        }
    };
    if let Err(e) = download_file(app, &url, &dir.join(&jar), &id, &label).await {
        emit_error(app, &id, &label, &e);
        return Err(e);
    }
    // Remove previous engine jars so only one launcher remains.
    for other in ["paper.jar", "purpur.jar", "folia.jar", "fabric-server-launch.jar", "server.jar"] {
        if other != jar {
            let _ = tokio::fs::remove_file(dir.join(other)).await;
        }
    }
    if app.state::<AppState>().settings().auto_eula {
        let _ = tokio::fs::write(dir.join("eula.txt"), "# Accepted via Focus (https://aka.ms/MinecraftEULA)\neula=true\n").await;
    }
    for sub in if engine == "fabric" { vec!["mods"] } else if engine == "vanilla" { vec![] } else { vec!["plugins"] } {
        let _ = tokio::fs::create_dir_all(dir.join(sub)).await;
    }
    Ok((jar, build))
}

fn capitalize(s: &str) -> String {
    let mut c = s.chars();
    c.next().map(|f| f.to_uppercase().collect::<String>() + c.as_str()).unwrap_or_default()
}

#[tauri::command]
pub async fn create_server(app: AppHandle, name: String, engine: String, version: String, ram_mb: Option<u32>) -> Result<ServerMeta, String> {
    let name = sanitize_server_name(&name)?;
    let state = app.state::<AppState>();
    if state.server_meta(&name).is_some() || server_path(&name)?.exists() {
        return Err(crate::tr("Serwer o tej nazwie już istnieje", "A server with that name already exists"));
    }
    let port = next_free_port(&app);
    let dir = server_path(&name)?;
    tokio::fs::create_dir_all(&dir).await.map_err(|e| e.to_string())?;
    let (jar, build) = match install_into(&app, &name, &engine, &version).await {
        Ok(v) => v,
        Err(e) => {
            let _ = tokio::fs::remove_dir_all(&dir).await;
            return Err(e);
        }
    };
    tokio::fs::write(dir.join("server.properties"), default_properties(&name, port)).await.map_err(|e| e.to_string())?;
    let meta = ServerMeta { name: name.clone(), engine, mc_version: version, build, jar, port, ram_mb, created: now_iso() };
    state.mutate_data(|d| {
        d.servers.push(meta.clone());
        d.active_server = Some(name.clone());
    })?;
    crate::tray::refresh(&app);
    Ok(meta)
}

#[tauri::command]
pub async fn install_engine(app: AppHandle, name: String, engine: String, version: String) -> Result<ServerMeta, String> {
    let state = app.state::<AppState>();
    if state.servers.lock().await.contains_key(&name) {
        return Err(crate::tr("Zatrzymaj serwer przed zmianą silnika", "Stop the server before switching engines"));
    }
    state.server_meta(&name).ok_or_else(|| crate::tr("Nieznany serwer", "Unknown server"))?;
    let (jar, build) = install_into(&app, &name, &engine, &version).await?;
    state.mutate_data(|d| {
        let s = d.servers.iter_mut().find(|s| s.name == name).unwrap();
        s.engine = engine;
        s.mc_version = version;
        s.jar = jar;
        s.build = build;
        s.clone()
    })
}
