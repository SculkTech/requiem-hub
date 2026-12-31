//! Deals from the user's own Steam wishlist.
//!
//! Uses Steam's public web API (no key needed): the wishlist works when the
//! Steam profile's game details are public. Prices come from Steam's store
//! API for the user's region.

use serde::Serialize;
use serde_json::{json, Value};
use std::collections::HashMap;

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
    /// Steam Deck: 0 unknown, 1 unsupported, 2 playable, 3 verified.
    pub deck: u8,
    /// The store's top tags (genres and themes), most fitting first.
    pub tags: Vec<String>,
}

const UA: &str = "RequiemHub/0.1 (personal game library)";

pub(crate) fn get_json(url: &str, query: &[(&str, String)]) -> Result<Value, String> {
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

fn parse_items(v: &Value, tag_names: &HashMap<u64, String>) -> Vec<Deal> {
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
            let tags = item_tags(it, tag_names, 6);
            Some(Deal {
                deck: it
                    .pointer("/platforms/steam_deck_compat_category")
                    .and_then(Value::as_u64)
                    .unwrap_or(0)
                    .min(3) as u8,
                tags,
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

/// Steam's current specials (store "featured categories"), no account needed.
fn parse_steam_specials(v: &Value) -> Vec<Deal> {
    let money = |c: Option<u64>, cur: &str| c.map(|c| format!("{:.2} {cur}", c as f64 / 100.0));
    v.pointer("/specials/items")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|it| {
            let appid = it.get("id")?.as_u64()?;
            let cur = it.get("currency").and_then(Value::as_str).unwrap_or("");
            Some(Deal {
                id: format!("steam:{appid}"),
                title: it.get("name")?.as_str()?.to_string(),
                store: "steam".into(),
                image: it
                    .get("header_image")
                    .and_then(Value::as_str)
                    .and_then(https_url),
                price: money(it.get("final_price").and_then(Value::as_u64), cur),
                original: money(it.get("original_price").and_then(Value::as_u64), cur),
                discount_pct: it
                    .get("discount_percent")
                    .and_then(Value::as_u64)
                    .unwrap_or(0) as u32,
                url: format!("https://store.steampowered.com/app/{appid}/"),
                compare: None,
                deck: 0,
                tags: vec![],
            })
        })
        .collect()
}

/// GOG's discounted games from its public store catalog, no account needed.
fn parse_gog_specials(v: &Value) -> Vec<Deal> {
    v.get("products")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|p| {
            let slug = p.get("slug")?.as_str()?;
            let price = |k: &str| {
                p.pointer(&format!("/price/{k}"))
                    .and_then(Value::as_str)
                    .map(String::from)
            };
            let discount = price("discount")
                .and_then(|d| d.trim_matches(|c: char| !c.is_ascii_digit()).parse().ok())
                .unwrap_or(0);
            Some(Deal {
                id: format!(
                    "gog:{}",
                    p.get("id")
                        .map(|i| i.to_string().replace('"', ""))
                        .unwrap_or_default()
                ),
                title: p.get("title")?.as_str()?.to_string(),
                store: "gog".into(),
                image: p
                    .get("coverHorizontal")
                    .and_then(Value::as_str)
                    .and_then(https_url),
                price: price("final"),
                original: price("base").filter(|_| discount > 0),
                discount_pct: discount,
                url: format!("https://www.gog.com/en/game/{slug}"),
                compare: None,
                deck: 0,
                tags: vec![],
            })
        })
        .collect()
}

/// Only https pictures (pages can't load http ones anyway).
fn https_url(u: &str) -> Option<String> {
    u.starts_with("https://").then(|| u.to_string())
}

/// Steam + GOG specials side by side (biggest discount first). One store failing
/// still shows the other; both failing is an error.
pub fn specials(region: &str) -> Result<Vec<Deal>, String> {
    let steam = get_json(
        "https://store.steampowered.com/api/featuredcategories",
        &[("cc", region.into()), ("l", "english".into())],
    )
    .map(|v| parse_steam_specials(&v));
    let gog = get_json(
        "https://catalog.gog.com/v1/catalog",
        &[
            ("limit", "48".into()),
            ("order", "desc:trending".into()),
            ("discounted", "eq:true".into()),
            ("countryCode", region.into()),
            ("locale", "en-US".into()),
        ],
    )
    .map(|v| parse_gog_specials(&v));
    if let (Err(a), Err(b)) = (&steam, &gog) {
        return Err(format!("Steam: {a}. GOG: {b}"));
    }
    let mut all: Vec<Deal> = steam
        .unwrap_or_default()
        .into_iter()
        .chain(gog.unwrap_or_default())
        .collect();
    all.sort_by_key(|d| std::cmp::Reverse(d.discount_pct));
    Ok(all)
}

pub fn steam_wishlist(account_id: &str, region: &str) -> Result<Vec<Deal>, String> {
    let sid =
        steamid64(account_id).ok_or("No Steam account found yet. Rescan the library first.")?;
    let ids = wishlist_ids(sid)?;
    let tags = tag_names();
    let mut deals = Vec::new();
    for chunk in ids.chunks(100) {
        let input = json!({
            "ids": chunk.iter().map(|a| json!({ "appid": a })).collect::<Vec<_>>(),
            "context": { "language": "english", "country_code": region },
            "data_request": { "include_basic_info": true, "include_assets": true, "include_platforms": true, "include_tag_count": 8 },
        });
        let v = get_json(
            "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/",
            &[("input_json", input.to_string())],
        )?;
        deals.extend(parse_items(&v, &tags));
    }
    // Keep the wishlist's own order.
    deals.sort_by_key(|d| ids.iter().position(|a| d.id == format!("steam:{a}")));
    Ok(deals)
}

/// A store item's top tags by name, most fitting first.
pub fn item_tags(it: &Value, names: &HashMap<u64, String>, most: usize) -> Vec<String> {
    it.get("tagids")
        .or_else(|| it.get("tags"))
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|t| t.as_u64().or_else(|| t.get("tagid")?.as_u64()))
        .filter_map(|id| names.get(&id).cloned())
        .take(most)
        .collect()
}

static TAGS: std::sync::Mutex<Option<HashMap<u64, String>>> = std::sync::Mutex::new(None);

/// Steam's tag names (id -> "Roguelike"), fetched once per session.
pub fn tag_names() -> HashMap<u64, String> {
    if let Some(t) = TAGS.lock().ok().and_then(|t| t.clone()) {
        return t;
    }
    let Ok(v) = get_json(
        "https://api.steampowered.com/IStoreService/GetTagList/v1/",
        &[("language", "english".into())],
    ) else {
        return HashMap::new();
    };
    let t: HashMap<u64, String> = v
        .pointer("/response/tags")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|t| {
            Some((
                t.get("tagid")?.as_u64()?,
                t.get("name")?.as_str()?.to_string(),
            ))
        })
        .collect();
    if let Ok(mut g) = TAGS.lock() {
        *g = Some(t.clone());
    }
    t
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

// ---------- GOG wishlist ----------

/// Product ids on a GOG wishlist answer ({"wishlist": {"123": true, …}}).
fn parse_gog_wishlist(v: &Value) -> Vec<u64> {
    let mut ids: Vec<u64> = v
        .get("wishlist")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .filter(|(_, on)| on.as_bool() != Some(false))
        .filter_map(|(id, _)| id.parse().ok())
        .collect();
    ids.sort();
    ids
}

fn parse_gog_products(v: &Value) -> Vec<Deal> {
    v.as_array()
        .into_iter()
        .flatten()
        .filter_map(|p| {
            let id = p.get("id")?.as_u64()?;
            let title = p.get("title")?.as_str()?.to_string();
            let fix = |u: &str| {
                if u.starts_with("//") {
                    format!("https:{u}")
                } else {
                    u.to_string()
                }
            };
            let image = p
                .pointer("/images/logo2x")
                .and_then(Value::as_str)
                .map(fix)
                .filter(|u| u.starts_with("https://images") && u.contains(".gog-statics.com/"));
            let url = p
                .pointer("/links/product_card")
                .and_then(Value::as_str)
                .map(fix)
                .filter(|u| u.starts_with("https://www.gog.com/"))
                .unwrap_or_else(|| "https://www.gog.com/".into());
            Some(Deal {
                id: format!("gog:{id}"),
                title,
                store: "gog".into(),
                image,
                price: None,
                original: None,
                discount_pct: 0,
                url,
                compare: None,
                deck: 0,
                tags: Vec::new(),
            })
        })
        .collect()
}

/// Your GOG wishlist, read with the sign-in of the GOG Store tab (the cookie only goes
/// to GOG, and is never saved by the hub).
pub fn gog_wishlist(cookie: &str) -> Result<Vec<Deal>, String> {
    let v = ureq::get("https://embed.gog.com/user/wishlist.json")
        .header("User-Agent", UA)
        .header("Cookie", cookie)
        .call()
        .map_err(|e| format!("Couldn't reach GOG ({e})"))?
        .body_mut()
        .read_json::<Value>()
        .map_err(|_| {
            "GOG didn't send the wishlist. Sign in on the GOG Store tab first.".to_string()
        })?;
    let ids = parse_gog_wishlist(&v);
    let mut out = Vec::new();
    for chunk in ids.chunks(50) {
        let list = chunk
            .iter()
            .map(u64::to_string)
            .collect::<Vec<_>>()
            .join(",");
        let p = get_json("https://api.gog.com/products", &[("ids", list)])?;
        out.extend(parse_gog_products(&p));
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_specials() {
        let steam = serde_json::json!({"specials": {"items": [
            {"id": 10, "name": "A", "discount_percent": 50, "original_price": 1999, "final_price": 999,
             "currency": "USD", "header_image": "https://x/a.jpg"}]}});
        let d = &parse_steam_specials(&steam)[0];
        assert_eq!(
            (d.id.as_str(), d.discount_pct, d.price.as_deref()),
            ("steam:10", 50, Some("9.99 USD"))
        );
        let gog = serde_json::json!({"products": [{"id": "123", "slug": "b_game", "title": "B",
            "coverHorizontal": "http://bad", "price": {"final": "$4.99", "base": "$9.99", "discount": "-50%"}}]});
        let d = &parse_gog_specials(&gog)[0];
        assert_eq!(
            (d.id.as_str(), d.discount_pct, d.image.clone()),
            ("gog:123", 50, None)
        );
        assert_eq!(d.url, "https://www.gog.com/en/game/b_game");
    }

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
    fn gog_wishlist_and_products() {
        let w = json!({"wishlist": {"1207658924": true, "5": false, "12": true}, "checksum": "x"});
        assert_eq!(parse_gog_wishlist(&w), vec![12, 1207658924]);
        let p = json!([{"id": 12, "title": "Witcher", "images": {"logo2x": "//images-2.gog-statics.com/abc.jpg"},
                        "links": {"product_card": "https://www.gog.com/game/witcher"}},
                       {"id": 13, "title": "Odd", "images": {"logo2x": "//evil.example/x.jpg"}}]);
        let d = parse_gog_products(&p);
        assert_eq!(
            d[0].image.as_deref(),
            Some("https://images-2.gog-statics.com/abc.jpg")
        );
        assert_eq!(d[0].url, "https://www.gog.com/game/witcher");
        assert_eq!(
            (d[1].image.clone(), d[1].url.as_str()),
            (None, "https://www.gog.com/")
        );
    }

    #[test]
    fn ids_and_prices() {
        assert_eq!(steamid64("60650310"), Some(76_561_198_020_916_038));
        let w = json!({"response":{"items":[{"appid":20,"priority":2},{"appid":10,"priority":1}]}});
        assert_eq!(parse_wishlist(&w), vec![10, 20]);
        let items = json!({"response":{"store_items":[{
            "id":294100,"appid":294100,"name":"RimWorld","platforms":{"steam_deck_compat_category":3},"tagids":[1,2,99],
            "best_purchase_option":{"formatted_final_price":"$27.99","formatted_original_price":"$34.99","discount_pct":20},
            "assets":{"asset_url_format":"steam/apps/294100/${FILENAME}?t=1","header":"header.jpg"}
        },{"id":5,"appid":5,"name":"No price"}]}});
        let names = HashMap::from([
            (1, "Colony Sim".to_string()),
            (2, "Base Building".to_string()),
        ]);
        let d = parse_items(&items, &names);
        assert_eq!(d[0].deck, 3);
        assert_eq!(d[0].tags, ["Colony Sim", "Base Building"]);
        assert_eq!(d[1].deck, 0);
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
