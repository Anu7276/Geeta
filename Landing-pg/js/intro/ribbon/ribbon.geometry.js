import * as THREE from "three";
import { RIBBON_CONFIG } from "./ribbon.config.js";

const DEG2RAD = Math.PI / 180;

function clamp(v, min, max) {
  return Math.min(Math.max(v, min), max);
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function smootherstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Gaussian-smooths a per-sample Float32Array profile along arcLen with std dev sigma.
 */
function gaussianSmoothProfile(src, arcLen, sigma) {
  const n = src.length;
  const out = new Float32Array(n);
  if (sigma <= 1e-5) {
    out.set(src);
    return out;
  }
  const radius = sigma * 2.5;
  const inv2Sig2 = 0.5 / (sigma * sigma);
  for (let i = 0; i < n; i++) {
    const s0 = arcLen[i];
    let sum = src[i];
    let wt = 1.0;
    for (let j = i - 1; j >= 0; j--) {
      const d = s0 - arcLen[j];
      if (d > radius) break;
      const w = Math.exp(-d * d * inv2Sig2);
      sum += src[j] * w;
      wt += w;
    }
    for (let j = i + 1; j < n; j++) {
      const d = arcLen[j] - s0;
      if (d > radius) break;
      const w = Math.exp(-d * d * inv2Sig2);
      sum += src[j] * w;
      wt += w;
    }
    out[i] = sum / wt;
  }
  return out;
}

function evalCentripetalCR(p0, p1, p2, p3, t, out) {
  const alpha = 0.5;
  const dist = (a, b) => Math.max(1e-5, Math.hypot(b[0] - a[0], b[1] - a[1]));
  const t0 = 0;
  const t1 = t0 + Math.pow(dist(p0, p1), alpha);
  const t2 = t1 + Math.pow(dist(p1, p2), alpha);
  const t3 = t2 + Math.pow(dist(p2, p3), alpha);

  const u = lerp(t1, t2, t);
  const interp = (a, b, ta, tb) => {
    const w = (u - ta) / (tb - ta);
    return [lerp(a[0], b[0], w), lerp(a[1], b[1], w)];
  };

  const A1 = interp(p0, p1, t0, t1);
  const A2 = interp(p1, p2, t1, t2);
  const A3 = interp(p2, p3, t2, t3);
  const B1 = interp(A1, A2, t0, t2);
  const B2 = interp(A2, A3, t1, t3);
  const C = interp(B1, B2, t1, t2);
  out[0] = C[0];
  out[1] = C[1];
  return out;
}

function resampleUniformWithWp(arr, wpArr, M) {
  const n = arr.length;
  const arc = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    arc[i] = arc[i - 1] + Math.hypot(arr[i][0] - arr[i - 1][0], arr[i][1] - arr[i - 1][1]);
  }
  const L = arc[n - 1];
  const out = new Array(M);
  const outWp = new Float64Array(M);
  let ptr = 0;
  for (let i = 0; i < M; i++) {
    const s = (L * i) / (M - 1);
    while (ptr < n - 2 && arc[ptr + 1] < s) ptr++;
    const denom = Math.max(1e-8, arc[ptr + 1] - arc[ptr]);
    const f = (s - arc[ptr]) / denom;
    out[i] = [
      lerp(arr[ptr][0], arr[ptr + 1][0], f),
      lerp(arr[ptr][1], arr[ptr + 1][1], f),
    ];
    outWp[i] = lerp(wpArr[ptr], wpArr[ptr + 1], f);
  }
  return { pts: out, wp: outWp, length: L };
}

/**
 * Pure responsive layout calculator.
 * Scales 1 U = stageW * inkWidthRatio and enforces the 5% vertical safety fit
 * (so both tips stay inside the viewport even on 390px narrow screens).
 */
