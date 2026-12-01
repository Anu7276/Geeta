import { VIEWBOX, GLYPHS } from "../glyphs.js";
import { CONFIG } from "../intro.config.js";
import { RIBBON_CONFIG } from "./ribbon.config.js";
import { createRibbon } from "./ribbon.js";

const stage = document.getElementById("lab-stage");
stage.style.width = CONFIG.textWidth;

// 1. Build static SVG from GLYPHS[].d
const svgNS = "http://www.w3.org/2000/svg";
const svg = document.createElementNS(svgNS, "svg");
svg.setAttribute("viewBox", `${VIEWBOX.x} ${VIEWBOX.y} ${VIEWBOX.w} ${VIEWBOX.h}`);
svg.setAttribute("class", "intro-svg");
svg.setAttribute("role", "img");
svg.setAttribute("aria-label", "श्री कृष्णाय नमः");
svg.setAttribute("lang", "hi");

const glyphsGroup = document.createElementNS(svgNS, "g");
for (const glyph of GLYPHS) {
  const path = document.createElementNS(svgNS, "path");
  path.setAttribute("d", glyph.d);
  path.setAttribute("fill", "var(--ink-light)");
  glyphsGroup.appendChild(path);
}
svg.appendChild(glyphsGroup);
stage.appendChild(svg);

// 2. Build static flute <img> at final resting box
const fluteImg = document.createElement("img");
fluteImg.className = "intro-flute";
fluteImg.src = CONFIG.fluteSrc;
fluteImg.alt = "";
fluteImg.style.opacity = "1";
fluteImg.style.left = `${((CONFIG.fluteBox.x - VIEWBOX.x) / VIEWBOX.w) * 100}%`;
fluteImg.style.top = `${((CONFIG.fluteBox.y - VIEWBOX.y) / VIEWBOX.h) * 100}%`;
fluteImg.style.width = `${(CONFIG.fluteBox.w / VIEWBOX.w) * 100}%`;
stage.appendChild(fluteImg);

// 3. Create 3D Ribbon
const ribbon = createRibbon({ stage });
ribbon.setState({ head: 1, settle: 1, glint: 1 });

// Display raw texture tile in the debug strip
const texWrap = document.getElementById("lab-tex-wrap");
if (ribbon._textureReady) {
  ribbon._textureReady.then((res) => {
    if (res && res.canvas) {
      texWrap.appendChild(res.canvas);
    }
  });
}

// 4. Channel controls
const channels = ["head", "settle", "glint"];
const channelEls = {};
const R = { head: 1, settle: 1, glint: 1 };
let playTl = null;

for (const ch of channels) {
  const input = document.getElementById(`ctrl-${ch}`);
  const val = document.getElementById(`val-${ch}`);
  channelEls[ch] = { input, val };

  input.addEventListener("input", () => {
    if (playTl) {
      playTl.kill();
      playTl = null;
    }
    R[ch] = parseFloat(input.value);
    val.textContent = R[ch].toFixed(2);
    ribbon.setState({ [ch]: R[ch] });
  });
}

function syncChannelUI() {
  for (const ch of channels) {
    channelEls[ch].input.value = String(R[ch]);
    channelEls[ch].val.textContent = R[ch].toFixed(2);
  }
}

document.getElementById("btn-play").addEventListener("click", () => {
  if (playTl) playTl.kill();
  R.head = 0;
  R.settle = 0;
  R.glint = 0;
  syncChannelUI();
  ribbon.setState(R);

  const push = () => {
    syncChannelUI();
    ribbon.setState(R);
  };

  playTl = window.gsap.timeline({
    onComplete() {
      playTl = null;
    },
  });

  playTl
    .to(R, { head: 1, duration: 2.4, ease: "power2.inOut", onUpdate: push }, 0)
    .to(R, { settle: 1, duration: 1.8, ease: "expo.out", onUpdate: push }, 1.0)
    .to(R, { glint: 1, duration: 1.0, ease: "power1.inOut", onUpdate: push }, 2.1);
});

// 5. Geometry & marquee sliders
const PARAM_SLIDERS = [
  { id: "ctrl-marquee-speed", valId: "val-marquee-speed", key: "marqueeSpeed", decimals: 0 },
  { id: "ctrl-loops", valId: "val-loops", key: "loops", decimals: 2 },
  { id: "ctrl-pitch", valId: "val-pitch", key: "pitch", decimals: 0 },
  { id: "ctrl-ry", valId: "val-ry", key: "ry", decimals: 0 },
  { id: "ctrl-rz", valId: "val-rz", key: "rz", decimals: 0 },
  { id: "ctrl-tilt", valId: "val-tilt", key: "tiltDeg", decimals: 0 },
  { id: "ctrl-roll", valId: "val-roll", key: "rollDeg", decimals: 0 },
  { id: "ctrl-yaw", valId: "val-yaw", key: "yawDeg", decimals: 0 },
  { id: "ctrl-width", valId: "val-width", key: "widthDesign", decimals: 0 },
];

