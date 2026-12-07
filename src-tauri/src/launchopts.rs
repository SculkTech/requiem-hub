//! Per-game launch options, applied only when the hub starts a game (Steam's
//! own settings are never touched): extra arguments, environment variables, and
//! on Linux a Proton build for Windows games you added yourself.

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
    proton: Option<(&Path, &Path, &Path)>,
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
            if let Some((script, compat, client)) = proton {
                // proton run <game.exe> <args>, with its own prefix for this game.
                let mut env = env.clone();
                env.push((
                    "STEAM_COMPAT_DATA_PATH".into(),
                    compat.display().to_string(),
                ));
                env.push((
                    "STEAM_COMPAT_CLIENT_INSTALL_PATH".into(),
                    client.display().to_string(),
                ));
                let mut pa = vec!["run".to_string(), exe.clone()];
                pa.extend(with(&args, a));
                return Plan {
                    spec: LaunchSpec::Exec {
                        exe: script.display().to_string(),
                        args: pa,
                    },
                    env,
                    cwd: Path::new(exe).parent().map(Path::to_path_buf),
                };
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

#[cfg(test)]
mod tests {
    use super::*;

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
            Some((Path::new("/p/proton"), Path::new("/c"), Path::new("/s"))),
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
}
