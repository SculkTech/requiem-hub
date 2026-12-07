import { useSyncExternalStore } from "react";
import { coverSrc } from "./backend";
import type { Soundtrack, Track } from "./types";
import { getUserData, setUserData } from "./userdata";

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
/** Shuffle: songs that played before (for Back) and songs already played in this list. */
const history: { album: Soundtrack; index: number; path: string }[] = [];
const played = new Set<string>();
const listeners = new Set<() => void>();
const set = (s: Partial<State>) => {
  state = { ...state, ...s };
  listeners.forEach((l) => l());
};

if (audio) {
  audio.volume = state.volume;
  audio.addEventListener("timeupdate", () => {
    set({ time: audio.currentTime });
    countPlay();
  });
  audio.addEventListener("durationchange", () => set({ length: audio.duration || 0 }));
  audio.addEventListener("play", () => set({ playing: true }));
  audio.addEventListener("pause", () => set({ playing: false }));
  audio.addEventListener("ended", () => (state.repeat === "one" ? music.play(state.album!, state.index, true) : music.skip(1)));
}

export const music = {
  play(album: Soundtrack, index = 0, keepPool = false) {
    if (!audio || !album.tracks[index]) return;
    if (!keepPool) {
      history.length = 0;
      played.clear();
    }
    set({ album, index, time: 0, length: 0, pool: keepPool ? state.pool : null });
    audio.src = coverSrc(album.tracks[index].path) ?? "";
    counted = false;
    applySound();
    audio.play().catch(() => set({ playing: false }));
    showInOs(album, index);
  },
  toggle() {
    if (!audio || !state.album) return;
    if (audio.paused) audio.play().catch(() => {});
    else audio.pause();
  },
  /** Play a list of songs (from a playlist, the Songs view or the queue) starting at `index`. */
  playList(tracks: Track[], index = 0, title = "Queue") {
    if (!tracks.length) return;
    music.play({ appId: `list:${Date.now()}`, title, dir: "", tracks }, index);
  },
  /** Put songs right after the current one (Play next) or at the end (Add to queue). */
  enqueue(tracks: Track[], next = false) {
    const a = state.album;
    if (!a) return music.playList(tracks, 0);
    const list = a.tracks.map((t) => (t.cover === undefined ? { ...t, cover: a.coverPath ?? null, album: t.album ?? a.title } : t));
    list.splice(next ? state.index + 1 : list.length, 0, ...tracks);
    set({ album: { ...a, appId: "queue", title: "Queue", coverPath: null, tracks: list }, pool: null });
  },
  /** Queue editing: take a song out, move it up/down, or drop everything after the current song. */
  removeAt(i: number) {
    const a = state.album;
    if (!a || i === state.index) return;
    set({ album: { ...a, appId: "queue", tracks: a.tracks.filter((_, j) => j !== i) }, index: i < state.index ? state.index - 1 : state.index });
  },
  move(i: number, by: number) {
    const a = state.album;
    const j = i + by;
    if (!a || j < 0 || j >= a.tracks.length) return;
    const t = [...a.tracks];
    [t[i], t[j]] = [t[j], t[i]];
    const index = state.index === i ? j : state.index === j ? i : state.index;
    set({ album: { ...a, appId: "queue", tracks: t }, index });
  },
  clearUpcoming() {
    const a = state.album;
    if (a) set({ album: { ...a, appId: "queue", tracks: a.tracks.slice(0, state.index + 1) }, pool: null });
  },
  skip(by: number) {
    const a = state.album;
    if (!a) return;
    // Back restarts the song when it's past the first few seconds, like most players.
    if (by < 0 && audio && audio.currentTime > 3) return music.seek(0);
    const random = !!state.pool?.length || (state.shuffle && a.tracks.length > 1);
    // Shuffled: Back goes to the song that really played before, not the one above it in the list.
    if (by < 0 && random) {
      const h = history.pop();
      if (!h) return music.seek(0);
      const i = a.tracks.findIndex((t) => t.path === h.path);
      return i >= 0 ? music.play(a, i, true) : music.play(h.album, h.index, true);
    }
    if (by > 0 && random) {
      history.push({ album: a, index: state.index, path: a.tracks[state.index].path });
      if (history.length > 100) history.shift();
      if (state.pool?.length) {
        const al = state.pool[rnd(state.pool.length)];
        return music.play(al, rnd(al.tracks.length), true);
      }
      // Every song once before any repeats.
      played.add(a.tracks[state.index].path);
      let left = a.tracks.map((_, i) => i).filter((i) => !played.has(a.tracks[i].path));
      if (!left.length) {
        if (state.repeat === "off") return audio?.pause();
        played.clear();
        left = a.tracks.map((_, i) => i).filter((i) => i !== state.index);
      }
      return music.play(a, left[rnd(left.length)], true);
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
    set({ shuffle: on, pool: on ? state.pool : null });
  },
  cycleRepeat() {
    const next: Repeat = state.repeat === "off" ? "all" : state.repeat === "all" ? "one" : "off";
    localStorage.setItem("hub.repeat", next);
    set({ repeat: next });
  },
  /** Jump back or forward by some seconds. */
  jump(by: number) {
    if (audio) audio.currentTime = Math.max(0, Math.min(audio.currentTime + by, audio.duration || audio.currentTime + by));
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

// ---------- play counts ----------
/** Plays per song file: how many times and when last (unix seconds). */
export type PlayStats = Record<string, { n: number; last: number }>;
let counted = false;
/** A play counts once you've heard half the song or 4 minutes, and songs under 30 s don't count. */
function countPlay() {
  const t = state.album?.tracks[state.index];
  const len = audio?.duration ?? 0;
  if (counted || !t || !audio || !(len >= 30) || audio.currentTime < Math.min(len / 2, 240)) return;
  counted = true;
  const all = { ...getUserData<PlayStats>("playStats", {}) };
  all[t.path] = { n: (all[t.path]?.n ?? 0) + 1, last: Math.floor(Date.now() / 1000) };
  const keys = Object.keys(all);
  if (keys.length > 15000)
    keys
      .sort((a, b) => all[a].last - all[b].last)
      .slice(0, keys.length - 15000)
      .forEach((k) => delete all[k]);
  setUserData("playStats", all).catch(() => {});
}

// ---------- equalizer and volume levelling ----------
export const EQ_BANDS = [60, 230, 910, 3600, 14000];
export const EQ_PRESETS: Record<string, number[]> = {
  Flat: [0, 0, 0, 0, 0],
  "Bass boost": [6, 4, 0, 0, 0],
  "Treble boost": [0, 0, 0, 3, 6],
  Vocal: [-2, 0, 3, 3, 0],
  Rock: [4, 2, -1, 2, 4],
  Electronic: [5, 2, 0, 2, 4],
  Orchestral: [0, 0, 0, 2, 3],
  "Late night": [-3, 0, 2, 1, -2],
};
export type Sound = { eq: number[]; preset: string; level: boolean };
const loadSound = (): Sound => {
  try {
    return { eq: [0, 0, 0, 0, 0], preset: "Flat", level: false, ...JSON.parse(localStorage.getItem("hub.sound") ?? "{}") };
  } catch {
    return { eq: [0, 0, 0, 0, 0], preset: "Flat", level: false };
  }
};
let sound = loadSound();
const soundListeners = new Set<() => void>();
let graph: { ctx: AudioContext; filters: BiquadFilterNode[]; gain: GainNode; comp: DynamicsCompressorNode } | null = null;

/** Build the Web Audio chain the first time it's needed: song -> 5 EQ bands -> level gain -> compressor -> speakers. */
function ensureGraph() {
  if (graph || !audio || typeof AudioContext === "undefined") return graph;
  // The equalizer needs to read the audio, which the hub's file server allows for "anonymous" requests.
  // Switching that on reloads the song, so carry on from the same spot.
  if (audio.crossOrigin !== "anonymous") {
    const [src, at, wasPlaying] = [audio.src, audio.currentTime, !audio.paused];
    audio.crossOrigin = "anonymous";
    if (src) {
      audio.src = src;
      audio.addEventListener("loadedmetadata", () => ((audio.currentTime = at), wasPlaying && audio.play().catch(() => {})), { once: true });
    }
  }
  const ctx = new AudioContext();
  const src = ctx.createMediaElementSource(audio);
  const filters = EQ_BANDS.map((f, i) => {
    const b = ctx.createBiquadFilter();
    b.type = i === 0 ? "lowshelf" : i === EQ_BANDS.length - 1 ? "highshelf" : "peaking";
    b.frequency.value = f;
    b.Q.value = 1;
    return b;
  });
  const gain = ctx.createGain();
  const comp = ctx.createDynamicsCompressor();
  const chain: AudioNode[] = [src, ...filters, gain, comp, ctx.destination];
  chain.slice(1).forEach((n, i) => chain[i].connect(n));
  graph = { ctx, filters, gain, comp };
  return graph;
}

/** Apply the EQ and levelling to the current song (ReplayGain tag if it has one, else a gentle compressor). */
function applySound() {
  const flat = sound.eq.every((g) => g === 0);
  if (!graph && flat && !sound.level) return;
  const g = ensureGraph();
  if (!g) return;
  g.ctx.resume().catch(() => {});
  g.filters.forEach((f, i) => (f.gain.value = sound.eq[i] ?? 0));
  const rg = state.album?.tracks[state.index]?.gain;
  const on = sound.level;
  g.gain.gain.value = on && rg !== undefined ? Math.min(Math.pow(10, rg / 20), 2) : on ? 1.25 : 1;
  g.comp.threshold.value = on ? -24 : 0;
  g.comp.ratio.value = on ? 4 : 1;
  g.comp.knee.value = on ? 24 : 0;
}

export const soundCtl = {
  get: () => sound,
  set(s: Partial<Sound>) {
    sound = { ...sound, ...s };
    localStorage.setItem("hub.sound", JSON.stringify(sound));
    applySound();
    soundListeners.forEach((l) => l());
  },
};
export function useSound(): Sound {
  return useSyncExternalStore(
    (l) => {
      soundListeners.add(l);
      return () => soundListeners.delete(l);
    },
    () => sound,
  );
}

/** Keyboard media keys and the Windows / Linux media overlay show the song and control the player. */
function showInOs(album: Soundtrack, index: number) {
  const ms = typeof navigator === "undefined" ? undefined : navigator.mediaSession;
  if (!ms || typeof MediaMetadata === "undefined") return;
  const t = album.tracks[index];
  const art = coverSrc(t.cover ?? album.coverPath);
  ms.metadata = new MediaMetadata({ title: t.title, artist: t.artist ?? album.artist ?? "", album: t.album ?? album.title, artwork: art ? [{ src: art }] : [] });
}
if (typeof navigator !== "undefined" && navigator.mediaSession) {
  const ms = navigator.mediaSession;
  const on = (a: MediaSessionAction, f: () => void) => {
    try {
      ms.setActionHandler(a, f);
    } catch {
      /* not supported here */
    }
  };
  on("play", () => music.toggle());
  on("pause", () => music.toggle());
  on("nexttrack", () => music.skip(1));
  on("previoustrack", () => music.skip(-1));
  on("stop", () => music.stop());
}

export function useMusic(): State {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}
