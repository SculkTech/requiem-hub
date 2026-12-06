import { useEffect, useRef } from "react";

/**
 * The "arcane gear core": a brass-and-violet ring with a small teal eye in the middle,
 * drawn on a 480x270 pixel grid at ~30 fps and scaled up crisp (image-rendering: pixelated).
 * Only the eye blinks (every 6 s); the ring never does. Lightning jumps every 3.3 s.
 * When `animated` is false it draws one still frame.
 */
const W = 480;
const H = 270;

const C = {
  ink: "#0d0a14",
  violet: "#472a6a",
  violetHi: "#8e6ad6",
  violetLight: "#c4aaf0",
  brass1: "#6a4122",
  brass2: "#9e6a2c",
  brass3: "#d0a044",
  brass4: "#f2d67c",
  teal: "#4fe0c8",
  bone: "#d6d0bd",
};

type Star = { x: number; y: number; p: number };

function makeStars(n: number): Star[] {
  let s = 1337;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  return Array.from({ length: n }, () => ({ x: Math.floor(rnd() * W), y: Math.floor(rnd() * H), p: rnd() * Math.PI * 2 }));
}

function px(g: CanvasRenderingContext2D, x: number, y: number, c: string, s = 1) {
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), s, s);
}

function gear(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, teeth: number, rot: number, c: string) {
  for (let a = 0; a < Math.PI * 2; a += 1 / r) px(g, cx + Math.cos(a) * r, cy + Math.sin(a) * r, c);
  for (let i = 0; i < teeth; i++) {
    const a = rot + (i / teeth) * Math.PI * 2;
    px(g, cx + Math.cos(a) * (r + 1), cy + Math.sin(a) * (r + 1), c);
    px(g, cx + Math.cos(a) * (r + 2), cy + Math.sin(a) * (r + 2), c);
  }
}

