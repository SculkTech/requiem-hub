//! Tiny reader for Valve's text KeyValues ("VDF/ACF") files.
//!
//! Format: `"key" "value"` pairs and `"key" { ... }` blocks, `//` comments,
//! optional `[$WIN32]`-style conditions (ignored). Keys are case-insensitive
//! in practice (Steam writes both "LastPlayed" and "lastplayed"), so lookups
//! ignore case. Malformed input never panics; it just stops parsing.

#[derive(Debug, Clone, PartialEq)]
pub enum Node {
    Str(String),
    Obj(Vec<(String, Node)>),
}

impl Node {
    /// Child by key, ignoring case.
    pub fn get(&self, key: &str) -> Option<&Node> {
        match self {
            Node::Obj(items) => items
                .iter()
                .find(|(k, _)| k.eq_ignore_ascii_case(key))
                .map(|(_, v)| v),
            Node::Str(_) => None,
        }
    }

    /// Follow a path of keys.
    pub fn path(&self, keys: &[&str]) -> Option<&Node> {
        keys.iter().try_fold(self, |n, k| n.get(k))
    }

    pub fn str(&self) -> Option<&str> {
        match self {
            Node::Str(s) => Some(s),
            Node::Obj(_) => None,
        }
    }

    pub fn get_str(&self, key: &str) -> Option<&str> {
        self.get(key).and_then(Node::str)
    }

    pub fn get_u64(&self, key: &str) -> Option<u64> {
        self.get_str(key).and_then(|s| s.trim().parse().ok())
    }

    pub fn entries(&self) -> &[(String, Node)] {
        match self {
            Node::Obj(items) => items,
            Node::Str(_) => &[],
        }
    }
}

struct Lexer<'a> {
    chars: std::iter::Peekable<std::str::Chars<'a>>,
}

#[derive(Debug, PartialEq)]
enum Tok {
    Str(String),
    Open,
    Close,
}

impl Lexer<'_> {
    fn next_tok(&mut self) -> Option<Tok> {
        loop {
            let c = *self.chars.peek()?;
            match c {
                c if c.is_whitespace() => {
                    self.chars.next();
                }
                '/' => {
                    // `//` comment to end of line
                    self.chars.next();
                    if self.chars.peek() == Some(&'/') {
                        for c in self.chars.by_ref() {
                            if c == '\n' {
                                break;
                            }
                        }
                    }
                }
                '[' => {
                    // conditional like [$WIN32]: skip
                    for c in self.chars.by_ref() {
                        if c == ']' {
                            break;
                        }
                    }
                }
                '{' => {
                    self.chars.next();
                    return Some(Tok::Open);
                }
                '}' => {
                    self.chars.next();
                    return Some(Tok::Close);
                }
                '"' => {
                    self.chars.next();
                    let mut s = String::new();
                    while let Some(c) = self.chars.next() {
                        match c {
                            '"' => break,
                            '\\' => match self.chars.next() {
                                Some('n') => s.push('\n'),
                                Some('t') => s.push('\t'),
                                Some(o) => s.push(o),
                                None => break,
                            },
                            o => s.push(o),
                        }
                    }
                    return Some(Tok::Str(s));
                }
                _ => {
                    // unquoted token
                    let mut s = String::new();
                    while let Some(&c) = self.chars.peek() {
                        if c.is_whitespace() || c == '{' || c == '}' || c == '"' {
                            break;
                        }
                        s.push(c);
                        self.chars.next();
                    }
                    return Some(Tok::Str(s));
                }
            }
        }
    }
}

fn parse_obj(lx: &mut Lexer, depth: usize) -> Vec<(String, Node)> {
    let mut items = Vec::new();
    if depth > 64 {
        return items;
    }
    while let Some(tok) = lx.next_tok() {
        match tok {
            Tok::Close => break,
            Tok::Open => {
                // stray brace: parse and drop
                parse_obj(lx, depth + 1);
            }
            Tok::Str(key) => match lx.next_tok() {
                Some(Tok::Str(v)) => items.push((key, Node::Str(v))),
                Some(Tok::Open) => items.push((key, Node::Obj(parse_obj(lx, depth + 1)))),
                Some(Tok::Close) | None => break,
            },
        }
    }
    items
}

/// Parse a whole file. The result is an object holding the top-level key(s).
pub fn parse(text: &str) -> Node {
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    let mut lx = Lexer {
        chars: text.chars().peekable(),
    };
    Node::Obj(parse_obj(&mut lx, 0))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_acf() {
        let n = parse(
            r#""AppState"
{
	"appid"		"294100"
	"name"		"RimWorld"
	"installdir"		"RimWorld"
	"StateFlags"		"4"
	"UserConfig" { "language" "english" }
}"#,
        );
        let app = n.get("appstate").unwrap();
        assert_eq!(app.get_u64("AppID"), Some(294100));
        assert_eq!(app.get_str("name"), Some("RimWorld"));
        assert_eq!(
            app.path(&["UserConfig", "language"]).and_then(Node::str),
            Some("english")
        );
    }

    #[test]
    fn handles_escapes_comments_and_garbage() {
        let n = parse("// hi\n\"a\" \"C:\\\\Games\\\\x\" [$WIN32]\n\"b\" { \"c\" \"1\" ");
        assert_eq!(n.get_str("a"), Some("C:\\Games\\x"));
        assert_eq!(n.path(&["b", "c"]).and_then(Node::str), Some("1"));
        // broken input must not panic
        parse("\"x\" { { { \"");
        parse("}}}}");
    }
}
