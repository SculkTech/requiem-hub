// The hub's own lists and notes (collections, shelves, notes, goals, price alerts,
// friend favourites, profile names). Kept by the app in userdata.json so backups
// include them; in the browser preview they live in localStorage instead.
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { inTauri } from "./backend";

type Data = Record<string, unknown>;
let data: Data | null = null;
let loading: Promise<Data> | null = null;
const listeners = new Set<() => void>();
const PREVIEW_KEY = "hub.userdata";

/** Older versions kept these in the page's own storage; move them over once. */
const OLD_KEYS: Record<string, string> = { friendFavorites: "hub.friendFavorites", profileNames: "hub.profileNames" };

async function migrate(d: Data) {
  for (const [key, old] of Object.entries(OLD_KEYS)) {
    const text = localStorage.getItem(old);
    if (text === null) continue;
    try {
      if (d[key] === undefined) await write(d, key, JSON.parse(text));
      localStorage.removeItem(old);
    } catch {
      // keep the old copy if it couldn't be moved
    }
  }
}

async function write(d: Data, key: string, value: unknown) {
  if (value === undefined || value === null) delete d[key];
  else d[key] = value;
  if (inTauri()) await invoke("userdata_set", { key, value: value ?? null });
  else localStorage.setItem(PREVIEW_KEY, JSON.stringify(d));
}

export function loadUserData(): Promise<Data> {
  if (data) return Promise.resolve(data);
  loading ??= (async () => {
    let d: Data = {};
    try {
      d = inTauri() ? await invoke<Data>("userdata_get") : JSON.parse(localStorage.getItem(PREVIEW_KEY) ?? "{}");
    } catch {
      d = {};
    }
    await migrate(d);
    data = d;
    listeners.forEach((l) => l());
    return d;
  })();
  return loading;
}

export function getUserData<T>(key: string, fallback: T): T {
  const v = data?.[key];
  return v === undefined ? fallback : (v as T);
}

export async function setUserData(key: string, value: unknown): Promise<void> {
  const d = await loadUserData();
  await write(d, key, value);
  listeners.forEach((l) => l());
}

/** A value from the hub's data that stays in step across screens. */
export function useUserData<T>(key: string, fallback: T): [T, (v: T) => void, boolean] {
  const [, bump] = useState(0);
  useEffect(() => {
    const l = () => bump((n) => n + 1);
    listeners.add(l);
    if (!data) loadUserData();
    return () => {
      listeners.delete(l);
    };
  }, []);
  const set = (v: T) => {
    setUserData(key, v).catch((e) => console.warn("[userdata]", e));
  };
  return [getUserData(key, fallback), set, data !== null];
}

// ---------- shapes ----------
/** A smart collection's rule: its games are worked out live instead of picked by hand. */
export type CollRule = { source: string; installed: boolean; played: "any" | "never" | "short" | "stale"; tag: string };
export type Collection = { id: string; name: string; games: string[]; rule?: CollRule };
export const SMART_DEFAULT: CollRule = { source: "all", installed: false, played: "any", tag: "" };
/** A Library shelf: a built-in list or one of your collections/folders. */
export type ShelfSource = "recent" | "playnext" | "favorites" | "minecraft" | "all" | "installed" | "uncategorized" | `c:${string}` | `f:${string}`;
export type Shelf = { id: string; src: ShelfSource; sort?: "recent" | "name" | "hours" };
export type Goal = { hours: number; by?: string; startMinutes: number; set: number };
export const PLAY_NEXT = "play-next";
export const DEFAULT_SHELVES: Shelf[] = [
  { id: "s2", src: "playnext" },
  { id: "s3", src: "favorites" },
  { id: "s5", src: "minecraft" },
  { id: "s4", src: "all", sort: "name" },
];
export const newId = () => Math.random().toString(36).slice(2, 10);
