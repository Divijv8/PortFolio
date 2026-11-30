/**
 * Burns the page from one theme to the other, starting at a point on screen.
 *
 * The View Transitions API keeps a picture of the old theme while the live page
 * (new theme) is revealed through a growing clip-path hole. A WebGL canvas paints
 * fire along the edge of that hole and a 2D canvas adds embers.
 */

// Wobble of the hole's outline: [frequency, amplitude, phase, drift].
// Shared by the clip-path (JS) and the fire (GLSL) so the two line up.
const WAVES = [
  [2, 0.08, 0.9, 0.5],
  [4, 0.055, 2.6, -0.8],
  [7, 0.04, 1.2, 1.3],
  [11, 0.022, 4.4, -1.9],
];
const MIN_WOBBLE = 1 - WAVES.reduce((sum, [, amp]) => sum + amp, 0);

const DURATION = { toDark: 2900, toLight: 2300 };
const EDGE_MARGIN = 140; // px the fire travels past the furthest corner
const TAIL = 700; // ms left for embers to fade once the page is revealed
const VERTICES = 96;
const KEYFRAMES = 60;

const wobble = (angle: number, t: number) =>
  WAVES.reduce((sum, [k, amp, phase, drift]) => sum + amp * Math.sin(k * angle + phase + drift * t), 1);

const radiusAt = (progress: number, max: number) => max * Math.pow(progress, 0.9);

const VERTEX = `attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

const glslWaves = WAVES.map(
  ([k, amp, phase, drift]) =>
    ` + (${amp.toFixed(3)}) * sin(${k.toFixed(1)} * a + ${phase.toFixed(2)} + (${drift.toFixed(2)}) * uTime)`,
).join("");

const FRAGMENT = `
precision highp float;
uniform vec2 uSize;
uniform vec2 uOrigin;
uniform float uRadius;
uniform float uTime;
uniform float uToDark;
uniform float uAlpha;

