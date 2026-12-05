//! "Własne pluginy" — plugins written for Focus, embedded in the app binary and switchable
//! per server: ON = `plugins/<file>.jar`, OFF = `plugins/<file>.jar.disabled`.

use crate::{focus_root, servers_dir, tr, AppState};
use serde::Serialize;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

pub struct CustomPlugin {
    pub id: &'static str,
    pub name: &'static str,
    pub file: &'static str,
    pub version: &'static str,
    pub target: &'static str,
    pub desc_pl: &'static str,
    pub desc_en: &'static str,
    pub features: &'static [&'static str],
    pub commands: &'static [&'static str],
    pub jar: &'static [u8],
    pub sources: &'static [(&'static str, &'static str)],
}

macro_rules! src {
    ($p:literal) => {
        ($p, include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/../plugins/BezrobocieZima/src/main/", $p)))
    };
}

pub const PLUGINS: &[CustomPlugin] = &[CustomPlugin {
    id: "bezrobocie-zima",
    name: "BezrobocieZima",
    file: "BezrobocieZima",
    version: "1.0.0",
    target: "Purpur / Paper 1.21.11",
    desc_pl: "Zasiłek na zimę: /zasilek raz na 24h z animowanym losowaniem w stylu skrzynek CS:GO, Karta MultiSport ważna 72h i Opuszczone Metro z bramkami.",
    desc_en: "Winter benefit: /zasilek once per 24h with a CS:GO-style case-opening roll, a 72h MultiSport card and the Abandoned Metro with gates.",
    features: &[
        "Animowane GUI 27 slotów, zwalnianie, dźwięki, blokada ESC",
        "5 tierów: Szary 45% · Niebieski 35% · Fioletowy 14% · Czerwony 4.5% · Złoty 1.5%",
        "Karta MultiSport w PersistentDataContainer — nie do podrobienia",
        "Bramki metra + wyrzucanie po wygaśnięciu karty",
        "NPC Urzędnik Pośredniaka (klik PPM = zasiłek)",
    ],
    commands: &[
        "/zasilek — odbierz zasiłek",
        "/zasilek info — szanse",
        "/zasilek npc | usunnpc — Urzędnik (admin)",
        "/zasilek karta [gracz] [h] — wydaj kartę (admin)",
        "/zasilek reset <gracz> — reset cooldownu (admin)",
        "/metro pos1 | pos2 | wyjscie | spawner | info | wyczysc (admin)",
    ],
    jar: include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"), "/resources/plugins/BezrobocieZima.jar")),
    sources: &[
        src!("resources/plugin.yml"),
        src!("resources/config.yml"),
        src!("java/pl/tonycertified/bezrobocie/BezrobocieZima.java"),
        src!("java/pl/tonycertified/bezrobocie/CardGuard.java"),
        src!("java/pl/tonycertified/bezrobocie/Cooldowns.java"),
        src!("java/pl/tonycertified/bezrobocie/Loot.java"),
        src!("java/pl/tonycertified/bezrobocie/MetroCommand.java"),
        src!("java/pl/tonycertified/bezrobocie/MetroZone.java"),
        src!("java/pl/tonycertified/bezrobocie/MultiSportCard.java"),
        src!("java/pl/tonycertified/bezrobocie/NpcListener.java"),
        src!("java/pl/tonycertified/bezrobocie/RollGui.java"),
        src!("java/pl/tonycertified/bezrobocie/Text.java"),
        src!("java/pl/tonycertified/bezrobocie/Tier.java"),
        src!("java/pl/tonycertified/bezrobocie/ZasilekCommand.java"),
    ],
}];

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ServerPluginState {
    pub server: String,
    /// "on" | "off" | "none"
    pub state: String,
    pub compatible: bool,
    pub running: bool,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct CustomPluginInfo {
    pub id: String,
    pub name: String,
    pub version: String,
    pub target: String,
    pub description: String,
    pub features: Vec<String>,
    pub commands: Vec<String>,
    pub size: usize,
    pub built: bool,
    pub servers: Vec<ServerPluginState>,
}

fn find(id: &str) -> Result<&'static CustomPlugin, String> {
    PLUGINS.iter().find(|p| p.id == id).ok_or_else(|| tr("Nieznany plugin", "Unknown plugin"))
}

fn paths(server: &str, p: &CustomPlugin) -> (PathBuf, PathBuf) {
    let dir = servers_dir().join(server).join("plugins");
    (dir.join(format!("{}.jar", p.file)), dir.join(format!("{}.jar.disabled", p.file)))
}

fn state_of(server: &str, p: &CustomPlugin) -> &'static str {
    let (on, off) = paths(server, p);
    if on.exists() {
        "on"
    } else if off.exists() {
        "off"
    } else {
        "none"
    }
}

