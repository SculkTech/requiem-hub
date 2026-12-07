//! Bethesda games (Skyrim, Fallout, Oblivion, Starfield): load order and plugin checks.
//! Everything here only READS: plugins.txt / loadorder.txt, plugin file headers, and
//! LOOT's own masterlist if LOOT is installed. Sorting stays with LOOT.

use serde::Serialize;
use serde_yaml::Value as Y;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};

pub struct BGame {
    pub steam: &'static [&'static str],
    /// Mod Organizer's name for the game (ModOrganizer.ini gameName).
    pub mo2: &'static str,
    /// Folder under %LOCALAPPDATA% that holds plugins.txt.
    pub appdata: &'static str,
    /// LOOT's folder names for the game.
    pub loot: &'static [&'static str],
    /// Masters the game always loads first (not listed in plugins.txt).
    pub base: &'static [&'static str],
    /// Creation Club list in the game folder.
    pub ccc: Option<&'static str>,
    /// plugins.txt lists every plugin with "*" for active ones (newer games).
    pub star: bool,
}

const SKYRIM_BASE: &[&str] = &[
    "Skyrim.esm",
    "Update.esm",
    "Dawnguard.esm",
    "HearthFires.esm",
    "Dragonborn.esm",
];

pub const GAMES: &[BGame] = &[
    BGame {
        steam: &["489830"],
        mo2: "Skyrim Special Edition",
        appdata: "Skyrim Special Edition",
        loot: &["Skyrim Special Edition", "SkyrimSE"],
        base: SKYRIM_BASE,
        ccc: Some("Skyrim.ccc"),
        star: true,
    },
    BGame {
        steam: &["72850"],
        mo2: "Skyrim",
        appdata: "Skyrim",
        loot: &["Skyrim"],
        base: &["Skyrim.esm", "Update.esm"],
        ccc: None,
        star: false,
    },
    BGame {
        steam: &["611670"],
        mo2: "Skyrim VR",
        appdata: "Skyrim VR",
        loot: &["Skyrim VR", "SkyrimVR"],
        base: &[
            "Skyrim.esm",
            "Update.esm",
            "Dawnguard.esm",
            "HearthFires.esm",
            "Dragonborn.esm",
            "SkyrimVR.esm",
        ],
        ccc: None,
        star: true,
    },
    BGame {
        steam: &["976620"],
        mo2: "Enderal Special Edition",
        appdata: "Enderal Special Edition",
        loot: &["Enderal Special Edition", "EnderalSE"],
        base: SKYRIM_BASE,
        ccc: None,
        star: true,
    },
    BGame {
        steam: &["377160"],
        mo2: "Fallout 4",
        appdata: "Fallout4",
        loot: &["Fallout4", "Fallout 4"],
        base: &[
            "Fallout4.esm",
            "DLCRobot.esm",
            "DLCworkshop01.esm",
            "DLCCoast.esm",
            "DLCworkshop02.esm",
            "DLCworkshop03.esm",
            "DLCNukaWorld.esm",
            "DLCUltraHighResolution.esm",
        ],
        ccc: Some("Fallout4.ccc"),
        star: true,
    },
    BGame {
        steam: &["611660"],
        mo2: "Fallout 4 VR",
        appdata: "Fallout4VR",
        loot: &["Fallout4VR", "Fallout 4 VR"],
        base: &["Fallout4.esm", "Fallout4_VR.esm"],
        ccc: None,
        star: true,
    },
    BGame {
        steam: &["22380"],
        mo2: "New Vegas",
        appdata: "FalloutNV",
        loot: &["FalloutNV", "Fallout New Vegas"],
        base: &["FalloutNV.esm"],
        ccc: None,
        star: false,
    },
    BGame {
        steam: &["22300", "22370"],
        mo2: "Fallout 3",
        appdata: "Fallout3",
        loot: &["Fallout3", "Fallout 3"],
        base: &["Fallout3.esm"],
        ccc: None,
        star: false,
    },
    BGame {
        steam: &["22330"],
        mo2: "Oblivion",
        appdata: "Oblivion",
        loot: &["Oblivion"],
        base: &["Oblivion.esm"],
        ccc: None,
        star: false,
    },
    BGame {
        steam: &["1716740"],
        mo2: "Starfield",
        appdata: "Starfield",
        loot: &["Starfield"],
        base: &[
            "Starfield.esm",
            "Constellation.esm",
            "OldMars.esm",
            "BlueprintShips-Starfield.esm",
            "SFBGS003.esm",
            "SFBGS004.esm",
            "SFBGS006.esm",
            "SFBGS007.esm",
            "SFBGS008.esm",
        ],
        ccc: Some("Starfield.ccc"),
        star: true,
    },
];

