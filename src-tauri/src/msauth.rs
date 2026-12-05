//! Microsoft → Xbox Live → XSTS → Minecraft Services authentication for premium accounts.

use crate::engines::http;
use crate::{now_iso, random_string, tr, AppState, MsAccount, Profile, PublicProfile};
use serde_json::{json, Value};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Manager};

const CLIENT_ID: &str = "00000000402b5328";
const REDIRECT: &str = "https://login.live.com/oauth20_desktop.srf";
const SCOPE: &str = "service::user.auth.xboxlive.com::MBI_SSL";

fn auth_url() -> String {
    format!(
        "https://login.live.com/oauth20_authorize.srf?client_id={CLIENT_ID}&response_type=code&scope={}&redirect_uri={}&prompt=select_account",
        urlencode(SCOPE),
        urlencode(REDIRECT)
    )
}

fn urlencode(s: &str) -> String {
    s.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}

async fn post_json(url: &str, body: &Value) -> Result<(u16, Value), String> {
    let r = http()
        .post(url)
        .header("Accept", "application/json")
        .json(body)
        .send()
        .await
        .map_err(|e| format!("{}: {e}", tr("Błąd sieci", "Network error")))?;
    let status = r.status().as_u16();
    let v = r.json::<Value>().await.unwrap_or(Value::Null);
    Ok((status, v))
}

/// (ms access token, ms refresh token)
async fn live_token(params: &[(&str, &str)]) -> Result<(String, String), String> {
    let r = http()
        .post("https://login.live.com/oauth20_token.srf")
        .form(params)
        .send()
        .await
        .map_err(|e| format!("{}: {e}", tr("Błąd sieci", "Network error")))?;
    let v: Value = r.json().await.map_err(|e| e.to_string())?;
    let access = v["access_token"].as_str().ok_or_else(|| {
        tr(
            &format!("Logowanie Microsoft nie powiodło się: {}", v["error_description"].as_str().unwrap_or("?")),
            &format!("Microsoft sign-in failed: {}", v["error_description"].as_str().unwrap_or("?")),
        )
    })?;
    Ok((access.to_string(), v["refresh_token"].as_str().unwrap_or_default().to_string()))
}

/// Exchanges a Microsoft access token for a Minecraft profile + token.
async fn minecraft_from_ms(ms_access: &str) -> Result<(String, String, String, i64), String> {
    // Xbox Live
    let (_, xbl) = post_json(
        "https://user.auth.xboxlive.com/user/authenticate",
        &json!({ "Properties": { "AuthMethod": "RPS", "SiteName": "user.auth.xboxlive.com", "RpsTicket": ms_access }, "RelyingParty": "http://auth.xboxlive.com", "TokenType": "JWT" }),
    )
    .await?;
    let xbl_token = xbl["Token"].as_str().ok_or_else(|| tr("Błąd uwierzytelniania Xbox Live", "Xbox Live authentication failed"))?;
    let uhs = xbl.pointer("/DisplayClaims/xui/0/uhs").and_then(|v| v.as_str()).unwrap_or_default().to_string();

    // XSTS
    let (status, xsts) = post_json(
        "https://xsts.auth.xboxlive.com/xsts/authorize",
        &json!({ "Properties": { "SandboxId": "RETAIL", "UserTokens": [xbl_token] }, "RelyingParty": "rp://api.minecraftservices.com/", "TokenType": "JWT" }),
    )
    .await?;
    if status == 401 {
        let code = xsts["XErr"].as_u64().unwrap_or(0);
        return Err(match code {
            2148916233 => tr("To konto Microsoft nie ma profilu Xbox. Zaloguj się raz na minecraft.net, aby go utworzyć.", "This Microsoft account has no Xbox profile. Sign in once at minecraft.net to create one."),
            2148916235 => tr("Xbox Live jest niedostępny w Twoim kraju.", "Xbox Live is not available in your country."),
            2148916236 | 2148916237 => tr("To konto wymaga weryfikacji wieku na Xbox.com.", "This account needs adult verification on Xbox.com."),
            2148916238 => tr("Konto dziecka — musi zostać dodane do rodziny przez dorosłego.", "Child account — it must be added to a family by an adult."),
            _ => tr(&format!("Autoryzacja XSTS odrzucona ({code})"), &format!("XSTS authorization denied ({code})")),
        });
    }
    let xsts_token = xsts["Token"].as_str().ok_or_else(|| tr("Błąd autoryzacji XSTS", "XSTS authorization failed"))?;

    // Minecraft services
    let (_, mc) = post_json("https://api.minecraftservices.com/authentication/login_with_xbox", &json!({ "identityToken": format!("XBL3.0 x={uhs};{xsts_token}") })).await?;
    let mc_token = mc["access_token"].as_str().ok_or_else(|| tr("Logowanie do usług Minecraft nie powiodło się", "Minecraft services login failed"))?.to_string();
    let expires = chrono::Utc::now().timestamp() + mc["expires_in"].as_i64().unwrap_or(86_400);

    let r = http().get("https://api.minecraftservices.com/minecraft/profile").bearer_auth(&mc_token).send().await.map_err(|e| e.to_string())?;
    if r.status().as_u16() == 404 {
        return Err(tr("To konto nie posiada Minecraft: Java Edition.", "This account does not own Minecraft: Java Edition."));
    }
    let profile: Value = r.json().await.map_err(|e| e.to_string())?;
    let uuid = profile["id"].as_str().ok_or_else(|| tr("Nie udało się pobrać profilu Minecraft", "Could not fetch the Minecraft profile"))?.to_string();
    let name = profile["name"].as_str().unwrap_or("Player").to_string();
    Ok((uuid, name, mc_token, expires))
}

