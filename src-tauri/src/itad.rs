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
            if let Some(app) = ids.get(&uuid) {
                out.insert(*app, c);
            }
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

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
