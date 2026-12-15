// Pixel scenery behind every page, seen from the side: a wide meadow running
// to a low horizon, snow-covered mountains across the whole view, and on the
// left a cherry blossom tree with a character leaning on it, laptop on their
// lap, looking out at the mountains.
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

// Small deterministic hash: the same pixel always gets the same colour.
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
const pick = (list: RGB[], r: number) => list[Math.min(list.length - 1, Math.max(0, Math.floor(r * list.length)))];

// ---------------------------------------------------------------------------
// Palettes
// ---------------------------------------------------------------------------

const SKY: Record<SceneWeather, [string, string]> = {
  clear: ["#123f7d", "#7db4ea"],
  cloudy: ["#1a2735", "#566b80"],
  rain: ["#0b131d", "#304256"],
  snow: ["#1b2739", "#7a92ac"],
  fog: ["#1c2836", "#74838f"],
};
const NIGHT_SKY: [string, string] = ["#030814", "#1b2d54"];

const GRADE: Record<SceneWeather, { tint: string; amount: number; dim: number }> = {
  clear: { tint: "#ffffff", amount: 0, dim: 1 },
  cloudy: { tint: "#3b4654", amount: 0.26, dim: 0.9 },
  rain: { tint: "#1c2633", amount: 0.38, dim: 0.85 },
  snow: { tint: "#3a4a63", amount: 0.14, dim: 0.97 },
  fog: { tint: "#56636f", amount: 0.32, dim: 0.95 },
};
const NIGHT_GRADE = { tint: "#08122b", amount: 0.58 };

const BASE = {
  meadow: ["#5c9c39", "#62a23d", "#57953a", "#68a842"],
  snow: ["#eef3f8", "#e1e8f1", "#ffffff", "#d5dfeb"],
  bark: ["#6b4a3c", "#5a3d31", "#4a3128", "#3a2620"],
  blossom: ["#b83d7a", "#d9539a", "#ec7fb8", "#f7a8d0", "#fcd3e6"],
  rockLit: ["#5d6a7e", "#667388", "#566376"],
  rockShade: ["#323b4c", "#394355", "#2c3443"],
  snowLit: ["#f8fafc", "#eef3f9", "#ffffff"],
  snowShade: ["#c4d1e1", "#b8c7da", "#cdd9e7"],
  pine: ["#24452f", "#2b5238", "#1f3b29"],
  flowers: ["#ffffff", "#f2c94c", "#f7a8d0", "#d94b3d", "#a5b4fc"],
};

// The character in side profile: an original pixel figure in a hoodie, back
// against the tree, legs stretched out and a laptop on their lap, facing
// right toward the mountains. 16 x 14 cells.
const SITTER = [
  " HHHHH          ",
  "HHHHHHH         ",
  "HHHHSSH         ",
  "HHHsSES         ",
  "HHHsSSSS        ",
  " HHsSSS         ",
  "jj sSs      G   ",
  "jJJJJJ      Gl  ",
  "JJJJJJJJ    Gl  ",
  "JJJJJJJjj   Gl  ",
  "JJJJJJJjjSS Gl  ",
  " JJJJJjLLLLLLLLK",
  " PPPPPPPPPPPPPPK",
  " PpppppppppppppK",
];
const SITTER_COLORS: Record<string, string> = {
  H: "#2a1d17",
  S: "#c68a5e",
  s: "#a56e48",
  E: "#1a1a1a",
  J: "#2f7fa3",
  j: "#245f7a",
  P: "#2e3b52",
  p: "#232d3f",
  K: "#e5e7eb",
  L: "#9aa3ad",
  l: "#4b5563",
  G: "#7dd3fc",
};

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
  sitter: { x: number; y: number; px: number };
  canopy: { x: number; y: number; w: number; h: number };
}

