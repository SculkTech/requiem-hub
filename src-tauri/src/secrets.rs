//! API keys (Steam Web API, IsThereAnyDeal, CurseForge, Nexus Mods, IGDB, SteamGridDB).
//!
//! - A key you paste in Settings goes to the system's password store (Windows
//!   Credential Manager / Secret Service) and wins. When that store is switched
//!   off (e.g. trimmed Windows builds like AtlasOS), it goes to keys.dat in the
//!   app data folder instead: encrypted for your Windows account (DPAPI), or a
//!   file only you can read on Linux.
//! - Otherwise the build's own key is used, if the build had one (GitHub Actions
//!   secrets, scrambled into the program by build.rs; never in the repo).
//!
//! The page can save or remove a key and ask where one comes from, never read it.

const SERVICE: &str = "Requiem Hub";

/// The keys the hub knows, with a shape check for each.
pub const KINDS: [(&str, &str); 6] = [
    ("steam", "steam-web-api-key"),
    ("itad", "itad-api-key"),
    ("curseforge", "curseforge-api-key"),
    ("nexus", "nexus-personal-api-key"),
    ("igdb", "igdb-twitch-client"),
    ("steamgriddb", "steamgriddb-api-key"),
];

fn account(kind: &str) -> Option<&'static str> {
    KINDS.iter().find(|(k, _)| *k == kind).map(|(_, a)| *a)
}

pub fn valid(kind: &str, k: &str) -> bool {
    match kind {
        "steam" | "steamgriddb" => k.len() == 32 && k.chars().all(|c| c.is_ascii_hexdigit()),
        // ITAD keys are hex with dashes or plain; CurseForge keys are a "$2a$10$..." hash.
        "itad" => {
            (20..=80).contains(&k.len()) && k.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
        }
        "curseforge" => (20..=120).contains(&k.len()) && k.chars().all(|c| c.is_ascii_graphic()),
        // Nexus personal keys are long base64-ish strings (yours only; never built in).
        "nexus" => {
            (20..=400).contains(&k.len())
                && k.chars()
                    .all(|c| c.is_ascii_alphanumeric() || "+/=-_".contains(c))
        }
        // IGDB signs in with a Twitch app: "client id:client secret" (yours only).
        "igdb" => k.split_once(':').is_some_and(|(a, b)| {
            [a, b].iter().all(|p| {
                (20..=40).contains(&p.len()) && p.chars().all(|c| c.is_ascii_alphanumeric())
            })
        }),
        _ => false,
    }
}

fn entry(kind: &str) -> Result<keyring::Entry, String> {
    let acct = account(kind).ok_or("Unknown key")?;
    keyring::Entry::new(SERVICE, acct).map_err(|e| format!("Password store unavailable ({e})"))
}

mod builtin {
    include!(concat!(env!("OUT_DIR"), "/builtin_keys.rs"));
}

/// The key built into this copy of the hub, if any.
fn builtin(kind: &str) -> Option<String> {
    let (data, pad) = match kind {
        "steam" => builtin::STEAM,
        "itad" => builtin::ITAD,
        "curseforge" => builtin::CURSEFORGE,
        _ => return None,
    };
    let bytes: Vec<u8> = data.iter().zip(pad).map(|(d, p)| d ^ p).collect();
    String::from_utf8(bytes).ok().filter(|k| valid(kind, k))
}

/// The key you saved in Settings, if any.
fn mine(kind: &str) -> Option<String> {
    entry(kind)
        .ok()
        .and_then(|e| e.get_password().ok())
        .or_else(|| file_keys().remove(kind))
        .filter(|k| valid(kind, k))
}

// ---------- fallback file (when the system password store isn't there) ----------

static FILE: std::sync::OnceLock<std::path::PathBuf> = std::sync::OnceLock::new();
type Keys = std::collections::BTreeMap<String, String>;

pub fn init(app_data: &std::path::Path) {
    let _ = FILE.set(app_data.join("keys.dat"));
}

fn file_keys() -> Keys {
    FILE.get()
        .and_then(|f| std::fs::read(f).ok())
        .and_then(|b| unprotect(&b))
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default()
}

fn file_save(keys: &Keys) -> Result<(), String> {
    let f = FILE.get().ok_or("No app data folder")?;
    if keys.is_empty() {
        let _ = std::fs::remove_file(f);
        return Ok(());
    }
    let data = protect(&serde_json::to_vec(keys).map_err(|e| e.to_string())?)?;
    std::fs::write(f, data).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(f, std::fs::Permissions::from_mode(0o600));
    }
    Ok(())
}

