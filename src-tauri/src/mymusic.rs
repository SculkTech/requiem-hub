//! Music → My music: songs in folders on this PC. Your own "Requiem Hub" folder in
//! Music, any folders you add, and the iTunes / Apple Music media folders when they exist.
//! Tags (title, artist, album, year, genre, track number, comment/description, cover)
//! are read with the `lofty` crate. Files are only read, never changed.
//! Results are cached by path + size + modified time, so a rescan only reads new songs.

use crate::soundtracks::{Soundtrack, Track, AUDIO, IMAGES};
use lofty::prelude::*;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap};
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};

/// Most songs read in one scan, and how deep folders are searched.
const MAX_SONGS: usize = 20_000;
const MAX_DEPTH: usize = 6;

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct MusicFolder {
    pub path: String,
    /// "mine" (the hub's own folder), "added", "itunes" or "apple".
    pub kind: String,
    pub exists: bool,
    pub songs: usize,
}

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct MyMusic {
    pub folders: Vec<MusicFolder>,
    pub albums: Vec<Soundtrack>,
    /// Songs bought with copy protection (.m4p) that can't play outside Apple's app.
    pub protected: usize,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
#[serde(default)]
struct Meta {
    title: Option<String>,
    artist: Option<String>,
    album: Option<String>,
    album_artist: Option<String>,
    genre: Option<String>,
    comment: Option<String>,
    year: Option<u16>,
    track: Option<u32>,
    disc: Option<u32>,
    seconds: Option<u32>,
    has_picture: bool,
    /// ReplayGain track gain in dB, for volume levelling.
    gain: Option<f32>,
}

#[derive(Serialize, Deserialize, Default)]
struct Cache {
    /// path -> (size, modified secs, tags)
    songs: HashMap<String, (u64, u64, Meta)>,
}

fn home() -> Option<PathBuf> {
    std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).map(PathBuf::from)
}

/// The hub's own music folder: `<home>/Music/Requiem Hub`.
pub fn my_folder() -> Option<PathBuf> {
    home().map(|h| h.join("Music").join("Requiem Hub"))
}

/// iTunes and Apple Music (Windows app) media folders, in their default places.
fn found_folders() -> Vec<(PathBuf, &'static str)> {
    let Some(h) = home() else { return vec![] };
    let m = h.join("Music");
    [
        (m.join("iTunes").join("iTunes Media"), "itunes"),
        (m.join("Apple Music").join("Media"), "apple"),
    ]
    .into_iter()
    .filter(|(p, _)| p.is_dir())
    .collect()
}

/// Every folder My music reads: the hub's own, the found ones, then the ones you added.
pub fn folders(added: &[String]) -> Vec<(PathBuf, String)> {
    let mut out: Vec<(PathBuf, String)> = Vec::new();
    if let Some(m) = my_folder() {
        out.push((m, "mine".into()));
    }
    for (p, k) in found_folders() {
        out.push((p, k.into()));
    }
    for a in added {
        out.push((PathBuf::from(a), "added".into()));
    }
    let mut seen = Vec::new();
    out.retain(|(p, _)| {
        let key = p.to_string_lossy().to_lowercase();
        let new = !seen.contains(&key);
        seen.push(key);
        new
    });
    out
}

fn ext_of(p: &Path) -> String {
    p.extension()
        .map(|x| x.to_string_lossy().to_lowercase())
        .unwrap_or_default()
}

/// Audio files under a folder (not following links), plus the count of protected .m4p files.
fn walk(dir: &Path, out: &mut Vec<PathBuf>, protected: &mut usize) {
    let mut stack = vec![(dir.to_path_buf(), 0)];
    while let Some((d, depth)) = stack.pop() {
        let Ok(rd) = std::fs::read_dir(&d) else {
            continue;
        };
        for e in rd.flatten() {
            let Ok(ft) = e.file_type() else { continue };
            let p = e.path();
            if ft.is_dir() && depth < MAX_DEPTH {
                stack.push((p, depth + 1));
            } else if ft.is_file() {
                let x = ext_of(&p);
                if AUDIO.contains(&x.as_str()) || x == "aac" {
                    if out.len() < MAX_SONGS {
                        out.push(p);
                    }
                } else if x == "m4p" {
                    *protected += 1;
                }
            }
        }
    }
}

fn clean(s: Option<std::borrow::Cow<'_, str>>) -> Option<String> {
    s.map(|v| v.trim().chars().take(2000).collect::<String>())
        .filter(|v| !v.is_empty())
}

