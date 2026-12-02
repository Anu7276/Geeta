/**
 * Configuration for the animated deep-space background (Purple Nebula Space).
 * Kept visually restrained so the golden Sanskrit ribbon and white typography
 * remain the primary focal point.
 */
export const SPACE_CONFIG = {
  // Overall reveal & exit
  maxOpacity: 0.92,

  // Layer A — Deep Space Starfield
  starCountHigh: 1400,
  starCountMid: 800,
  starCountLow: 400,
  starMinZ: -2500,
  starMaxZ: -550,
  starMinSizePx: 1.4,
  starMaxSizePx: 3.4,
  starTwinkleSpeed: 1.35,

  // Layer B — Purple / Violet Nebula Clouds (with subtle blue highlights)
  nebulaDeepZ: -2400,
  nebulaMidZ: -1800,
  nebulaDeepOpacity: 0.42,
  nebulaMidOpacity: 0.28,
  nebulaDriftSpeed: 0.014,    // Slow organic cosmic gas evolution

  // Layer C — Distant Spiral Galaxies (off-axis, never behind main text)
  galaxyZ: -2150,
  galaxies: [
    { nx: -0.34, ny: 0.27, sizeFrac: 0.22, tilt: 0.55, rotZ: 0.35, opacity: 0.22, spinSpeed: 0.018 },
    { nx: 0.35, ny: 0.25, sizeFrac: 0.17, tilt: -0.62, rotZ: -0.45, opacity: 0.18, spinSpeed: -0.015 },
    { nx: -0.32, ny: -0.26, sizeFrac: 0.14, tilt: 0.48, rotZ: 0.85, opacity: 0.15, spinSpeed: 0.012 },
  ],

  // Layer D — Subtle Cosmic Dust & Background Sparks
  dustCount: 90,
  dustMinZ: -1400,
  dustMaxZ: -350,
  dustDriftSpeed: 0.022,

  sparkCountHigh: 220,
  sparkCountMid: 110,
  sparkCountLow: 45,
  sparkMinZ: -1600,
  sparkMaxZ: -320,
  sparkMinSizePx: 3.5,
  sparkMaxSizePx: 9.5,
};
