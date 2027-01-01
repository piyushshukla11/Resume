"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Github, Linkedin, Mail } from "lucide-react";
import { useWeather } from "@/components/weather-provider";
import { resolveWeatherState } from "@/lib/weather-state";
import {
  cloudFieldAt,
  getRandomCloudCount,
  hashSeed,
  seededRandom,
  type MinecraftCloud,
} from "@/lib/weather-clouds";
import { buildLandscape, cloudSprite, drawAmbientLife, drawForeground, drawRainStroll, drawSitter, mistBand, sittingBox, type CharacterBox, type Landscape, type Scene, type SitterHead } from "@/lib/pixel-landscape";
import { SOCIAL_LINKS, type SocialLink } from "@/lib/social";

// Where the character sits on screen, so clicks on them can be caught.
type CharBox = CharacterBox;
// When this visit's rain sequence started, so moving between pages or
// reloading carries on from where it was instead of playing it again.
const RAIN_KEY = "me-rain-stroll";

const SOCIAL_ICONS: Record<SocialLink["id"], React.ReactNode> = {
  linkedin: <Linkedin size={18} />,
  github: <Github size={18} />,
  x: <span className="character-option-x">𝕏</span>,
  mail: <Mail size={18} />,
};

// True when the point is on page content that should keep its own clicks:
// anything interactive, or a panel with a solid background over the scene.
function coveredByContent(target: Element | null) {
  if (!target) return false;
  if (target.closest("a, button, input, select, textarea, label, summary, [role=button], [tabindex]")) return true;
  for (let el: Element | null = target; el && el !== document.body; el = el.parentElement) {
    if (el.classList.contains("site-shell")) break;
    const bg = getComputedStyle(el).backgroundColor;
    const alpha = bg.startsWith("rgba") ? Number(bg.slice(bg.lastIndexOf(",") + 1, -1)) : bg === "transparent" ? 0 : 1;
    if (alpha > 0.4) return true;
  }
  return false;
}

type Raindrop = {
  x: number;
  y: number;
  vy: number;
  len: number;
  alpha: number;
};

type RainSplash = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  alpha: number;
};

type Snowflake = {
  x: number;
  y: number;
  vy: number;
  phase: number;
  size: number;
};

type Star = {
  x: number;
  y: number;
  phase: number;
  armLen: number;
};

function createRaindrops(w: number, h: number, count: number): Raindrop[] {
  return Array.from({ length: count }, () => ({
    x: Math.random() * (w + 120) - 60,
    y: Math.random() * h,
    vy: 540 + Math.random() * 220,
    len: 12 + Math.floor(Math.random() * 8),
    alpha: 0.45 + Math.random() * 0.45,
  }));
}

function createSnowflakes(w: number, h: number, count: number): Snowflake[] {
  return Array.from({ length: count }, () => ({
    x: Math.random() * w,
    y: Math.random() * h,
    vy: 30 + Math.random() * 32,
    phase: Math.random() * Math.PI * 2,
    size: Math.random() > 0.4 ? 3 : 2,
  }));
}

// Stars are seeded so every page shows the same constellation.
function createStars(w: number, h: number, count: number): Star[] {
  const random = seededRandom(hashSeed("stars"));
  return Array.from({ length: count }, () => ({
    x: random() * w,
    y: random() * (h * 0.65),
    phase: random() * Math.PI * 2,
    armLen: random() > 0.6 ? 3 : 2,
  }));
}

