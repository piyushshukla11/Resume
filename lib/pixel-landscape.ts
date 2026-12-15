// Block-world scenery behind every page.
//
// Everything is built from cubes one block wide, measured from the eye height
// of the character (1.62 blocks): flat grass plains with one-block ledges, a
// river set one block into the ground, wooded hills, and stone mountains with
// snow on top. The terrain is ray-cast block by block through a heightfield,
// so every visible face is a real block face with its own texture and light.
// On the left, a block-built cherry tree and an original block-built character
// sitting against it with a laptop, facing the mountains.
//
// The static scene is a pure function of the viewport size and the weather. It
// is rendered once, at one pixel per screen block, into buffers that the GPU
// scales up, and cached so moving between pages reuses it. The animated bits
// are drawn each frame from the wall clock, so every page shows the same view.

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
const frac = (v: number) => v - Math.floor(v);

// 4x4 ordered dither for the sky gradient.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const bayer = (x: number, y: number) => BAYER[((y & 3) << 2) | (x & 3)];

function hash2(x: number, y: number, seed: number) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function hash4(a: number, b: number, c: number, d: number) {
  return hash2(Math.imul(a | 0, 73856093) ^ (b | 0), Math.imul(c | 0, 19349663) ^ (d | 0), 97);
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
  clear: ["#4f86d9", "#a9cdf5"],
  cloudy: ["#4a5d74", "#8e9fb2"],
  rain: ["#2b3747", "#56667a"],
  snow: ["#5b6e88", "#b3c1d2"],
  fog: ["#6b7884", "#a7b2bc"],
};
const NIGHT_SKY: [string, string] = ["#03060f", "#141f3a"];

const GRADE: Record<SceneWeather, { tint: string; amount: number; dim: number }> = {
  clear: { tint: "#ffffff", amount: 0, dim: 1 },
  cloudy: { tint: "#3b4654", amount: 0.22, dim: 0.88 },
  rain: { tint: "#1c2633", amount: 0.34, dim: 0.8 },
  snow: { tint: "#3a4a63", amount: 0.1, dim: 0.95 },
  fog: { tint: "#56636f", amount: 0.26, dim: 0.92 },
};
const NIGHT_GRADE = { tint: "#070d1f", amount: 0.66 };

// Block textures are random texels from these tones.
const BLOCKS = {
  grass: ["#5d9b37", "#67a83e", "#548d32", "#71b346", "#4e8530"],
  dirt: ["#866043", "#79553a", "#966c4a", "#6c4b33", "#8d6747"],
  stone: ["#7f7f7f", "#8b8b8b", "#727272", "#959595", "#6a6a6a"],
  snow: ["#f2f6fa", "#e8eef5", "#ffffff", "#dde5ee", "#f7f9fc"],
  water: ["#3463c4", "#3b6ccc", "#2f5bb6", "#4677d6"],
  ice: ["#9bb8e6", "#a9c3ec", "#8fadde", "#b6ccef"],
  leaves: ["#3d7a29", "#47892f", "#346b23", "#2b5a1d", "#52963a"],
  log: ["#6b5034", "#5a4129", "#7a5c3d", "#4d3722"],
  blossom: ["#f2a7c8", "#e98bb6", "#f8c3da", "#dc77a6", "#fbd3e4"],
  cherryLog: ["#4a2f2a", "#3a2420", "#5a3a33", "#2e1c19"],
  flowers: ["#f6d55c", "#e2574c", "#ffffff", "#a9b8ff", "#f7a8d0"],
};

type Mat = keyof typeof BLOCKS;

// ---------------------------------------------------------------------------
// The character: original, block-built, side view facing right
// ---------------------------------------------------------------------------
// One texel per character. Cube head, four-texel-deep body, legs out flat,
// laptop on the lap with the screen facing them. 18 x 24 texels.

const SITTER = [
  "HHHHHHHH..........",
  "HHHHHHHH..........",
  "HHHHSSSH..........",
  "HHHSBBSS..........",
  "HHsSWESS..........",
  "HHsSSSSS..........",
  "HSSSSSMS..........",
  "hSSSSSSs..........",
  ".jJJJD............",
  ".jJqqD............",
  ".jJqqD............",
  "..JqqJ............",
  "..JqqJ.........Gl.",
  "..JqqJ.........Gl.",
  "..JqqJ.........Gl.",
  "..JqqJ.........Gl.",
  "..JqqqqqqqqSS..Gl.",
  "..JjjjjjjjjSS..Gl.",
  "..JJJJ..LLLLLLLll.",
  "..JJJJ..llllllll..",
  "..PPPPPPPPPPPPKKK.",
  "..PPPPPPPPPPPPKKK.",
  "..PPPPPPPPPPPPKKK.",
  "..ppppppppppppkkk.",
];
// Head rows for when they turn toward you: three-quarter, then facing front
// (with the pupils looking ahead, left or right).
export type SitterHead = "side" | "three" | "front";
const HEAD_THREE = [
  "HHHHHHHH",
  "HHHHHHHH",
  "HHHSSSSH",
  "HHSBBSBB",
  "HHSWESWE",
  "HsSSSSSS",
  "HHSSSMMS",
  "hSSSSSSs",
];
const frontHead = (eyes: string) => [
  "HHHHHHHH",
  "HHHHHHHH",
  "HSSSSSSH",
  "SBBSSBBS",
  eyes,
  "SSSSSSSS",
  "SSSMMSSS",
  "sSSSSSSs",
];
const HEAD_FRONT: Record<number, string[]> = {
  [-1]: frontHead("SEWSSEWS"),
  0: frontHead("SWESSEWS"),
  1: frontHead("SWESSWES"),
};

