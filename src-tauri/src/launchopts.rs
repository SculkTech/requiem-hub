//! Per-game launch options, applied only when the hub starts a game (Steam's
//! own settings are never touched): extra arguments, environment variables, and
//! on Linux a Proton or Wine build for Windows games you added yourself.

use crate::config::LaunchOptsCfg;
use crate::models::LaunchSpec;
use serde::Serialize;
use std::path::{Path, PathBuf};

/// Split an argument line like a shell would for quotes only (no variables, no
/// globbing, nothing is ever run through a shell).
pub fn split_args(line: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut cur = String::new();
    let mut quote: Option<char> = None;
    let mut any = false;
    for c in line.chars() {
        match (quote, c) {
            (Some(q), c) if c == q => quote = None,
            (Some(_), c) => cur.push(c),
            (None, '"' | '\'') => {
                quote = Some(c);
                any = true;
            }
            (None, c) if c.is_whitespace() => {
                if any || !cur.is_empty() {
                    out.push(std::mem::take(&mut cur));
                }
                any = false;
            }
            (None, c) => cur.push(c),
        }
    }
    if any || !cur.is_empty() {
        out.push(cur);
    }
    out
}

/// Run a pre/post-launch command line (program + arguments, never through a shell),
/// waiting up to two minutes for it to finish.
pub fn run_hook(line: &str) -> Result<(), String> {
    let mut parts = split_args(line).into_iter();
    let Some(prog) = parts.next() else {
        return Ok(());
    };
    let mut child = std::process::Command::new(&prog)
        .args(parts)
        .spawn()
        .map_err(|e| format!("Couldn't run {prog}: {e}"))?;
    for _ in 0..1200 {
        if child.try_wait().map_err(|e| e.to_string())?.is_some() {
            return Ok(());
        }
        std::thread::sleep(std::time::Duration::from_millis(100));
    }
    Ok(()) // still running: leave it and go on
}

/// One `NAME=value` line, if it is one.
pub fn env_pair(line: &str) -> Option<(String, String)> {
    let (k, v) = line.trim().split_once('=')?;
    let ok = !k.is_empty()
        && k.chars()
            .next()
            .is_some_and(|c| c.is_ascii_alphabetic() || c == '_')
        && k.chars().all(|c| c.is_ascii_alphanumeric() || c == '_');
    ok.then(|| (k.to_string(), v.to_string()))
}

pub fn env_pairs(text: &str) -> Vec<(String, String)> {
    text.lines().filter_map(env_pair).collect()
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Proton {
    pub name: String,
    pub path: String,
    /// A plain Wine build (run as `wine game.exe`) rather than Proton.
    pub wine: bool,
}

/// What runs a Windows game on Linux.
#[derive(Debug, Clone, Copy)]
pub enum Runner<'a> {
    /// `proton run game.exe` with Steam's compat folders.
    Proton {
        script: &'a Path,
        compat: &'a Path,
        client: &'a Path,
    },
    /// `wine game.exe` with its own WINEPREFIX.
    Wine { bin: &'a Path, prefix: &'a Path },
}

/// Wine builds: the system one plus Lutris and Bottles runners (newest name first).
pub fn wines(home: Option<&Path>) -> Vec<Proton> {
    let mut out = Vec::new();
    for sys in ["/usr/bin/wine", "/usr/local/bin/wine"] {
        if Path::new(sys).is_file() {
            out.push(Proton {
                name: "Wine (system)".into(),
                path: sys.into(),
                wine: true,
            });
            break;
        }
    }
    let Some(home) = home else { return out };
    for (dir, label) in [
        (".local/share/lutris/runners/wine", "Lutris"),
        (".local/share/bottles/runners", "Bottles"),
    ] {
        let Ok(rd) = std::fs::read_dir(home.join(dir)) else {
            continue;
        };
        let mut found: Vec<Proton> = rd
            .flatten()
            .filter_map(|e| {
                let bin = e.path().join("bin/wine");
                bin.is_file().then(|| Proton {
                    name: format!("{} ({label})", e.file_name().to_string_lossy()),
                    path: bin.display().to_string(),
                    wine: true,
                })
            })
            .collect();
        found.sort_by(|a, b| b.name.cmp(&a.name));
        out.extend(found);
    }
    out
}