/// Plugins only run on Bukkit-family engines.
pub fn engine_supports_plugins(engine: &str) -> bool {
    matches!(engine, "paper" | "purpur")
}

fn running(app: &AppHandle, server: &str) -> bool {
    crate::server_process::server_status(app.state::<AppState>(), server.to_string()).status != "OFFLINE"
}

pub fn info_for(app: &AppHandle, p: &CustomPlugin, only_server: Option<&str>) -> CustomPluginInfo {
    let state = app.state::<AppState>();
    let servers = state.with_data(|d| d.servers.clone());
    CustomPluginInfo {
        id: p.id.into(),
        name: p.name.into(),
        version: p.version.into(),
        target: p.target.into(),
        description: tr(p.desc_pl, p.desc_en),
        features: p.features.iter().map(|s| s.to_string()).collect(),
        commands: p.commands.iter().map(|s| s.to_string()).collect(),
        size: p.jar.len(),
        built: !p.jar.is_empty(),
        servers: servers
            .iter()
            .filter(|s| only_server.map(|o| o == s.name).unwrap_or(true))
            .map(|s| ServerPluginState {
                server: s.name.clone(),
                state: state_of(&s.name, p).into(),
                compatible: engine_supports_plugins(&s.engine),
                running: running(app, &s.name),
            })
            .collect(),
    }
}

#[tauri::command]
pub fn custom_plugins_list(app: AppHandle) -> Vec<CustomPluginInfo> {
    PLUGINS.iter().map(|p| info_for(&app, p, None)).collect()
}

/// Turns a custom plugin ON/OFF for one server. ON always (re)writes the bundled jar so
/// servers get the newest build; OFF renames it to `.jar.disabled`.
pub fn set_enabled(app: &AppHandle, server: &str, id: &str, enabled: bool) -> Result<String, String> {
    let p = find(id)?;
    let meta = app.state::<AppState>().server_meta(server).ok_or_else(|| tr("Nieznany serwer", "Unknown server"))?;
    if !engine_supports_plugins(&meta.engine) {
        return Err(tr("Ten silnik nie obsługuje pluginów — użyj Paper albo Purpur", "This engine has no plugin support — use Paper or Purpur"));
    }
    let (on, off) = paths(server, p);
    if enabled {
        if p.jar.is_empty() {
            return Err(tr("Plugin nie został zbudowany w tej wersji Focus", "This plugin was not built into this Focus build"));
        }
        std::fs::create_dir_all(on.parent().unwrap()).map_err(|e| e.to_string())?;
        std::fs::write(&on, p.jar).map_err(|e| e.to_string())?;
        let _ = std::fs::remove_file(&off);
    } else if on.exists() {
        let _ = std::fs::remove_file(&off);
        std::fs::rename(&on, &off).map_err(|e| e.to_string())?;
    }
    let msg = if enabled { tr("włączony", "enabled") } else { tr("wyłączony", "disabled") };
    crate::server_process::system_log(app, server, format!("{} {msg}", p.name));
    Ok(state_of(server, p).into())
}

#[tauri::command]
pub fn custom_plugin_set(app: AppHandle, server: String, id: String, enabled: bool) -> Result<String, String> {
    set_enabled(&app, &server, &id, enabled)
}

/// Writes the plugin's source code to Documents/Focus/custom-plugins/<name>/ and returns the folder.
#[tauri::command]
pub fn custom_plugin_export_source(id: String) -> Result<String, String> {
    let p = find(&id)?;
    let root = focus_root().join("custom-plugins").join(p.name);
    for (rel, content) in p.sources {
        let path = root.join("src").join("main").join(rel);
        std::fs::create_dir_all(path.parent().unwrap()).map_err(|e| e.to_string())?;
        std::fs::write(&path, content).map_err(|e| e.to_string())?;
    }
    if !p.jar.is_empty() {
        std::fs::write(root.join(format!("{}.jar", p.file)), p.jar).map_err(|e| e.to_string())?;
    }
    Ok(root.to_string_lossy().to_string())
}
