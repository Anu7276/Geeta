/**
 * Configuration for the 3D Sanskrit Ribbon (helical coil along the text).
 * All spatial dimensions are in design units calibrated to a 1000px-wide stage.
 */
export const RIBBON_CONFIG = {
  // Helical coil geometry
  loops: 2.5,                 // Number of helical turns (2.0 - 3.0)
  theta0: Math.PI,            // Start angle (PI = upper/back at left, finishes lower/front at right)
  x0: -520,                   // Helix start X (design units)
  pitch: 420,                 // Axial advance per turn (design units)
  ry: 170,                    // Local Y radius (design units)
  rz: 300,                    // Local Z radius (design units)
  tiltDeg: 50,                // Rotation about X (degrees; near side moves down, far side up)
  rollDeg: 6,                 // Rotation about Z (degrees; axis rises slightly to the right)
  yawDeg: 6,                  // Rotation about Y (degrees; perspective asymmetry)
  centerOffsetY: 0,           // Vertical offset relative to stage center (design units)

  // Lead-in curve (C1-continuous entry from beyond left edge)
  leadInStartX: -1180,        // Start X beyond left viewport edge
  leadInStartYOffset: 30,     // Start Y offset relative to coil start P0.y
  leadInStartZOffset: -60,    // Start Z offset relative to coil start P0.z
  leadInSamples: 60,          // Sample count for lead-in segment
  samplesPerLoop: 180,        // Sample count per helical turn

  // Ribbon band & texture mapping
  width: 56,                  // Ribbon width in design units
  tileWorldLength: 560,       // World units per texture tile repeat
  growLength: 320,            // Arc length over which width grows from thin line to full width
  minWidthFrac: 0.03,         // Tip width fraction at the growing head

  // Texture appearance
  texWidth: 2048,
  texHeight: 256,
  mantraText: "ॐ नमो भगवते वासुदेवाय ॥",
  fontFamily: "Amita",
  fontWeight: "700",
  fontSizePx: 92,             // ~36-40% of 256px canvas height, with generous padding
  textColorTop: "#ffe9a8",
  textColorMid: "#f5c66a",
  textColorBot: "#ffb347",

  // Material & shader look
  baseAlphaMin: 0.10,
  baseAlphaMax: 0.16,
  edgeWidth: 0.06,            // Soft gold edge glow width (fraction of v)
  emissiveBoost: 1.45,        // Text & lotus luminance multiplier
  farAlphaScale: 0.62,        // Alpha multiplier on the far side (z < 0)
  farDimScale: 0.78,          // Brightness multiplier on the far side (z < 0)
  zOverlap: 1.2,              // World-unit overlap at z=0 to prevent hairline seam

  // Idle motion
  idleNormalAmp: 4.5,         // Max normal displacement (design units, <= 6)
  idleTwistDeg: 3.0,          // Max twist angle (degrees, <= 4)
  idlePeriodSec: 7.5,         // Slow period (6-9s)

  // Camera & rendering
  fovDeg: 30,
  maxDpr: 1.5,                // Capped at 1.5 (or 2 on high-core hi-DPI devices)
  glowEnabled: true,          // CSS drop-shadow glow on canvases
  glowFilter: "drop-shadow(0 0 6px rgba(255, 190, 90, 0.55))",
};
