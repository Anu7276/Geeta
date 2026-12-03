/**
 * Configuration for the Milky Way galaxy formation layer (Stage 3).
 */
export const GALAXY_CONFIG = {
  // Depth & 3D tilt (behind ribbon z > -100, in front of base space z <= -320)
  z: -280,
  tiltDeg: 58,                // Tilted 3D perspective (0 = face-on, 90 = edge-on)
  rollDeg: -14,               // Subtle diagonal framing
  radiusViewportFrac: 0.42,   // Galaxy radius as fraction of min(vw, vh)

  // Particle counts by quality tier
  countHigh: 6000,
  countMid: 3200,
  countLow: 1400,

  // Spiral structure
  arms: 4,                    // 2 major + 2 minor logarithmic spiral arms
  armSwirl: 3.8,              // Spiral tightness
  coreFrac: 0.22,             // Fraction of particles in central bulge
  coreRadiusFrac: 0.18,       // Core radius relative to galaxy radius

  // Motion
  ambientSpinSpeed: 0.035,    // Slow peaceful rotation (rad/sec)
  formationOrbitTurns: 0.65,  // Extra orbital swirl during convergence
  shimmerSpeed: 1.3,
};

