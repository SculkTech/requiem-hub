//! Vortex (Nexus Mods) for Steam games it supports.
//!
//! Vortex keeps its own state in a database we don't touch. What it does
//! offer is an official command-line switch, `--game <vortex game id>`
//! (Vortex's src/main/src/cli.ts), which opens Vortex already managing that
//! game. Vortex deploys mods into the game folder itself, so starting the game
//! normally (PLAY) runs it with your deployed mods.

/// Vortex game id for a Steam app id (Vortex ids match the Nexus Mods site names).
const GAMES: &[(&str, &str)] = &[
    ("22300", "fallout3"),
    ("22320", "morrowind"),
    ("22330", "oblivion"),
    ("22380", "falloutnv"),
    ("72850", "skyrim"),
    ("251570", "7daystodie"),
    ("261550", "mountandblade2bannerlord"),
    ("262060", "darkestdungeon"),
    ("264710", "subnautica"),
    ("268500", "xcom2"),
    ("275850", "nomanssky"),
    ("292030", "witcher3"),
    ("335300", "darksouls2"),
    ("377160", "fallout4"),
    ("379430", "kingdomcomedeliverance"),
    ("413150", "stardewvalley"),
    ("489830", "skyrimspecialedition"),
    ("560130", "pillarsofeternity2"),
    ("582010", "monsterhunterworld"),
    ("629730", "bladeandsorcery"),
    ("678960", "codevein"),
    ("692850", "bloodstainedritualofthenight"),
    ("837470", "untitledgoosegame"),
    ("892970", "valheim"),
    ("976730", "halothemasterchiefcollection"),
    ("990080", "hogwartslegacy"),
    ("1086940", "baldursgate3"),
    ("1091500", "cyberpunk2077"),
    ("1144200", "readyornot"),
    ("1184370", "pathfinderwrathoftherighteous"),
    ("1222670", "thesims4"),
    ("1245620", "eldenring"),
    ("1623730", "palworld"),
    ("1716740", "starfield"),
    ("1771300", "kingdomcomedeliverance2"),
    ("2054970", "dragonsdogma2"),
    ("2623190", "oblivionremastered"),
];

/// Vortex's id for this Steam game, if Vortex supports it.
pub fn game_id(steam_app_id: &str) -> Option<&'static str> {
    GAMES
        .iter()
        .find(|(s, _)| *s == steam_app_id)
        .map(|(_, v)| *v)
}

/// Arguments that open Vortex on this game.
pub fn args_for(steam_app_id: &str) -> Vec<String> {
    game_id(steam_app_id)
        .map(|g| vec!["--game".to_string(), g.to_string()])
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    #[test]
    fn maps_steam_games() {
        assert_eq!(super::game_id("489830"), Some("skyrimspecialedition"));
        assert_eq!(super::args_for("377160"), ["--game", "fallout4"]);
        assert!(super::args_for("1").is_empty());
        let mut ids: Vec<_> = super::GAMES.iter().map(|(s, _)| *s).collect();
        ids.dedup();
        assert_eq!(ids.len(), super::GAMES.len());
    }
}