const SITTER_COLORS: Record<string, string> = {
  H: "#2a1b12",
  h: "#1a100a",
  S: "#c68a5e",
  s: "#a56e48",
  W: "#f3efe9",
  E: "#1b120d",
  B: "#24160e",
  M: "#8e4f3a",
  J: "#c96f24",
  j: "#8f4a16",
  q: "#e08a35",
  D: "#f1ede4",
  P: "#2f4271",
  p: "#21304f",
  K: "#e6e9ed",
  k: "#8b929e",
  L: "#a3abb6",
  l: "#5d6573",
  G: "#bfe9ff",
};

function renderSitter(
  p: number,
  dpr: number,
  blink: boolean,
  hand: number,
  grade: (c: RGB) => RGB,
  glow: number,
  head: SitterHead = "side",
  gaze = 0
) {
  const rows = SITTER.length;
  const cols = SITTER[0].length;
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(cols * p * dpr);
  canvas.height = Math.ceil(rows * p * dpr);
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let key = SITTER[r][c];
      if (r < 8 && c < 8 && head !== "side") key = (head === "three" ? HEAD_THREE : HEAD_FRONT[gaze])[r][c];
      if (key === ".") continue;
      if (blink && (key === "W" || key === "E")) key = "s";
      let row = r;
      // Hands take turns tapping the keys.
      if (key === "S" && r >= 16 && ((hand === 1 && c === 12) || (hand === 0 && c === 11))) row -= 1;
      // A little texture in every texel, like a block skin.
      const tint = 0.95 + hash2(r, c, 5) * 0.1;
      let base = key === "G" ? hex(SITTER_COLORS[key]) : grade(hex(SITTER_COLORS[key]));
      // The laptop screen lights the face and hands.
      if ((key === "S" || key === "s" || key === "q") && c >= 4 && (head === "side" || r >= 8)) base = mix(base, hex("#bfe9ff"), glow * (key === "q" ? 0.5 : 1));
      ctx.fillStyle = css(scale(base, tint));
      ctx.fillRect(c * p, row * p, p, p);
    }
  }
  return canvas;
}

// ---------------------------------------------------------------------------
// The block-built cherry tree, side view
// ---------------------------------------------------------------------------
// The crown, drawn top row first; the trunk stands under the middle column.
// L leaves, d leaves in the crown's own shadow, . empty. Rows 4-7 are open
// space where the trunk and branches show.
const TREE = [
  "..LLLLL..",
  ".LLLLLLL.",
  "LLLLLLLLL",
  "LLdddddLL",
  ".........",
  ".........",
  ".........",
  ".........",
];
const TREE_MIN_C = -4;
// Wood as strokes, in blocks from the foot of the trunk (x right, y up):
// [x0, y0, x1, y1, width at start, width at end].
const TREE_WOOD: Array<[number, number, number, number, number, number]> = [
  [0, 0, 0.12, 3.1, 0.95, 0.78],
  [0.05, 2.6, -2.3, 4.5, 0.6, 0.34],
  [0.1, 2.8, 2.4, 4.6, 0.6, 0.34],
  [0.1, 3.0, 0.45, 5.2, 0.52, 0.3],
  [0, 0.1, -0.75, 0, 0.42, 0.2],
  [0, 0.1, 0.7, 0, 0.42, 0.2],
];

