//! Price comparison from IsThereAnyDeal (your own free API key): for each
//! wishlist game, the price at Steam, at GOG, the cheapest store right now, and
//! the lowest price ever seen.

use serde::Serialize;
use serde_json::{json, Value};
use std::collections::HashMap;

const API: &str = "https://api.isthereanydeal.com";
const STEAM: i64 = 61;
const GOG: i64 = 35;

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ShopPrice {
    pub shop: String,
    pub price: String,
    pub amount: f64,
    pub regular: Option<String>,
    pub cut: u32,
    pub url: Option<String>,
}

#[derive(Serialize, Clone, Debug, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct Compare {
    /// IsThereAnyDeal's id for the game (for bundles and history).
    pub id: String,
    pub steam: Option<ShopPrice>,
    pub gog: Option<ShopPrice>,
    /// Cheapest store right now (may be Steam or GOG too).
    pub best: Option<ShopPrice>,
    /// Lowest price ever recorded, any store.
    pub all_time_low: Option<ShopPrice>,
    /// How many stores sell it now.
    pub stores: usize,
}

fn post(path: &str, key: &str, query: &[(&str, String)], body: &Value) -> Result<Value, String> {
    let mut req = ureq::post(&format!("{API}{path}"))
        .header("User-Agent", "RequiemHub/0.1 (personal game library)")
        .query("key", key);
    for (k, v) in query {
        req = req.query(*k, v);
    }
    let mut resp = req.send_json(body).map_err(|e| match e {
        ureq::Error::StatusCode(401 | 403) => {
            "IsThereAnyDeal didn't accept the API key.".to_string()
        }
        ureq::Error::StatusCode(429) => {
            "IsThereAnyDeal says slow down; try again in a few minutes.".to_string()
        }
        ureq::Error::StatusCode(n) => format!("IsThereAnyDeal answered with error {n} ({path})."),
        e => format!("Couldn't reach IsThereAnyDeal ({e})"),
    })?;
    resp.body_mut()
        .read_json::<Value>()
        .map_err(|e| e.to_string())
}

fn money(p: &Value) -> Option<String> {
    let amount = p.get("amount")?.as_f64()?;
    let cur = p.get("currency").and_then(Value::as_str).unwrap_or("");
    Some(match cur {
        "USD" | "CAD" | "AUD" | "NZD" => format!("${amount:.2}"),
        "EUR" => format!("{amount:.2}€"),
        "GBP" => format!("£{amount:.2}"),
        c => format!("{amount:.2} {c}"),
    })
}

fn shop_price(d: &Value) -> Option<ShopPrice> {
    Some(ShopPrice {
        shop: d
            .pointer("/shop/name")
            .and_then(Value::as_str)
            .unwrap_or("?")
            .to_string(),
        price: money(d.get("price")?)?,
        amount: d.pointer("/price/amount")?.as_f64()?,
        regular: d.get("regular").and_then(money),
        cut: d.get("cut").and_then(Value::as_u64).unwrap_or(0) as u32,
        url: d
            .get("url")
            .and_then(Value::as_str)
            .filter(|u| u.starts_with("https://"))
            .map(String::from),
    })
}

fn parse_prices(v: &Value) -> HashMap<String, Compare> {
    let mut out = HashMap::new();
    for g in v.as_array().into_iter().flatten() {
        let Some(id) = g.get("id").and_then(Value::as_str) else {
            continue;
        };
        let deals: Vec<&Value> = g
            .get("deals")
            .and_then(Value::as_array)
            .map(|a| a.iter().collect())
            .unwrap_or_default();
        let at = |shop: i64| {
            deals
                .iter()
                .find(|d| d.pointer("/shop/id").and_then(Value::as_i64) == Some(shop))
                .and_then(|d| shop_price(d))
        };
        let best = deals
            .iter()
            .filter_map(|d| Some((d.pointer("/price/amount")?.as_f64()?, *d)))
            .min_by(|a, b| a.0.total_cmp(&b.0))
            .and_then(|(_, d)| shop_price(d));
        let low = g.pointer("/historyLow/all").and_then(|p| {
            Some(ShopPrice {
                shop: "All-time low".into(),
                price: money(p)?,
                amount: p.get("amount")?.as_f64()?,
                regular: None,
                cut: 0,
                url: None,
            })
        });
        out.insert(
            id.to_string(),
            Compare {
                id: id.to_string(),
                steam: at(STEAM),
                gog: at(GOG),
                best,
                all_time_low: low,
                stores: deals.len(),
            },
        );
    }
    out
}

