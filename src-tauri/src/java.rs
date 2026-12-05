//! Java discovery + automatic provisioning of Eclipse Temurin (Adoptium) runtimes.

use crate::engines::{download_file, emit_error};
use crate::{focus_root, no_window_std, tr};
use serde::Serialize;
use std::path::{Path, PathBuf};
use tauri::AppHandle;

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct JavaInstall {
    pub path: String,
    pub version: String,
    pub major: u32,
}

pub fn runtime_dir() -> PathBuf {
    focus_root().join("runtime")
}

pub fn java_version(path: &Path) -> Option<(String, u32)> {
    let out = no_window_std(&mut std::process::Command::new(path)).arg("-version").output().ok()?;
    let text = String::from_utf8_lossy(&out.stderr).to_string() + &String::from_utf8_lossy(&out.stdout);
    let first = text.lines().next()?.to_string();
    let re = regex::Regex::new(r#"version "([^"]+)""#).ok()?;
    let v = re.captures(&first).map(|c| c[1].to_string()).unwrap_or_else(|| first.clone());
    let major = if let Some(rest) = v.strip_prefix("1.") { rest.split('.').next()?.parse().ok()? } else { v.split(|c: char| !c.is_ascii_digit()).next()?.parse().ok()? };
    Some((first.trim().to_string(), major))
}

fn find_java_exe(dir: &Path) -> Option<PathBuf> {
    let direct = dir.join("bin").join("java.exe");
    if direct.exists() {
        return Some(direct);
    }
    for e in std::fs::read_dir(dir).ok()?.flatten() {
        let p = e.path().join("bin").join("java.exe");
        if p.exists() {
            return Some(p);
        }
    }
    None
}

pub fn scan_java_blocking() -> Vec<JavaInstall> {
    let mut candidates: Vec<PathBuf> = vec![];
    // Runtimes Focus downloaded itself
    if let Ok(rd) = std::fs::read_dir(runtime_dir()) {
        for e in rd.flatten() {
            if let Some(p) = find_java_exe(&e.path()) {
                candidates.push(p);
            }
        }
    }
    if let Ok(out) = no_window_std(&mut std::process::Command::new("where")).arg("java").output() {
        for l in String::from_utf8_lossy(&out.stdout).lines() {
            candidates.push(PathBuf::from(l.trim()));
        }
    }
    if let Ok(home) = std::env::var("JAVA_HOME") {
        candidates.push(PathBuf::from(home).join("bin").join("java.exe"));
    }
    for key in [r"HKLM\SOFTWARE\JavaSoft", r"HKLM\SOFTWARE\Eclipse Adoptium", r"HKLM\SOFTWARE\Eclipse Foundation", r"HKLM\SOFTWARE\Azul Systems", r"HKLM\SOFTWARE\Microsoft\JDK"] {
        if let Ok(out) = no_window_std(&mut std::process::Command::new("reg")).args(["query", key, "/s"]).output() {
            for l in String::from_utf8_lossy(&out.stdout).lines() {
                let l = l.trim();
                if l.starts_with("JavaHome") || l.starts_with("Path") || l.starts_with("InstallationPath") {
                    if let Some(idx) = l.find("REG_SZ") {
                        candidates.push(PathBuf::from(l[idx + 6..].trim()).join("bin").join("java.exe"));
                    }
                }
            }
        }
    }
    let roots = [std::env::var("ProgramFiles").unwrap_or_else(|_| r"C:\Program Files".into()), std::env::var("ProgramFiles(x86)").unwrap_or_else(|_| r"C:\Program Files (x86)".into())];
    for root in roots {
        for vendor in ["Java", "Eclipse Adoptium", "Eclipse Foundation", "AdoptOpenJDK", "Microsoft", "Zulu", "BellSoft", "Amazon Corretto", "Semeru", "GraalVM"] {
            if let Ok(rd) = std::fs::read_dir(Path::new(&root).join(vendor)) {
                for e in rd.flatten() {
                    candidates.push(e.path().join("bin").join("java.exe"));
                }
            }
        }
    }
    if let Some(home) = dirs::home_dir() {
        for sub in [".jdks", ".gradle/jdks"] {
            if let Ok(rd) = std::fs::read_dir(home.join(sub)) {
                for e in rd.flatten() {
                    candidates.push(e.path().join("bin").join("java.exe"));
                }
            }
        }
    }
    let mut seen = std::collections::HashSet::new();
    let mut out = vec![];
    for c in candidates {
        if !c.exists() {
            continue;
        }
        let key = c.canonicalize().unwrap_or(c.clone()).to_string_lossy().to_lowercase();
        if !seen.insert(key) {
            continue;
        }
        if let Some((version, major)) = java_version(&c) {
            out.push(JavaInstall { path: c.to_string_lossy().to_string(), version, major });
        }
    }
    out.sort_by(|a, b| b.major.cmp(&a.major));
    out
}

/// Java major version a Minecraft release needs (used for servers).
pub fn required_java_for(mc: &str) -> u32 {
    let nums: Vec<u32> = mc.split(|c: char| !c.is_ascii_digit()).filter_map(|x| x.parse().ok()).collect();
    match nums.as_slice() {
        // Year-based versions (26.x+) need Java 25.
        [y, ..] if *y >= 26 => 25,
        [1, minor, patch, ..] if *minor == 20 && *patch >= 5 => 21,
        [1, minor, ..] if *minor >= 21 => 21,
        [1, minor, ..] if *minor >= 18 => 17,
        [1, 17, ..] => 17,
        _ => 8,
    }
}

/// Returns a java.exe matching `major`: Focus runtime → installed exact match → download Temurin JRE.
pub async fn ensure_java(app: &AppHandle, major: u32) -> Result<PathBuf, String> {
    let dir = runtime_dir().join(format!("java-{major}"));
    if let Some(p) = find_java_exe(&dir) {
        return Ok(p);
    }
    let installs = tokio::task::spawn_blocking(scan_java_blocking).await.unwrap_or_default();
    if let Some(j) = installs.iter().find(|j| j.major == major) {
        return Ok(PathBuf::from(&j.path));
    }
    // Download Eclipse Temurin JRE (zip) from Adoptium.
    let url = format!("https://api.adoptium.net/v3/binary/latest/{major}/ga/windows/x64/jre/hotspot/normal/eclipse");
    let zip_path = runtime_dir().join(format!("java-{major}.zip"));
    let id = format!("java:{major}");
    let label = format!("Java {major} (Temurin)");
    if let Err(e) = download_file(app, &url, &zip_path, &id, &label).await {
        // Fall back to any newer installed Java (works for modern MC versions).
        if major >= 17 {
            if let Some(j) = installs.iter().filter(|j| j.major >= major).min_by_key(|j| j.major) {
                return Ok(PathBuf::from(&j.path));
            }
        }
        emit_error(app, &id, &label, &e);
        return Err(tr(&format!("Nie udało się pobrać Javy {major}: {e}"), &format!("Could not download Java {major}: {e}")));
    }
    let target = dir.clone();
    let zp = zip_path.clone();
    tokio::task::spawn_blocking(move || -> Result<(), String> {
        let f = std::fs::File::open(&zp).map_err(|e| e.to_string())?;
        let mut archive = zip::ZipArchive::new(f).map_err(|e| e.to_string())?;
        for i in 0..archive.len() {
            let mut entry = archive.by_index(i).map_err(|e| e.to_string())?;
            let Some(rel) = entry.enclosed_name() else { continue };
            let out = target.join(rel);
            if entry.is_dir() {
                std::fs::create_dir_all(&out).map_err(|e| e.to_string())?;
            } else {
                if let Some(p) = out.parent() {
                    std::fs::create_dir_all(p).map_err(|e| e.to_string())?;
                }
                let mut w = std::fs::File::create(&out).map_err(|e| e.to_string())?;
                std::io::copy(&mut entry, &mut w).map_err(|e| e.to_string())?;
            }
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())??;
    let _ = tokio::fs::remove_file(&zip_path).await;
    find_java_exe(&dir).ok_or_else(|| tr("Pobrana Java jest uszkodzona", "Downloaded Java runtime is broken"))
}

#[tauri::command]
pub async fn scan_java() -> Vec<JavaInstall> {
    tokio::task::spawn_blocking(scan_java_blocking).await.unwrap_or_default()
}

#[tauri::command]
pub async fn check_java(path: String) -> Result<JavaInstall, String> {
    tokio::task::spawn_blocking(move || {
        let p = PathBuf::from(&path);
        java_version(&p).map(|(version, major)| JavaInstall { path, version, major }).ok_or_else(|| tr("To nie jest poprawny plik Javy", "Not a valid Java executable"))
    })
    .await
    .map_err(|e| e.to_string())?
}
