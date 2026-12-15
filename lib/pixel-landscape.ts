// Block-built scene behind every page.
//   Left:  an isometric slab of ground with a cherry blossom tree and a
//          character sitting under it with a laptop.
//   Right: an empty grassy hill in front of snow-covered mountains.
// The static scene is a pure function of the viewport size and the weather and
// is drawn once into offscreen canvases. The animated bits (the character,
// falling petals, fireflies) are drawn each frame from the wall clock, so every
// page and tab shows the same view at the same moment.

export type SceneWeather = "clear" | "cloudy" | "rain" | "snow" | "fog";
export type Scene = { weather: SceneWeather; night: boolean };

type RGB = [number, number, number];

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
const css = (c: RGB, alpha = 1) =>
  alpha >= 1
    ? `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`
    : `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${alpha})`;

// Small deterministic hash: the same texel always gets the same colour.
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
const frac = (v: number) => v - Math.floor(v);
const pick = (list: RGB[], r: number) => list[Math.min(list.length - 1, Math.floor(r * list.length))];

// ---------------------------------------------------------------------------
// Palettes
// ---------------------------------------------------------------------------

const SKY: Record<SceneWeather, [string, string]> = {
  clear: ["#123f7d", "#6aa7e6"],
  cloudy: ["#1a2735", "#52677c"],
  rain: ["#0b131d", "#2e4054"],
  snow: ["#1b2739", "#7890aa"],
  fog: ["#1c2836", "#71808f"],
};
const NIGHT_SKY: [string, string] = ["#030814", "#1a2c52"];

const GRADE: Record<SceneWeather, { tint: string; amount: number; dim: number }> = {
  clear: { tint: "#ffffff", amount: 0, dim: 1 },
  cloudy: { tint: "#3b4654", amount: 0.26, dim: 0.9 },
  rain: { tint: "#1c2633", amount: 0.38, dim: 0.85 },
  snow: { tint: "#3a4a63", amount: 0.14, dim: 0.97 },
  fog: { tint: "#56636f", amount: 0.32, dim: 0.95 },
};
const NIGHT_GRADE = { tint: "#08122b", amount: 0.58 };

const BASE = {
  grass: ["#5fa03a", "#6bad44", "#518c31", "#79b84d"],
  snow: ["#eef3f8", "#e1e8f1", "#ffffff", "#d5dfeb"],
  dirt: ["#7b5334", "#87603f", "#6b462a", "#93704c"],
  stone: ["#7c8087", "#898d93", "#6d7177", "#61656b"],
  bark: ["#5b3a2e", "#4b2f25", "#6a4536", "#3f2720"],
  blossom: ["#f9a8d4", "#f7b6da", "#f472b6", "#fbcfe8", "#ec9ac6"],
  blossomDeep: "#d9539a",
  rockLit: ["#5d6a7e", "#667388", "#566376"],
  rockShade: ["#323b4c", "#394355", "#2c3443"],
  snowLit: ["#f8fafc", "#eef3f9", "#ffffff"],
  snowShade: ["#c4d1e1", "#b8c7da", "#cdd9e7"],
  pine: ["#24452f", "#2b5238", "#1f3b29"],
  hill: ["#4f8f37", "#5a9b3f", "#47832f", "#63a547"],
};

// The character: an original pixel figure in a hoodie, sitting cross-legged
// and facing the viewer with a laptop on their lap. 16 x 18 cells.
const SITTER = [
  "     HHHHHH     ",
  "    HHHHHHHH    ",
  "    HHSSSSHH    ",
  "    HSSSSSSH    ",
  "    SESSSSES    ",
  "    SSSSSSSS    ",
  "     SSssSS     ",
  "      ssss      ",
  "    JJJJJJJJ    ",
  "   JJJJJJJJJJ   ",
  "  JJlLLLLLLlJJ  ",
  "  JJlLLLLLLlJJ  ",
  "  jJlLLgLLLlJj  ",
  "  jjlLLLLLLljj  ",
  "   SKKKKKKKKS   ",
  " PPPPPPPPPPPPPP ",
  "PPPpPPPPPPPPpPPP",
  "BBB          BBB",
];
const SITTER_COLORS: Record<string, string> = {
  H: "#2a1d17",
  S: "#c68a5e",
  s: "#a56e48",
  E: "#1a1a1a",
  J: "#2f7fa3",
  j: "#245f7a",
  l: "#5b6573",
  L: "#a3acb8",
  g: "#4ade80",
  K: "#374151",
  P: "#2e3b52",
  p: "#232d3f",
  B: "#e5e7eb",
};

