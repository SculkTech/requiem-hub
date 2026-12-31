//! Mod manager / launcher registry, detection and launching (spec §8).
//!
//! Safety rules:
//! - Only tools from the built-in registry can be launched.
//! - The exe is either found by detection or picked by the user in a native
//!   file dialog. The webview can never hand us a path to run.
//! - Programs start with an argument list, never through a shell.

use crate::config::ToolCfg;
use crate::models::{LaunchSpec, OsSupport, ToolInfo};
use serde::Deserialize;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

#[derive(Deserialize, Clone, Debug, Default)]
#[serde(default)]
pub struct WinRules {
    pub registry_display_names: Vec<String>,
    pub paths: Vec<String>,
}

#[derive(Deserialize, Clone, Debug, Default)]
#[serde(default)]
pub struct LinuxRules {
    pub desktop_ids: Vec<String>,
    pub flatpak_ids: Vec<String>,
    pub paths: Vec<String>,
    pub exec: Vec<String>,
}

#[derive(Deserialize, Clone, Debug)]
pub struct ToolDef {
    pub id: String,
    pub name: String,
    pub kind: String,
    #[serde(default)]
    pub bind_games: Vec<String>,
    pub os: OsSupport,
    #[serde(default)]
    #[cfg_attr(not(windows), allow(dead_code))]
    pub windows: WinRules,
    #[serde(default)]
    #[cfg_attr(windows, allow(dead_code))]
    pub linux: LinuxRules,
}

#[derive(Deserialize)]
struct Registry {
    tool: Vec<ToolDef>,
}

pub fn registry() -> Vec<ToolDef> {
    let reg: Registry = toml::from_str(include_str!("tools.registry.toml"))
        .expect("built-in tools.registry.toml is valid");
    reg.tool
}

pub fn find_def(id: &str) -> Option<ToolDef> {
    registry().into_iter().find(|t| t.id == id)
}

/// Where a tool was found and how to start it.
#[derive(Debug, Clone)]
pub struct Found {
    pub via: &'static str,
    pub location: String,
    pub launch: LaunchSpec,
}

fn exec_of(p: &Path) -> LaunchSpec {
    LaunchSpec::Exec {
        exe: p.display().to_string(),
        args: vec![],
    }
}

/// Look up a program name on PATH.
pub fn which(name: &str) -> Option<PathBuf> {
    let path = std::env::var_os("PATH")?;
    let exts: Vec<String> = if cfg!(windows) {
        vec![".exe".into(), String::new()]
    } else {
        vec![String::new()]
    };
    std::env::split_paths(&path).find_map(|dir| {
        exts.iter()
            .map(|e| dir.join(format!("{name}{e}")))
            .find(|p| p.is_file())
    })
}

/// Whether a program is installed on your system (looks outside the Flatpak sandbox too).
pub fn on_host(name: &str) -> bool {
    if std::env::var_os("FLATPAK_ID").is_none() {
        return which(name).is_some();
    }
    let mut c = Command::new("which");
    c.arg(name);
    host(c).output().is_ok_and(|o| o.status.success())
}

#[cfg(not(windows))]
fn expand_home(p: &str) -> PathBuf {
    match (p.strip_prefix("~/"), std::env::var_os("HOME")) {
        (Some(rest), Some(home)) => PathBuf::from(home).join(rest),
        _ => PathBuf::from(p),
    }
}

/// Expand a path whose last part may contain one `*`, newest match wins.
#[cfg(not(windows))]
fn glob_one(pattern: &Path) -> Option<PathBuf> {
    let name = pattern.file_name()?.to_string_lossy().to_string();
    if !name.contains('*') {
        return pattern.is_file().then(|| pattern.to_path_buf());
    }
    let (pre, post) = name.split_once('*')?;
    let dir = pattern.parent()?;
    std::fs::read_dir(dir)
        .ok()?
        .flatten()
        .filter(|e| {
            let n = e.file_name().to_string_lossy().to_string();
            n.starts_with(pre) && n.ends_with(post) && e.path().is_file()
        })
        .max_by_key(|e| e.metadata().and_then(|m| m.modified()).ok())
        .map(|e| e.path())
}