export function computeLayout(viewportW, viewportH, stageRect, config = RIBBON_CONFIG, parentRect = null) {
  const vw = Math.max(1, viewportW);
  const vh = Math.max(1, viewportH);
  const stageW = Math.max(1, stageRect?.width || 1000);
  const stageH = Math.max(1, stageRect?.height || stageW * (1942 / 6237));
  const s = stageW / 1000;
  const uDesign = 1000 * config.inkWidthRatio;

  const widthPx = clamp(stageW * config.inkWidthRatio * config.widthU, config.widthMinPx, config.widthMaxPx);
  const widthDesign = widthPx / s;
  const widthU = widthDesign / uDesign;
  const tileWorldLength = config.tileWidthMult * widthDesign;

  const viewHalfU = (vw * 0.5) / (stageW * config.inkWidthRatio);
  const leadInStartX = -(viewHalfU + 2 * widthU);
  const leadOutEndX = +(viewHalfU + 2 * widthU);

  const dx = parentRect && stageRect?.left !== undefined
    ? stageRect.left + stageW * 0.5 - ((parentRect.left || 0) + vw * 0.5)
    : 0;
  const dy = parentRect && stageRect?.top !== undefined
    ? stageRect.top + stageH * 0.5 - ((parentRect.top || 0) + vh * 0.5)
    : 0;

  let minY_U = Infinity;
  let maxY_U = -Infinity;
  let minX_U = Infinity;
  let maxX_U = -Infinity;
  for (const [wx, wy] of config.waypoints) {
    if (wx < minX_U) minX_U = wx;
    if (wx > maxX_U) maxX_U = wx;
    if (wy < minY_U) minY_U = wy;
    if (wy > maxY_U) maxY_U = wy;
  }

  const extentTopPx = (maxY_U + widthU * 0.5) * uDesign * s;
  const extentBotPx = (-minY_U + widthU * 0.5) * uDesign * s;
  const maxAllowedYPx = vh * (0.5 - config.safeMarginFrac);
  const scaleY = Math.max(extentTopPx, extentBotPx, 1) > maxAllowedYPx
    ? maxAllowedYPx / Math.max(extentTopPx, extentBotPx, 1)
    : 1.0;

  // Also ensure both tips stay inside narrow viewports (e.g. 390px) when bleedEdges=false
  let scaleX = 1.0;
  if (!config.bleedEdges) {
    const extentXPx = Math.max(-minX_U, maxX_U) * uDesign * s;
    const maxAllowedXPx = vw * 0.48;
    if (extentXPx > maxAllowedXPx) {
      scaleX = maxAllowedXPx / extentXPx;
    }
  }
  const layoutScale = Math.min(scaleX, scaleY);

  return {
    viewportW: vw,
    viewportH: vh,
    stageW,
    stageH,
    s,
    dx,
    dy,
    uDesign,
    viewHalfU,
    widthPx,
    widthDesign,
    widthU,
    tileWorldLength,
    leadInStartX,
    leadOutEndX,
    layoutScale,
    bboxU: { minX: minX_U, maxX: maxX_U, minY: minY_U, maxY: maxY_U },
  };
}

/**
 * Manages the custom BufferGeometry for the 50-waypoint Revision 9 ribbon:
 * - Curvature conditioning (R >= 0.08 U ordinary, R >= 0.035 U at twist turns)
 * - Start/end tapers + twist-turn pinches (0.48 * w0) + 60° smootherstep twists
 * - Monotonic behind-text depth z(s) = zStartU + zSpanU * (s / L)
 * - Three explicit text runs (A, B forward; C 180° rotated) with aTextMask & aRunFlip
 */
export class RibbonGeometry {
  constructor(config) {
    this.config = { ...config };
    this.geometry = new THREE.BufferGeometry();
    this.sampleCount = 0;
    this.totalArcLength = 0;
    this.sIn = 0;
    this.sOut = 0;
    this.pathLengthU = 0;
    this.minROrdU = 0;
    this.minRTwistU = 0;
    this.minProjWidthRatio = 1;
    this.maxDeviationU = 0;
    this.twistTurnPointsU = [];
    this.runRangesU = [];
    this.centerlineU = [];
    this.samplePosU = null;

    this.basePos = null;
    this.baseB = null;
    this.baseN = null;
    this.effHalfW = null;
    this.textMaskArr = null;
    this.arcLen = null;
    this.posAttr = null;
    this.uvAttr = null;
    this.arcAttr = null;
    this.widthDirAttr = null;
    this.textMaskAttr = null;
    this.runFlipAttr = null;
    this.twistHotAttr = null;
    this.projWidthAttr = null;

    this._frameOut = {
      headS: 0,
      totalArc: 0,
      headX: 0,
      headY: 0,
      headZ: 0,
      headHalfW: 0,
    };

    this.rebuild(this.config);
  }