/// Proton builds Steam has installed, plus custom ones (GE-Proton etc.) in compatibilitytools.d.
pub fn protons(steam_roots: &[PathBuf], library_dirs: &[PathBuf]) -> Vec<Proton> {
    let mut dirs: Vec<PathBuf> = Vec::new();
    for lib in library_dirs {
        dirs.push(lib.join("steamapps/common"));
    }
    for r in steam_roots {
        dirs.push(r.join("compatibilitytools.d"));
    }
    let mut out: Vec<Proton> = Vec::new();
    for d in dirs {
        let Ok(rd) = std::fs::read_dir(&d) else {
            continue;
        };
        for e in rd.flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            let script = e.path().join("proton");
            let is_proton = name.to_lowercase().contains("proton") && script.is_file();
            if is_proton && !out.iter().any(|p| p.name == name) {
                out.push(Proton {
                    name,
                    path: script.display().to_string(),
                    wine: false,
                });
            }
        }
    }
    out.sort_by(|a, b| b.name.cmp(&a.name));
    out
}

/// What the hub will actually run for a game with these options.
#[derive(Debug, Clone, PartialEq)]
pub struct Plan {
    pub spec: LaunchSpec,
    pub env: Vec<(String, String)>,
    /// Folder to start in (the game's own folder when running through Proton).
    pub cwd: Option<PathBuf>,
}

/// Fold the options into a game's launch. `steam_cmd` = how to call Steam with
/// arguments (steam.exe, `steam`, or the Flatpak), needed only for Steam games
/// that have extra arguments.
pub fn plan(
    spec: &LaunchSpec,
    steam_app: Option<&str>,
    opts: &LaunchOptsCfg,
    steam_cmd: Option<LaunchSpec>,
    runner: Option<Runner<'_>>,
) -> Plan {
    let args = split_args(&opts.args);
    let env = env_pairs(&opts.env);
    let with = |extra: &[String], base: &[String]| -> Vec<String> {
        base.iter().chain(extra).cloned().collect()
    };
    let spec = match (spec, steam_app, steam_cmd) {
        // Steam game + arguments: `steam -applaunch <id> <args>` passes them on to the game.
        (LaunchSpec::Uri { .. }, Some(app), Some(steam)) if !args.is_empty() => {
            let mut extra = vec!["-applaunch".to_string(), app.to_string()];
            extra.extend(args);
            match steam {
                LaunchSpec::Exec { exe, args: a } => LaunchSpec::Exec {
                    exe,
                    args: with(&extra, &a),
                },
                LaunchSpec::Flatpak { app_id, args: a } => LaunchSpec::Flatpak {
                    app_id,
                    args: with(&extra, &a),
                },
                other => other,
            }
        }
        (LaunchSpec::Exec { exe, args: a }, _, _) => {
            let cwd = Path::new(exe).parent().map(Path::to_path_buf);
            let mut env = env.clone();
            let run = |bin: &Path, mut pa: Vec<String>| {
                pa.push(exe.clone());
                pa.extend(with(&args, a));
                LaunchSpec::Exec {
                    exe: bin.display().to_string(),
                    args: pa,
                }
            };
            match runner {
                // proton run <game.exe> <args>, with its own prefix for this game.
                Some(Runner::Proton {
                    script,
                    compat,
                    client,
                }) => {
                    env.push((
                        "STEAM_COMPAT_DATA_PATH".into(),
                        compat.display().to_string(),
                    ));
                    env.push((
                        "STEAM_COMPAT_CLIENT_INSTALL_PATH".into(),
                        client.display().to_string(),
                    ));
                    let spec = run(script, vec!["run".to_string()]);
                    return Plan { spec, env, cwd };
                }
                // wine <game.exe> <args>, in this game's own prefix.
                Some(Runner::Wine { bin, prefix }) => {
                    env.push(("WINEPREFIX".into(), prefix.display().to_string()));
                    let spec = run(bin, Vec::new());
                    return Plan { spec, env, cwd };
                }
                None => {}
            }
            LaunchSpec::Exec {
                exe: exe.clone(),
                args: with(&args, a),
            }
        }
        (LaunchSpec::Flatpak { app_id, args: a }, _, _) => LaunchSpec::Flatpak {
            app_id: app_id.clone(),
            args: with(&args, a),
        },
        (other, _, _) => other.clone(),
    };
    Plan {
        spec,
        env,
        cwd: None,
    }
}

