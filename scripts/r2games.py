# Builds src-tauri/src/r2modman_games.json from r2modman's src/assets/data/ecosystem.json.
# Usage: python3 -I scripts/r2games.py <ecosystem.json> src-tauri/src/r2modman_games.json
import json, sys
d = json.load(open(sys.argv[1]))
out = {}
for g in d["games"].values():
    for r in g.get("r2modman") or []:
        steam = next((x["identifier"] for x in r.get("distributions", []) if x["platform"] in ("steam", "steam-direct") and x.get("identifier")), "")
        out[r["internalFolderName"]] = [r["meta"]["displayName"], steam, r.get("packageLoader", "")]
json.dump(dict(sorted(out.items())), open(sys.argv[2], "w"), separators=(",", ":"), ensure_ascii=False)
print(len(out))