  _allocBuffers(totalSamples) {
    this.sampleCount = totalSamples;
    this.basePos = new Float32Array(totalSamples * 3);
    this.baseB = new Float32Array(totalSamples * 3);
    this.baseN = new Float32Array(totalSamples * 3);
    this.effHalfW = new Float32Array(totalSamples);
    this.textMaskArr = new Float32Array(totalSamples);
    this.arcLen = new Float32Array(totalSamples);
    this.samplePosU = new Float32Array(totalSamples * 2);

    const vertCount = totalSamples * 2;
    const positions = new Float32Array(vertCount * 3);
    const widthDirs = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const arcs = new Float32Array(vertCount);
    const textMasks = new Float32Array(vertCount);
    const runFlips = new Float32Array(vertCount);
    const twistHots = new Float32Array(vertCount);
    const projWidths = new Float32Array(vertCount);

    const indexCount = (totalSamples - 1) * 6;
    const indices = new Uint16Array(indexCount);
    let ptr = 0;
    for (let i = 0; i < totalSamples - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices[ptr++] = a;
      indices[ptr++] = c;
      indices[ptr++] = b;
      indices[ptr++] = b;
      indices[ptr++] = c;
      indices[ptr++] = d;
    }

    this.posAttr = new THREE.BufferAttribute(positions, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.widthDirAttr = new THREE.BufferAttribute(widthDirs, 3);
    this.widthDirAttr.setUsage(THREE.DynamicDrawUsage);
    this.uvAttr = new THREE.BufferAttribute(uvs, 2);
    this.arcAttr = new THREE.BufferAttribute(arcs, 1);
    this.textMaskAttr = new THREE.BufferAttribute(textMasks, 1);
    this.runFlipAttr = new THREE.BufferAttribute(runFlips, 1);
    this.twistHotAttr = new THREE.BufferAttribute(twistHots, 1);
    this.projWidthAttr = new THREE.BufferAttribute(projWidths, 1);

    this.geometry.setAttribute("position", this.posAttr);
    this.geometry.setAttribute("aWidthDir", this.widthDirAttr);
    this.geometry.setAttribute("uv", this.uvAttr);
    this.geometry.setAttribute("aArc", this.arcAttr);
    this.geometry.setAttribute("aTextMask", this.textMaskAttr);
    this.geometry.setAttribute("aRunFlip", this.runFlipAttr);
    this.geometry.setAttribute("aTwistHot", this.twistHotAttr);
    this.geometry.setAttribute("aProjWidthRatio", this.projWidthAttr);
    this.geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  }

  rebuild(nextConfig) {
    if (nextConfig) {
      this.config = { ...this.config, ...nextConfig };
    }
    const cfg = this.config;
    const uDesign = cfg.uDesign ?? 1000 * cfg.inkWidthRatio;
    const layoutScale = cfg.layoutScale ?? 1.0;
    const uScale = uDesign * layoutScale;
    const widthDesign = cfg.widthDesign ?? cfg.width;
    const widthU = widthDesign / uScale;

    // 1. Centripetal Catmull-Rom through the 50 waypoints
    const raw = cfg.waypoints;
    const pS = [2 * raw[0][0] - raw[1][0], 2 * raw[0][1] - raw[1][1]];
    const pE = [2 * raw[raw.length - 1][0] - raw[raw.length - 2][0], 2 * raw[raw.length - 1][1] - raw[raw.length - 2][1]];
    const padded = [pS, ...raw, pE];

    const SUB = 16;
    const denseRaw = [];
    const denseWp = [];
    const outPt = [0, 0];
    for (let seg = 0; seg < raw.length - 1; seg++) {
      for (let k = 0; k < SUB; k++) {
        const t = k / SUB;
        evalCentripetalCR(padded[seg], padded[seg + 1], padded[seg + 2], padded[seg + 3], t, outPt);
        denseRaw.push([outPt[0], outPt[1]]);
        denseWp.push(seg + t);
      }
    }
    denseRaw.push([raw[raw.length - 1][0], raw[raw.length - 1][1]]);
    denseWp.push(raw.length - 1);

    // 2. Curvature conditioning: R >= 0.08 U ordinary, R >= 0.035 U at twist turns
    const M = 700;
    const { pts: baseUniform, wp: baseWp, length: L_core } = resampleUniformWithWp(denseRaw, denseWp, M);
    const ds = L_core / (M - 1);
    const twistIdxs = cfg.twistTurnIndices || [6.5, 31.0, 40.0];

    const isNearTwist = (w) => {
      for (let k = 0; k < twistIdxs.length; k++) {
        if (Math.abs(w - twistIdxs[k]) < 2.2) return true;
      }
      return false;
    };

    const theta = new Float64Array(M - 1);
    const maxDt = new Float64Array(M - 1);
    for (let i = 0; i < M - 1; i++) {
      let ang = Math.atan2(baseUniform[i + 1][1] - baseUniform[i][1], baseUniform[i + 1][0] - baseUniform[i][0]);
      if (i > 0) {
        while (ang - theta[i - 1] > Math.PI) ang -= Math.PI * 2;
        while (ang - theta[i - 1] < -Math.PI) ang += Math.PI * 2;
      }
      theta[i] = ang;
      const wMid = 0.5 * (baseWp[i] + baseWp[i + 1]);
      const rReq = isNearTwist(wMid) ? (cfg.minRadiusTwistU ?? 0.035) * 1.10 : (cfg.minRadiusOrdU ?? 0.080) * 1.07;
      maxDt[i] = ds / rReq;
    }

    for (let it = 0; it < 400; it++) {
      let changed = false;
      for (let i = 0; i < theta.length - 1; i++) {
        const lim = Math.min(maxDt[i], maxDt[i + 1]);
        const d = theta[i + 1] - theta[i];
        if (Math.abs(d) > lim) {
          changed = true;
          const excess = d - Math.sign(d) * lim * 0.98;
          theta[i] += 0.45 * excess;
          theta[i + 1] -= 0.45 * excess;
        }
      }
      if (!changed) break;
    }

    const corePts = new Array(M);
    corePts[0] = [baseUniform[0][0], baseUniform[0][1]];
    for (let i = 0; i < M - 1; i++) {
      corePts[i + 1] = [
        corePts[i][0] + ds * Math.cos(theta[i]),
        corePts[i][1] + ds * Math.sin(theta[i]),
      ];
    }

    const exOrig = baseUniform[M - 1][0] - baseUniform[0][0];
    const eyOrig = baseUniform[M - 1][1] - baseUniform[0][1];
    const exRec = corePts[M - 1][0] - corePts[0][0];
    const eyRec = corePts[M - 1][1] - corePts[0][1];
    const sx = Math.abs(exRec) > 1e-5 ? exOrig / exRec : 1;
    const sy = Math.abs(eyRec) > 1e-5 ? eyOrig / eyRec : 1;
    for (let i = 0; i < M; i++) {
      corePts[i][0] = baseUniform[0][0] + (corePts[i][0] - baseUniform[0][0]) * sx;
      corePts[i][1] = baseUniform[0][1] + (corePts[i][1] - baseUniform[0][1]) * sy;
    }

    let maxDev = 0;
    for (let w = 0; w < raw.length; w++) {
      let minD = Infinity;
      for (let i = 0; i < M; i++) {
        const d = Math.hypot(corePts[i][0] - raw[w][0], corePts[i][1] - raw[w][1]);
        if (d < minD) minD = d;
      }
      if (minD > maxDev) maxDev = minD;
    }
    this.maxDeviationU = maxDev;

    // 3. Optional edge-to-edge bleed (lead-in horizontal from left edge, lead-out blended to +3° right)
    let fullPts = corePts;
    let fullWp = Array.from(baseWp);
    if (cfg.bleedEdges) {
      const tStartX = corePts[1][0] - corePts[0][0];
      const tStartY = corePts[1][1] - corePts[0][1];
      const tStartL = Math.hypot(tStartX, tStartY) || 1;
      let dirInX = tStartX / tStartL;
      let dirInY = tStartY / tStartL;
      const dxIn = Math.max(0.15, corePts[0][0] - (cfg.leadInStartX ?? -1.2));
      // Clamp vertical drift across lead-in to <= 0.01 U
      const maxSlopeIn = 0.01 / dxIn;
      if (Math.abs(dirInY / Math.max(0.2, dirInX)) > maxSlopeIn) {
        dirInY = Math.sign(dirInY) * maxSlopeIn * dirInX;
        const l = Math.hypot(dirInX, dirInY) || 1;
        dirInX /= l;
        dirInY /= l;
      }
      const extStart = dxIn / Math.max(0.2, dirInX);
      const leadInPts = [];
      const leadInWp = [];
      for (let k = 28; k >= 1; k--) {
        const f = (k / 28) * extStart;
        leadInPts.push([corePts[0][0] - dirInX * f, corePts[0][1] - dirInY * f]);
        leadInWp.push(-k * 0.04);
      }

      // Lead-out: blend tail end tangent to +3° (slightly rising) over ~0.15 U
      const tEndX = corePts[M - 1][0] - corePts[M - 2][0];
      const tEndY = corePts[M - 1][1] - corePts[M - 2][1];
      const angStart = Math.atan2(tEndY, tEndX);
      const angTarget = (cfg.leadOutTargetAngleDeg ?? 3.0) * DEG2RAD;
      const blendLen = Math.max(0.05, cfg.leadOutBlendLenU ?? 0.15);
      const targetEndX = cfg.leadOutEndX ?? 1.2;

      const leadOutPts = [];
      const leadOutWp = [];
      let curX = corePts[M - 1][0];
      let curY = corePts[M - 1][1];
      let sOutAccum = 0;
      const stepOut = 0.018;
      let stepIdx = 1;
      while (curX < targetEndX && stepIdx < 220) {
        const t = smoothstep(0, blendLen, sOutAccum);
        const ang = lerp(angStart, angTarget, t);
        curX += stepOut * Math.cos(ang);
        curY += stepOut * Math.sin(ang);
        sOutAccum += stepOut;
        leadOutPts.push([curX, curY]);
        leadOutWp.push(49 + stepIdx * 0.04);
        stepIdx++;
      }

      fullPts = [...leadInPts, ...corePts, ...leadOutPts];
      fullWp = [...leadInWp, ...fullWp, ...leadOutWp];
    }

    // 4. Adaptive curvature-proportional resampling (900..1200 samples)
    const F = fullPts.length;
    const fArc = new Float64Array(F);
    const fKappa = new Float64Array(F);
    for (let i = 1; i < F; i++) {
      fArc[i] = fArc[i - 1] + Math.hypot(fullPts[i][0] - fullPts[i - 1][0], fullPts[i][1] - fullPts[i - 1][1]);
    }
    for (let i = 1; i < F - 1; i++) {
      const ax = fullPts[i][0] - fullPts[i - 1][0];
      const ay = fullPts[i][1] - fullPts[i - 1][1];
      const bx = fullPts[i + 1][0] - fullPts[i][0];
      const by = fullPts[i + 1][1] - fullPts[i][1];
      const la = Math.hypot(ax, ay) || 1e-5;
      const lb = Math.hypot(bx, by) || 1e-5;
      const ang = Math.acos(clamp((ax * bx + ay * by) / (la * lb), -1, 1));
      fKappa[i] = ang / (0.5 * (la + lb));
    }

    const totalArcU = fArc[F - 1];
    this.pathLengthU = totalArcU;

    const samplesPerRad = (cfg.samplesPer90Deg ?? 18) / (Math.PI * 0.5);
    const baseDensity = (cfg.minSamples ?? 900) / Math.max(1e-4, totalArcU);
    const weightCum = new Float64Array(F);
    for (let i = 1; i < F; i++) {
      const segLen = fArc[i] - fArc[i - 1];
      const kAvg = 0.5 * (fKappa[i] + fKappa[i - 1]);
      const density = Math.max(baseDensity * 0.75, baseDensity * 0.75 + kAvg * samplesPerRad);
      weightCum[i] = weightCum[i - 1] + density * segLen;
    }

    const totalSamples = clamp(Math.round(weightCum[F - 1]), cfg.minSamples ?? 900, cfg.maxSamples ?? 1200);
    if (totalSamples !== this.sampleCount) {
      this._allocBuffers(totalSamples);
    }

    const sampleWp = new Float32Array(totalSamples);
    let ptrF = 0;
    const totalW = weightCum[F - 1];
    for (let i = 0; i < totalSamples; i++) {
      const targetW = (totalW * i) / (totalSamples - 1);
      while (ptrF < F - 2 && weightCum[ptrF + 1] < targetW) ptrF++;
      const denom = Math.max(1e-8, weightCum[ptrF + 1] - weightCum[ptrF]);
      const frac = (targetW - weightCum[ptrF]) / denom;
      this.samplePosU[i * 2] = lerp(fullPts[ptrF][0], fullPts[ptrF + 1][0], frac);
      this.samplePosU[i * 2 + 1] = lerp(fullPts[ptrF][1], fullPts[ptrF + 1][1], frac);
      sampleWp[i] = lerp(fullWp[ptrF], fullWp[ptrF + 1], frac);
      const sU = lerp(fArc[ptrF], fArc[ptrF + 1], frac);
      this.arcLen[i] = sU * uScale;
    }
    this.totalArcLength = totalArcU * uScale;

    // Compute visible-area entry (sIn) and exit (sOut) arc lengths
    if (cfg.bleedEdges && cfg.viewHalfU) {
      const vhU = cfg.viewHalfU / layoutScale;
      let foundIn = 0;
      let foundOut = this.totalArcLength;
      for (let i = 0; i < totalSamples - 1; i++) {
        const x0 = this.samplePosU[i * 2];
        const x1 = this.samplePosU[(i + 1) * 2];
        if (x0 <= -vhU && x1 > -vhU) {
          const f = (-vhU - x0) / Math.max(1e-6, x1 - x0);
          foundIn = lerp(this.arcLen[i], this.arcLen[i + 1], f);
          break;
        }
      }
      for (let i = totalSamples - 1; i > 0; i--) {
        const x0 = this.samplePosU[(i - 1) * 2];
        const x1 = this.samplePosU[i * 2];
        if (x0 < vhU && x1 >= vhU) {
          const f = (vhU - x0) / Math.max(1e-6, x1 - x0);
          foundOut = lerp(this.arcLen[i - 1], this.arcLen[i], f);
          break;
        }
      }
      this.sIn = foundIn;
      this.sOut = Math.max(foundIn + 1, foundOut);
    } else {
      this.sIn = 0;
      this.sOut = this.totalArcLength;
    }

    this.centerlineU = [];
    for (let i = 0; i < totalSamples; i += 4) {
      this.centerlineU.push([this.samplePosU[i * 2], this.samplePosU[i * 2 + 1]]);
    }

    // 5. Analytical-grade smooth tangents (5-point polynomial derivative), bend radii, depth z(s)
    const txArr = new Float32Array(totalSamples);
    const tyArr = new Float32Array(totalSamples);
    const curvRU = new Float32Array(totalSamples);

    for (let i = 0; i < totalSamples; i++) {
      const i0 = Math.max(0, i - 2);
      const i1 = Math.max(0, i - 1);
      const i2 = Math.min(totalSamples - 1, i + 1);
      const i3 = Math.min(totalSamples - 1, i + 2);
      const dx = 2 * (this.samplePosU[i3 * 2] - this.samplePosU[i0 * 2]) +
                 (this.samplePosU[i2 * 2] - this.samplePosU[i1 * 2]);
      const dy = 2 * (this.samplePosU[i3 * 2 + 1] - this.samplePosU[i0 * 2 + 1]) +
                 (this.samplePosU[i2 * 2 + 1] - this.samplePosU[i1 * 2 + 1]);
      const len = Math.hypot(dx, dy) || 1;
      txArr[i] = dx / len;
      tyArr[i] = dy / len;
    }

    let minOrd = Infinity;
    let minTw = Infinity;
    for (let i = 0; i < totalSamples; i++) {
      const iPrev = Math.max(0, i - 1);
      const iNext = Math.min(totalSamples - 1, i + 1);
      const dot = clamp(txArr[iPrev] * txArr[iNext] + tyArr[iPrev] * tyArr[iNext], -1, 1);
      const ang = Math.acos(dot);
      const dsLocal = Math.max(1e-6, (this.arcLen[iNext] - this.arcLen[iPrev]) / uScale);
      const rU = ang > 1e-5 ? dsLocal / ang : 1e6;
      curvRU[i] = rU;
      if (isNearTwist(sampleWp[i])) {
        if (rU < minTw) minTw = rU;
      } else if (sampleWp[i] >= 0 && sampleWp[i] <= 49) {
        if (rU < minOrd) minOrd = rU;
      }
    }
    this.minROrdU = minOrd === Infinity ? 0 : minOrd;
    this.minRTwistU = minTw === Infinity ? 0 : minTw;

    // Locate twist-turn arc lengths
    const findWpArc = (targetWp) => {
      let bestI = 0;
      let bestD = Infinity;
      for (let i = 0; i < totalSamples; i++) {
        const d = Math.abs(sampleWp[i] - targetWp);
        if (d < bestD) {
          bestD = d;
          bestI = i;
        }
      }
      return bestI;
    };

    const twistSampleIndices = twistIdxs.map(findWpArc);
    const twistArcs = twistSampleIndices.map((idx) => this.arcLen[idx]);
    this.twistTurnPointsU = twistSampleIndices.map((idx) => [
      this.samplePosU[idx * 2],
      this.samplePosU[idx * 2 + 1],
    ]);

    // Depth z(s) = zStartU + zSpanU * (s / L) smoothed with Gaussian
    const zStart = (cfg.zStartU ?? -0.10) * uScale;
    const zSpan = (cfg.zSpanU ?? 0.06) * uScale;
    const zRaw = new Float32Array(totalSamples);
    for (let i = 0; i < totalSamples; i++) {
      const frac = this.totalArcLength > 0 ? this.arcLen[i] / this.totalArcLength : 0;
      zRaw[i] = zStart + zSpan * frac;
    }
    const sigma = (cfg.profileSigmaWidths ?? 0.4) * widthDesign;
    const zSmooth = gaussianSmoothProfile(zRaw, this.arcLen, sigma);
    for (let i = 0; i < totalSamples; i++) {
      this.basePos[i * 3] = this.samplePosU[i * 2] * uScale;
      this.basePos[i * 3 + 1] = this.samplePosU[i * 2 + 1] * uScale;
      this.basePos[i * 3 + 2] = zSmooth[i];
    }

    // Width shaping: smootherstep tapers + pinch + R limiter, then Gaussian-smoothed (sigma=0.4w)
    const startTaper = Math.max(1e-4, (cfg.startTaperU ?? 0.10) * uScale);
    const endTaper = Math.max(1e-4, (cfg.endTaperU ?? 0.30) * uScale);
    const pinchHalfSpan = Math.max(1, (cfg.pinchHalfWidths ?? 1.6) * widthDesign);
    const pinchMin = clamp(cfg.pinchAmount ?? 0.48, 0.35, 0.75);
    const twistPeakRad = (cfg.twistPeakDeg ?? 60) * DEG2RAD;

    const halfWRaw = new Float32Array(totalSamples);
    const tauRaw = new Float32Array(totalSamples);
    const twistHotRaw = new Float32Array(totalSamples);

    for (let i = 0; i < totalSamples; i++) {
      const s = this.arcLen[i];
      const tStart = smootherstep(0, startTaper, s);
      const tEnd = smootherstep(0, endTaper, this.totalArcLength - s);

      let twistW = 0;
      for (let k = 0; k < twistArcs.length; k++) {
        const w = 1 - smootherstep(0, pinchHalfSpan, Math.abs(s - twistArcs[k]));
        if (w > twistW) twistW = w;
      }
      const pinchScale = lerp(1.0, pinchMin, twistW);
      const rLimitW = Math.min(widthDesign, 1.6 * curvRU[i] * uScale);
      halfWRaw[i] = 0.5 * Math.min(widthDesign, rLimitW) * pinchScale * tStart * tEnd;
      tauRaw[i] = twistPeakRad * twistW;
      twistHotRaw[i] = twistW;
    }

    const halfWSmooth = gaussianSmoothProfile(halfWRaw, this.arcLen, sigma);
    const tauSmooth = gaussianSmoothProfile(tauRaw, this.arcLen, sigma);
    const twistHotSmooth = gaussianSmoothProfile(twistHotRaw, this.arcLen, sigma);
    this.effHalfW.set(halfWSmooth);

    const tangent = new THREE.Vector3();
    const binormal = new THREE.Vector3();
    const normal = new THREE.Vector3();
    const projWidthArr = this.projWidthAttr.array;
    const twistHotArr = this.twistHotAttr.array;
    let minProj = 1.0;

    for (let i = 0; i < totalSamples; i++) {
      const s = this.arcLen[i];
      const iPrev = Math.max(0, i - 1);
      const iNext = Math.min(totalSamples - 1, i + 1);
      tangent.set(
        this.basePos[iNext * 3] - this.basePos[iPrev * 3],
        this.basePos[iNext * 3 + 1] - this.basePos[iPrev * 3 + 1],
        this.basePos[iNext * 3 + 2] - this.basePos[iPrev * 3 + 2]
      ).normalize();

      const nx = -tyArr[i];
      const ny = txArr[i];
      const tau = tauSmooth[i];
      const ct = Math.cos(tau);
      const st = Math.sin(tau);

      binormal.set(nx * ct, ny * ct, st);
      binormal.addScaledVector(tangent, -binormal.dot(tangent)).normalize();
      normal.crossVectors(tangent, binormal).normalize();

      this.baseB[i * 3] = binormal.x;
      this.baseB[i * 3 + 1] = binormal.y;
      this.baseB[i * 3 + 2] = binormal.z;

      this.baseN[i * 3] = normal.x;
      this.baseN[i * 3 + 1] = normal.y;
      this.baseN[i * 3 + 2] = normal.z;

      const projRatio = Math.max(0, ct * ((this.effHalfW[i] * 2) / widthDesign));
      if (s > startTaper && this.totalArcLength - s > endTaper && projRatio < minProj) minProj = projRatio;
      projWidthArr[i * 2] = projRatio;
      projWidthArr[i * 2 + 1] = projRatio;

      twistHotArr[i * 2] = twistHotSmooth[i];
      twistHotArr[i * 2 + 1] = twistHotSmooth[i];
    }
    this.minProjWidthRatio = minProj;

    // 6. Three explicit text runs (1.2w fade at both ends; Run A starts at left visible edge when bleedEdges)
    const runs = cfg.textRuns || [];
    const fadeW = Math.max(1, (cfg.textFadeWidths ?? 1.2) * widthDesign);
    const runArcRanges = runs.map((r, idx) => {
      const i0 = findWpArc(r.start);
      const i1 = findWpArc(r.end);
      const fromEdge = idx === 0 && cfg.bleedEdges && cfg.textRunAFromEdge;
      const toEdge = Boolean(r.toEdge && cfg.bleedEdges);
      return {
        s0: fromEdge ? this.sIn : this.arcLen[i0],
        s1: toEdge ? this.sOut : this.arcLen[i1],
        flip: r.flip ? 1.0 : 0.0,
        fromEdge,
        toEdge,
        i0,
        i1,
      };
    });
    this.runRangesU = runArcRanges.map((r) => ({ i0: r.i0, i1: r.i1, flip: r.flip }));

    const uvArr = this.uvAttr.array;
    const arcArr = this.arcAttr.array;
    const maskArr = this.textMaskAttr.array;
    const flipArr = this.runFlipAttr.array;

    for (let i = 0; i < totalSamples; i++) {
      const s = this.arcLen[i];
      const uCoord = s / cfg.tileWorldLength;
      const vIdx = i * 4;
      uvArr[vIdx] = uCoord;
      uvArr[vIdx + 1] = 0;
      uvArr[vIdx + 2] = uCoord;
      uvArr[vIdx + 3] = 1;

      arcArr[i * 2] = s;
      arcArr[i * 2 + 1] = s;

      let mask = 0.0;
      let flip = 0.0;
      for (let k = 0; k < runArcRanges.length; k++) {
        const rr = runArcRanges[k];
        const leftStart = rr.fromEdge ? rr.s0 : rr.s0 - fadeW;
        const leftEnd = rr.fromEdge ? rr.s0 + fadeW : rr.s0;
        const rightStart = rr.toEdge ? rr.s1 - fadeW : rr.s1;
        const rightEnd = rr.toEdge ? rr.s1 : rr.s1 + fadeW;
        if (s >= leftStart && s <= rightEnd) {
          const m = smoothstep(leftStart, leftEnd, s) * (1 - smoothstep(rightStart, rightEnd, s));
          if (m > mask) {
            mask = m;
            flip = rr.flip;
          }
        }
      }
      this.textMaskArr[i] = mask;
      maskArr[i * 2] = mask;
      maskArr[i * 2 + 1] = mask;
      flipArr[i * 2] = flip;
      flipArr[i * 2 + 1] = flip;
    }

    this.uvAttr.needsUpdate = true;
    this.arcAttr.needsUpdate = true;
    this.textMaskAttr.needsUpdate = true;
    this.runFlipAttr.needsUpdate = true;
    this.twistHotAttr.needsUpdate = true;
    this.projWidthAttr.needsUpdate = true;
    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 4000);
  }