pub fn by_steam(appid: &str) -> Option<&'static BGame> {
    GAMES.iter().find(|g| g.steam.contains(&appid))
}
pub fn by_mo2(name: &str) -> Option<&'static BGame> {
    GAMES
        .iter()
        .find(|g| g.mo2.eq_ignore_ascii_case(name.trim()))
}

pub fn is_plugin(name: &str) -> bool {
    let l = name.to_ascii_lowercase();
    l.ends_with(".esp") || l.ends_with(".esm") || l.ends_with(".esl")
}

// ---------- plugin headers ----------

#[derive(Debug, Default, Clone, PartialEq)]
pub struct Header {
    pub master: bool,
    pub light: bool,
    pub masters: Vec<String>,
}

/// Read a plugin's TES4 header: its master flag and the masters it needs.
pub fn header(path: &Path) -> Option<Header> {
    let mut f = fs::File::open(path).ok()?;
    let mut head = [0u8; 24];
    f.read_exact(&mut head).ok()?;
    if &head[0..4] != b"TES4" {
        return None;
    }
    let size = u32::from_le_bytes(head[4..8].try_into().ok()?) as usize;
    let flags = u32::from_le_bytes(head[8..12].try_into().ok()?);
    // Oblivion's record header is 20 bytes, later games' 24.
    let oblivion = &head[20..24] == b"HEDR";
    let mut data = vec![0u8; size.min(1 << 20)];
    if oblivion {
        data[..4].copy_from_slice(&head[20..24]);
        f.read_exact(&mut data[4..]).ok()?;
    } else {
        f.read_exact(&mut data).ok()?;
    }
    let lower = path.file_name()?.to_string_lossy().to_ascii_lowercase();
    let mut h = Header {
        master: flags & 1 != 0 || !lower.ends_with(".esp"),
        light: lower.ends_with(".esl") || (!oblivion && flags & 0x200 != 0),
        masters: Vec::new(),
    };
    let mut i = 0;
    while i + 6 <= data.len() {
        let kind = &data[i..i + 4];
        let len = u16::from_le_bytes([data[i + 4], data[i + 5]]) as usize;
        let body = data.get(i + 6..i + 6 + len)?;
        if kind == b"MAST" {
            let end = body.iter().position(|b| *b == 0).unwrap_or(body.len());
            h.masters
                .push(String::from_utf8_lossy(&body[..end]).into_owned());
        }
        i += 6 + len;
    }
    Some(h)
}

// ---------- load order ----------

/// (plugin, active) in load order. `present` says whether a plugin file exists.
pub fn load_order(
    game: &BGame,
    plugins_txt: &str,
    loadorder_txt: Option<&str>,
    ccc: Option<&str>,
    present: &dyn Fn(&str) -> bool,
) -> Vec<(String, bool)> {
    let mut out: Vec<(String, bool)> = Vec::new();
    let mut seen = HashSet::new();
    let mut add = |name: &str, active: bool, out: &mut Vec<(String, bool)>| {
        if is_plugin(name) && seen.insert(name.to_ascii_lowercase()) {
            out.push((name.to_string(), active));
        }
    };
    for b in game.base {
        if present(b) {
            add(b, true, &mut out);
        }
    }
    for l in ccc.unwrap_or("").lines().map(str::trim) {
        if present(l) {
            add(l, true, &mut out);
        }
    }
    let lines = |t: &str| {
        t.lines()
            .map(str::trim)
            .filter(|l| !l.is_empty() && !l.starts_with('#'))
            .map(str::to_string)
            .collect::<Vec<_>>()
    };
    if game.star {
        for l in lines(plugins_txt) {
            match l.strip_prefix('*') {
                Some(n) => add(n, true, &mut out),
                None => add(&l, false, &mut out),
            }
        }
    } else {
        let active: HashSet<String> = lines(plugins_txt)
            .iter()
            .map(|l| l.to_ascii_lowercase())
            .collect();
        let order = loadorder_txt
            .map(lines)
            .unwrap_or_else(|| lines(plugins_txt));
        for l in order {
            let on = active.contains(&l.to_ascii_lowercase());
            add(&l, on, &mut out);
        }
    }
    out
}

