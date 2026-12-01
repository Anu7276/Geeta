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
ribbon.setProgress(1);

// Display raw texture tile in the debug strip
const texWrap = document.getElementById("lab-tex-wrap");
if (ribbon._textureReady) {
  ribbon._textureReady.then((res) => {
    if (res && res.canvas) {
      texWrap.appendChild(res.canvas);
    }
  });
}

// 4. Wire UI controls
const ctrlProgress = document.getElementById("ctrl-progress");
const valProgress = document.getElementById("val-progress");
const btnPlay = document.getElementById("btn-play");
const ctrlRef = document.getElementById("ctrl-ref");
const valRef = document.getElementById("val-ref");
const refImg = document.getElementById("lab-ref-img");
const ctrlIdle = document.getElementById("ctrl-idle");
const ctrlGlow = document.getElementById("ctrl-glow");
const ctrlSeam = document.getElementById("ctrl-seam");
const fpsEl = document.getElementById("lab-fps");

const PARAM_SLIDERS = [
  { id: "ctrl-loops", valId: "val-loops", key: "loops", decimals: 2 },
  { id: "ctrl-pitch", valId: "val-pitch", key: "pitch", decimals: 0 },
  { id: "ctrl-ry", valId: "val-ry", key: "ry", decimals: 0 },
  { id: "ctrl-rz", valId: "val-rz", key: "rz", decimals: 0 },
  { id: "ctrl-tilt", valId: "val-tilt", key: "tiltDeg", decimals: 0 },
  { id: "ctrl-roll", valId: "val-roll", key: "rollDeg", decimals: 0 },
  { id: "ctrl-yaw", valId: "val-yaw", key: "yawDeg", decimals: 0 },
  { id: "ctrl-width", valId: "val-width", key: "width", decimals: 0 },
];

for (const s of PARAM_SLIDERS) {
  const input = document.getElementById(s.id);
  const label = document.getElementById(s.valId);
  const initial = RIBBON_CONFIG[s.key];
  input.value = String(initial);
  label.textContent = initial.toFixed(s.decimals);

  input.addEventListener("input", () => {
    const num = parseFloat(input.value);
    label.textContent = num.toFixed(s.decimals);
    ribbon._updateParams({ [s.key]: num });
  });
}

ctrlGlow.checked = RIBBON_CONFIG.glowEnabled;

let entranceTween = null;

ctrlProgress.addEventListener("input", () => {
  if (entranceTween) {
    entranceTween.kill();
    entranceTween = null;
  }
  const p = parseFloat(ctrlProgress.value);
  valProgress.textContent = p.toFixed(2);
  ribbon.setProgress(p);
});

btnPlay.addEventListener("click", () => {
  if (entranceTween) entranceTween.kill();
  const state = { p: 0 };
  ribbon.setProgress(0);
  ctrlProgress.value = "0";
  valProgress.textContent = "0.00";

  entranceTween = window.gsap.to(state, {
    p: 1,
    duration: 3.2,
    ease: "power2.inOut",
    onUpdate() {
      ctrlProgress.value = String(state.p);
      valProgress.textContent = state.p.toFixed(2);
      ribbon.setProgress(state.p);
    },
    onComplete() {
      entranceTween = null;
    },
  });
});

ctrlRef.addEventListener("input", () => {
  const op = parseFloat(ctrlRef.value);
  valRef.textContent = op.toFixed(2);
  refImg.style.opacity = String(op);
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

// 5. Lightweight FPS readout
let frames = 0;
let lastFpsTime = performance.now();
function measureFps(now) {
  frames++;
  if (now - lastFpsTime >= 500) {
    const fps = Math.round((frames * 1000) / (now - lastFpsTime));
    fpsEl.textContent = `${fps} fps`;
    frames = 0;
    lastFpsTime = now;
  }
  requestAnimationFrame(measureFps);
}
requestAnimationFrame(measureFps);