/// The programs to put in front of a game (Linux), from its switches: Gamescope
/// outside, then GameMode and MangoHud. `screen` is your screen's size in pixels.
pub fn wrappers(opts: &LaunchOptsCfg, screen: (u32, u32)) -> Vec<String> {
    let mut w: Vec<String> = Vec::new();
    if opts.gamescope {
        let (sw, sh) = screen;
        w.extend(["gamescope".into(), "-f".into()]);
        w.extend(["-W".into(), sw.to_string(), "-H".into(), sh.to_string()]);
        if opts.gs_height != 0 && opts.gs_height < sh {
            // Same shape as the screen, even width.
            let gw = (u64::from(sw) * u64::from(opts.gs_height) / u64::from(sh)) as u32 & !1;
            w.extend(["-w".into(), gw.to_string()]);
            w.extend(["-h".into(), opts.gs_height.to_string()]);
            w.extend(["-F".into(), "fsr".into()]);
        }
        if opts.gs_fps != 0 {
            w.extend(["-r".into(), opts.gs_fps.to_string()]);
        }
        // Gamescope draws MangoHud itself; wrapping the game as well would break it.
        if opts.mangohud {
            w.push("--mangoapp".into());
        }
        w.push("--".into());
    }
    if opts.gamemode {
        w.push("gamemoderun".into());
    }
    if opts.mangohud && !opts.gamescope {
        w.push("mangohud".into());
    }
    w
}