/// Steam app id -> price comparison, for the games ITAD knows.
pub fn compare(key: &str, appids: &[u64], country: &str) -> Result<HashMap<u64, Compare>, String> {
    let mut ids: HashMap<String, u64> = HashMap::new();
    for chunk in appids.chunks(200) {
        let body = json!(chunk.iter().map(|a| format!("app/{a}")).collect::<Vec<_>>());
        let v = post(&format!("/lookup/id/shop/{STEAM}/v1"), key, &[], &body)?;
        for (k, uuid) in v.as_object().into_iter().flatten() {
            if let (Some(uuid), Some(app)) = (
                uuid.as_str(),
                k.strip_prefix("app/").and_then(|a| a.parse().ok()),
            ) {
                ids.insert(uuid.to_string(), app);
            }
        }
    }
    prices_for(key, &ids, country)
}

/// Prices for ITAD game ids, handed back under the caller's own keys.
fn prices_for<K: Clone + std::hash::Hash + Eq>(
    key: &str,
    ids: &HashMap<String, K>,
    country: &str,
) -> Result<HashMap<K, Compare>, String> {
    let uuids: Vec<String> = ids.keys().cloned().collect();
    let mut out = HashMap::new();
    for chunk in uuids.chunks(200) {
        let v = post(
            "/games/prices/v3",
            key,
            &[("country", country.to_string())],
            &json!(chunk),
        )?;
        for (uuid, c) in parse_prices(&v) {
            if let Some(k) = ids.get(&uuid) {
                out.insert(k.clone(), c);
            }
        }
    }
    Ok(out)
}

/// Prices by game title (for GOG wishlist games, which have no Steam id).
pub fn compare_titles(
    key: &str,
    titles: &[String],
    country: &str,
) -> Result<HashMap<String, Compare>, String> {
    let mut ids: HashMap<String, String> = HashMap::new();
    for chunk in titles.chunks(200) {
        let v = post("/lookup/id/title/v1", key, &[], &json!(chunk))?;
        for (title, uuid) in v.as_object().into_iter().flatten() {
            if let Some(uuid) = uuid.as_str() {
                ids.insert(uuid.to_string(), title.clone());
            }
        }
    }
    prices_for(key, &ids, country)
}

// ---------- bundles ----------

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Bundle {
    pub id: u64,
    pub title: String,
    /// Humble Bundle, Fanatical, …
    pub store: String,
    pub url: String,
    /// Unix seconds; None = no end date given.
    pub expiry: Option<i64>,
    /// Cheapest tier that has the game, as text.
    pub price: String,
    pub games: usize,
    /// Which of your wishlist games are in it.
    pub wanted: Vec<String>,
}