// ---------- LOOT masterlist ----------

/// What LOOT's masterlist says about one plugin (only plain, unconditional notes).
#[derive(Debug, Default, Clone)]
pub struct LootInfo {
    pub req: Vec<String>,
    pub inc: Vec<String>,
    pub msgs: Vec<String>,
    /// (CRC, cleaning tool) of known dirty versions.
    pub dirty: Vec<(u32, String)>,
}

/// LOOT reads the masterlist with its "prelude" file pasted in (it holds shared messages).
pub fn splice_prelude(masterlist: &str, prelude: &str) -> String {
    let mut out = String::with_capacity(masterlist.len() + prelude.len());
    let mut skipping = false;
    for line in masterlist.lines() {
        if skipping {
            let top = line
                .chars()
                .next()
                .is_some_and(|c| !c.is_whitespace() && c != '#');
            if !top {
                continue;
            }
            skipping = false;
        }
        if line.starts_with("prelude:") {
            out.push_str("prelude:\n");
            for p in prelude.lines() {
                out.push_str("  ");
                out.push_str(p);
                out.push('\n');
            }
            skipping = true;
            continue;
        }
        out.push_str(line);
        out.push('\n');
    }
    out
}

fn text_of(v: &Y) -> Option<String> {
    match v {
        Y::String(s) => Some(s.clone()),
        Y::Sequence(list) => list
            .iter()
            .find(|c| {
                c.get("lang")
                    .and_then(Y::as_str)
                    .is_none_or(|l| l.starts_with("en"))
            })
            .or_else(|| list.first())
            .and_then(|c| c.get("text").and_then(Y::as_str).map(str::to_string)),
        _ => None,
    }
}

fn file_name(v: &Y) -> Option<String> {
    match v {
        Y::String(s) => Some(s.clone()),
        Y::Mapping(_) if v.get("condition").is_none() => {
            let n = v.get("name")?.as_str()?;
            Some(
                v.get("display")
                    .and_then(Y::as_str)
                    .map(|d| format!("{d} ({n})"))
                    .unwrap_or_else(|| n.to_string()),
            )
        }
        _ => None,
    }
}

/// Plain (non-pattern) plugin names -> what LOOT says about them.
pub fn parse_masterlist(text: &str) -> HashMap<String, LootInfo> {
    let mut out = HashMap::new();
    let Ok(doc) = serde_yaml::from_str::<Y>(text) else {
        return out;
    };
    for p in doc
        .get("plugins")
        .and_then(Y::as_sequence)
        .into_iter()
        .flatten()
    {
        let Some(name) = p.get("name").and_then(Y::as_str) else {
            continue;
        };
        if name.contains(['\\', '*', '?', '[', '(', '|', '^', '$', '+']) {
            continue; // a pattern; skipped
        }
        let mut info = LootInfo::default();
        let list = |k: &str| {
            p.get(k)
                .and_then(Y::as_sequence)
                .cloned()
                .unwrap_or_default()
        };
        info.req = list("req").iter().filter_map(file_name).collect();
        info.inc = list("inc").iter().filter_map(file_name).collect();
        for m in list("msg") {
            let kind = m.get("type").and_then(Y::as_str).unwrap_or("say");
            if kind == "say" || m.get("condition").is_some() {
                continue;
            }
            if let Some(mut t) = m.get("content").and_then(text_of) {
                for (i, s) in m
                    .get("subs")
                    .and_then(Y::as_sequence)
                    .into_iter()
                    .flatten()
                    .enumerate()
                {
                    if let Some(s) = s.as_str() {
                        t = t
                            .replace(&format!("{{{i}}}"), s)
                            .replace(&format!("%{}%", i + 1), s);
                    }
                }
                info.msgs.push(t);
            }
        }
        for d in list("dirty") {
            let crc = match d.get("crc") {
                Some(Y::Number(n)) => n.as_u64().map(|n| n as u32),
                Some(Y::String(s)) => u32::from_str_radix(s.trim_start_matches("0x"), 16).ok(),
                _ => None,
            };
            if let Some(crc) = crc {
                out_dirty(
                    &mut info,
                    crc,
                    d.get("util").and_then(Y::as_str).unwrap_or("xEdit"),
                );
            }
        }
        if !(info.req.is_empty()
            && info.inc.is_empty()
            && info.msgs.is_empty()
            && info.dirty.is_empty())
        {
            out.insert(name.to_ascii_lowercase(), info);
        }
    }
    out
}

