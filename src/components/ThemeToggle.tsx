import { useEffect, useRef } from "react";
import { motion, useMotionTemplate, useSpring, useTransform, useVelocity } from "framer-motion";
import { useTheme, type Theme } from "@/components/ThemeProvider";

const MOON = [
  "....##...#.",
  "..###...###",
  ".###.....#.",
  ".###.......",
  "####.......",
  "####.......",
  "#####......",
  ".######..#.",
  ".#########.",
  "..#######..",
  "....###....",
];

const SUN = [
  ".....#.....",
  ".....#.....",
  "..#.....#..",
  "....###....",
  "...#####...",
  "##.#####.##",
  "...#####...",
  "....###....",
  "..#.....#..",
  ".....#.....",
  ".....#.....",
];

const KNOB = 28; // px, matches .theme-toggle-knob
const TRAVEL = 30; // px between the two resting positions
const CELL = 1.5; // px per icon pixel
const MORPH_MS = 600;

// Where the rim light rests, in degrees clockwise from the top
const RIM = { dark: 180, light: 25 };
const INK = { dark: [255, 255, 255], light: [60, 52, 40] };

const pixels = (bitmap: string[]) => {
  const start = (KNOB - bitmap.length * CELL) / 2;
  return bitmap.flatMap((row, y) =>
    [...row].flatMap((c, x) => (c === "#" ? [{ x: start + x * CELL, y: start + y * CELL }] : [])),
  );
};
const ICON = { dark: pixels(MOON), light: pixels(SUN) };

const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const shuffled = <T,>(list: T[]) =>
  list
    .map((item) => ({ item, order: Math.random() }))
    .sort((a, b) => a.order - b.order)
    .map(({ item }) => item);

/** Pixel icon that scatters and re-forms whenever the theme changes. */
const PixelIcon = ({ theme }: { theme: Theme }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const shown = useRef(theme);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const from = shown.current;
    shown.current = theme;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = canvas.height = KNOB * dpr;
    ctx.scale(dpr, dpr);

    const source = shuffled(ICON[from]);
    const target = shuffled(ICON[theme]);
    const dots = Array.from({ length: Math.max(source.length, target.length) }, (_, i) => {
      const angle = Math.random() * Math.PI * 2;
      const reach = 4 + Math.random() * 9;
      const scatter = { x: KNOB / 2 + Math.cos(angle) * reach, y: KNOB / 2 + Math.sin(angle) * reach };
      return { a: source[i], b: target[i], scatter };
    });

    const draw = (progress: number) => {
      ctx.clearRect(0, 0, KNOB, KNOB);
      const rgb = INK[from].map((v, i) => Math.round(v + (INK[theme][i] - v) * progress));
      const bursting = progress < 0.4;
      const local = bursting ? progress / 0.4 : (progress - 0.4) / 0.6;
      // fast out of the old icon, gentle into the new one
      const eased = bursting ? 1 - (1 - local) ** 3 : local * local * (3 - 2 * local);
      for (const { a, b, scatter } of dots) {
        const start = bursting ? a ?? scatter : scatter;
        const end = bursting ? scatter : b ?? scatter;
        const alpha = (a ? 1 - progress : 0) + (b ? progress : 0);
        ctx.fillStyle = `rgba(${rgb.join(",")},${alpha})`;
        ctx.fillRect(start.x + (end.x - start.x) * eased, start.y + (end.y - start.y) * eased, CELL * 0.86, CELL * 0.86);
      }
    };

    if (from === theme || prefersReducedMotion()) {
      draw(1);
      return;
    }
    const began = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, Math.max(0, (now - began) / MORPH_MS));
      draw(progress);
      if (progress < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [theme]);

  return <canvas ref={canvasRef} className="theme-toggle-icon" />;
};

const ThemeToggle = () => {
  const { theme, toggleTheme } = useTheme();
  const light = theme === "light";

  const x = useSpring(light ? TRAVEL : 0, { stiffness: 520, damping: 25 });
  const velocity = useVelocity(x);
  const scaleX = useTransform(velocity, [-900, 0, 900], [1.2, 1, 1.2]);
  const scaleY = useTransform(velocity, [-900, 0, 900], [0.93, 1, 0.93]);

  const angle = useSpring(RIM[theme], { stiffness: 55, damping: 13 });
  const rimAngle = useMotionTemplate`${angle}deg`;
  const lightX = useTransform(angle, (a) => `${50 + 58 * Math.sin((a * Math.PI) / 180)}%`);
  const lightY = useTransform(angle, (a) => `${50 - 58 * Math.cos((a * Math.PI) / 180)}%`);

  const rimTarget = useRef(RIM[theme]);
  const previous = useRef(theme);
  useEffect(() => {
    if (previous.current === theme) return;
    previous.current = theme;
    // the light keeps orbiting the same way round instead of rewinding
    rimTarget.current -= theme === "light" ? RIM.dark - RIM.light : 360 - (RIM.dark - RIM.light);
    const target = theme === "light" ? TRAVEL : 0;
    if (prefersReducedMotion()) {
      x.jump(target);
      angle.jump(rimTarget.current);
    } else {
      x.set(target);
      angle.set(rimTarget.current);
    }
  }, [theme, x, angle]);

  return (
    <motion.button
      type="button"
      role="switch"
      aria-checked={!light}
      aria-label="Dark mode"
      className="theme-toggle"
      whileTap={{ scale: 0.95 }}
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        toggleTheme({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
      }}
      style={{ "--rim-angle": rimAngle, "--light-x": lightX, "--light-y": lightY } as Record<string, unknown>}
    >
      <motion.span className="theme-toggle-knob" style={{ x, scaleX, scaleY }}>
        <span className="theme-toggle-bloom" />
        <span className="theme-toggle-body" />
        <PixelIcon theme={theme} />
        <span className="theme-toggle-rim theme-toggle-rim-glow" />
        <span className="theme-toggle-rim" />
      </motion.span>
    </motion.button>
  );
};

export default ThemeToggle;