fn parse_bundles(v: &Value, wanted_title: &str, out: &mut Vec<Bundle>, game_id: &str) {
    for b in v.as_array().into_iter().flatten() {
        let Some(id) = b.get("id").and_then(Value::as_u64) else {
            continue;
        };
        let url = b
            .get("url")
            .and_then(Value::as_str)
            .filter(|u| u.starts_with("https://"))
            .unwrap_or("")
            .to_string();
        if let Some(have) = out.iter_mut().find(|x| x.id == id) {
            if !have.wanted.iter().any(|w| w == wanted_title) {
                have.wanted.push(wanted_title.to_string());
            }
            continue;
        }
        // The cheapest tier that includes this game.
        let tier = b
            .get("tiers")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .find(|t| {
                t.get("games")
                    .and_then(Value::as_array)
                    .into_iter()
                    .flatten()
                    .any(|g| g.get("id").and_then(Value::as_str) == Some(game_id))
            });
        let price = tier
            .and_then(|t| t.get("price"))
            .and_then(money)
            .unwrap_or_default();
        out.push(Bundle {
            id,
            title: b
                .get("title")
                .and_then(Value::as_str)
                .unwrap_or("Bundle")
                .to_string(),
            store: b
                .pointer("/page/name")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string(),
            url,
            expiry: b.get("expiry").and_then(Value::as_str).and_then(parse_time),
            price,
            games: b
                .pointer("/counts/games")
                .and_then(Value::as_u64)
                .unwrap_or(0) as usize,
            wanted: vec![wanted_title.to_string()],
        });
    }
}

/// Live bundles that include any of these games ((ITAD id, title) pairs). One call per
/// game, at most 120 games, four at a time.
pub fn bundles(key: &str, games: &[(String, String)], country: &str) -> Vec<Bundle> {
    let mut out = Vec::new();
    for chunk in games.iter().take(120).collect::<Vec<_>>().chunks(4) {
        let found: Vec<Option<Value>> = std::thread::scope(|s| {
            let hs: Vec<_> = chunk
                .iter()
                .map(|(id, _)| {
                    s.spawn(move || {
                        get(
                            "/games/bundles/v2",
                            key,
                            &[
                                ("id", id.clone()),
                                ("country", country.to_string()),
                                ("expired", "false".into()),
                            ],
                        )
                        .ok()
                    })
                })
                .collect();
            hs.into_iter().map(|h| h.join().ok().flatten()).collect()
        });
        for ((id, title), v) in chunk.iter().zip(found) {
            if let Some(v) = v {
                parse_bundles(&v, title, &mut out, id);
            }
        }
    }
    out.sort_by_key(|b| (b.expiry.unwrap_or(i64::MAX), b.title.clone()));
    out
}

fn get(path: &str, key: &str, query: &[(&str, String)]) -> Result<Value, String> {
    let mut req = ureq::get(&format!("{API}{path}"))
        .header("User-Agent", "RequiemHub/0.1 (personal game library)")
        .query("key", key);
    for (k, v) in query {
        req = req.query(*k, v);
    }
    let mut resp = req.call().map_err(|e| match e {
        ureq::Error::StatusCode(401 | 403) => {
            "IsThereAnyDeal didn't accept the API key.".to_string()
        }
        ureq::Error::StatusCode(429) => {
            "IsThereAnyDeal says slow down; try again in a few minutes.".to_string()
        }
        ureq::Error::StatusCode(n) => format!("IsThereAnyDeal answered with error {n} ({path})."),
        e => format!("Couldn't reach IsThereAnyDeal ({e})"),
    })?;
    resp.body_mut()
        .read_json::<Value>()
        .map_err(|e| e.to_string())
}

/// One point of the price graph: from `t` (unix seconds) the cheapest legit store sold it for `amount`.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PricePoint {
    pub t: i64,
    pub amount: f64,
    pub shop: String,
    pub cut: u32,
}

#[derive(Serialize, Clone, Debug, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct PriceHistory {
    pub currency: String,
    pub points: Vec<PricePoint>,
}