/// Opens a Microsoft sign-in window and resolves with the OAuth code.
async fn interactive_code(app: &AppHandle) -> Result<String, String> {
    let (tx, rx) = tokio::sync::oneshot::channel::<Result<String, String>>();
    let tx = Arc::new(Mutex::new(Some(tx)));

    let check = {
        let tx = tx.clone();
        move |url: &tauri::Url| -> bool {
            if !url.as_str().starts_with(REDIRECT) {
                return false;
            }
            let pairs: Vec<(String, String)> = url.query_pairs().map(|(k, v)| (k.to_string(), v.to_string())).collect();
            let code = pairs.iter().find(|(k, _)| k == "code").map(|(_, v)| v.clone());
            let err = pairs.iter().find(|(k, _)| k == "error_description" || k == "error").map(|(_, v)| v.clone());
            if code.is_some() || err.is_some() {
                if let Some(tx) = tx.lock().unwrap().take() {
                    let _ = tx.send(code.ok_or_else(|| err.unwrap_or_default()));
                }
                return true;
            }
            false
        }
    };
    let check_nav = check.clone();
    let check_load = check.clone();
    let label = format!("mslogin{}", random_string(6).to_lowercase());
    let url = tauri::Url::parse(&auth_url()).map_err(|e| e.to_string())?;
    let win = tauri::WebviewWindowBuilder::new(app, &label, tauri::WebviewUrl::External(url))
        .title(tr("Zaloguj się kontem Microsoft", "Sign in with Microsoft"))
        .inner_size(500.0, 680.0)
        .center()
        .resizable(false)
        .on_navigation(move |u| !check_nav(u))
        .on_page_load(move |_w, payload| {
            check_load(payload.url());
        })
        .build()
        .map_err(|e| e.to_string())?;
    {
        let tx = tx.clone();
        win.on_window_event(move |e| {
            if let tauri::WindowEvent::Destroyed = e {
                if let Some(tx) = tx.lock().unwrap().take() {
                    let _ = tx.send(Err(tr("Logowanie anulowane", "Sign-in cancelled")));
                }
            }
        });
    }
    let result = rx.await.map_err(|_| tr("Logowanie anulowane", "Sign-in cancelled"))?;
    let _ = win.close();
    result
}

fn upsert_profile(app: &AppHandle, uuid: String, name: String, refresh: String, token: String, expires: i64) -> Result<PublicProfile, String> {
    let state = app.state::<AppState>();
    state.mutate_data(|d| {
        let acc = MsAccount { uuid: uuid.clone(), refresh_token: refresh, access_token: token, expires_at: expires };
        let avatar = Some(format!("https://mc-heads.net/avatar/{uuid}/128"));
        let idx = d.profiles.iter().position(|p| p.microsoft.as_ref().map(|m| m.uuid == uuid).unwrap_or(false));
        let id = match idx {
            Some(i) => {
                let p = &mut d.profiles[i];
                p.username = name.clone();
                p.microsoft = Some(acc);
                p.avatar = avatar;
                p.remember = true;
                p.id.clone()
            }
            None => {
                let p = Profile {
                    id: random_string(12),
                    username: name.clone(),
                    password_hash: String::new(),
                    salt: String::new(),
                    avatar,
                    local_only: false,
                    remember: true,
                    microsoft: Some(acc),
                    created: now_iso(),
                };
                let id = p.id.clone();
                d.profiles.push(p);
                id
            }
        };
        d.last_profile = Some(id.clone());
        PublicProfile::from(d.profiles.iter().find(|p| p.id == id).unwrap())
    })
}

#[tauri::command]
pub async fn ms_login(app: AppHandle) -> Result<PublicProfile, String> {
    let code = interactive_code(&app).await?;
    let (ms_access, refresh) = live_token(&[("client_id", CLIENT_ID), ("code", &code), ("grant_type", "authorization_code"), ("redirect_uri", REDIRECT), ("scope", SCOPE)]).await?;
    let (uuid, name, token, expires) = minecraft_from_ms(&ms_access).await?;
    upsert_profile(&app, uuid, name, refresh, token, expires)
}

/// Returns (name, uuid, minecraft access token) for a premium profile, refreshing tokens if needed.
pub async fn fresh_session(app: &AppHandle, profile_id: &str) -> Result<(String, String, String), String> {
    let state = app.state::<AppState>();
    let profile = state.with_data(|d| d.profiles.iter().find(|p| p.id == profile_id).cloned()).ok_or_else(|| tr("Nie znaleziono profilu", "Profile not found"))?;
    let acc = profile.microsoft.clone().ok_or_else(|| tr("Do gry potrzebne jest konto Microsoft (Premium)", "A Microsoft (premium) account is required to play"))?;
    if acc.expires_at - 120 > chrono::Utc::now().timestamp() {
        return Ok((profile.username, acc.uuid, acc.access_token));
    }
    let (ms_access, refresh) = live_token(&[("client_id", CLIENT_ID), ("refresh_token", &acc.refresh_token), ("grant_type", "refresh_token"), ("redirect_uri", REDIRECT), ("scope", SCOPE)])
        .await
        .map_err(|e| tr(&format!("Sesja Microsoft wygasła — zaloguj się ponownie. ({e})"), &format!("Microsoft session expired — sign in again. ({e})")))?;
    let (uuid, name, token, expires) = minecraft_from_ms(&ms_access).await?;
    let refresh = if refresh.is_empty() { acc.refresh_token } else { refresh };
    upsert_profile(app, uuid.clone(), name.clone(), refresh, token.clone(), expires)?;
    Ok((name, uuid, token))
}
