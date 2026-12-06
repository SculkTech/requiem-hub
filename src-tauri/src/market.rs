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

#[cfg(test)]
mod tests {
    use super::*;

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
