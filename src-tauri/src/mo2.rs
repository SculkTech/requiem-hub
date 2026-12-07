//! Mod Organizer 2 instances, including Wabbajack lists and Nolvus (they install a
//! portable Mod Organizer). Read-only: ModOrganizer.ini, each profile's modlist.txt /
//! plugins.txt, and each mod's meta.ini. Changes stay in Mod Organizer.

use serde::Serialize;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

/// "@ByteArray(C:\\Games)" -> "C:\Games".
fn unwrap_value(v: &str) -> String {
    let v = v.trim();
    let v = v
        .strip_prefix("@ByteArray(")
        .and_then(|x| x.strip_suffix(')'))
        .unwrap_or(v);
    v.replace("\\\\", "\\")
}

/// INI as "section/key" (both lowercase) -> value.
pub fn ini(text: &str) -> HashMap<String, String> {
    let mut out = HashMap::new();
    let mut section = String::new();
    for line in text.lines().map(str::trim) {
        if let Some(s) = line.strip_prefix('[').and_then(|l| l.strip_suffix(']')) {
            section = s.to_lowercase();
        } else if let Some((k, v)) = line.split_once('=') {
            out.insert(
                format!("{section}/{}", k.trim().to_lowercase()),
                unwrap_value(v),
            );
        }
    }
    out
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Instance {
    /// The instance folder (where ModOrganizer.ini is); also its id.
    pub dir: String,
    pub name: String,
    pub game: String,
    pub game_dir: String,
    pub mods_dir: String,
    pub downloads_dir: String,
    pub profiles: Vec<String>,
    pub profile: String,
    /// Portable instances carry their own ModOrganizer.exe.
    pub exe: Option<String>,
    /// "Nolvus" for Nolvus installs, else "".
    pub kind: String,
    pub mods_enabled: usize,
    pub mods_total: usize,
    /// Programs set up in Mod Organizer (SKSE, LOOT, the game…), by title.
    pub executables: Vec<String>,
}

pub fn read_instance(dir: &Path) -> Option<Instance> {
    let text = fs::read_to_string(dir.join("ModOrganizer.ini")).ok()?;
    let i = ini(&text);
    let get = |k: &str| i.get(k).cloned().unwrap_or_default();
    let base = Some(get("settings/base_directory"))
        .filter(|s| !s.is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| dir.to_path_buf());
    let sub = |k: &str, def: &str| {
        let v = get(k);
        if v.is_empty() {
            base.join(def)
        } else {
            PathBuf::from(v.replace("%BASE_DIR%", &base.to_string_lossy()))
        }
    };
    let profiles_dir = sub("settings/profiles_directory", "profiles");
    let mut profiles: Vec<String> = fs::read_dir(&profiles_dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| e.path().join("modlist.txt").is_file())
        .map(|e| e.file_name().to_string_lossy().to_string())
        .collect();
    profiles.sort_by_key(|p| p.to_lowercase());
    let selected = get("general/selected_profile");
    let profile = if profiles.contains(&selected) {
        selected
    } else {
        profiles.first().cloned().unwrap_or_default()
    };
    let exe = dir.join("ModOrganizer.exe");
    let mut inst = Instance {
        dir: dir.display().to_string(),
        name: dir
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default(),
        game: get("general/gamename"),
        game_dir: get("general/gamepath"),
        mods_dir: sub("settings/mod_directory", "mods").display().to_string(),
        downloads_dir: sub("settings/download_directory", "downloads")
            .display()
            .to_string(),
        profiles,
        profile,
        exe: exe.is_file().then(|| exe.display().to_string()),
        kind: if dir.to_string_lossy().to_lowercase().contains("nolvus") {
            "Nolvus".into()
        } else {
            String::new()
        },
        mods_enabled: 0,
        mods_total: 0,
        executables: executables(&i),
    };
    // Nolvus keeps MO2 in <instance>\MODS; name it after the instance.
    if inst.kind == "Nolvus" && inst.name.eq_ignore_ascii_case("MODS") {
        if let Some(p) = dir.parent().and_then(|p| p.file_name()) {
            inst.name = p.to_string_lossy().to_string();
        }
    }
    let mods = modlist(&inst, &inst.profile);
    inst.mods_total = mods.len();
    inst.mods_enabled = mods.iter().filter(|m| m.1).count();
    Some(inst)
}

/// Titles from [customExecutables] ("1\\title=SKSE"), in Mod Organizer's order.
fn executables(i: &HashMap<String, String>) -> Vec<String> {
    let mut v: Vec<(u32, String)> = i
        .iter()
        .filter_map(|(k, t)| {
            let n = k
                .strip_prefix("customexecutables/")?
                .strip_suffix("\\title")?
                .parse()
                .ok()?;
            (!t.trim().is_empty()).then(|| (n, t.trim().to_string()))
        })
        .collect();
    v.sort();
    v.into_iter().map(|(_, t)| t).collect()
}

pub fn profile_dir(inst: &Instance, profile: &str) -> Option<PathBuf> {
    if profile.is_empty() || profile.contains(['/', '\\']) || profile.contains("..") {
        return None;
    }
    let text = fs::read_to_string(Path::new(&inst.dir).join("ModOrganizer.ini")).ok()?;
    let i = ini(&text);
    let base = i
        .get("settings/base_directory")
        .filter(|s| !s.is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(&inst.dir));
    let p = i
        .get("settings/profiles_directory")
        .filter(|s| !s.is_empty())
        .map(|v| PathBuf::from(v.replace("%BASE_DIR%", &base.to_string_lossy())))
        .unwrap_or_else(|| base.join("profiles"));
    Some(p.join(profile))
}

/// (mod name, enabled) from lowest to highest priority. Separators and
/// unmanaged entries (DLC, Creation Club) are left out.
pub fn modlist(inst: &Instance, profile: &str) -> Vec<(String, bool)> {
    let Some(text) =
        profile_dir(inst, profile).and_then(|d| fs::read_to_string(d.join("modlist.txt")).ok())
    else {
        return Vec::new();
    };
    parse_modlist(&text)
}

pub fn parse_modlist(text: &str) -> Vec<(String, bool)> {
    // modlist.txt lists the highest priority first.
    let mut v: Vec<(String, bool)> = text
        .lines()
        .map(str::trim)
        .filter_map(|l| {
            let (on, name) = match l.chars().next()? {
                '+' => (true, &l[1..]),
                '-' => (false, &l[1..]),
                _ => return None,
            };
            (!name.ends_with("_separator")).then(|| (name.to_string(), on))
        })
        .collect();
    v.reverse();
    v
}

/// Find instances: Mod Organizer's global ones, Nolvus' usual folders, and ones you added.
pub fn find(local_appdata: Option<&Path>, added: &[PathBuf]) -> Vec<Instance> {
    let mut dirs: Vec<PathBuf> = Vec::new();
    if let Some(la) = local_appdata {
        for e in fs::read_dir(la.join("ModOrganizer"))
            .into_iter()
            .flatten()
            .flatten()
        {
            dirs.push(e.path());
        }
    }
    if cfg!(windows) {
        for d in b'C'..=b'H' {
            for e in fs::read_dir(format!("{}:\\Nolvus\\Instances", d as char))
                .into_iter()
                .flatten()
                .flatten()
            {
                dirs.push(e.path().join("MODS"));
            }
        }
    }
    dirs.extend(added.iter().cloned());
    let mut out: Vec<Instance> = Vec::new();
    for d in dirs {
        if let Some(i) = read_instance(&d) {
            if !out.iter().any(|o| o.dir.eq_ignore_ascii_case(&i.dir)) {
                out.push(i);
            }
        }
    }
    out.sort_by_key(|i| i.name.to_lowercase());
    out
}

// ---------- overlapping files ----------

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Overlap {
    /// The mod whose files are used (higher priority).
    pub winner: String,
    pub loser: String,
    pub files: usize,
    pub example: String,
}

fn walk(root: &Path, dir: &Path, out: &mut Vec<String>, budget: &mut usize) {
    for e in fs::read_dir(dir).into_iter().flatten().flatten() {
        if *budget == 0 {
            return;
        }
        let p = e.path();
        if p.is_dir() {
            walk(root, &p, out, budget);
        } else if let Ok(rel) = p.strip_prefix(root) {
            let r = rel.to_string_lossy().replace('\\', "/").to_lowercase();
            if r != "meta.ini" {
                out.push(r);
                *budget -= 1;
            }
        }
    }
}

/// Files that more than one enabled mod provides, grouped by mod pair (biggest first).
/// Stops after about two million files so huge lists stay quick.
pub fn overlaps(mods_dir: &Path, enabled: &[String]) -> Vec<Overlap> {
    let mut owner: HashMap<String, usize> = HashMap::new();
    let mut pairs: HashMap<(usize, usize), (usize, String)> = HashMap::new();
    let mut budget = 2_000_000usize;
    for (i, m) in enabled.iter().enumerate() {
        let mut files = Vec::new();
        let root = mods_dir.join(m);
        walk(&root, &root, &mut files, &mut budget);
        for f in files {
            if let Some(prev) = owner.insert(f.clone(), i) {
                let e = pairs.entry((i, prev)).or_insert((0, f));
                e.0 += 1;
            }
        }
    }
    let mut v: Vec<Overlap> = pairs
        .into_iter()
        .map(|((w, l), (n, ex))| Overlap {
            winner: enabled[w].clone(),
            loser: enabled[l].clone(),
            files: n,
            example: ex,
        })
        .collect();
    v.sort_by(|a, b| b.files.cmp(&a.files).then(a.winner.cmp(&b.winner)));
    v
}

// ---------- Nexus info from meta.ini ----------

#[derive(Clone, Debug, PartialEq)]
pub struct NexusMod {
    pub name: String,
    pub game: String,
    pub mod_id: u64,
    pub version: String,
    /// What Mod Organizer last saw as newest (it fills this when it checks).
    pub newest: String,
}

pub fn nexus_mods(mods_dir: &Path, enabled: &[String]) -> Vec<NexusMod> {
    enabled
        .iter()
        .filter_map(|m| {
            let i = ini(&fs::read_to_string(mods_dir.join(m).join("meta.ini")).ok()?);
            let repo = i
                .get("general/repository")
                .map(String::as_str)
                .unwrap_or("Nexus");
            let id: u64 = i.get("general/modid")?.parse().ok().filter(|n| *n > 0)?;
            (repo.eq_ignore_ascii_case("nexus")).then(|| NexusMod {
                name: m.clone(),
                game: i.get("general/gamename").cloned().unwrap_or_default(),
                mod_id: id,
                version: i.get("general/version").cloned().unwrap_or_default(),
                newest: i.get("general/newestversion").cloned().unwrap_or_default(),
            })
        })
        .collect()
}

/// Mod Organizer's short game names -> Nexus site names.
pub fn nexus_domain(game: &str) -> String {
    match game.to_lowercase().as_str() {
        "skyrimse" | "skyrimvr" | "skyrim special edition" => "skyrimspecialedition".into(),
        "fallout4" | "fallout4vr" => "fallout4".into(),
        "falloutnv" | "newvegas" => "newvegas".into(),
        "enderalse" | "enderal special edition" => "enderalspecialedition".into(),
        g => g.chars().filter(|c| c.is_ascii_alphanumeric()).collect(),
    }
}

// ---------- Wabbajack install progress ----------

#[derive(Serialize, Clone, Debug, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct WabbajackProgress {
    pub name: String,
    pub version: String,
    pub archives: usize,
    pub archives_done: usize,
    pub download_bytes: u64,
    pub download_bytes_done: u64,
    pub files: usize,
    pub files_done: usize,
}

