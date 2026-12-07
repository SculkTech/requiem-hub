//! API keys (Steam Web API, IsThereAnyDeal, CurseForge, Nexus Mods, IGDB).
//!
//! - A key you paste in Settings goes to the system's password store (Windows
//!   Credential Manager / Secret Service) and wins.
//! - Otherwise the build's own key is used, if the build had one (GitHub Actions
//!   secrets, scrambled into the program by build.rs; never in the repo).
//!
//! The page can save or remove a key and ask where one comes from, never read it.

const SERVICE: &str = "Requiem Hub";

/// The keys the hub knows, with a shape check for each.
pub const KINDS: [(&str, &str); 5] = [
    ("steam", "steam-web-api-key"),
    ("itad", "itad-api-key"),
    ("curseforge", "curseforge-api-key"),
    ("nexus", "nexus-personal-api-key"),
    ("igdb", "igdb-twitch-client"),
];

fn account(kind: &str) -> Option<&'static str> {
    KINDS.iter().find(|(k, _)| *k == kind).map(|(_, a)| *a)
}

pub fn valid(kind: &str, k: &str) -> bool {
    match kind {
        "steam" => k.len() == 32 && k.chars().all(|c| c.is_ascii_hexdigit()),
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
        .ok()?
        .get_password()
        .ok()
        .filter(|k| valid(kind, k))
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

/// Save (or, with an empty string, forget) a key.
pub fn set(kind: &str, k: &str) -> Result<(), String> {
    let k = k.trim();
    let e = entry(kind)?;
    if k.is_empty() {
        return match e.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(err) => Err(err.to_string()),
        };
    }
    if !valid(kind, k) {
        return Err(
            "That doesn't look like the right kind of key. Copy it again, all of it.".into(),
        );
    }
    e.set_password(k).map_err(|e| e.to_string())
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
    fn key_shapes() {
        assert!(valid("steam", "0123456789ABCDEF0123456789abcdef"));
        assert!(!valid("steam", "short"));
        assert!(valid("itad", "0123456789abcdef0123456789abcdef01234567"));
        assert!(!valid("itad", "has spaces in it and is long enough"));
        assert!(valid("curseforge", "$2a$10$abcdefghijklmnopqrstuv"));
        assert!(!valid("nope", "whatever-long-enough-key-123"));
    }
}
