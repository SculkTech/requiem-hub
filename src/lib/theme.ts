import type { AppConfig } from "./types";

/** Put a theme on the page: built-in ones are CSS blocks keyed by data-theme; the custom one feeds its five picks in as CSS variables. */
export function applyTheme(ui: AppConfig["ui"]) {
  const root = document.documentElement;
  root.dataset.theme = ui.theme || "requiem";
  const c = ui.custom_colors;
  const vars: [string, string][] = [
    ["--c-bg", c?.background],
    ["--c-panel", c?.panel],
    ["--c-accent", c?.accent],
    ["--c-action", c?.action],
    ["--c-text", c?.text],
  ];
  for (const [k, v] of vars) {
    if (ui.theme === "custom" && /^#[0-9a-fA-F]{6}$/.test(v ?? "")) root.style.setProperty(k, v);
    else root.style.removeProperty(k);
  }
}

export const THEMES: { id: string; label: string; hint: string }[] = [
  { id: "requiem", label: "Requiem", hint: "Graphite, purple tabs and brass (the default)." },
  { id: "ae2", label: "AE2", hint: "Blackout terminal: near-black slate with ME-blue highlights." },
  { id: "steam", label: "Steam dark", hint: "Steam's navy and blue, with a green main button." },
  { id: "custom", label: "Custom", hint: "Pick your own five colours below." },
];
