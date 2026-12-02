/**
 * Configuration for the 3D Sanskrit Ribbon (Revision 10 finishing pass).
 * Spatial units: 1 U = stageW * inkWidthRatio (text ink width).
 */
export const RIBBON_CONFIG = {
  // Path & responsive scale
  inkWidthRatio: 0.98,        // 1 U = stageW * 0.98
  widthU: 0.055,              // Band width w0 in U
  widthMinPx: 20,             // Min ribbon width in CSS px
  widthMaxPx: 64,             // Max ribbon width in CSS px
  tileWidthMult: 8.0,         // Tile length (~0.44 U) so each run shows >= 1 full phrase
  safeMarginFrac: 0.05,       // Vertical viewport 5% safety fit
  bleedEdges: true,           // Edge-to-edge bleed (false keeps free-tip look)
  leadOutTargetAngleDeg: 3.0, // Slightly rising right exit heading (deg)
  leadOutBlendLenU: 0.15,     // Arc length over which tail blends to +3 deg
  textRunAFromEdge: true,     // Extend Run A to start at the left visible edge

  // 50 waypoints in text units U (idx 0 = start top-left, idx 49 = end bottom-right)
  waypoints: [
    [-0.584, 0.182], [-0.469, 0.18], [-0.336, 0.184], [-0.202, 0.185], [-0.096, 0.18],
    [-0.011, 0.167], [0.036, 0.142], [0.031, 0.111], [-0.024, 0.089], [-0.131, 0.08],
    [-0.256, 0.082], [-0.371, 0.078], [-0.464, 0.062], [-0.522, 0.027], [-0.553, -0.027],
    [-0.556, -0.08], [-0.533, -0.124], [-0.478, -0.154], [-0.389, -0.154], [-0.291, -0.147],
    [-0.193, -0.136], [-0.104, -0.116], [-0.024, -0.084], [0.056, -0.06], [0.136, -0.036],
    [0.216, -0.012], [0.296, 0.024], [0.367, 0.062], [0.438, 0.089], [0.509, 0.093],
    [0.562, 0.067], [0.591, 0.013], [0.573, -0.04], [0.518, -0.084], [0.42, -0.12],
    [0.313, -0.147], [0.198, -0.166], [0.091, -0.178], [0.036, -0.184], [0.004, -0.198],
    [-0.01, -0.22], [0.008, -0.239], [0.056, -0.252], [0.127, -0.257], [0.224, -0.253],
    [0.331, -0.242], [0.438, -0.238], [0.544, -0.245], [0.624, -0.259], [0.653, -0.268],
  ],
  twistTurnIndices: [6.5, 31.0, 40.0],
  minRadiusOrdU: 0.080,
  minRadiusTwistU: 0.055,     // Open elliptical turns (never tighter than band width)
  minSamples: 950,
  maxSamples: 1200,
  samplesPer90Deg: 24,        // >= 24 samples per 90 deg at twist turns
  profileSigmaWidths: 0.5,    // Smooth profile transitions

  // Band shape: tapers & gentle elliptical turns (no pinched waist)
  startTaperU: 0.10,          // 0 -> w0 over first 0.10 U (smootherstep)
  endTaperU: 0.30,            // w0 -> 0 over last 0.30 U (smootherstep)
  pinchAmount: 0.82,          // Gentle narrowing (no pinched crease)
  pinchHalfWidths: 2.2,       // Smooth over ±2.2 * w0 of arc length
  twistPeakDeg: 38,           // Graceful 3D turn (~0.79 projected width)

  // Layering & depth
  useFrontCanvas: false,
  zStartU: -0.10,
  zSpanU: 0.06,

  // Four text runs (1.2w fade at ends; Run A from left edge, Run D to right edge)
  textRuns: [
    { name: "Run A", start: 1.3, end: 4.6, flip: 0 },
    { name: "Run B", start: 17.3, end: 21.0, flip: 0 },
    { name: "Run C", start: 34.0, end: 37.3, flip: 1 },
    { name: "Run D", start: 43.2, end: 48.2, flip: 0, toEdge: true },
  ],
  textFadeWidths: 1.2,

  // Band, tip highlight & glint
  width: 53.9,
  tileWorldLength: 431,
  tipTaperFrac: 1.2,
  tipGlowFrac: 0.06,
  glintWidthFrac: 0.08,
  glintBoost: 1.6,

  // Marquee text scroll (2.0x boost easing to calm 70 design units/s)
  marqueeEnabled: true,
  marqueeSpeed: 70,
  marqueeIdleSpeed: 70,
  marqueeEntranceBoost: 2.0,

  // Settle choreography
  settleScale: 1.06,
  settleDollyMult: 1.04,
  settleYawDeg: -1.0,
  ribbonSettleScale: false,

  // Texture appearance (Amita Bold, #ffd21f, single lotus between phrases)
  texWidth: 2048,
  texHeight: 256,
  mantraText: "ॐ नमो भगवते वासुदेवाय ॥",
  fontFamily: "Amita",
  fontWeight: "700",
  fontSizePx: 118,
  textColor: "#ffd21f",

  // Glassy amber material & colour stops
  rimStop: 0.03,
  rimColor: "#ffe68a",
  rimAlpha: 0.92,
  centerAlpha: 0.22,
  specularV: 0.30,
  specularIntensity: 0.35,
  twistHotRatio: 0.70,
  twistHotMix: 0.60,
  backDim: 0.70,
  emissiveBoost: 1.35,
  zSoftWidth: 16.0,

  // Halo mesh (1.9x width, orange (255,140,0), peak 0.28, MAX blending)
  glowEnabled: true,
  haloWidthMult: 1.9,
  haloOpacity: 0.28,
  haloFalloffWidth: 0.30,

  // Sparkle dust (tier "high" only, merged head trail + edge dust)
  maxParticles: 140,

  // Idle silk flutter (damped to 40% on text-bearing runs)
  idleTwistDeg: 2.2,
  idleFlutterAmpU: 0.006,
  idleFlutterWaveU: 0.9,
  idleTextDamp: 0.40,
  idlePeriodSec: 7.0,
  idleGlintPeriodSec: 5.0,
  lowTierFps: 30,

  // Exit timings
  exitGlowSec: 0.25,
  exitBodySec: 0.35,

  // Camera & adaptive quality
  fovDeg: 30,
  maxDpr: 1.5,
  midDpr: 1.25,
  lowDpr: 1.0,
};
