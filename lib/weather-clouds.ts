// =============================================================================
// MINECRAFT PROCEDURAL CLOUD VOXEL ENGINE
// =============================================================================

export type VoxelBlock = {
  gridX: number;
  gridY: number;
  gridW: number;
  gridH: number;
};

export type MinecraftCloud = {
  id: number;
  x: number;
  y: number;
  speed: number;
  cellW: number;
  cellH: number;
  shapeIdx: number;
  blocks: VoxelBlock[];
  totalWidth: number;
  totalHeight: number;
};

/**
 * Handcrafted authentic Minecraft cloud silhouettes composed strictly of
 * rectangular 3D voxel blocks (no curves, orthogonal right angles only).
 */
export const MINECRAFT_CLOUD_SHAPES: VoxelBlock[][] = [
  // Shape 0: Classic Stepped Cruiser (authentic Minecraft cumulus block)
  [
    { gridX: 2, gridY: 0, gridW: 6, gridH: 2 },
    { gridX: 0, gridY: 1, gridW: 11, gridH: 2 },
    { gridX: 4, gridY: 2, gridW: 9, gridH: 2 },
    { gridX: 1, gridY: 2, gridW: 4, gridH: 1 },
  ],
  // Shape 1: Wide Horizontal Cloud Slab (long flat Minecraft voxel deck)
  [
    { gridX: 0, gridY: 1, gridW: 14, gridH: 2 },
    { gridX: 3, gridY: 0, gridW: 8, gridH: 2 },
    { gridX: 7, gridY: 2, gridW: 8, gridH: 2 },
  ],
  // Shape 2: Stepped Cumulus Cluster (tall stepped core with asymmetric wings)
  [
    { gridX: 3, gridY: 0, gridW: 5, gridH: 2 },
    { gridX: 1, gridY: 1, gridW: 9, gridH: 3 },
    { gridX: 0, gridY: 2, gridW: 12, gridH: 2 },
    { gridX: 8, gridY: 1, gridW: 5, gridH: 2 },
  ],
  // Shape 3: Massive Sky Cruiser (long multi-tier slab)
  [
    { gridX: 0, gridY: 0, gridW: 16, gridH: 2 },
    { gridX: 4, gridY: 1, gridW: 10, gridH: 2 },
    { gridX: 9, gridY: 0, gridW: 8, gridH: 3 },
  ],
  // Shape 4: Compact Voxel Cloud (small, puffy block cluster)
  [
    { gridX: 1, gridY: 0, gridW: 5, gridH: 2 },
    { gridX: 0, gridY: 1, gridW: 8, gridH: 2 },
    { gridX: 3, gridY: 2, gridW: 6, gridH: 2 },
  ],
  // Shape 5: Twin-Lobe Minecraft Formation (dual mass conjoined cloud)
  [
    { gridX: 0, gridY: 1, gridW: 7, gridH: 2 },
    { gridX: 2, gridY: 0, gridW: 4, gridH: 2 },
    { gridX: 6, gridY: 1, gridW: 8, gridH: 2 },
    { gridX: 8, gridY: 0, gridW: 5, gridH: 2 },
    { gridX: 3, gridY: 2, gridW: 9, gridH: 2 },
  ],
  // Shape 6: Slender Voxel Stratus (slender Minecraft cloud band)
  [
    { gridX: 0, gridY: 0, gridW: 13, gridH: 1 },
    { gridX: 3, gridY: 1, gridW: 12, gridH: 2 },
    { gridX: 10, gridY: 0, gridW: 6, gridH: 2 },
  ],
];

let cloudCounter = 0;