export function buildLandscape(width: number, height: number, dpr: number, scene: Scene): Landscape {
  const W = width;
  const H = height;
  const mobile = W < 768;
  const u = W >= 2000 ? 5 : W >= 1100 ? 4 : W >= 768 ? 3 : 2;
  const snowy = scene.weather === "snow";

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
  let lastStyle = "";
  const plot = (x: number, y: number, color: RGB, w = u, h = u) => {
    const style = css(color);
    if (style !== lastStyle) {
      ctx.fillStyle = style;
      lastStyle = style;
    }
    ctx.fillRect(x, y, w, h);
  };

  // Low horizon: the meadow is a thin, wide band, so the mountains fill the view.
  const horizonY = Math.floor((H * (mobile ? 0.8 : 0.77)) / u) * u;

  // ---- snow-covered mountains across the whole view ----
  type Peak = { x: number; h: number };
  const drawRange = (peaks: Peak[], hazeAmount: number, seed: number, base: number) => {
    const rockLit = graded(BASE.rockLit).map((c) => mix(c, haze, hazeAmount));
    const rockShade = graded(BASE.rockShade).map((c) => mix(c, haze, hazeAmount));
    const snowLit = graded(BASE.snowLit).map((c) => mix(c, haze, hazeAmount * 0.7));
    const snowShade = graded(BASE.snowShade).map((c) => mix(c, haze, hazeAmount * 0.8));
    for (let px = 0; px < W; px += u) {
      let top = Infinity;
      let ownerIdx = -1;
      peaks.forEach((p, idx) => {
        const hw = p.h * 1.4;
        const d = Math.abs(px - p.x);
        if (d > hw) return;
        const jag = (noise(px / (u * 2), seed, idx) - 0.5) * u * 3 + Math.sin(px * 0.031 + idx) * u * 2;
        const y = base - p.h * (1 - d / hw) + jag;
        if (y < top) {
          top = y;
          ownerIdx = idx;
        }
      });
      if (ownerIdx < 0) continue;
      const peak = peaks[ownerIdx];
      const topY = Math.floor(top / u) * u;
      // Light comes from the sun on the upper right; the ridge wanders a little.
      const ridge = peak.x + Math.sin(px * 0.02 + ownerIdx) * u * 3;
      const lit = px > ridge;
      const peakTop = base - peak.h;
      const snowLine =
        peakTop +
        peak.h * (snowy ? 0.78 : 0.52) +
        Math.sin(px * 0.045 + ownerIdx * 2) * u * 5 +
        (noise(px / u, 3, seed) - 0.5) * u * 6;
      for (let py = topY; py < base + u; py += u) {
        const r = noise(px / u, py / u, seed);
        const inSnow = py < snowLine ? r > 0.012 : r < Math.max(0, 0.28 - (py - snowLine) / (peak.h * 0.25));
        const tex = noise(Math.floor(px / (u * 2)), Math.floor(py / (u * 2)), seed, inSnow ? 1 : 2);
        let color = inSnow ? pick(lit ? snowLit : snowShade, tex) : pick(lit ? rockLit : rockShade, tex);
        const nearRidge = Math.max(0, 1 - Math.abs(px - ridge) / (peak.h * 0.5));
        color = lit ? mix(color, [255, 255, 255], nearRidge * 0.12) : scale(color, 1 - nearRidge * 0.08);
        if (py === topY && lit) color = mix(color, [255, 255, 255], 0.25);
        plot(px, py, color);
      }
    }
  };
  const tall = mobile ? 0.34 : 0.5;
  drawRange(
    [
      { x: W * 0.12, h: H * tall * 0.62 },
      { x: W * 0.34, h: H * tall * 0.84 },
      { x: W * 0.56, h: H * tall * 0.74 },
      { x: W * 0.76, h: H * tall },
      { x: W * 0.98, h: H * tall * 0.8 },
    ],
    0.48,
    21,
    horizonY
  );
  // Haze between the ranges, dithered so it has no hard edge.
  for (let n = 0; n < 5; n++) {
    ctx.fillStyle = css(haze, 0.08 + n * 0.05);
    lastStyle = "";
    const y = horizonY - H * 0.15 + n * u * 7;
    for (let x = (n % 2) * u; x < W; x += u * 2) ctx.fillRect(x, y, u, u * 7);
  }
  drawRange(
    [
      { x: W * 0.24, h: H * tall * 0.46 },
      { x: W * 0.46, h: H * tall * 0.6 },
      { x: W * 0.66, h: H * tall * 0.5 },
      { x: W * 0.88, h: H * tall * 0.64 },
    ],
    0.1,
    37,
    horizonY + u
  );

  // Low, hazy foothills along the horizon, topped with a line of pines.
  {
    const hills = graded(snowy ? BASE.snow : BASE.meadow).map((c) => mix(scale(c, 0.85), haze, 0.45));
    const pine = graded(BASE.pine).map((c) => mix(c, haze, 0.4));
    const snowTip = mix(grade(hex(BASE.snowLit[0])), haze, 0.3);
    const hillTop: number[] = [];
    for (let px = 0, c = 0; px < W; px += u, c++) {
      const rise = H * 0.03 * (0.55 + 0.45 * Math.sin(px * 0.0045 + 1.3)) + H * 0.012 * Math.sin(px * 0.013);
      const top = Math.floor((horizonY - Math.max(u, rise)) / u) * u;
      hillTop[c] = top;
      for (let py = top; py < horizonY; py += u) plot(px, py, pick(hills, noise(px / (u * 2), py / (u * 2), 41)));
    }
    for (let px = 0, c = 0; px < W; px += u * 3, c += 3) {
      if (noise(c, 42) < 0.45) continue;
      const size = Math.round(2 + noise(c, 43) * 4);
      const baseTop = hillTop[c] + u;
      for (let tier = 0; tier < size; tier++) {
        const half = Math.ceil((tier + 1) / 2);
        const y = baseTop - (size - tier) * u;
        for (let dx = -half; dx <= half; dx++) {
          const tip = snowy && tier % 2 === 0 && Math.abs(dx) < half;
          plot(px + dx * u, y, tip ? snowTip : pick(pine, noise(c, tier, dx)));
        }
      }
    }
  }

  // ---- the meadow, stretching to the horizon ----
  const meadow = graded(snowy ? BASE.snow : BASE.meadow);
  const meadowRows: number[] = [];
  for (let py = horizonY; py < H; py += u) {
    const t = (py - horizonY) / Math.max(1, H - horizonY);
    meadowRows.push(py);
    // Texels grow toward the viewer, and the far meadow fades into the haze.
    const texel = u * (t < 0.2 ? 1 : t < 0.55 ? 2 : 3);
    const fade = Math.pow(1 - t, 2) * 0.5;
    for (let px = 0; px < W; px += u) {
      let color = pick(meadow, noise(Math.floor(px / texel), Math.floor(py / texel), 61));
      // Broad, soft patches of lighter and darker grass.
      const patch = Math.sin(px * 0.006 + Math.sin(py * 0.02) * 2) * Math.sin(py * 0.035 + px * 0.002);
      color = scale(color, 1 + patch * 0.05);
      color = scale(mix(color, haze, fade), 1 - t * 0.12);
      if (py === horizonY) color = mix(color, [255, 255, 255], 0.12);
      plot(px, py, color);
    }
  }

  // ---- the tree's place ----
  const gutter = (W - Math.min(1120, W - 80)) / 2;
  const R = Math.round((H * (mobile ? 0.12 : 0.16)) / u); // crown radius in pixels-of-u
  const treeX = Math.floor((mobile ? W * 0.16 : Math.max(W * 0.07, gutter - 60)) / u) * u;
  const seatY = Math.floor((mobile ? H * 0.93 : Math.min(H - 6 * u, Math.max(H * 0.885, 735))) / u) * u;
  const baseY = seatY + 2 * u;

  // Fallen petals and the tree's shadow on the grass around its foot.
  {
    const petals = graded(BASE.blossom.slice(2));
    const rx = R * u * 1.7;
    const ry = R * u * 0.22;
    for (let py = baseY - ry; py < baseY + ry; py += u) {
      for (let px = treeX - rx; px < treeX + rx * 1.3; px += u) {
        const d = ((px - treeX - rx * 0.15) / rx) ** 2 + ((py - baseY) / ry) ** 2;
        if (d > 1) continue;
        const r = noise(px / u, py / u, 81);
        if (d < 0.7 && (px / u + py / u) % 2 === 0) {
          ctx.fillStyle = "rgba(0,0,0,0.16)";
          lastStyle = "";
          ctx.fillRect(Math.floor(px / u) * u, Math.floor(py / u) * u, u, u);
        }
        if (r < 0.22 * (1 - d)) plot(Math.floor(px / u) * u, Math.floor(py / u) * u, pick(petals, noise(px, py, 82)));
      }
    }
  }

  // Wildflowers and tufts across the meadow, bigger toward the viewer.
  if (!snowy) {
    const flowers = graded(BASE.flowers);
    const tuft = grade(hex(BASE.meadow[3]));
    const stem = grade(hex(BASE.meadow[2]));
    const count = Math.round(W / (u * 6));
    for (let n = 0; n < count; n++) {
      const t = Math.pow(noise(n, 91), 0.7);
      const py = Math.floor((horizonY + u * 3 + t * (H - horizonY - u * 3)) / u) * u;
      const px = Math.floor((noise(n, 92) * W) / u) * u;
      if (Math.abs(px - treeX) < R * u * 0.9 && Math.abs(py - baseY) < u * 8) continue;
      const fade = Math.pow(1 - t, 2) * 0.5;
      const size = t < 0.35 ? 1 : t < 0.7 ? 2 : 3;
      if (noise(n, 93) < 0.45) {
        const c = mix(pick(flowers, noise(n, 94)), haze, fade);
        if (size === 1) plot(px, py, c);
        else {
          plot(px, py - (size - 1) * u, mix(stem, haze, fade), u, (size - 1) * u);
          plot(px - u, py - size * u, c, u * 3, u);
          plot(px, py - (size + 1) * u, c);
          if (size === 3) plot(px, py - size * u, mix(c, [255, 240, 160], 0.5));
        }
      } else if (size > 1) {
        const c = mix(tuft, haze, fade);
        plot(px - u, py - u, c, u, u);
        plot(px, py - size * u, c, u, size * u);
        plot(px + u, py - (size - 1) * u, c, u, (size - 1) * u);
      }
    }
  }

  // ---- the cherry blossom tree ----
  const bark = graded(BASE.bark);
  const trunkH = Math.round((H * (mobile ? 0.22 : 0.27)) / u);
  const gx0 = Math.floor(treeX / u);
  const gy0 = Math.floor(baseY / u);
  const trunkCenter = (row: number) => {
    const t = row / trunkH;
    return gx0 + Math.round(Math.sin(t * 2.4) * 3 - t * 5);
  };
  const trunkHalf = (row: number) => {
    const t = row / trunkH;
    return Math.round(5 - 2.5 * t + Math.max(0, 3 - row));
  };
  for (let row = 0; row <= trunkH; row++) {
    const cx = trunkCenter(row);
    const w = trunkHalf(row);
    for (let c = -w; c <= w; c++) {
      // Lit from the right; vertical grain.
      const side = c / w;
      let shade = side > 0.45 ? 0 : side > -0.2 ? 1 : side > -0.7 ? 2 : 3;
      if (noise(cx + c, Math.floor(row / 3), 71) < 0.18) shade = Math.min(3, shade + 1);
      plot((cx + c) * u, (gy0 - row) * u, bark[shade]);
    }
  }
  const topX = trunkCenter(trunkH);
  const topY = gy0 - trunkH;

  // Branches reaching into the crown.
  const branch = (fromRow: number, toX: number, toY: number, thick: number) => {
    const sx = trunkCenter(fromRow);
    const sy = gy0 - fromRow;
    const steps = Math.max(Math.abs(toX - sx), Math.abs(toY - sy));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const x = Math.round(sx + (toX - sx) * t);
      const y = Math.round(sy + (toY - sy) * t);
      const w = Math.max(1, Math.round(thick * (1 - t * 0.6)));
      for (let k = 0; k < w; k++) plot(x * u, (y + k) * u, bark[k === 0 ? 1 : 2]);
    }
  };
  const blobs = [
    { x: -0.75, y: 0.15, r: 0.62, z: 0.1 },
    { x: 0.15, y: -0.3, r: 0.85, z: 0 },
    { x: 1.05, y: 0.02, r: 0.74, z: 0.15 },
    { x: 1.95, y: 0.4, r: 0.56, z: 0.2 },
    { x: -1.35, y: 0.5, r: 0.42, z: 0.05 },
    { x: 0.55, y: 0.5, r: 0.58, z: 0.3 },
  ].map((b) => ({ x: topX + b.x * R, y: topY + b.y * R, r: b.r * R, z: b.z }));
  branch(Math.round(trunkH * 0.72), Math.round(blobs[3].x), Math.round(blobs[3].y), 3);
  branch(Math.round(trunkH * 0.8), Math.round(blobs[4].x), Math.round(blobs[4].y), 3);
  branch(trunkH, Math.round(blobs[0].x), Math.round(blobs[0].y), 3);
  branch(trunkH, Math.round(blobs[2].x), Math.round(blobs[2].y), 3);

  // Crown: overlapping lumps of blossom, each shaded like a sphere lit from
  // the upper right, with ragged edges and darker gaps.
  {
    const blossom = graded(BASE.blossom);
    const snowCap = grade(hex(BASE.snowLit[0]));
    const L = [0.5, -0.62, 0.6];
    const minX = Math.floor(Math.min(...blobs.map((b) => b.x - b.r))) - 2;
    const maxX = Math.ceil(Math.max(...blobs.map((b) => b.x + b.r))) + 2;
    const minY = Math.floor(Math.min(...blobs.map((b) => b.y - b.r))) - 2;
    const maxY = Math.ceil(Math.max(...blobs.map((b) => b.y + b.r))) + 2;
    for (let gy = minY; gy <= maxY; gy++) {
      for (let gx = minX; gx <= maxX; gx++) {
        let best = -Infinity;
        let lambert = 0;
        let rim = 0;
        for (const b of blobs) {
          const dx = gx - b.x;
          const dy = gy - b.y;
          const d = Math.hypot(dx, dy);
          const edge = b.r * (0.88 + 0.16 * noise(Math.floor(gx / 2), Math.floor(gy / 2), 51));
          if (d >= edge) continue;
          const nx = dx / b.r;
          const ny = dy / b.r;
          const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
          const z = nz + b.z;
          if (z > best) {
            best = z;
            lambert = nx * L[0] + ny * L[1] + nz * L[2];
            rim = d / edge;
          }
        }
        if (best === -Infinity) continue;
        const r = noise(gx, gy, 52);
        let level = lambert + (r - 0.5) * 0.25;
        if (rim > 0.9 && lambert < 0.4) level -= 0.25;
        let color = level < 0.05 ? blossom[0] : level < 0.35 ? blossom[1] : level < 0.6 ? blossom[2] : level < 0.85 ? blossom[3] : blossom[4];
        if (r < 0.04) color = blossom[0];
        if (r > 0.985) color = mix(blossom[4], [255, 255, 255], 0.5);
        if (snowy && level > 0.62) color = snowCap;
        plot(gx * u, gy * u, color);
      }
    }
    // A few blossoms hanging below the crown.
    for (let n = 0; n < 26; n++) {
      const b = blobs[n % blobs.length];
      const ang = Math.PI * (0.15 + noise(n, 53) * 0.7);
      const x = Math.round(b.x + Math.cos(ang) * b.r * 0.9);
      const y = Math.round(b.y + Math.sin(ang) * b.r * 0.95);
      const len = 1 + Math.floor(noise(n, 54) * 3);
      for (let k = 0; k < len; k++) plot(x * u, (y + k) * u, blossom[1 + (k % 2)]);
    }
  }

  // ---- the character's place: back against the trunk, facing right ----
  const seatRow = 6;
  const trunkRight = (trunkCenter(seatRow) + trunkHalf(seatRow) + 1) * u;
  const p = Math.round(u * 1.5);
  const crown = blobs[1];

  return {
    width,
    height,
    unit: u,
    scene,
    back: back.canvas,
    land: land.canvas,
    grade,
    // Rain and snow land somewhere on the meadow.
    surfaceY: (x: number) => horizonY + (H - horizonY) * (0.15 + 0.85 * noise(x, 71)),
    groundAt: () => baseY,
    sitter: { x: trunkRight - p, y: seatY, px: p },
    canopy: { x: crown.x * u, y: crown.y * u, w: R * u * 2.4, h: R * u * 1.2 },
  };
}

