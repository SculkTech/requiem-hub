import { useEffect, useRef } from "react";
import { EyeCore } from "./eye/eyeCore.js";
import baseUrl from "./eye/background.png";

/**
 * The Requiem of Gears v0.6 "arcane gear core", drawn the same way Geared Core draws it:
 * base ring art (graded), a scrolling nebula added on top, the 480x270 pixel overlay
 * repainted about 30 times a second (rings, runes, sparks, lightning, the teal eye),
 * soft glows added on top, then a breathing vignette. The whole 480x270 picture is
 * scaled up crisp to cover the window, shifted right by `shiftX` CSS pixels so the
 * core sits in the free room beside the side panel.
 */
const W = 480;
const H = 270;
const FRAME_MS = 33;

type Img = { w: number; h: number; px: Int32Array };

/** ABGR ints (red in the low byte) are RGBA bytes in memory, so this is a straight copy. */
function toCanvas(img: Img): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = img.w;
  c.height = img.h;
  const data = new ImageData(img.w, img.h);
  data.data.set(new Uint8Array(img.px.buffer, img.px.byteOffset, img.px.byteLength));
  c.getContext("2d")!.putImageData(data, 0, 0);
  return c;
}

function loadBase(): Promise<Img> {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => {
      const c = document.createElement("canvas");
      c.width = W;
      c.height = H;
      const g = c.getContext("2d")!;
      g.drawImage(im, 0, 0);
      const d = g.getImageData(0, 0, W, H);
      const px = new Int32Array(W * H);
      new Uint8Array(px.buffer).set(d.data);
      resolve({ w: W, h: H, px });
    };
    im.onerror = reject;
    im.src = baseUrl;
  });
}

type Baked = { base: HTMLCanvasElement; nebula: HTMLCanvasElement; vignette: HTMLCanvasElement; glow: HTMLCanvasElement };
let baked: Promise<Baked> | null = null;

function bake(): Promise<Baked> {
  baked ??= loadBase().then((base) => {
    EyeCore.init();
    EyeCore.gradeImage(base);
    const out = {
      base: toCanvas(base),
      nebula: toCanvas(EyeCore.bakeNebula()),
      vignette: toCanvas(EyeCore.bakeVignette()),
      glow: toCanvas(EyeCore.bakeGlow()),
    };
    EyeCore.bakeStarsAndVeins();
    return out;
  });
  return baked;
}

