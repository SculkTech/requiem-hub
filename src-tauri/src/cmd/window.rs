//! Mounted web panels (Discord, browser, stores), fullscreen and pop-out screens.

use crate::*;

// ---------- mounted panels (Discord, browser, Steam, GOG), fullscreen, split ----------

pub(crate) fn kind_of(name: &str) -> CmdResult<panels::Kind> {
    panels::Kind::parse(name).ok_or_else(|| err("NOT_FOUND", "Unknown panel"))
}

/// Place a panel over the rectangle the calling window's UI reserved for it (CSS pixels).
#[tauri::command]
pub(crate) async fn panel_show(
    app: AppHandle,
    window: tauri::Window,
    name: String,
    x: f64,
    y: f64,
    w: f64,
    h: f64,
) -> CmdResult<()> {
    panels::show(&app, &window, kind_of(&name)?, x, y, w, h).map_err(|e| err("IO", e.to_string()))
}

#[tauri::command]
pub(crate) async fn panel_hide(
    app: AppHandle,
    window: tauri::Window,
    name: String,
) -> CmdResult<()> {
    panels::hide(&app, &window, kind_of(&name)?).map_err(|e| err("IO", e.to_string()))
}

/// Address bar: go to a URL or search for the text. "home" goes to the panel's start page.
#[tauri::command]
pub(crate) fn panel_go(
    app: AppHandle,
    window: tauri::Window,
    name: String,
    address: String,
) -> CmdResult<String> {
    let kind = kind_of(&name)?;
    let url = if address == "home" {
        kind.home().parse().ok()
    } else {
        panels::parse_address(&address)
    }
    .ok_or_else(|| err("UNSUPPORTED", "Type an address or something to search for."))?;
    let v = panels::get(&app, &window, kind)
        .ok_or_else(|| err("NOT_FOUND", "That panel isn't open yet"))?;
    v.navigate(url.clone())
        .map_err(|e| err("IO", e.to_string()))?;
    Ok(url.to_string())
}

/// Back / forward / reload.
#[tauri::command]
pub(crate) fn panel_nav(
    app: AppHandle,
    window: tauri::Window,
    name: String,
    action: String,
) -> CmdResult<()> {
    let v = panels::get(&app, &window, kind_of(&name)?)
        .ok_or_else(|| err("NOT_FOUND", "That panel isn't open yet"))?;
    let js = match action.as_str() {
        "back" => "history.back()",
        "forward" => "history.forward()",
        "reload" => "location.reload()",
        _ => return Err(err("UNSUPPORTED", "Unknown action")),
    };
    v.eval(js).map_err(|e| err("IO", e.to_string()))
}

/// Toggle (or set) fullscreen for the calling window. Returns the new state.
#[tauri::command]
pub(crate) fn window_fullscreen(window: tauri::Window, on: Option<bool>) -> CmdResult<bool> {
    let next = on.unwrap_or(!window.is_fullscreen().unwrap_or(false));
    window
        .set_fullscreen(next)
        .map_err(|e| err("IO", e.to_string()))?;
    Ok(next)
}

pub(crate) const SPLIT_TABS: [&str; 11] = [
    "stats",
    "gallery",
    "library",
    "market",
    "mods",
    "music",
    "tools",
    "browser",
    "community",
    "settings",
    "discord",
];

/// Pop a screen out into its own hub window (for a second monitor).
#[tauri::command]
pub(crate) async fn window_split(app: AppHandle, tab: String) -> CmdResult<()> {
    if !SPLIT_TABS.contains(&tab.as_str()) {
        return Err(err("UNSUPPORTED", "Unknown screen"));
    }
    let n = (2..100)
        .find(|n| app.get_window(&format!("hub-{n}")).is_none())
        .ok_or_else(|| err("IO", "Too many windows"))?;
    let title = format!("Requiem Hub · {}", tab[..1].to_uppercase() + &tab[1..]);
    let window = tauri::window::WindowBuilder::new(&app, format!("hub-{n}"))
        .title(title)
        .inner_size(1100.0, 760.0)
        .min_inner_size(640.0, 480.0)
        .background_color(tauri::window::Color(13, 10, 20, 255))
        .build()
        .map_err(|e| err("IO", e.to_string()))?;
    let size = window
        .inner_size()
        .and_then(|s| Ok(s.to_logical::<f64>(window.scale_factor()?)))
        .map_err(|e| err("IO", e.to_string()))?;
    window
        .add_child(
            tauri::WebviewBuilder::new(
                format!("ui-{n}"),
                tauri::WebviewUrl::App(format!("index.html?solo={tab}").into()),
            )
            .auto_resize()
            .disable_drag_drop_handler(),
            tauri::LogicalPosition::new(0.0, 0.0),
            size,
        )
        .map(|_| ())
        .map_err(|e| err("IO", e.to_string()))
}