function draw(g: CanvasRenderingContext2D, t: number, stars: Star[], shiftX: number) {
  const cx = W / 2 + shiftX;
  const cy = H / 2;

  // Ground + nebula
  const bg = g.createRadialGradient(cx, cy, 10, cx, cy, 260);
  bg.addColorStop(0, "#2a1a40");
  bg.addColorStop(0.5, "#1c1426");
  bg.addColorStop(1, C.ink);
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  for (const s of stars) {
    const b = 0.5 + 0.5 * Math.sin(t * 1.3 + s.p);
    if (b > 0.35) px(g, s.x, s.y, b > 0.85 ? C.violetLight : C.violet);
  }

  // Heartbeat glow behind the core
  const beat = 0.5 + 0.5 * Math.pow(Math.max(0, Math.sin(t * 2.2)), 8);
  const glow = g.createRadialGradient(cx, cy, 4, cx, cy, 70);
  glow.addColorStop(0, `rgba(142,106,214,${0.25 + 0.2 * beat})`);
  glow.addColorStop(1, "rgba(142,106,214,0)");
  g.fillStyle = glow;
  g.fillRect(cx - 80, cy - 80, 160, 160);

  // Outer turning ring + rune ring (one rune lit at a time)
  const R = 92;
  for (let a = 0; a < Math.PI * 2; a += 1 / R) {
    px(g, cx + Math.cos(a) * R, cy + Math.sin(a) * R, C.brass1);
    px(g, cx + Math.cos(a) * (R - 3), cy + Math.sin(a) * (R - 3), C.violet);
  }
  const runes = 24;
  const lit = Math.floor(t * 2) % runes;
  for (let i = 0; i < runes; i++) {
    const a = t * 0.15 + (i / runes) * Math.PI * 2;
    const x = cx + Math.cos(a) * (R - 8);
    const y = cy + Math.sin(a) * (R - 8);
    const c = i === lit ? C.brass4 : C.brass2;
    px(g, x - 1, y - 1, c, 2);
    if (i % 2 === 0) px(g, x + 1, y + 1, c);
  }
  // Spark running the ring
  const sa = t * 1.4;
  px(g, cx + Math.cos(sa) * R - 1, cy + Math.sin(sa) * R - 1, C.brass4, 3);
  px(g, cx + Math.cos(sa) * R - 2, cy + Math.sin(sa) * R - 2, "rgba(196,170,240,0.5)", 5);

  // Hexagram of six small gears with beams into the core
  const hexR = 58;
  const pts: [number, number][] = [];
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI / 2 + (i / 6) * Math.PI * 2 - t * 0.05;
    pts.push([cx + Math.cos(a) * hexR, cy + Math.sin(a) * hexR]);
  }
  g.strokeStyle = "rgba(142,106,214,0.35)";
  g.lineWidth = 1;
  g.beginPath();
  [[0, 2], [2, 4], [4, 0], [1, 3], [3, 5], [5, 1]].forEach(([a, b]) => {
    g.moveTo(Math.round(pts[a][0]) + 0.5, Math.round(pts[a][1]) + 0.5);
    g.lineTo(Math.round(pts[b][0]) + 0.5, Math.round(pts[b][1]) + 0.5);
  });
  g.stroke();
  pts.forEach(([x, y], i) => gear(g, x, y, 5, 6, t * (i % 2 ? 1 : -1), C.brass2));

  // Violet lightning between two hexagram gears every 3.3 s (visible for ~0.25 s)
  const phase = t % 3.3;
  if (phase < 0.25) {
    const k = Math.floor(t / 3.3) % 6;
    const [x0, y0] = pts[k];
    const [x1, y1] = pts[(k + 2) % 6];
    let lx = x0;
    let ly = y0;
    g.fillStyle = C.violetLight;
    for (let i = 1; i <= 12; i++) {
      const nx = x0 + ((x1 - x0) * i) / 12 + (Math.sin(i * 7 + t * 50) * 4);
      const ny = y0 + ((y1 - y0) * i) / 12 + (Math.cos(i * 5 + t * 40) * 4);
      const steps = Math.max(Math.abs(nx - lx), Math.abs(ny - ly));
      for (let s = 0; s < steps; s++) px(g, lx + ((nx - lx) * s) / steps, ly + ((ny - ly) * s) / steps, C.violetLight);
      lx = nx;
      ly = ny;
    }
  }

  // Core: brass gear framing the eye
  gear(g, cx, cy, 20, 12, -t * 0.3, C.brass3);
  gear(g, cx, cy, 17, 0, 0, C.brass1);

  // The eye: almond lids, teal iris with slit pupil that looks around. Blinks every 6 s.
  const blinkT = t % 6;
  const open = blinkT < 0.18 ? Math.abs(1 - blinkT / 0.09) : 1; // 1 -> 0 -> 1
  const eyeW = 11;
  const eyeH = Math.max(0, 6 * open);
  const lookX = Math.round(Math.sin(t * 0.4) * 3);
  const lookY = Math.round(Math.sin(t * 0.27) * 1);
  for (let x = -eyeW; x <= eyeW; x++) {
    const h = Math.round(eyeH * Math.sqrt(1 - (x * x) / (eyeW * eyeW)));
    px(g, cx + x, cy - h - 1, C.brass2);
    px(g, cx + x, cy + h + 1, C.brass2);
    for (let y = -h; y <= h; y++) {
      const dx = x - lookX;
      const dy = y - lookY;
      const d = Math.sqrt(dx * dx + dy * dy);
      let c = C.bone;
      if (d < 4.5) c = C.teal;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 4) c = C.ink;
      px(g, cx + x, cy + y, c);
    }
  }
}

export function EyeBackground({ animated, shiftX = 0 }: { animated: boolean; shiftX?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const g = canvas?.getContext("2d");
    if (!canvas || !g) return;
    const stars = makeStars(140);
    const start = performance.now();
    let raf = 0;
    let last = 0;
    const loop = (now: number) => {
      if (now - last >= 33) {
        last = now;
        draw(g, (now - start) / 1000, stars, shiftX);
      }
      raf = requestAnimationFrame(loop);
    };
    if (animated) raf = requestAnimationFrame(loop);
    else draw(g, 1.0, stars, shiftX);
    return () => cancelAnimationFrame(raf);
  }, [animated, shiftX]);

  return (
    <canvas
      ref={ref}
      width={W}
      height={H}
      aria-hidden="true"
      className="absolute inset-0 h-full w-full object-cover"
      style={{ imageRendering: "pixelated" }}
    />
  );
}
