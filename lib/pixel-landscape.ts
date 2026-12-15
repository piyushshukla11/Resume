// Pixel scenery behind every page.
//
// A wide meadow with a winding river runs to a low horizon. Behind it, real
// heightfield mountains (ray-cast column by column, sun-shaded, snow on the
// gentle high slopes, forest on the foothills, haze with distance). On the left
// a cherry blossom tree, and a character leaning on its trunk with a laptop,
// in side profile, looking out at the mountains.
//
// The static scene is a pure function of the viewport size and the weather and
// is rendered once into offscreen canvases (and cached, so moving between pages
// reuses it). The animated bits (the character, petals, birds, glints on the
// river, fireflies) are drawn each frame from the wall clock, so every page and
// tab shows the same view at the same moment.

export type SceneWeather = "clear" | "cloudy" | "rain" | "snow" | "fog";
export type Scene = { weather: SceneWeather; night: boolean };

type RGB = [number, number, number];

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const hex = (value: string): RGB => [
  parseInt(value.slice(1, 3), 16),
  parseInt(value.slice(3, 5), 16),
  parseInt(value.slice(5, 7), 16),
];
const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const scale = (c: RGB, f: number): RGB => [c[0] * f, c[1] * f, c[2] * f];
const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const css = (c: RGB, alpha = 1) =>
  alpha >= 1
    ? `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`
    : `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${alpha})`;

// 4x4 ordered dither, used for every gradient so it stays crisp pixel art.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const bayer = (x: number, y: number) => BAYER[((y & 3) << 2) | (x & 3)];
// Picks from a palette of tones with a dithered blend between neighbours.
const toneAt = (palette: RGB[], level: number, x: number, y: number) => {
  const v = clamp(level) * (palette.length - 1);
  const i = Math.floor(v);
  return palette[Math.min(palette.length - 1, i + (v - i > bayer(x, y) ? 1 : 0))];
};

function hash2(x: number, y: number, seed: number) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
// Deterministic hash of any numbers (floored).
function noise(...values: number[]) {
  let h = 2166136261;
  for (const v of values) {
    h ^= Math.floor(v) | 0;
    h = Math.imul(h, 16777619);
    h ^= h >>> 13;
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
function valueNoise(x: number, y: number, seed: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, seed);
  const b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed);
  const d = hash2(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x: number, y: number, seed: number, octaves: number) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += valueNoise(x, y, seed + o * 17) * amp;
    norm += amp;
    amp *= 0.5;
    x *= 2.03;
    y *= 2.03;
  }
  return sum / norm;
}
// Ridged noise gives sharp crests and gullies, like eroded mountains.
function ridged(x: number, y: number, seed: number, octaves: number) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let weight = 1;
  for (let o = 0; o < octaves; o++) {
    let n = 1 - Math.abs(valueNoise(x, y, seed + o * 31) * 2 - 1);
    n *= n * weight;
    weight = clamp(n * 1.8);
    sum += n * amp;
    norm += amp;
    amp *= 0.5;
    x *= 2.07;
    y *= 2.07;
  }
  return sum / norm;
}

// ---------------------------------------------------------------------------
// Palettes
// ---------------------------------------------------------------------------

const SKY: Record<SceneWeather, [string, string]> = {
  clear: ["#14427f", "#8cc0ee"],
  cloudy: ["#1c2a3a", "#62788d"],
  rain: ["#0c141e", "#34485c"],
  snow: ["#1d2a3d", "#8199b2"],
  fog: ["#1e2a38", "#7d8b98"],
};
const NIGHT_SKY: [string, string] = ["#030814", "#1d3058"];

const GRADE: Record<SceneWeather, { tint: string; amount: number; dim: number }> = {
  clear: { tint: "#ffffff", amount: 0, dim: 1 },
  cloudy: { tint: "#3b4654", amount: 0.24, dim: 0.9 },
  rain: { tint: "#1c2633", amount: 0.36, dim: 0.84 },
  snow: { tint: "#3a4a63", amount: 0.12, dim: 0.97 },
  fog: { tint: "#56636f", amount: 0.3, dim: 0.95 },
};
const NIGHT_GRADE = { tint: "#08122b", amount: 0.58 };

const PAL = {
  grass: ["#3f7a2c", "#4d8c33", "#5c9e3b", "#6dae45", "#82c052"],
  snowGround: ["#b7c6d8", "#ccd8e6", "#dde6f0", "#edf2f8", "#ffffff"],
  water: ["#2d5d8a", "#3f78a8", "#5b95c4", "#86b6de"],
  ice: ["#9fb6cc", "#b9cbdc", "#d3e0ec", "#eef4fa"],
  bank: "#5b4630",
  snowLit: "#f6f9fc",
  snowShade: "#8ea6c6",
  rockLit: "#a3a3a6",
  rockShade: "#363d4c",
  forestLit: "#4e7c3d",
  forestShade: "#1b3122",
  bark: ["#2e1c17", "#43291f", "#5b382a", "#744a37"],
  lenticel: "#9b8a80",
  blossom: ["#93295c", "#c14582", "#df78ad", "#f1a5cb", "#fcd4e7"],
  flowers: ["#ffffff", "#f6d55c", "#f7a8d0", "#e2574c", "#a9b8ff"],
};

// ---------------------------------------------------------------------------
// The character
// ---------------------------------------------------------------------------
// Built from shaded shapes in a 40 x 44 design space (y down, ground at 44),
// then rasterised at whatever pixel size the screen needs, outlined like hand
// drawn pixel art. Side profile, facing right, back against the tree trunk,
// knees up with a laptop on their thighs.

const MATERIALS: Record<string, string[]> = {
  skin: ["#7e4b33", "#a96d4b", "#cd8f66", "#e8b48b"],
  hair: ["#0f0a08", "#1f140e", "#332217", "#523726"],
  hoodie: ["#5e2c0e", "#9c4e19", "#cc7629", "#eba24f"],
  jeans: ["#141b2d", "#21304f", "#2f4271", "#445c97"],
  shoe: ["#7e8692", "#bfc5ce", "#e4e7eb", "#ffffff"],
  sole: ["#3a3f4a", "#525865", "#69707d", "#7f8694"],
  laptop: ["#363c48", "#5d6573", "#8c95a3", "#bcc3cd"],
  screen: ["#79c6ef", "#a3dbf7", "#c8ebfb", "#eaf8ff"],
};
type Material = keyof typeof MATERIALS;

type Shape =
  | { kind: "capsule"; ax: number; ay: number; bx: number; by: number; ra: number; rb: number }
  | { kind: "ellipse"; cx: number; cy: number; rx: number; ry: number };
interface Part {
  group: string;
  mat: Material;
  shape: Shape;
  head?: boolean;
  dim?: number;
  mask?: (x: number, y: number) => boolean;
}

const cap = (ax: number, ay: number, bx: number, by: number, ra: number, rb = ra): Shape => ({ kind: "capsule", ax, ay, bx, by, ra, rb });
const ell = (cx: number, cy: number, rx: number, ry: number): Shape => ({ kind: "ellipse", cx, cy, rx, ry });

