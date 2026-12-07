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
};
const rnd = (n: number) => Math.floor(Math.random() * n);
/**
 * Works like Spotify: shuffle mixes the songs in the queue (the one playing stays put),
 * Next and Back walk that order, and turning shuffle off puts the list back in order.
 * "Play next" and "Add to queue" songs play before the rest of the list.
 */
let unshuffled: Track[] | null = null;
let queued = 0;
const mix = <T>(a: T[]) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
/** Songs carry their album's cover and name, so a queue can mix albums. */
const own = (a: Soundtrack) => a.tracks.map((t) => (t.cover === undefined ? { ...t, cover: a.coverPath ?? null, album: t.album ?? a.title } : t));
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
  /** Play a list from `index`. `same` = moving within the current queue (Next, Back, double-click). */
  play(album: Soundtrack, index = 0, same = false) {
    if (!audio || !album.tracks[index]) return;
    if (!same) {
      queued = 0;
      unshuffled = null;
      if (state.shuffle && album.tracks.length > 1) {
        unshuffled = album.tracks;
        const rest = album.tracks.filter((_, i) => i !== index);
        album = { ...album, tracks: [album.tracks[index], ...mix(rest)] };
        index = 0;
      }
    }
    set({ album, index, time: 0, length: 0 });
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
    const list = own(a);
    list.splice(state.index + 1 + (next ? 0 : queued), 0, ...tracks);
    queued += tracks.length;
    unshuffled = unshuffled && [...unshuffled, ...tracks];
    set({ album: { ...a, appId: "queue", title: "Queue", coverPath: null, tracks: list } });
  },
  /** Queue editing: take a song out, move it up/down, or drop everything after the current song. */
  removeAt(i: number) {
    const a = state.album;
    if (!a || i === state.index) return;
    const gone = a.tracks[i].path;
    unshuffled = unshuffled && unshuffled.filter((t) => t.path !== gone);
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
    if (a) {
      set({ album: { ...a, appId: "queue", tracks: a.tracks.slice(0, state.index + 1) } });
      queued = 0;
      unshuffled = null;
    }
  },
  skip(by: number) {
    const a = state.album;
    if (!a) return;
    // Back restarts the song when it's past the first few seconds (or it's the first song).
    if (by < 0 && ((audio && audio.currentTime > 3) || state.index === 0)) return music.seek(0);
    if (by > 0 && queued > 0) queued--;
    const next = state.index + by;
    if (next >= 0 && next < a.tracks.length) music.play(a, next, true);
    else if (by > 0 && state.repeat === "all") music.play(a, 0, true);
    else if (by > 0) audio?.pause();
  },
  /** Put every song from these albums in the queue, shuffled. */
  shuffleAll(albums: Soundtrack[]) {
    const tracks = albums.flatMap(own);
    if (!tracks.length) return;
    localStorage.setItem("hub.shuffle", "1");
    set({ shuffle: true });
    music.playList(tracks, rnd(tracks.length), "Shuffle all");
  },
  setShuffle(on: boolean) {
    localStorage.setItem("hub.shuffle", on ? "1" : "0");
    const a = state.album;
    if (a && on !== state.shuffle && a.tracks.length > 1) {
      const cur = a.tracks[state.index];
      let tracks: Track[];
      if (on) {
        // The current song and the ones you queued come first; every other song is mixed after them.
        unshuffled = a.tracks;
        const keep = state.index + 1 + queued;
        tracks = [...a.tracks.slice(state.index, keep), ...mix([...a.tracks.slice(0, state.index), ...a.tracks.slice(keep)])];
      } else {
        // Back to the list's own order, carrying on after the current song.
        tracks = unshuffled ?? a.tracks;
        unshuffled = null;
        queued = 0;
      }
      const index = Math.max(
        0,
        tracks.findIndex((t) => t.path === cur.path),
      );
      set({ album: { ...a, tracks }, index });
    }
    set({ shuffle: on });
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