#[cfg(not(windows))]
fn flatpak_installed(app_id: &str) -> Option<PathBuf> {
    let mut dirs = vec![PathBuf::from("/var/lib/flatpak/app")];
    if let Some(home) = std::env::var_os("HOME") {
        dirs.push(PathBuf::from(home).join(".local/share/flatpak/app"));
    }
    dirs.into_iter()
        .map(|d| d.join(app_id))
        .find(|p| p.join("current").exists())
}

#[cfg(not(windows))]
fn desktop_file(id: &str) -> Option<PathBuf> {
    let mut dirs = vec![
        PathBuf::from("/usr/share/applications"),
        PathBuf::from("/usr/local/share/applications"),
    ];
    if let Some(home) = std::env::var_os("HOME") {
        dirs.push(PathBuf::from(&home).join(".local/share/applications"));
    }
    dirs.into_iter().map(|d| d.join(id)).find(|p| p.is_file())
}

/// Read the Exec= line of a .desktop file into an argument list (field codes like %U dropped).
#[cfg(not(windows))]
fn desktop_exec(file: &Path) -> Option<Vec<String>> {
    let text = std::fs::read_to_string(file).ok()?;
    let line = text
        .lines()
        .skip_while(|l| l.trim() != "[Desktop Entry]")
        .find_map(|l| l.strip_prefix("Exec="))?;
    let mut args = Vec::new();
    let mut cur = String::new();
    let mut quoted = false;
    for c in line.chars() {
        match c {
            '"' => quoted = !quoted,
            ' ' if !quoted => {
                if !cur.is_empty() {
                    args.push(std::mem::take(&mut cur));
                }
            }
            _ => cur.push(c),
        }
    }
    if !cur.is_empty() {
        args.push(cur);
    }
    args.retain(|a| !(a.len() == 2 && a.starts_with('%')));
    (!args.is_empty()).then_some(args)
}

#[cfg(not(windows))]
pub fn detect(def: &ToolDef) -> Option<Found> {
    let r = &def.linux;
    for id in &r.flatpak_ids {
        if let Some(p) = flatpak_installed(id) {
            return Some(Found {
                via: "flatpak",
                location: p.display().to_string(),
                launch: LaunchSpec::Flatpak {
                    app_id: id.clone(),
                    args: vec![],
                },
            });
        }
    }
    for id in &r.desktop_ids {
        if let Some(f) = desktop_file(id) {
            if let Some(mut args) = desktop_exec(&f) {
                let exe = args.remove(0);
                return Some(Found {
                    via: "desktop",
                    location: f.display().to_string(),
                    launch: LaunchSpec::Exec { exe, args },
                });
            }
        }
    }
    for p in &r.paths {
        if let Some(found) = glob_one(&expand_home(p)) {
            return Some(Found {
                via: "path",
                location: found.display().to_string(),
                launch: exec_of(&found),
            });
        }
    }
    if let Some(name) = r.exec.first() {
        if let Some(p) = which(name) {
            return Some(Found {
                via: "path",
                location: p.display().to_string(),
                launch: exec_of(&p),
            });
        }
    }
    None
}

#[cfg(windows)]
fn expand_env(p: &str) -> PathBuf {
    let mut out = String::new();
    let mut rest = p;
    while let Some(start) = rest.find('%') {
        out.push_str(&rest[..start]);
        let after = &rest[start + 1..];
        match after.find('%') {
            Some(end) => {
                let var = &after[..end];
                out.push_str(&std::env::var(var).unwrap_or_default());
                rest = &after[end + 1..];
            }
            None => {
                out.push_str(&rest[start..]);
                rest = "";
            }
        }
    }
    out.push_str(rest);
    PathBuf::from(out)
}