function hitShape(s: Shape, x: number, y: number): [number, number] | null {
  if (s.kind === "ellipse") {
    const nx = (x - s.cx) / s.rx;
    const ny = (y - s.cy) / s.ry;
    return nx * nx + ny * ny <= 1 ? [nx, ny] : null;
  }
  const dx = s.bx - s.ax;
  const dy = s.by - s.ay;
  const t = clamp(((x - s.ax) * dx + (y - s.ay) * dy) / (dx * dx + dy * dy || 1));
  const qx = s.ax + dx * t;
  const qy = s.ay + dy * t;
  const r = s.ra + (s.rb - s.ra) * t;
  const ex = x - qx;
  const ey = y - qy;
  return ex * ex + ey * ey <= r * r ? [ex / r, ey / r] : null;
}

// Front to back. Head parts are sampled in the head's own (tiltable) frame.
function sitterParts(hand: number): Part[] {
  const hy = hand ? -0.7 : 0;
  const fy = hand ? 0 : -0.7;
  return [
    { group: "hand", mat: "skin", shape: ell(23.2, 27.1 + hy, 1.8, 1.3) },
    { group: "arm", mat: "hoodie", shape: cap(14.6, 28.4, 21.6, 27.4 + hy * 0.6, 2.05, 1.75) },
    { group: "arm", mat: "hoodie", shape: cap(10.8, 20.2, 14.6, 28.4, 2.5, 2.15) },
    { group: "farhand", mat: "skin", shape: ell(25.2, 26.3 + fy, 1.5, 1.1), dim: 1 },
    { group: "laptop", mat: "laptop", shape: cap(15.2, 31.4, 27.0, 26.6, 1.25) },
    { group: "lid", mat: "laptop", shape: cap(27.0, 26.2, 30.4, 14.2, 1.35) },
    { group: "shoe", mat: "shoe", shape: ell(31.2, 41.6, 3.7, 2.3) },
    { group: "leg", mat: "jeans", shape: cap(24.6, 29.4, 29.2, 40.4, 2.95, 2.35) },
    { group: "leg", mat: "jeans", shape: cap(11.4, 36.6, 24.6, 29.4, 3.7, 3.0) },
    { group: "seat", mat: "jeans", shape: cap(6.2, 37.4, 11.8, 37.6, 4.5) },
    // Head: decals (eye, brow, mouth) are added after rasterising.
    { group: "ear", mat: "skin", shape: ell(11.5, 9.9, 1.25, 1.75), head: true, dim: 1 },
    {
      group: "hair",
      mat: "hair",
      shape: ell(11.3, 7.4, 6.3, 5.8),
      head: true,
      mask: (x, y) => y < 12.4 && (y < 5.3 || x < 11.6 || (y < 6.7 && x > 14.0)),
    },
    { group: "face", mat: "skin", shape: cap(17.3, 9.1, 18.0, 10.4, 0.95), head: true },
    { group: "face", mat: "skin", shape: cap(12.8, 12.1, 15.7, 13.4, 1.75), head: true },
    { group: "face", mat: "skin", shape: ell(12.6, 9.0, 5.15, 5.65), head: true },
    { group: "neck", mat: "skin", shape: cap(11.2, 13.4, 11.6, 17.6, 2.05), dim: 1 },
    { group: "torso", mat: "hoodie", shape: cap(9.5, 20.2, 10.1, 33.2, 6.2, 6.5) },
    { group: "hood", mat: "hoodie", shape: ell(7.4, 16.6, 4.6, 3.1), dim: 1 },
    // The far leg, a little ahead and in shadow.
    { group: "farshoe", mat: "shoe", shape: ell(33.6, 41.4, 3.5, 2.2), dim: 1 },
    { group: "farleg", mat: "jeans", shape: cap(26.9, 29.0, 31.6, 40.2, 2.8, 2.25), dim: 1 },
    { group: "farleg", mat: "jeans", shape: cap(13.2, 35.6, 26.9, 29.0, 3.4, 2.9), dim: 1 },
  ];
}

interface SitterFrame {
  canvas: HTMLCanvasElement;
}