fn read_tags(p: &Path) -> Meta {
    let Ok(f) = lofty::read_from_path(p) else {
        return Meta::default();
    };
    let secs = f.properties().duration().as_secs();
    let mut m = Meta {
        seconds: (secs > 0).then_some(secs.min(u32::MAX as u64) as u32),
        ..Default::default()
    };
    if let Some(t) = f.primary_tag().or_else(|| f.first_tag()) {
        m.title = clean(t.title());
        m.artist = clean(t.artist());
        m.album = clean(t.album());
        m.genre = clean(t.genre());
        m.comment = clean(t.comment()).or_else(|| {
            [ItemKey::Description, ItemKey::PodcastDescription]
                .into_iter()
                .find_map(|k| t.get_string(k))
                .map(|v| v.trim().chars().take(2000).collect::<String>())
                .filter(|v| !v.is_empty())
        });
        m.album_artist = t
            .get_string(ItemKey::AlbumArtist)
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());
        m.year = t.date().map(|d| d.year).filter(|y| *y > 0);
        m.track = t.track();
        m.disc = t.disk();
        m.has_picture = !t.pictures().is_empty();
        m.gain = t
            .get_string(ItemKey::ReplayGainTrackGain)
            .and_then(parse_gain);
    }
    m
}

/// "-6.54 dB" -> -6.54 (kept to a sane range).
fn parse_gain(s: &str) -> Option<f32> {
    let n: f32 = s
        .trim()
        .trim_end_matches(|c: char| c.is_alphabetic() || c == ' ')
        .trim()
        .parse()
        .ok()?;
    (n.is_finite() && (-30.0..=30.0).contains(&n)).then_some(n)
}

/// Save the first embedded picture of a song as the album's cover, in `art_dir`.
fn save_cover(song: &Path, art_dir: &Path, key: &str) -> Option<String> {
    let mut h = std::collections::hash_map::DefaultHasher::new();
    key.hash(&mut h);
    let base = art_dir.join(format!("{:016x}", h.finish()));
    for x in ["jpg", "png"] {
        let p = base.with_extension(x);
        if p.is_file() {
            return Some(p.display().to_string());
        }
    }
    let f = lofty::read_from_path(song).ok()?;
    let t = f.primary_tag().or_else(|| f.first_tag())?;
    let pic = t.pictures().first()?;
    let x = match pic.mime_type() {
        Some(lofty::picture::MimeType::Png) => "png",
        Some(lofty::picture::MimeType::Jpeg) => "jpg",
        _ => return None,
    };
    if pic.data().len() > 8 * 1024 * 1024 {
        return None;
    }
    std::fs::create_dir_all(art_dir).ok()?;
    let p = base.with_extension(x);
    std::fs::write(&p, pic.data()).ok()?;
    Some(p.display().to_string())
}

/// A picture next to the songs: cover/folder/front.jpg, else any picture.
fn folder_cover(dir: &Path) -> Option<String> {
    let rd = std::fs::read_dir(dir).ok()?;
    let mut imgs: Vec<PathBuf> = rd
        .flatten()
        .map(|e| e.path())
        .filter(|p| IMAGES.contains(&ext_of(p).as_str()))
        .collect();
    imgs.sort_by_key(|p| {
        let n = p
            .file_stem()
            .map(|s| s.to_string_lossy().to_lowercase())
            .unwrap_or_default();
        !["cover", "folder", "front", "album"]
            .iter()
            .any(|w| n.contains(w))
    });
    imgs.first().map(|p| p.display().to_string())
}

fn stem_title(p: &Path) -> String {
    let s = p.file_stem().unwrap_or_default().to_string_lossy();
    let t = s
        .trim_start_matches(|c: char| c.is_ascii_digit())
        .trim_start_matches([' ', '-', '.', '_'])
        .trim();
    if t.is_empty() {
        s.to_string()
    } else {
        t.to_string()
    }
}

/// "Metro 2033 (Official Soundtrack)" and "metro 2033 official soundtrack" are the same album.
fn norm(s: &str) -> String {
    s.to_lowercase()
        .chars()
        .filter(|c| c.is_alphanumeric())
        .collect()
}

