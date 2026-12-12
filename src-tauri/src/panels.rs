//! Web panels mounted inside hub windows: Discord's web app, the built-in
//! browser, and the real Steam and GOG stores. Each is a separate native
//! webview that Rust keeps over a box the React UI reserves.
//!
//! Every hub window gets its own copy of a panel (label `p-<kind>-<window>`),
//! so a screen popped out to a second monitor works on its own.
//!
//! Safety: panels load remote sites. Tauri refuses IPC from remote origins
//! unless a capability allows it, and ours only grant the hub UI webviews
//! (capabilities/main.json lists `webviews`, not `windows`), so no panel can
//! call any hub command.

use serde::Serialize;
use tauri::webview::{NewWindowResponse, PageLoadEvent};
use tauri::{
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, Rect, Url, WebviewBuilder,
    WebviewUrl, Window,
};
use tauri_plugin_opener::OpenerExt;

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Kind {
    Discord,
    Browser,
    Steam,
    Gog,
    Itch,
    Spotify,
    AppleMusic,
    YtMusic,
    Bandcamp,
    SoundCloud,
    /// Community pages: Steam friends & chat, CurseForge, IsThereAnyDeal.
    Community,
}

impl Kind {
    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "discord" => Some(Self::Discord),
            "browser" => Some(Self::Browser),
            "steam" => Some(Self::Steam),
            "gog" => Some(Self::Gog),
            "itch" => Some(Self::Itch),
            "spotify" => Some(Self::Spotify),
            "applemusic" => Some(Self::AppleMusic),
            "ytmusic" => Some(Self::YtMusic),
            "bandcamp" => Some(Self::Bandcamp),
            "soundcloud" => Some(Self::SoundCloud),
            "community" => Some(Self::Community),
            _ => None,
        }
    }
    fn name(self) -> &'static str {
        match self {
            Self::Discord => "discord",
            Self::Browser => "browser",
            Self::Steam => "steam",
            Self::Gog => "gog",
            Self::Itch => "itch",
            Self::Spotify => "spotify",
            Self::AppleMusic => "applemusic",
            Self::YtMusic => "ytmusic",
            Self::Bandcamp => "bandcamp",
            Self::SoundCloud => "soundcloud",
            Self::Community => "community",
        }
    }
    pub fn home(self) -> &'static str {
        match self {
            Self::Discord => "https://discord.com/app",
            Self::Browser => "https://duckduckgo.com/",
            Self::Steam => "https://store.steampowered.com/",
            Self::Gog => "https://www.gog.com/",
            Self::Itch => "https://itch.io/",
            Self::Spotify => "https://open.spotify.com/",
            Self::AppleMusic => "https://music.apple.com/",
            Self::YtMusic => "https://music.youtube.com/",
            Self::Bandcamp => "https://bandcamp.com/",
            Self::SoundCloud => "https://soundcloud.com/",
            Self::Community => "https://steamcommunity.com/chat",
        }
    }
}

#[derive(Serialize, Clone)]
struct OpenEvent {
    window: String,
    url: String,
}

/// Web links from Discord open in the hub's own Browser tab (in the same hub window).
/// Anything that isn't a web page (discord://, steam://, mailto:) goes to the OS.
fn open_inside(app: &AppHandle, window: &str, url: &Url) {
    if matches!(url.scheme(), "https" | "http") {
        let _ = app.emit(
            "hub:open",
            OpenEvent {
                window: window.to_string(),
                url: url.to_string(),
            },
        );
    } else {
        open_outside(app, url);
    }
}

pub fn label(kind: Kind, window: &str) -> String {
    format!("p-{}-{}", kind.name(), window)
}

pub fn discord_host_ok(url: &Url) -> bool {
    url.scheme() == "https"
        && url.host_str().is_some_and(|h| {
            [
                "discord.com",
                "discordapp.com",
                "discord.gg",
                "discord.new",
                "discordapp.net",
                "discord.media",
                "hcaptcha.com",
            ]
            .iter()
            .any(|d| h == *d || h.ends_with(&format!(".{d}")))
        })
}

/// Web pages only: no file://, no custom app schemes (steam:// is handed to the OS).
pub fn web_url_ok(url: &Url) -> bool {
    matches!(url.scheme(), "https" | "http" | "about" | "blob" | "data")
}

