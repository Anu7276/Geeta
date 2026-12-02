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
    .to(R, { head: 1, duration: CONFIG.ribbonHeadSec, ease: CONFIG.ribbonHeadEase, onUpdate: push }, 0)
    .to(R, { settle: 1, duration: CONFIG.ribbonSettleSec, ease: CONFIG.ribbonSettleEase, onUpdate: push }, CONFIG.ribbonSettleDelaySec)
    .to(R, { glint: 1, duration: CONFIG.ribbonGlintSec, ease: "power1.inOut", onUpdate: push }, CONFIG.ribbonGlintAtSec);
});

// 5. Path & marquee sliders
const PARAM_SLIDERS = [
  { id: "ctrl-marquee-speed", valId: "val-marquee-speed", key: "marqueeIdleSpeed", decimals: 0 },
  { id: "ctrl-widthu", valId: "val-widthu", key: "widthU", decimals: 3 },
  { id: "ctrl-start-taper", valId: "val-start-taper", key: "startTaperU", decimals: 2 },
  { id: "ctrl-end-taper", valId: "val-end-taper", key: "endTaperU", decimals: 2 },
  { id: "ctrl-pinch", valId: "val-pinch", key: "pinchAmount", decimals: 2 },
  { id: "ctrl-depth", valId: "val-depth", key: "zSpanU", decimals: 3 },
];

for (const s of PARAM_SLIDERS) {
  const input = document.getElementById(s.id);
  const label = document.getElementById(s.valId);
  const initial = RIBBON_CONFIG[s.key] ?? 0;
  input.value = String(initial);
  label.textContent = Number(initial).toFixed(s.decimals);

  input.addEventListener("input", () => {
    const num = parseFloat(input.value);
    label.textContent = num.toFixed(s.decimals);
    if (s.key === "widthU") {
      const info = ribbon.getLayout();
      const stageW = info?.stageW || 1000;
      const widthPx = Math.min(Math.max(stageW * RIBBON_CONFIG.inkWidthRatio * num, RIBBON_CONFIG.widthMinPx), RIBBON_CONFIG.widthMaxPx);
      const widthDesign = widthPx / (stageW / 1000);
      ribbon._updateParams({ widthU: num, widthDesign, tileWorldLength: RIBBON_CONFIG.tileWidthMult * widthDesign });
    } else {
      ribbon._updateParams({ [s.key]: num });
    }
  });
}

// 6. Toggles & reference overlay aligned to live text
const ctrlRef = document.getElementById("ctrl-ref");
const valRef = document.getElementById("val-ref");
const refImg = document.getElementById("lab-ref-img");
const ctrlBleed = document.getElementById("ctrl-bleed");
const ctrlMarquee = document.getElementById("ctrl-marquee");
const ctrlIdle = document.getElementById("ctrl-idle");
const ctrlGlow = document.getElementById("ctrl-glow");
const ctrlEdgeGlow = document.getElementById("ctrl-edge-glow");
const ctrlTipGlow = document.getElementById("ctrl-tip-glow");
const ctrlWireframe = document.getElementById("ctrl-wireframe");
const ctrlSeam = document.getElementById("ctrl-seam");
const ctrlLanes = document.getElementById("ctrl-lanes");
const ctrlOrientTex = document.getElementById("ctrl-orient-tex");
const labOverlay = document.getElementById("lab-overlay");
const fpsEl = document.getElementById("lab-fps");
const metricsEl = document.getElementById("lab-metrics");

ctrlBleed.checked = RIBBON_CONFIG.bleedEdges;
ctrlMarquee.checked = RIBBON_CONFIG.marqueeEnabled;
ctrlGlow.checked = RIBBON_CONFIG.glowEnabled;

