import { useEffect, useRef, useState } from "react";
import { motion, useInView, useReducedMotion, useScroll, useSpring, useTransform } from "framer-motion";
import { ArrowUpRight, Gamepad2, Github, Pause, Play } from "lucide-react";
import ScrollReveal from "@/components/animations/ScrollReveal";

interface Game {
  title: string;
  tagline: string;
  url: string;
  liveUrl: string;
  video: string;
  /** H.264 MP4 for phones/tablets: hardware-decoded everywhere, unlike VP8 WebM. */
  videoMobile: string;
  poster: string;
  stat: { value: string; label: string };
  highlights: string[];
  tags: string[];
}

const games: Game[] = [
  {
    title: "KartHero",
    tagline: "A 3D multiplayer kart racer that runs in any browser tab.",
    url: "https://github.com/Divijv8/KartHero",
    liveUrl: "https://karthero.divij-game.workers.dev/",
    video: "/previews/karthero.webm",
    videoMobile: "/previews/karthero.mp4",
    poster: "/previews/karthero.jpg",
    stat: { value: "5", label: "tracks · 4 karts · online rooms" },
    highlights: [
      "Custom arcade kart physics that follows the road's slope and bank, with jumps, drifts and burnout launches",
      "Rockets, mines, oil and shields, plus bots that race and use items",
      "Online rooms send 15–20 updates a second; other karts are drawn 100 ms behind and smoothed so they don't jitter",
    ],
    tags: ["Three.js", "WebGL", "Durable Objects", "WebSockets", "Game Physics"],
  },
  {
    title: "Go Fish",
    tagline: "A cozy online card game for friends. No app, no signup, no ads.",
    url: "https://github.com/Divijv8/Go-Fish",
    liveUrl: "https://go-fish.divij-game.workers.dev/",
    video: "/previews/go-fish.webm",
    videoMobile: "/previews/go-fish.mp4",
    poster: "/previews/go-fish.jpg",
    stat: { value: "$0", label: "to host · Cloudflare free tier" },
    highlights: [
      "2–6 players join with a 4-letter room code, with Easy or Smart bots that only use information every player can see",
      "The server referees every move: one Durable Object per room, sleeping between turns with WebSocket Hibernation",
      "Every move is animated, and every card and sound is generated in code. No framework, no build step",
    ],
    tags: ["JavaScript", "Cloudflare Workers", "Durable Objects", "WebSockets"],
  },
];

/** Phones and tablets: touch input or a narrow screen. Read once, on first render. */
const MOBILE_QUERY = "(pointer: coarse), (max-width: 767px)";
const useIsMobile = () =>
  useState(() => typeof window !== "undefined" && window.matchMedia(MOBILE_QUERY).matches)[0];

/** Video that loads when near the viewport and plays only while mostly on screen. */
const PreviewVideo = ({ game }: { game: Game }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const near = useInView(videoRef, { once: true, margin: "400px 0px" });
  const visible = useInView(videoRef, { amount: 0.55 });
  const reduce = useReducedMotion();
  const mobile = useIsMobile();
  const [userPaused, setUserPaused] = useState(false);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const v = videoRef.current;
    if (!v || !near) return;
    if (visible && !userPaused && !reduce) {
      // play() can reject on phones when it is called before enough data has arrived.
      // Try again once the video can play, instead of staying stuck on the poster.
      const retry = () => {
        v.play().catch(() => {});
      };
      v.play().catch(() => v.addEventListener("canplay", retry, { once: true }));
      return () => v.removeEventListener("canplay", retry);
    }
    v.pause();
  }, [near, visible, userPaused, reduce]);

  // Progress bar driven straight from the video clock, without re-rendering.
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      const v = videoRef.current;
      if (v && barRef.current && v.duration) {
        barRef.current.style.transform = `scaleX(${v.currentTime / v.duration})`;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const toggle = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      setUserPaused(false);
      v.play().catch(() => {});
    } else {
      setUserPaused(true);
      v.pause();
    }
  };

  return (
    <div className="group/video relative aspect-video w-full overflow-hidden bg-black">
      <video
        ref={videoRef}
        src={near ? (mobile ? game.videoMobile : game.video) : undefined}
        poster={game.poster}
        muted
        loop
        playsInline
        disablePictureInPicture
        preload={near ? "auto" : "none"}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        className="h-full w-full object-cover"
        aria-label={`${game.title} gameplay preview`}
      />

      {/* Fade the poster into the playing video */}
      <div
        className={`pointer-events-none absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent transition-opacity duration-700 ${
          playing ? "opacity-60" : "opacity-100"
        }`}
      />

      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? `Pause ${game.title} preview` : `Play ${game.title} preview`}
        className={`absolute inset-0 flex items-center justify-center transition-opacity duration-300 focus-visible:outline-none ${
          playing ? "opacity-0 group-hover/video:opacity-100 focus-visible:opacity-100" : "opacity-100"
        }`}
      >
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-black/35 text-white ring-1 md:bg-white/15 md:backdrop-blur-md ring-white/30 transition-transform duration-300 group-hover/video:scale-110">
          {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5 translate-x-0.5" />}
        </span>
      </button>

      <div className="absolute inset-x-0 bottom-0 h-1 bg-white/15">
        <div
          ref={barRef}
          className="h-full origin-left"
          style={{ background: "var(--gradient-accent)", transform: "scaleX(0)" }}
        />
      </div>
    </div>
  );
};

