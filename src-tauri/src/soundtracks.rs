//! Steam soundtracks. Steam installs a soundtrack you own into
//! `<library>/steamapps/music/<installdir>/` (audio files plus usually a cover).
//! They aren't games, so the Library lists them apart and links each to its game.

use crate::models::Game;
use serde::Serialize;
use std::path::Path;

pub const AUDIO: [&str; 6] = ["mp3", "flac", "ogg", "wav", "m4a", "opus"];
pub const IMAGES: [&str; 3] = ["jpg", "jpeg", "png"];

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct Track {
    pub title: String,
    pub path: String,
    /// From the song file's tags (My music only).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub artist: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub album: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub genre: Option<String>,
    /// The tag's comment / description text.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub comment: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub year: Option<u16>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub number: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub seconds: Option<u32>,
    /// When the file landed in your folder (modified time, unix seconds).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub added: Option<u64>,
    /// ReplayGain track gain in dB (volume levelling).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub gain: Option<f32>,
}

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct Soundtrack {
    pub app_id: String,
    pub title: String,
    pub dir: String,
    pub cover_path: Option<String>,
    pub tracks: Vec<Track>,
    /// The game it belongs to ("steam:294100"), when one could be matched.
    pub game_id: Option<String>,
    /// Album artist, year and genre (My music only).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub artist: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub year: Option<u16>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub genre: Option<String>,
}

/// True when a Steam app is a soundtrack: its files are in steamapps/music, or it's named like one.
pub fn is_soundtrack(music_dir: Option<&Path>, title: &str) -> bool {
    let t = title.to_lowercase();
    music_dir.is_some_and(Path::is_dir)
        || t.contains("soundtrack")
        || t.ends_with(" ost")
        || t.contains(" ost ")
}

/// "01 - Main Theme.mp3" -> "Main Theme".
fn track_title(stem: &str) -> String {
    let t = stem
        .trim_start_matches(|c: char| c.is_ascii_digit())
        .trim_start_matches([' ', '-', '.', '_'])
        .trim();
    if t.is_empty() {
        stem.to_string()
    } else {
        t.to_string()
    }
}

/// Read one soundtrack folder: audio files (sorted by file name, discs included) and a cover picture.
pub fn read(app_id: &str, title: &str, dir: &Path) -> Soundtrack {
    let mut files = Vec::new();
    let mut images = Vec::new();
    let mut stack = vec![(dir.to_path_buf(), 0)];
    while let Some((d, depth)) = stack.pop() {
        let Ok(rd) = std::fs::read_dir(&d) else {
            continue;
        };
        for e in rd.flatten() {
            let p = e.path();
            if p.is_dir() && depth < 3 {
                stack.push((p, depth + 1));
                continue;
            }
            let ext = p
                .extension()
                .map(|x| x.to_string_lossy().to_lowercase())
                .unwrap_or_default();
            if AUDIO.contains(&ext.as_str()) {
                files.push(p);
            } else if IMAGES.contains(&ext.as_str()) {
                images.push(p);
            }
        }
    }
    files.sort();
    // Prefer a picture called cover/folder/front, else the biggest one.
    images.sort_by_key(|p| {
        let n = p
            .file_stem()
            .map(|s| s.to_string_lossy().to_lowercase())
            .unwrap_or_default();
        let named = ["cover", "folder", "front", "album"]
            .iter()
            .any(|w| n.contains(w));
        (
            !named,
            std::cmp::Reverse(p.metadata().map(|m| m.len()).unwrap_or(0)),
        )
    });
    Soundtrack {
        app_id: app_id.to_string(),
        title: title.to_string(),
        dir: dir.display().to_string(),
        cover_path: images.first().map(|p| p.display().to_string()),
        tracks: files
            .iter()
            .map(|p| Track {
                title: track_title(&p.file_stem().unwrap_or_default().to_string_lossy()),
                path: p.display().to_string(),
                ..Default::default()
            })
            .collect(),
        ..Default::default()
    }
}

fn plain(s: &str) -> String {
    s.to_lowercase()
        .chars()
        .filter(|c| c.is_alphanumeric())
        .collect()
}

/// Link each soundtrack to the game whose name it starts with ("RimWorld Soundtrack" -> RimWorld).
/// The longest matching name wins, so "Dawn of War II" beats "Dawn of War".
pub fn link(soundtracks: &mut [Soundtrack], games: &[Game]) {
    for s in soundtracks.iter_mut() {
        let st = plain(&s.title);
        s.game_id = games
            .iter()
            .filter(|g| {
                let g_name = plain(&g.title);
                g_name.len() >= 3 && st.starts_with(&g_name)
            })
            .max_by_key(|g| g.title.len())
            .map(|g| g.id.clone());
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tidy_track_names() {
        assert_eq!(track_title("01 - Main Theme"), "Main Theme");
        assert_eq!(track_title("12. Ending"), "Ending");
        assert_eq!(track_title("1999"), "1999");
    }

    #[test]
    fn spots_soundtracks_by_name() {
        assert!(is_soundtrack(None, "RimWorld - Soundtrack"));
        assert!(is_soundtrack(None, "Hades OST"));
        assert!(!is_soundtrack(None, "Hostile Waters"));
    }
}
