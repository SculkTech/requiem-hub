import { useSyncExternalStore } from "react";
import type { TabId } from "./types";

/** The notification center: price alerts, mod and pack updates, hub updates, friends playing. */
export type Note = { id: string; text: string; at: number; tab?: TabId; read?: boolean };
const KEY = "hub.notifications";
let notes: Note[] = JSON.parse(localStorage.getItem(KEY) ?? "[]");
const listeners = new Set<() => void>();
const save = (n: Note[]) => {
  notes = n.slice(0, 60);
  localStorage.setItem(KEY, JSON.stringify(notes));
  listeners.forEach((l) => l());
};

/** Add one (once per id: the same alert never shows twice). */
export const notify = (id: string, text: string, tab?: TabId) => {
  if (!notes.some((n) => n.id === id)) save([{ id, text, tab, at: Date.now() }, ...notes]);
};
export const markAllRead = () => notes.some((n) => !n.read) && save(notes.map((n) => ({ ...n, read: true })));
export const clearNotes = () => save([]);
export const useNotes = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => notes,
  );