/// Windows: encrypt for this Windows account (DPAPI); only you on this PC can read it back.
#[cfg(windows)]
fn dpapi(data: &[u8], encrypt: bool) -> Option<Vec<u8>> {
    use windows::Win32::Foundation::{LocalFree, HLOCAL};
    use windows::Win32::Security::Cryptography::{
        CryptProtectData, CryptUnprotectData, CRYPT_INTEGER_BLOB,
    };
    let input = CRYPT_INTEGER_BLOB {
        cbData: data.len() as u32,
        pbData: data.as_ptr() as *mut u8,
    };
    let mut out = CRYPT_INTEGER_BLOB::default();
    // SAFETY: input points at `data` for the call; the output buffer is copied, then freed with LocalFree as the docs say.
    unsafe {
        let ok = if encrypt {
            CryptProtectData(&input, None, None, None, None, 0, &mut out)
        } else {
            CryptUnprotectData(&input, None, None, None, None, 0, &mut out)
        };
        ok.ok()?;
        let v = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
        let _ = LocalFree(Some(HLOCAL(out.pbData.cast())));
        Some(v)
    }
}
#[cfg(windows)]
fn protect(b: &[u8]) -> Result<Vec<u8>, String> {
    dpapi(b, true).ok_or_else(|| "Windows couldn't encrypt the key.".into())
}
#[cfg(windows)]
fn unprotect(b: &[u8]) -> Option<Vec<u8>> {
    dpapi(b, false)
}
#[cfg(not(windows))]
fn protect(b: &[u8]) -> Result<Vec<u8>, String> {
    Ok(b.to_vec())
}
#[cfg(not(windows))]
fn unprotect(b: &[u8]) -> Option<Vec<u8>> {
    Some(b.to_vec())
}

/// The key to use: yours from Settings, else the built-in one.
pub fn get(kind: &str) -> Option<String> {
    mine(kind).or_else(|| builtin(kind))
}

/// Where a key comes from: "mine" (Settings), "builtin" (this build), or "none".
pub fn source(kind: &str) -> &'static str {
    if mine(kind).is_some() {
        "mine"
    } else if builtin(kind).is_some() {
        "builtin"
    } else {
        "none"
    }
}

/// Save (or, with an empty string, forget) a key: in the password store, or the
/// fallback file when the store refuses.
pub fn set(kind: &str, k: &str) -> Result<(), String> {
    let k = k.trim();
    let e = entry(kind);
    let mut keys = file_keys();
    if k.is_empty() {
        if let Ok(e) = &e {
            let _ = e.delete_credential();
        }
        keys.remove(kind);
        return file_save(&keys);
    }
    if !valid(kind, k) {
        return Err(
            "That doesn't look like the right kind of key. Copy it again, all of it.".into(),
        );
    }
    match e.and_then(|e| e.set_password(k).map_err(|x| x.to_string())) {
        Ok(()) => {
            // Saved in the store: drop any older copy from the file.
            if keys.remove(kind).is_some() {
                file_save(&keys)?;
            }
            Ok(())
        }
        Err(store) => {
            keys.insert(kind.to_string(), k.to_string());
            file_save(&keys).map_err(|f| {
                format!("Couldn't save the key. The system password store said \"{store}\", and the backup file said \"{f}\".")
            })
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builtin_unscrambles() {
        // Only meaningful when the test build had a key in its environment.
        if let Some(k) = option_env!("RH_ITAD_KEY").filter(|k| valid("itad", k.trim())) {
            assert_eq!(builtin("itad").as_deref(), Some(k.trim()));
        }
        assert_eq!(builtin("nope"), None);
    }

    #[test]
    fn fallback_file_round_trip() {
        let d = tempfile::tempdir().unwrap();
        init(d.path());
        let mut k = Keys::new();
        k.insert("steam".into(), "0123456789ABCDEF0123456789abcdef".into());
        file_save(&k).unwrap();
        assert_eq!(file_keys(), k);
        file_save(&Keys::new()).unwrap();
        assert!(file_keys().is_empty());
    }

    #[test]
    fn key_shapes() {
        assert!(valid("steam", "0123456789ABCDEF0123456789abcdef"));
        assert!(!valid("steam", "short"));
        assert!(valid("itad", "0123456789abcdef0123456789abcdef01234567"));
        assert!(!valid("itad", "has spaces in it and is long enough"));
        assert!(valid("curseforge", "$2a$10$abcdefghijklmnopqrstuv"));
        assert!(!valid("nope", "whatever-long-enough-key-123"));
    }
}