fn out_dirty(info: &mut LootInfo, crc: u32, util: &str) {
    info.dirty.push((crc, util.to_string()));
}

/// LOOT's masterlist for this game, from LOOT's own data folder (if LOOT is installed).
pub fn masterlist(game: &BGame, loot_roots: &[PathBuf]) -> Option<HashMap<String, LootInfo>> {
    for root in loot_roots {
        for folder in game.loot {
            let ml = root.join("games").join(folder).join("masterlist.yaml");
            if let Ok(text) = fs::read_to_string(&ml) {
                let prelude =
                    fs::read_to_string(root.join("prelude/prelude.yaml")).unwrap_or_default();
                return Some(parse_masterlist(&splice_prelude(&text, &prelude)));
            }
        }
    }
    None
}

pub fn crc32(path: &Path) -> Option<u32> {
    let data = fs::read(path).ok()?;
    let mut crc = !0u32;
    for b in data {
        crc ^= b as u32;
        for _ in 0..8 {
            crc = if crc & 1 != 0 {
                (crc >> 1) ^ 0xEDB8_8320
            } else {
                crc >> 1
            };
        }
    }
    Some(!crc)
}

// ---------- the check ----------

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Plugin {
    pub name: String,
    pub active: bool,
    pub master: bool,
    pub light: bool,
    pub masters: Vec<String>,
    /// Problems and LOOT notes, in plain words.
    pub warnings: Vec<String>,
    pub notes: Vec<String>,
}

/// Build the plugin list with warnings. `find` gives a plugin's file path.
pub fn check(
    order: &[(String, bool)],
    find: &dyn Fn(&str) -> Option<PathBuf>,
    loot: Option<&HashMap<String, LootInfo>>,
) -> Vec<Plugin> {
    let pos: HashMap<String, usize> = order
        .iter()
        .enumerate()
        .filter(|(_, (_, a))| *a)
        .map(|(i, (n, _))| (n.to_ascii_lowercase(), i))
        .collect();
    order
        .iter()
        .enumerate()
        .map(|(i, (name, active))| {
            let path = find(name);
            let h = path.as_deref().and_then(header).unwrap_or_default();
            let mut warnings = Vec::new();
            let mut notes = Vec::new();
            if path.is_none() {
                warnings.push("The plugin file is missing.".to_string());
            }
            if *active {
                for m in &h.masters {
                    match pos.get(&m.to_ascii_lowercase()) {
                        None => warnings.push(format!("Needs {m}, which isn't active.")),
                        Some(&p) if p > i => warnings.push(format!("Loads before its master {m}.")),
                        _ => {}
                    }
                }
            }
            if let (Some(info), true) = (
                loot.and_then(|l| l.get(&name.to_ascii_lowercase())),
                *active,
            ) {
                for r in &info.req {
                    let file = r
                        .rsplit_once(" (")
                        .map(|(_, f)| f.trim_end_matches(')'))
                        .unwrap_or(r);
                    if !pos.contains_key(&file.to_ascii_lowercase()) && find(file).is_none() {
                        warnings.push(format!("LOOT: needs {r}."));
                    }
                }
                for c in &info.inc {
                    let file = c
                        .rsplit_once(" (")
                        .map(|(_, f)| f.trim_end_matches(')'))
                        .unwrap_or(c);
                    if pos.contains_key(&file.to_ascii_lowercase()) {
                        warnings.push(format!("LOOT: doesn't work with {c}."));
                    }
                }
                if !info.dirty.is_empty() {
                    if let Some(crc) = path.as_deref().and_then(crc32) {
                        if let Some((_, util)) = info.dirty.iter().find(|(c, _)| *c == crc) {
                            warnings
                                .push(format!("LOOT: this version should be cleaned with {util}."));
                        }
                    }
                }
                notes.extend(info.msgs.iter().cloned());
            }
            Plugin {
                name: name.clone(),
                active: *active,
                master: h.master,
                light: h.light,
                masters: h.masters,
                warnings,
                notes,
            }
        })
        .collect()
}