/** Small deterministic PRNG (mulberry32): same seed, same sequence, in every tab. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Hashes strings and integers into a 32-bit seed. */
export function hashSeed(...parts: (string | number)[]): number {
  let h = 2166136261;
  for (const part of parts) {
    const text = String(part);
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    h ^= 0x9e3779b9;
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Procedurally generates a randomized Minecraft cloud.
 * Selects a random silhouette, random cell size (scale), altitude Y, and drift speed.
 */
export function createRandomMinecraftCloud(
  skyWidth: number,
  skyHeight: number,
  isInitialSpawn = false,
  random: () => number = Math.random
): MinecraftCloud {
  const shapeIdx = Math.floor(random() * MINECRAFT_CLOUD_SHAPES.length);
  const blocks = MINECRAFT_CLOUD_SHAPES[shapeIdx];

  // Dynamic randomized voxel scale (cell width 15..22px, cell height 10..14px)
  const cellW = 15 + Math.floor(random() * 8);
  const cellH = 10 + Math.floor(random() * 5);

  const maxX = Math.max(...blocks.map((b) => b.gridX + b.gridW)) * cellW;
  const maxY = Math.max(...blocks.map((b) => b.gridY + b.gridH)) * cellH;

  // Natural vertical distribution across the sky band
  const maxSkyY = Math.max(40, Math.min(skyHeight * 0.38, 260) - maxY);
  const y = 20 + Math.floor(random() * maxSkyY);

  // Varied parallax drift speed (10px/s to 24px/s)
  const speed = 10 + Math.floor(random() * 15);

  // If initial spawn: scatter across screen width
  // If boundary wrap respawn: place off-screen left with randomized stagger
  const x = isInitialSpawn
    ? random() * (skyWidth + maxX) - maxX
    : -maxX - 20 - random() * 120;

  return {
    id: ++cloudCounter,
    x,
    y,
    speed,
    cellW,
    cellH,
    shapeIdx,
    blocks,
    totalWidth: maxX,
    totalHeight: maxY,
  };
}

/**
 * Returns a randomized cloud count tailored dynamically to the active weather conditions.
 */
export function getRandomCloudCount(params: {
  isCloudy?: boolean;
  isPartlyCloudy?: boolean;
  isRain?: boolean;
  isSnow?: boolean;
  isFog?: boolean;
  isSunny?: boolean;
  isNight?: boolean;
}, random: () => number = Math.random): number {
  if (params.isCloudy) {
    return 7 + Math.floor(random() * 4); // 7 to 10 clouds
  }
  if (params.isPartlyCloudy) {
    return 4 + Math.floor(random() * 3); // 4 to 6 scattered clouds
  }
  if (params.isRain) {
    return 5 + Math.floor(random() * 3); // 5 to 7 storm slabs
  }
  if (params.isSnow) {
    return 4 + Math.floor(random() * 3); // 4 to 6 snow slabs
  }
  if (params.isFog) {
    return 3 + Math.floor(random() * 3); // 3 to 5 misty clouds
  }
  if (params.isSunny) {
    return 2 + Math.floor(random() * 2); // 2 to 3 fair-weather clouds
  }
  if (params.isNight) {
    return 1 + Math.floor(random() * 3); // 1 to 3 nocturnal clouds
  }
  return 3;
}

/**
 * Initializes a field of procedural clouds for the canvas.
 */
export function createMinecraftCloudField(
  skyWidth: number,
  skyHeight: number,
  count: number
): MinecraftCloud[] {
  return Array.from({ length: count }, () =>
    createRandomMinecraftCloud(skyWidth, skyHeight, true)
  );
}

// Widest silhouette (17 cells) at the largest cell width (22px).
const MAX_CLOUD_WIDTH = 17 * 22;

/**
 * The cloud field at a given wall-clock time. Every cloud's shape, altitude,
 * speed and position come from the seed and the clock alone, so every page and
 * every browser tab draws the same sky at the same moment, and navigating
 * between pages continues the scene instead of re-rolling it.
 */
export function cloudFieldAt(
  clockMs: number,
  skyWidth: number,
  skyHeight: number,
  count: number,
  seed: number
): MinecraftCloud[] {
  const track = skyWidth + MAX_CLOUD_WIDTH + 60;
  return Array.from({ length: count }, (_, slot) => {
    const slotRandom = seededRandom(hashSeed(seed, "slot", slot));
    const speed = 10 + Math.floor(slotRandom() * 15);
    const travelled = (clockMs / 1000) * speed + slotRandom() * track;
    const lap = Math.floor(travelled / track);
    // Each lap across the sky gets a fresh silhouette, scale and altitude.
    const cloud = createRandomMinecraftCloud(skyWidth, skyHeight, false, seededRandom(hashSeed(seed, slot, lap)));
    return { ...cloud, id: slot, speed, x: travelled - lap * track - MAX_CLOUD_WIDTH - 20 };
  });
}
