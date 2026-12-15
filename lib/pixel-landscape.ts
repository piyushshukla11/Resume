// Block-built landscape behind every page: a stepped sky, distant mountains,
// rolling hills and a grassy hill with a tree and a character sitting under it.
// Everything is a pure function of the viewport size, the weather and the
// wall clock, so every page and tab draws the same scene at the same moment.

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
const css = (c: RGB, alpha = 1) =>
  alpha >= 1
    ? `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`
    : `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${alpha})`;

// Small deterministic hash for textures: the same block always gets the same pixels.
function noise(...values: number[]) {
  let h = 2166136261;
  for (const v of values) {
    h ^= v | 0;
    h = Math.imul(h, 16777619);
    h ^= h >>> 13;
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

// ---------------------------------------------------------------------------
// Palettes
// ---------------------------------------------------------------------------

const SKY: Record<SceneWeather, [string, string]> = {
  clear: ["#123f7d", "#5b9be0"],
  cloudy: ["#1a2735", "#4d6175"],
  rain: ["#0b131d", "#2c3d50"],
  snow: ["#1b2739", "#70869f"],
  fog: ["#1c2836", "#6e7d8c"],
};
const NIGHT_SKY: [string, string] = ["#030814", "#17284c"];

// Colour grade applied to the land for each weather, then for night.
const GRADE: Record<SceneWeather, { tint: string; amount: number; dim: number }> = {
  clear: { tint: "#ffffff", amount: 0, dim: 1 },
  cloudy: { tint: "#3b4654", amount: 0.28, dim: 0.9 },
  rain: { tint: "#1c2633", amount: 0.4, dim: 0.85 },
  snow: { tint: "#3a4a63", amount: 0.16, dim: 0.97 },
  fog: { tint: "#56636f", amount: 0.34, dim: 0.95 },
};
const NIGHT_GRADE = { tint: "#08122b", amount: 0.6 };

const BASE = {
  grass: ["#5d9b39", "#69a843", "#4f8a30", "#77b54c"],
  snow: ["#eef3f8", "#dfe7f0", "#ffffff", "#d3deea"],
  dirt: ["#7b5334", "#87603f", "#6b462a", "#93704c"],
  stone: ["#7c8087", "#898d93", "#6d7177", "#61656b"],
  bark: ["#6d4c2d", "#5b3e24", "#7d5a37", "#4f3520"],
  leaves: ["#3e7c2b", "#4a8c34", "#356c25", "#2d5e20"],
  leafHole: "#22481a",
  mountain: ["#5d6c83", "#66758c", "#55637a"],
  mountainCap: "#e3eaf3",
  hills: ["#3d6e36", "#457a3d", "#36622f"],
  flowerRed: "#d94b3d",
  flowerYellow: "#f2c94c",
};

// The character: an original pixel figure in a hoodie, working on a laptop.
// Side view facing left, back against the tree. 16 x 14 cells.
const SITTER = [
  "          HHHHH ",
  "         HHHHHHH",
  "         HSSHHHH",
  "         SESsHHH",
  "        SSSSsHHH",
  "         SSSsHH ",
  "  G       sSs jj",
  "  lG     JJJJJJj",
  "  lG    JJJJJJJJ",
  "  lG   jjJJJJJJJ",
  "  lG SSjjJJJJJJJ",
  "KLLLLLLLLjJJJJJ ",
  "KPPPPPPPPPPPPPP ",
  "KpppppppppppppP ",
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
// Layout
// ---------------------------------------------------------------------------

export interface Landscape {
  width: number;
  height: number;
  unit: number;
  block: number;
  heights: number[];
  treeCol: number;
  trunkHeight: number;
  scene: Scene;
  back: HTMLCanvasElement;
  land: HTMLCanvasElement;
  grade: (c: RGB) => RGB;
  surfaceY: (x: number) => number;
}

function groundHeights(cols: number, mobile: boolean) {
  const hillCenter = Math.round(cols * (mobile ? 0.66 : 0.8));
  const hillHalf = mobile ? 7 : 13;
  const hillRise = mobile ? 4 : 5;
  const heights: number[] = [];
  for (let c = 0; c < cols; c++) {
    const ripple = Math.sin(c * 0.35) + Math.sin(c * 0.13 + 1.7) > 0.6 ? 1 : 0;
    let h = 2 + ripple;
    const d = Math.abs(c - hillCenter);
    if (d <= 2) h = 2 + hillRise; // flat top for the tree and the character
    else if (d < hillHalf) {
      const t = (d - 2) / (hillHalf - 2);
      h = Math.max(h, 2 + Math.round(hillRise * (0.5 + 0.5 * Math.cos(t * Math.PI))));
    }
    heights.push(h);
  }
  return { heights, hillCenter };
}

export function buildLandscape(width: number, height: number, dpr: number, scene: Scene): Landscape {
  // The foreground uses bigger blocks than the distance, which gives depth.
  const unit = width >= 2000 ? 4 : width >= 1000 ? 3 : 2;
  const block = unit * 8;
  const farUnit = 2;
  const farBlock = farUnit * 8;
  const farCols = Math.ceil(width / farBlock) + 1;
  const mobile = width < 640;
  const cols = Math.ceil(width / block) + 1;
  const { heights, hillCenter } = groundHeights(cols, mobile);
  const treeCol = hillCenter + 1;
  const trunkHeight = 5;

  const weatherGrade = GRADE[scene.weather];
  const tintW = hex(weatherGrade.tint);
  const tintN = hex(NIGHT_GRADE.tint);
  const grade = (c: RGB): RGB => {
    let out: RGB = [c[0] * weatherGrade.dim, c[1] * weatherGrade.dim, c[2] * weatherGrade.dim];
    out = mix(out, tintW, weatherGrade.amount);
    if (scene.night) out = mix(out, tintN, NIGHT_GRADE.amount);
    return out;
  };

  const [skyTopHex, skyHorizonHex] = SKY[scene.weather];
  let skyTop = hex(skyTopHex);
  let skyHorizon = hex(skyHorizonHex);
  if (scene.night) {
    const nightMix = scene.weather === "clear" ? 1 : 0.72;
    skyTop = mix(skyTop, hex(NIGHT_SKY[0]), nightMix);
    skyHorizon = mix(skyHorizon, hex(NIGHT_SKY[1]), nightMix);
  }

  const makeCanvas = () => {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(width * dpr));
    canvas.height = Math.max(1, Math.floor(height * dpr));
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    return { canvas, ctx };
  };

  // ---- Sky: stepped bands with a dithered seam between them ----
  const back = makeCanvas();
  {
    const ctx = back.ctx;
    const bands = 14;
    const bandH = Math.ceil(height / bands / unit) * unit;
    for (let i = 0; i < bands; i++) {
      const t = Math.pow(i / (bands - 1), 1.35);
      const color = mix(skyTop, skyHorizon, t);
      ctx.fillStyle = css(color);
      ctx.fillRect(0, i * bandH, width, bandH);
      if (i > 0) {
        // Checkerboard dither of this band's colour into the band above.
        const y = i * bandH - unit * 2;
        for (let x = 0; x < width; x += unit * 2) {
          ctx.fillRect(x + ((x / (unit * 2)) % 2 === 0 ? 0 : unit), y, unit, unit);
          ctx.fillRect(x + ((x / (unit * 2)) % 2 === 0 ? unit : 0), y + unit, unit, unit);
        }
      }
    }
  }

  // ---- Land ----
  const land = makeCanvas();
  const ctx = land.ctx;
  const baseY = height - 3 * block;
  const snowy = scene.weather === "snow";
  // Keep the distance low on short or narrow screens so it stays behind the content's lower edge.
  const farScale = Math.min(1, (height * (mobile ? 0.17 : 0.21)) / (16 * farBlock));
  const hazeColor = skyHorizon;

  // Distant mountains, faded into the horizon.
  {
    const mountain = BASE.mountain.map((c) => mix(grade(hex(c)), hazeColor, 0.42));
    const shadow = mountain.map((c) => c.map((v) => v * 0.86) as RGB);
    const cap = mix(grade(hex(BASE.mountainCap)), hazeColor, 0.35);
    const mHeight = (c: number) =>
      Math.max(3, Math.round(farScale * (9 + 4.5 * Math.sin(c * 0.07 + 0.5) + 3 * Math.sin(c * 0.19 + 2.1) + 1.5 * Math.sin(c * 0.43))));
    for (let c = 0; c < farCols; c++) {
      const h = mHeight(c);
      // Faces that step down to the right sit in shadow.
      const shaded = mHeight(c + 1) < h;
      const top = baseY - h * farBlock;
      const rowsDown = Math.ceil((height - top) / farBlock);
      for (let row = 0; row < rowsDown; row++) {
        const y = top + row * farBlock;
        const capped = (snowy || h >= 13 * farScale) && row < (h >= 15 * farScale ? 2 : 1);
        const shades = shaded ? shadow : mountain;
        for (let sy = 0; sy < 8; sy++) {
          for (let sx = 0; sx < 8; sx += 2) {
            const r = noise(c, row, sx, sy, 7);
            ctx.fillStyle = css(capped ? mix(cap, shades[0], r * 0.25) : shades[Math.floor(r * shades.length)]);
            ctx.fillRect(c * farBlock + sx * farUnit, y + sy * farUnit, farUnit * 2, farUnit);
          }
        }
      }
    }
    // Haze at the foot of the mountains, dithered so it has no hard edge.
    for (let i = 0; i < 6; i++) {
      const y = baseY - (6 - i) * farUnit * 6;
      ctx.fillStyle = css(hazeColor, 0.1 + i * 0.07);
      for (let x = (i % 2) * farUnit; x < width; x += farUnit * 2) ctx.fillRect(x, y, farUnit, farUnit * 6);
    }
  }

  // Rolling green hills with a few small trees.
  {
    const hillShades = (snowy ? BASE.snow : BASE.hills).map((c) => mix(grade(hex(c)), hazeColor, snowy ? 0.4 : 0.32));
    const treeShade = mix(grade(hex(BASE.leaves[3])), hazeColor, 0.3);
    const trunkShade = mix(grade(hex(BASE.bark[1])), hazeColor, 0.3);
    for (let c = 0; c < farCols; c++) {
      const h = Math.max(1, Math.round(farScale * (4 + 2 * Math.sin(c * 0.11 + 1) + 1.4 * Math.sin(c * 0.29 + 0.4))));
      const top = baseY - h * farBlock + 2 * farBlock;
      const rowsDown = Math.ceil((height - top) / farBlock);
      for (let row = 0; row < rowsDown; row++) {
        for (let sy = 0; sy < 8; sy += 2) {
          for (let sx = 0; sx < 8; sx += 2) {
            ctx.fillStyle = css(hillShades[Math.floor(noise(c, row, sx, sy, 11) * hillShades.length)]);
            ctx.fillRect(c * farBlock + sx * farUnit, top + row * farBlock + sy * farUnit, farUnit * 2, farUnit * 2);
          }
        }
      }
      if (noise(c, 99) < 0.12) {
        // A small blocky tree on the far hills.
        const x = c * farBlock;
        ctx.fillStyle = css(trunkShade);
        ctx.fillRect(x + 3 * farUnit, top - farBlock, 2 * farUnit, farBlock);
        ctx.fillStyle = css(treeShade);
        ctx.fillRect(x - 2 * farUnit, top - 2 * farBlock + 2 * farUnit, farBlock + 4 * farUnit, farBlock);
        ctx.fillRect(x + farUnit, top - 2 * farBlock - farUnit, farBlock - 2 * farUnit, 3 * farUnit);
      }
    }
  }

  // Foreground ground: grass (or snow) on dirt on stone, block by block.
  const textured = (x: number, y: number, seedA: number, seedB: number, shades: readonly string[], depthDim = 1) => {
    const colors = shades.map((c) => grade(hex(c)).map((v) => v * depthDim) as RGB);
    for (let sy = 0; sy < 8; sy++) {
      for (let sx = 0; sx < 8; sx++) {
        ctx.fillStyle = css(colors[Math.floor(noise(seedA, seedB, sx, sy, 3) * colors.length)]);
        ctx.fillRect(x + sx * unit, y + sy * unit, unit, unit);
      }
    }
  };

  const topShades = snowy ? BASE.snow : BASE.grass;
  for (let c = 0; c < cols; c++) {
    const h = heights[c];
    const x = c * block;
    for (let row = 0; row < h; row++) {
      const y = height - (h - row) * block;
      const dim = Math.pow(0.9, row);
      if (row === 0) {
        // Top block: grass or snow on top, with drips down the dirt side.
        const grassC = topShades.map((s) => grade(hex(s)));
        const dirtC = BASE.dirt.map((s) => grade(hex(s)));
        for (let sy = 0; sy < 8; sy++) {
          for (let sx = 0; sx < 8; sx++) {
            const r = noise(c, row, sx, sy, 5);
            const drip = noise(c, sx, 17);
            const isTop = sy < 2 || (sy === 2 && drip < 0.65) || (sy === 3 && drip < 0.25);
            const shades = isTop ? grassC : dirtC;
            let color = shades[Math.floor(r * shades.length)];
            if (sy === 0) color = mix(color, [255, 255, 255], snowy ? 0.15 : 0.12);
            ctx.fillStyle = css(color);
            ctx.fillRect(x + sx * unit, y + sy * unit, unit, unit);
          }
        }
      } else {
        textured(x, y, c, row, row >= 3 ? BASE.stone : BASE.dirt, dim);
      }
    }
    // Shadow on the side of a step down.
    if (c > 0 && heights[c - 1] > h) {
      ctx.fillStyle = "rgba(0,0,0,0.16)";
      ctx.fillRect(x, height - h * block, unit, h * block);
    }
  }

  // Grass tufts and flowers.
  if (!snowy) {
    const tuft = grade(hex(BASE.grass[3]));
    const tuftDark = grade(hex(BASE.grass[2]));
    for (let c = 0; c < cols; c++) {
      if (c >= treeCol - 3 && c <= treeCol + 1) continue;
      const r = noise(c, 41);
      const x = c * block;
      const y = height - heights[c] * block;
      if (r < 0.22) {
        ctx.fillStyle = css(tuft);
        ctx.fillRect(x + 2 * unit, y - 2 * unit, unit, 2 * unit);
        ctx.fillRect(x + 4 * unit, y - 3 * unit, unit, 3 * unit);
        ctx.fillStyle = css(tuftDark);
        ctx.fillRect(x + 6 * unit, y - 2 * unit, unit, 2 * unit);
      } else if (r < 0.3) {
        const petal = grade(hex(r < 0.26 ? BASE.flowerRed : BASE.flowerYellow));
        ctx.fillStyle = css(tuftDark);
        ctx.fillRect(x + 4 * unit, y - 3 * unit, unit, 3 * unit);
        ctx.fillStyle = css(petal);
        ctx.fillRect(x + 3 * unit, y - 5 * unit, 3 * unit, 2 * unit);
        ctx.fillStyle = css(mix(petal, [255, 240, 160], 0.5));
        ctx.fillRect(x + 4 * unit, y - 5 * unit, unit, unit);
      }
    }
  }

  // The tree on the hilltop.
  {
    const groundY = height - heights[treeCol] * block;
    const trunkX = treeCol * block;
    for (let i = 0; i < trunkHeight; i++) {
      const y = groundY - (i + 1) * block;
      textured(trunkX, y, treeCol, 200 + i, BASE.bark);
      // Vertical bark grain.
      ctx.fillStyle = css(grade(hex(BASE.bark[3])));
      ctx.fillRect(trunkX + 2 * unit, y, unit, block);
      ctx.fillRect(trunkX + 5 * unit, y + 3 * unit, unit, 5 * unit);
    }
    // Canopy, top row first.
    const rows: Array<[number, number]> = [
      [-1, 1],
      [-2, 2],
      [-3, 3],
      [-3, 3],
      [-2, 2],
    ];
    const leaves = BASE.leaves.map((s) => grade(hex(s)));
    const hole = grade(hex(BASE.leafHole));
    const snowCap = grade(hex(BASE.snow[0]));
    const canopyTop = groundY - (trunkHeight + rows.length - 1) * block;
    rows.forEach(([from, to], r) => {
      for (let dc = from; dc <= to; dc++) {
        // Trim the outer corners of the wide rows for a rounder crown.
        if (r === 2 && Math.abs(dc) === 3 && noise(dc, 77) < 0.5) continue;
        const bx = (treeCol + dc) * block;
        const by = canopyTop + r * block;
        const exposedTop = r === 0 || Math.abs(dc) > Math.abs(rows[r - 1][0]);
        for (let sy = 0; sy < 8; sy++) {
          for (let sx = 0; sx < 8; sx++) {
            const n = noise(treeCol + dc, r, sx, sy, 9);
            let color = n < 0.14 ? hole : leaves[Math.floor(noise(dc, r, sx, sy, 13) * leaves.length)];
            if (r >= 3) color = color.map((v) => v * 0.88) as RGB; // underside shade
            if (snowy && exposedTop && (sy < 2 || (sy === 2 && n < 0.5))) color = snowCap;
            ctx.fillStyle = css(color);
            ctx.fillRect(bx + sx * unit, by + sy * unit, unit, unit);
          }
        }
      }
    });
    // Shade on the ground under the crown.
    ctx.fillStyle = "rgba(0,0,0,0.14)";
    ctx.fillRect((treeCol - 3) * block, groundY, 7 * block, unit * 2);
  }

  const surfaceY = (x: number) => {
    const c = Math.max(0, Math.min(cols - 1, Math.floor(x / block)));
    return height - heights[c] * block;
  };

  return { width, height, unit, block, heights, treeCol, trunkHeight, scene, back: back.canvas, land: land.canvas, grade, surfaceY };
}

// ---------------------------------------------------------------------------
// Animated parts, drawn every frame from the wall clock
// ---------------------------------------------------------------------------

export function drawSitter(ctx: CanvasRenderingContext2D, scape: Landscape, clock: number, calm: boolean) {
  const { unit, block, heights, treeCol, grade, height, scene } = scape;
  const groundY = height - heights[treeCol] * block;
  const x0 = treeCol * block - SITTER[0].length * unit;
  const y0 = groundY - SITTER.length * unit;

  const blink = !calm && clock % 4200 < 150;
  const typing = calm ? 0 : Math.floor(clock / 170) % 2;
  const codeTick = calm ? 0 : Math.floor(clock / 320);

  for (let row = 0; row < SITTER.length; row++) {
    const line = SITTER[row];
    for (let col = 0; col < line.length; col++) {
      let key = line[col];
      if (key === " ") continue;
      if (key === "E" && blink) key = "s";
      let color = grade(hex(SITTER_COLORS[key]));
      if (key === "G") {
        // The screen faces the character; it glows through the night.
        const lit = noise(row, codeTick, 3) < 0.5;
        color = hex(lit ? "#e0f2fe" : "#7dd3fc");
        if (!scene.night) color = mix(color, grade(color), 0.5);
      }
      let y = y0 + row * unit;
      // Hands take turns tapping the keyboard.
      if (row === 10 && key === "S" && ((col === 5 && typing === 0) || (col === 6 && typing === 1))) y -= unit;
      ctx.fillStyle = css(color);
      ctx.fillRect(x0 + col * unit, y, unit, unit);
    }
  }

  // Screen light on the face, stronger at night.
  const glow = (scene.night ? 0.22 : 0.08) * (calm ? 1 : 0.85 + 0.15 * Math.sin(clock * 0.006));
  ctx.fillStyle = `rgba(125, 211, 252, ${glow})`;
  ctx.fillRect(x0 + 4 * unit, y0 + 2 * unit, 6 * unit, 9 * unit);
}

export function drawAmbientLife(ctx: CanvasRenderingContext2D, scape: Landscape, clock: number, calm: boolean) {
  if (calm) return;
  const { unit, block, heights, treeCol, trunkHeight, height, scene } = scape;
  const groundY = height - heights[treeCol] * block;
  const treeX = treeCol * block + block / 2;

  if (scene.night && (scene.weather === "clear" || scene.weather === "cloudy")) {
    // Fireflies drifting around the tree.
    for (let k = 0; k < 7; k++) {
      const t = clock * 0.001;
      const x = treeX + Math.sin(t * (0.21 + k * 0.03) + k * 1.9) * block * (2.5 + (k % 3));
      const y = groundY - block * 1.6 + Math.sin(t * (0.33 + k * 0.05) + k * 2.7) * block * 1.4;
      const pulse = 0.5 + 0.5 * Math.sin(t * (1.3 + k * 0.2) + k);
      ctx.fillStyle = `rgba(217, 249, 157, ${0.25 + pulse * 0.65})`;
      ctx.fillRect(Math.round(x), Math.round(y), unit, unit);
      ctx.fillStyle = `rgba(217, 249, 157, ${pulse * 0.18})`;
      ctx.fillRect(Math.round(x) - unit, Math.round(y) - unit, unit * 3, unit * 3);
    }
  }

  if (scene.weather === "clear" || scene.weather === "cloudy" || scene.weather === "fog") {
    // Two leaves fall from the crown, each on its own 11 second loop.
    const canopyBottom = groundY - trunkHeight * block + block;
    const leaf = scape.grade(hex(BASE.leaves[1]));
    for (let k = 0; k < 2; k++) {
      const period = 11000;
      const p = ((clock + k * 5300) % period) / period;
      if (p > 0.7) continue;
      const fall = p / 0.7;
      const startX = treeX + (k === 0 ? -2.2 : 1.8) * block;
      const x = startX - fall * block * 2.5 + Math.sin(fall * 14) * unit * 4;
      const y = canopyBottom + fall * (groundY - canopyBottom - unit);
      ctx.fillStyle = css(leaf, fall > 0.85 ? (1 - fall) / 0.15 : 1);
      ctx.fillRect(Math.round(x), Math.round(y), unit * 2, unit);
    }
  }
}
