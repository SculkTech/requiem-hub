// Steam's store tags per Library game, filled in in the background and kept for the
// session (the app also keeps them on disk for 30 days).
import { useEffect, useMemo, useState } from "react";
import { storeTags } from "./backend";
import { MINECRAFT, type Game } from "./types";
import { useUserData } from "./userdata";

export type TagMap = Record<string, string[]>;

const asked = new Set<string>();
const listeners = new Set<() => void>();
let known: TagMap = {};
let queue: string[][] = [];
let running = false;

async function pump() {
  if (running) return;
  running = true;
  while (queue.length) {
    const batch = queue.shift()!;
    try {
      known = { ...known, ...(await storeTags(batch)) };
      listeners.forEach((l) => l());
    } catch {
      // Tags are an extra: without them the Library works as before.
    }
  }
  running = false;
}

/** Store tags for these games, without the ones you hid. Empty when switched off in Settings. */
export function useStoreTags(games: Game[]): { tags: TagMap; hide: (tag: string) => void } {
  const [on] = useUserData<boolean>("storeTags", true);
  const [hidden, setHidden] = useUserData<string[]>("storeTagsHidden", []);
  const [all, setAll] = useState(known);
  useEffect(() => {
    const l = () => setAll(known);
    listeners.add(l);
    l();
    return () => void listeners.delete(l);
  }, []);
  useEffect(() => {
    if (!on) return;
    const todo = games.filter((g) => !MINECRAFT.includes(g.source) && !asked.has(g.id));
    if (!todo.length) return;
    todo.forEach((g) => asked.add(g.id));
    // Steam games go in one go. The rest is searched by name, so it comes in small helpings.
    const steam = todo.filter((g) => g.source === "steam").map((g) => g.id);
    const rest = todo.filter((g) => g.source !== "steam").map((g) => g.id);
    if (steam.length) queue.push(steam);
    for (let i = 0; i < rest.length; i += 20) queue.push(rest.slice(i, i + 20));
    pump();
  }, [games, on]);
  const tags = useMemo(() => {
    if (!on) return {};
    if (!hidden.length) return all;
    return Object.fromEntries(Object.entries(all).map(([id, t]) => [id, t.filter((x) => !hidden.includes(x))]));
  }, [all, hidden, on]);
  return { tags, hide: (tag) => !hidden.includes(tag) && setHidden([...hidden, tag]) };
}

/** Your own tags plus the store's, for filters. The same tag in both counts once, in your spelling. */
export function mergeTags(own: TagMap, store: TagMap): TagMap {
  const spelling = new Map(Object.values(own).flat().map((t) => [t.toLowerCase(), t]));
  const out: TagMap = { ...own };
  for (const [id, list] of Object.entries(store)) out[id] = [...new Set([...(own[id] ?? []), ...list.map((t) => spelling.get(t.toLowerCase()) ?? t)])];
  return out;
}