/// Compare a .wabbajack file (a zip with a "modlist" JSON inside) with what's on disk:
/// how many archives are in the downloads folder and how many files are in place.
pub fn wabbajack_progress(
    file: &Path,
    install: &Path,
    downloads: &Path,
) -> Result<WabbajackProgress, String> {
    let f = fs::File::open(file).map_err(|e| format!("Couldn't open the .wabbajack file ({e})"))?;
    let mut zip =
        zip::ZipArchive::new(f).map_err(|_| "That isn't a .wabbajack file.".to_string())?;
    let entry = zip
        .by_name("modlist")
        .map_err(|_| "That isn't a .wabbajack file.".to_string())?;
    let v: serde_json::Value =
        serde_json::from_reader(std::io::BufReader::new(entry)).map_err(|e| e.to_string())?;
    let s = |k: &str| v.get(k).and_then(|x| x.as_str()).unwrap_or("").to_string();
    let mut p = WabbajackProgress {
        name: s("Name"),
        version: s("Version"),
        ..Default::default()
    };
    for a in v
        .get("Archives")
        .and_then(|x| x.as_array())
        .into_iter()
        .flatten()
    {
        let name = a.get("Name").and_then(|x| x.as_str()).unwrap_or("");
        let size = a.get("Size").and_then(|x| x.as_u64()).unwrap_or(0);
        p.archives += 1;
        p.download_bytes += size;
        if !name.is_empty()
            && !name.contains(['/', '\\'])
            && fs::metadata(downloads.join(name)).is_ok_and(|m| m.len() == size)
        {
            p.archives_done += 1;
            p.download_bytes_done += size;
        }
    }
    for d in v
        .get("Directives")
        .and_then(|x| x.as_array())
        .into_iter()
        .flatten()
    {
        let Some(to) = d.get("To").and_then(|x| x.as_str()) else {
            continue;
        };
        p.files += 1;
        let rel = to.replace('\\', "/");
        if !rel.split('/').any(|c| c == "..") && install.join(&rel).exists() {
            p.files_done += 1;
        }
    }
    Ok(p)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_an_instance() {
        let root = std::env::temp_dir().join(format!("rh-mo2-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let dir = root.join("Nolvus/Instances/Nolvus Ascension/MODS");
        fs::create_dir_all(dir.join("profiles/Main")).unwrap();
        fs::create_dir_all(dir.join("mods/A/textures")).unwrap();
        fs::create_dir_all(dir.join("mods/B/textures")).unwrap();
        fs::write(dir.join("ModOrganizer.ini"), "[General]\ngameName=Skyrim Special Edition\ngamePath=@ByteArray(C:\\\\Games\\\\Skyrim)\nselected_profile=@ByteArray(Main)\n[customExecutables]\nsize=2\n2\\title=LOOT\n1\\title=SKSE\n").unwrap();
        fs::write(
            dir.join("profiles/Main/modlist.txt"),
            "# top = highest\n+B\n-Off\n+Tools_separator\n*DLC: Dawnguard\n+A\n",
        )
        .unwrap();
        fs::write(dir.join("mods/A/textures/x.dds"), "a").unwrap();
        fs::write(dir.join("mods/B/textures/x.dds"), "b").unwrap();
        fs::write(dir.join("mods/A/meta.ini"), "[General]\nmodid=266\nversion=1.0\nnewestVersion=1.2\ngameName=SkyrimSE\nrepository=Nexus\n").unwrap();
        let i = read_instance(&dir).unwrap();
        assert_eq!(
            (i.name.as_str(), i.kind.as_str(), i.profile.as_str()),
            ("Nolvus Ascension", "Nolvus", "Main")
        );
        assert_eq!(i.game_dir, "C:\\Games\\Skyrim");
        assert_eq!((i.mods_enabled, i.mods_total), (2, 3));
        assert_eq!(i.executables, ["SKSE", "LOOT"]);
        let list = modlist(&i, "Main");
        assert_eq!(
            list,
            [
                ("A".to_string(), true),
                ("Off".to_string(), false),
                ("B".to_string(), true)
            ]
        );
        let on: Vec<String> = list.into_iter().filter(|m| m.1).map(|m| m.0).collect();
        let o = overlaps(Path::new(&i.mods_dir), &on);
        assert_eq!(
            o,
            [Overlap {
                winner: "B".into(),
                loser: "A".into(),
                files: 1,
                example: "textures/x.dds".into()
            }]
        );
        let n = nexus_mods(Path::new(&i.mods_dir), &on);
        assert_eq!((n[0].mod_id, n[0].newest.as_str()), (266, "1.2"));
        assert_eq!(nexus_domain(&n[0].game), "skyrimspecialedition");
        assert!(profile_dir(&i, "../x").is_none());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn wabbajack_progress_counts_what_is_there() {
        let root = std::env::temp_dir().join(format!("rh-wj-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("dl")).unwrap();
        fs::create_dir_all(root.join("inst/mods/A")).unwrap();
        fs::write(root.join("dl/a.7z"), "1234").unwrap();
        fs::write(root.join("dl/b.7z"), "12").unwrap(); // still downloading
        fs::write(root.join("inst/mods/A/x.esp"), "x").unwrap();
        let list = r#"{"Name":"Test List","Version":"1.0","Archives":[{"Name":"a.7z","Size":4},{"Name":"b.7z","Size":9}],
            "Directives":[{"To":"mods\\A\\x.esp"},{"To":"mods\\A\\y.esp"},{"To":"..\\evil"}]}"#;
        let file = root.join("t.wabbajack");
        let mut w = zip::ZipWriter::new(fs::File::create(&file).unwrap());
        w.start_file("modlist", zip::write::SimpleFileOptions::default())
            .unwrap();
        std::io::Write::write_all(&mut w, list.as_bytes()).unwrap();
        w.finish().unwrap();
        let p = wabbajack_progress(&file, &root.join("inst"), &root.join("dl")).unwrap();
        assert_eq!(
            (p.archives, p.archives_done, p.download_bytes_done),
            (2, 1, 4)
        );
        assert_eq!((p.files, p.files_done), (3, 1));
        assert_eq!(p.name, "Test List");
        let _ = fs::remove_dir_all(&root);
    }
}