// ---------------------------------------------------------------------------
// Isometric box rasteriser
// ---------------------------------------------------------------------------

type Face = "top" | "left" | "right";
type Shader = (i: number, j: number, k: number, face: Face) => RGB | null;
interface Iso {
  ox: number;
  oy: number;
  a: number; // half the width of a tile; a tile is 2a wide and a tall
  u: number; // screen pixel size
  width: number;
  height: number;
}

// Projects world (i, j, k) to the screen. k is up, in tiles.
const project = (iso: Iso, i: number, j: number, k: number) => ({
  x: iso.ox + (i - j) * iso.a,
  y: iso.oy + ((i + j) * iso.a) / 2 - k * iso.a,
});

// Fills the three visible faces of a box pixel by pixel by mapping each screen
// pixel back to world coordinates, so the textures stay crisp at any size.
function rasterBox(
  ctx: CanvasRenderingContext2D,
  iso: Iso,
  i0: number,
  j0: number,
  k0: number,
  ni: number,
  nj: number,
  nk: number,
  shade: Shader
) {
  const { a, u } = iso;
  const { x: cx, y: cy } = project(iso, i0, j0, k0 + nk);
  const x0 = Math.max(0, Math.floor((cx - nj * a) / u) * u);
  const x1 = Math.min(iso.width, cx + ni * a);
  const y0 = Math.max(0, Math.floor(cy / u) * u);
  const y1 = Math.min(iso.height, cy + ((ni + nj) * a) / 2 + nk * a);
  const split = cx + (ni - nj) * a;
  let last = "";
  for (let px = x0; px < x1; px += u) {
    const X = px + u / 2;
    for (let py = y0; py < y1; py += u) {
      const Y = py + u / 2;
      const su = (X - cx) / a;
      const sv = (Y - cy) / (a / 2);
      const fi = (su + sv) / 2;
      const fj = (sv - su) / 2;
      let color: RGB | null = null;
      if (fi >= 0 && fi < ni && fj >= 0 && fj < nj) {
        color = shade(i0 + fi, j0 + fj, k0 + nk, "top");
      } else if (X < split) {
        const s = (X - (cx - nj * a)) / a;
        const d = (Y - (cy + (nj * a) / 2 + (s * a) / 2)) / a;
        if (s >= 0 && s < ni && d >= 0 && d < nk) color = shade(i0 + s, j0 + nj, k0 + nk - d, "left");
      } else {
        const t = (cx + ni * a - X) / a;
        const d = (Y - (cy + (ni * a) / 2 + (t * a) / 2)) / a;
        if (t >= 0 && t < nj && d >= 0 && d < nk) color = shade(i0 + ni, j0 + t, k0 + nk - d, "right");
      }
      if (!color) continue;
      const style = css(color);
      if (style !== last) {
        ctx.fillStyle = style;
        last = style;
      }
      ctx.fillRect(px, py, u, u);
    }
  }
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
  grade: (c: RGB) => RGB;
  surfaceY: (x: number) => number;
  groundAt: (x: number) => number;
  sitter: { x: number; y: number };
  canopy: { x: number; y: number; w: number; h: number };
}

