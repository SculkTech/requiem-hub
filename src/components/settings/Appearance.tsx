import { useState } from "react";
import { coverSrc, DEFAULT_LOOK, errorText, lookPickVideo, themeExport, themeImport, tileArtClear, tileArtPick, wallpaperEngineList, type Wallpaper } from "../../lib/backend";
import { lookArtChanged, useLookArt } from "../../lib/lookArt";
import { THEMES } from "../../lib/theme";
import type { AppConfig, Look } from "../../lib/types";
import { SmallButton, Toggle } from "../Slab";

type Ui = AppConfig["ui"];

const BACKGROUNDS: [Look["background"], string][] = [
  ["gear", "Animated gear core (default)"],
  ["rain", "Code rain (falling code in the accent colour)"],
  ["plain", "Plain colour (no background)"],
  ["image", "My picture"],
  ["video", "My video"],
  ["wallpaper", "Wallpaper Engine wallpaper"],
  ["desktop", "See-through window (shows your desktop)"],
];
const FONTS = ["", "Segoe UI", "Bahnschrift", "Arial", "Verdana", "Tahoma", "Trebuchet MS", "Georgia", "Consolas"];
const fileName = (p: string) => p.split(/[\\/]/).pop() ?? p;

function Range(props: { label: string; value: number; min: number; max: number; step: number; unit: string; onChange: (v: number) => void }) {
  return (
    <label className="grid max-w-xl grid-cols-[200px_1fr_56px] items-center gap-3 py-1 text-[13px]">
      <span>{props.label}</span>
      <input type="range" className="music-range" min={props.min} max={props.max} step={props.step} value={props.value} onChange={(e) => props.onChange(Number(e.target.value))} />
      <span className="text-right text-[12px] text-steel-3">
        {props.value}
        {props.unit}
      </span>
    </label>
  );
}

