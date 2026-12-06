import { useSyncExternalStore } from "react";
import { coverSrc } from "./backend";
import type { Soundtrack } from "./types";

/**
 * The hub's music player: one audio element for the whole app, so a soundtrack
 * keeps playing when you switch screens. Plays the soundtrack files Steam put on disk.
 */
type State = { album: Soundtrack | null; index: number; playing: boolean; time: number; length: number; volume: number };

const audio = typeof Audio === "undefined" ? null : new Audio();
let state: State = { album: null, index: 0, playing: false, time: 0, length: 0, volume: Number(localStorage.getItem("hub.volume") ?? 0.6) };
const listeners = new Set<() => void>();
const set = (s: Partial<State>) => {
  state = { ...state, ...s };
  listeners.forEach((l) => l());
};

if (audio) {
  audio.volume = state.volume;
  audio.addEventListener("timeupdate", () => set({ time: audio.currentTime }));
  audio.addEventListener("durationchange", () => set({ length: audio.duration || 0 }));
  audio.addEventListener("play", () => set({ playing: true }));
  audio.addEventListener("pause", () => set({ playing: false }));
  audio.addEventListener("ended", () => music.skip(1));
}

export const music = {
  play(album: Soundtrack, index = 0) {
    if (!audio || !album.tracks[index]) return;
    set({ album, index, time: 0, length: 0 });
    audio.src = coverSrc(album.tracks[index].path) ?? "";
    audio.play().catch(() => set({ playing: false }));
  },
  toggle() {
    if (!audio || !state.album) return;
    if (audio.paused) audio.play().catch(() => {});
    else audio.pause();
  },
  skip(by: number) {
    const a = state.album;
    if (!a) return;
    const next = state.index + by;
    if (next >= 0 && next < a.tracks.length) music.play(a, next);
    else if (by > 0) audio?.pause();
  },
  seek(t: number) {
    if (audio) audio.currentTime = t;
  },
  volume(v: number) {
    if (audio) audio.volume = v;
    localStorage.setItem("hub.volume", String(v));
    set({ volume: v });
  },
  stop() {
    audio?.pause();
    set({ album: null, playing: false });
  },
};

export function useMusic(): State {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}
