//! Desktop Dynamic Island: a small always-on-top, frameless, transparent window pinned to the
//! top-centre of the primary monitor. Visible only while the main window is minimized / hidden
//! in the tray and something is playing on Spotify.

use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, WebviewUrl, WebviewWindowBuilder};

const LABEL: &str = "island";
const COMPACT: (f64, f64) = (250.0, 46.0);
const EXPANDED: (f64, f64) = (400.0, 140.0);
const TOP: f64 = 8.0;

static MAIN_AWAY: AtomicBool = AtomicBool::new(false);
static HAS_CONTENT: AtomicBool = AtomicBool::new(false);
static EXPANDED_NOW: AtomicBool = AtomicBool::new(false);

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("index.html?island=1".into()))
        .title("Focus Island")
        .transparent(true)
        .decorations(false)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .maximizable(false)
        .minimizable(false)
        .focused(false)
        .focusable(false)
        .visible(false)
        .inner_size(COMPACT.0, COMPACT.1)
        .build()?;
    place(app);
    Ok(())
}

/// Size the window and pin it so its horizontal centre is the monitor's centre — the pill never
/// drifts, it only grows downward / sideways symmetrically.
fn place(app: &AppHandle) {
    let Some(w) = app.get_webview_window(LABEL) else { return };
    let (lw, lh) = if EXPANDED_NOW.load(Ordering::SeqCst) { EXPANDED } else { COMPACT };
    let mon = w.primary_monitor().ok().flatten().or_else(|| w.current_monitor().ok().flatten());
    let Some(mon) = mon else { return };
    let scale = mon.scale_factor();
    let (mx, my) = (mon.position().x as f64, mon.position().y as f64);
    let mw = mon.size().width as f64;
    let x = mx + (mw - lw * scale) / 2.0;
    let y = my + TOP * scale;
    let _ = w.set_size(LogicalSize::new(lw, lh));
    let _ = w.set_position(PhysicalPosition::new(x.round() as i32, y.round() as i32));
}

fn update(app: &AppHandle) {
    let Some(w) = app.get_webview_window(LABEL) else { return };
    let want = MAIN_AWAY.load(Ordering::SeqCst) && HAS_CONTENT.load(Ordering::SeqCst);
    let shown = w.is_visible().unwrap_or(false);
    if want && !shown {
        EXPANDED_NOW.store(false, Ordering::SeqCst);
        place(app);
        let _ = w.show();
        let _ = w.set_always_on_top(true);
        let _ = w.emit_to(LABEL, "island-shown", ());
    } else if !want && shown {
        let _ = w.hide();
    }
}

/// Called from the main window's event hook.
pub fn set_main_away(app: &AppHandle, away: bool) {
    if MAIN_AWAY.swap(away, Ordering::SeqCst) != away {
        update(app);
    }
}

#[tauri::command]
pub fn island_content(app: AppHandle, has: bool) {
    if HAS_CONTENT.swap(has, Ordering::SeqCst) != has {
        update(&app);
    }
}

#[tauri::command]
pub fn island_resize(app: AppHandle, expanded: bool) {
    EXPANDED_NOW.store(expanded, Ordering::SeqCst);
    place(&app);
}

#[tauri::command]
pub fn island_open_main(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
        let _ = w.emit("open-music", ());
    }
    set_main_away(&app, false);
}
