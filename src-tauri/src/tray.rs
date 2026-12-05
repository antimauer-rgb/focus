//! Windows system tray: Open Focus, Start/Stop active server, Quit.

use crate::AppState;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager};

const TRAY_ID: &str = "focus-tray";

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

fn active_label(app: &AppHandle) -> (String, bool) {
    let state = app.state::<AppState>();
    let active = state.with_data(|d| d.active_server.clone());
    match active {
        Some(name) => {
            let running = state.statuses.lock().unwrap().get(&name).map(|s| s.status != "OFFLINE").unwrap_or(false);
            (if running { format!("{} „{name}”", crate::tr("Zatrzymaj", "Stop")) } else { format!("{} „{name}”", crate::tr("Uruchom", "Start")) }, true)
        }
        None => (crate::tr("Uruchom / zatrzymaj aktywny serwer", "Start / Stop Active Server"), false),
    }
}

fn build_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let (label, enabled) = active_label(app);
    let open = MenuItem::with_id(app, "open", crate::tr("Otwórz Focus", "Open Focus"), true, None::<&str>)?;
    let toggle = MenuItem::with_id(app, "toggle", label, enabled, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", crate::tr("Zamknij Focus", "Quit Focus"), true, None::<&str>)?;
    Menu::with_items(app, &[&open, &PredefinedMenuItem::separator(app)?, &toggle, &PredefinedMenuItem::separator(app)?, &quit])
}

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    let icon = tauri::image::Image::from_bytes(include_bytes!("../icons/icon.ico"))?;
    TrayIconBuilder::with_id(TRAY_ID)
        .icon(icon)
        .tooltip("Focus")
        .menu(&build_menu(app)?)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open" => show_main(app),
            "toggle" => {
                let app = app.clone();
                tauri::async_runtime::spawn(async move {
                    let state = app.state::<AppState>();
                    let Some(name) = state.with_data(|d| d.active_server.clone()) else { return };
                    let running = state.servers.lock().await.contains_key(&name);
                    let r = if running { crate::server_process::stop(&app, &name).await } else { crate::server_process::start(&app, &name).await };
                    if let Err(e) = r {
                        let _ = app.emit("toast", serde_json::json!({ "kind": "error", "message": e }));
                    }
                });
            }
            "quit" => crate::quit_app(app),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                show_main(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

/// Rebuilds the tray menu so the Start/Stop label reflects the active server.
pub fn refresh(app: &AppHandle) {
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        if let Ok(menu) = build_menu(app) {
            let _ = tray.set_menu(Some(menu));
        }
    }
}