export function EyeBackground({ animated, shiftX = 0 }: { animated: boolean; shiftX?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const screen = canvas?.getContext("2d");
    if (!canvas || !screen) return;
    let raf = 0;
    let alive = true;
    let cleanupResize: (() => void) | null = null;

    bake().then((tex) => {
      if (!alive) return;
      const S = EyeCore.S;
      // 480x270 work canvas: everything is composed here, then scaled up once.
      const work = document.createElement("canvas");
      work.width = W;
      work.height = H;
      const g = work.getContext("2d")!;
      const overlay = new ImageData(W, H);
      const overlayPx = new Int32Array(overlay.data.buffer);
      const overlayCanvas = document.createElement("canvas");
      overlayCanvas.width = W;
      overlayCanvas.height = H;
      const og = overlayCanvas.getContext("2d")!;
      const tinted = new Map<string, HTMLCanvasElement>();
      let drawnFrame = -1;

      const tintGlow = (r: number, gg: number, b: number) => {
        const key = `${r.toFixed(3)},${gg.toFixed(3)},${b.toFixed(3)}`;
        let c = tinted.get(key);
        if (!c) {
          c = document.createElement("canvas");
          c.width = 32;
          c.height = 32;
          const cg = c.getContext("2d")!;
          cg.drawImage(tex.glow, 0, 0);
          const d = cg.getImageData(0, 0, 32, 32);
          for (let i = 0; i < d.data.length; i += 4) {
            d.data[i] *= r;
            d.data[i + 1] *= gg;
            d.data[i + 2] *= b;
          }
          cg.putImageData(d, 0, 0);
          tinted.set(key, c);
        }
        return c;
      };

      // Same as Geared Core's paintIfNeeded: clear last frame's pixels, paint, copy the new ones.
      const paintIfNeeded = (frame: number, t: number) => {
        if (frame === drawnFrame) return;
        drawnFrame = frame;
        for (let i = 0; i < S.dirtyCount; i++) {
          const p = S.dirty[i];
          S.buf[p] = 0;
          S.marked[p] = 0;
          overlayPx[p] = 0;
        }
        S.dirtyCount = 0;
        S.glowCount = 0;
        EyeCore.paint(t);
        for (let i = 0; i < S.dirtyCount; i++) {
          const p = S.dirty[i];
          overlayPx[p] = EyeCore.toAbgr(S.buf[p]);
        }
        og.putImageData(overlay, 0, 0);
      };

      const render = (ms: number) => {
        const t = animated ? ms / 1000 : 7.3;
        paintIfNeeded(animated ? Math.floor(ms / FRAME_MS) : 0, t);
        const breathe = animated ? 0.93 + 0.04 * Math.sin(t * 7.3) + 0.03 * Math.sin(t * 13.1 + 1) : 0.95;

        g.globalCompositeOperation = "source-over";
        g.globalAlpha = 1;
        g.fillStyle = "#050208";
        g.fillRect(0, 0, W, H);
        g.drawImage(tex.base, 0, 0);
        // Tint the base by `breathe` (it sits on an almost black fill).
        g.fillStyle = `rgba(0,0,0,${1 - breathe})`;
        g.fillRect(0, 0, W, H);

        // Nebula, added on top and scrolling sideways.
        g.globalCompositeOperation = "lighter";
        g.globalAlpha = Math.max(0, Math.min(1, (0.75 + 0.25 * Math.sin(t * 0.3)) * breathe));
        const off = Math.trunc(t * 3) % W;
        g.drawImage(tex.nebula, off, 0, W - off, H, 0, 0, W - off, H);
        if (off > 0) g.drawImage(tex.nebula, 0, 0, off, H, W - off, 0, off, H);

        g.globalCompositeOperation = "source-over";
        g.globalAlpha = 1;
        g.drawImage(overlayCanvas, 0, 0);

        // Soft glows (sparks, eye, lightning), added on top.
        g.globalCompositeOperation = "lighter";
        const glows = S.glows as Float32Array;
        for (let i = 0; i < S.glowCount; i++) {
          const k = i * 7;
          const size = Math.max(2, Math.round(glows[k + 2] * 2));
          g.globalAlpha = Math.min(1, glows[k + 6]) * breathe;
          g.drawImage(tintGlow(glows[k + 3], glows[k + 4], glows[k + 5]), Math.round(glows[k] - size / 2), Math.round(glows[k + 1] - size / 2), size, size);
        }

        g.globalCompositeOperation = "source-over";
        g.globalAlpha = Math.min(1, animated ? (0.6 + 0.08 * Math.sin(t * 0.8)) / 0.68 : 1);
        g.drawImage(tex.vignette, 0, 0);
        g.globalAlpha = 1;

        // Scale the 480x270 picture to cover the window, like Geared Core (1.04 overscan).
        const dpr = window.devicePixelRatio || 1;
        const cw = Math.round(canvas.clientWidth * dpr);
        const ch = Math.round(canvas.clientHeight * dpr);
        if (canvas.width !== cw || canvas.height !== ch) {
          canvas.width = cw;
          canvas.height = ch;
        }
        const scale = Math.max(cw / W, ch / H) * 1.04;
        screen.imageSmoothingEnabled = false;
        screen.fillStyle = "#050208";
        screen.fillRect(0, 0, cw, ch);
        screen.drawImage(work, (cw - W * scale) / 2 + shiftX * dpr, (ch - H * scale) / 2, W * scale, H * scale);
      };

      if (!animated) {
        render(0);
        const onResize = () => render(0);
        window.addEventListener("resize", onResize);
        cleanupResize = () => window.removeEventListener("resize", onResize);
        return;
      }
      let last = 0;
      const loop = (now: number) => {
        // About 30 fps, like the mod; skip work while the window is hidden.
        if (now - last >= FRAME_MS - 2 && !document.hidden) {
          last = now;
          render(now);
        }
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    });

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      cleanupResize?.();
    };
  }, [animated, shiftX]);

  return <canvas ref={ref} aria-hidden="true" className="eye-bg absolute inset-0 h-full w-full" />;
}
