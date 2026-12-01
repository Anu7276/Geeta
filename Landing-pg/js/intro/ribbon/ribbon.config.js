/**
 * Configuration for the 3D Sanskrit Ribbon.
 * Vertical band ratios are relative to stageH (~311px at a 1000px-wide stage)
 * so the ribbon frames the text tightly at every viewport size.
 */
export const RIBBON_CONFIG = {
  // Responsive layout & vertical band ratios
  textHalf: 500,              // Half-width of text in design units
  reachRatio: 0.90,           // Outer reach as fraction of viewHalf
  reachMinMult: 1.15,         // Min outer reach as multiple of textHalf
  reachMaxMult: 2.0,          // Max outer reach as multiple of textHalf
  bandTopRatio: 0.59,         // Band top = textCenterY - bandTopRatio * stageH
  bandBottomRatio: 0.65,      // Band bottom = textCenterY + bandBottomRatio * stageH
  vsMin: 0.25,                // Min vertical scale (allows tight band fit)
  vsMax: 1.25,                // Max vertical scale
  widthStageRatio: 0.056,     // Ribbon width as fraction of stageWidth
  widthMinPx: 22,             // Min ribbon width in CSS px
  widthMaxPx: 64,             // Max ribbon width in CSS px
  mobileBreakpointPx: 600,    // Viewport width below which loops drops to 2
  mobileLoops: 2,
  desktopLoops: 2.5,

  // Baseline coil orientation & radii (at vs = 1)
  loops: 2.5,
  theta0: Math.PI,            // Start upper/back at left extreme
  ry: 170,                    // Baseline local Y radius
  rz: 300,                    // Baseline local Z radius
  tiltDeg: 50,                // Rotation about X (degrees)
  rollDeg: 6,                 // Rotation about Z (degrees)
  yawDeg: 6,                  // Rotation about Y (degrees)
  centerOffsetY: 0,

  // Lead-in & lead-out sampling
  leadInSamples: 60,
  leadOutSamples: 60,
  samplesPerLoop: 180,

  // Band, tip taper & texture mapping
  width: 56,                  // Design-unit width (recomputed by computeLayout)
  tileWorldLength: 560,       // World units per texture tile repeat
  tipTaperFrac: 1.2,          // Head tip tapers to a soft point over tipTaperFrac * width
  tipGlowFrac: 0.06,          // Short white-hot highlight fade behind head (fraction of total arc)
  glintWidthFrac: 0.08,       // Glint band width as fraction of total arc
  glintBoost: 1.6,            // Text/edge intensity multiplier inside glint

  // Marquee text scroll
  marqueeEnabled: true,
  marqueeSpeed: 110,          // Design units/sec
  marqueeEntranceBoost: 2.0,  // Speed multiplier at start, easing to 1.0 with settle

  // Settle choreography
  settleRadiusMult: 1.15,     // Coil radii multiplier at settle=0 -> 1.0
  settlePitchMult: 1.08,      // Pitch/reach multiplier at settle=0 -> 1.0
  settleDollyMult: 1.12,      // Camera distance multiplier at settle=0 -> 1.0
  settleYawDeg: -2.5,         // Camera yaw offset at settle=0 -> 0
  ribbonSettleScale: false,   // Optional: scale stage + canvases 1.03 -> 1.0 during settle

  // Texture appearance
  texWidth: 2048,
  texHeight: 256,
  mantraText: "ॐ नमो भगवते वासुदेवाय ॥",
  fontFamily: "Amita",
  fontWeight: "700",
  fontSizePx: 92,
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
  zSoftWidth: 20.0,           // Soft z-seam ramp half-width [-20, +20]

  // Halo mesh
  glowEnabled: true,
  haloWidthMult: 1.4,
  haloOpacity: 0.24,

  // Particles (quality tier "high" only)
  maxParticles: 140,

  // Idle motion
  idleNormalAmp: 4.5,
  idleTwistDeg: 3.0,
  idlePeriodSec: 7.5,
  idleGlintPeriodSec: 5.0,
  lowTierFps: 30,

  // Camera & adaptive quality
  fovDeg: 30,
  maxDpr: 1.5,
  midDpr: 1.25,
  lowDpr: 1.0,
};