/// Put those programs in front of a program the hub starts itself. Other launches
/// (Steam, Heroic, Flatpaks) are left alone.
pub fn wrap(mut plan: Plan, words: &[String]) -> Plan {
    let LaunchSpec::Exec { exe, args } = &mut plan.spec else {
        return plan;
    };
    let Some((first, rest)) = words.split_first() else {
        return plan;
    };
    // The game still starts in its own folder, and a bare .exe still goes through Wine.
    if plan.cwd.is_none() {
        plan.cwd = Path::new(exe.as_str())
            .parent()
            .filter(|d| d.is_dir())
            .map(Path::to_path_buf);
    }
    let mut a = rest.to_vec();
    if exe.to_lowercase().ends_with(".exe") {
        a.push("wine".into());
    }
    a.push(std::mem::replace(exe, first.clone()));
    a.append(args);
    *args = a;
    plan
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wrappers_go_in_front() {
        let mut o = LaunchOptsCfg {
            gamemode: true,
            mangohud: true,
            ..Default::default()
        };
        let screen = (2560, 1440);
        assert_eq!(wrappers(&o, screen), ["gamemoderun", "mangohud"]);
        o.gamescope = true;
        o.gs_height = 1080;
        o.gs_fps = 60;
        assert_eq!(
            wrappers(&o, screen).join(" "),
            "gamescope -f -W 2560 -H 1440 -w 1920 -h 1080 -F fsr -r 60 --mangoapp -- gamemoderun"
        );
        assert!(wrappers(&LaunchOptsCfg::default(), screen).is_empty());

        let plan = |exe: &str| Plan {
            spec: LaunchSpec::Exec {
                exe: exe.into(),
                args: vec!["-x".into()],
            },
            env: vec![],
            cwd: None,
        };
        let words = ["gamemoderun".to_string()];
        let p = wrap(plan("/usr/bin/env"), &words);
        assert_eq!(p.cwd.as_deref(), Some(Path::new("/usr/bin")));
        assert_eq!(
            p.spec,
            LaunchSpec::Exec {
                exe: "gamemoderun".into(),
                args: vec!["/usr/bin/env".into(), "-x".into()]
            }
        );
        let LaunchSpec::Exec { args, .. } = wrap(plan("/g/Game.EXE"), &words).spec else {
            panic!()
        };
        assert_eq!(args, ["wine", "/g/Game.EXE", "-x"]);
        assert_eq!(wrap(plan("/bin/true"), &[]), plan("/bin/true"));
    }

    #[cfg(unix)]
    #[test]
    fn hooks_run_and_report_missing_programs() {
        assert!(run_hook("").is_ok());
        assert!(run_hook("true --flag").is_ok());
        assert!(run_hook("no-such-program-here").is_err());
    }

    #[test]
    fn splits_quotes() {
        assert_eq!(
            split_args(r#"-dx11  -name "Big Guy" ''"#),
            ["-dx11", "-name", "Big Guy", ""]
        );
        assert!(split_args("   ").is_empty());
    }

    #[test]
    fn env_lines() {
        assert_eq!(
            env_pairs("DXVK_HUD=fps\nbad line\n1X=2\nA_B=c=d"),
            [
                ("DXVK_HUD".into(), "fps".into()),
                ("A_B".into(), "c=d".into())
            ]
        );
    }

    #[test]
    fn steam_args_go_through_applaunch() {
        let o = LaunchOptsCfg {
            args: "-skipintro".into(),
            ..Default::default()
        };
        let p = plan(
            &LaunchSpec::Uri {
                uri: "steam://rungameid/70".into(),
            },
            Some("70"),
            &o,
            Some(LaunchSpec::Exec {
                exe: "steam.exe".into(),
                args: vec![],
            }),
            None,
        );
        assert_eq!(
            p.spec,
            LaunchSpec::Exec {
                exe: "steam.exe".into(),
                args: vec!["-applaunch".into(), "70".into(), "-skipintro".into()]
            }
        );
        // No arguments: the normal steam:// launch stays.
        let p = plan(
            &LaunchSpec::Uri {
                uri: "steam://rungameid/70".into(),
            },
            Some("70"),
            &LaunchOptsCfg::default(),
            None,
            None,
        );
        assert!(matches!(p.spec, LaunchSpec::Uri { .. }));
    }

    #[test]
    fn proton_wraps_exe() {
        let o = LaunchOptsCfg {
            args: "-x".into(),
            env: "A=1".into(),
            ..Default::default()
        };
        let p = plan(
            &LaunchSpec::Exec {
                exe: "/g/game.exe".into(),
                args: vec![],
            },
            None,
            &o,
            None,
            Some(Runner::Proton {
                script: Path::new("/p/proton"),
                compat: Path::new("/c"),
                client: Path::new("/s"),
            }),
        );
        assert_eq!(
            p.spec,
            LaunchSpec::Exec {
                exe: "/p/proton".into(),
                args: vec!["run".into(), "/g/game.exe".into(), "-x".into()]
            }
        );
        assert_eq!(p.env.len(), 3);
        assert_eq!(p.cwd.as_deref(), Some(Path::new("/g")));
    }

    #[test]
    fn wine_wraps_exe_with_its_own_prefix() {
        let p = plan(
            &LaunchSpec::Exec {
                exe: "/g/game.exe".into(),
                args: vec!["-a".into()],
            },
            None,
            &LaunchOptsCfg::default(),
            None,
            Some(Runner::Wine {
                bin: Path::new("/w/bin/wine"),
                prefix: Path::new("/pfx"),
            }),
        );
        assert_eq!(
            p.spec,
            LaunchSpec::Exec {
                exe: "/w/bin/wine".into(),
                args: vec!["/g/game.exe".into(), "-a".into()]
            }
        );
        assert_eq!(p.env, [("WINEPREFIX".to_string(), "/pfx".to_string())]);
    }
}