function alignReferenceOverlay() {
  if (!refImg.naturalWidth) return;
  const stageRect = stage.getBoundingClientRect();
  const liveInkWidth = stageRect.width * RIBBON_CONFIG.inkWidthRatio;
  const imgScale = liveInkWidth / 1125;
  const centerX = stageRect.left + stageRect.width * 0.5;
  const centerY = stageRect.top + stageRect.height * 0.5;
  refImg.style.left = `${centerX - 727.5 * imgScale}px`;
  refImg.style.top = `${centerY - 305 * imgScale}px`;
  refImg.style.width = `${refImg.naturalWidth * imgScale}px`;
  refImg.style.height = "auto";
}
refImg.addEventListener("load", alignReferenceOverlay);
window.addEventListener("resize", alignReferenceOverlay);

ctrlRef.addEventListener("input", () => {
  const op = parseFloat(ctrlRef.value);
  valRef.textContent = op.toFixed(2);
  alignReferenceOverlay();
  refImg.style.opacity = String(op);
});

ctrlBleed.addEventListener("change", () => {
  ribbon._updateParams({ bleedEdges: ctrlBleed.checked });
  ribbon.resize();
});
ctrlMarquee.addEventListener("change", () => ribbon._updateParams({ marqueeEnabled: ctrlMarquee.checked }));
ctrlIdle.addEventListener("change", () => ribbon.setIdle(ctrlIdle.checked));
ctrlGlow.addEventListener("change", () => ribbon._updateParams({ glowEnabled: ctrlGlow.checked }));
ctrlEdgeGlow.addEventListener("change", () => ribbon._setIsolateFlags({ edgeGlow: ctrlEdgeGlow.checked }));
ctrlTipGlow.addEventListener("change", () => ribbon._setIsolateFlags({ tipGlow: ctrlTipGlow.checked }));
ctrlWireframe.addEventListener("change", () => ribbon._setWireframe(ctrlWireframe.checked));
ctrlSeam.addEventListener("change", () => ribbon._setSeamDebug(ctrlSeam.checked));
ctrlLanes.addEventListener("change", () => ribbon._setLaneDebug(ctrlLanes.checked));
ctrlOrientTex.addEventListener("change", () => ribbon._setOrientationTest(ctrlOrientTex.checked));

// Twist Turn Inspector (3x zoom)
let activeTurn = "reset";
function applyTurnZoom() {
  if (activeTurn === "reset") {
    labOverlay.style.transform = "";
    labOverlay.style.transformOrigin = "";
    return;
  }
  const info = ribbon.getLayout();
  if (!info || !info.twistTurnPointsU) return;
  const idx = parseInt(activeTurn.split("-")[1], 10);
  const pt = info.twistTurnPointsU[idx];
  if (!pt) return;
  const [sx, sy] = uToScreen(pt[0], pt[1], info);
  const zoom = 3;
  labOverlay.style.transformOrigin = "0 0";
  labOverlay.style.transform = `translate(${info.viewportW * 0.5 - sx * zoom}px, ${info.viewportH * 0.5 - sy * zoom}px) scale(${zoom})`;
}

document.getElementById("lab-turn-grid").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-turn]");
  if (!btn) return;
  activeTurn = btn.dataset.turn;
  for (const el of document.querySelectorAll(".lab-turn-btn")) {
    el.classList.toggle("is-active", el === btn);
  }
  applyTurnZoom();
});
window.addEventListener("resize", applyTurnZoom);

// 7. ?debug=1 centerline, waypoint indices, 3 text runs, 3 twist turns & metrics
const isDebug = new URLSearchParams(window.location.search).has("debug");
const debugCanvas = document.getElementById("lab-debug-canvas");
const debugCtx = isDebug && debugCanvas ? debugCanvas.getContext("2d") : null;

function uToScreen(ux, uy, info) {
  const uPx = info.stageW * RIBBON_CONFIG.inkWidthRatio * (info.layoutScale ?? 1);
  const cx = info.viewportW * 0.5 + info.dx;
  const cy = info.viewportH * 0.5 + info.dy;
  return [cx + ux * uPx, cy - uy * uPx];
}