/// Group songs into albums. Songs with the same album name are one album, even when some
/// songs lack an album artist or spell it differently; it only splits when the songs name
/// two or more different album artists (two bands' "Greatest Hits"). Untagged songs are
/// grouped by folder.
fn group(songs: Vec<(PathBuf, Meta)>) -> Vec<(String, Vec<(PathBuf, Meta)>)> {
    let mut by_title: BTreeMap<String, Vec<(PathBuf, Meta)>> = BTreeMap::new();
    for (p, m) in songs {
        let key = match m.album.as_deref().map(norm).filter(|t| !t.is_empty()) {
            Some(t) => t,
            None => format!("\u{2}{}", p.parent().unwrap_or(Path::new("")).display()),
        };
        by_title.entry(key).or_default().push((p, m));
    }
    let mut out = Vec::new();
    for (title, list) in by_title {
        let mut artists: Vec<String> = list
            .iter()
            .filter_map(|(_, m)| m.album_artist.as_deref().map(norm))
            .filter(|a| !a.is_empty())
            .collect();
        artists.sort();
        artists.dedup();
        if artists.len() < 2 || title.starts_with('\u{2}') {
            out.push((title, list));
            continue;
        }
        let mut parts: BTreeMap<String, Vec<(PathBuf, Meta)>> = BTreeMap::new();
        let mut loose = Vec::new();
        for (p, m) in list {
            match m
                .album_artist
                .as_deref()
                .map(norm)
                .filter(|a| !a.is_empty())
            {
                Some(a) => parts.entry(a).or_default().push((p, m)),
                None => loose.push((p, m)),
            }
        }
        // A song with no album artist joins the part named after its own artist, else the biggest.
        for (p, m) in loose {
            let own = m
                .artist
                .as_deref()
                .map(norm)
                .filter(|a| parts.contains_key(a));
            let k = own.unwrap_or_else(|| {
                parts
                    .iter()
                    .max_by_key(|(_, v)| v.len())
                    .map(|(k, _)| k.clone())
                    .unwrap_or_default()
            });
            parts.entry(k).or_default().push((p, m));
        }
        // Parts that share a folder are the same album after all (one folder = one album).
        let mut merged: Vec<(String, Vec<(PathBuf, Meta)>)> = Vec::new();
        for (a, l) in parts {
            let dirs: Vec<PathBuf> = l
                .iter()
                .filter_map(|(p, _)| p.parent().map(Path::to_path_buf))
                .collect();
            match merged.iter_mut().find(|(_, m)| {
                m.iter()
                    .any(|(p, _)| p.parent().is_some_and(|d| dirs.iter().any(|x| x == d)))
            }) {
                Some((_, m)) => m.extend(l),
                None => merged.push((format!("{title}\u{1}{a}"), l)),
            }
        }
        out.extend(merged);
    }
    out
}

fn most<T: Clone + Eq + Hash>(it: impl Iterator<Item = T>) -> Option<T> {
    let mut n: HashMap<T, usize> = HashMap::new();
    for x in it {
        *n.entry(x).or_default() += 1;
    }
    n.into_iter().max_by_key(|(_, c)| *c).map(|(x, _)| x)
}

