//! Shapes shared with the frontend (src/lib/types.ts). JSON uses camelCase.

use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum SourceKind {
    Steam,
    Gog,
    Curseforge,
    Prism,
    Modrinth,
    R2modman,
    Itch,
    Heroic,
    Lutris,
    Epic,
    Ea,
    Ubisoft,
    Battlenet,
    Standalone,
    Modtool,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(
    tag = "type",
    rename_all = "lowercase",
    rename_all_fields = "camelCase"
)]
pub enum LaunchSpec {
    Uri {
        uri: String,
    },
    Exec {
        exe: String,
        args: Vec<String>,
    },
    Flatpak {
        app_id: String,
        args: Vec<String>,
    },
    /// Start a tool from the registry (e.g. the CurseForge app for a modpack).
    Tool {
        tool_id: String,
        /// Extra arguments, e.g. Prism's `--launch <instance>`.
        #[serde(default)]
        args: Vec<String>,
    },
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Game {
    pub id: String,
    pub title: String,
    pub source: SourceKind,
    pub native_id: String,
    pub installed: bool,
    pub install_dir: Option<String>,
    pub playtime_minutes: Option<u64>,
    /// Unix seconds.
    pub last_played: Option<u64>,
    pub cover_path: Option<String>,
    /// Wide banner from Steam's local cache.
    pub header_path: Option<String>,
    /// Online cover image (only from known image hosts).
    pub cover_url: Option<String>,
    /// Online wide banner image (only from known image hosts).
    pub header_url: Option<String>,
    /// Small extra line, e.g. "1.21.1 · neoforge".
    pub subtitle: Option<String>,
    pub launch: LaunchSpec,
    pub bound_tool_ids: Vec<String>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ToolInfo {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub os: OsSupport,
    pub detected: bool,
    /// How it was found: "registry", "desktop", "flatpak", "path", "user".
    pub detected_via: Option<String>,
    pub location: Option<String>,
    pub bound_game_ids: Vec<String>,
    pub enabled: bool,
    pub pinned: bool,
    /// False when this OS has no supported build and the user hasn't pointed at one.
    pub supported_here: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct OsSupport {
    pub windows: bool,
    pub linux: bool,
    #[serde(default, alias = "linux_note")]
    pub linux_note: Option<String>,
}
