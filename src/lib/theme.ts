import type { AppConfig } from "./types";
import { DEFAULT_LOOK, uiZoom, windowSeeThrough } from "./backend";

/** The UI zoom (Settings → Appearance → Size). Native panels multiply their boxes by it. */
export let uiScale = 1;
let seeThrough = "";

/** Put a theme on the page: built-in ones are CSS blocks keyed by data-theme; the custom one feeds its five picks in as CSS variables. Then the Appearance extras. */
export function applyTheme(ui: AppConfig["ui"]) {
  const root = document.documentElement;
  root.dataset.theme = ui.theme || "deadlock";
  const c = ui.theme === "custom" ? ui.custom_colors : ui.theme_colors?.[ui.theme];
  const vars: [string, string | undefined][] = [
    ["--c-bg", c?.background],
    ["--c-panel", c?.panel],
    ["--c-accent", c?.accent],
    ["--c-action", c?.action],
    ["--c-text", c?.text],
  ];
  for (const [k, v] of vars) {
    if (/^#[0-9a-fA-F]{6}$/.test(v ?? "")) root.style.setProperty(k, v!);
    else root.style.removeProperty(k);
  }

  const look = { ...DEFAULT_LOOK, ...ui.look };
  root.dataset.bg = look.background;
  root.dataset.corners = look.corners;
  root.dataset.density = look.compact ? "compact" : "normal";
  root.dataset.motion = ui.reduce_motion ? "off" : look.quick_animations ? "quick" : "full";
  root.style.setProperty("--glass", `${look.panel_opacity}%`);
  root.style.setProperty("--blur", `${look.blur}px`);
  root.style.setProperty("--cover", `${look.cover_size}px`);
  if (look.font) root.style.setProperty("--font-sans", `"${look.font}", "Motiva Sans", Arial, sans-serif`);
  else root.style.removeProperty("--font-sans");
  const scale = look.text_scale / 100;
  if (scale !== uiScale) {
    uiScale = scale;
    uiZoom(scale).catch(() => {});
  }
  accentOn = look.accent_from_cover;
  if (!accentOn) setCoverAccent(null);
  // See-through window and its glass switch live (the window was made able to at start).
  const st = look.background === "desktop" ? look.glass : "off";
  if (st !== seeThrough) {
    const first = seeThrough === "";
    seeThrough = st;
    if (!(first && st === "off")) windowSeeThrough(st !== "off", look.glass).catch(() => {});
  }
}

/** The Requiem colours, the starting point for "Custom". */
export const DEFAULT_COLORS = { background: "#0d0a14", panel: "#42434b", accent: "#8e6ad6", action: "#d0a044", text: "#d6d0bd" };

export const THEMES: { id: string; label: string; hint: string }[] = [
  { id: "deadlock", label: "Deadlock", hint: "Occult noir: night-green city glow, tarnished brass and bone, serif headings (the default)." },
  { id: "dl-mina", label: "Deadlock · Mina", hint: "Midnight navy and umbrella red with sharp high-contrast serifs." },
  { id: "dl-rem", label: "Deadlock · Rem", hint: "Dreamy indigo with ghost-cyan glow and handwritten headings." },
  { id: "dl-bebop", label: "Deadlock · Bebop", hint: "Slate steel, rust orange and robot-eye green, art deco lettering." },
  { id: "dl-venator", label: "Deadlock · Venator", hint: "Black and violet smoke with a flame-orange PLAY and blackletter title." },
  { id: "dl-silver", label: "Deadlock · Silver", hint: "Blood-moon orange and gold eyes on soot black." },
  { id: "requiem", label: "Requiem", hint: "Graphite, purple tabs and brass." },
  { id: "ae2", label: "AE2", hint: "Blackout terminal: near-black slate with ME-blue highlights." },
  { id: "steam", label: "Steam dark", hint: "Steam's navy and blue, with a green main button." },
  { id: "discord", label: "Discord", hint: "Dark greys with blurple, like the Discord app." },
  { id: "nitro", label: "Discord Nitro", hint: "Deep purple with pink and violet glow." },
  { id: "xbox", label: "Original Xbox", hint: "Black and moss green with a lime glow." },
  { id: "xboxsx", label: "Xbox Series X", hint: "Matte black with Xbox green." },
  { id: "ps5", label: "PlayStation 5", hint: "Night black and blue, soft and round." },
  { id: "ps3", label: "PlayStation 3", hint: "Deep blue waves with silver text." },
  { id: "gamecube", label: "GameCube", hint: "Indigo and purple with a green main button." },
  { id: "steamos", label: "SteamOS", hint: "Steam Deck dark grey with bright blue." },
  { id: "matrix", label: "Matrix", hint: "Black and terminal green with falling code (colours are yours to change)." },
  { id: "donut", label: "Donut Shop", hint: "Orange, hot pink and lilac with cream stripes, sprinkles and a donut logo." },
  { id: "custom", label: "Custom", hint: "Pick your own five colours below." },
];

const ACCENT_VARS = ["--color-tab", "--color-glow", "--color-tab-light", "--color-tab-dim"];
let accentFor: string | null = null;
let accentOn = false;

/** Tint the accent (tabs, highlights) with the most colourful shade of a cover picture; null puts the theme's back. */
export function setCoverAccent(url: string | null | undefined) {
  const root = document.documentElement;
  const clear = () => ACCENT_VARS.forEach((v) => root.style.removeProperty(v));
  accentFor = accentOn ? (url ?? null) : null;
  if (!accentFor || !url) return clear();
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => {
    if (accentFor !== url) return;
    try {
      const c = document.createElement("canvas");
      c.width = c.height = 24;
      const g = c.getContext("2d", { willReadFrequently: true })!;
      g.drawImage(img, 0, 0, 24, 24);
      const px = g.getImageData(0, 0, 24, 24).data;
      // Weight each pixel by how colourful it is, skipping near-black, near-white and greys.
      let [r, gr, b, w] = [0, 0, 0, 0];
      for (let i = 0; i < px.length; i += 4) {
        const [pr, pg, pb] = [px[i], px[i + 1], px[i + 2]];
        const max = Math.max(pr, pg, pb);
        const min = Math.min(pr, pg, pb);
        const sat = max ? (max - min) / max : 0;
        if (max < 50 || min > 220 || sat < 0.25) continue;
        const k = sat * sat;
        [r, gr, b, w] = [r + pr * k, gr + pg * k, b + pb * k, w + k];
      }
      if (w < 1) return clear();
      const [h, s] = toHs(r / w, gr / w, b / w);
      const shade = (l: number) => `hsl(${h.toFixed(0)} ${Math.max(45, s).toFixed(0)}% ${l}%)`;
      root.style.setProperty("--color-tab", shade(62));
      root.style.setProperty("--color-glow", shade(62));
      root.style.setProperty("--color-tab-light", shade(80));
      root.style.setProperty("--color-tab-dim", shade(42));
    } catch {
      // The picture's server didn't allow reading it: keep the theme's accent.
    }
  };
  img.src = url;
}

/** Hue (0-360) and saturation (0-100) of an RGB colour. */
function toHs(r: number, g: number, b: number): [number, number] {
  [r, g, b] = [r / 255, g / 255, b / 255];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === min) return [0, 0];
  const l = (max + min) / 2;
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s * 100];
}