function renderTree(bp: number, dpr: number, grade: (c: RGB) => RGB, snowy: boolean) {
  const T = 16; // texels per block side
  const t = bp / T;
  const rows = TREE.length;
  const colsN = TREE[0].length;
  const width = colsN * bp;
  const height = rows * bp + bp; // room for hanging blossom
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width * dpr);
  canvas.height = Math.ceil(height * dpr);
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const log = BLOCKS.cherryLog.map((c) => grade(hex(c)));
  const leaves = BLOCKS.blossom.map((c) => grade(hex(c)));
  const snow = BLOCKS.snow.map((c) => grade(hex(c)));
  const at = (r: number, c: number) => (r < 0 || r >= rows || c < 0 || c >= colsN ? "." : TREE[r][c]);
  const put = (x: number, y: number, color: RGB, w = t, h = t) => {
    ctx.fillStyle = css(color);
    ctx.fillRect(x, y, w, h);
  };
  // Leaves in the crown's shadow go behind the wood.
  const drawLeaves = (onlyShadow: boolean) => {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < colsN; c++) {
        const kind = at(r, c);
        if (kind === "." || (kind === "d") !== onlyShadow) continue;
        const x0 = c * bp;
        const y0 = r * bp;
        const shadow = kind === "d";
        const openAbove = at(r - 1, c) === "." ;
        const openBelow = at(r + 1, c) === "." || at(r + 1, c) === "W";
        const openLeft = at(r, c - 1) === ".";
        const openRight = at(r, c + 1) === ".";
        for (let ty = 0; ty < T; ty++) {
          for (let tx = 0; tx < T; tx++) {
            // Blossom grows in little clumps of 2x2 texels.
            const clump = hash4(c * 7 + (tx >> 1), r * 7 + (ty >> 1), 3, 1);
            let level = 0.35 + clump * 0.5;
            // Sun from the upper right; the underside and the inside are darker.
            level += (tx / T) * 0.12 - (ty / T) * 0.18;
            if (openAbove && ty < 3) level += 0.22;
            if (openBelow && ty > T - 4) level -= 0.25;
            if (shadow) level -= 0.42;
            // Ragged outer edges: some edge texels are missing.
            const edge = (openAbove && ty < 2) || (openLeft && tx < 2) || (openRight && tx > T - 3) || (openBelow && ty > T - 3);
            if (edge && hash4(c, r, tx, ty) < 0.45) continue;
            if (hash4(r, c, tx >> 1, ty >> 1) < 0.07) level -= 0.35; // gaps in the crown
            const ordered = [leaves[3], leaves[1], leaves[0], leaves[2], leaves[4]]; // dark to light
            let color = ordered[Math.max(0, Math.min(4, Math.floor(clamp(level) * 4.99)))];
            if (snowy && openAbove && (ty < 3 || (ty === 3 && clump > 0.5))) color = snow[Math.floor(clump * 4)];
            put(x0 + tx * t, y0 + ty * t, color);
          }
        }
        // Blossom hanging below the crown's lower edge.
        if (openBelow && !shadow) {
          for (let k = 0; k < 3; k++) {
            if (hash2(c, k, 11) < 0.35) continue;
            const tx = 2 + Math.floor(hash2(c, k, 12) * (T - 4));
            const len = 2 + Math.floor(hash2(c, k, 13) * 7);
            for (let j = 0; j < len; j++) {
              put(x0 + tx * t, y0 + bp + j * t, j % 3 === 2 ? leaves[0] : leaves[1]);
              if (j < len - 2) put(x0 + (tx + 1) * t, y0 + bp + j * t, leaves[2]);
            }
          }
        }
      }
    }
  };

  drawLeaves(true);
  // Trunk and branches: tapered strokes of bark, lit on the sunny right.
  const footX = (-TREE_MIN_C + 0.5) * bp;
  const groundY = rows * bp;
  const texCols = Math.ceil(width / t);
  const texRows = Math.ceil(height / t);
  for (let gy = 0; gy < texRows; gy++) {
    for (let gx = 0; gx < texCols; gx++) {
      const px = ((gx + 0.5) * t - footX) / bp;
      const py = (groundY - (gy + 0.5) * t) / bp;
      let best: { side: number; along: number } | null = null;
      for (const [x0, y0, x1, y1, w0, w1] of TREE_WOOD) {
        const dx = x1 - x0;
        const dy = y1 - y0;
        const len2 = dx * dx + dy * dy;
        const k = clamp(((px - x0) * dx + (py - y0) * dy) / len2);
        const qx = x0 + dx * k;
        const qy = y0 + dy * k;
        const half = (w0 + (w1 - w0) * k) / 2;
        const ex = px - qx;
        const ey = py - qy;
        const d = Math.hypot(ex, ey);
        if (d > half) continue;
        // Which side of the stroke: +1 toward the light (right), -1 away.
        const len = Math.sqrt(len2);
        const side = ((ex * dy - ey * dx) / len / half) * (dy >= 0 ? 1 : -1);
        best = { side: -side, along: k * len };
        break;
      }
      if (!best) continue;
      const grain = hash4(Math.round(best.side * 4), Math.floor(best.along * 6), 5, 3);
      let color = log[Math.floor(grain * 3)];
      if (best.side > 0.45) color = scale(color, 1.2);
      else if (best.side < -0.5) color = scale(log[3], 0.9);
      if (Math.abs(best.side) > 0.92) color = scale(log[3], 0.75);
      put(gx * t, gy * t, color);
    }
  }
  drawLeaves(false);
  return { canvas, width, height, minC: TREE_MIN_C, rows };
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
  fore: { canvas: HTMLCanvasElement; x: number; y: number; w: number; h: number };
  grade: (c: RGB) => RGB;
  surfaceY: (x: number) => number;
  groundAt: (x: number) => number;
  sitter: {
    x: number;
    y: number;
    frame: (head: SitterHead, gaze: number, blink: boolean, hand: number) => HTMLCanvasElement;
    width: number;
    height: number;
    texel: number;
  };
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