function renderSitter(
  rows: number,
  cell: number,
  dpr: number,
  opts: { look: boolean; blink: boolean; hand: number },
  grade: (c: RGB) => RGB,
  glow: number
): SitterFrame {
  const s = 44 / rows;
  const cols = Math.ceil(40 / s);
  const parts = sitterParts(opts.hand);
  const angle = opts.look ? -0.2 : 0;
  const pivotX = 11.4;
  const pivotY = 14.0;
  const cosA = Math.cos(-angle);
  const sinA = Math.sin(-angle);
  const toHead = (x: number, y: number): [number, number] => {
    const dx = x - pivotX;
    const dy = y - pivotY;
    return [pivotX + dx * cosA - dy * sinA, pivotY + dx * sinA + dy * cosA];
  };
  const fromHead = (x: number, y: number): [number, number] => {
    const dx = x - pivotX;
    const dy = y - pivotY;
    return [pivotX + dx * Math.cos(angle) - dy * Math.sin(angle), pivotY + dx * Math.sin(angle) + dy * Math.cos(angle)];
  };

  const n = rows * cols;
  const partIdx = new Int16Array(n).fill(-1);
  const tone = new Int8Array(n);
  const L = [0.55, -0.62, 0.56];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = (c + 0.5) * s;
      const y = (r + 0.5) * s;
      const [hx, hy] = toHead(x, y);
      for (let p = 0; p < parts.length; p++) {
        const part = parts[p];
        const px = part.head ? hx : x;
        const py = part.head ? hy : y;
        if (part.mask && !part.mask(px, py)) continue;
        const hit = hitShape(part.shape, px, py);
        if (!hit) continue;
        const [nx, ny] = hit;
        const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
        const l = nx * L[0] + ny * L[1] + nz * L[2];
        let t = l < -0.12 ? 0 : l < 0.36 ? 1 : l < 0.76 ? 2 : 3;
        t = Math.max(0, t - (part.dim ?? 0));
        // Shade where the back meets the trunk.
        if ((part.group === "torso" || part.group === "hood") && x < 5.2) t = Math.min(t, 1);
        // Strands in the hair highlight.
        if (part.mat === "hair" && t === 3 && (c + r) % 3 === 0) t = 2;
        partIdx[r * cols + c] = p;
        tone[r * cols + c] = t;
        break;
      }
    }
  }

  // Outlines: dark on the shadow side, softer toward the light, and a line
  // where a part passes in front of another one.
  const outTone = new Int8Array(tone);
  const at = (r: number, c: number) => (r < 0 || c < 0 || r >= rows || c >= cols ? -1 : partIdx[r * cols + c]);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p = partIdx[r * cols + c];
      if (p < 0) continue;
      const neighbours: Array<[number, boolean]> = [
        [at(r, c - 1), false],
        [at(r + 1, c), false],
        [at(r - 1, c), true],
        [at(r, c + 1), true],
      ];
      for (const [q, lightSide] of neighbours) {
        if (q === -1) {
          outTone[r * cols + c] = lightSide ? Math.min(tone[r * cols + c], 1) : -1;
          if (!lightSide) break;
        } else if (q > p && parts[q].group !== parts[p].group) {
          outTone[r * cols + c] = Math.min(outTone[r * cols + c], lightSide ? 1 : 0);
        }
      }
    }
  }

  const colors: Record<string, RGB[]> = {};
  for (const [key, list] of Object.entries(MATERIALS)) colors[key] = list.map((h) => (key === "screen" ? hex(h) : grade(hex(h))));
  const glowColor = hex("#bfe9ff");
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(cols * cell * dpr);
  canvas.height = Math.ceil(rows * cell * dpr);
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const put = (r: number, c: number, color: RGB) => {
    if (r < 0 || c < 0 || r >= rows || c >= cols) return;
    ctx.fillStyle = css(color);
    ctx.fillRect(c * cell, r * cell, cell, cell);
  };

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p = partIdx[r * cols + c];
      if (p < 0) continue;
      const part = parts[p];
      let mat: Material = part.mat;
      const x = (c + 0.5) * s;
      const y = (r + 0.5) * s;
      if (part.group.includes("shoe") && y > 42.6) mat = "sole";
      // The lid's side facing the character is the glowing screen.
      if (part.group === "lid" && part.shape.kind === "capsule") {
        const sh = part.shape;
        const cross = (sh.bx - sh.ax) * (y - sh.ay) - (sh.by - sh.ay) * (x - sh.ax);
        if (cross > 0) mat = "screen";
      }
      const t = outTone[r * cols + c];
      let color = t < 0 ? scale(colors[mat][0], 0.62) : colors[mat][t];
      if (mat === "screen") color = colors.screen[(r + Math.floor(c / 2)) % 4];
      // Light from the screen on the face and hands.
      if (part.mat === "skin" && (part.group === "hand" || part.group === "farhand" || x > 13.2)) color = mix(color, glowColor, glow);
      put(r, c, color);
    }
  }

  // Face details, placed in cells so they stay crisp at any size.
  const cellOf = (hx: number, hy: number) => {
    const [x, y] = fromHead(hx, hy);
    return [Math.floor(y / s), Math.floor(x / s)];
  };
  const skin = colors.skin;
  const hairC = colors.hair;
  const [er, ec] = cellOf(16.0, 8.8);
  if (opts.blink) {
    put(er, ec, skin[0]);
    put(er, ec - 1, skin[1]);
  } else {
    put(er, ec - 1, grade(hex("#f3efe9")));
    put(er, ec, grade(hex("#1b120d")));
  }
  put(er - 2, ec - 1, hairC[1]);
  put(er - 2, ec, hairC[1]);
  if (s < 1.2) put(er - 2, ec + 1, hairC[1]);
  const [mr, mc] = cellOf(16.7, 12.2);
  put(mr, mc, mix(skin[0], hex("#8a3a3a"), 0.4));
  put(mr, mc - 1, skin[1]);
  // Cheek warmth.
  const [cr, cc] = cellOf(14.8, 10.8);
  put(cr, cc, mix(skin[2], hex("#e8837a"), 0.35));
  // Hoodie drawstrings.
  const strings = grade(hex("#f1ede4"));
  for (let k = 0; k < Math.max(2, Math.round(3.2 / s)); k++) {
    put(Math.floor((18.2 + k * s) / s), Math.floor(15.0 / s), strings);
  }

  return { canvas };
}

// ---------------------------------------------------------------------------
// Scene
// ---------------------------------------------------------------------------

export interface Landscape {
  width: number;
  height: number;
  unit: number;
  scene: Scene;
  back: HTMLCanvasElement;
  land: HTMLCanvasElement;
  drawW: number; // the block canvases are drawn scaled to this size
  drawH: number;
  dpr: number;
  grade: (c: RGB) => RGB;
  surfaceY: (x: number) => number;
  groundAt: (x: number) => number;
  sitter: { x: number; y: number; frames: HTMLCanvasElement[]; width: number; height: number };
  canopy: { x: number; y: number; w: number; h: number };
  river: Array<{ y: number; x0: number; x1: number }>;
}

const cache = new Map<string, Landscape>();