/// Read every music folder. `app_data` holds the tag cache and saved covers.
pub fn scan(added: &[String], app_data: &Path) -> MyMusic {
    let cache_path = app_data.join("mymusic.json");
    let art_dir = app_data.join("music-art");
    let old: Cache = std::fs::read(&cache_path)
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default();
    let mut fresh = Cache::default();
    let mut out = MyMusic::default();
    let mut songs: Vec<(PathBuf, Meta)> = Vec::new();
    let mut added_at: HashMap<String, u64> = HashMap::new();
    for (dir, kind) in folders(added) {
        let mut files = Vec::new();
        let exists = dir.is_dir();
        if exists {
            walk(&dir, &mut files, &mut out.protected);
        }
        out.folders.push(MusicFolder {
            path: dir.display().to_string(),
            kind,
            exists,
            songs: files.len(),
        });
        for p in files {
            let key = p.display().to_string();
            if fresh.songs.contains_key(&key) {
                continue;
            }
            let md = std::fs::metadata(&p).ok();
            let size = md.as_ref().map_or(0, |m| m.len());
            let modified = md
                .and_then(|m| m.modified().ok())
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map_or(0, |d| d.as_secs());
            let meta = match old.songs.get(&key) {
                Some((s, t, m)) if *s == size && *t == modified => m.clone(),
                _ => read_tags(&p),
            };
            added_at.insert(key.clone(), modified);
            fresh.songs.insert(key, (size, modified, meta.clone()));
            songs.push((p, meta));
        }
    }
    for (key, mut list) in group(songs) {
        list.sort_by(|(pa, a), (pb, b)| {
            (a.disc.unwrap_or(0), a.track.unwrap_or(0), pa).cmp(&(
                b.disc.unwrap_or(0),
                b.track.unwrap_or(0),
                pb,
            ))
        });
        let first = &list[0];
        let dir = first.0.parent().unwrap_or(Path::new("")).to_path_buf();
        let title = most(list.iter().filter_map(|(_, m)| m.album.clone())).unwrap_or_else(|| {
            dir.file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_else(|| "Songs".into())
        });
        let artist = list
            .iter()
            .find_map(|(_, m)| m.album_artist.clone())
            .or_else(|| most(list.iter().filter_map(|(_, m)| m.artist.clone())));
        let cover = folder_cover(&dir).or_else(|| {
            list.iter()
                .find(|(_, m)| m.has_picture)
                .and_then(|(p, _)| save_cover(p, &art_dir, &key))
        });
        let mut h = std::collections::hash_map::DefaultHasher::new();
        key.hash(&mut h);
        out.albums.push(Soundtrack {
            app_id: format!("my:{:016x}", h.finish()),
            title,
            dir: dir.display().to_string(),
            cover_path: cover,
            game_id: None,
            year: list.iter().find_map(|(_, m)| m.year),
            genre: most(list.iter().filter_map(|(_, m)| m.genre.clone())),
            artist,
            tracks: list
                .into_iter()
                .map(|(p, m)| Track {
                    title: m.title.clone().unwrap_or_else(|| stem_title(&p)),
                    added: added_at
                        .get(&p.display().to_string())
                        .copied()
                        .filter(|t| *t > 0),
                    path: p.display().to_string(),
                    artist: m.artist,
                    album: m.album,
                    genre: m.genre,
                    comment: m.comment,
                    year: m.year,
                    number: m.track,
                    seconds: m.seconds,
                    gain: m.gain,
                })
                .collect(),
        });
    }
    out.albums.sort_by_key(|a| a.title.to_lowercase());
    if let Ok(b) = serde_json::to_vec(&fresh) {
        let _ = std::fs::write(&cache_path, b);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn groups_untagged_songs_by_folder_and_reads_titles() {
        let t = std::env::temp_dir().join(format!("rh-mymusic-{}", std::process::id()));
        let a = t.join("Some Album");
        std::fs::create_dir_all(&a).unwrap();
        std::fs::write(a.join("01 - First.mp3"), b"not really audio").unwrap();
        std::fs::write(a.join("02 - Second.mp3"), b"not really audio").unwrap();
        std::fs::write(a.join("Locked.m4p"), b"x").unwrap();
        std::fs::write(a.join("cover.jpg"), b"x").unwrap();
        let data = t.join("data");
        std::fs::create_dir_all(&data).unwrap();
        let r = scan(&[t.display().to_string()], &data);
        let al = r.albums.iter().find(|x| x.title == "Some Album").unwrap();
        assert_eq!(al.tracks.len(), 2);
        assert_eq!(al.tracks[0].title, "First");
        assert!(al.cover_path.as_deref().unwrap().ends_with("cover.jpg"));
        assert!(r.protected >= 1);
        assert!(data.join("mymusic.json").is_file());
        let _ = std::fs::remove_dir_all(&t);
    }
}

#[cfg(test)]
mod group_tests {
    use super::*;

    fn song(album: &str, album_artist: Option<&str>, artist: &str) -> (PathBuf, Meta) {
        (
            PathBuf::from(format!(
                "/m/{}/{album}/{artist}.mp3",
                album_artist.unwrap_or(artist)
            )),
            Meta {
                album: Some(album.into()),
                album_artist: album_artist.map(Into::into),
                artist: Some(artist.into()),
                ..Default::default()
            },
        )
    }

    #[test]
    fn reads_replaygain() {
        assert_eq!(parse_gain("-6.54 dB"), Some(-6.54));
        assert_eq!(parse_gain("+2.1 dB"), Some(2.1));
        assert_eq!(parse_gain("loud"), None);
    }

    #[test]
    fn same_album_stays_together_and_different_bands_split() {
        let g = group(vec![
            song(
                "Metro 2033 (Official Soundtrack)",
                Some("Alexey Omelchuk"),
                "Alexey Omelchuk",
            ),
            song("Metro 2033 (Official Soundtrack)", None, "Alexey Omelchuk"),
            song(
                "metro 2033 official soundtrack",
                Some("alexey omelchuk"),
                "Other",
            ),
            song("Greatest Hits", Some("Band A"), "Band A"),
            song("Greatest Hits", Some("Band B"), "Band B"),
            song("Greatest Hits", None, "Band B"),
        ]);
        assert_eq!(g.len(), 3);
        // Different album artists in one folder stay one album.
        let one = group(vec![
            (
                PathBuf::from("/x/a.mp3"),
                Meta {
                    album: Some("Same".into()),
                    album_artist: Some("A".into()),
                    ..Default::default()
                },
            ),
            (
                PathBuf::from("/x/b.mp3"),
                Meta {
                    album: Some("Same".into()),
                    album_artist: Some("B".into()),
                    ..Default::default()
                },
            ),
        ]);
        assert_eq!(one.len(), 1);
        let metro = g.iter().find(|(k, _)| k.starts_with("metro")).unwrap();
        assert_eq!(metro.1.len(), 3);
        let b = g.iter().find(|(k, _)| k.ends_with("bandb")).unwrap();
        assert_eq!(b.1.len(), 2);
    }
}