// ---------------------------------------------------------------------------
// Animated parts, drawn every frame from the wall clock
// ---------------------------------------------------------------------------

export function drawSitter(ctx: CanvasRenderingContext2D, scape: Landscape, clock: number, calm: boolean) {
  const { grade, scene } = scape;
  const p = scape.sitter.px;
  const x0 = Math.round(scape.sitter.x);
  const y0 = Math.round(scape.sitter.y - SITTER.length * p);

  const blink = !calm && clock % 4200 < 150;
  const typing = calm ? 0 : Math.floor(clock / 170) % 2;
  const codeTick = calm ? 0 : Math.floor(clock / 320);

  // Shadow on the grass.
  ctx.fillStyle = "rgba(0,0,0,0.18)";
  ctx.fillRect(x0, y0 + SITTER.length * p - Math.round(p / 2), SITTER[0].length * p, p);

  for (let row = 0; row < SITTER.length; row++) {
    const line = SITTER[row];
    for (let col = 0; col < line.length; col++) {
      let key = line[col];
      if (key === " ") continue;
      if (key === "E" && blink) key = "S";
      let color = grade(hex(SITTER_COLORS[key]));
      if (key === "G") {
        // The screen faces the character and glows, more so at night.
        const lit = noise(row, codeTick, 3) < 0.5;
        color = hex(lit ? "#e0f2fe" : "#7dd3fc");
        if (!scene.night) color = mix(color, grade(color), 0.5);
      }
      let y = y0 + row * p;
      // Hands take turns tapping the keyboard.
      if (row === 10 && key === "S" && ((col === 9 && typing === 0) || (col === 10 && typing === 1))) y -= p;
      ctx.fillStyle = css(color);
      ctx.fillRect(x0 + col * p, y, p, p);
    }
  }

  // Screen light on the face and hands, stronger at night.
  const glow = (scene.night ? 0.22 : 0.07) * (calm ? 1 : 0.85 + 0.15 * Math.sin(clock * 0.006));
  ctx.fillStyle = `rgba(125, 211, 252, ${glow})`;
  ctx.fillRect(x0 + 4 * p, y0 + 2 * p, 8 * p, 9 * p);
}

