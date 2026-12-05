//! Background Tokio scheduler: auto-restart, auto-backup, custom console commands.

use crate::{random_string, AppState, ScheduleRule};
use chrono::{Datelike, Local, Timelike};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State};

fn due(rule: &ScheduleRule, now: chrono::DateTime<Local>) -> bool {
    if !rule.enabled {
        return false;
    }
    let ts = now.timestamp();
    match rule.mode.as_str() {
        "interval" => {
            let every = (rule.interval_minutes.max(1) as i64) * 60;
            match rule.last_run {
                Some(last) => ts - last >= every,
                // First tick after creation only arms the timer.
                None => false,
            }
        }
        "daily" => {
            let Some((h, m)) = rule.time.split_once(':') else { return false };
            let (Ok(h), Ok(m)) = (h.parse::<u32>(), m.parse::<u32>()) else { return false };
            let weekday = now.weekday().num_days_from_monday() as u8;
            if !rule.days.is_empty() && !rule.days.contains(&weekday) {
                return false;
            }
            if now.hour() != h || now.minute() != m {
                return false;
            }
            // Don't fire twice in the same minute.
            rule.last_run.map(|l| ts - l > 90).unwrap_or(true)
        }
        _ => false,
    }
}

async fn execute(app: &AppHandle, rule: &ScheduleRule) {
    let label = match rule.kind.as_str() {
        "restart" => crate::tr("Zaplanowany restart", "Scheduled restart"),
        "backup" => crate::tr("Zaplanowana kopia", "Scheduled backup"),
        _ => crate::tr("Zaplanowana komenda", "Scheduled command"),
    };
    crate::server_process::system_log(app, &rule.server, format!("⏱ {label}"));
    let running = app.state::<AppState>().servers.lock().await.contains_key(&rule.server);
    let result = match rule.kind.as_str() {
        "restart" => {
            if running {
                let _ = crate::server_process::write_stdin(app, &rule.server, &crate::tr("say Restart serwera za 10 sekund…", "say Server restarting in 10 seconds…")).await;
                tokio::time::sleep(Duration::from_secs(10)).await;
                crate::server_process::restart(app, &rule.server).await
            } else {
                Ok(())
            }
        }
        "backup" => {
            if running {
                let _ = crate::server_process::write_stdin(app, &rule.server, &crate::tr("say Rozpoczynam kopię zapasową…", "say Backup starting…")).await;
            }
            crate::backups::run_backup(app, &rule.server).await.map(|_| ())
        }
        _ => {
            if running {
                crate::server_process::write_stdin(app, &rule.server, &rule.command).await
            } else {
                Ok(())
            }
        }
    };
    let _ = app.emit("schedule-fired", serde_json::json!({ "id": rule.id, "server": rule.server, "kind": rule.kind, "error": result.err() }));
}

pub fn spawn(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let mut tick = tokio::time::interval(Duration::from_secs(15));
        loop {
            tick.tick().await;
            let now = Local::now();
            let state = app.state::<AppState>();
            let rules: Vec<ScheduleRule> = state.with_data(|d| {
                let mut fire = vec![];
                for r in d.schedules.iter_mut() {
                    if r.mode == "interval" && r.enabled && r.last_run.is_none() {
                        r.last_run = Some(now.timestamp());
                    } else if due(r, now) {
                        r.last_run = Some(now.timestamp());
                        fire.push(r.clone());
                    }
                }
                let _ = d.save();
                fire
            });
            for r in rules {
                let app = app.clone();
                tauri::async_runtime::spawn(async move { execute(&app, &r).await });
            }
        }
    });
}

#[tauri::command(async)]
pub fn list_schedules(state: State<'_, AppState>, server: String) -> Vec<ScheduleRule> {
    state.with_data(|d| d.schedules.iter().filter(|s| s.server == server).cloned().collect())
}

#[tauri::command(async)]
pub fn save_schedule(state: State<'_, AppState>, mut rule: ScheduleRule) -> Result<ScheduleRule, String> {
    if !["restart", "backup", "command"].contains(&rule.kind.as_str()) || !["interval", "daily"].contains(&rule.mode.as_str()) {
        return Err(crate::tr("Nieprawidłowa reguła", "Invalid rule"));
    }
    if rule.kind == "command" && rule.command.trim().is_empty() {
        return Err(crate::tr("Wpisz komendę konsoli", "Enter a console command"));
    }
    if rule.mode == "interval" && rule.interval_minutes == 0 {
        return Err(crate::tr("Interwał musi wynosić co najmniej 1 minutę", "Interval must be at least 1 minute"));
    }
    if rule.mode == "daily" && rule.time.split_once(':').is_none() {
        return Err(crate::tr("Wybierz godzinę", "Pick a time"));
    }
    state.mutate_data(|d| {
        if rule.id.is_empty() {
            rule.id = random_string(10);
            rule.last_run = None;
            d.schedules.push(rule.clone());
        } else if let Some(r) = d.schedules.iter_mut().find(|r| r.id == rule.id) {
            let reset = r.mode != rule.mode || r.interval_minutes != rule.interval_minutes || (!r.enabled && rule.enabled);
            rule.last_run = if reset { None } else { r.last_run };
            *r = rule.clone();
        }
        rule
    })
}

#[tauri::command(async)]
pub fn delete_schedule(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.mutate_data(|d| d.schedules.retain(|r| r.id != id))
}