const WATER = 1;
const LEAVES = 2;

function renderLandscape(width: number, height: number, dpr: number, scene: Scene): Landscape {
  const W = width;
  const H = height;
  const mobile = W < 768;
  // Screen pixels per scene pixel: small, so the scene stays sharp.
  const u = W >= 2200 ? 3 : W >= 768 ? 2 : 1;
  const snowy = scene.weather === "snow";
  const foggy = scene.weather === "fog";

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
  const tex = {} as Record<Mat, RGB[]>;
  for (const [name, list] of Object.entries(BLOCKS)) tex[name as Mat] = list.map((c) => grade(hex(c)));

  let skyTop = hex(SKY[scene.weather][0]);
  let skyHorizon = hex(SKY[scene.weather][1]);
  if (scene.night) {
    const nightMix = scene.weather === "clear" ? 1 : 0.75;
    skyTop = mix(skyTop, hex(NIGHT_SKY[0]), nightMix);
    skyHorizon = mix(skyHorizon, hex(NIGHT_SKY[1]), nightMix);
  }
  const fogColor = skyHorizon;

  const cols = Math.ceil(W / u);
  const rowsN = Math.ceil(H / u);
  const toCanvas = (buf: Uint8ClampedArray) => {
    const canvas = document.createElement("canvas");
    canvas.width = cols;
    canvas.height = rowsN;
    canvas.getContext("2d")!.putImageData(new ImageData(buf as Uint8ClampedArray<ArrayBuffer>, cols, rowsN), 0, 0);
    return canvas;
  };

  // ---- the character's scale sets the scale of everything ----
  // One block on the character is `bp` pixels. They sit at depth zc, where a
  // world block is exactly that size, so the world is measured in their blocks.
  const texel = Math.max(3, Math.round(H / (mobile ? 200 : 150)));
  const bp = texel * 8;
  const f = H;
  const zc = f / bp;
  const camH = 1.62;
  const seatY = Math.round(mobile ? H * 0.93 : Math.min(H - 4 * u, Math.max(H * 0.885, 735)));
  const eyeY = seatY - (camH * f) / zc;
  const horizonY = Math.floor(eyeY / u) * u;

  // ---- sky: a smooth dithered gradient ----
  const skyBuf = new Uint8ClampedArray(cols * rowsN * 4);
  for (let gy = 0; gy < rowsN; gy++) {
    const t = Math.pow(clamp((gy * u) / horizonY), 1.6);
    for (let gx = 0; gx < cols; gx++) {
      const tq = Math.floor(t * 24 + bayer(gx, gy)) / 24;
      const color = mix(skyTop, skyHorizon, tq);
      const i = (gy * cols + gx) * 4;
      skyBuf[i] = color[0];
      skyBuf[i + 1] = color[1];
      skyBuf[i + 2] = color[2];
      skyBuf[i + 3] = 255;
    }
  }

  // ---- world layout (in blocks) ----
  const lateral = clamp(W / f / 1.6, 0.45, 1.3);
  const worldX = (sx: number, z: number) => ((sx - W / 2) / f) * z;
  const zHills = 34;
  const zMax = 380;
  const peaks = [
    { fx: 0.74, z: 130, h: 62, r: 30 },
    { fx: 0.36, z: 165, h: 56, r: 34 },
    { fx: 0.55, z: 240, h: 90, r: 55 },
    { fx: 0.96, z: 105, h: 36, r: 20 },
    { fx: 0.08, z: 125, h: 36, r: 22 },
    { fx: 0.2, z: 290, h: 84, r: 60 },
  ].map((p) => ({ x: worldX(p.fx * W, p.z) / lateral, z: p.z, h: p.h * (mobile ? 0.75 : 1), r: p.r }));
  const hMax = Math.max(...peaks.map((p) => p.h)) * 1.2 + 14;

  // The tree and character stand here; the ground around them stays flat.
  const gutter = (W - Math.min(1120, W - 80)) / 2;
  const treeX = Math.round(mobile ? 4.1 * bp : Math.max(4.3 * bp, gutter - bp * 0.4));
  const treeWorldX = worldX(treeX + bp / 2, zc);
  // The river: from the foot of the hills to the lower right.
  const riverX = (z: number) => {
    const t = clamp((z - 6) / (zHills + 20 - 6));
    const fx = (mobile ? 1.02 : 0.88) + ((mobile ? 0.72 : 0.62) - (mobile ? 1.02 : 0.88)) * t;
    return worldX(fx * W, z) + Math.sin(z * 0.16) * 2.2;
  };
  const riverHalf = 1.6;

  const heights = new Map<number, number>();
  // Encoded: type * 1000 + (height + 100).
  const column = (bx: number, bz: number) => {
    const k = (bx + 50000) * 100000 + bz;
    const hit = heights.get(k);
    if (hit !== undefined) return hit;
    const x = bx + 0.5;
    const z = bz + 0.5;
    let h = 0;
    let type = 0;
    const nearTree = Math.abs(x - treeWorldX) < 7 && Math.abs(z - zc) < 6;
    if (z < zHills + 22 && Math.abs(x - riverX(z)) < riverHalf) {
      type = WATER;
    } else {
      // Plains: mostly flat with the odd one-block ledge.
      if (!nearTree) h = fbm(x * 0.06, z * 0.06, 3, 3) > 0.64 ? 1 : 0;
      const rise = smoothstep(zHills, zHills + 55, z);
      if (rise > 0) {
        const lx = x / lateral;
        let massif = 0;
        for (const p of peaks) {
          const dx = (lx - p.x) / p.r;
          const dz = (z - p.z) / (p.r * 1.4);
          const v = p.h * Math.exp(-(dx * dx + dz * dz));
          if (v > massif) massif = v;
        }
        const far = z > 220;
        const detail = ridged(lx * 0.03, z * 0.03, 7, far ? 3 : 4) * 0.75 + fbm(lx * 0.08, z * 0.08, 8, far ? 1 : 2) * 0.25;
        const hills = 7 * fbm(lx * 0.05, z * 0.05, 11, far ? 2 : 3);
        h = Math.max(h, Math.floor(rise * (massif * (0.72 + 0.45 * detail) + hills * (0.5 + detail))));
      }
      // Blocky trees on the hills and the far plains.
      if (z > 40 && z < 140 && h > 0 && h < 16 && hash2(bx >> 1, bz >> 1, 41) < 0.018) {
        h += 4;
        type = LEAVES;
      }
    }
    const code = type * 1000 + h + 100;
    heights.set(k, code);
    return code;
  };

  // ---- ray-cast the block world, one column of screen blocks at a time ----
  const landBuf = new Uint8ClampedArray(cols * rowsN * 4);
  const riverRows = new Map<number, [number, number]>();
  const snowLineAt = (bx: number, bz: number) => (snowy ? 6 : 26) + Math.floor(fbm(bx * 0.07, bz * 0.07, 5, 2) * 10);
  const fogStart = foggy ? 25 : 150;
  const fogMax = foggy ? 0.92 : 0.62;
  const put = (gx: number, gy: number, c: RGB) => {
    const i = (gy * cols + gx) * 4;
    landBuf[i] = c[0];
    landBuf[i + 1] = c[1];
    landBuf[i + 2] = c[2];
    landBuf[i + 3] = 255;
  };
  // One texel of a block face.
  const texelColor = (mat: Mat, bx: number, by: number, bz: number, tu: number, tv: number, face: number): RGB => {
    const list = tex[mat];
    return list[Math.floor(hash4(bx * 31 + face, by, bz, tu * 16 + tv) * list.length)];
  };
  const texRes = (blockPx: number) => Math.max(1, Math.min(16, 2 ** Math.floor(Math.log2(Math.max(1, blockPx / u)))));

  for (let gx = 0; gx < cols; gx++) {
    const dir = (gx * u + u / 2 - W / 2) / f;
    let ybuf = rowsN; // in screen blocks
    let entryZ = Math.max(1, (camH * f) / (H - eyeY) - 1);
    let bx = Math.floor(dir * entryZ);
    let bz = Math.floor(entryZ);
    let entryFace = 0; // 0 front (-z), 1 west (-x), 2 east (+x)
    const stepX = dir > 0 ? 1 : -1;
    while (entryZ < zMax && ybuf > 0) {
      // Nothing farther away can rise above what is already drawn.
      if (eyeY - ((hMax - camH) * f) / entryZ >= ybuf * u) break;
      const code = column(bx, bz);
      const type = Math.floor(code / 1000);
      const top = (code % 1000) - 100;
      const surface = type === WATER ? top - 0.12 : top;
      const nextZ = bz + 1;
      const nextX = dir === 0 ? Infinity : (dir > 0 ? bx + 1 : bx) / dir;
      const exitZ = Math.min(nextZ, nextX);
      const syEntry = eyeY - ((surface - camH) * f) / entryZ;
      const syExit = eyeY - ((surface - camH) * f) / exitZ;
      const spanTop = Math.max(0, Math.floor(Math.min(syEntry, syExit) / u));
      if (spanTop < ybuf) {
        const T = texRes(f / entryZ);
        const fog = Math.pow(smoothstep(fogStart, zMax, entryZ), 0.8) * fogMax;
        const snowLine = snowLineAt(bx, bz);
        const fringeRows = Math.max(1, Math.round((3 * T) / 16));
        for (let gy = spanTop; gy < ybuf; gy++) {
          const py = gy * u + u / 2;
          let color: RGB;
          let shadeF: number;
          if (py >= syEntry || surface >= camH) {
            // A vertical face: the front of the block column, or its side.
            const y = camH + ((eyeY - py) * entryZ) / f;
            const by = Math.floor(y);
            const depth = top - 1 - by; // 0 for the top block
            const tv = Math.floor((1 - frac(y)) * T);
            const along = entryFace === 0 ? dir * entryZ : entryZ;
            const tu = Math.floor(frac(along) * T);
            const fringe = tv < fringeRows || (tv === fringeRows && hash4(bx, by, bz, tu) < 0.5);
            let mat: Mat;
            if (type === WATER) mat = snowy ? "ice" : "water";
            else if (type === LEAVES && depth < 4) mat = depth === 3 ? "log" : "leaves";
            // High up, whole blocks of snow, with stone showing here and there.
            else if (by >= snowLine && (depth < 3 || hash4(bx, by, bz, 7) < 0.72)) mat = "snow";
            else if (depth === 0 && (top >= snowLine || snowy)) mat = fringe ? "snow" : top > 12 ? "stone" : "dirt";
            else if (depth === 0) mat = fringe ? "grass" : "dirt";
            else if (depth < 3 && top < 14) mat = "dirt";
            else mat = "stone";
            color = texelColor(mat, bx, by, bz, tu, tv, entryFace + 1);
            shadeF = entryFace === 0 ? 0.8 : entryFace === 1 ? 0.66 : 0.9;
            if (T >= 8 && (tv === 0 || tu === 0)) shadeF *= 0.93;
          } else {
            // The top face.
            const zt = ((camH - surface) * f) / (py - eyeY);
            const xt = dir * zt;
            const tbx = Math.floor(xt);
            const tbz = Math.floor(zt);
            const T2 = texRes(f / zt);
            const tu = Math.floor(frac(xt) * T2);
            const tv = Math.floor(frac(zt) * T2);
            let mat: Mat;
            if (type === WATER) mat = snowy ? "ice" : "water";
            else if (type === LEAVES) mat = snowy ? "snow" : "leaves";
            else if (top >= snowLine || snowy) mat = "snow";
            else mat = "grass";
            color = texelColor(mat, tbx, top, tbz, tu, tv, 0);
            if (mat === "grass") {
              // Pink petals fallen around the cherry tree, and the odd flower.
              const d = Math.hypot(xt - treeWorldX, (zt - zc) * 1.4);
              if (d < 6 && hash4(tbx, tbz, tu, tv + 99) < 0.3 * (1 - d / 6)) color = tex.blossom[Math.floor(hash4(tu, tv, tbx, tbz) * 4)];
              else if (hash4(tbx, tbz, tu + 40, tv) < 0.0006 * T2) color = tex.flowers[Math.floor(hash2(tbx, tbz, 3) * 5)];
            }
            shadeF = 1;
            if (T2 >= 8 && (tu === 0 || tv === 0)) shadeF = 0.94;
            if (type === WATER) {
              const r = riverRows.get(gy);
              const px = gx * u;
              riverRows.set(gy, r ? [Math.min(r[0], px), Math.max(r[1], px + u)] : [px, px + u]);
            }
          }
          put(gx, gy, mix(scale(color, shadeF), fogColor, fog));
        }
        ybuf = spanTop;
      }
      // Step into the next column of blocks.
      entryZ = exitZ;
      if (nextZ <= nextX) {
        bz += 1;
        entryFace = 0;
      } else {
        bx += stepX;
        entryFace = dir > 0 ? 1 : 2;
      }
    }
  }
  const river: Landscape["river"] = [];
  for (const [gy, [x0, x1]] of riverRows) river.push({ y: gy * u, x0, x1 });

  // ---- tall grass and flowers standing on the plains ----
  if (!snowy) {
    const grass = tex.grass;
    const flowers = tex.flowers;
    const count = Math.round((W / 4) * 0.35);
    for (let n = 0; n < count; n++) {
      const z = 11 + Math.pow(noise(n, 1), 1.2) * (zHills - 11);
      const sx = noise(n, 2) * W;
      const x = worldX(sx, z);
      const code = column(Math.floor(x), Math.floor(z));
      if (Math.floor(code / 1000) !== 0 || (code % 1000) - 100 !== 0) continue;
      if (Math.abs(x - treeWorldX) < 6 && Math.abs(z - zc) < 4) continue;
      const gy = Math.floor((eyeY + (camH * f) / z) / u);
      const gx = Math.floor(sx / u);
      const hgt = Math.max(1, Math.round(((f / z) * 0.32) / u));
      const isFlower = noise(n, 3) < 0.2;
      const fog = smoothstep(fogStart, zMax, z) * fogMax;
      for (let k = 0; k < hgt; k++) {
        const y = gy - 1 - k;
        if (y < 0 || y >= rowsN) continue;
        if (isFlower && k >= hgt - Math.max(1, Math.round(hgt / 3))) {
          const c = mix(flowers[Math.floor(noise(n, 4) * flowers.length)], fogColor, fog);
          put(gx, y, c);
          if (hgt > 3 && gx + 1 < cols) put(gx + 1, y, c);
        } else {
          put(gx, y, mix(grass[(k + n) % 5], fogColor, fog));
          if (!isFlower && hgt > 2 && k < hgt - 1 && gx + 1 < cols && (k + n) % 2 === 0) put(gx + 1, y, grass[2]);
        }
      }
    }
  }

  // ---- the cherry tree and the character, in the foreground ----
  const tree = renderTree(bp, dpr, grade, snowy);
  const glow = scene.night ? 0.28 : 0.06;
  // Character frames are drawn on first use and kept.
  const frameCache = new Map<string, HTMLCanvasElement>();
  const frame = (head: SitterHead, gaze: number, blink: boolean, hand: number) => {
    const key = `${head}:${gaze}:${blink ? 1 : 0}:${hand}`;
    let canvas = frameCache.get(key);
    if (!canvas) {
      canvas = renderSitter(texel, dpr, blink, hand, grade, glow, head, gaze);
      frameCache.set(key, canvas);
    }
    return canvas;
  };

  const plainsTop = eyeY + (camH * f) / zHills;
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
    fore: { canvas: tree.canvas, x: treeX + tree.minC * bp, y: seatY - tree.rows * bp, w: tree.width, h: tree.height },
    grade,
    // Rain and snow land somewhere on the plains.
    surfaceY: (x: number) => plainsTop + (H - plainsTop) * (0.1 + 0.9 * noise(x, 71)),
    groundAt: () => seatY,
    sitter: {
      x: treeX + bp,
      y: seatY - SITTER.length * texel,
      frame,
      width: SITTER[0].length * texel,
      height: SITTER.length * texel,
      texel,
    },
    canopy: { x: treeX + bp / 2, y: seatY - 6.5 * bp, w: 8 * bp, h: 3 * bp },
    river,
  };
}