const layoutInit = ribbon.getLayout() || {};
for (const s of PARAM_SLIDERS) {
  const input = document.getElementById(s.id);
  const label = document.getElementById(s.valId);
  const initial = layoutInit[s.key] ?? RIBBON_CONFIG[s.key] ?? 0;
  input.value = String(initial);
  label.textContent = Number(initial).toFixed(s.decimals);

  input.addEventListener("input", () => {
    const num = parseFloat(input.value);
    label.textContent = num.toFixed(s.decimals);
    ribbon._updateParams({ [s.key]: num });
  });
}

// 6. Toggles & reference overlay
const ctrlRef = document.getElementById("ctrl-ref");
const valRef = document.getElementById("val-ref");
const refImg = document.getElementById("lab-ref-img");
const ctrlMarquee = document.getElementById("ctrl-marquee");
const ctrlIdle = document.getElementById("ctrl-idle");
const ctrlGlow = document.getElementById("ctrl-glow");
const ctrlSeam = document.getElementById("ctrl-seam");
const ctrlLanes = document.getElementById("ctrl-lanes");
const ctrlOrientTex = document.getElementById("ctrl-orient-tex");
const fpsEl = document.getElementById("lab-fps");
const metricsEl = document.getElementById("lab-metrics");

ctrlMarquee.checked = RIBBON_CONFIG.marqueeEnabled;
ctrlGlow.checked = RIBBON_CONFIG.glowEnabled;

ctrlRef.addEventListener("input", () => {
  const op = parseFloat(ctrlRef.value);
  valRef.textContent = op.toFixed(2);
  refImg.style.opacity = String(op);
});

ctrlMarquee.addEventListener("change", () => {
  ribbon._updateParams({ marqueeEnabled: ctrlMarquee.checked });
});

ctrlIdle.addEventListener("change", () => {
  ribbon.setIdle(ctrlIdle.checked);
});

ctrlGlow.addEventListener("change", () => {
  ribbon._updateParams({ glowEnabled: ctrlGlow.checked });
});

ctrlSeam.addEventListener("change", () => {
  ribbon._setSeamDebug(ctrlSeam.checked);
});

ctrlLanes.addEventListener("change", () => {
  ribbon._setLaneDebug(ctrlLanes.checked);
});

ctrlOrientTex.addEventListener("change", () => {
  ribbon._setOrientationTest(ctrlOrientTex.checked);
});

// 7. ?debug=1 band lines + measured bbox overlay + metrics readout
const isDebug = new URLSearchParams(window.location.search).has("debug");
const debugCanvas = document.getElementById("lab-debug-canvas");
const debugCtx = isDebug && debugCanvas ? debugCanvas.getContext("2d") : null;

function drawDebugOverlay(info) {
  if (!debugCtx || !info || !info.measuredBbox) return;
  const w = info.viewportW;
  const h = info.viewportH;
  if (debugCanvas.width !== w || debugCanvas.height !== h) {
    debugCanvas.width = w;
    debugCanvas.height = h;
  }
  debugCtx.clearRect(0, 0, w, h);

  // Target vertical band lines around the text
  debugCtx.save();
  debugCtx.strokeStyle = "rgba(250, 204, 21, 0.85)";
  debugCtx.lineWidth = 1.5;
  debugCtx.setLineDash([8, 5]);
  debugCtx.beginPath();
  debugCtx.moveTo(0, info.bandTopPx);
  debugCtx.lineTo(w, info.bandTopPx);
  debugCtx.moveTo(0, info.bandBottomPx);
  debugCtx.lineTo(w, info.bandBottomPx);
  debugCtx.stroke();

  // Measured coil bbox
  const b = info.measuredBbox;
  debugCtx.strokeStyle = "rgba(56, 189, 248, 0.9)";
  debugCtx.lineWidth = 2;
  debugCtx.setLineDash([]);
  debugCtx.strokeRect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
  debugCtx.restore();
}

function updateReadout() {
  const info = ribbon.getLayout();
  if (info) {
    fpsEl.textContent = `${info.fps || 0} fps`;
    const b = info.measuredBbox;
    const marginLine = b
      ? `band T:${b.topMarginPx.toFixed(0)}px (${b.topMarginPct.toFixed(1)}%) B:${b.bottomMarginPx.toFixed(0)}px (${b.bottomMarginPct.toFixed(1)}%)`
      : "";
    metricsEl.textContent =
      `viewport: ${Math.round(info.viewportW)}x${Math.round(info.viewportH)}  s: ${info.s.toFixed(3)}  vs: ${info.vs.toFixed(2)}\n` +
      `reachX: ${info.reachX.toFixed(0)}  pitch: ${info.pitch.toFixed(0)}  loops: ${info.loops}\n` +
      `width: ${info.widthPx.toFixed(1)}px  DPR: ${info.dpr.toFixed(2)}  tier: ${info.tier}\n` +
      `avgAngle: ${info.avgStrandAngleDeg.toFixed(1)}°  switches: ${info.switchingPointCount}\n` +
      `fps: ${info.fps || 0}  frame: ${info.frameMs.toFixed(2)} ms` +
      (marginLine ? `\n${marginLine}` : "");
    if (isDebug) drawDebugOverlay(info);
  }
  requestAnimationFrame(updateReadout);
}
requestAnimationFrame(updateReadout);