/// Turn what someone typed in the address bar into a URL (adds https://, or searches).
pub fn parse_address(input: &str) -> Option<Url> {
    let t = input.trim();
    if t.is_empty() {
        return None;
    }
    if let Ok(u) = Url::parse(t) {
        if matches!(u.scheme(), "https" | "http") {
            return Some(u);
        }
    }
    if !t.contains(' ') && t.contains('.') {
        if let Ok(u) = Url::parse(&format!("https://{t}")) {
            return Some(u);
        }
    }
    let mut u = Url::parse("https://duckduckgo.com/").ok()?;
    u.query_pairs_mut().append_pair("q", t);
    Some(u)
}

fn open_outside(app: &AppHandle, url: &Url) {
    if matches!(url.scheme(), "https" | "http" | "steam") {
        let _ = app.opener().open_url(url.as_str(), None::<&str>);
    }
}

/// Steam's web chat shows game invites as browser notifications. In the Community
/// panel those are caught and handed to the hub (through a pretend pop-up the hub
/// refuses, so the page never gets any way to call into the hub itself).
const INVITE_HOST: &str = "requiem-hub.invalid";
const INVITE_SCRIPT: &str = r#"(() => {
  if (location.hostname !== "steamcommunity.com") return;
  class Note extends EventTarget {
    constructor(title, o) {
      super();
      const body = (o && o.body) || "";
      if (/invit/i.test(title + " " + body))
        window.open("https://requiem-hub.invalid/?t=" + encodeURIComponent(String(title).slice(0, 120)) + "&b=" + encodeURIComponent(String(body).slice(0, 200)), "_blank");
    }
    close() {}
  }
  Note.permission = "granted";
  Note.requestPermission = (cb) => { cb && cb("granted"); return Promise.resolve("granted"); };
  window.Notification = Note;
})();"#;

#[derive(Serialize, Clone)]
struct Invite {
    title: String,
    body: String,
}

fn invite(app: &AppHandle, u: &Url) {
    let get = |k: &str, max: usize| -> String {
        let v = u
            .query_pairs()
            .find(|(n, _)| n == k)
            .map(|(_, v)| v.into_owned());
        v.unwrap_or_default().chars().take(max).collect()
    };
    let _ = app.emit(
        "steam:invite",
        Invite {
            title: get("t", 120),
            body: get("b", 200),
        },
    );
}

#[derive(Serialize, Clone)]
struct UrlEvent {
    label: String,
    url: String,
}

fn build(
    app: &AppHandle,
    window: &Window,
    kind: Kind,
    pos: LogicalPosition<f64>,
    size: LogicalSize<f64>,
) -> tauri::Result<tauri::Webview> {
    let lbl = label(kind, window.label());
    let url: Url = kind.home().parse().expect("valid home url");
    let (nav_app, win_app, load_app) = (app.clone(), app.clone(), app.clone());
    let win_label = lbl.clone();
    let (nav_window, new_window) = (window.label().to_string(), window.label().to_string());
    let builder =
        crate::portable::with_data_dir(WebviewBuilder::new(&lbl, WebviewUrl::External(url)))
            .on_navigation(move |u| {
                // steam:// links (Install, Play) go to the Steam app.
                if u.scheme() == "steam" {
                    open_outside(&nav_app, u);
                    return false;
                }
                match kind {
                    Kind::Discord => {
                        let ok = discord_host_ok(u) || matches!(u.scheme(), "about" | "blob");
                        if !ok {
                            open_inside(&nav_app, &nav_window, u); // links posted in chat
                        }
                        ok
                    }
                    _ => web_url_ok(u),
                }
            })
            .on_new_window(move |u, _features| {
                if kind == Kind::Community && u.host_str() == Some(INVITE_HOST) {
                    invite(&win_app, &u);
                    return NewWindowResponse::Deny;
                }
                match kind {
                    // "Open in new tab" stays in the same panel.
                    Kind::Browser
                    | Kind::Steam
                    | Kind::Gog
                    | Kind::Itch
                    | Kind::Spotify
                    | Kind::AppleMusic
                    | Kind::YtMusic
                    | Kind::Bandcamp
                    | Kind::SoundCloud
                    | Kind::Community
                        if web_url_ok(&u) =>
                    {
                        if let Some(w) = win_app.get_webview(&win_label) {
                            let _ = w.navigate(u);
                        }
                    }
                    _ => open_inside(&win_app, &new_window, &u),
                }
                NewWindowResponse::Deny
            })
            .on_page_load(move |w, payload| {
                if matches!(
                    payload.event(),
                    PageLoadEvent::Finished | PageLoadEvent::Started
                ) {
                    let _ = load_app.emit(
                        "panel:url",
                        UrlEvent {
                            label: w.label().to_string(),
                            url: payload.url().to_string(),
                        },
                    );
                }
            });
    let builder = if kind == Kind::Community {
        builder.initialization_script(INVITE_SCRIPT)
    } else {
        builder
    };
    // The built-in browser runs in its own profile so it can load the ad and
    // tracker blockers (Windows only) without the hub's own window ever seeing them.
    #[cfg(windows)]
    let builder = if kind == Kind::Browser {
        match app.try_state::<crate::Hub>().map(|h| h.app_data.clone()) {
            Some(data) => {
                let b = builder
                    .data_directory(crate::browserext::profile_dir(&data))
                    .browser_extensions_enabled(true);
                match crate::browserext::panel_dir(&data) {
                    Some(ext) => b.extensions_path(ext),
                    None => b,
                }
            }
            None => builder,
        }
    } else {
        builder
    };
    window.add_child(builder, pos, size)
}

