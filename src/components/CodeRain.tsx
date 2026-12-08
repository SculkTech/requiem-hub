import { useEffect, useRef } from "react";

/** Falling code (Settings → Appearance → Background → Code rain), drawn in the theme's accent colour. */
export function CodeRain({ animated }: { animated: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    const g = cv?.getContext("2d");
    if (!cv || !g) return;
    const size = 16;
    const chars = "アイウエオカキクケコサシスセソタチツテトナニヌネノ0123456789ABCDEF<>/{}=+*";
    let drops: number[] = [];
    const fit = () => {
      cv.width = cv.clientWidth;
      cv.height = cv.clientHeight;
      drops = Array.from({ length: Math.ceil(cv.width / size) }, () => Math.random() * -50);
    };
    const step = () => {
      const css = getComputedStyle(document.documentElement);
      g.fillStyle = "rgb(0 0 0 / 0.08)";
      g.fillRect(0, 0, cv.width, cv.height);
      g.fillStyle = css.getPropertyValue("--color-glow").trim() || "#00ff41";
      g.font = `${size}px monospace`;
      drops.forEach((y, i) => {
        g.fillText(chars[(Math.random() * chars.length) | 0], i * size, y * size);
        drops[i] = y * size > cv.height && Math.random() > 0.975 ? 0 : y + 1;
      });
    };
    fit();
    window.addEventListener("resize", fit);
    if (!animated) for (let i = 0; i < 60; i++) step();
    const t = animated ? window.setInterval(step, 55) : 0;
    return () => {
      window.clearInterval(t);
      window.removeEventListener("resize", fit);
    };
  }, [animated]);
  return <canvas ref={ref} className="pointer-events-none absolute inset-0 h-full w-full opacity-60" aria-hidden="true" />;
}
