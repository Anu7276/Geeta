export const CONFIG = {
  textWidth: "min(72vw, 1000px)", // width of the SVG text on screen
  cursorSizePx: 40,               // rendered cursor size
  speedUnitsPerSec: 6500,         // pen speed along strokes, in viewBox units/sec (total pen path is about 21,000 units, so about 3.3s)
  hopSpeed: 14000,                // cursor speed when jumping between strokes (units/sec)
  hopMinSec: 0.03,                // min duration of a jump
  hopMaxSec: 0.14,                // max duration of a jump
  startDelaySec: 0.35,            // pause before writing starts
  cursorFadeInSec: 0.25,          // duration of cursor fade in at start
  cursorFadeOutSec: 0.3,          // duration of cursor fade out at end of writing
  holdSec: 0.7,                   // hold finished text before exit
  exitSec: 0.8,                   // dark to white transition

  fluteSrc: "assets/flute.png",
  // Final resting box of the flute, in the SAME viewBox units as glyphs.js (scales with the text)
  fluteBox: { x: 1273, y: -2080, w: 3334, h: 1567 },
  fluteDelaySec: 0.15,            // wait after writing ends before the flute starts moving
  fluteSlideSec: 2.2,             // duration of the slide-in (slower = smoother)
  fluteEase: "power2.inOut",      // gentle start and gentle stop

  ribbonEnabled: true,
  ribbonStartOffsetSec: -1.05,    // relative to the flute landing time
  ribbonHeadSec: 2.8,
  ribbonHeadEase: "power2.inOut",
  ribbonSettleDelaySec: 1.0,
  ribbonSettleSec: 1.8,
  ribbonSettleEase: "expo.out",
  ribbonGlintAtSec: 2.1,
  ribbonGlintSec: 1.0,
  ribbonHoldSec: 0.6,             // hold after the ribbon completes, before exit
  ribbonFadeOutFrac: 0.5,         // ribbon fades over this fraction of exitSec, like the flute

  spaceEnabled: true,
  spaceRevealSec: 2.2,
  spaceRevealEase: "power2.out",

  galaxyEnabled: true,
  fgDissolveSec: 2.5,
  fgDissolveLiftPx: -10,
  fgDissolveBlurPx: 4,
  galaxyRevealSec: 1.5,
  galaxyFormSec: 3.6,
};
