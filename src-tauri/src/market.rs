//! Deals from the user's own Steam wishlist.
//!
//! Uses Steam's public web API (no key needed): the wishlist works when the
//! Steam profile's game details are public. Prices come from Steam's store
//! API for the user's region.

use serde::Serialize;
use serde_json::{json, Value};

/// SteamID64 of a Steam account id (the number in Steam's userdata folder).
pub fn steamid64(account_id: &str) -> Option<u64> {
    account_id
        .trim()
        .parse::<u64>()
        .ok()
        .filter(|n| *n > 0)
        .map(|n| n + 76_561_197_960_265_728)
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Deal {
    pub id: String,
    pub title: String,
    pub store: String,
    pub image: Option<String>,
    pub price: Option<String>,
    pub original: Option<String>,
    pub discount_pct: u32,
    pub url: String,
    /// Other stores' prices (IsThereAnyDeal, when you saved a key).
    pub compare: Option<crate::itad::Compare>,
}

const UA: &str = "RequiemHub/0.1 (personal game library)";

fn get_json(url: &str, query: &[(&str, String)]) -> Result<Value, String> {
    let mut req = ureq::get(url).header("User-Agent", UA);
    for (k, v) in query {
        req = req.query(*k, v);
    }
    let mut resp = req.call().map_err(|e| match e {
        ureq::Error::StatusCode(401 | 403) => "Steam says the wishlist is private.".to_string(),
        e => format!("Couldn't reach Steam ({e})"),
    })?;
    resp.body_mut()
        .read_json::<Value>()
        .map_err(|e| e.to_string())
}

/// App ids on the wishlist, in the user's own order.
fn wishlist_ids(steamid: u64) -> Result<Vec<u64>, String> {
    let v = get_json(
        "https://api.steampowered.com/IWishlistService/GetWishlist/v1/",
        &[("steamid", steamid.to_string())],
    )?;
    Ok(parse_wishlist(&v))
}

fn parse_wishlist(v: &Value) -> Vec<u64> {
    let mut items: Vec<(u64, u64)> = v
        .pointer("/response/items")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|i| {
            Some((
                i.get("appid")?.as_u64()?,
                i.get("priority")
                    .and_then(Value::as_u64)
                    .unwrap_or(u64::MAX),
            ))
        })
        .collect();
    items.sort_by_key(|(_, p)| *p);
    items.into_iter().map(|(a, _)| a).collect()
}

fn parse_items(v: &Value) -> Vec<Deal> {
    v.pointer("/response/store_items")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|it| {
            let appid = it
                .get("appid")
                .or_else(|| it.get("id"))
                .and_then(Value::as_u64)?;
            let title = it.get("name").and_then(Value::as_str)?.to_string();
            let buy = it.get("best_purchase_option");
            let s = |k: &str| {
                buy.and_then(|b| b.get(k))
                    .and_then(Value::as_str)
                    .map(str::to_string)
            };
            let discount = buy
                .and_then(|b| b.get("discount_pct"))
                .and_then(Value::as_u64)
                .unwrap_or(0) as u32;
            let image = it.get("assets").and_then(|a| {
                let fmt = a.get("asset_url_format")?.as_str()?;
                let file = a.get("header")?.as_str()?;
                Some(format!(
                    "https://shared.akamai.steamstatic.com/store_item_assets/{}",
                    fmt.replace("${FILENAME}", file)
                ))
            });
            Some(Deal {
                id: format!("steam:{appid}"),
                title,
                store: "steam".into(),
                image,
                price: s("formatted_final_price"),
                original: s("formatted_original_price").filter(|_| discount > 0),
                discount_pct: discount,
                url: format!("https://store.steampowered.com/app/{appid}/"),
                compare: None,
            })
        })
        .collect()
}

pub fn steam_wishlist(account_id: &str, region: &str) -> Result<Vec<Deal>, String> {
    let sid =
        steamid64(account_id).ok_or("No Steam account found yet. Rescan the library first.")?;
    let ids = wishlist_ids(sid)?;
    let mut deals = Vec::new();
    for chunk in ids.chunks(100) {
        let input = json!({
            "ids": chunk.iter().map(|a| json!({ "appid": a })).collect::<Vec<_>>(),
            "context": { "language": "english", "country_code": region },
            "data_request": { "include_basic_info": true, "include_assets": true },
        });
        let v = get_json(
            "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/",
            &[("input_json", input.to_string())],
        )?;
        deals.extend(parse_items(&v));
    }
    // Keep the wishlist's own order.
    deals.sort_by_key(|d| ids.iter().position(|a| d.id == format!("steam:{a}")));
    Ok(deals)
}

/// About a game, from Steam's public store page data (no key needed).
#[derive(Serialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub description: String,
    pub genres: Vec<String>,
    pub developers: Vec<String>,
    pub released: Option<String>,
    /// (thumbnail, full size), only from Steam's own image servers.
    pub screenshots: Vec<(String, String)>,
}

static APP_INFO: std::sync::Mutex<Option<std::collections::HashMap<u64, AppInfo>>> =
    std::sync::Mutex::new(None);