/// Search the Windows "Apps & features" list (Uninstall keys) for a display name.
#[cfg(windows)]
fn uninstall_lookup(names: &[String]) -> Option<PathBuf> {
    use winreg::enums::{
        HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ, KEY_WOW64_32KEY, KEY_WOW64_64KEY,
    };
    use winreg::RegKey;
    const KEY: &str = "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall";
    let roots = [
        (
            RegKey::predef(HKEY_LOCAL_MACHINE),
            KEY_READ | KEY_WOW64_64KEY,
        ),
        (
            RegKey::predef(HKEY_LOCAL_MACHINE),
            KEY_READ | KEY_WOW64_32KEY,
        ),
        (RegKey::predef(HKEY_CURRENT_USER), KEY_READ),
    ];
    for (root, flags) in roots {
        let Ok(un) = root.open_subkey_with_flags(KEY, flags) else {
            continue;
        };
        for sub in un.enum_keys().flatten() {
            let Ok(k) = un.open_subkey_with_flags(&sub, flags) else {
                continue;
            };
            let Ok(dn) = k.get_value::<String, _>("DisplayName") else {
                continue;
            };
            if !names.iter().any(|n| {
                dn.eq_ignore_ascii_case(n)
                    || dn
                        .to_lowercase()
                        .starts_with(&format!("{} ", n.to_lowercase()))
            }) {
                continue;
            }
            if let Ok(icon) = k.get_value::<String, _>("DisplayIcon") {
                let icon = icon
                    .split(',')
                    .next()
                    .unwrap_or("")
                    .trim_matches('"')
                    .to_string();
                let p = PathBuf::from(&icon);
                if p.extension().is_some_and(|e| e.eq_ignore_ascii_case("exe")) && p.is_file() {
                    return Some(p);
                }
            }
            if let Ok(loc) = k.get_value::<String, _>("InstallLocation") {
                let dir = PathBuf::from(loc.trim_matches('"'));
                if let Ok(rd) = std::fs::read_dir(&dir) {
                    let exe = rd.flatten().map(|e| e.path()).find(|p| {
                        p.extension().is_some_and(|e| e.eq_ignore_ascii_case("exe"))
                            && !p.file_name().is_some_and(|n| {
                                n.to_string_lossy().to_lowercase().starts_with("unins")
                            })
                    });
                    if let Some(exe) = exe {
                        return Some(exe);
                    }
                }
            }
        }
    }
    None
}

#[cfg(windows)]
pub fn detect(def: &ToolDef) -> Option<Found> {
    let r = &def.windows;
    for p in &r.paths {
        let p = expand_env(p);
        if p.is_file() {
            return Some(Found {
                via: "path",
                location: p.display().to_string(),
                launch: exec_of(&p),
            });
        }
    }
    if !r.registry_display_names.is_empty() {
        if let Some(p) = uninstall_lookup(&r.registry_display_names) {
            return Some(Found {
                via: "registry",
                location: p.display().to_string(),
                launch: exec_of(&p),
            });
        }
    }
    None
}

fn supported_here(def: &ToolDef) -> bool {
    if cfg!(windows) {
        def.os.windows
    } else {
        def.os.linux
    }
}

// ---------- other drives ----------

/// Program file names a tool can have, e.g. "prismlauncher.exe" (lower case).
fn exe_names(def: &ToolDef) -> Vec<String> {
    let mut v: Vec<String> = if cfg!(windows) {
        def.windows
            .paths
            .iter()
            .filter_map(|p| p.rsplit(['\\', '/']).next().map(str::to_lowercase))
            .collect()
    } else {
        def.linux.exec.iter().map(|e| e.to_lowercase()).collect()
    };
    v.retain(|n| !n.contains('*') && !n.is_empty());
    v.sort();
    v.dedup();
    v
}

/// Top folders of every other drive: D:\ E:\ ... on Windows, /mnt and /media mounts on Linux.
fn drive_roots() -> Vec<PathBuf> {
    if cfg!(windows) {
        (b'C'..=b'Z')
            .map(|c| PathBuf::from(format!("{}:\\", c as char)))
            .filter(|p| p.is_dir())
            .collect()
    } else {
        let mut v = Vec::new();
        for base in ["/mnt", "/media", "/run/media"] {
            for e in std::fs::read_dir(base).into_iter().flatten().flatten() {
                let p = e.path();
                if base == "/mnt" {
                    v.push(p);
                } else {
                    // /media/<user>/<drive>
                    v.extend(
                        std::fs::read_dir(&p)
                            .into_iter()
                            .flatten()
                            .flatten()
                            .map(|d| d.path()),
                    );
                }
            }
        }
        v
    }
}