function Choice<T extends string>(props: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <label className="grid max-w-xl grid-cols-[200px_1fr] items-center gap-3 py-1 text-[13px]">
      <span>{props.label}</span>
      <select className="field" value={props.value} onChange={(e) => props.onChange(e.target.value as T)}>
        {props.options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}

/** A picture the hub keeps a copy of (side menu logo, background picture): pick or remove. */
function PictureSlot({ id, label, onError }: { id: "logo" | "background"; label: string; onError: (m: string) => void }) {
  const url = useLookArt(id);
  return (
    <div className="flex max-w-xl items-center gap-3 py-1 text-[13px]">
      <span className="w-[200px]">{label}</span>
      {url ? <img src={url} alt="" className="h-10 w-10 rounded-[6px] object-cover" /> : <span className="text-steel-3">None</span>}
      <SmallButton
        className="w-28"
        onClick={() =>
          tileArtPick("look", id)
            .then(lookArtChanged)
            .catch((e) => onError(errorText(e)))
        }
      >
        Pick picture
      </SmallButton>
      {url && (
        <SmallButton
          className="w-24"
          onClick={() =>
            tileArtClear("look", id)
              .then(lookArtChanged)
              .catch((e) => onError(errorText(e)))
          }
        >
          Remove
        </SmallButton>
      )}
    </div>
  );
}

/** Wallpaper Engine wallpapers you have: video ones can be the background; the rest need the see-through window. */
function WallpaperPicker({ value, onPick, onDesktop }: { value: string; onPick: (file: string) => void; onDesktop: () => void }) {
  const [list, setList] = useState<Wallpaper[] | null>(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  if (!list) {
    return (
      <div className="flex items-center gap-3 py-2">
        <SmallButton
          className="w-52"
          onClick={() =>
            wallpaperEngineList()
              .then(setList)
              .catch((e) => setErr(errorText(e)))
          }
        >
          Show my wallpapers
        </SmallButton>
        {err && <span className="text-[12px] text-danger">{err}</span>}
      </div>
    );
  }
  if (list.length === 0) {
    return <p className="py-2 text-[12px] text-steel-3">No Wallpaper Engine wallpapers found in your Steam libraries. Subscribe to some in the Workshop, then try again.</p>;
  }
  const shown = list.filter((w) => w.title.toLowerCase().includes(q.toLowerCase())).slice(0, 120);
  return (
    <div className="flex max-w-3xl flex-col gap-2 py-2">
      <input className="field w-64" placeholder="Search wallpapers" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search wallpapers" />
      <div className="grid max-h-[320px] grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-2 overflow-y-auto pr-1">
        {shown.map((w) => {
          const video = !!w.file;
          const on = video && w.file === value;
          return (
            <button
              key={w.id}
              type="button"
              className={`we-tile ${on ? "on" : ""} ${video ? "" : "dim"}`}
              onClick={() => (video ? onPick(w.file!) : onDesktop())}
              title={video ? w.title : `${w.title}: a ${w.kind} wallpaper. Only Wallpaper Engine can draw it, so the hub will use the see-through window to show it live.`}
            >
              {w.preview ? <img src={coverSrc(w.preview)} alt="" loading="lazy" /> : <span className="we-none" />}
              <span className="truncate text-[11px]">{w.title}</span>
              <span className="text-[10px] uppercase text-steel-3">{video ? "Video" : `${w.kind || "other"} · see-through`}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

const exportable = (ui: Ui) => {
  const { background_file: _file, ...look } = { ...DEFAULT_LOOK, ...ui.look };
  return { requiemHubTheme: 1, theme: ui.theme, custom_colors: ui.custom_colors, look, reduce_motion: ui.reduce_motion };
};

/** Take a theme file's values, keeping only known settings of the right type. */
function readTheme(text: string, ui: Ui): Ui {
  const t = JSON.parse(text);
  if (!t || t.requiemHubTheme !== 1) throw new Error("That isn't a Requiem Hub theme file.");
  const look: Record<string, unknown> = { ...DEFAULT_LOOK, ...ui.look };
  for (const [k, v] of Object.entries(t.look ?? {})) {
    if (k !== "background_file" && k in DEFAULT_LOOK && typeof v === typeof (DEFAULT_LOOK as Record<string, unknown>)[k]) look[k] = v;
  }
  const hex = (v: unknown, d: string) => (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v : d);
  const c = t.custom_colors ?? {};
  return {
    ...ui,
    theme: THEMES.some((x) => x.id === t.theme) ? t.theme : ui.theme,
    reduce_motion: typeof t.reduce_motion === "boolean" ? t.reduce_motion : ui.reduce_motion,
    custom_colors: {
      background: hex(c.background, ui.custom_colors.background),
      panel: hex(c.panel, ui.custom_colors.panel),
      accent: hex(c.accent, ui.custom_colors.accent),
      action: hex(c.action, ui.custom_colors.action),
      text: hex(c.text, ui.custom_colors.text),
    },
    look: look as Look,
  };
}

/** Settings → Appearance: everything after the theme and colours. Changes preview right away; Done keeps them. */
export function AppearanceExtras({ ui, startUi, os, onUi }: { ui: Ui; startUi: Ui; os: string; onUi: (u: Partial<Ui>) => void }) {
  const look = { ...DEFAULT_LOOK, ...ui.look };
  const set = (p: Partial<Look>) => onUi({ look: { ...look, ...p } });
  const [note, setNote] = useState("");
  const fail = (m: string) => setNote(m);
  const otherFont = !FONTS.includes(look.font);
  // Windows switches see-through live; Linux can only set it when the window opens.
  const seeThroughChanged = os !== "windows" && (startUi.look?.background === "desktop") !== (look.background === "desktop");

  return (
    <>
      <div className="side-label mt-6">Background</div>
      <Choice label="Behind the screens" value={look.background} options={BACKGROUNDS} onChange={(background) => set({ background })} />
      {(look.background === "gear" || look.background === "rain") && (
        <Toggle label="Animate the background" checked={ui.animated_background} onChange={(v) => onUi({ animated_background: v })} hint="Off keeps it as a still picture." />
      )}
      {look.background === "image" && <PictureSlot id="background" label="Picture" onError={fail} />}
      {look.background === "video" && (
        <div className="flex max-w-xl items-center gap-3 py-1 text-[13px]">
          <span className="w-[200px]">Video</span>
          <span className="min-w-0 flex-1 truncate text-steel-3">{look.background_file ? fileName(look.background_file) : "None"}</span>
          <SmallButton
            className="w-28"
            onClick={() =>
              lookPickVideo()
                .then((f) => f && set({ background_file: f }))
                .catch((e) => fail(errorText(e)))
            }
          >
            Pick video
          </SmallButton>
        </div>
      )}
      {look.background === "wallpaper" && (
        <>
          <p className="max-w-xl text-[12px] text-steel-3">
            Video wallpapers play right in the hub. Scene and web wallpapers can only be drawn by Wallpaper Engine itself, so picking one switches to the see-through window, which
            shows it live from your desktop.
          </p>
          <WallpaperPicker value={look.background_file} onPick={(f) => set({ background_file: f })} onDesktop={() => set({ background: "desktop" })} />
        </>
      )}
      {["image", "video", "wallpaper"].includes(look.background) && (
        <Range label="Darken it" value={look.background_dim} min={0} max={90} step={5} unit="%" onChange={(background_dim) => set({ background_dim })} />
      )}
      {look.background === "desktop" && (
        <>
          {os === "windows" && (
            <Choice
              label="Glass"
              value={look.glass}
              options={[
                ["mica", "Mica (soft tint, Windows 11)"],
                ["acrylic", "Acrylic (frosted blur)"],
                ["clear", "Clear (see your wallpaper sharp)"],
              ]}
              onChange={(glass) => set({ glass })}
            />
          )}
          <p className="max-w-xl text-[12px] text-steel-3">
            With Wallpaper Engine running, its wallpaper (scenes too) shows through the hub. Turn panels down below to see more of it.
          </p>
        </>
      )}
      {seeThroughChanged && (
        <p className="max-w-xl text-[12px] text-brass-4">
          Press Done, then close and reopen the hub to switch the see-through window {look.background === "desktop" ? "on" : "off"}.
        </p>
      )}

      <div className="side-label mt-6">Text</div>
      <Choice
        label="Font"
        value={otherFont ? "other" : look.font}
        options={[...FONTS.map((f): [string, string] => [f, f || "Motiva Sans (Steam's font, default)"]), ["other", "Another font on this PC…"]]}
        onChange={(f) => set({ font: f === "other" ? "Calibri" : f })}
      />
      {otherFont && (
        <label className="grid max-w-xl grid-cols-[200px_1fr] items-center gap-3 py-1 text-[13px]">
          <span>Font name</span>
          <input
            className="field"
            value={look.font}
            maxLength={40}
            onChange={(e) => set({ font: e.target.value.replace(/[^\p{L}\p{N} -]/gu, "") })}
            placeholder="Exactly as Windows lists it"
          />
        </label>
      )}
      <Range label="Size of everything" value={look.text_scale} min={80} max={150} step={5} unit="%" onChange={(text_scale) => set({ text_scale })} />

      <div className="side-label mt-6">Panels</div>
      <Choice
        label="Corners"
        value={look.corners}
        options={[
          ["rounded", "Rounded"],
          ["square", "Square"],
        ]}
        onChange={(corners) => set({ corners })}
      />
      <Range label="How solid panels are" value={look.panel_opacity} min={30} max={100} step={5} unit="%" onChange={(panel_opacity) => set({ panel_opacity })} />
      <Range label="Blur behind panels" value={look.blur} min={0} max={40} step={2} unit="px" onChange={(blur) => set({ blur })} />

      <div className="side-label mt-6">Layout</div>
      <Toggle label="Compact mode" checked={look.compact} onChange={(compact) => set({ compact })} hint="Tighter spacing so more fits on screen." />
      <Range label="Library cover size" value={look.cover_size} min={100} max={240} step={10} unit="px" onChange={(cover_size) => set({ cover_size })} />
      <Toggle
        label="Accent colour from the game's cover"
        checked={look.accent_from_cover}
        onChange={(accent_from_cover) => set({ accent_from_cover })}
        hint="Tabs and highlights take the main colour of the game you select in the Library."
      />

      <div className="side-label mt-6">Animations</div>
      <Choice
        label="Animations"
        value={ui.reduce_motion ? "off" : look.quick_animations ? "quick" : "full"}
        options={[
          ["full", "Full"],
          ["quick", "Quick (shorter and snappier)"],
          ["off", "Off"],
        ]}
        onChange={(m) => onUi({ reduce_motion: m === "off", look: { ...look, quick_animations: m === "quick" } })}
      />

      <div className="side-label mt-6">Side menu</div>
      <label className="grid max-w-xl grid-cols-[200px_1fr] items-center gap-3 py-1 text-[13px]">
        <span>Title</span>
        <input className="field" value={look.title} maxLength={24} placeholder="Requiem" onChange={(e) => set({ title: e.target.value })} />
      </label>
      <label className="grid max-w-xl grid-cols-[200px_1fr] items-center gap-3 py-1 text-[13px]">
        <span>Subtitle</span>
        <input className="field" value={look.subtitle} maxLength={24} placeholder="Game hub" onChange={(e) => set({ subtitle: e.target.value })} />
      </label>
      <PictureSlot id="logo" label="Logo (replaces the gear)" onError={fail} />
      <p className="max-w-xl text-[12px] text-steel-3">To move or hide side menu buttons, press Edit buttons at the bottom of the menu, then drag them or use the eye.</p>

      <div className="side-label mt-6">Theme files</div>
      <div className="flex max-w-xl flex-wrap gap-2">
        <SmallButton
          className="w-36"
          onClick={() =>
            themeExport(JSON.stringify(exportable(ui), null, 2))
              .then((ok) => ok && setNote("Theme saved."))
              .catch((e) => fail(errorText(e)))
          }
        >
          Save theme…
        </SmallButton>
        <SmallButton
          className="w-36"
          onClick={() =>
            themeImport()
              .then((t) => {
                if (!t) return;
                onUi(readTheme(t, ui));
                setNote("Theme loaded. Press Done to keep it.");
              })
              .catch((e) => fail(e instanceof Error ? e.message : errorText(e)))
          }
        >
          Load theme…
        </SmallButton>
        <SmallButton className="w-44" onClick={() => onUi({ look: { ...DEFAULT_LOOK, background_file: look.background_file } })}>
          Reset these options
        </SmallButton>
      </div>
      <p className="mt-1 max-w-xl text-[12px] text-steel-3">A theme file holds your colours and everything on this page except pictures and videos, so you can share it.</p>
      {note && <p className="mt-2 text-[12px] text-brass-4">{note}</p>}
    </>
  );
}