function drawDebugOverlay(info) {
  if (!debugCtx || !info || !info.centerlineU) return;
  const w = info.viewportW;
  const h = info.viewportH;
  if (debugCanvas.width !== w || debugCanvas.height !== h) {
    debugCanvas.width = w;
    debugCanvas.height = h;
  }
  debugCtx.clearRect(0, 0, w, h);

  debugCtx.save();
  // Centerline
  debugCtx.strokeStyle = "rgba(56, 189, 248, 0.85)";
  debugCtx.lineWidth = 2;
  debugCtx.beginPath();
  for (let i = 0; i < info.centerlineU.length; i++) {
    const [sx, sy] = uToScreen(info.centerlineU[i][0], info.centerlineU[i][1], info);
    if (i === 0) debugCtx.moveTo(sx, sy);
    else debugCtx.lineTo(sx, sy);
  }
  debugCtx.stroke();

  // Three text runs
  if (info.runRangesU && info.samplePosU) {
    for (const rr of info.runRangesU) {
      debugCtx.strokeStyle = rr.flip > 0.5 ? "rgba(251, 146, 60, 0.9)" : "rgba(74, 222, 128, 0.9)";
      debugCtx.lineWidth = 4;
      debugCtx.beginPath();
      for (let i = rr.i0; i <= rr.i1; i++) {
        const [sx, sy] = uToScreen(info.samplePosU[i * 2], info.samplePosU[i * 2 + 1], info);
        if (i === rr.i0) debugCtx.moveTo(sx, sy);
        else debugCtx.lineTo(sx, sy);
      }
      debugCtx.stroke();
    }
  }

  // Three twist turns
  if (info.twistTurnPointsU) {
    debugCtx.fillStyle = "#f43f5e";
    debugCtx.font = "bold 11px monospace";
    const labels = ["6.5", "31", "40"];
    for (let i = 0; i < info.twistTurnPointsU.length; i++) {
      const [tx, ty] = uToScreen(info.twistTurnPointsU[i][0], info.twistTurnPointsU[i][1], info);
      debugCtx.beginPath();
      debugCtx.arc(tx, ty, 5, 0, Math.PI * 2);
      debugCtx.fill();
      debugCtx.fillText(`twist ${labels[i]}`, tx + 7, ty + 4);
    }
  }

  // Waypoint indices
  debugCtx.fillStyle = "rgba(255, 255, 255, 0.65)";
  debugCtx.font = "9px monospace";
  for (let i = 0; i < RIBBON_CONFIG.waypoints.length; i += 2) {
    const [wx, wy] = uToScreen(RIBBON_CONFIG.waypoints[i][0], RIBBON_CONFIG.waypoints[i][1], info);
    debugCtx.fillText(String(i), wx + 3, wy - 3);
  }
  debugCtx.restore();
}

function updateReadout() {
  const info = ribbon.getLayout();
  if (info) {
    fpsEl.textContent = `${info.fps || 0} fps`;
    metricsEl.textContent =
      `viewport: ${Math.round(info.viewportW)}x${Math.round(info.viewportH)}  s: ${info.s.toFixed(3)}\n` +
      `minR ord: ${info.minROrdU.toFixed(3)} U  twist: ${info.minRTwistU.toFixed(3)} U\n` +
      `maxDev: ${info.maxDeviationU.toFixed(4)} U  len: ${info.pathLengthU.toFixed(2)} U\n` +
      `width: ${info.widthPx.toFixed(1)}px  minProjW: ${info.minProjWidthRatio.toFixed(2)}\n` +
      `DPR: ${info.dpr.toFixed(2)}  tier: ${info.tier}  fps: ${info.fps || 0} (${info.frameMs.toFixed(2)}ms)`;
    if (isDebug) drawDebugOverlay(info);
  }
  requestAnimationFrame(updateReadout);
}
requestAnimationFrame(updateReadout);