/// Turn ITAD's log of price changes (each store separately) into the cheapest price over time.
fn cheapest_over_time(v: &Value) -> PriceHistory {
    let mut events: Vec<(i64, String, f64, u32, String)> = v
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|e| {
            let t = e.get("timestamp").and_then(Value::as_str)?;
            let t = parse_time(t)?;
            let shop = e.pointer("/shop/name").and_then(Value::as_str)?.to_string();
            let amount = e.pointer("/deal/price/amount")?.as_f64()?;
            let cut = e.pointer("/deal/cut").and_then(Value::as_u64).unwrap_or(0) as u32;
            let cur = e
                .pointer("/deal/price/currency")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            Some((t, shop, amount, cut, cur))
        })
        .collect();
    events.sort_by_key(|e| e.0);
    let currency = events.first().map(|e| e.4.clone()).unwrap_or_default();
    let mut now: HashMap<String, (f64, u32)> = HashMap::new();
    let mut points: Vec<PricePoint> = Vec::new();
    for (t, shop, amount, cut, _) in events {
        now.insert(shop, (amount, cut));
        let (shop, (amount, cut)) = now
            .iter()
            .min_by(|a, b| a.1 .0.total_cmp(&b.1 .0))
            .map(|(s, p)| (s.clone(), *p))
            .unwrap_or_default();
        if points
            .last()
            .is_some_and(|p| p.amount == amount && p.shop == shop)
        {
            continue;
        }
        // Several stores changing on the same day: keep the last word for that moment.
        if points.last().is_some_and(|p| p.t == t) {
            points.pop();
        }
        points.push(PricePoint {
            t,
            amount,
            shop,
            cut,
        });
    }
    PriceHistory { currency, points }
}

/// "2024-06-27T19:00:00+02:00" -> unix seconds (UTC).
fn parse_time(s: &str) -> Option<i64> {
    let (date, rest) = s.split_once('T')?;
    let mut d = date.split('-').map(|x| x.parse::<i64>());
    let (y, m, day) = (d.next()?.ok()?, d.next()?.ok()?, d.next()?.ok()?);
    let hms: String = rest.chars().take(8).collect();
    let mut h = hms.split(':').map(|x| x.parse::<i64>());
    let (hh, mm, ss) = (
        h.next()?.ok()?,
        h.next()?.ok()?,
        h.next().and_then(|x| x.ok()).unwrap_or(0),
    );
    let tz = &rest[8.min(rest.len())..];
    let off = if let Some(sign) = tz.chars().next().filter(|c| *c == '+' || *c == '-') {
        let p: Vec<i64> = tz[1..].split(':').filter_map(|x| x.parse().ok()).collect();
        let o = p.first().copied().unwrap_or(0) * 3600 + p.get(1).copied().unwrap_or(0) * 60;
        if sign == '+' {
            o
        } else {
            -o
        }
    } else {
        0
    };
    // Days from civil (Howard Hinnant).
    let y2 = if m <= 2 { y - 1 } else { y };
    let era = y2.div_euclid(400);
    let yoe = y2 - era * 400;
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let days = era * 146_097 + doe - 719_468;
    Some(days * 86_400 + hh * 3600 + mm * 60 + ss - off)
}