  update({ head, settle, idleTime, idleEnabled }) {
    const cfg = this.config;
    const totalArc = this.totalArcLength;
    const h = clamp(head, 0, 1);
    const headS = h <= 0 ? 0 : h >= 1 ? totalArc : lerp(this.sIn, this.sOut, h);
    const settleScale = lerp(cfg.settleScale ?? 1.06, 1.0, clamp(settle, 0, 1));

    const fullW = cfg.widthDesign ?? cfg.width;
    const tipTaperLen = Math.max(1, fullW * cfg.tipTaperFrac);

    const posArr = this.posAttr.array;
    const wDirArr = this.widthDirAttr.array;

    const uScale = (cfg.uDesign ?? 980) * (cfg.layoutScale ?? 1);
    const phase = idleEnabled ? (idleTime / (cfg.idlePeriodSec ?? 7.0)) * Math.PI * 2 : 0;
    const flutterAmp = (cfg.idleFlutterAmpU ?? 0.006) * uScale;
    const waveK = (Math.PI * 2) / Math.max(1, (cfg.idleFlutterWaveU ?? 0.9) * uScale);
    const textDamp = cfg.idleTextDamp ?? 0.40;
    const maxTwist = (cfg.idleTwistDeg ?? 2.2) * DEG2RAD;

    let headX = this.basePos[0];
    let headY = this.basePos[1];
    let headZ = this.basePos[2];
    let headHalfW = 0;

    for (let i = 0; i < this.sampleCount; i++) {
      const s = this.arcLen[i];
      const taper = smootherstep(0, tipTaperLen, headS - s);
      const halfW = this.effHalfW[i] * taper;

      const i3 = i * 3;
      let px = this.basePos[i3] * settleScale;
      let py = this.basePos[i3 + 1] * settleScale;
      let pz = this.basePos[i3 + 2];

      let bx = this.baseB[i3];
      let by = this.baseB[i3 + 1];
      let bz = this.baseB[i3 + 2];

      const nx = this.baseN[i3];
      const ny = this.baseN[i3 + 1];
      const nz = this.baseN[i3 + 2];

      if (idleEnabled) {
        const damp = lerp(1.0, textDamp, this.textMaskArr[i]);
        const disp = flutterAmp * damp * Math.sin(phase - s * waveK);
        px += nx * disp;
        py += ny * disp;
        pz += nz * disp;

        const twist = maxTwist * damp * Math.sin(phase * 0.85 + s * 0.0017);
        const ct = Math.cos(twist);
        const st = Math.sin(twist);
        bx = bx * ct + nx * st;
        by = by * ct + ny * st;
        bz = bz * ct + nz * st;
      }

      if (s <= headS) {
        headX = px;
        headY = py;
        headZ = pz;
        headHalfW = halfW;
      }

      const v0 = i * 6;
      posArr[v0] = px - bx * halfW;
      posArr[v0 + 1] = py - by * halfW;
      posArr[v0 + 2] = pz - bz * halfW;

      posArr[v0 + 3] = px + bx * halfW;
      posArr[v0 + 4] = py + by * halfW;
      posArr[v0 + 5] = pz + bz * halfW;

      wDirArr[v0] = -bx * halfW;
      wDirArr[v0 + 1] = -by * halfW;
      wDirArr[v0 + 2] = -bz * halfW;

      wDirArr[v0 + 3] = bx * halfW;
      wDirArr[v0 + 4] = by * halfW;
      wDirArr[v0 + 5] = bz * halfW;
    }

    this.posAttr.needsUpdate = true;
    this.widthDirAttr.needsUpdate = true;

    const out = this._frameOut;
    out.headS = headS;
    out.totalArc = totalArc;
    out.headX = headX;
    out.headY = headY;
    out.headZ = headZ;
    out.headHalfW = headHalfW;
    return out;
  }

  dispose() {
    this.geometry.dispose();
  }
}