const ShowcaseItem = ({ game, index }: { game: Game; index: number }) => {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const mobile = useIsMobile();
  const flip = index % 2 === 1;

  // As the item travels through the viewport, the screen tilts up, grows and settles flat.
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "center center"] });
  const progress = useSpring(scrollYProgress, { stiffness: 120, damping: 24, mass: 0.4 });
  const rotateX = useTransform(progress, [0, 1], [24, 0]);
  const scale = useTransform(progress, [0, 1], [0.84, 1]);
  const y = useTransform(progress, [0, 1], [80, 0]);
  const opacity = useTransform(progress, [0, 0.45], [0.2, 1]);
  const glow = useTransform(progress, [0.4, 1], [0, 0.65]);
  const numberY = useTransform(scrollYProgress, [0, 1], [120, -40]);

  return (
    <div ref={ref} className="relative grid items-center gap-8 lg:grid-cols-12 lg:gap-12">
      {/* Oversized index that drifts behind the frame */}
      <motion.span
        aria-hidden="true"
        style={reduce ? undefined : { y: numberY }}
        className={`pointer-events-none absolute -top-16 select-none text-[9rem] md:text-[13rem] font-extrabold leading-none tracking-tighter text-foreground/[0.04] ${
          flip ? "left-0" : "right-0"
        }`}
      >
        {String(index + 1).padStart(2, "0")}
      </motion.span>

      {/* Phones skip the 3D tilt: re-compositing a playing video in 3D on every scroll frame makes it stutter. */}
      <div
        className={`relative lg:col-span-7 ${flip ? "lg:order-2" : ""}`}
        style={mobile ? undefined : { perspective: 1400 }}
      >
        <motion.div
          style={
            reduce
              ? undefined
              : mobile
                ? { scale, y, opacity, transformOrigin: "50% 100%" }
                : { rotateX, scale, y, opacity, transformOrigin: "50% 100%" }
          }
          className="relative"
        >
          <motion.div
            aria-hidden="true"
            style={{ opacity: reduce ? 1 : mobile ? 0.5 : glow, background: "var(--gradient-accent)" }}
            className="absolute -inset-6 -z-10 rounded-[2rem] [filter:blur(48px)_saturate(1.2)]"
          />
          <div className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-2xl shadow-black/20">
            {/* Window bar */}
            <div className="flex items-center gap-3 border-b border-border/60 px-4 py-2.5">
              <div className="flex gap-1.5" aria-hidden="true">
                <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
              </div>
              <span className="truncate font-mono text-[11px] text-muted-foreground">
                {new URL(game.liveUrl).host}
              </span>
              <span className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-red-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.15em] text-red-500">
                <span className="relative flex h-1.5 w-1.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-75 motion-reduce:hidden" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-red-500" />
                </span>
                Gameplay
              </span>
            </div>
            <PreviewVideo game={game} />
          </div>
        </motion.div>
      </div>

      <div className={`relative lg:col-span-5 ${flip ? "lg:order-1" : ""}`}>
        <ScrollReveal direction={flip ? "right" : "left"}>
          <span className="font-mono text-xs text-muted-foreground">
            {String(index + 1).padStart(2, "0")} / Playable
          </span>
          <h4
            className="mt-3 text-3xl md:text-4xl font-extrabold tracking-tight text-foreground"
            style={{ fontFamily: "var(--font-display)" }}
          >
            {game.title}
          </h4>
          <p className="mt-2 text-base text-muted-foreground">{game.tagline}</p>

          <div className="mt-6 flex items-baseline gap-3">
            <span
              className="text-4xl md:text-5xl font-extrabold leading-none tracking-tight text-gradient"
              style={{ fontFamily: "var(--font-display)" }}
            >
              {game.stat.value}
            </span>
            <span className="font-mono text-[11px] uppercase tracking-[0.15em] text-muted-foreground">
              {game.stat.label}
            </span>
          </div>

          <ul className="mt-6 space-y-3">
            {game.highlights.map((h) => (
              <li key={h} className="flex gap-3 text-sm leading-relaxed text-muted-foreground">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: "var(--gradient-accent)" }} />
                {h}
              </li>
            ))}
          </ul>

          <div className="mt-6 flex flex-wrap gap-2">
            {game.tags.map((tag) => (
              <span key={tag} className="tag-pill">
                {tag}
              </span>
            ))}
          </div>

          <div className="mt-7 flex flex-wrap gap-3">
            <a
              href={game.liveUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="group inline-flex items-center gap-2 rounded-full px-5 py-2 text-sm font-semibold text-white shadow-lg shadow-accent/25 transition-transform duration-300 hover:-translate-y-0.5"
              style={{ background: "var(--gradient-accent)" }}
            >
              <Gamepad2 className="h-4 w-4" />
              Play live
              <ArrowUpRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </a>
            <a
              href={game.url}
              target="_blank"
              rel="noopener noreferrer"
              className="group inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 text-sm font-medium text-foreground transition-colors hover:border-accent hover:text-accent"
            >
              <Github className="h-4 w-4" />
              View source
              <ArrowUpRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </a>
          </div>
        </ScrollReveal>
      </div>
    </div>
  );
};

const GameShowcase = () => (
  <div className="mb-24">
    <div className="mb-14 max-w-2xl">
      <ScrollReveal>
        <h3 className="text-xl md:text-2xl font-bold tracking-tight text-foreground">Built to be played</h3>
      </ScrollReveal>
      <ScrollReveal delay={0.1}>
        <p className="mt-2 text-sm md:text-base text-muted-foreground">
          Two real-time multiplayer games running on Cloudflare's edge. Scroll on and they start playing.
        </p>
      </ScrollReveal>
    </div>
    <div className="space-y-28 md:space-y-36">
      {games.map((game, i) => (
        <ShowcaseItem key={game.title} game={game} index={i} />
      ))}
    </div>
  </div>
);

export default GameShowcase;