/// Cheapest legit price over the last `years` for a Steam game (ITAD lists official stores only, no key resellers).
pub fn history(
    key: &str,
    appid: u64,
    country: &str,
    since_secs: i64,
) -> Result<PriceHistory, String> {
    let v = post(
        &format!("/lookup/id/shop/{STEAM}/v1"),
        key,
        &[],
        &json!([format!("app/{appid}")]),
    )?;
    let Some(uuid) = v.get(format!("app/{appid}")).and_then(Value::as_str) else {
        return Ok(PriceHistory::default());
    };
    let since = crate::backups::stamp(since_secs.max(0) as u64);
    // stamp is "YYYY-MM-DD_HH-MM-SS"; ITAD wants an ISO time.
    let iso = format!("{}T00:00:00Z", &since[..10]);
    let v = get(
        "/games/history/v2",
        key,
        &[
            ("id", uuid.to_string()),
            ("country", country.to_string()),
            ("since", iso),
        ],
    )?;
    Ok(cheapest_over_time(&v))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bundles_merge_and_pick_the_tier() {
        let v = json!([{
            "id": 9, "title": "Strategy Bundle", "page": {"name": "Humble Bundle"},
            "url": "https://itad.link/x", "expiry": "2026-12-20T18:00:00+00:00", "counts": {"games": 7},
            "tiers": [
                {"price": {"amount": 1.0, "currency": "USD"}, "games": [{"id": "a"}]},
                {"price": {"amount": 12.0, "currency": "USD"}, "games": [{"id": "b"}]}
            ]
        }]);
        let mut out = Vec::new();
        parse_bundles(&v, "Game B", &mut out, "b");
        parse_bundles(&v, "Game A", &mut out, "a");
        assert_eq!(out.len(), 1);
        assert_eq!(out[0].price, "$12.00");
        assert_eq!(out[0].wanted, ["Game B", "Game A"]);
        assert_eq!(out[0].store, "Humble Bundle");
        assert!(out[0].expiry.is_some());
    }

    #[test]
    fn history_becomes_cheapest_price_steps() {
        assert_eq!(parse_time("1970-01-02T00:00:00+00:00"), Some(86_400));
        assert_eq!(parse_time("2024-01-01T02:00:00+02:00"), Some(1_704_067_200));
        let v = json!([
            {"timestamp": "2024-01-03T00:00:00+00:00", "shop": {"id": 35, "name": "GOG"}, "deal": {"price": {"amount": 9.99, "currency": "USD"}, "cut": 50}},
            {"timestamp": "2024-01-01T00:00:00+00:00", "shop": {"id": 61, "name": "Steam"}, "deal": {"price": {"amount": 19.99, "currency": "USD"}, "cut": 0}},
            {"timestamp": "2024-01-05T00:00:00+00:00", "shop": {"id": 35, "name": "GOG"}, "deal": {"price": {"amount": 19.99, "currency": "USD"}, "cut": 0}},
            {"timestamp": "2024-01-06T00:00:00+00:00", "shop": {"id": 61, "name": "Steam"}, "deal": {"price": {"amount": 19.99, "currency": "USD"}, "cut": 0}}
        ]);
        let h = cheapest_over_time(&v);
        assert_eq!(h.currency, "USD");
        let a: Vec<f64> = h.points.iter().map(|p| p.amount).collect();
        assert_eq!(a, vec![19.99, 9.99, 19.99]);
        assert_eq!(h.points[1].shop, "GOG");
    }

    #[test]
    fn picks_steam_gog_best_and_low() {
        let v = json!([{
            "id": "u1",
            "historyLow": {"all": {"amount": 4.99, "currency": "USD"}},
            "deals": [
                {"shop": {"id": 61, "name": "Steam"}, "price": {"amount": 19.99, "currency": "USD"}, "regular": {"amount": 39.99, "currency": "USD"}, "cut": 50, "url": "https://itad.link/a"},
                {"shop": {"id": 35, "name": "GOG"}, "price": {"amount": 17.99, "currency": "USD"}, "regular": {"amount": 39.99, "currency": "USD"}, "cut": 55, "url": "https://itad.link/b"},
                {"shop": {"id": 99, "name": "Fanatical"}, "price": {"amount": 15.0, "currency": "USD"}, "cut": 62, "url": "http://insecure"}
            ]
        }]);
        let c = &parse_prices(&v)["u1"];
        assert_eq!(c.steam.as_ref().unwrap().price, "$19.99");
        assert_eq!(c.gog.as_ref().unwrap().cut, 55);
        let best = c.best.as_ref().unwrap();
        assert_eq!(
            (best.shop.as_str(), best.price.as_str()),
            ("Fanatical", "$15.00")
        );
        assert!(best.url.is_none());
        assert_eq!(c.all_time_low.as_ref().unwrap().price, "$4.99");
        assert_eq!(c.stores, 3);
    }
}