float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 23758.545); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  return 0.53 * noise(p) + 0.27 * noise(p * 2.1 + 3.7) + 0.2 * noise(p * 4.3 + 9.2);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y);
  vec2 d = p - uOrigin;
  float a = atan(d.y, d.x);
  float edge = length(d) - uRadius * (1.0${glslWaves}); // negative = already burnt
  if (abs(edge) > 220.0) { gl_FragColor = vec4(0.0); return; }

  edge += (fbm(p * 0.02 + vec2(0.0, uTime)) - 0.5) * 16.0;

  vec3 violet = vec3(0.39, 0.26, 0.97);
  vec3 pink = vec3(0.95, 0.27, 0.62);
  vec3 orange = vec3(1.0, 0.55, 0.22);
  vec3 col;
  float alpha;

  if (edge < 0.0) {
    // flames trailing back into the hole
    float tongues = fbm(vec2(p.x * 0.014, p.y * 0.007 + uTime * 1.6));
    float heat = exp(edge / (18.0 + 90.0 * tongues * tongues));
    col = mix(violet, pink, smoothstep(0.1, 0.4, heat));
    col = mix(col, orange, smoothstep(0.4, 0.75, heat));
    alpha = smoothstep(0.04, 0.6, heat) * (0.55 + 0.45 * tongues);
    float haze = exp(edge / 80.0) * mix(0.12, 0.3, uToDark);
    haze *= smoothstep(-200.0, -120.0, edge);
    col = mix(col, violet, haze * (1.0 - alpha));
    alpha = max(alpha, haze);
  } else {
    // scorched paper ahead of the flame
    float glow = exp(-edge / 14.0) * 0.85;
    float soot = exp(-edge / 42.0) * 0.5;
    col = mix(vec3(0.14, 0.07, 0.05), mix(orange, pink, 0.35), glow);
    alpha = max(glow, soot);
  }

  float rim = exp(-abs(edge) / 3.5);
  col = mix(col, vec3(1.0, 0.97, 0.92), rim);
  alpha = max(alpha, rim) * uAlpha;
  gl_FragColor = vec4(col * alpha, alpha);
}`;

type Uniform = "uSize" | "uOrigin" | "uRadius" | "uTime" | "uToDark" | "uAlpha";

interface Stage {
  layer: HTMLDivElement;
  fire: HTMLCanvasElement;
  embers: HTMLCanvasElement;
  gl: WebGLRenderingContext;
  ctx: CanvasRenderingContext2D;
  uniforms: Record<Uniform, WebGLUniformLocation | null>;
}

let stage: Stage | null = null;

/** Canvases and shader are built on first use and reused afterwards. */
const getStage = (): Stage | null => {
  if (stage) return stage;

  const layer = document.createElement("div");
  layer.className = "burn-layer";
  layer.setAttribute("aria-hidden", "true");
  const fire = document.createElement("canvas");
  const embers = document.createElement("canvas");
  layer.append(fire, embers);

  const gl = fire.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false });
  const ctx = embers.getContext("2d");
  const program = gl?.createProgram();
  if (!gl || !ctx || !program) return null;

  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  // one triangle that covers the whole canvas
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "p");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  const at = (name: Uniform) => gl.getUniformLocation(program, name);
  fire.addEventListener("webglcontextlost", () => {
    stage = null;
  });

  stage = {
    layer,
    fire,
    embers,
    gl,
    ctx,
    uniforms: {
      uSize: at("uSize"),
      uOrigin: at("uOrigin"),
      uRadius: at("uRadius"),
      uTime: at("uTime"),
      uToDark: at("uToDark"),
      uAlpha: at("uAlpha"),
    },
  };
  return stage;
};

interface Ember {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  color: string;
}

const EMBER_COLORS = ["255,176,92", "255,112,96", "236,84,168", "96,64,52"];

interface Transition {
  ready: Promise<void>;
  finished: Promise<void>;
}
type TransitionDocument = { startViewTransition?: (update: () => void) => Transition };

let busy = false;

/**
 * Runs `apply` (which must switch the theme synchronously) behind the burn.
 * Falls back to an instant switch when the browser or the visitor can't or won't animate.
 * Does nothing if a burn is already running.
 */
export const burnTransition = (origin: { x: number; y: number }, toDark: boolean, apply: () => void) => {
  if (busy) return;

  const doc = document as unknown as TransitionDocument;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const current = reduced || !doc.startViewTransition ? null : getStage();
  if (!current || !doc.startViewTransition) {
    apply();
    return;
  }

  busy = true;
  const { layer, fire, embers, gl, ctx, uniforms } = current;
  const root = document.documentElement;
  const width = window.innerWidth;
  const height = window.innerHeight;
  const duration = toDark ? DURATION.toDark : DURATION.toLight;
  const furthest = Math.hypot(Math.max(origin.x, width - origin.x), Math.max(origin.y, height - origin.y));
  const maxRadius = (furthest + EDGE_MARGIN) / MIN_WOBBLE;

  for (const canvas of [fire, embers]) {
    canvas.width = width;
    canvas.height = height;
  }
  gl.viewport(0, 0, width, height);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  document.body.append(layer);
  root.classList.add("theme-burning");

  const cleanUp = () => {
    root.classList.remove("theme-burning");
    layer.remove();
    busy = false;
  };

  const transition = doc.startViewTransition(apply);

  transition.ready
    .then(() => {
      // On mobile the snapshot also covers the browser toolbar; the layer's offset tells by how much.
      const transform = getComputedStyle(root, "::view-transition-group(burn-layer)").transform;
      const offset = transform && transform !== "none" ? new DOMMatrixReadOnly(transform) : new DOMMatrixReadOnly();

      const clipPath = Array.from({ length: KEYFRAMES + 1 }, (_, frame) => {
        const progress = frame / KEYFRAMES;
        const radius = radiusAt(progress, maxRadius);
        const t = (progress * duration) / 1000;
        const points = Array.from({ length: VERTICES }, (_, i) => {
          const angle = (i / VERTICES) * Math.PI * 2;
          const r = radius * wobble(angle, t);
          const x = origin.x + offset.e + Math.cos(angle) * r;
          const y = origin.y + offset.f + Math.sin(angle) * r;
          return `${x.toFixed(1)}px ${y.toFixed(1)}px`;
        });
        return `polygon(${points.join(",")})`;
      });
      const reveal = root.animate({ clipPath }, { duration, fill: "both", pseudoElement: "::view-transition-new(root)" });

      const start = performance.now();
      let last = start;
      let sparks: Ember[] = [];

      const draw = (now: number) => {
        const dt = Math.min(0.05, Math.max(0, now - last) / 1000);
        last = now;
        const wall = Math.max(0, now - start);
        // follow the clip animation's own clock so fire and hole never drift apart
        const clock = reveal.playState === "running" ? Number(reveal.currentTime ?? wall) : wall;
        const progress = Math.min(1, clock / duration);
        const t = (progress * duration) / 1000;
        const radius = radiusAt(progress, maxRadius);

        gl.uniform2f(uniforms.uSize, width, height);
        gl.uniform2f(uniforms.uOrigin, origin.x, origin.y);
        gl.uniform1f(uniforms.uRadius, radius);
        gl.uniform1f(uniforms.uTime, t);
        gl.uniform1f(uniforms.uToDark, toDark ? 1 : 0);
        gl.uniform1f(uniforms.uAlpha, Math.min(1, clock / 120) * Math.max(0, 1 - Math.max(0, wall - duration) / 250));
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        if (progress < 1) {
          for (let i = 0; i < 12; i++) {
            const angle = Math.random() * Math.PI * 2;
            const r = radius * wobble(angle, t);
            const x = origin.x + Math.cos(angle) * r;
            const y = origin.y + Math.sin(angle) * r;
            if (x < 0 || y < 0 || x > width || y > height) continue;
            sparks.push({
              x,
              y,
              vx: Math.cos(angle) * 40 + (Math.random() - 0.5) * 60,
              vy: Math.sin(angle) * 25 - 50 - Math.random() * 110,
              age: 0,
              life: 0.5 + Math.random() * 0.9,
              size: 1 + Math.random() * 2.6,
              color: EMBER_COLORS[Math.floor(Math.random() * EMBER_COLORS.length)],
            });
          }
        }

        ctx.clearRect(0, 0, width, height);
        sparks = sparks.filter((s) => (s.age += dt) < s.life);
        for (const s of sparks) {
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          s.vy -= 30 * dt;
          ctx.fillStyle = `rgba(${s.color},${1 - s.age / s.life})`;
          ctx.fillRect(s.x - s.size / 2, s.y - s.size / 2, s.size, s.size);
        }

        if (wall < duration + TAIL) requestAnimationFrame(draw);
        else cleanUp();
      };
      requestAnimationFrame(draw);
    })
    .catch(cleanUp); // e.g. the tab was hidden: the theme still switches, just without the burn
  transition.finished.catch(() => undefined);
};