export function WeatherCanvas({ onProjectSelect }: { onProjectSelect?: (projectId: string) => void } = {}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const { weather, mode, minimal, loading, localHour } = useWeather();
  // Build the scene once the real weather is known (or failed to load), not
  // for the placeholder first.
  const sceneReady = !loading || weather !== null || mode !== "auto";
  const [reducedMotion, setReducedMotion] = useState(false);
  const [isDialogueOpen, setIsDialogueOpen] = useState(false);
  const [charBox, setCharBox] = useState<CharBox | null>(null);
  const [charOpen, setCharOpen] = useState(false);
  const [charHover, setCharHover] = useState(false);
  // When the menu opened or closed, so the canvas can turn their head.
  const charPose = useRef({ open: false, at: -Infinity });
  const charMenuRef = useRef<HTMLElement>(null);
  const charButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    charPose.current = { open: charOpen, at: performance.timeOrigin + performance.now() };
    if (!charOpen) return;
    const first = window.setTimeout(() => charMenuRef.current?.querySelector("a")?.focus({ preventScroll: true }), 320);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setCharOpen(false);
        charButtonRef.current?.focus({ preventScroll: true });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(first);
      window.removeEventListener("keydown", onKey);
    };
  }, [charOpen]);

  // Clicking the character (where no page content sits on top) opens the menu.
  useEffect(() => {
    if (!charBox) return;
    const inside = (x: number, y: number) =>
      x >= charBox.x && x <= charBox.x + charBox.w && y >= charBox.y && y <= charBox.y + charBox.h;
    const onClick = (event: MouseEvent) => {
      if (charOpen || !inside(event.clientX, event.clientY)) return;
      if (coveredByContent(event.target as Element)) return;
      setCharOpen(true);
    };
    let hovering = false;
    const onMove = (event: MouseEvent) => {
      const over = inside(event.clientX, event.clientY) && !coveredByContent(event.target as Element);
      if (over === hovering) return;
      hovering = over;
      document.documentElement.classList.toggle("is-over-character", over);
      setCharHover(over);
    };
    document.addEventListener("click", onClick);
    document.addEventListener("mousemove", onMove, { passive: true });
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("mousemove", onMove);
      document.documentElement.classList.remove("is-over-character");
    };
  }, [charBox, charOpen]);

  // Esc closes the sun/moon profile card.
  useEffect(() => {
    if (!isDialogueOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsDialogueOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isDialogueOpen]);

  const { active, condition, isNight, isRain, isSnow, isFog, isCloudy, isPartlyCloudy, isSunny } = useMemo(
    () => resolveWeatherState(weather, mode, localHour),
    [weather, mode, localHour]
  );
  // Rounded so small changes in reported cover don't rebuild the scene.
  const cloudCover = Math.round((active.cloudCover ?? 40) / 10) * 10;

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => setReducedMotion(query.matches);
    change();
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrapper = wrapRef.current;
    const ctx = canvas?.getContext("2d", { alpha: true });
    if (!canvas || !wrapper || !ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let frame = 0;
    let visible = true;
    let previousTime = 0;
    const scene: Scene = {
      weather: isRain ? "rain" : isSnow ? "snow" : isFog ? "fog" : isCloudy ? "cloudy" : "clear",
      night: isNight,
    };
    let scape: Landscape | null = null;

    const resize = () => {
      if (!canvas || !wrapper) return;
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false; // strictly crisp pixel art
      if (sceneReady && (!scape || scape.width !== width || scape.height !== height || scape.dpr !== dpr)) {
        scape = buildLandscape(width, height, dpr, scene);
      }
    };

    // In the rain the character gets up and walks out into it, once a visit,
    // a few seconds after the page (and its intro) has loaded.
    let rainStart: number | null = null;
    if (sceneReady) {
      if (isRain) {
        rainStart = Number(sessionStorage.getItem(RAIN_KEY)) || null;
        if (!rainStart) {
          rainStart = performance.timeOrigin + performance.now() + 4000;
          sessionStorage.setItem(RAIN_KEY, String(rainStart));
        }
      } else {
        sessionStorage.removeItem(RAIN_KEY);
      }
    }
    // The click target follows the character; it is hidden while they walk.
    let boxKey = "";
    const placeBox = (box: CharBox | null) => {
      const key = box ? `${box.x},${box.y},${box.h}` : "none";
      if (key === boxKey) return;
      boxKey = key;
      queueMicrotask(() => {
        setCharBox(box);
        if (!box) setCharOpen(false);
      });
    };

    const visibility = () => {
      visible = document.visibilityState === "visible";
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && document.visibilityState === "visible";
    });

    const resizeObserver = new ResizeObserver(() => {
      resize();
    });

    observer.observe(wrapper);
    resizeObserver.observe(wrapper);
    window.addEventListener("resize", resize, { passive: true });
    document.addEventListener("visibilitychange", visibility);
    resize();

    // Weather entities. The cloud field is a function of the weather and the
    // wall clock, so all pages and tabs show the same sky at the same moment.
    const skySeed = hashSeed("sky", condition, isNight ? "night" : "day", isCloudy ? 1 : 0, isRain ? 1 : 0, isSnow ? 1 : 0, isFog ? 1 : 0, isSunny ? 1 : 0, isPartlyCloudy ? 1 : 0);
    // Partly cloudy: scale the number of clouds with the real cloud cover (21% -> 3, 60% -> 5).
    const cloudCount = isPartlyCloudy && Number.isFinite(cloudCover)
      ? Math.min(7, Math.max(3, 2 + Math.round(cloudCover / 20)))
      : getRandomCloudCount({ isCloudy, isPartlyCloudy, isRain, isSnow, isFog, isSunny, isNight }, seededRandom(skySeed));
    let clouds: MinecraftCloud[] = [];
    const raindrops = createRaindrops(width, height, 75);
    const splashes: RainSplash[] = [];
    const snowflakes = createSnowflakes(width, height, 65);
    let stars = createStars(width, height, 50);

    let mistOffset = 0;
    let starsWidth = width;
    let starsHeight = height;
    let lightningTimer = 0;
    let lightningActive = 0;
    let lightningBolt: { x: number; y: number }[] = [];

    // =========================================================================
    // 1. RADIANT 16-BIT PIXEL SUN ENGINE
    // =========================================================================
    const drawPixelSun = (scx: number, scy: number, t: number, isCalm: boolean, overcast: boolean) => {
      // A square block sun with a soft square glow.
      const u = 4; // the sun and moon keep their chunky block size
      const half = u * (width < 768 ? 7 : 9);
      const pulse = isCalm ? 0 : Math.sin(t * 0.0015) * 0.5 + 0.5;
      const rings = overcast ? 2 : 4;
      for (let ring = rings; ring >= 1; ring--) {
        const r = half + ring * u * 3;
        ctx.fillStyle = `rgba(255, 236, 160, ${(overcast ? 0.05 : 0.07 + pulse * 0.03) * (rings + 1 - ring) / rings})`;
        ctx.fillRect(scx - r, scy - r, r * 2, r * 2);
      }
      const tones = overcast ? ["#f3df8a", "#f8eaa8", "#fdf6d4"] : ["#ffd84a", "#ffe98a", "#fffbe6"];
      ctx.fillStyle = tones[0];
      ctx.fillRect(scx - half, scy - half, half * 2, half * 2);
      ctx.fillStyle = tones[1];
      ctx.fillRect(scx - half + u * 2, scy - half + u * 2, half * 2 - u * 4, half * 2 - u * 4);
      ctx.fillStyle = tones[2];
      ctx.fillRect(scx - half + u * 4, scy - half + u * 4, half * 2 - u * 8, half * 2 - u * 8);
    };

    const drawPixelMoon = (mcx: number, mcy: number) => {
      // A square block moon with crater blocks.
      const u = 4; // the sun and moon keep their chunky block size
      const half = u * (width < 768 ? 6 : 7);
      ctx.fillStyle = "rgba(186, 212, 240, 0.08)";
      ctx.fillRect(mcx - half - u * 4, mcy - half - u * 4, (half + u * 4) * 2, (half + u * 4) * 2);
      ctx.fillStyle = "#e6ebf2";
      ctx.fillRect(mcx - half, mcy - half, half * 2, half * 2);
      ctx.fillStyle = "#c3cbd8";
      const craters = [[-4, -3, 3], [1, -5, 2], [2, 1, 3], [-3, 3, 2], [4, -1, 1]];
      for (const [cx, cy, s] of craters) ctx.fillRect(mcx + cx * u, mcy + cy * u, s * u, s * u);
      ctx.fillStyle = "#f7f9fc";
      ctx.fillRect(mcx - half, mcy - half, half * 2, u);
    };

    // =========================================================================
    // 3. CLOUDS
    // =========================================================================
    const drawMinecraftClouds = (
      cloudsList: MinecraftCloud[],
      w: number,
      h: number,
      dt: number,
      palette: "day" | "storm" | "night" | "snow",
      opacityMultiplier = 1
    ) => {
      ctx.save();
      ctx.globalAlpha = opacityMultiplier;

      // Puffy pixel clouds, pre-rendered per shape and reused every frame.
      const unit = scape?.unit ?? 4;
      for (const c of cloudsList) {
        const sprite = cloudSprite(c, palette, unit, dpr);
        const x = Math.round((c.x - sprite.pad) / unit) * unit;
        const y = Math.round((c.y - sprite.pad) / unit) * unit;
        ctx.drawImage(sprite.canvas, x, y, sprite.w, sprite.h);
      }

      ctx.restore();
    };

    // =========================================================================
    // 4. STEPPED LIGHTNING GENERATOR
    // =========================================================================
    const generateLightning = (w: number, h: number) => {
      lightningBolt = [];
      let lx = Math.round(w * 0.3 + Math.random() * (w * 0.4));
      let ly = 30;
      lightningBolt.push({ x: lx, y: ly });

      while (ly < h * 0.75) {
        ly += 12 + Math.floor(Math.random() * 16);
        lx += (Math.random() - 0.5) * 36;
        lightningBolt.push({ x: lx, y: ly });
      }
    };

    // =========================================================================
    // MAIN RAF ANIMATION LOOP
    // =========================================================================
    const draw = (time: number) => {
      frame = requestAnimationFrame(draw);
      if (!visible) return;

      const dt = Math.min((time - (previousTime || time)) / 1000, 0.05);
      previousTime = time;
      // Wall-clock milliseconds: the same value in every page and tab.
      const clock = performance.timeOrigin + time;
      clouds = cloudFieldAt(clock, width, height, cloudCount, skySeed);
      if (starsWidth !== width || starsHeight !== height) {
        stars = createStars(width, height, 50);
        starsWidth = width;
        starsHeight = height;
      }

      ctx.clearRect(0, 0, width, height);
      if (scape) ctx.drawImage(scape.back, 0, 0, scape.drawW, scape.drawH);
      const calm = reducedMotion || minimal;
      const isMobile = width < 768;

      // Celestial coordinates (upper-right sky of the page)
      const celestialX = isMobile ? Math.round(width * 0.82) : Math.round(width * 0.85);
      const celestialY = isMobile ? Math.round(height * 0.16) : Math.round(height * 0.17);

      const wind = (active.windSpeed ?? 4) * 0.04;

      // -----------------------------------------------------------------------
      // LAYER 1: BACK LAYER (STARS & CELESTIAL BODIES)
      // -----------------------------------------------------------------------
      if (isNight) {
        // Draw Twinkling 4-Point Cross Pixel Stars
        for (const st of stars) {
          const pulse = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(st.phase + clock * 0.003));
          const sx = Math.round(st.x);
          const sy = Math.round(st.y);

          ctx.fillStyle = "#ffffff";
          ctx.fillRect(sx - 1, sy - 1, 2, 2);

          ctx.fillStyle = `rgba(186, 230, 253, ${pulse})`;
          ctx.fillRect(sx - st.armLen, sy, st.armLen, 1);
          ctx.fillRect(sx + 1, sy, st.armLen, 1);
          ctx.fillRect(sx, sy - st.armLen, 1, st.armLen);
          ctx.fillRect(sx, sy + 1, 1, st.armLen);
        }

        // Shooting Star: one every 12 seconds of wall-clock time, at a seeded spot.
        const shootingWindow = Math.floor(clock / 12000);
        const shootingStarProgress = ((clock % 12000) / 1000) * 3.5;
        if (shootingStarProgress <= 1) {
          const shootingRandom = seededRandom(hashSeed("shooting-star", shootingWindow));
          const shootingStarX = shootingRandom() * (width * 0.7);
          const shootingStarY = shootingRandom() * (height * 0.25);
          const curX = shootingStarX + shootingStarProgress * 180;
          const curY = shootingStarY + shootingStarProgress * 90;
          const alpha = Math.sin(shootingStarProgress * Math.PI);
          ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
          ctx.fillRect(Math.round(curX), Math.round(curY), 3, 2);
          ctx.fillStyle = `rgba(186, 230, 253, ${alpha * 0.6})`;
          ctx.fillRect(Math.round(curX - 8), Math.round(curY - 4), 8, 2);
        }

        // Draw Moon
        drawPixelMoon(celestialX, celestialY);
      } else {
        // Draw Sun (full radiance in sunny; soft diffuse disc in cloudy/rain/fog)
        // Behind cloud, rain, snow or mist the sun is only a pale disc.
        const overcast = isCloudy || isRain || isFog || isSnow;
        ctx.save();
        if (overcast) ctx.globalAlpha = isRain ? 0.35 : 0.55;
        drawPixelSun(celestialX, celestialY, clock, calm, overcast);
        ctx.restore();
      }

      // -----------------------------------------------------------------------
      // LAYER 2: MINECRAFT VOXEL CLOUDS (Procedural Infinite Drift)
      // -----------------------------------------------------------------------
      if (isCloudy) {
        // Full rich Minecraft cloud cover (procedural 7-10 clouds)
        drawMinecraftClouds(clouds, width, height, dt, isNight ? "night" : "day", 1.0);
      } else if (isRain) {
        // Dark moody Minecraft storm slabs (procedural 5-7 clouds)
        drawMinecraftClouds(clouds, width, height, dt, "storm", 1.0);
      } else if (isSnow) {
        // Soft winter Minecraft snow slabs (procedural 4-6 clouds)
        drawMinecraftClouds(clouds, width, height, dt, "snow", 0.95);
      } else if (isSunny) {
        // Subtle fair-weather Minecraft clouds (procedural 2-3 clouds)
        drawMinecraftClouds(clouds, width, height, dt, "day", isPartlyCloudy ? 0.6 : 0.40);
      } else if (isNight) {
        // Nocturnal Minecraft clouds (procedural 1-3 clouds)
        drawMinecraftClouds(clouds, width, height, dt, "night", isPartlyCloudy ? 0.5 : 0.30);
      }

      // -----------------------------------------------------------------------
      // LAYER 2b: BLOCK LANDSCAPE (mountains, hills, the hill, tree and character)
      // -----------------------------------------------------------------------
      if (scape) {
        ctx.drawImage(scape.land, 0, 0, scape.drawW, scape.drawH);
        drawForeground(ctx, scape);
        // Clicked: turn the head toward the viewer, then glance around.
        const pose = charPose.current;
        const since = clock - pose.at;
        let head: SitterHead = "side";
        let gaze = 0;
        if (pose.open) {
          head = since < 140 ? "three" : "front";
          if (since > 900 && !calm) gaze = [-1, 0, 1, 0][Math.floor((since - 900) / 650) % 4];
        } else if (since < 140) {
          head = "three";
        }
        if (rainStart !== null && (calm || clock >= rainStart)) {
          const since = calm ? Infinity : clock - rainStart;
          placeBox(drawRainStroll(ctx, scape, since, clock, calm, head, gaze));
        } else {
          drawSitter(ctx, scape, clock, calm, head, gaze);
          placeBox(sittingBox(scape));
        }
        drawAmbientLife(ctx, scape, clock, calm);
      }

      // -----------------------------------------------------------------------
      // LAYER 3: PRECIPITATION & PARTICLES
      // -----------------------------------------------------------------------
      if (isRain && !calm) {
        const windOffset = -35 + wind * 25;
        for (const r of raindrops) {
          r.y += r.vy * dt;
          r.x += windOffset * dt;
          const floor = scape ? scape.surfaceY(r.x) : height;
          if (r.y > floor) {
            if (splashes.length < 35 && Math.random() > 0.45) {
              splashes.push({
                x: r.x,
                y: floor - 2 + Math.random() * 3,
                vx: (Math.random() - 0.5) * 70,
                vy: -50 - Math.random() * 70,
                alpha: 0.8,
              });
            }
            r.y = -r.len - 10;
            r.x = Math.random() * (width + 120) - 60;
          }
          // Stepped 2px vertical rain streak
          ctx.fillStyle = `rgba(186, 230, 253, ${r.alpha})`;
          ctx.fillRect(Math.round(r.x), Math.round(r.y), 2, r.len);
        }

        // Splashes
        for (let sIdx = splashes.length - 1; sIdx >= 0; sIdx--) {
          const s = splashes[sIdx];
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          s.vy += 320 * dt;
          s.alpha -= 2.4 * dt;
          if (s.alpha <= 0) {
            splashes.splice(sIdx, 1);
            continue;
          }
          ctx.fillStyle = `rgba(224, 242, 254, ${s.alpha})`;
          ctx.fillRect(Math.round(s.x), Math.round(s.y), 2, 2);
        }

        // Thunderstorm lightning bolt & sky illumination
        if (condition === "thunderstorm") {
          lightningTimer += dt;
          if (lightningTimer > 6.0) {
            lightningActive = 0.12;
            lightningTimer = 0;
            generateLightning(width, height);
          }
          if (lightningActive > 0) {
            lightningActive -= dt;
            ctx.fillStyle = "rgba(240, 249, 255, 0.15)";
            ctx.fillRect(0, 0, width, height);

            if (lightningBolt.length > 1) {
              ctx.fillStyle = "#ffffff";
              for (let i = 0; i < lightningBolt.length - 1; i++) {
                const p1 = lightningBolt[i];
                const p2 = lightningBolt[i + 1];
                ctx.fillRect(Math.round(p1.x), Math.round(p1.y), 3, 3);
                const midX = (p1.x + p2.x) / 2;
                const midY = (p1.y + p2.y) / 2;
                ctx.fillRect(Math.round(midX), Math.round(midY), 2, 2);
              }
            }
          }
        }
      }

      if (isSnow && !calm) {
        for (const s of snowflakes) {
          s.y += s.vy * dt;
          s.x += Math.sin(s.phase + clock * 0.0016) * 16 * dt;
          if (s.y > (scape ? scape.surfaceY(s.x) : height + 8)) {
            s.y = -8;
            s.x = Math.random() * width;
          }
          const sx = Math.round(s.x);
          const sy = Math.round(s.y);

          if (s.size === 3) {
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(sx - 1, sy - 1, 2, 2);
            ctx.fillStyle = "#e0f2fe";
            ctx.fillRect(sx - 2, sy, 4, 1);
            ctx.fillRect(sx, sy - 2, 1, 4);
          } else {
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(sx, sy, 2, 2);
          }
        }
      }

      // -----------------------------------------------------------------------
      // LAYER 4: MIST / FOG BANDS
      // -----------------------------------------------------------------------
      if (isFog && !calm) {
        mistOffset = (clock / 1000) * 12;
        const unit = scape?.unit ?? 4;
        const bands = [
          { y: height * 0.36, h: height * 0.1, speed: 0.6, alpha: 0.32 },
          { y: height * 0.58, h: height * 0.12, speed: 1.0, alpha: 0.4 },
          { y: height * 0.72, h: height * 0.1, speed: 1.4, alpha: 0.5 },
        ];
        for (const b of bands) {
          const band = mistBand(width, b.h, unit, dpr, "rgb(203, 213, 225)");
          const shift = Math.round(((mistOffset * b.speed) % band.w) / unit) * unit;
          ctx.save();
          ctx.globalAlpha = b.alpha;
          for (let x = shift - band.w; x < width; x += band.w) {
            ctx.drawImage(band.canvas, x, Math.round(b.y / unit) * unit, band.w, band.h);
          }
          ctx.restore();
        }
      }
    };

    frame = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      resizeObserver.disconnect();
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [sceneReady, minimal, reducedMotion, condition, isNight, isRain, isSnow, isFog, isCloudy, isPartlyCloudy, isSunny, active.windSpeed, cloudCover]);

  const radius = charBox ? Math.max(100, charBox.texel * 24) : 0;
  return (
    <>
    <div
      ref={wrapRef}
      aria-hidden="false"
      className={`weather-layer weather-${condition}${isNight ? " is-night" : ""}${minimal ? " is-minimal" : ""}${isDialogueOpen ? " has-dialogue-open" : ""}`}
    >
      <canvas ref={canvasRef} aria-hidden="true" className="weather-canvas" />

      {/* Interactive Celestial Anchor (Sun / Moon) - Triggers Dialogue on Press */}
      <div className="celestial-anchor">
        <button
          type="button"
          className="celestial-hitbox"
          aria-label={isNight ? "Pixel Moon. Press to view core stack & biography." : "Pixel Sun. Press to view core stack & biography."}
          aria-expanded={isDialogueOpen}
          onClick={() => setIsDialogueOpen((prev) => !prev)}
        >
          <span className="sr-only">{isNight ? "Toggle Lunar Profile" : "Toggle Solar Profile"}</span>
        </button>

        {/* Retro Pixel Dialogue Popup - Appears only when pressed */}
        {isDialogueOpen && (
          <>
            <div
              className="celestial-scrim"
              aria-hidden="true"
              onClick={(e) => {
                e.stopPropagation();
                setIsDialogueOpen(false);
              }}
            />
            <div className="celestial-dialogue-card" role="dialog" aria-label="Technical Profile">
            <div className="dialogue-header">
              <span className="dialogue-badge">
                {isNight ? "🌙 LUNAR SYSTEM" : "☀️ SOLAR SYSTEM"}
              </span>
              <button
                type="button"
                className="dialogue-close-btn"
                aria-label="Close dialogue"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsDialogueOpen(false);
                }}
              >
                ✕
              </button>
            </div>

            <div className="dialogue-body">
              <strong className="dialogue-name">PIYUSH SHUKLA</strong>
              <p className="dialogue-role">
                {isNight
                  ? "Systems & Low-Level Architecture · Night Owl Mode"
                  : "Robotics & Artificial Intelligence Undergrad · Systems, AI & Games"}
              </p>

              <div className="dialogue-stack-wrap">
                <span className="dialogue-stack-heading">CORE TECHNICAL STACK:</span>
                <div className="dialogue-stack-chips">
                  {(isNight
                    ? ["C", "C++", "C#", "Python", "Java", "Kotlin", "Android Dev", "Rust", "Robotics & AI"]
                    : ["C", "C++", "C#", "Python", "Java", "Kotlin", "Android Dev", "JavaScript", "React", "Node.js", "SQL"]
                  ).map((skill) => (
                    <span key={skill} className="dialogue-stack-chip">
                      {skill}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="dialogue-btn-row">
              <button
                type="button"
                className="dialogue-action-btn"
                onClick={() => {
                  setIsDialogueOpen(false);
                  document.getElementById("stack")?.scrollIntoView({ behavior: "smooth" });
                }}
              >
                <span>EXPLORE TECH MATRIX ↓</span>
              </button>
              <button
                type="button"
                className="dialogue-action-btn dialogue-action-btn-alt"
                onClick={() => {
                  setIsDialogueOpen(false);
                  onProjectSelect?.("work");
                }}
              >
                <span>OPEN WORK INDEX ↗</span>
              </button>
            </div>
          </div>
          </>
        )}
      </div>
    </div>

    {charBox && (
      <>
        {/* Keyboard access; mouse clicks are caught by the page listener. */}
        <button
          ref={charButtonRef}
          type="button"
          className="character-hotspot"
          style={{ left: charBox.x, top: charBox.y, width: charBox.w, height: charBox.h }}
          aria-label="Say hi to Piyush and see where to find him"
          aria-expanded={charOpen}
          onClick={() => setCharOpen((open) => !open)}
        />
        {charHover && !charOpen && (
          <span className="character-bubble" style={{ left: charBox.headX, top: charBox.y - 10 }} aria-hidden="true">
            SAY HI
          </span>
        )}
        {charOpen && (
          <>
            <div
              className="character-scrim"
              onClick={() => setCharOpen(false)}
              aria-hidden="true"
              // Dim the page but keep a spotlight on him.
              style={{
                background: `radial-gradient(circle at ${charBox.headX}px ${charBox.headY + charBox.h * 0.25}px, transparent 0, transparent ${radius * 0.75}px, rgba(2, 6, 12, 0.42) ${radius * 1.9}px)`,
              }}
            />
            <nav
              ref={charMenuRef}
              className="character-menu"
              aria-label="Find Piyush on"
              style={{ left: charBox.headX, top: charBox.headY }}
            >
              <span className="character-bubble is-open" style={{ top: -radius - 82 }}>
                HI! FIND ME ON
              </span>
              {SOCIAL_LINKS.map((link, index) => {
                const count = SOCIAL_LINKS.length;
                const angle = ((-168 + (count > 1 ? (index * 156) / (count - 1) : 78)) * Math.PI) / 180;
                const style = {
                  "--dx": `${Math.round(Math.cos(angle) * radius)}px`,
                  "--dy": `${Math.round(Math.sin(angle) * radius)}px`,
                  "--delay": `${200 + index * 70}ms`,
                } as CSSProperties;
                return (
                  <a
                    key={link.id}
                    className="character-option"
                    style={style}
                    href={link.href}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => setCharOpen(false)}
                  >
                    <span className="character-option-icon">{SOCIAL_ICONS[link.id]}</span>
                    <span className="character-option-label">{link.label}</span>
                  </a>
                );
              })}
            </nav>
          </>
        )}
      </>
    )}
    </>
  );
}
