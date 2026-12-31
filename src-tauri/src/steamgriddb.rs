//! Covers and banners from SteamGridDB, a fan-made art site with an official API.
//! Needs your own free key. Only pictures from its own servers are downloaded.

use serde::Serialize;
use serde_json::Value;
use std::time::Duration;

const API: &str = "https://www.steamgriddb.com/api/v2";
pub const MAX_BYTES: u64 = 25 * 1024 * 1024;

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Art {
    pub url: String,
    pub thumb: String,
    pub author: String,
}

/// A picture on SteamGridDB's own servers.
pub fn image_ok(url: &str) -> bool {
    url.strip_prefix("https://")
        .and_then(|r| r.split('/').next())
        .is_some_and(|h| h.ends_with(".steamgriddb.com"))
}

/// GET an API path. None = SteamGridDB doesn't know that game (404).
fn get(key: &str, path: &str, query: &[(&str, &str)]) -> Result<Option<Value>, String> {
    let mut r = ureq::get(&format!("{API}/{path}"))
        .header("Authorization", &format!("Bearer {key}"))
        .header("User-Agent", "RequiemHub");
    for (k, v) in query {
        r = r.query(k, v);
    }
    match r
        .config()
        .timeout_global(Some(Duration::from_secs(15)))
        .build()
        .call()
    {
        Ok(mut res) => res
            .body_mut()
            .read_json()
            .map(Some)
            .map_err(|e| e.to_string()),
        Err(ureq::Error::StatusCode(404)) => Ok(None),
        Err(ureq::Error::StatusCode(401 | 403)) => {
            Err("SteamGridDB didn't accept your key. Check it in Settings → Library.".into())
        }
        Err(e) => Err(format!("Couldn't reach SteamGridDB ({e})")),
    }
}

fn parse_art(v: &Value) -> Vec<Art> {
    let text = |g: &Value, k: &str| g.get(k).and_then(Value::as_str).unwrap_or("").to_string();
    v.get("data")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .map(|g| Art {
            url: text(g, "url"),
            thumb: text(g, "thumb"),
            author: g.get("author").map(|a| text(a, "name")).unwrap_or_default(),
        })
        .filter(|a| image_ok(&a.url) && image_ok(&a.thumb))
        .take(48)
        .collect()
}

/// The found game with the same name (letters and digits only), else the first one.
fn pick_game(v: &Value, title: &str) -> Option<u64> {
    let list = v.get("data")?.as_array()?;
    let key = crate::steamweb::plain(title);
    list.iter()
        .find(|g| {
            g.get("name")
                .and_then(Value::as_str)
                .is_some_and(|n| crate::steamweb::plain(n) == key)
        })
        .or(list.first())?
        .get("id")?
        .as_u64()
}

/// Covers (or wide banners) for a game: by Steam id when there is one, else by name.
pub fn search(
    key: &str,
    steam_app: Option<u64>,
    title: &str,
    banner: bool,
) -> Result<Vec<Art>, String> {
    let kind = if banner { "heroes" } else { "grids" };
    let mut q = vec![("types", "static"), ("nsfw", "false"), ("humor", "false")];
    if !banner {
        q.push(("dimensions", "600x900,660x930,342x482"));
    }
    if let Some(id) = steam_app {
        if let Some(v) = get(key, &format!("{kind}/steam/{id}"), &q)? {
            let art = parse_art(&v);
            if !art.is_empty() {
                return Ok(art);
            }
        }
    }
    let name = crate::heroic::url_part(title.trim());
    if name.is_empty() {
        return Ok(Vec::new());
    }
    let found = get(key, &format!("search/autocomplete/{name}"), &[])?;
    let Some(id) = found.and_then(|v| pick_game(&v, title)) else {
        return Ok(Vec::new());
    };
    Ok(get(key, &format!("{kind}/game/{id}"), &q)?
        .map(|v| parse_art(&v))
        .unwrap_or_default())
}

/// Download one picture; returns its bytes and file extension.
pub fn download(url: &str) -> Result<(Vec<u8>, &'static str), String> {
    if !image_ok(url) {
        return Err("That picture isn't from SteamGridDB.".into());
    }
    let bytes = ureq::get(url)
        .header("User-Agent", "RequiemHub")
        .config()
        .timeout_global(Some(Duration::from_secs(60)))
        .max_redirects(0)
        .build()
        .call()
        .map_err(|e| format!("Couldn't download the picture ({e})"))?
        .body_mut()
        .with_config()
        .limit(MAX_BYTES)
        .read_to_vec()
        .map_err(|e| format!("Couldn't download the picture ({e})"))?;
    let ext = match image::guess_format(&bytes) {
        Ok(image::ImageFormat::Png) => "png",
        Ok(image::ImageFormat::Jpeg) => "jpg",
        Ok(image::ImageFormat::WebP) => "webp",
        _ => return Err("That file isn't a PNG, JPG or WebP picture.".into()),
    };
    Ok((bytes, ext))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn only_its_own_pictures() {
        assert!(image_ok("https://cdn2.steamgriddb.com/grid/a.png"));
        assert!(!image_ok("http://cdn2.steamgriddb.com/grid/a.png"));
        assert!(!image_ok("https://evilsteamgriddb.com/a.png"));
        assert!(!image_ok("https://cdn2.steamgriddb.com@evil.com/a.png"));
        assert!(download("https://example.com/a.png").is_err());
    }

    #[test]
    fn parses_art_and_picks_the_right_game() {
        let ok = "https://cdn2.steamgriddb.com/grid/a.png";
        let v = json!({"success": true, "data": [
            {"id": 1, "url": ok, "thumb": ok, "author": {"name": "Ann"}},
            {"id": 2, "url": "https://evil.com/b.png", "thumb": ok}
        ]});
        let art = parse_art(&v);
        assert_eq!(art.len(), 1);
        assert_eq!(art[0].author, "Ann");
        let g = json!({"data": [{"id": 7, "name": "Hades II"}, {"id": 8, "name": "Hades"}]});
        assert_eq!(pick_game(&g, "hades"), Some(8));
        assert_eq!(pick_game(&json!({"data": []}), "x"), None);
    }
}