export function buildLandscape(width: number, height: number, dpr: number, scene: Scene): Landscape {
  const mobile = width < 768;
  const u = width >= 2000 ? 5 : width >= 1100 ? 4 : width >= 768 ? 3 : 2;
  const a = 16 * u;
  const snowy = scene.weather === "snow";
  const W = width;
  const H = height;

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

  const makeCanvas = () => {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(W * dpr));
    canvas.height = Math.max(1, Math.floor(H * dpr));
    const context = canvas.getContext("2d")!;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.imageSmoothingEnabled = false;
    return { canvas, ctx: context };
  };

  // ---- sky: stepped bands with dithered seams ----
  const back = makeCanvas();
  {
    const sky = back.ctx;
    const bands = 16;
    const bandH = Math.ceil(H / bands / u) * u;
    for (let b = 0; b < bands; b++) {
      sky.fillStyle = css(mix(skyTop, skyHorizon, Math.pow(b / (bands - 1), 1.3)));
      sky.fillRect(0, b * bandH, W, bandH);
      if (b > 0) {
        const y = b * bandH - u * 2;
        for (let x = 0, n = 0; x < W; x += u, n++) sky.fillRect(x, y + (n % 2) * u, u, u);
      }
    }
  }

  const land = makeCanvas();
  const ctx = land.ctx;

  // ---- snow-covered mountains ----
  const mountainBase = H * (mobile ? 0.8 : 0.86);
  type Peak = { x: number; h: number };
  const drawRange = (peaks: Peak[], hazeAmount: number, seed: number) => {
    const rockLit = graded(BASE.rockLit).map((c) => mix(c, haze, hazeAmount));
    const rockShade = graded(BASE.rockShade).map((c) => mix(c, haze, hazeAmount));
    const snowLit = graded(BASE.snowLit).map((c) => mix(c, haze, hazeAmount * 0.7));
    const snowShade = graded(BASE.snowShade).map((c) => mix(c, haze, hazeAmount * 0.8));
    for (let px = 0; px < W; px += u) {
      let top = Infinity;
      let ownerIdx = -1;
      peaks.forEach((p, idx) => {
        const hw = p.h * 1.35;
        const d = Math.abs(px - p.x);
        if (d > hw) return;
        const jag = (noise(px / (u * 2), seed, idx) - 0.5) * u * 3 + Math.sin(px * 0.031 + idx) * u * 2;
        const y = mountainBase - p.h * (1 - d / hw) + jag;
        if (y < top) {
          top = y;
          ownerIdx = idx;
        }
      });
      if (ownerIdx < 0) continue;
      const peak = peaks[ownerIdx];
      const topY = Math.floor(top / u) * u;
      // Light comes from the upper left; the ridge wanders a little.
      const ridge = peak.x + Math.sin(px * 0.02 + ownerIdx) * u * 3;
      const lit = px < ridge;
      const peakTop = mountainBase - peak.h;
      const snowLine =
        peakTop +
        peak.h * (snowy ? 0.75 : 0.5) +
        Math.sin(px * 0.045 + ownerIdx * 2) * u * 5 +
        (noise(px / u, 3, seed) - 0.5) * u * 6;
      for (let py = topY; py < mountainBase + u; py += u) {
        const r = noise(px / u, py / u, seed);
        const inSnow = py < snowLine ? r > 0.012 : r < Math.max(0, 0.28 - (py - snowLine) / (peak.h * 0.25));
        // Texture in 2x2 pixel texels, and brighter close to the ridge.
        const tex = noise(Math.floor(px / (u * 2)), Math.floor(py / (u * 2)), seed, inSnow ? 1 : 2);
        let color = inSnow ? pick(lit ? snowLit : snowShade, tex) : pick(lit ? rockLit : rockShade, tex);
        const nearRidge = Math.max(0, 1 - Math.abs(px - ridge) / (peak.h * 0.5));
        color = lit ? mix(color, [255, 255, 255], nearRidge * 0.12) : scale(color, 1 - nearRidge * 0.08);
        if (py === topY && lit) color = mix(color, [255, 255, 255], 0.25);
        ctx.fillStyle = css(color);
        ctx.fillRect(px, py, u, u);
      }
    }
  };
  drawRange(
    [
      { x: W * 0.3, h: H * 0.3 },
      { x: W * 0.52, h: H * 0.44 },
      { x: W * 0.7, h: H * 0.37 },
      { x: W * 0.88, h: H * 0.49 },
      { x: W * 1.06, h: H * 0.36 },
    ],
    0.5,
    21
  );
  // Haze between the ranges, dithered so it has no hard edge.
  for (let n = 0; n < 5; n++) {
    ctx.fillStyle = css(haze, 0.08 + n * 0.05);
    const y = mountainBase - H * 0.16 + n * u * 8;
    for (let x = (n % 2) * u; x < W; x += u * 2) ctx.fillRect(x, y, u, u * 8);
  }
  drawRange(
    [
      { x: W * 0.46, h: H * 0.24 },
      { x: W * 0.64, h: H * 0.33 },
      { x: W * 0.8, h: H * 0.27 },
      { x: W * 0.97, h: H * 0.31 },
    ],
    0.08,
    37
  );

  // Snowy pines at the foot of the mountains.
  {
    const pine = graded(BASE.pine).map((c) => mix(c, haze, 0.25));
    const snowTip = mix(grade(hex(BASE.snowLit[0])), haze, 0.2);
    for (let n = 0; n < 26; n++) {
      const x = Math.floor((W * (0.36 + (n / 26) * 0.7) + (noise(n, 5) - 0.5) * a) / u) * u;
      const size = Math.round(5 + noise(n, 6) * 5);
      const baseY = mountainBase + u * 2 - noise(n, 7) * u * 6;
      for (let tier = 0; tier < size; tier++) {
        const half = Math.ceil((tier + 2) / 2);
        const y = Math.floor((baseY - (size - tier) * u * 2) / u) * u;
        for (let dx = -half; dx <= half; dx++) {
          const tip = tier % 3 === 0 && Math.abs(dx) <= half - 1;
          ctx.fillStyle = css(tip ? snowTip : pick(pine, noise(n, tier, dx)));
          ctx.fillRect(x + dx * u, y, u, u * 2);
        }
      }
    }
  }

  // ---- the empty hill on the right ----
  const hillTop: number[] = [];
  {
    const shades = graded(snowy ? BASE.snow : BASE.hill);
    const rim = mix(shades[3], [255, 255, 255], snowy ? 0.1 : 0.18);
    const peakX = W * (mobile ? 0.85 : 0.78);
    for (let px = 0, c = 0; px < W; px += u, c++) {
      const t = (px - peakX) / (W * 0.3);
      const y = H * (mobile ? 0.9 : 0.86) - H * 0.12 * Math.exp(-t * t) - Math.sin(px * 0.004) * H * 0.012;
      const top = Math.floor(y / (u * 2)) * u * 2;
      hillTop[c] = top;
      for (let py = top; py < H; py += u) {
        const depthT = (py - top) / (H - top + 1);
        let color = pick(shades, noise(px / u, py / u, 61));
        if (py < top + u * 2) color = rim;
        else color = scale(color, 1 - depthT * (noise(px / u, py / u, 62) < 0.5 ? 0.35 : 0.28));
        ctx.fillStyle = css(color);
        ctx.fillRect(px, py, u, u);
      }
    }
  }

  // ---- the isometric slab of ground on the left ----
  const N = Math.max(5, Math.min(8, Math.floor(((mobile ? 0.96 : 0.62) * W) / (2 * a))));
  // The character sits a little in front of the trunk, still under the crown,
  // in the open band below the hero buttons; on wide screens the tree stands in
  // the margin left of the page content (max 1120px wide).
  const seatForward = 1.2; // tiles in front of the trunk
  const crownHalf = a * 3.2;
  const gutter = (W - Math.min(1120, W - 80)) / 2;
  const treeX = mobile ? W * 0.32 : Math.max(crownHalf, gutter - a * 0.9);
  const seatY = mobile ? H * 0.93 : Math.min(H - 6 * u, Math.max(H * 0.885, 735));
  const treeBaseY = seatY - seatForward * a;
  // Tree position on the slab (in tiles), toward the front corner.
  const treeI = N - 2.25;
  const treeJ = N - 2.25;
  const oy = treeBaseY - (treeI + treeJ + 0.5) * (a / 2);
  const ox = treeX;
  const iso: Iso = { ox, oy, a, u, width: W, height: H };
  const depth = Math.ceil((H - (oy + (N * a) / 2)) / a) + 1;

  const grass = graded(snowy ? BASE.snow : BASE.grass);
  const dirt = graded(BASE.dirt);
  const stone = graded(BASE.stone);
  const petal = graded(BASE.blossom);
  const groundShader: Shader = (i, j, k, face) => {
    if (face === "top") {
      const ti = Math.floor(i);
      const tj = Math.floor(j);
      const tx = Math.floor(frac(i) * 8);
      const ty = Math.floor(frac(j) * 8);
      let color = pick(grass, noise(ti, tj, tx, ty, 1));
      // Fallen petals, thicker under the tree.
      const dist = Math.hypot(i - treeI - 0.5, j - treeJ - 0.5);
      if (noise(ti, tj, tx, ty, 2) < 0.3 * Math.exp(-dist / 1.7)) color = pick(petal, noise(ti, tj, tx, ty, 3));
      // A faint seam between blocks.
      if (tx === 0 || ty === 0) color = scale(color, 0.93);
      return color;
    }
    const along = face === "left" ? i : j;
    const down = -k; // 0 at the surface
    const layer = Math.floor(down);
    const tx = Math.floor(frac(along) * 8);
    const ty = Math.floor(frac(down) * 8);
    const col = Math.floor(along);
    const drip = noise(col, tx, face === "left" ? 4 : 5);
    let color: RGB;
    if (layer === 0 && (ty < 2 || (ty === 2 && drip < 0.6) || (ty === 3 && drip < 0.2))) color = pick(grass, noise(col, tx, ty, 6));
    else if (layer >= 2) color = pick(stone, noise(col, layer, tx, ty, 7));
    else color = pick(dirt, noise(col, layer, tx, ty, 8));
    if (tx === 0) color = scale(color, 0.94);
    return scale(color, (face === "left" ? 0.86 : 0.68) * Math.pow(0.94, Math.max(0, layer)));
  };
  rasterBox(ctx, iso, 0, 0, -depth, N, N, depth, groundShader);

  // ---- the cherry blossom tree, built from half-size voxels ----
  type Voxel = { I: number; J: number; K: number; kind: "bark" | "leaf" };
  const voxels: Voxel[] = [];
  const TI = Math.round(treeI * 2);
  const TJ = Math.round(treeJ * 2);
  const trunkTop = 6;
  for (let K = 0; K <= trunkTop; K++) voxels.push({ I: TI, J: TJ, K, kind: "bark" });
  // Branches reaching into the crown.
  voxels.push({ I: TI + 1, J: TJ, K: 5, kind: "bark" }, { I: TI + 2, J: TJ, K: 6, kind: "bark" });
  voxels.push({ I: TI, J: TJ + 1, K: 5, kind: "bark" }, { I: TI - 1, J: TJ + 2, K: 6, kind: "bark" });
  voxels.push({ I: TI - 1, J: TJ - 1, K: 6, kind: "bark" });
  const lobes = [
    { i: TI + 0.5, j: TJ - 0.5, k: 9.5, r: 4.4, rz: 3 },
    { i: TI + 3.2, j: TJ + 0.5, k: 8, r: 2.8, rz: 2.2 },
    { i: TI - 1, j: TJ + 3.2, k: 8.2, r: 2.7, rz: 2.1 },
    { i: TI - 2.5, j: TJ - 2, k: 9, r: 2.4, rz: 2 },
  ];
  const leafSet = new Set<string>();
  for (const lobe of lobes) {
    const R = Math.ceil(lobe.r);
    const RZ = Math.ceil(lobe.rz);
    for (let I = Math.floor(lobe.i) - R; I <= Math.ceil(lobe.i) + R; I++) {
      for (let J = Math.floor(lobe.j) - R; J <= Math.ceil(lobe.j) + R; J++) {
        for (let K = Math.floor(lobe.k) - RZ; K <= Math.ceil(lobe.k) + RZ; K++) {
          const d = ((I - lobe.i) / lobe.r) ** 2 + ((J - lobe.j) / lobe.r) ** 2 + ((K - lobe.k) / lobe.rz) ** 2;
          if (d < 1 - noise(I, J, K, 31) * 0.3 && K > trunkTop - 1) leafSet.add(`${I},${J},${K}`);
        }
      }
    }
  }
  for (const key of leafSet) {
    const [I, J, K] = key.split(",").map(Number);
    voxels.push({ I, J, K, kind: "leaf" });
  }
  voxels.sort((p, q) => p.I + p.J + p.K - (q.I + q.J + q.K) || p.K - q.K);

  const bark = graded(BASE.bark);
  const blossom = graded(BASE.blossom);
  const blossomDeep = grade(hex(BASE.blossomDeep));
  const snowCap = grade(hex(BASE.snowLit[0]));
  for (const v of voxels) {
    const exposedTop = v.kind === "leaf" && !leafSet.has(`${v.I},${v.J},${v.K + 1}`);
    const shader: Shader = (i, j, k, face) => {
      const tx = Math.floor(frac((face === "right" ? j : i) * 2) * 6);
      const ty = Math.floor(frac((face === "top" ? j : k) * 2) * 6);
      const r = noise(v.I, v.J, v.K, tx, ty, face === "top" ? 1 : face === "left" ? 2 : 3);
      let color: RGB;
      if (v.kind === "bark") {
        color = pick(bark, r);
        if (tx % 3 === 0) color = scale(color, 0.85); // vertical grain
      } else {
        color = r < 0.12 ? blossomDeep : pick(blossom, noise(v.I, v.J, v.K, tx, ty, 9));
        if (face === "top" && exposedTop) {
          color = mix(color, [255, 240, 248], 0.25);
          if (snowy && r > 0.3) color = snowCap;
        }
      }
      return scale(color, face === "top" ? 1 : face === "left" ? 0.86 : 0.7);
    };
    rasterBox(ctx, iso, v.I / 2, v.J / 2, v.K / 2, 0.5, 0.5, 0.5, shader);
  }

  // Where the character sits: on the ground just in front of the trunk.
  const seat = project(iso, TI / 2 + 0.25 + seatForward, TJ / 2 + 0.25 + seatForward, 0);
  const crownCenter = project(iso, lobes[0].i / 2, lobes[0].j / 2, lobes[0].k / 2);

  // Ground height for rain and snow: the slab top, else the hill.
  const slabSurface = (x: number) => {
    if (x < ox - N * a || x > ox + N * a) return null;
    const front = x <= ox ? oy + (N * a) / 2 + (x - (ox - N * a)) / 2 : oy + N * a - (x - ox) / 2;
    const backEdge = x <= ox ? oy + (N * a) / 2 - (x - (ox - N * a)) / 2 : oy + (x - ox) / 2;
    return { front, back: backEdge };
  };
  const hillAt = (x: number) => hillTop[Math.max(0, Math.min(hillTop.length - 1, Math.floor(x / u)))] ?? H;
  const groundAt = (x: number) => slabSurface(x)?.front ?? hillAt(x);
  const surfaceY = (x: number) => {
    const slab = slabSurface(x);
    if (slab) return slab.back + (slab.front - slab.back) * (0.35 + 0.6 * noise(x, 71));
    return hillAt(x);
  };

  return {
    width,
    height,
    unit: u,
    scene,
    back: back.canvas,
    land: land.canvas,
    grade,
    surfaceY,
    groundAt,
    sitter: { x: seat.x, y: seat.y },
    canopy: { x: crownCenter.x, y: crownCenter.y, w: a * 4.4, h: a * 2.2 },
  };
}