/// Folders never worth walking (huge, or system-owned).
fn skip_dir(name: &str) -> bool {
    let n = name.to_lowercase();
    n.starts_with('$')
        || n.starts_with('.')
        || [
            "windows",
            "system volume information",
            "programdata",
            "recovery",
            "steamapps",
            "node_modules",
            "xboxgames",
            "windowsapps",
            "msocache",
            "perflogs",
        ]
        .contains(&n.as_str())
}

/// Walk each drive a few folders deep looking for the given program names.
/// Bounded so a big drive can't stall the hub. Cached for a minute.
fn drive_index() -> std::collections::HashMap<String, PathBuf> {
    use std::collections::HashMap;
    use std::sync::{Mutex, OnceLock};
    use std::time::{Duration, Instant};
    type Index = Option<(Instant, HashMap<String, PathBuf>)>;
    static CACHE: OnceLock<Mutex<Index>> = OnceLock::new();
    let cell = CACHE.get_or_init(|| Mutex::new(None));
    if let Ok(g) = cell.lock() {
        if let Some((at, map)) = g.as_ref() {
            // Programs rarely move: reuse the index for 30 minutes as long as what it
            // found is still there, so launching a tool never waits on a drive scan.
            if at.elapsed() < Duration::from_secs(30 * 60) && map.values().all(|p| p.is_file()) {
                return map.clone();
            }
        }
    }
    let wanted: std::collections::HashSet<String> = registry().iter().flat_map(exe_names).collect();
    let mut found = HashMap::new();
    let mut budget = 40_000usize; // folders to look in, in total
    let mut queue: std::collections::VecDeque<(PathBuf, u8)> =
        drive_roots().into_iter().map(|r| (r, 0)).collect();
    while let Some((dir, depth)) = queue.pop_front() {
        if budget == 0 {
            break;
        }
        budget -= 1;
        let Ok(rd) = std::fs::read_dir(&dir) else {
            continue;
        };
        for e in rd.flatten() {
            let Ok(ft) = e.file_type() else { continue };
            let name = e.file_name().to_string_lossy().to_string();
            if ft.is_dir() {
                if depth < 3 && !skip_dir(&name) {
                    queue.push_back((e.path(), depth + 1));
                }
            } else if ft.is_file() {
                let low = name.to_lowercase();
                if wanted.contains(&low) {
                    found.entry(low).or_insert_with(|| e.path());
                }
            }
        }
    }
    if let Ok(mut g) = cell.lock() {
        *g = Some((Instant::now(), found.clone()));
    }
    found
}

/// Resolve how to start a tool: the user's chosen exe wins, then detection, then other drives.
pub fn resolve(def: &ToolDef, cfg: Option<&ToolCfg>) -> Option<Found> {
    if let Some(exe) = cfg.map(|c| c.exe.trim()).filter(|e| !e.is_empty()) {
        let p = PathBuf::from(exe);
        if p.is_file() {
            return Some(Found {
                via: "user",
                location: exe.to_string(),
                launch: exec_of(&p),
            });
        }
    }
    detect(def).or_else(|| {
        // Not in the usual places: look on the other drives (D:\, E:\, ...).
        let index = drive_index();
        exe_names(def)
            .iter()
            .find_map(|n| index.get(n))
            .map(|p| Found {
                via: "drive",
                location: p.display().to_string(),
                launch: exec_of(p),
            })
    })
}

pub fn list(cfgs: &BTreeMap<String, ToolCfg>) -> Vec<ToolInfo> {
    registry()
        .into_iter()
        .map(|def| {
            let cfg = cfgs.get(&def.id);
            let found = resolve(&def, cfg);
            ToolInfo {
                supported_here: supported_here(&def)
                    || found.as_ref().is_some_and(|f| f.via == "user"),
                detected: found.is_some(),
                detected_via: found.as_ref().map(|f| f.via.to_string()),
                location: found.map(|f| f.location),
                enabled: cfg.map(|c| c.enabled).unwrap_or(true),
                pinned: cfg.map(|c| c.pinned).unwrap_or(false),
                bound_game_ids: def.bind_games.clone(),
                id: def.id,
                name: def.name,
                kind: def.kind,
                os: def.os,
            }
        })
        .collect()
}

/// Start a program from a LaunchSpec. Exec/Flatpak spawn directly (no shell);
/// URIs are handled by the caller through the opener plugin.
pub fn spawn(spec: &LaunchSpec) -> Result<u32, String> {
    spawn_with(spec, &[], None)
}

