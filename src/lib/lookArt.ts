import { useEffect, useState } from "react";
import { coverSrc, tileArtGet } from "./backend";

const EVENT = "hub-look-art";

/** Tell the logo and background to reload after Settings picked or cleared a picture. */
export const lookArtChanged = () => window.dispatchEvent(new Event(EVENT));

/** URL of the side menu logo or background picture you picked (Appearance), if any. */
export function useLookArt(id: "logo" | "background"): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const load = () =>
      tileArtGet([`look:${id}`])
        .then((a) => setUrl(coverSrc(a[`look:${id}`])))
        .catch(() => {});
    load();
    window.addEventListener(EVENT, load);
    return () => window.removeEventListener(EVENT, load);
  }, [id]);
  return url;
}
