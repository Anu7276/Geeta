/**
 * Configuration for the 3D Sanskrit Ribbon (cursive 3-loop path, left to right).
 * Spatial units: 1 U = stageW * inkWidthRatio (text ink width).
 */
export const RIBBON_CONFIG = {
  // Path & responsive scale
  inkWidthRatio: 0.98,        // 1 U = stageW * 0.98
  widthU: 0.060,              // Band width in U
  widthMinPx: 22,             // Min ribbon width in CSS px
  widthMaxPx: 64,             // Max ribbon width in CSS px
  tileWidthMult: 7.5,         // Tile world length = 7.5 * width
  safeMarginFrac: 0.05,       // Vertical viewport margin (5% top/bottom)

  // 67 waypoints in text units U (origin = text/stage centre, x right, y up)
  waypoints: [
    [-0.791, -0.125], [-0.709, -0.102], [-0.652, -0.083], [-0.578, -0.049], [-0.505, -0.017],
    [-0.431, 0.016], [-0.382, 0.042], [-0.333, 0.069], [-0.292, 0.085], [-0.264, 0.081],
    [-0.258, 0.059], [-0.266, 0.024], [-0.286, -0.017], [-0.312, -0.058], [-0.342, -0.097],
    [-0.366, -0.123], [-0.32, -0.092], [-0.26, -0.06], [-0.211, -0.042], [-0.162, -0.025],
    [-0.113, -0.004], [-0.064, 0.017], [-0.015, 0.041], [0.034, 0.063], [0.083, 0.081],
    [0.128, 0.092], [0.149, 0.094], [0.155, 0.069], [0.149, 0.037], [0.132, 0.0],
    [0.106, -0.037], [0.074, -0.074], [0.034, -0.107], [-0.015, -0.145], [-0.056, -0.166],
    [-0.092, -0.172], [-0.062, -0.11], [-0.035, -0.087], [-0.002, -0.068], [0.038, -0.051],
    [0.083, -0.033], [0.132, -0.015], [0.181, 0.0], [0.23, 0.025], [0.279, 0.051],
    [0.328, 0.074], [0.377, 0.092], [0.426, 0.11], [0.455, 0.119], [0.479, 0.1],
    [0.489, 0.061], [0.482, 0.025], [0.463, -0.007], [0.435, -0.043], [0.402, -0.069],
    [0.369, -0.096], [0.33, -0.127], [0.284, -0.142], [0.337, -0.088], [0.386, -0.064],
    [0.435, -0.045], [0.5, -0.025], [0.574, -0.011], [0.623, -0.001], [0.672, 0.007],
    [0.721, 0.014], [0.802, 0.028],
  ],
  tipIndices: [15, 35, 57],   // Hairpin tip indices at bottom of each loop
  topIndices: [9, 26, 48],    // Loop top indices
  minRadiusW: 0.80,           // Minimum bend radius R(s) >= minRadiusW * width
  minSamples: 900,            // Adaptive curvature-proportional sampling min
  maxSamples: 1200,           // Adaptive curvature-proportional sampling max
  samplesPer90Deg: 18,        // >= 16 samples per 90 deg of turning

  // Frames, depth & text-bearing mask
  baseTiltDeg: 15,            // Base twist about T for subtle 3D feel
  tipTwistDeg: 50,            // Peak twist at bottom tips (deg; >= 0.5x projected width)
  topTwistDeg: 25,            // Peak twist at loop tops (deg)
  twistWidths: 3.5,           // Smootherstep twist ramp ±3.5 widths
  depthAmpU: 0.07,            // z = +A on rising strands, -A on return strands (in U)
  depthTransWidths: 3.0,      // Smooth z transition over ±3.0 widths (aligned with twist)
  frontSign: 1,               // +1: rising strands in front; -1: flips front/back
  textMinCos: 0.35,           // T_s.x > 0.35 * |T_s| (~±70 deg) for text-bearing strands
  textMinRunU: 0.12,          // Hide any visible text run shorter than 0.12 U
  returnDim: 0.65,            // Return strand surface/edge alpha multiplier

  // Band, tip taper & texture mapping
  width: 58.8,                // Design-unit width (recomputed by computeLayout)
  tileWorldLength: 441,       // Recomputed as tileWidthMult * width
  tipTaperFrac: 1.2,          // Head tip tapers to a soft point over tipTaperFrac * width
  tipGlowFrac: 0.06,          // Short white-hot highlight fade behind head
  glintWidthFrac: 0.08,       // Glint band width as fraction of total arc
  glintBoost: 1.6,            // Text/edge intensity multiplier inside glint

  // Marquee text scroll
  marqueeEnabled: true,
  marqueeSpeed: 110,          // Design units/sec
  marqueeEntranceBoost: 2.0,  // Speed multiplier at start, easing to 1.0 with settle

  // Settle choreography
  settleScale: 1.10,          // Waypoints scaled 1.10 -> 1.00 about origin
  settleDollyMult: 1.06,      // Halved camera dolly (1.06 -> 1.00)
  settleYawDeg: -1.25,        // Halved camera yaw (-1.25 -> 0)
  ribbonSettleScale: false,

  // Texture appearance (Amita Bold, ~52% of band width)
  texWidth: 2048,
  texHeight: 256,
  mantraText: "ॐ नमो भगवते वासुदेवाय ॥",
  fontFamily: "Amita",
  fontWeight: "700",
  fontSizePx: 118,            // ~52% visual height on 256px canvas
  textColorTop: "#ffe9a8",
  textColorMid: "#f5c66a",
  textColorBot: "#ffb347",

  // Material & shader look
  baseAlphaMin: 0.10,
  baseAlphaMax: 0.16,
  edgeWidth: 0.06,
  emissiveBoost: 1.45,
  farAlphaScale: 0.62,
  farDimScale: 0.78,
  zSoftWidth: 16.0,

  // Halo mesh
  glowEnabled: true,
  haloWidthMult: 1.4,
  haloOpacity: 0.24,

  // Particles (quality tier "high" only)
  maxParticles: 140,

  // Idle motion (subtle z + twist breathing only, no 2D layout drift)
  idleTwistDeg: 2.5,          // <= 3 deg
  idleZAmpU: 0.008,           // <= 0.01 U
  idlePeriodSec: 7.5,
  idleGlintPeriodSec: 5.0,
  lowTierFps: 30,

  // Camera & adaptive quality
  fovDeg: 30,
  maxDpr: 1.5,
  midDpr: 1.25,
  lowDpr: 1.0,
};
