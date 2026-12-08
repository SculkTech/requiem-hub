import { coverSrc, DEFAULT_LOOK } from "../lib/backend";
import { useLookArt } from "../lib/lookArt";
import type { AppConfig } from "../lib/types";
import { EyeBackground } from "./EyeBackground";
import { CodeRain } from "./CodeRain";

/**
 * What sits behind the screens (Settings → Appearance → Background): the animated gear
 * core, a plain colour, your picture, a video (your own or a Wallpaper Engine one), or
 * nothing at all so a see-through window shows the desktop.
 */
export function Backdrop({ ui, animated, shiftX }: { ui: AppConfig["ui"]; animated: boolean; shiftX: number }) {
  const look = { ...DEFAULT_LOOK, ...ui.look };
  const picture = useLookArt("background");

  if (look.background === "gear") return <EyeBackground animated={animated && ui.animated_background} shiftX={shiftX} />;
  if (look.background === "rain") return <CodeRain animated={animated && ui.animated_background} />;
  if (look.background === "plain" || look.background === "desktop") return null;
  const dim = <div className="backdrop-media" style={{ background: `rgb(0 0 0 / ${look.background_dim}%)` }} />;
  if (look.background === "image")
    return picture ? (
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <img src={picture} alt="" className="backdrop-media object-cover" />
        {dim}
      </div>
    ) : null;
  // video or a Wallpaper Engine video
  return look.background_file ? (
    <div className="pointer-events-none absolute inset-0" aria-hidden="true">
      <video key={look.background_file} src={coverSrc(look.background_file)} className="backdrop-media object-cover" autoPlay loop muted playsInline />
      {dim}
    </div>
  ) : null;
}