// ---------------------------------------------------------------------------
// Animated parts, drawn every frame from the wall clock
// ---------------------------------------------------------------------------

export function drawSitter(ctx: CanvasRenderingContext2D, scape: Landscape, clock: number, calm: boolean) {
  const { unit: u, grade, scene } = scape;
  const cols = SITTER[0].length;
  const x0 = Math.round((scape.sitter.x - (cols * u) / 2) / u) * u;
  const y0 = Math.round((scape.sitter.y - SITTER.length * u) / u) * u;

  const blink = !calm && clock % 4200 < 150;
  const typing = calm ? 0 : Math.floor(clock / 170) % 2;
  const logoPulse = calm ? 1 : 0.75 + 0.25 * Math.sin(clock * 0.004);

  // Soft shadow on the ground.
  ctx.fillStyle = "rgba(0,0,0,0.18)";
  ctx.fillRect(x0 - u, y0 + SITTER.length * u - u, (cols + 2) * u, u * 2);

  for (let row = 0; row < SITTER.length; row++) {
    const line = SITTER[row];
    for (let col = 0; col < line.length; col++) {
      let key = line[col];
      if (key === " ") continue;
      if (key === "E" && blink) key = "s";
      let color = grade(hex(SITTER_COLORS[key]));
      if (key === "g") color = mix(hex("#14532d"), hex("#4ade80"), logoPulse);
      let y = y0 + row * u;
      // Hands take turns tapping the keyboard.
      if (row === 14 && key === "S" && ((col === 3 && typing === 0) || (col === 12 && typing === 1))) y -= u;
      ctx.fillStyle = css(color);
      ctx.fillRect(x0 + col * u, y, u, u);
    }
  }

  // Screen light on the face, stronger at night.
  const glow = (scene.night ? 0.24 : 0.08) * (calm ? 1 : 0.85 + 0.15 * Math.sin(clock * 0.006));
  ctx.fillStyle = `rgba(125, 211, 252, ${glow})`;
  ctx.fillRect(x0 + 4 * u, y0 + 2 * u, 8 * u, 6 * u);
}