/// Close every copy of a panel so it is rebuilt (with fresh settings) next time it's shown.
pub fn rebuild(app: &AppHandle, kind: Kind) {
    let prefix = format!("p-{}-", kind.name());
    for (lbl, v) in app.webviews() {
        if lbl.starts_with(&prefix) {
            let _ = v.close();
        }
    }
}

/// Show a panel at a rectangle (CSS px, relative to the window's content), creating it the first time.
pub fn show(
    app: &AppHandle,
    window: &Window,
    kind: Kind,
    x: f64,
    y: f64,
    w: f64,
    h: f64,
) -> tauri::Result<()> {
    let pos = LogicalPosition::new(x, y);
    let size = LogicalSize::new(w.max(1.0), h.max(1.0));
    match app.get_webview(&label(kind, window.label())) {
        Some(v) => {
            v.set_bounds(Rect {
                position: pos.into(),
                size: size.into(),
            })?;
            v.show()
        }
        None => build(app, window, kind, pos, size).map(|_| ()),
    }
}

pub fn hide(app: &AppHandle, window: &Window, kind: Kind) -> tauri::Result<()> {
    match app.get_webview(&label(kind, window.label())) {
        Some(v) => v.hide(),
        None => Ok(()),
    }
}

pub fn get(app: &AppHandle, window: &Window, kind: Kind) -> Option<tauri::Webview> {
    app.get_webview(&label(kind, window.label()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn discord_panel_only_allows_discord() {
        let ok = |u: &str| discord_host_ok(&u.parse().unwrap());
        assert!(ok("https://discord.com/app"));
        assert!(ok("https://cdn.discordapp.com/x.png"));
        assert!(!ok("https://evil-discord.com/"));
        assert!(!ok("http://discord.com/"));
        assert!(!ok("https://example.com/"));
    }

    #[test]
    fn address_bar() {
        assert_eq!(
            parse_address("gog.com").unwrap().as_str(),
            "https://gog.com/"
        );
        assert_eq!(
            parse_address("https://x.org/a").unwrap().as_str(),
            "https://x.org/a"
        );
        assert!(parse_address("rimworld mods")
            .unwrap()
            .as_str()
            .starts_with("https://duckduckgo.com/?q=rimworld+mods"));
        assert!(parse_address("file:///etc/passwd")
            .unwrap()
            .as_str()
            .starts_with("https://duckduckgo.com/"));
        assert!(parse_address("  ").is_none());
        assert!(!web_url_ok(&"file:///etc/passwd".parse().unwrap()));
    }

    #[test]
    fn labels_are_per_window() {
        assert_eq!(label(Kind::Steam, "main"), "p-steam-main");
        assert_ne!(label(Kind::Discord, "main"), label(Kind::Discord, "hub-2"));
    }
}
