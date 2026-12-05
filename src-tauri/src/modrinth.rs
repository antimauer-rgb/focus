//! Modrinth v2 marketplace: search + install compatible plugins/mods.

use crate::engines::{download_file, emit_error, http};
use crate::{server_path, AppState};
use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Manager, State};

const API: &str = "https://api.modrinth.com/v2";

/// (project_type, loaders, target folder) for an engine.
fn loader_profile(engine: &str) -> Option<(&'static str, Vec<&'static str>, &'static str)> {
    match engine {
        "paper" => Some(("plugin", vec!["paper", "spigot", "bukkit"], "plugins")),
        "purpur" => Some(("plugin", vec!["purpur", "paper", "spigot", "bukkit"], "plugins")),
        "folia" => Some(("plugin", vec!["folia"], "plugins")),
        "fabric" => Some(("mod", vec!["fabric"], "mods")),
        _ => None,
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Hit {
    project_id: String,
    slug: String,
    title: String,
    author: String,
    description: String,
    downloads: u64,
    icon_url: Option<String>,
    categories: Vec<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResult {
    hits: Vec<Hit>,
    total: u64,
    supported: bool,
    folder: String,
}

#[tauri::command]
pub async fn modrinth_search(state: State<'_, AppState>, server: String, query: String, category: Option<String>, offset: Option<u32>) -> Result<SearchResult, String> {
    let meta = state.server_meta(&server).ok_or_else(|| crate::tr("Najpierw wybierz serwer", "Select a server first"))?;
    let Some((ptype, loaders, folder)) = loader_profile(&meta.engine) else {
        return Ok(SearchResult { hits: vec![], total: 0, supported: false, folder: String::new() });
    };
    let mut facets: Vec<Vec<String>> = vec![
        vec![format!("project_type:{ptype}")],
        vec![format!("versions:{}", meta.mc_version)],
        loaders.iter().map(|l| format!("categories:{l}")).collect(),
    ];
    if ptype == "mod" {
        facets.push(vec!["server_side:required".into(), "server_side:optional".into()]);
    }
    if let Some(cat) = category.filter(|c| !c.is_empty()) {
        facets.push(vec![format!("categories:{cat}")]);
    }
    let facets_json = serde_json::to_string(&facets).unwrap();
    let off = offset.unwrap_or(0).to_string();
    let index = if query.trim().is_empty() { "downloads" } else { "relevance" };
    let resp = http()
        .get(format!("{API}/search"))
        .query(&[("query", query.as_str()), ("facets", facets_json.as_str()), ("limit", "30"), ("offset", off.as_str()), ("index", index)])
        .send()
        .await
        .map_err(|e| format!("{}: {e}", crate::tr("Modrinth nie odpowiada", "Modrinth unreachable")))?;
    if !resp.status().is_success() {
        return Err(format!("Modrinth → HTTP {}", resp.status()));
    }
    let v: Value = resp.json().await.map_err(|e| e.to_string())?;
    let hits = v["hits"]
        .as_array()
        .map(|a| {
            a.iter()
                .map(|h| Hit {
                    project_id: h["project_id"].as_str().unwrap_or_default().into(),
                    slug: h["slug"].as_str().unwrap_or_default().into(),
                    title: h["title"].as_str().unwrap_or_default().into(),
                    author: h["author"].as_str().unwrap_or_default().into(),
                    description: h["description"].as_str().unwrap_or_default().into(),
                    downloads: h["downloads"].as_u64().unwrap_or(0),
                    icon_url: h["icon_url"].as_str().filter(|s| !s.is_empty()).map(String::from),
                    categories: h["display_categories"].as_array().map(|c| c.iter().filter_map(|x| x.as_str().map(String::from)).collect()).unwrap_or_default(),
                })
                .collect()
        })
        .unwrap_or_default();
    Ok(SearchResult { hits, total: v["total_hits"].as_u64().unwrap_or(0), supported: true, folder: folder.into() })
}

#[tauri::command]
pub async fn modrinth_install(app: AppHandle, server: String, project_id: String) -> Result<String, String> {
    let state = app.state::<AppState>();
    let meta = state.server_meta(&server).ok_or_else(|| crate::tr("Nieznany serwer", "Unknown server"))?;
    let (_, loaders, folder) = loader_profile(&meta.engine).ok_or_else(|| crate::tr("Ten silnik nie obsługuje pluginów ani modów", "This engine does not support plugins or mods"))?;
    if !project_id.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Err(crate::tr("Nieprawidłowe ID projektu", "Invalid project id"));
    }
    let id = format!("modrinth:{project_id}");
    let loaders_json = serde_json::to_string(&loaders).unwrap();
    let versions_json = serde_json::to_string(&[&meta.mc_version]).unwrap();
    let resp = http()
        .get(format!("{API}/project/{project_id}/version"))
        .query(&[("loaders", loaders_json.as_str()), ("game_versions", versions_json.as_str())])
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let versions: Value = resp.json().await.map_err(|e| e.to_string())?;
    let version = versions
        .as_array()
        .and_then(|a| a.iter().find(|v| v["version_type"] == "release").or(a.first()))
        .ok_or_else(|| format!("{} {} {}", crate::tr("Brak wersji kompatybilnej z", "No version compatible with"), meta.engine, meta.mc_version))?;
    let files = version["files"].as_array().ok_or_else(|| crate::tr("Brak plików", "No files"))?;
    let file = files.iter().find(|f| f["primary"].as_bool().unwrap_or(false)).or(files.first()).ok_or_else(|| crate::tr("Brak plików", "No files"))?;
    let url = file["url"].as_str().ok_or("No url")?;
    let filename = file["filename"].as_str().ok_or_else(|| crate::tr("Brak nazwy pliku", "No filename"))?;
    let safe = std::path::Path::new(filename).file_name().ok_or_else(|| crate::tr("Zła nazwa pliku", "Bad filename"))?.to_string_lossy().to_string();
    let dest = server_path(&server)?.join(folder).join(&safe);
    if let Err(e) = download_file(&app, url, &dest, &id, &safe).await {
        emit_error(&app, &id, &safe, &e);
        return Err(e);
    }
    Ok(safe)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Installed {
    file: String,
    size: u64,
}

#[tauri::command(async)]
pub fn installed_addons(state: State<'_, AppState>, server: String) -> Result<Vec<Installed>, String> {
    let meta = state.server_meta(&server).ok_or_else(|| crate::tr("Nieznany serwer", "Unknown server"))?;
    let Some((_, _, folder)) = loader_profile(&meta.engine) else { return Ok(vec![]) };
    let dir = server_path(&server)?.join(folder);
    let mut out = vec![];
    if let Ok(rd) = std::fs::read_dir(dir) {
        for e in rd.flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            if name.ends_with(".jar") {
                out.push(Installed { file: name, size: e.metadata().map(|m| m.len()).unwrap_or(0) });
            }
        }
    }
    Ok(out)
}