// ---------------------------------------------------------------------------
// Animated parts, drawn every frame from the wall clock
// ---------------------------------------------------------------------------

export function drawForeground(ctx: CanvasRenderingContext2D, scape: Landscape) {
  const { fore } = scape;
  ctx.drawImage(fore.canvas, fore.x, fore.y, fore.w, fore.h);
}

// `head` and `gaze` let the page turn their head toward the viewer.
export function drawSitter(
  ctx: CanvasRenderingContext2D,
  scape: Landscape,
  clock: number,
  calm: boolean,
  head: SitterHead = "side",
  gaze = 0
) {
  const { sitter } = scape;
  const blink = !calm && clock % 4300 < 140;
  // Every 16 seconds they stop typing for a few seconds, and they stop when
  // they turn to look at you.
  const pausing = calm || head !== "side" || clock % 16000 > 12500;
  const hand = pausing ? 0 : Math.floor(clock / 180) % 2;
  ctx.drawImage(sitter.frame(head, gaze, blink, hand), sitter.x, sitter.y, sitter.width, sitter.height);
  // The screen flickers with scrolling code and lights their face.
  const p = sitter.texel;
  const tick = calm ? 0 : Math.floor(clock / 300);
  for (let r = 12; r <= 17; r++) {
    ctx.fillStyle = noise(r, tick) < 0.5 ? "rgba(255,255,255,0.55)" : "rgba(125,211,252,0.35)";
    ctx.fillRect(sitter.x + 15 * p, sitter.y + r * p, p, p);
  }
}