export function drawAmbientLife(ctx: CanvasRenderingContext2D, scape: Landscape, clock: number, calm: boolean) {
  if (calm) return;
  const { unit: u, scene, canopy } = scape;
  const t = clock * 0.001;

  // Cherry petals drifting down from the crown and away on the breeze.
  const petals = scene.weather === "rain" ? 4 : scene.weather === "snow" ? 3 : 14;
  const petalColors = BASE.blossom.slice(2).map((c) => scape.grade(hex(c)));
  const floorY = scape.groundAt(0);
  for (let k = 0; k < petals; k++) {
    const period = 9000 + noise(k, 1) * 7000;
    const p = ((clock + noise(k, 2) * period) % period) / period;
    const startX = canopy.x + (noise(k, 3) - 0.5) * canopy.w * 1.4;
    const startY = canopy.y + (noise(k, 4) - 0.1) * canopy.h;
    const x = startX + p * canopy.w * 1.3 + Math.sin(p * 9 + k) * u * 6;
    const landY = floorY - u * 3 + noise(k, 5) * u * 10;
    const y = startY + p * Math.max(0, landY - startY);
    const alpha = p > 0.9 ? (1 - p) / 0.1 : 1;
    ctx.fillStyle = css(petalColors[k % petalColors.length], alpha);
    const flip = Math.floor(clock / 260 + k) % 2 === 0;
    ctx.fillRect(Math.round(x / u) * u, Math.round(y / u) * u, flip ? u * 2 : u, flip ? u : u * 2);
  }

  if (scene.night && (scene.weather === "clear" || scene.weather === "cloudy")) {
    // Fireflies over the meadow around the tree.
    for (let k = 0; k < 9; k++) {
      const x = canopy.x + canopy.w * 0.3 + Math.sin(t * (0.21 + k * 0.03) + k * 1.9) * canopy.w * 0.9;
      const y = floorY - canopy.h * 0.5 + Math.sin(t * (0.33 + k * 0.05) + k * 2.7) * canopy.h * 0.4;
      const pulse = 0.5 + 0.5 * Math.sin(t * (1.3 + k * 0.2) + k);
      ctx.fillStyle = `rgba(217, 249, 157, ${0.25 + pulse * 0.65})`;
      ctx.fillRect(Math.round(x), Math.round(y), u, u);
      ctx.fillStyle = `rgba(217, 249, 157, ${pulse * 0.18})`;
      ctx.fillRect(Math.round(x) - u, Math.round(y) - u, u * 3, u * 3);
    }
  }
}