/// Steam store details for one app, remembered for the rest of the session.
pub fn app_info(appid: u64, region: &str) -> Result<AppInfo, String> {
    if let Some(i) = APP_INFO
        .lock()
        .ok()
        .and_then(|c| c.as_ref()?.get(&appid).cloned())
    {
        return Ok(i);
    }
    let v = get_json(
        "https://store.steampowered.com/api/appdetails",
        &[
            ("appids", appid.to_string()),
            ("cc", region.to_string()),
            ("l", "english".into()),
        ],
    )?;
    let info = parse_app_info(&v, appid);
    if let Ok(mut c) = APP_INFO.lock() {
        c.get_or_insert_with(Default::default)
            .insert(appid, info.clone());
    }
    Ok(info)
}

fn steam_image(u: &str) -> bool {
    u.starts_with("https://shared.akamai.steamstatic.com/")
        || u.starts_with("https://cdn.akamai.steamstatic.com/")
        || u.starts_with("https://shared.fastly.steamstatic.com/")
        || u.starts_with("https://cdn.cloudflare.steamstatic.com/")
}

/// Plain text from Steam's short description (it can hold a little HTML and entities).
fn plain_text(html: &str) -> String {
    let mut out = String::new();
    let mut in_tag = false;
    for c in html.chars() {
        match c {
            '<' => in_tag = true,
            '>' => in_tag = false,
            c if !in_tag => out.push(c),
            _ => {}
        }
    }
    out.replace("&quot;", "\"")
        .replace("&amp;", "&")
        .replace("&#39;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .trim()
        .to_string()
}

fn parse_app_info(v: &Value, appid: u64) -> AppInfo {
    let Some(d) = v.pointer(&format!("/{appid}/data")) else {
        return AppInfo::default();
    };
    let strs = |key: &str| -> Vec<String> {
        d.get(key)
            .and_then(Value::as_array)
            .map(|a| {
                a.iter()
                    .filter_map(|x| x.as_str().map(String::from))
                    .collect()
            })
            .unwrap_or_default()
    };
    AppInfo {
        description: plain_text(
            d.get("short_description")
                .and_then(Value::as_str)
                .unwrap_or(""),
        ),
        genres: d
            .get("genres")
            .and_then(Value::as_array)
            .map(|a| {
                a.iter()
                    .filter_map(|g| g.get("description")?.as_str().map(String::from))
                    .collect()
            })
            .unwrap_or_default(),
        developers: strs("developers"),
        released: d
            .pointer("/release_date/date")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
            .map(String::from),
        screenshots: d
            .get("screenshots")
            .and_then(Value::as_array)
            .map(|a| {
                a.iter()
                    .filter_map(|s| {
                        Some((
                            s.get("path_thumbnail")?.as_str()?.to_string(),
                            s.get("path_full")?.as_str()?.to_string(),
                        ))
                    })
                    .filter(|(t, f)| steam_image(t) && steam_image(f))
                    .take(8)
                    .collect()
            })
            .unwrap_or_default(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_steam_app_details() {
        let v = json!({"294100": {"success": true, "data": {
        "short_description": "A sci-fi colony sim driven by an intelligent AI storyteller. &quot;Fun&quot; <b>indeed</b>",
        "genres": [{"id": "28", "description": "Simulation"}],
        "developers": ["Ludeon Studios"],
        "release_date": {"coming_soon": false, "date": "17 Oct, 2018"},
        "screenshots": [
            {"path_thumbnail": "https://shared.akamai.steamstatic.com/a.jpg", "path_full": "https://shared.akamai.steamstatic.com/b.jpg"},
            {"path_thumbnail": "https://evil.example/a.jpg", "path_full": "https://evil.example/b.jpg"}
        ]}}});
        let i = parse_app_info(&v, 294100);
        assert!(i.description.ends_with("\"Fun\" indeed"));
        assert_eq!(i.genres, ["Simulation"]);
        assert_eq!(i.released.as_deref(), Some("17 Oct, 2018"));
        assert_eq!(i.screenshots.len(), 1);
        assert_eq!(parse_app_info(&json!({}), 1), AppInfo::default());
    }

    #[test]
    fn ids_and_prices() {
        assert_eq!(steamid64("60650310"), Some(76_561_198_020_916_038));
        let w = json!({"response":{"items":[{"appid":20,"priority":2},{"appid":10,"priority":1}]}});
        assert_eq!(parse_wishlist(&w), vec![10, 20]);
        let items = json!({"response":{"store_items":[{
            "id":294100,"appid":294100,"name":"RimWorld",
            "best_purchase_option":{"formatted_final_price":"$27.99","formatted_original_price":"$34.99","discount_pct":20},
            "assets":{"asset_url_format":"steam/apps/294100/${FILENAME}?t=1","header":"header.jpg"}
        },{"id":5,"appid":5,"name":"No price"}]}});
        let d = parse_items(&items);
        assert_eq!(d[0].price.as_deref(), Some("$27.99"));
        assert_eq!(d[0].original.as_deref(), Some("$34.99"));
        assert_eq!(d[0].discount_pct, 20);
        assert_eq!(
            d[0].image.as_deref(),
            Some("https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/294100/header.jpg?t=1")
        );
        assert_eq!(d[1].price, None);
        assert_eq!(d[1].original, None);
    }
}