export function drawAmbientLife(ctx: CanvasRenderingContext2D, scape: Landscape, clock: number, calm: boolean) {
  if (calm) return;
  const { unit: u, scene, canopy, width: W, height: H } = scape;
  const t = clock * 0.001;

  // Glints on the river.
  if (scene.weather !== "snow" && scape.river.length) {
    for (let k = 0; k < 14; k++) {
      const slot = Math.floor(clock / 900 + k * 0.37);
      const row = scape.river[Math.floor(noise(k, slot, 1) * scape.river.length)];
      const x = row.x0 + noise(k, slot, 2) * (row.x1 - row.x0);
      const phase = (clock / 900 + k * 0.37) % 1;
      ctx.fillStyle = `rgba(255,255,255,${Math.sin(phase * Math.PI) * (scene.night ? 0.3 : 0.6)})`;
      ctx.fillRect(Math.round(x / u) * u, row.y, u * 2, u);
    }
  }

  // A small flock crossing the sky now and then.
  if (!scene.night && (scene.weather === "clear" || scene.weather === "cloudy")) {
    const period = 46000;
    const p = (clock % period) / 26000;
    if (p <= 1) {
      const lap = Math.floor(clock / period);
      const baseY = H * (0.16 + noise(lap, 1) * 0.12);
      for (let b = 0; b < 4; b++) {
        const x = -60 + p * (W + 120) - b * 28;
        const y = baseY + (b % 2 === 0 ? b : -b) * 8;
        const up = Math.floor(clock / 220 + b) % 2 === 0;
        ctx.fillStyle = "rgba(30,38,52,0.75)";
        const pts = up ? [[0, 0], [1, 1], [2, 1], [3, 0]] : [[0, 1], [1, 1], [2, 1], [3, 1]];
        for (const [dx, dy] of pts) ctx.fillRect(Math.round(x / 4) * 4 + dx * 4, Math.round(y / 4) * 4 + dy * 4, 4, 4);
      }
    }
  }

  // Square cherry petals drifting down from the crown.
  const petals = scene.weather === "rain" ? 5 : scene.weather === "snow" ? 3 : 16;
  const petalColors = BLOCKS.blossom.map((c) => scape.grade(hex(c)));
  const floorY = scape.groundAt(0);
  const size = scape.sitter.texel;
  for (let k = 0; k < petals; k++) {
    const period = 9000 + noise(k, 1) * 7000;
    const p = ((clock + noise(k, 2) * period) % period) / period;
    const startX = canopy.x + (noise(k, 3) - 0.5) * canopy.w;
    const startY = canopy.y + noise(k, 4) * canopy.h;
    const x = startX + p * canopy.w * 1.2 + Math.sin(p * 9 + k) * 20;
    const landY = floorY - 8 + noise(k, 5) * 32;
    const y = startY + p * Math.max(0, landY - startY);
    ctx.fillStyle = css(petalColors[k % petalColors.length], p > 0.9 ? (1 - p) / 0.1 : 1);
    ctx.fillRect(Math.round(x / size) * size, Math.round(y / size) * size, size, size);
  }

  if (scene.night && (scene.weather === "clear" || scene.weather === "cloudy")) {
    // Fireflies over the plains around the tree.
    for (let k = 0; k < 10; k++) {
      const x = canopy.x + Math.sin(t * (0.21 + k * 0.03) + k * 1.9) * canopy.w * 0.8;
      const y = floorY - canopy.h * 0.5 + Math.sin(t * (0.33 + k * 0.05) + k * 2.7) * canopy.h * 0.4;
      const pulse = 0.5 + 0.5 * Math.sin(t * (1.3 + k * 0.2) + k);
      ctx.fillStyle = `rgba(217, 249, 157, ${0.25 + pulse * 0.65})`;
      ctx.fillRect(Math.round(x / 4) * 4, Math.round(y / 4) * 4, 4, 4);
    }
  }
}