export function buildLandscape(width: number, height: number, dpr: number, scene: Scene): Landscape {
  const key = `${width}x${height}@${dpr}:${scene.weather}:${scene.night ? 1 : 0}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const scape = renderLandscape(width, height, dpr, scene);
  cache.set(key, scape);
  if (cache.size > 6) cache.delete(cache.keys().next().value as string);
  return scape;
}

function renderLandscape(width: number, height: number, dpr: number, scene: Scene): Landscape {
  const W = width;
  const H = height;
  const mobile = W < 768;
  const u = W >= 2000 ? 5 : W >= 1100 ? 4 : W >= 768 ? 3 : 2;
  const snowy = scene.weather === "snow";
  const foggy = scene.weather === "fog";
  const daylight = !scene.night && scene.weather === "clear";

  // ---- colour grading ----
  const weatherGrade = GRADE[scene.weather];
  const tintW = hex(weatherGrade.tint);
  const tintN = hex(NIGHT_GRADE.tint);
  const grade = (c: RGB): RGB => {
    let out = scale(c, weatherGrade.dim);
    out = mix(out, tintW, weatherGrade.amount);
    if (scene.night) out = mix(out, tintN, NIGHT_GRADE.amount);
    return out;
  };
  const graded = (list: string[]) => list.map((c) => grade(hex(c)));

  let skyTop = hex(SKY[scene.weather][0]);
  let skyHorizon = hex(SKY[scene.weather][1]);
  if (scene.night) {
    const nightMix = scene.weather === "clear" ? 1 : 0.72;
    skyTop = mix(skyTop, hex(NIGHT_SKY[0]), nightMix);
    skyHorizon = mix(skyHorizon, hex(NIGHT_SKY[1]), nightMix);
  }
  const haze = skyHorizon;

  // The scene is rendered at one pixel per block into a plain buffer, then
  // scaled up on the GPU, which is far faster than drawing every block.
  const cols = Math.ceil(W / u);
  const rowsN = Math.ceil(H / u);
  const toCanvas = (buf: Uint8ClampedArray) => {
    const canvas = document.createElement("canvas");
    canvas.width = cols;
    canvas.height = rowsN;
    canvas.getContext("2d")!.putImageData(new ImageData(buf as Uint8ClampedArray<ArrayBuffer>, cols, rowsN), 0, 0);
    return canvas;
  };

  // Where the sun or moon sits (matches the weather canvas).
  const sunX = mobile ? W * 0.82 : W * 0.85;
  const sunY = mobile ? H * 0.16 : H * 0.17;
  const horizonY = Math.floor((H * (mobile ? 0.8 : 0.77)) / u) * u;

  // ---- sky: dithered gradient with a glow around the sun ----
  const skyBuf = new Uint8ClampedArray(cols * rowsN * 4);
  {
    const glowColor = scene.night ? hex("#4a6aa8") : daylight ? hex("#ffe2a8") : mix(skyHorizon, hex("#ffffff"), 0.35);
    const glowStrength = scene.night ? 0.22 : daylight ? 0.42 : 0.18;
    const glowR = Math.max(W, H) * 0.42;
    for (let py = 0, gy = 0; gy < rowsN; py += u, gy++) {
      const t = Math.pow(clamp(py / horizonY), 1.35);
      for (let px = 0, gx = 0; gx < cols; px += u, gx++) {
        const d = Math.hypot(px - sunX, (py - sunY) * 1.25) / glowR;
        const g = Math.pow(clamp(1 - d), 2.2) * glowStrength;
        // Quantise to steps and dither between them.
        const steps = 22;
        const tq = Math.floor(t * steps + bayer(gx, gy)) / steps;
        const gq = Math.floor(g * 14 + bayer(gx + 2, gy + 1)) / 14;
        const color = mix(mix(skyTop, skyHorizon, tq), glowColor, gq);
        const i = (gy * cols + gx) * 4;
        skyBuf[i] = color[0];
        skyBuf[i + 1] = color[1];
        skyBuf[i + 2] = color[2];
        skyBuf[i + 3] = 255;
      }
    }
  }

  const landBuf = new Uint8ClampedArray(cols * rowsN * 4);
  // Fills whole blocks; x, y, w and h are in screen pixels on the block grid.
  const plot = (x: number, y: number, color: RGB, w = u, h = u) => {
    const gx0 = Math.max(0, Math.round(x / u));
    const gy0 = Math.max(0, Math.round(y / u));
    const gx1 = Math.min(cols, gx0 + Math.max(1, Math.round(w / u)));
    const gy1 = Math.min(rowsN, gy0 + Math.max(1, Math.round(h / u)));
    for (let gy = gy0; gy < gy1; gy++) {
      for (let gx = gx0; gx < gx1; gx++) {
        const i = (gy * cols + gx) * 4;
        landBuf[i] = color[0];
        landBuf[i + 1] = color[1];
        landBuf[i + 2] = color[2];
        landBuf[i + 3] = 255;
      }
    }
  };
  const shade = (x: number, y: number, alpha: number, w = u, h = u) => {
    const gx0 = Math.max(0, Math.round(x / u));
    const gy0 = Math.max(0, Math.round(y / u));
    const gx1 = Math.min(cols, gx0 + Math.max(1, Math.round(w / u)));
    const gy1 = Math.min(rowsN, gy0 + Math.max(1, Math.round(h / u)));
    for (let gy = gy0; gy < gy1; gy++) {
      for (let gx = gx0; gx < gx1; gx++) {
        const i = (gy * cols + gx) * 4;
        landBuf[i] *= 1 - alpha;
        landBuf[i + 1] *= 1 - alpha;
        landBuf[i + 2] *= 1 - alpha;
      }
    }
  };

  // ---- camera ----
  // A pinhole camera a little above the meadow. The meadow is flat; the
  // mountains start at depth zM, where the meadow meets the horizon line.
  const f = H;
  const camH = 2;
  const zM = 80;
  const zMax = 950;
  const eyeY = horizonY - (camH * f) / zM;
  const lateral = clamp(W / f / 1.6, 0.45, 1.3); // narrow screens see less width
  const worldX = (sx: number, z: number) => ((sx - W / 2) / f) * z;

  // ---- mountains: a ray-cast heightfield ----
  {
    const peaks = [
      { fx: 0.74, z: 190, h: 92, r: 40 },
      { fx: 0.36, z: 240, h: 78, r: 46 },
      { fx: 0.54, z: 420, h: 125, r: 80 },
      { fx: 0.96, z: 150, h: 52, r: 26 },
      { fx: 0.1, z: 175, h: 50, r: 30 },
      { fx: 0.2, z: 520, h: 120, r: 90 },
    ].map((p) => ({ x: worldX(p.fx * W, p.z) / lateral, z: p.z, h: p.h * (mobile ? 0.72 : 1), r: p.r }));
    const height = (wx: number, z: number) => {
      if (z <= zM) return 0;
      const x = wx / lateral;
      const rise = smoothstep(zM, zM + 70, z);
      let massif = 0;
      for (const p of peaks) {
        const dx = (x - p.x) / p.r;
        const dz = (z - p.z) / (p.r * 1.4);
        massif = Math.max(massif, p.h * Math.exp(-(dx * dx + dz * dz)));
      }
      // Fewer octaves far away, where the extra detail is smaller than a pixel.
      const far = z > 380;
      const detail = ridged(x * 0.016, z * 0.016, 7, far ? 3 : 5) * 0.75 + fbm(x * 0.05, z * 0.05, 8, far ? 1 : 3) * 0.25;
      const foot = 9 * fbm(x * 0.035, z * 0.035, 11, far ? 2 : 4);
      return rise * (massif * (0.72 + 0.45 * detail) + foot * (0.6 + detail));
    };
    const snowLit = grade(hex(PAL.snowLit));
    const snowShade = grade(hex(PAL.snowShade));
    const rockLit = grade(hex(PAL.rockLit));
    const rockShade = grade(hex(PAL.rockShade));
    const forestLit = grade(hex(snowy ? "#8fa7a0" : PAL.forestLit));
    const forestShade = grade(hex(snowy ? "#3a4d4f" : PAL.forestShade));
    // Sun from the upper right, a little toward the viewer.
    const Lx = 0.62;
    const Ly = 0.6;
    const Lz = -0.5;
    // The tallest the terrain can be, so a ray can stop once nothing farther
    // away could rise above what is already drawn.
    const hMax = Math.max(...peaks.map((p) => p.h)) * 1.2 + 16;
    const hazeMax = foggy ? 0.82 : scene.weather === "clear" ? 0.62 : 0.7;
    for (let sx = 0, gx = 0; sx < W; sx += u, gx++) {
      const dir = (sx + u / 2 - W / 2) / f;
      let ybuf = horizonY;
      let z = zM;
      while (z < zMax && ybuf > 0 && eyeY - ((hMax - camH) * f) / z < ybuf) {
        const wx = dir * z;
        const h = height(wx, z);
        const sy = eyeY - ((h - camH) * f) / z;
        if (sy < ybuf) {
          const top = Math.max(0, Math.floor(sy / u) * u);
          const e = 0.6 + z * 0.004;
          const dhdx = (height(wx + e, z) - h) / e;
          const dhdz = (height(wx, z + e) - h) / e;
          const inv = 1 / Math.hypot(dhdx, 1, dhdz);
          const nx = -dhdx * inv;
          const ny = inv;
          const nz = -dhdz * inv;
          const light = clamp((nx * Lx + ny * Ly + nz * Lz) * 0.95 + 0.02);
          const snowLine = (snowy ? 14 : 24) + fbm(wx * 0.05, z * 0.05, 5, 3) * 18;
          const patchy = fbm(wx * 0.3, z * 0.3, 9, 2);
          const treeLine = 9 + fbm(wx * 0.08, z * 0.08, 6, 2) * 8;
          const depth = clamp((z - zM) / (zMax - zM));
          for (let py = top, gy = top / u; py < ybuf; py += u, gy++) {
            const d = bayer(gx, gy);
            // The altitude this pixel shows, so snow and forest follow real heights.
            const hc = camH + ((eyeY - (py + u / 2)) * z) / f;
            let lit: RGB;
            let dark: RGB;
            if (hc > snowLine + (patchy - 0.5) * 10 && ny + (hash2(gx >> 1, gy >> 2, 4) - 0.5) * 0.2 > 0.2 + (patchy - 0.5) * 0.25) {
              lit = snowLit;
              dark = snowShade;
            } else if (hc < treeLine + (patchy - 0.5) * 4 && ny > 0.5) {
              lit = forestLit;
              dark = forestShade;
            } else {
              lit = rockLit;
              dark = rockShade;
            }
            const q = Math.floor(light * 8 + d) / 8;
            let color = mix(dark, lit, q);
            // Forest canopy texture.
            if (lit === forestLit && hash2(gx, gy, 3) < 0.25) color = scale(color, 0.82);
            const hz = Math.floor(Math.pow(depth, 0.7) * hazeMax * 8 + bayer(gx + 1, gy + 2)) / 8;
            color = mix(color, haze, hz);
            plot(sx, py, color);
          }
          ybuf = top;
        }
        z += 0.45 + z * 0.0075;
      }
    }
  }

  // ---- the meadow and the river ----
  const riverCenter = (z: number) =>
    ((0.35 * 8 + (z - 8) * (0.1 * 80 - 0.35 * 8) / 72) + 1.4 * Math.sin(z * 0.12 + 0.6)) * (W / f);
  const riverHalf = (z: number) => 1.15 * (W / f) * (0.5 + 0.5 * smoothstep(zM, zM * 0.6, z));
  const river: Landscape["river"] = [];
  {
    const grass = graded(snowy ? PAL.snowGround : PAL.grass);
    const water = graded(snowy ? PAL.ice : PAL.water);
    const bank = grade(hex(snowy ? "#9aa9b8" : PAL.bank));
    const warm = hex("#ffd9a0");
    for (let py = horizonY, gy = horizonY / u; py < H; py += u, gy++) {
      const z = (camH * f) / (py + u / 2 - eyeY);
      const depth = clamp(z / zM);
      const fade = Math.pow(depth, 1.4) * 0.55;
      let rx0 = Infinity;
      let rx1 = -Infinity;
      for (let px = 0, gx = 0; px < W; px += u, gx++) {
        const x = ((px + u / 2 - W / 2) / f) * z;
        const dRiver = Math.abs(x - riverCenter(z)) - riverHalf(z);
        let color: RGB;
        if (dRiver < 0) {
          // Water reflects the sky, with ripples that run across the current.
          const ripple = fbm(x * 0.6, z * 2.2, 21, 3);
          const level = 0.2 + ripple * 0.75 - depth * 0.2;
          color = toneAt(water, level, gx, gy);
          if (!snowy) color = mix(color, haze, 0.25 + depth * 0.3);
          rx0 = Math.min(rx0, px);
          rx1 = Math.max(rx1, px + u);
        } else if (dRiver < 0.14 + z * 0.004) {
          color = bank;
        } else {
          // Broad soft patches over fine blades of grass.
          const patch = fbm(x * 0.16, z * 0.16, 31, 3);
          const blade = hash2(Math.floor(x / (0.05 + z * 0.006)), Math.floor(z / (0.25 + z * 0.02)), 33);
          const fine = clamp(1 - z / 50);
          const level = patch * 0.75 + (blade - 0.5) * 0.45 * fine + 0.12 - depth * 0.1;
          color = toneAt(grass, level, gx, gy);
        }
        // Warm light from the sun's side, then haze toward the horizon.
        if (daylight) color = mix(color, warm, clamp(0.12 - Math.abs(px - sunX) / W * 0.2) * (1 - depth * 0.5));
        const hz = Math.floor(fade * 8 + bayer(gx + 3, gy + 1)) / 8;
        color = mix(color, haze, hz);
        plot(px, py, color);
      }
      if (rx1 > rx0) river.push({ y: py, x0: rx0, x1: rx1 });
    }
  }

  // ---- the tree's place ----
  const gutter = (W - Math.min(1120, W - 80)) / 2;
  const R = Math.round((H * (mobile ? 0.12 : 0.15)) / u); // crown radius, in cells
  const treeX = Math.floor((mobile ? W * 0.16 : Math.max(W * 0.08, gutter - 50)) / u) * u;
  const seatY = Math.floor((mobile ? H * 0.93 : Math.min(H - 6 * u, Math.max(H * 0.885, 735))) / u) * u;
  const baseY = seatY + 2 * u;

  // Flowers, scattered in the world so they shrink with distance.
  if (!snowy) {
    const flowers = graded(PAL.flowers);
    const stem = grade(hex(PAL.grass[1]));
    const count = Math.round((W / u) * 0.45);
    for (let n = 0; n < count; n++) {
      const z = 8 + Math.pow(noise(n, 1), 1.6) * (zM - 8);
      const sx = noise(n, 2) * W;
      const sy = eyeY + (camH * f) / z;
      if (sy >= H || sy <= horizonY + u) continue;
      const x = ((sx - W / 2) / f) * z;
      if (Math.abs(x - riverCenter(z)) < riverHalf(z) + 0.4) continue;
      if (Math.abs(sx - treeX) < R * u * 1.2 && Math.abs(sy - baseY) < u * 10) continue;
      const size = Math.round(clamp(26 / z, 1, 4));
      const px = Math.floor(sx / u) * u;
      const py = Math.floor(sy / u) * u;
      const depth = clamp(z / zM);
      const petal = mix(flowers[Math.floor(noise(n, 3) * flowers.length)], haze, depth * 0.5);
      if (size === 1) {
        plot(px, py, petal);
      } else {
        plot(px, py - (size - 1) * u, mix(stem, haze, depth * 0.5), u, (size - 1) * u);
        plot(px - u, py - size * u, petal, u * 3, u);
        plot(px, py - (size + 1) * u, petal);
        if (size >= 3) plot(px, py - (size + 1) * u + u, mix(petal, hex("#ffe58a"), 0.6));
      }
    }
  }

  // Fallen petals and the tree's soft shadow.
  {
    const petals = graded(PAL.blossom.slice(2));
    const rx = R * u * 1.9;
    const ry = R * u * 0.2;
    for (let py = baseY - ry; py < baseY + ry; py += u) {
      for (let px = treeX - rx * 0.8; px < treeX + rx * 1.3; px += u) {
        const d = ((px - treeX - rx * 0.25) / rx) ** 2 + ((py - baseY) / ry) ** 2;
        if (d > 1) continue;
        const gx = Math.floor(px / u);
        const gy = Math.floor(py / u);
        const x = gx * u;
        const y = gy * u;
        if (1 - d > bayer(gx, gy) * 1.6) shade(x, y, 0.2);
        if (hash2(gx, gy, 81) < 0.2 * (1 - d)) plot(x, y, petals[Math.floor(hash2(gx, gy, 82) * petals.length)]);
      }
    }
  }

  // ---- the cherry blossom tree ----
  const bark = graded(PAL.bark);
  const trunkH = Math.round((H * (mobile ? 0.2 : 0.245)) / u);
  const gx0 = Math.floor(treeX / u);
  const gy0 = Math.floor(baseY / u);
  const trunkCenter = (row: number) => {
    const t = row / trunkH;
    return gx0 + Math.round(Math.sin(t * 2.3) * 2.5 - t * 4);
  };
  const trunkHalf = (row: number) => {
    const t = row / trunkH;
    return Math.max(2, Math.round(R * (0.17 - 0.08 * t) + Math.max(0, 4 - row) * 1.1));
  };
  const lenticel = grade(hex(PAL.lenticel));
  for (let row = 0; row <= trunkH; row++) {
    const cx = trunkCenter(row);
    const w = trunkHalf(row);
    for (let c = -w; c <= w; c++) {
      const side = c / (w + 0.5);
      const nz = Math.sqrt(Math.max(0, 1 - side * side));
      const level = side * 0.55 + nz * 0.45 - 0.05;
      let color = toneAt(bark, level, cx + c, gy0 - row);
      // Vertical cracks and the horizontal marks of cherry bark.
      if (hash2(cx + c, Math.floor(row / 4), 71) < 0.12) color = bark[0];
      if (row % 4 === 1 && hash2(Math.floor((cx + c) / 3), row, 72) < 0.22 && Math.abs(side) < 0.8) color = mix(lenticel, color, 0.35);
      plot((cx + c) * u, (gy0 - row) * u, color);
    }
  }
  const topX = trunkCenter(trunkH);
  const topY = gy0 - trunkH;

  const lumps = [
    { x: -0.75, y: 0.12, r: 0.6, z: 0.1 },
    { x: 0.15, y: -0.32, r: 0.84, z: 0 },
    { x: 1.05, y: 0.0, r: 0.74, z: 0.12 },
    { x: 1.95, y: 0.4, r: 0.56, z: 0.18 },
    { x: -1.35, y: 0.5, r: 0.42, z: 0.05 },
    { x: 0.55, y: 0.52, r: 0.6, z: 0.3 },
    { x: -0.25, y: 0.42, r: 0.52, z: 0.22 },
  ].map((b) => ({ x: topX + b.x * R, y: topY + b.y * R, r: b.r * R, z: b.z * R }));

  // Branches reaching into the crown, tapering as they go.
  const branch = (fromRow: number, toX: number, toY: number, thick: number) => {
    const sx = trunkCenter(fromRow);
    const sy = gy0 - fromRow;
    const steps = Math.max(Math.abs(toX - sx), Math.abs(toY - sy), 1);
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const bend = Math.sin(t * Math.PI) * 2;
      const x = Math.round(sx + (toX - sx) * t);
      const y = Math.round(sy + (toY - sy) * t - bend);
      const w = Math.max(1, Math.round(thick * (1 - t * 0.7)));
      for (let k = -Math.floor(w / 2); k <= Math.ceil(w / 2); k++) {
        const level = k < 0 ? 0.75 : k === 0 ? 0.5 : 0.2;
        plot(x * u, (y + k) * u, toneAt(bark, level, x, y + k));
      }
    }
  };
  const thick = Math.max(2, Math.round(R * 0.1));
  branch(Math.round(trunkH * 0.7), Math.round(lumps[3].x), Math.round(lumps[3].y), thick);
  branch(Math.round(trunkH * 0.78), Math.round(lumps[4].x), Math.round(lumps[4].y), thick);
  branch(trunkH, Math.round(lumps[0].x), Math.round(lumps[0].y), thick + 1);
  branch(trunkH, Math.round(lumps[2].x), Math.round(lumps[2].y), thick + 1);
  branch(trunkH - 2, Math.round(lumps[1].x), Math.round(lumps[1].y), thick);

  // Crown: each lump is covered in smaller clusters of blossom, every one
  // shaded like a little sphere lit from the upper right.
  {
    type Sphere = { x: number; y: number; r: number; z: number };
    const spheres: Sphere[] = [];
    lumps.forEach((b, i) => {
      spheres.push(b);
      const k = 11;
      for (let j = 0; j < k; j++) {
        const ang = -Math.PI * 1.1 + (j / (k - 1)) * Math.PI * 1.35 + (noise(i, j, 1) - 0.5) * 0.4;
        const rr = b.r * (0.26 + noise(i, j, 2) * 0.14);
        const dist = b.r * (0.72 + noise(i, j, 3) * 0.12);
        spheres.push({ x: b.x + Math.cos(ang) * dist, y: b.y + Math.sin(ang) * dist, r: rr, z: b.z + b.r * 0.35 });
      }
    });
    const blossom = graded(PAL.blossom);
    const snowCap = grade(hex(PAL.snowLit));
    const L = [0.5, -0.66, 0.56];
    const minX = Math.floor(Math.min(...spheres.map((b) => b.x - b.r))) - 1;
    const maxX = Math.ceil(Math.max(...spheres.map((b) => b.x + b.r))) + 1;
    const minY = Math.floor(Math.min(...spheres.map((b) => b.y - b.r))) - 1;
    const maxY = Math.ceil(Math.max(...spheres.map((b) => b.y + b.r))) + 1;
    const cw = maxX - minX + 1;
    const ch = maxY - minY + 1;
    const filled = new Uint8Array(cw * ch);
    const levels = new Float32Array(cw * ch);
    const snowMask = new Uint8Array(cw * ch);
    let zMin = Infinity;
    let zMaxC = -Infinity;
    const zs = new Float32Array(cw * ch);
    for (let gy = minY; gy <= maxY; gy++) {
      for (let gx = minX; gx <= maxX; gx++) {
        let best = -Infinity;
        let nx = 0;
        let ny = 0;
        let nz = 0;
        for (const b of spheres) {
          const dx = gx + 0.5 - b.x;
          const dy = gy + 0.5 - b.y;
          const edge = b.r * (0.92 + 0.12 * hash2(gx >> 1, gy >> 1, 51));
          const d2 = dx * dx + dy * dy;
          if (d2 >= edge * edge) continue;
          const zz = Math.sqrt(edge * edge - d2);
          if (zz + b.z > best) {
            best = zz + b.z;
            nx = dx / edge;
            ny = dy / edge;
            nz = zz / edge;
          }
        }
        if (best === -Infinity) continue;
        const i = (gy - minY) * cw + (gx - minX);
        filled[i] = 1;
        zs[i] = best;
        zMin = Math.min(zMin, best);
        zMaxC = Math.max(zMaxC, best);
        levels[i] = nx * L[0] + ny * L[1] + nz * L[2];
        snowMask[i] = snowy && ny < -0.25 && levels[i] > 0.45 ? 1 : 0;
      }
    }
    for (let gy = minY; gy <= maxY; gy++) {
      for (let gx = minX; gx <= maxX; gx++) {
        const i = (gy - minY) * cw + (gx - minX);
        if (!filled[i]) continue;
        // Deeper clusters sit in the crown's shadow.
        const ao = (zs[i] - zMin) / Math.max(1, zMaxC - zMin);
        let level = levels[i] * 0.7 + ao * 0.45 - 0.05;
        const edgeBelow = gy + 1 > maxY || !filled[i + cw];
        const edgeLeft = gx - 1 < minX || !filled[i - 1];
        if ((edgeBelow || edgeLeft) && level < 0.55) level = -1;
        let color = level < 0 ? scale(blossom[0], 0.8) : toneAt(blossom, level, gx, gy);
        const r = hash2(gx, gy, 52);
        if (r > 0.985) color = mix(blossom[4], [255, 255, 255], 0.6);
        else if (r < 0.03 && level < 0.45) color = blossom[0];
        if (snowMask[i]) color = mix(snowCap, color, 0.12);
        plot(gx * u, gy * u, color);
      }
    }
    // A few blossoms hanging below the crown.
    for (let n = 0; n < 34; n++) {
      const b = lumps[n % lumps.length];
      const ang = Math.PI * (0.12 + noise(n, 53) * 0.76);
      const x = Math.round(b.x + Math.cos(ang) * b.r * 0.92);
      const y = Math.round(b.y + Math.sin(ang) * b.r * 0.96);
      const len = 1 + Math.floor(noise(n, 54) * 3);
      for (let k = 0; k < len; k++) plot(x * u, (y + k) * u, blossom[1 + (k % 3)]);
    }
  }

  // Grass tufts around the trunk's foot, in front of the roots.
  if (!snowy) {
    const blades = graded(PAL.grass);
    for (let n = 0; n < 18; n++) {
      const x = gx0 + Math.round((noise(n, 61) - 0.4) * R * 0.9);
      const hgt = 2 + Math.floor(noise(n, 62) * 3);
      for (let k = 0; k < hgt; k++) plot(x * u, (gy0 + 1 - k) * u, blades[1 + Math.min(3, k)]);
    }
  }

  // ---- the character ----
  const charH = H * (mobile ? 0.13 : 0.155);
  const rows = Math.max(30, Math.round(charH / u));
  const grid = 44 / rows;
  const glow = scene.night ? 0.32 : 0.1;
  const frames: HTMLCanvasElement[] = [];
  for (let look = 0; look < 2; look++) {
    for (let blink = 0; blink < 2; blink++) {
      for (let hand = 0; hand < 2; hand++) {
        frames.push(renderSitter(rows, u, dpr, { look: look === 1, blink: blink === 1, hand }, grade, glow).canvas);
      }
    }
  }
  // Their back (design x = 3.3) rests on the trunk at seat height.
  const seatRow = Math.round((baseY - seatY) / u) + Math.round(rows * 0.35);
  const trunkRight = (trunkCenter(seatRow) + trunkHalf(seatRow) + 1) * u;
  const sitterX = trunkRight - Math.round(3.3 / grid) * u;
  const sitterY = seatY - rows * u;
  // A soft shadow under them.
  {
    const cols = Math.ceil(40 / grid);
    for (let c = 2; c < cols - 1; c++) {
      const x = sitterX + c * u;
      for (let k = 0; k < 2; k++) if ((c + k) % 2 === 0 || k === 0) shade(x, seatY - u + k * u, 0.18);
    }
  }

  const crown = lumps[1];
  return {
    width,
    height,
    unit: u,
    scene,
    back: toCanvas(skyBuf),
    land: toCanvas(landBuf),
    drawW: cols * u,
    drawH: rowsN * u,
    dpr,
    grade,
    // Rain and snow land somewhere on the meadow.
    surfaceY: (x: number) => horizonY + (H - horizonY) * (0.15 + 0.85 * noise(x, 71)),
    groundAt: () => baseY,
    sitter: { x: sitterX, y: sitterY, frames, width: Math.ceil(40 / grid) * u, height: rows * u },
    canopy: { x: crown.x * u + R * u * 0.4, y: crown.y * u, w: R * u * 2.6, h: R * u * 1.2 },
    river,
  };
}

// ---------------------------------------------------------------------------
// Animated parts, drawn every frame from the wall clock
// ---------------------------------------------------------------------------

export function drawSitter(ctx: CanvasRenderingContext2D, scape: Landscape, clock: number, calm: boolean) {
  const { sitter } = scape;
  // Every 16 seconds they stop typing and look up at the mountains for a bit.
  const looking = !calm && clock % 16000 > 12500;
  const blink = !calm && clock % 4300 < 140;
  const hand = calm || looking ? 0 : Math.floor(clock / 180) % 2;
  const frame = sitter.frames[(looking ? 4 : 0) + (blink ? 2 : 0) + hand];
  ctx.drawImage(frame, sitter.x, sitter.y, sitter.width, sitter.height);
}

export function drawAmbientLife(ctx: CanvasRenderingContext2D, scape: Landscape, clock: number, calm: boolean) {
  if (calm) return;
  const { unit: u, scene, canopy, width: W, height: H } = scape;
  const t = clock * 0.001;

  // Glints on the river.
  if (scene.weather !== "snow" && scape.river.length) {
    for (let k = 0; k < 16; k++) {
      const slot = Math.floor(clock / 900 + k * 0.37);
      const row = scape.river[Math.floor(noise(k, slot, 1) * scape.river.length)];
      const x = row.x0 + noise(k, slot, 2) * (row.x1 - row.x0);
      const phase = (clock / 900 + k * 0.37) % 1;
      const alpha = Math.sin(phase * Math.PI) * (scene.night ? 0.35 : 0.75);
      ctx.fillStyle = `rgba(255,255,255,${alpha})`;
      ctx.fillRect(Math.round(x / u) * u, row.y, u * (k % 3 === 0 ? 2 : 1), u);
    }
  }

  // A small flock crossing the sky now and then.
  if (!scene.night && (scene.weather === "clear" || scene.weather === "cloudy")) {
    const period = 46000;
    const p = (clock % period) / 26000;
    if (p <= 1) {
      const lap = Math.floor(clock / period);
      const baseY = H * (0.2 + noise(lap, 1) * 0.15);
      for (let b = 0; b < 5; b++) {
        const x = -60 + p * (W + 120) - b * u * 7 - (b % 2) * u * 3;
        const y = baseY + (b % 2 === 0 ? b : -b) * u * 2.2 + Math.sin(t * 2 + b) * u;
        const up = Math.floor(clock / 200 + b) % 2 === 0;
        ctx.fillStyle = "rgba(30,38,52,0.75)";
        const pts = up
          ? [[0, 0], [1, 1], [2, 1], [3, 1], [4, 0]]
          : [[0, 2], [1, 1], [2, 1], [3, 1], [4, 2]];
        for (const [dx, dy] of pts) ctx.fillRect(Math.round(x / u) * u + dx * u, Math.round(y / u) * u + dy * u, u, u);
      }
    }
  }

  // Cherry petals drifting down from the crown and off on the breeze.
  const petals = scene.weather === "rain" ? 5 : scene.weather === "snow" ? 3 : 16;
  const petalColors = PAL.blossom.slice(2).map((c) => scape.grade(hex(c)));
  const floorY = scape.groundAt(0);
  for (let k = 0; k < petals; k++) {
    const period = 9000 + noise(k, 1) * 7000;
    const p = ((clock + noise(k, 2) * period) % period) / period;
    const startX = canopy.x + (noise(k, 3) - 0.5) * canopy.w;
    const startY = canopy.y + (noise(k, 4) - 0.1) * canopy.h;
    const x = startX + p * canopy.w * 1.4 + Math.sin(p * 9 + k) * u * 6;
    const landY = floorY - u * 3 + noise(k, 5) * u * 10;
    const y = startY + p * Math.max(0, landY - startY);
    const alpha = p > 0.9 ? (1 - p) / 0.1 : 1;
    const flip = Math.floor(clock / 240 + k) % 3;
    ctx.fillStyle = css(petalColors[k % petalColors.length], alpha);
    const px = Math.round(x / u) * u;
    const py = Math.round(y / u) * u;
    if (flip === 0) ctx.fillRect(px, py, u * 2, u);
    else if (flip === 1) ctx.fillRect(px, py, u, u);
    else ctx.fillRect(px, py, u, u * 2);
  }

  if (scene.night && (scene.weather === "clear" || scene.weather === "cloudy")) {
    // Fireflies over the meadow around the tree.
    for (let k = 0; k < 10; k++) {
      const x = canopy.x + Math.sin(t * (0.21 + k * 0.03) + k * 1.9) * canopy.w * 0.8;
      const y = floorY - canopy.h * 0.5 + Math.sin(t * (0.33 + k * 0.05) + k * 2.7) * canopy.h * 0.4;
      const pulse = 0.5 + 0.5 * Math.sin(t * (1.3 + k * 0.2) + k);
      ctx.fillStyle = `rgba(217, 249, 157, ${0.25 + pulse * 0.65})`;
      ctx.fillRect(Math.round(x), Math.round(y), u, u);
      ctx.fillStyle = `rgba(217, 249, 157, ${pulse * 0.18})`;
      ctx.fillRect(Math.round(x) - u, Math.round(y) - u, u * 3, u * 3);
    }
  }
}

// ---------------------------------------------------------------------------
// Clouds: puffy pixel cumulus, shaded from the sun's side
// ---------------------------------------------------------------------------

export type CloudPalette = "day" | "storm" | "night" | "snow";
const CLOUD_TONES: Record<CloudPalette, string[]> = {
  day: ["#a9bad1", "#cbd7e6", "#e6edf6", "#ffffff"],
  storm: ["#262f3c", "#374152", "#4b5668", "#636e81"],
  night: ["#18223a", "#243250", "#344668", "#4d6188"],
  snow: ["#a3b1c4", "#c3cedc", "#dfe6ef", "#f6f8fb"],
};
type CloudBlock = { gridX: number; gridY: number; gridW: number; gridH: number };
export type CloudSprite = { canvas: HTMLCanvasElement; pad: number; w: number; h: number };
const cloudCache = new Map<string, CloudSprite>();

export function cloudSprite(
  cloud: { shapeIdx: number; cellW: number; cellH: number; blocks: CloudBlock[] },
  palette: CloudPalette,
  u: number,
  dpr: number
): CloudSprite {
  const key = `${cloud.shapeIdx}:${cloud.cellW}:${cloud.cellH}:${palette}:${u}:${dpr}`;
  const cached = cloudCache.get(key);
  if (cached) return cached;

  // Puffs along the top of every block, over a rounded base.
  type Puff = { x: number; y: number; r: number };
  const puffs: Puff[] = [];
  let maxX = 0;
  let maxY = 0;
  cloud.blocks.forEach((b, i) => {
    const x0 = b.gridX * cloud.cellW;
    const y0 = b.gridY * cloud.cellH;
    const w = b.gridW * cloud.cellW;
    const h = b.gridH * cloud.cellH;
    maxX = Math.max(maxX, x0 + w);
    maxY = Math.max(maxY, y0 + h);
    const r0 = Math.max(cloud.cellH * 1.05, h * 0.55);
    const n = Math.max(1, Math.round(w / (r0 * 1.3)));
    for (let k = 0; k < n; k++) {
      const r = r0 * (0.8 + noise(cloud.shapeIdx, i, k, 1) * 0.5);
      const x = x0 + ((k + 0.5) / n) * w;
      puffs.push({ x, y: y0 + h - r * 0.55, r });
    }
  });
  const pad = Math.ceil(Math.max(...puffs.map((p) => p.r)));
  const cols = Math.ceil((maxX + pad * 2) / u);
  const rows = Math.ceil((maxY + pad * 2) / u);
  const baseY = maxY + pad;
  const tones = CLOUD_TONES[palette].map(hex);

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(cols * u * dpr));
  canvas.height = Math.max(1, Math.ceil(rows * u * dpr));
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const L = [0.45, -0.72, 0.53];
  let last = "";
  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      const x = gx * u + u / 2 - pad;
      const y = gy * u + u / 2 - pad;
      if (y + pad > baseY) continue; // flat underside
      let best = -Infinity;
      let nx = 0;
      let ny = 0;
      let nz = 0;
      for (const p of puffs) {
        const dx = x - p.x;
        const dy = y - p.y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= p.r * p.r) continue;
        const z = Math.sqrt(p.r * p.r - d2);
        if (z > best) {
          best = z;
          nx = dx / p.r;
          ny = dy / p.r;
          nz = z / p.r;
        }
      }
      if (best === -Infinity) continue;
      let level = (nx * L[0] + ny * L[1] + nz * L[2]) * 0.8 + 0.25;
      // The underside sits in its own shadow.
      level -= smoothstep(maxY - cloud.cellH * 1.2, maxY, y) * 0.45;
      const color = toneAt(tones, level, gx, gy);
      const style = css(color);
      if (style !== last) {
        ctx.fillStyle = style;
        last = style;
      }
      ctx.fillRect(gx * u, gy * u, u, u);
    }
  }
  const sprite = { canvas, pad, w: cols * u, h: rows * u };
  cloudCache.set(key, sprite);
  if (cloudCache.size > 80) cloudCache.delete(cloudCache.keys().next().value as string);
  return sprite;
}

// ---------------------------------------------------------------------------
// Mist: a soft, dithered band that tiles sideways and drifts with the clock
// ---------------------------------------------------------------------------

const mistCache = new Map<string, CloudSprite>();
export function mistBand(width: number, bandHeight: number, u: number, dpr: number, color: string): CloudSprite {
  const key = `${width}:${bandHeight}:${u}:${dpr}:${color}`;
  const cached = mistCache.get(key);
  if (cached) return cached;
  const cols = Math.ceil(width / u / 64) * 64;
  const rows = Math.max(4, Math.round(bandHeight / u));
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(cols * u * dpr);
  canvas.height = Math.ceil(rows * u * dpr);
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = color;
  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      // Wraps seamlessly: the noise repeats every `cols` cells.
      const a = (gx / cols) * Math.PI * 2;
      const wobble = 0.5 + 0.25 * Math.sin(a * 3 + 1) + 0.15 * Math.sin(a * 7 + 2) + 0.1 * Math.sin(a * 13);
      const v = gy / rows;
      const density = Math.sin(v * Math.PI) * wobble;
      if (density > bayer(gx, gy) * 1.05) ctx.fillRect(gx * u, gy * u, u, u);
    }
  }
  const sprite = { canvas, pad: 0, w: cols * u, h: rows * u };
  mistCache.set(key, sprite);
  return sprite;
}