export function drawAmbientLife(ctx: CanvasRenderingContext2D, scape: Landscape, clock: number, calm: boolean) {
  if (calm) return;
  const { unit: u, scene, canopy } = scape;
  const t = clock * 0.001;

  // Cherry petals drifting down from the crown, each on its own loop.
  const petals = scene.weather === "rain" ? 4 : scene.weather === "snow" ? 3 : 12;
  const petalColors = BASE.blossom.map((c) => scape.grade(hex(c)));
  for (let k = 0; k < petals; k++) {
    const period = 8000 + noise(k, 1) * 6000;
    const p = ((clock + noise(k, 2) * period) % period) / period;
    const startX = canopy.x + (noise(k, 3) - 0.5) * canopy.w * 1.6;
    const startY = canopy.y + (noise(k, 4) - 0.2) * canopy.h;
    const x = startX + p * canopy.w * 0.9 + Math.sin(p * 9 + k) * u * 6;
    const floor = scape.groundAt(x) - u * 2;
    const y = startY + p * Math.max(0, floor - startY);
    const alpha = p > 0.88 ? (1 - p) / 0.12 : 1;
    ctx.fillStyle = css(petalColors[k % petalColors.length], alpha);
    const flip = Math.floor(clock / 260 + k) % 2 === 0;
    ctx.fillRect(Math.round(x / u) * u, Math.round(y / u) * u, flip ? u * 2 : u, flip ? u : u * 2);
  }

  if (scene.night && (scene.weather === "clear" || scene.weather === "cloudy")) {
    // Fireflies around the tree.
    for (let k = 0; k < 8; k++) {
      const x = canopy.x + Math.sin(t * (0.21 + k * 0.03) + k * 1.9) * canopy.w * 0.9;
      const y = scape.sitter.y - canopy.h * 0.6 + Math.sin(t * (0.33 + k * 0.05) + k * 2.7) * canopy.h * 0.5;
      const pulse = 0.5 + 0.5 * Math.sin(t * (1.3 + k * 0.2) + k);
      ctx.fillStyle = `rgba(217, 249, 157, ${0.25 + pulse * 0.65})`;
      ctx.fillRect(Math.round(x), Math.round(y), u, u);
      ctx.fillStyle = `rgba(217, 249, 157, ${pulse * 0.18})`;
      ctx.fillRect(Math.round(x) - u, Math.round(y) - u, u * 3, u * 3);
    }
  }
}