/// Like `spawn`, with extra environment variables and an optional start folder
/// (per-game launch options).
/// Inside the Flatpak the hub runs in a sandbox, so programs start on the real
/// system through `flatpak-spawn --host` (same program, arguments, folder and settings).
pub fn host(cmd: Command) -> Command {
    if cfg!(windows) || std::env::var_os("FLATPAK_ID").is_none() {
        return cmd;
    }
    let mut c = Command::new("flatpak-spawn");
    c.arg("--host");
    if let Some(d) = cmd.get_current_dir() {
        c.arg(format!("--directory={}", d.display()));
    }
    for (k, v) in cmd.get_envs() {
        if let Some(v) = v {
            c.arg(format!(
                "--env={}={}",
                k.to_string_lossy(),
                v.to_string_lossy()
            ));
        }
    }
    c.arg(cmd.get_program()).args(cmd.get_args());
    c
}

pub fn spawn_with(
    spec: &LaunchSpec,
    env: &[(String, String)],
    cwd: Option<&std::path::Path>,
) -> Result<u32, String> {
    let mut cmd = match spec {
        LaunchSpec::Exec { exe, args } => {
            let path = PathBuf::from(exe);
            // On Linux a picked Windows .exe runs through Wine if it's installed.
            let mut c = if cfg!(not(windows))
                && path
                    .extension()
                    .is_some_and(|e| e.eq_ignore_ascii_case("exe"))
            {
                let wine =
                    which("wine").ok_or("This is a Windows program and Wine isn't installed.")?;
                let mut c = Command::new(wine);
                c.arg(&path);
                c
            } else {
                Command::new(&path)
            };
            c.args(args);
            if let Some(dir) = path.parent().filter(|d| d.is_dir()) {
                c.current_dir(dir);
            }
            c
        }
        LaunchSpec::Flatpak { app_id, args } => {
            let mut c = Command::new("flatpak");
            c.arg("run").arg(app_id).args(args);
            c
        }
        LaunchSpec::Uri { .. } | LaunchSpec::Tool { .. } => {
            return Err("This kind of launch is handled elsewhere".into())
        }
    };
    cmd.envs(env.iter().map(|(k, v)| (k, v)));
    if let Some(dir) = cwd.filter(|d| d.is_dir()) {
        cmd.current_dir(dir);
    }
    let mut cmd = host(cmd);
    cmd.stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const DETACHED_PROCESS: u32 = 0x0000_0008;
        cmd.creation_flags(DETACHED_PROCESS);
    }
    cmd.spawn().map(|c| c.id()).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn registry_parses_and_ids_are_unique() {
        let reg = registry();
        assert!(reg.len() >= 10);
        let mut ids: Vec<_> = reg.iter().map(|t| t.id.clone()).collect();
        ids.sort();
        ids.dedup();
        assert_eq!(ids.len(), reg.len());
        let rimsort = reg.iter().find(|t| t.id == "rimsort").unwrap();
        assert_eq!(rimsort.bind_games, vec!["steam:294100"]);
    }

    #[test]
    fn user_exe_wins_and_missing_exe_is_ignored() {
        let def = find_def("vortex").unwrap();
        let t = tempfile::tempdir().unwrap();
        let exe = t.path().join("Vortex.exe");
        std::fs::write(&exe, "x").unwrap();
        let cfg = ToolCfg {
            enabled: true,
            pinned: false,
            exe: exe.display().to_string(),
        };
        assert_eq!(resolve(&def, Some(&cfg)).unwrap().via, "user");
        let gone = ToolCfg {
            exe: "/nope/Vortex.exe".into(),
            ..cfg
        };
        assert!(resolve(&def, Some(&gone)).is_none_or(|f| f.via != "user"));
    }

    #[cfg(not(windows))]
    #[test]
    fn reads_desktop_exec_lines() {
        let t = tempfile::tempdir().unwrap();
        let f = t.path().join("x.desktop");
        std::fs::write(
            &f,
            "[Desktop Entry]\nName=X\nExec=\"/opt/My App/app\" --flag %U\n",
        )
        .unwrap();
        assert_eq!(desktop_exec(&f).unwrap(), vec!["/opt/My App/app", "--flag"]);
    }
}