// ---------------------------------------------------------------------------
// Clouds: flat block slabs with a bright top and a shaded underside
// ---------------------------------------------------------------------------

export type CloudPalette = "day" | "storm" | "night" | "snow";
const CLOUD_TONES: Record<CloudPalette, string[]> = {
  day: ["#c9d4e2", "#e9eff6", "#ffffff"],
  storm: ["#2c3542", "#3e4857", "#55606f"],
  night: ["#1b2539", "#2a3852", "#3b4c6b"],
  snow: ["#bfcad8", "#dfe6ef", "#f6f8fb"],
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
  // Snap every block of the shape to whole screen blocks.
  const cw = Math.max(1, Math.round(cloud.cellW / u));
  const ch = Math.max(1, Math.round(cloud.cellH / u));
  let cols = 0;
  let rows = 0;
  for (const b of cloud.blocks) {
    cols = Math.max(cols, (b.gridX + b.gridW) * cw);
    rows = Math.max(rows, (b.gridY + b.gridH) * ch);
  }
  rows += 1; // the underside
  const grid = new Uint8Array(cols * rows);
  for (const b of cloud.blocks) {
    for (let y = b.gridY * ch; y < (b.gridY + b.gridH) * ch; y++) {
      for (let x = b.gridX * cw; x < (b.gridX + b.gridW) * cw; x++) grid[y * cols + x] = 1;
    }
  }
  const tones = CLOUD_TONES[palette].map(hex);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(cols * u * dpr));
  canvas.height = Math.max(1, Math.ceil(rows * u * dpr));
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const filled = grid[y * cols + x] === 1;
      const above = y > 0 && grid[(y - 1) * cols + x] === 1;
      if (!filled && !above) continue;
      // Bright top edge, white body, and one row of shaded underside.
      const color = !filled ? tones[0] : !above ? tones[2] : tones[1];
      ctx.fillStyle = css(color);
      ctx.fillRect(x * u, y * u, u, u);
    }
  }
  const sprite = { canvas, pad: 0, w: cols * u, h: rows * u };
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
      // Wraps seamlessly: the pattern repeats every `cols` cells.
      const a = (gx / cols) * Math.PI * 2;
      const wobble = 0.5 + 0.25 * Math.sin(a * 3 + 1) + 0.15 * Math.sin(a * 7 + 2) + 0.1 * Math.sin(a * 13);
      const density = Math.sin((gy / rows) * Math.PI) * wobble;
      if (density > bayer(gx, gy) * 1.05) ctx.fillRect(gx * u, gy * u, u, u);
    }
  }
  const sprite = { canvas, pad: 0, w: cols * u, h: rows * u };
  mistCache.set(key, sprite);
  return sprite;
}
