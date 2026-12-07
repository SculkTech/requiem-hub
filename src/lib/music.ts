import { useSyncExternalStore } from "react";
import { coverSrc } from "./backend";
import type { Soundtrack } from "./types";

/**
 * The hub's music player: one audio element for the whole app, so a soundtrack
 * keeps playing when you switch screens. Plays the soundtrack files Steam put on disk.
 */
type Repeat = "off" | "all" | "one";
type State = {
  album: Soundtrack | null;
  index: number;
  playing: boolean;
  time: number;
  length: number;
  volume: number;
  shuffle: boolean;
  repeat: Repeat;
  /** "Shuffle everything": after each track, pick any track from any of these albums. */
  pool: Soundtrack[] | null;
};

const audio = typeof Audio === "undefined" ? null : new Audio();
let state: State = {
  album: null,
  index: 0,
  playing: false,
  time: 0,
  length: 0,
  volume: Number(localStorage.getItem("hub.volume") ?? 0.6),
  shuffle: localStorage.getItem("hub.shuffle") === "1",
  repeat: (localStorage.getItem("hub.repeat") as Repeat) || "off",
  pool: null,
};
const rnd = (n: number) => Math.floor(Math.random() * n);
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
  audio.addEventListener("ended", () => (state.repeat === "one" ? music.play(state.album!, state.index, true) : music.skip(1)));
}

export const music = {
  play(album: Soundtrack, index = 0, keepPool = false) {
    if (!audio || !album.tracks[index]) return;
    set({ album, index, time: 0, length: 0, pool: keepPool ? state.pool : null });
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
    if (state.pool?.length && by > 0) {
      const al = state.pool[rnd(state.pool.length)];
      return music.play(al, rnd(al.tracks.length), true);
    }
    if (state.shuffle && by > 0 && a.tracks.length > 1) {
      let n = rnd(a.tracks.length);
      if (n === state.index) n = (n + 1) % a.tracks.length;
      return music.play(a, n, true);
    }
    const next = state.index + by;
    if (next >= 0 && next < a.tracks.length) music.play(a, next, true);
    else if (by > 0 && state.repeat === "all") music.play(a, 0, true);
    else if (by > 0) audio?.pause();
  },
  /** Play random tracks from all these soundtracks, forever. */
  shuffleAll(albums: Soundtrack[]) {
    const withTracks = albums.filter((a) => a.tracks.length);
    if (!withTracks.length) return;
    const al = withTracks[rnd(withTracks.length)];
    music.play(al, rnd(al.tracks.length));
    set({ pool: withTracks });
  },
  setShuffle(on: boolean) {
    localStorage.setItem("hub.shuffle", on ? "1" : "0");
    set({ shuffle: on });
  },
  cycleRepeat() {
    const next: Repeat = state.repeat === "off" ? "all" : state.repeat === "all" ? "one" : "off";
    localStorage.setItem("hub.repeat", next);
    set({ repeat: next });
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
