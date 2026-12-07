# Builds src-tauri/src/r2modman_games.json from r2modman's src/assets/data/ecosystem.json.
# Usage: python3 -I scripts/r2games.py <ecosystem.json> src-tauri/src/r2modman_games.json
import json, sys
d = json.load(open(sys.argv[1]))
out = {}
for g in d["games"].values():
    for r in g.get("r2modman") or []:
        steam = next((x["identifier"] for x in r.get("distributions", []) if x["platform"] in ("steam", "steam-direct") and x.get("identifier")), "")
        name = r["meta"]["displayName"]
        key = r["internalFolderName"]
        # A game's dedicated server shares its folder name; the game itself wins.
        if key in out and "Dedicated Server" in name:
            continue
        out[key] = [name, steam, r.get("packageLoader", "")]
items = sorted(out.items())
body = ",\n".join(f"  {json.dumps(k, ensure_ascii=False)}: {json.dumps(v, ensure_ascii=False)}" for k, v in items)
open(sys.argv[2], "w").write("{\n" + body + "\n}\n")
print(len(out))