/// Plugin files in a folder, lowercase name -> path.
pub fn plugins_in(dir: &Path, into: &mut HashMap<String, PathBuf>) {
    for e in fs::read_dir(dir).into_iter().flatten().flatten() {
        let n = e.file_name().to_string_lossy().to_string();
        if is_plugin(&n) && e.path().is_file() {
            into.insert(n.to_ascii_lowercase(), e.path());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn plugin(dir: &Path, name: &str, flags: u32, masters: &[&str]) {
        let mut body = Vec::new();
        body.extend(b"HEDR");
        body.extend(12u16.to_le_bytes());
        body.extend([0u8; 12]);
        for m in masters {
            body.extend(b"MAST");
            body.extend(((m.len() + 1) as u16).to_le_bytes());
            body.extend(m.as_bytes());
            body.push(0);
            body.extend(b"DATA");
            body.extend(8u16.to_le_bytes());
            body.extend([0u8; 8]);
        }
        let mut f = Vec::new();
        f.extend(b"TES4");
        f.extend((body.len() as u32).to_le_bytes());
        f.extend(flags.to_le_bytes());
        f.extend([0u8; 12]);
        f.extend(body);
        fs::write(dir.join(name), f).unwrap();
    }

    #[test]
    fn reads_headers_and_finds_problems() {
        let dir = std::env::temp_dir().join(format!("rh-beth-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        plugin(&dir, "Skyrim.esm", 1, &[]);
        plugin(&dir, "Update.esm", 1, &["Skyrim.esm"]);
        plugin(&dir, "A.esp", 0, &["Skyrim.esm", "B.esm"]);
        plugin(&dir, "B.esm", 1, &["Skyrim.esm"]);
        plugin(&dir, "C.esp", 0x200, &["Missing.esm"]);
        let h = header(&dir.join("A.esp")).unwrap();
        assert_eq!(h.masters, ["Skyrim.esm", "B.esm"]);
        assert!(!h.master && header(&dir.join("C.esp")).unwrap().light);

        let mut files = HashMap::new();
        plugins_in(&dir, &mut files);
        let game = by_steam("489830").unwrap();
        let present = |n: &str| files.contains_key(&n.to_ascii_lowercase());
        let order = load_order(
            game,
            "# comment\n*A.esp\n*B.esm\n*C.esp\nOff.esp\n",
            None,
            None,
            &present,
        );
        let names: Vec<_> = order.iter().map(|(n, _)| n.as_str()).collect();
        assert_eq!(
            names,
            [
                "Skyrim.esm",
                "Update.esm",
                "A.esp",
                "B.esm",
                "C.esp",
                "Off.esp"
            ]
        );
        let find = |n: &str| files.get(&n.to_ascii_lowercase()).cloned();
        let mut loot = HashMap::new();
        loot.insert(
            "b.esm".to_string(),
            LootInfo {
                inc: vec!["C.esp".into()],
                msgs: vec!["Hi".into()],
                ..Default::default()
            },
        );
        let list = check(&order, &find, Some(&loot));
        assert_eq!(list[2].warnings, ["Loads before its master B.esm."]);
        assert_eq!(list[3].warnings, ["LOOT: doesn't work with C.esp."]);
        assert_eq!(list[3].notes, ["Hi"]);
        assert_eq!(list[4].warnings, ["Needs Missing.esm, which isn't active."]);
        assert_eq!(list[5].warnings, ["The plugin file is missing."]);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn masterlist_with_prelude() {
        let prelude = "common:\n  - &cleanIt\n    type: warn\n    content: 'Clean it with {0}.'\n    subs: [ 'SSEEdit' ]\n";
        let ml = "prelude:\n  # replaced\n  x: 1\nplugins:\n  - name: 'Foo.esp'\n    msg: [ *cleanIt ]\n    req: [ 'Bar.esm', { name: 'Baz.esp', display: 'Baz' } ]\n    dirty:\n      - crc: 0x1234ABCD\n        util: 'SSEEdit v4'\n  - name: 'Pat.*\\.esp'\n    msg: [ *cleanIt ]\n";
        let m = parse_masterlist(&splice_prelude(ml, prelude));
        let foo = &m["foo.esp"];
        assert_eq!(foo.msgs, ["Clean it with SSEEdit."]);
        assert_eq!(foo.req, ["Bar.esm", "Baz (Baz.esp)"]);
        assert_eq!(foo.dirty, [(0x1234ABCD, "SSEEdit v4".to_string())]);
        assert_eq!(m.len(), 1);
    }

    #[test]
    fn crc_matches_known_value() {
        let p = std::env::temp_dir().join(format!("rh-crc-{}", std::process::id()));
        fs::write(&p, "123456789").unwrap();
        assert_eq!(crc32(&p), Some(0xCBF4_3926));
        let _ = fs::remove_file(p);
    }
}
