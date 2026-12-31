//! config.toml: load, validate, save (spec §9).
//!
//! Rules:
//! - Missing file or missing keys -> safe defaults.
//! - Bad values -> fall back to the default for that section, never crash.
//! - Unknown keys the user added by hand are kept when we save.
//! - Writes are atomic: write a temp file, then rename over the real one.
//! - No secrets here, ever. API keys go to the OS keyring in later steps.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

pub const SCHEMA_VERSION: u32 = 1;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum BrowserMode {
    /// Browser panel inside the hub (system web engine).
    Builtin,
    External,
    Docked,
    Disabled,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(default)]
pub struct BrowserCfg {
    pub mode: BrowserMode,
    pub firefox_path: String,
    /// Your own browser's program, docked in the Browser tab ("Docked" mode).
    pub custom_path: String,
    pub profile_dir: String,
    pub apply_user_chrome: bool,
    pub close_with_hub: bool,
}
impl Default for BrowserCfg {
    fn default() -> Self {
        Self {
            mode: BrowserMode::Builtin,
            firefox_path: String::new(),
            custom_path: String::new(),
            profile_dir: String::new(),
            apply_user_chrome: true,
            close_with_hub: false,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(default)]
pub struct MarketCfg {
    pub enabled: bool,
    pub source: String,
    pub region: String,
    pub allow_direct_endpoints: bool,
    pub default_subview: String,
}
impl Default for MarketCfg {
    fn default() -> Self {
        Self {
            enabled: true,
            source: "itad".into(),
            region: "US".into(),
            allow_direct_endpoints: false,
            default_subview: "unified".into(),
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(default)]
pub struct DiscordCfg {
    /// Off = no Discord panel, button or "Playing ..." status at all.
    pub enabled: bool,
    pub drawer: bool,
    pub rich_presence: bool,
    pub show_game_name: bool,
    /// Your Discord application's id (public, not a secret) for "Playing ...".
    pub app_id: String,
}
/// The "Requiem Hub" Discord application (its id is public; it only names the status).
pub const DEFAULT_DISCORD_APP: &str = "1579302704759705720";

impl Default for DiscordCfg {
    fn default() -> Self {
        Self {
            enabled: true,
            drawer: true,
            rich_presence: true,
            show_game_name: true,
            app_id: DEFAULT_DISCORD_APP.into(),
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(default)]
pub struct UiCfg {
    pub theme: String,
    pub reduce_motion: bool,
    pub animated_background: bool,
    pub nav_default: String,
    /// Width of the Discord panel in pixels.
    pub discord_width: u32,
    /// Side panel folded down to a thin strip.
    pub sidebar_collapsed: bool,
    /// Side panel buttons, in the order you put them.
    pub nav_order: Vec<String>,
    /// Side panel buttons you hid (Settings can't be hidden).
    pub nav_hidden: Vec<String>,
    /// Colours for the "custom" theme.
    pub custom_colors: ThemeColors,
    /// Your colour changes to a preset theme (theme id -> its five colours).
    pub theme_colors: BTreeMap<String, ThemeColors>,
    /// Background, fonts, corners, glass and the rest of Settings → Appearance.
    pub look: Look,
    /// Key combo that brings the hub up (or minimizes it) from anywhere, e.g. over a game. Empty = off.
    pub hotkey: String,
}

/// Settings → Appearance customization.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(default)]
pub struct Look {
    /// gear (animated core) | plain | image | video | wallpaper (Wallpaper Engine) | desktop (see-through window)
    pub background: String,
    /// Picture or video for image/video/wallpaper.
    pub background_file: String,
    /// How much to darken the background picture or video, 0-90 %.
    pub background_dim: u8,
    /// Window material behind a see-through window: clear | mica | acrylic (Windows only).
    pub glass: String,
    /// Font family name; empty = Motiva Sans from Steam.
    pub font: String,
    /// Size of everything, 80-150 %.
    pub text_scale: u16,
    /// rounded | square
    pub corners: String,
    /// How solid panels are, 30-100 %.
    pub panel_opacity: u8,
    /// Blur behind panels, 0-40 px.
    pub blur: u8,
    pub compact: bool,
    /// Library cover width, 100-240 px.
    pub cover_size: u16,
    /// Shorter, snappier animations ("Reduce motion" turns them off).
    pub quick_animations: bool,
    /// Side menu text (the picture is hub art "look:logo").
    pub title: String,
    pub subtitle: String,
    /// Take the accent colour from the selected game's cover.
    pub accent_from_cover: bool,
}

impl Default for Look {
    fn default() -> Self {
        Self {
            background: "gear".into(),
            background_file: String::new(),
            background_dim: 40,
            glass: "mica".into(),
            font: String::new(),
            text_scale: 100,
            corners: "rounded".into(),
            panel_opacity: 80,
            blur: 18,
            compact: false,
            cover_size: 140,
            quick_animations: false,
            title: String::new(),
            subtitle: String::new(),
            accent_from_cover: false,
        }
    }
}

impl Look {
    fn sanitize(&mut self) {
        let d = Look::default();
        let pick = |v: &mut String, ok: &[&str], d: String| {
            if !ok.contains(&v.as_str()) {
                *v = d;
            }
        };
        pick(
            &mut self.background,
            &[
                "gear",
                "rain",
                "plain",
                "image",
                "video",
                "wallpaper",
                "desktop",
            ],
            d.background,
        );
        pick(&mut self.glass, &["clear", "mica", "acrylic"], d.glass);
        pick(&mut self.corners, &["rounded", "square"], d.corners);
        self.background_dim = self.background_dim.min(90);
        self.text_scale = self.text_scale.clamp(80, 150);
        self.panel_opacity = self.panel_opacity.clamp(30, 100);
        self.blur = self.blur.min(40);
        self.cover_size = self.cover_size.clamp(100, 240);
        // Font names go into CSS, so letters, digits, spaces and dashes only.
        self.font = self
            .font
            .chars()
            .filter(|c| c.is_alphanumeric() || matches!(c, ' ' | '-'))
            .take(40)
            .collect::<String>()
            .trim()
            .to_string();
        for t in [&mut self.title, &mut self.subtitle] {
            *t = t.chars().filter(|c| !c.is_control()).take(24).collect();
        }
        if self.background_file.len() > 1024 {
            self.background_file.clear();
        }
    }
}

/// Themes the hub ships with ("custom" uses `UiCfg::custom_colors`).
pub const THEMES: [&str; 20] = [
    "deadlock",
    "dl-mina",
    "dl-rem",
    "dl-bebop",
    "dl-venator",
    "dl-silver",
    "requiem",
    "ae2",
    "steam",
    "discord",
    "nitro",
    "xbox",
    "xboxsx",
    "ps5",
    "ps3",
    "gamecube",
    "steamos",
    "donut",
    "matrix",
    "custom",
];

/// The custom theme's five picks, as "#rrggbb".
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(default)]
pub struct ThemeColors {
    pub background: String,
    pub panel: String,
    pub accent: String,
    pub action: String,
    pub text: String,
}
impl Default for ThemeColors {
    fn default() -> Self {
        Self {
            background: "#0d0a14".into(),
            panel: "#42434b".into(),
            accent: "#8e6ad6".into(),
            action: "#d0a044".into(),
            text: "#d6d0bd".into(),
        }
    }
}

fn is_hex_color(s: &str) -> bool {
    s.len() == 7 && s.starts_with('#') && s[1..].chars().all(|c| c.is_ascii_hexdigit())
}

/// Every side panel button, in the default order.
pub const NAV_BUTTONS: [&str; 14] = [
    "library",
    "market",
    "mods",
    "tools",
    "music",
    "stats",
    "gallery",
    "browser",
    "community",
    "settings",
    "discord",
    "pop",
    "full",
    "couch",
];
impl Default for UiCfg {
    fn default() -> Self {
        Self {
            theme: "deadlock".into(),
            reduce_motion: false,
            animated_background: true,
            nav_default: "library".into(),
            discord_width: 420,
            sidebar_collapsed: false,
            nav_order: NAV_BUTTONS.map(String::from).to_vec(),
            nav_hidden: Vec::new(),
            custom_colors: ThemeColors::default(),
            theme_colors: BTreeMap::new(),
            look: Look::default(),
            hotkey: "Ctrl+Shift+R".into(),
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(default)]
pub struct SteamCfg {
    pub enabled: bool,
    /// Steam folder, if auto-detect picks the wrong one.
    pub root_override: String,
    /// Which Steam account's playtime to show (userdata folder number). Empty = most recent.
    pub userdata_id: String,
}
impl Default for SteamCfg {
    fn default() -> Self {
        Self {
            enabled: true,
            root_override: String::new(),
            userdata_id: String::new(),
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(default)]
pub struct CurseForgeCfg {
    pub enabled: bool,
    /// CurseForge's Minecraft "Instances" folder, if it isn't in the usual place.
    pub instances_dir: String,
}
impl Default for CurseForgeCfg {
    fn default() -> Self {
        Self {
            enabled: true,
            instances_dir: String::new(),
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(default)]
pub struct R2modmanCfg {
    pub enabled: bool,
    /// r2modman's data folder, if it was moved in r2modman's settings.
    pub data_dir: String,
}
impl Default for R2modmanCfg {
    fn default() -> Self {
        Self {
            enabled: true,
            data_dir: String::new(),
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(default)]
pub struct GogCfg {
    pub enabled: bool,
}
impl Default for GogCfg {
    fn default() -> Self {
        Self { enabled: true }
    }
}

/// A user-made folder of games and modpacks (by game id, e.g. "steam:294100").
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
#[serde(default)]
pub struct FolderCfg {
    pub name: String,
    pub games: Vec<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
#[serde(default)]
pub struct LibraryCfg {
    pub steam: SteamCfg,
    pub gog: GogCfg,
    pub curseforge: CurseForgeCfg,
    pub r2modman: R2modmanCfg,
    pub itch: GogCfg,
    pub heroic: GogCfg,
    pub lutris: GogCfg,
    /// Epic, EA, Ubisoft and Battle.net games (Windows).
    pub launchers: GogCfg,
    pub folders: Vec<FolderCfg>,
    /// Game ids you marked as favorites (shown with a gear).
    pub favorites: Vec<String>,
    /// Games you added yourself (any program on this computer).
    pub custom: Vec<CustomGameCfg>,
    /// Game ids you hid from the Library (shown again under Hidden).
    pub hidden: Vec<String>,
    /// Your launch options per game id (used when the hub starts the game).
    pub launch: std::collections::BTreeMap<String, LaunchOptsCfg>,
    /// Save a mod snapshot (r2modman profiles, CurseForge packs) before each launch.
    pub snapshot_before_launch: bool,
    pub play: PlayCfg,
}

/// What the hub does while a game it can follow is running.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(default)]
pub struct PlayCfg {
    /// Stop the screen from going dark.
    pub keep_awake: bool,
    /// Minimize the hub when the game starts and bring it back afterwards.
    pub tuck_away: bool,
}
impl Default for PlayCfg {
    fn default() -> Self {
        Self {
            keep_awake: true,
            tuck_away: true,
        }
    }
}

/// Extra launch settings for one game. Only applied when the hub starts it;
/// Steam's own settings are never changed.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
#[serde(default)]
pub struct LaunchOptsCfg {
    /// Extra arguments, e.g. `-dx11 -skipintro` (quotes group words).
    pub args: String,
    /// One `NAME=value` per line (programs the hub starts itself, not Steam games).
    pub env: String,
    /// Linux: Proton build folder name for a Windows game you added (empty = Wine).
    pub proton: String,
    /// Program + arguments run (and waited for, up to 2 minutes) before the game starts.
    pub pre: String,
    /// Program + arguments run after the game closes.
    pub post: String,
    /// Linux: GameMode, MangoHud and Gamescope around the game.
    pub gamemode: bool,
    pub mangohud: bool,
    pub gamescope: bool,
    /// Gamescope: height the game draws at, scaled up to your screen (0 = your screen's own).
    pub gs_height: u32,
    /// Gamescope: frame limit (0 = none).
    pub gs_fps: u32,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
#[serde(default)]
pub struct CustomGameCfg {
    /// "custom:<number>"
    pub id: String,
    pub title: String,
    /// The program you picked (Browse only; never typed in by a web page).
    pub exe: String,
}

/// Per-tool settings, keyed by the tool id from tools.registry.toml.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(default)]
pub struct ToolCfg {
    pub enabled: bool,
    pub pinned: bool,
    /// Program the user picked with "Browse". Empty = auto-detect.
    pub exe: String,
}
impl Default for ToolCfg {
    fn default() -> Self {
        Self {
            enabled: true,
            pinned: false,
            exe: String::new(),
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(default)]
pub struct AppConfig {
    pub schema_version: u32,
    pub first_run_completed: bool,
    pub browser: BrowserCfg,
    pub market: MarketCfg,
    pub discord: DiscordCfg,
    pub ui: UiCfg,
    pub library: LibraryCfg,
    pub tools: BTreeMap<String, ToolCfg>,
    pub backups: BackupCfg,
    pub music: MusicCfg,
    pub modorganizer: Mo2Cfg,
}

/// Mod Organizer 2 instances you added (Wabbajack lists and other portable installs),
/// and the .wabbajack file each one came from (for install progress).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
#[serde(default)]
pub struct Mo2Cfg {
    /// Instance folders (where ModOrganizer.ini is), picked with Browse.
    pub added: Vec<String>,
    /// Instance folder -> .wabbajack file you picked.
    pub wabbajack: BTreeMap<String, String>,
}

/// Music → My music: extra song folders you added (your own "Requiem Hub" music folder,
/// and iTunes / Apple Music folders, are found by themselves).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
#[serde(default)]
pub struct MusicCfg {
    pub folders: Vec<String>,
}

/// Save backups: where they go, and extra folders (like a Nolvus install's saves) to copy.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(default)]
pub struct BackupCfg {
    /// Folder on your backup drive. Picked with Browse.
    pub target: String,
    pub folders: Vec<BackupFolderCfg>,
    /// How many copies of each extra folder to keep.
    pub keep: u32,
    /// Unix seconds of the last finished backup.
    pub last_run: u64,
}
impl Default for BackupCfg {
    fn default() -> Self {
        Self {
            target: String::new(),
            folders: Vec::new(),
            keep: 5,
            last_run: 0,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
#[serde(default)]
pub struct BackupFolderCfg {
    pub name: String,
    pub path: String,
}
impl Default for AppConfig {
    fn default() -> Self {
        Self {
            schema_version: SCHEMA_VERSION,
            first_run_completed: false,
            browser: Default::default(),
            market: Default::default(),
            discord: Default::default(),
            ui: Default::default(),
            library: Default::default(),
            tools: Default::default(),
            backups: Default::default(),
            music: Default::default(),
            modorganizer: Default::default(),
        }
    }
}

const NAV_TABS: [&str; 10] = [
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
];

impl AppConfig {
    /// After restoring settings from another computer (e.g. Windows -> Linux): forget
    /// folders and programs that don't exist here, so the hub finds them again itself.
    pub fn drop_missing_paths(&mut self) {
        let gone = |s: &str| !s.trim().is_empty() && !std::path::Path::new(s).exists();
        let lib = &mut self.library;
        for p in [
            &mut lib.steam.root_override,
            &mut lib.curseforge.instances_dir,
            &mut lib.r2modman.data_dir,
            &mut self.backups.target,
        ] {
            if gone(p) {
                p.clear();
            }
        }
        for t in self.tools.values_mut() {
            if gone(&t.exe) {
                t.exe.clear();
            }
        }
        self.music.folders.retain(|f| !gone(f));
        self.modorganizer.added.retain(|f| !gone(f));
    }

    /// Clamp anything out of range back to a safe value. Returns warnings for the UI.
    pub fn sanitize(&mut self) -> Vec<String> {
        let mut warn = Vec::new();
        self.music.folders.dedup();
        self.music.folders.truncate(20);
        let mo = &mut self.modorganizer;
        mo.added.retain(|d| !d.trim().is_empty());
        mo.added.dedup();
        mo.added.truncate(30);
        mo.wabbajack
            .retain(|k, v| !k.is_empty() && v.to_lowercase().ends_with(".wabbajack"));
        if !THEMES.contains(&self.ui.theme.as_str()) {
            warn.push(format!(
                "ui.theme '{}' is unknown; using deadlock",
                self.ui.theme
            ));
            self.ui.theme = "deadlock".into();
        }
        self.ui.look.sanitize();
        self.ui.hotkey = self
            .ui
            .hotkey
            .chars()
            .filter(|c| !c.is_control())
            .take(40)
            .collect();
        let def = ThemeColors::default();
        let c = &mut self.ui.custom_colors;
        for (v, d) in [
            (&mut c.background, def.background),
            (&mut c.panel, def.panel),
            (&mut c.accent, def.accent),
            (&mut c.action, def.action),
            (&mut c.text, def.text),
        ] {
            if !is_hex_color(v) {
                *v = d;
            }
        }
        self.ui.theme_colors.retain(|k, c| {
            THEMES.contains(&k.as_str())
                && [&c.background, &c.panel, &c.accent, &c.action, &c.text]
                    .iter()
                    .all(|v| is_hex_color(v))
        });
        let r = &self.market.region;
        if r.len() != 2 || !r.chars().all(|c| c.is_ascii_uppercase()) {
            warn.push(format!(
                "market.region '{r}' is not a two-letter country code; using US"
            ));
            self.market.region = "US".into();
        }
        if !["itad", "direct"].contains(&self.market.source.as_str()) {
            warn.push("market.source must be 'itad' or 'direct'; using itad".into());
            self.market.source = "itad".into();
        }
        if !["unified", "steam", "gog"].contains(&self.market.default_subview.as_str()) {
            self.market.default_subview = "unified".into();
        }
        if !NAV_TABS.contains(&self.ui.nav_default.as_str()) {
            self.ui.nav_default = "library".into();
        }
        // Folders: trimmed unique names, no duplicate games, sane limits.
        let mut seen = std::collections::HashSet::new();
        self.library.folders.retain_mut(|f| {
            f.name = f.name.trim().chars().take(48).collect();
            let mut ids = std::collections::HashSet::new();
            f.games.retain(|g| g.len() <= 200 && ids.insert(g.clone()));
            f.games.truncate(5000);
            !f.name.is_empty() && seen.insert(f.name.to_lowercase())
        });
        self.library.folders.truncate(100);
        let mut fav = std::collections::HashSet::new();
        self.library
            .favorites
            .retain(|g| g.len() <= 200 && fav.insert(g.clone()));
        self.library.favorites.truncate(5000);
        let mut hid = std::collections::HashSet::new();
        self.library
            .hidden
            .retain(|g| g.len() <= 200 && hid.insert(g.clone()));
        self.library.hidden.truncate(5000);
        let mut ids = std::collections::HashSet::new();
        self.library.custom.retain_mut(|g| {
            g.title = g.title.trim().chars().take(100).collect();
            g.id.starts_with("custom:")
                && g.id.len() <= 40
                && !g.exe.trim().is_empty()
                && ids.insert(g.id.clone())
        });
        self.library.custom.truncate(500);
        self.ui.discord_width = self.ui.discord_width.clamp(320, 1100);
        // Side panel: known buttons once each. A button that's new since you last arranged
        // them goes right after the one it follows by default.
        let mut order: Vec<String> = Vec::new();
        for b in &self.ui.nav_order {
            if NAV_BUTTONS.contains(&b.as_str()) && !order.contains(b) {
                order.push(b.clone());
            }
        }
        for (i, b) in NAV_BUTTONS.iter().enumerate() {
            if !order.iter().any(|o| o == b) {
                let at = i
                    .checked_sub(1)
                    .and_then(|p| order.iter().position(|o| o == NAV_BUTTONS[p]))
                    .map_or(0, |p| p + 1);
                order.insert(at.min(order.len()), b.to_string());
            }
        }
        self.ui.nav_order = order;
        let hidden = std::mem::take(&mut self.ui.nav_hidden);
        self.ui.nav_hidden = self
            .ui
            .nav_order
            .iter()
            .filter(|b| *b != "settings" && hidden.contains(b))
            .cloned()
            .collect();
        self.backups.keep = self.backups.keep.clamp(1, 50);
        let mut names = std::collections::HashSet::new();
        self.backups.folders.retain_mut(|f| {
            f.name = f
                .name
                .trim()
                .chars()
                .filter(|c| !r#"\/:*?"<>|"#.contains(*c))
                .take(60)
                .collect();
            !f.name.is_empty() && !f.path.is_empty() && names.insert(f.name.to_lowercase())
        });
        self.backups.folders.truncate(50);
        let id = self.discord.app_id.trim();
        if !(id.len() >= 15 && id.len() <= 22 && id.chars().all(|c| c.is_ascii_digit())) {
            self.discord.app_id = DEFAULT_DISCORD_APP.into();
        }
        self.library.launch.retain(|id, o| {
            for h in [&mut o.pre, &mut o.post] {
                *h = h.chars().filter(|c| !c.is_control()).take(500).collect();
            }
            o.args = o
                .args
                .chars()
                .filter(|c| !c.is_control())
                .take(500)
                .collect();
            o.env = o
                .env
                .lines()
                .filter(|l| crate::launchopts::env_pair(l).is_some())
                .take(30)
                .collect::<Vec<_>>()
                .join("\n");
            o.proton = o
                .proton
                .chars()
                .filter(|c| !matches!(c, '/' | '\\'))
                .take(100)
                .collect();
            if o.gs_height != 0 {
                o.gs_height = o.gs_height.clamp(480, 4320);
            }
            o.gs_fps = o.gs_fps.min(1000);
            !id.is_empty() && *o != LaunchOptsCfg::default()
        });
        self.schema_version = SCHEMA_VERSION;
        warn
    }
}

/// Parse a section on its own so one bad section doesn't wipe out the others.
fn section<T: for<'de> Deserialize<'de> + Default>(
    table: &toml::Table,
    key: &str,
    warn: &mut Vec<String>,
) -> T {
    match table.get(key) {
        None => T::default(),
        Some(v) => v.clone().try_into().unwrap_or_else(|e| {
            warn.push(format!(
                "[{key}] has an invalid value ({e}); using defaults"
            ));
            T::default()
        }),
    }
}

pub fn parse(text: &str) -> (AppConfig, Vec<String>) {
    let mut warn = Vec::new();
    let table: toml::Table = match text.parse() {
        Ok(t) => t,
        Err(e) => {
            warn.push(format!(
                "config.toml could not be read ({e}); using defaults"
            ));
            return (AppConfig::default(), warn);
        }
    };
    let mut cfg = AppConfig {
        schema_version: SCHEMA_VERSION,
        first_run_completed: table
            .get("first_run_completed")
            .and_then(|v| v.as_bool())
            .unwrap_or(false),
        browser: section(&table, "browser", &mut warn),
        market: section(&table, "market", &mut warn),
        discord: section(&table, "discord", &mut warn),
        ui: section(&table, "ui", &mut warn),
        library: section(&table, "library", &mut warn),
        tools: section(&table, "tools", &mut warn),
        backups: section(&table, "backups", &mut warn),
        music: section(&table, "music", &mut warn),
        modorganizer: section(&table, "modorganizer", &mut warn),
    };
    warn.extend(cfg.sanitize());
    (cfg, warn)
}

/// Deep-merge `ours` into `base`: our known keys win, anything else in `base` stays.
fn merge(base: &mut toml::Table, ours: toml::Table) {
    for (k, v) in ours {
        match (base.get_mut(&k), v) {
            (Some(toml::Value::Table(b)), toml::Value::Table(o)) => merge(b, o),
            (_, v) => {
                base.insert(k, v);
            }
        }
    }
}

pub fn render(existing: Option<&str>, cfg: &AppConfig) -> Result<String, String> {
    let mut base: toml::Table = existing.and_then(|t| t.parse().ok()).unwrap_or_default();
    let ours = toml::Table::try_from(cfg).map_err(|e| e.to_string())?;
    merge(&mut base, ours);
    toml::to_string_pretty(&base).map_err(|e| e.to_string())
}

pub fn load(path: &Path) -> (AppConfig, Vec<String>) {
    match fs::read_to_string(path) {
        Ok(text) => parse(&text),
        Err(_) => (AppConfig::default(), Vec::new()),
    }
}

pub fn save(path: &Path, cfg: &AppConfig) -> Result<(), String> {
    let mut cfg = cfg.clone();
    cfg.sanitize();
    let existing = fs::read_to_string(path).ok();
    let body = render(existing.as_deref(), &cfg)?;
    let text = format!("# Requiem Hub settings. Safe to edit by hand; unknown keys are kept.\n# API keys are NOT stored here.\n\n{body}");
    let dir = path.parent().ok_or("config path has no parent folder")?;
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let tmp: PathBuf = dir.join(".config.toml.tmp");
    {
        let mut f = fs::File::create(&tmp).map_err(|e| e.to_string())?;
        f.write_all(text.as_bytes()).map_err(|e| e.to_string())?;
        f.sync_all().map_err(|e| e.to_string())?;
    }
    fs::rename(&tmp, path).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn launch_switches_and_hooks_are_kept() {
        let (c, warn) = parse(
            "[library.launch.a]\npost = \"x\"\n[library.launch.b]\ngamemode = true\ngs_height = 5\n[library.launch.c]\nargs = \"\"\n",
        );
        assert!(warn.is_empty());
        assert_eq!(c.library.launch.len(), 2);
        assert_eq!(c.library.launch["b"].gs_height, 480);
        assert!(c.library.play.keep_awake && c.library.play.tuck_away);
    }

    #[test]
    fn side_panel_layout_is_cleaned_up() {
        let mut c = AppConfig::default();
        c.ui.nav_order = vec![
            "full".into(),
            "bogus".into(),
            "full".into(),
            "library".into(),
        ];
        c.ui.nav_hidden = vec!["settings".into(), "market".into(), "bogus".into()];
        c.sanitize();
        assert_eq!(c.ui.nav_order.len(), NAV_BUTTONS.len());
        // Missing buttons slot in after the one they follow by default.
        assert_eq!(&c.ui.nav_order[..3], ["full", "couch", "library"]);
        assert_eq!(c.ui.nav_hidden, ["market"]);
    }

    #[test]
    fn added_games_are_cleaned_up() {
        let mut c = AppConfig::default();
        let g = |id: &str, exe: &str| CustomGameCfg {
            id: id.into(),
            title: "  Game  ".into(),
            exe: exe.into(),
        };
        c.library.custom = vec![
            g("custom:1", "C:/a.exe"),
            g("custom:1", "C:/b.exe"),
            g("steam:5", "C:/c.exe"),
            g("custom:2", ""),
        ];
        c.sanitize();
        assert_eq!(c.library.custom.len(), 1);
        assert_eq!(c.library.custom[0].title, "Game");
    }

    #[test]
    fn empty_file_gives_defaults() {
        let (cfg, warn) = parse("");
        assert_eq!(cfg, AppConfig::default());
        assert!(warn.is_empty());
    }

    #[test]
    fn bad_section_only_resets_that_section() {
        let (cfg, warn) = parse("[browser]\nmode = \"floating\"\n[market]\nregion = \"DE\"\n");
        assert_eq!(cfg.browser.mode, BrowserMode::Builtin);
        assert_eq!(cfg.market.region, "DE");
        assert_eq!(warn.len(), 1);
    }

    #[test]
    fn bad_region_is_fixed() {
        let (cfg, warn) = parse("[market]\nregion = \"usa\"\n");
        assert_eq!(cfg.market.region, "US");
        assert!(!warn.is_empty());
    }

    #[test]
    fn bad_theme_and_colors_are_fixed() {
        let (cfg, _) = parse(
            "[ui]\ntheme = \"neon\"\n[ui.custom_colors]\naccent = \"red\"\ntext = \"#AABBCC\"\n",
        );
        assert_eq!(cfg.ui.theme, "deadlock");
        assert_eq!(cfg.ui.custom_colors.accent, "#8e6ad6");
        assert_eq!(cfg.ui.custom_colors.text, "#AABBCC");
        assert_eq!(cfg.ui.look, Look::default());
    }

    #[test]
    fn unknown_keys_survive_a_save() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("config.toml");
        fs::write(
            &path,
            "my_note = \"hi\"\n[browser]\nmode = \"disabled\"\nfavourite_colour = \"brass\"\n",
        )
        .unwrap();
        let (mut cfg, _) = load(&path);
        assert_eq!(cfg.browser.mode, BrowserMode::Disabled);
        cfg.market.region = "GB".into();
        save(&path, &cfg).unwrap();
        let text = fs::read_to_string(&path).unwrap();
        assert!(text.contains("my_note = \"hi\""));
        assert!(text.contains("favourite_colour = \"brass\""));
        let (again, _) = load(&path);
        assert_eq!(again.market.region, "GB");
        assert_eq!(again.browser.mode, BrowserMode::Disabled);
    }

    #[test]
    fn broken_toml_does_not_crash() {
        let (cfg, warn) = parse("this is = = not toml");
        assert_eq!(cfg, AppConfig::default());
        assert_eq!(warn.len(), 1);
    }
}
