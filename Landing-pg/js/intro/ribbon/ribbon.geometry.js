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

function resampleUniform(arr, M) {
  const n = arr.length;
  const arc = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    arc[i] = arc[i - 1] + Math.hypot(arr[i][0] - arr[i - 1][0], arr[i][1] - arr[i - 1][1]);
  }
  const L = arc[n - 1];
  const out = new Array(M);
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
  }
  return { pts: out, length: L };
}

function makeFinalCamera(viewportW, viewportH, fovDeg) {
  const halfFovRad = THREE.MathUtils.degToRad(fovDeg * 0.5);
  const dist = (viewportH * 0.5) / Math.tan(halfFovRad);
  const cam = new THREE.PerspectiveCamera(fovDeg, viewportW / viewportH, 10, dist + 4000);
  cam.position.set(0, 0, dist);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  return cam;
}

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
  const maxAllowedPx = vh * (0.5 - config.safeMarginFrac);
  const maxExtentPx = Math.max(extentTopPx, extentBotPx, 1);
  const layoutScale = maxExtentPx > maxAllowedPx ? maxAllowedPx / maxExtentPx : 1.0;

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
 * Manages the custom BufferGeometry for the 3D cursive-loop Sanskrit ribbon,
 * with curvature-conditioned turns (R >= minRadiusW * width), width limiter,
 * adaptive curvature-proportional sampling, smootherstep twists, and text mask.
 */
export class RibbonGeometry {
  constructor(config) {
    this.config = { ...config };
    this.geometry = new THREE.BufferGeometry();
    this.sampleCount = 0;
    this.totalArcLength = 0;
    this.pathLengthU = 0;
    this.minCurvatureRadiusU = 0;
    this.minBendRadiusW = 0;
    this.minProjWidthRatio = 1;
    this.maxDeviationU = 0;
    this.tipPointsU = [];
    this.topPointsU = [];
    this.centerlineU = [];
    this.textMaskArr = null;

    this.basePos = null;
    this.baseB = null;
    this.baseN = null;
    this.effHalfW = null;
    this.arcLen = null;
    this.posAttr = null;
    this.uvAttr = null;
    this.arcAttr = null;
    this.widthDirAttr = null;
    this.textMaskAttr = null;
    this.projWidthAttr = null;
    this.curvRAttr = null;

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
    this.arcLen = new Float32Array(totalSamples);
    this.textMaskArr = new Float32Array(totalSamples);

    const vertCount = totalSamples * 2;
    const positions = new Float32Array(vertCount * 3);
    const widthDirs = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const arcs = new Float32Array(vertCount);
    const textMasks = new Float32Array(vertCount);
    const projWidths = new Float32Array(vertCount);
    const curvRs = new Float32Array(vertCount);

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
    this.projWidthAttr = new THREE.BufferAttribute(projWidths, 1);
    this.curvRAttr = new THREE.BufferAttribute(curvRs, 1);

    this.geometry.setAttribute("position", this.posAttr);
    this.geometry.setAttribute("aWidthDir", this.widthDirAttr);
    this.geometry.setAttribute("uv", this.uvAttr);
    this.geometry.setAttribute("aArc", this.arcAttr);
    this.geometry.setAttribute("aTextMask", this.textMaskAttr);
    this.geometry.setAttribute("aProjWidthRatio", this.projWidthAttr);
    this.geometry.setAttribute("aCurvR", this.curvRAttr);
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

    // 1. Raw centripetal Catmull-Rom through the 67 sketch waypoints
    const raw = cfg.waypoints;
    const pS = [2 * raw[0][0] - raw[1][0], 2 * raw[0][1] - raw[1][1]];
    const pE = [2 * raw[raw.length - 1][0] - raw[raw.length - 2][0], 2 * raw[raw.length - 1][1] - raw[raw.length - 2][1]];
    const padded = [pS, ...raw, pE];

    const SUB = 14;
    const denseRaw = [];
    const outPt = [0, 0];
    for (let seg = 0; seg < raw.length - 1; seg++) {
      for (let k = 0; k < SUB; k++) {
        evalCentripetalCR(padded[seg], padded[seg + 1], padded[seg + 2], padded[seg + 3], k / SUB, outPt);
        denseRaw.push([outPt[0], outPt[1]]);
      }
    }
    denseRaw.push([raw[raw.length - 1][0], raw[raw.length - 1][1]]);

    // 2. Condition curvature via angle-diffusion so R(s) >= minRadiusW * widthU
    const M = 600;
    const { pts: baseUniform, length: L_core } = resampleUniform(denseRaw, M);
    const ds = L_core / (M - 1);
    const targetR = (cfg.minRadiusW ?? 0.8) * widthU * 1.07;
    const maxDTheta = ds / Math.max(1e-4, targetR);

    const theta = new Float64Array(M - 1);
    for (let i = 0; i < M - 1; i++) {
      let ang = Math.atan2(baseUniform[i + 1][1] - baseUniform[i][1], baseUniform[i + 1][0] - baseUniform[i][0]);
      if (i > 0) {
        while (ang - theta[i - 1] > Math.PI) ang -= Math.PI * 2;
        while (ang - theta[i - 1] < -Math.PI) ang += Math.PI * 2;
      }
      theta[i] = ang;
    }

    for (let it = 0; it < 480; it++) {
      let changed = false;
      for (let i = 0; i < theta.length - 1; i++) {
        const d = theta[i + 1] - theta[i];
        if (Math.abs(d) > maxDTheta * 0.98) {
          changed = true;
          const excess = d - Math.sign(d) * maxDTheta * 0.96;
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

    // Align endpoints smoothly to original start/end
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

    // Measure max deviation from original sketch waypoints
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

    // 3. Extend lead-in and lead-out tangentially beyond visible edges
    const tStartX = corePts[1][0] - corePts[0][0];
    const tStartY = corePts[1][1] - corePts[0][1];
    const tStartL = Math.hypot(tStartX, tStartY) || 1;
    const extStart = Math.max(0.15, (corePts[0][0] - (cfg.leadInStartX ?? -1.2)) / Math.max(0.2, tStartX / tStartL));
    const leadInSteps = 30;
    const leadInPts = [];
    for (let k = leadInSteps; k >= 1; k--) {
      const f = (k / leadInSteps) * extStart;
      leadInPts.push([corePts[0][0] - (tStartX / tStartL) * f, corePts[0][1] - (tStartY / tStartL) * f]);
    }

    const tEndX = corePts[M - 1][0] - corePts[M - 2][0];
    const tEndY = corePts[M - 1][1] - corePts[M - 2][1];
    const tEndL = Math.hypot(tEndX, tEndY) || 1;
    const extEnd = Math.max(0.15, ((cfg.leadOutEndX ?? 1.2) - corePts[M - 1][0]) / Math.max(0.2, tEndX / tEndL));
    const leadOutSteps = 30;
    const leadOutPts = [];
    for (let k = 1; k <= leadOutSteps; k++) {
      const f = (k / leadOutSteps) * extEnd;
      leadOutPts.push([corePts[M - 1][0] + (tEndX / tEndL) * f, corePts[M - 1][1] + (tEndY / tEndL) * f]);
    }

    const fullPts = [...leadInPts, ...corePts, ...leadOutPts];

    // 4. Adaptive curvature-proportional resampling (900..1200 samples, >= 16 per 90°)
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

    const sampleU = new Float32Array(totalSamples * 2);
    let ptrF = 0;
    const totalW = weightCum[F - 1];
    for (let i = 0; i < totalSamples; i++) {
      const targetW = (totalW * i) / (totalSamples - 1);
      while (ptrF < F - 2 && weightCum[ptrF + 1] < targetW) ptrF++;
      const denom = Math.max(1e-8, weightCum[ptrF + 1] - weightCum[ptrF]);
      const frac = (targetW - weightCum[ptrF]) / denom;
      sampleU[i * 2] = lerp(fullPts[ptrF][0], fullPts[ptrF + 1][0], frac);
      sampleU[i * 2 + 1] = lerp(fullPts[ptrF][1], fullPts[ptrF + 1][1], frac);
      const sU = lerp(fArc[ptrF], fArc[ptrF + 1], frac);
      this.arcLen[i] = sU * uScale;
    }
    this.totalArcLength = totalArcU * uScale;

    this.centerlineU = [];
    for (let i = 0; i < totalSamples; i += 4) {
      this.centerlineU.push([sampleU[i * 2], sampleU[i * 2 + 1]]);
    }

    // 5. Compute tangent, curvature R(s), and width limiter w_eff(s)
    const txArr = new Float32Array(totalSamples);
    const tyArr = new Float32Array(totalSamples);
    const curvRU = new Float32Array(totalSamples);

    for (let i = 0; i < totalSamples; i++) {
      const iPrev = Math.max(0, i - 1);
      const iNext = Math.min(totalSamples - 1, i + 1);
      const dx = sampleU[iNext * 2] - sampleU[iPrev * 2];
      const dy = sampleU[iNext * 2 + 1] - sampleU[iPrev * 2 + 1];
      const len = Math.hypot(dx, dy) || 1;
      txArr[i] = dx / len;
      tyArr[i] = dy / len;
    }

    let minR = Infinity;
    for (let i = 0; i < totalSamples; i++) {
      const iPrev = Math.max(0, i - 1);
      const iNext = Math.min(totalSamples - 1, i + 1);
      const dot = clamp(txArr[iPrev] * txArr[iNext] + tyArr[iPrev] * tyArr[iNext], -1, 1);
      const ang = Math.acos(dot);
      const dsLocal = Math.max(1e-6, (this.arcLen[iNext] - this.arcLen[iPrev]) / uScale);
      const rU = ang > 1e-5 ? dsLocal / ang : 1e6;
      curvRU[i] = rU;
      if (rU < minR) minR = rU;
    }
    this.minCurvatureRadiusU = minR;
    this.minBendRadiusW = minR / widthU;

    // Width limiter w_eff(s) = max(0.55*w0, min(w0, 1.6*R(s))) smoothed over ±1 band width
    const rawW = new Float32Array(totalSamples);
    for (let i = 0; i < totalSamples; i++) {
      rawW[i] = Math.max(0.55 * widthU, Math.min(widthU, 1.6 * curvRU[i]));
    }
    const smoothR = widthDesign;
    for (let i = 0; i < totalSamples; i++) {
      let sum = 0;
      let wt = 0;
      const s0 = this.arcLen[i];
      for (let j = i; j >= 0 && s0 - this.arcLen[j] <= smoothR; j--) {
        const w = 1 - (s0 - this.arcLen[j]) / smoothR;
        sum += rawW[j] * w;
        wt += w;
      }
      for (let j = i + 1; j < totalSamples && this.arcLen[j] - s0 <= smoothR; j++) {
        const w = 1 - (this.arcLen[j] - s0) / smoothR;
        sum += rawW[j] * w;
        wt += w;
      }
      this.effHalfW[i] = 0.5 * (sum / Math.max(1e-5, wt)) * uScale;
    }

    // 6. Locate closest arc positions for the 3 bottom tips & 3 loop tops
    const findClosestArc = (wp) => {
      let bestI = 0;
      let bestD = Infinity;
      for (let i = 0; i < totalSamples; i++) {
        const d = Math.hypot(sampleU[i * 2] - wp[0], sampleU[i * 2 + 1] - wp[1]);
        if (d < bestD) {
          bestD = d;
          bestI = i;
        }
      }
      return bestI;
    };

    const tipIndices = (cfg.tipIndices || [15, 35, 57]).map((idx) => findClosestArc(raw[idx]));
    const topIndices = (cfg.topIndices || [9, 26, 48]).map((idx) => findClosestArc(raw[idx]));
    this.tipPointsU = tipIndices.map((idx) => [sampleU[idx * 2], sampleU[idx * 2 + 1]]);
    this.topPointsU = topIndices.map((idx) => [sampleU[idx * 2], sampleU[idx * 2 + 1]]);

    const tipArcs = tipIndices.map((idx) => this.arcLen[idx]);
    const topArcs = topIndices.map((idx) => this.arcLen[idx]);

    // 7. Depth z(s) aligned with turns (±3.0 widths) & smootherstep twist (50° tips, 25° tops over ±3.5 widths)
    const crossArcs = [];
    for (let i = 1; i < totalSamples; i++) {
      if ((txArr[i - 1] >= 0 && txArr[i] < 0) || (txArr[i - 1] < 0 && txArr[i] >= 0)) {
        crossArcs.push(0.5 * (this.arcLen[i - 1] + this.arcLen[i]));
      }
    }
    const depthAmp = cfg.depthAmpU * uScale;
    const depthTrans = Math.max(1, (cfg.depthTransWidths ?? 3.0) * widthDesign);
    const frontSign = cfg.frontSign ?? 1;

    for (let i = 0; i < totalSamples; i++) {
      const s = this.arcLen[i];
      let minDist = Infinity;
      for (let k = 0; k < crossArcs.length; k++) {
        const d = Math.abs(s - crossArcs[k]);
        if (d < minDist) minDist = d;
      }
      const signed = (txArr[i] >= 0 ? 1 : -1) * minDist;
      const z = frontSign * depthAmp * (2 * smootherstep(-depthTrans, depthTrans, signed) - 1);

      this.basePos[i * 3] = sampleU[i * 2] * uScale;
      this.basePos[i * 3 + 1] = sampleU[i * 2 + 1] * uScale;
      this.basePos[i * 3 + 2] = z;
    }

    const baseTilt = cfg.baseTiltDeg * DEG2RAD;
    const tipPeak = (cfg.tipTwistDeg ?? 50) * DEG2RAD;
    const topPeak = (cfg.topTwistDeg ?? 25) * DEG2RAD;
    const twistHalfSpan = Math.max(1, (cfg.twistWidths ?? 3.5) * widthDesign);

    const tangent = new THREE.Vector3();
    const binormal = new THREE.Vector3();
    const normal = new THREE.Vector3();
    const projWidthArr = this.projWidthAttr.array;
    const curvRAttrArr = this.curvRAttr.array;
    let minProjRatio = 1.0;

    for (let i = 0; i < totalSamples; i++) {
      const iPrev = Math.max(0, i - 1);
      const iNext = Math.min(totalSamples - 1, i + 1);
      tangent.set(
        this.basePos[iNext * 3] - this.basePos[iPrev * 3],
        this.basePos[iNext * 3 + 1] - this.basePos[iPrev * 3 + 1],
        this.basePos[iNext * 3 + 2] - this.basePos[iPrev * 3 + 2]
      ).normalize();

      const nx = -tyArr[i];
      const ny = txArr[i];

      const s = this.arcLen[i];
      let tipW = 0;
      for (let k = 0; k < tipArcs.length; k++) {
        const w = 1 - smootherstep(0, twistHalfSpan, Math.abs(s - tipArcs[k]));
        if (w > tipW) tipW = w;
      }
      let topW = 0;
      for (let k = 0; k < topArcs.length; k++) {
        const w = 1 - smootherstep(0, twistHalfSpan, Math.abs(s - topArcs[k]));
        if (w > topW) topW = w;
      }
      const tau = Math.max(lerp(baseTilt, tipPeak, tipW), lerp(baseTilt, topPeak, topW));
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
      if (projRatio < minProjRatio) minProjRatio = projRatio;
      projWidthArr[i * 2] = projRatio;
      projWidthArr[i * 2 + 1] = projRatio;

      const rInWidths = curvRU[i] / widthU;
      curvRAttrArr[i * 2] = rInWidths;
      curvRAttrArr[i * 2 + 1] = rInWidths;
    }
    this.minProjWidthRatio = minProjRatio;

    // 8. Text-bearing strands: T_s.x > 0.35*|T_s|, hidden where R < 2.5*width, hide runs < 0.12 U
    const vw = cfg.viewportW || 1920;
    const vh = cfg.viewportH || 900;
    const scaleS = cfg.s || 1;
    const offsetX = cfg.dx || 0;
    const offsetY = cfg.dy || 0;
    const cam = makeFinalCamera(vw, vh, cfg.fovDeg);

    const projA = new THREE.Vector3();
    const projB = new THREE.Vector3();
    const isText = new Uint8Array(totalSamples);
    let prevText = 1;

    for (let i = 0; i < totalSamples; i++) {
      const iPrev = Math.max(0, i - 1);
      const iNext = Math.min(totalSamples - 1, i + 1);
      projA.set(
        this.basePos[iPrev * 3] * scaleS + offsetX,
        this.basePos[iPrev * 3 + 1] * scaleS - offsetY,
        this.basePos[iPrev * 3 + 2] * scaleS
      ).project(cam);
      projB.set(
        this.basePos[iNext * 3] * scaleS + offsetX,
        this.basePos[iNext * 3 + 1] * scaleS - offsetY,
        this.basePos[iNext * 3 + 2] * scaleS
      ).project(cam);

      const tsx = (projB.x - projA.x) * (vw * 0.5);
      const tsy = (projB.y - projA.y) * (vh * 0.5);
      const cosA = tsx / (Math.hypot(tsx, tsy) || 1);

      if (cosA > cfg.textMinCos + 0.05) prevText = 1;
      else if (cosA < cfg.textMinCos - 0.05) prevText = 0;
      isText[i] = prevText;
    }

    // Hide any visible text run shorter than 0.12 U
    const minRunLen = (cfg.textMinRunU ?? 0.12) * uScale;
    let runStart = -1;
    for (let i = 0; i <= totalSamples; i++) {
      const active = i < totalSamples && isText[i] === 1 && curvRU[i] >= 2.2 * widthU;
      if (active && runStart === -1) {
        runStart = i;
      } else if (!active && runStart !== -1) {
        const runLen = this.arcLen[i - 1] - this.arcLen[runStart];
        if (runLen < minRunLen) {
          for (let j = runStart; j < i; j++) isText[j] = 0;
        }
        runStart = -1;
      }
    }

    const maskBoundaries = [];
    for (let i = 1; i < totalSamples; i++) {
      if (isText[i] !== isText[i - 1]) {
        maskBoundaries.push(0.5 * (this.arcLen[i - 1] + this.arcLen[i]));
      }
    }

    const uvArr = this.uvAttr.array;
    const arcArr = this.arcAttr.array;
    const maskArr = this.textMaskAttr.array;
    const halfMaskTrans = Math.max(1, widthDesign * 0.5);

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

      let minDist = Infinity;
      for (let k = 0; k < maskBoundaries.length; k++) {
        const d = Math.abs(s - maskBoundaries[k]);
        if (d < minDist) minDist = d;
      }
      const signedD = (isText[i] ? 1 : -1) * minDist;
      let m = maskBoundaries.length > 0
        ? smoothstep(-halfMaskTrans, halfMaskTrans, signedD)
        : (isText[i] ? 1.0 : 0.0);

      // Hide glyphs near turns: 1 - smoothstep(1/(3.2*w), 1/(2.0*w), kappa)
      const kw = widthU / Math.max(1e-5, curvRU[i]);
      const turnFade = 1 - smoothstep(1 / 3.2, 1 / 2.0, kw);
      m *= turnFade;

      this.textMaskArr[i] = m;
      maskArr[i * 2] = m;
      maskArr[i * 2 + 1] = m;
    }

    this.uvAttr.needsUpdate = true;
    this.arcAttr.needsUpdate = true;
    this.textMaskAttr.needsUpdate = true;
    this.projWidthAttr.needsUpdate = true;
    this.curvRAttr.needsUpdate = true;
    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 4000);
  }

  update({ head, settle, idleTime, idleEnabled }) {
    const cfg = this.config;
    const totalArc = this.totalArcLength;
    const headS = clamp(head, 0, 1) * totalArc;
    const settleScale = lerp(cfg.settleScale ?? 1.10, 1.0, clamp(settle, 0, 1));

    const fullW = cfg.widthDesign ?? cfg.width;
    const tipTaperLen = Math.max(1, fullW * cfg.tipTaperFrac);

    const posArr = this.posAttr.array;
    const wDirArr = this.widthDirAttr.array;

    const uScale = (cfg.uDesign ?? 980) * (cfg.layoutScale ?? 1);
    const phase = idleEnabled ? (idleTime / cfg.idlePeriodSec) * Math.PI * 2 : 0;
    const zAmp = (cfg.idleZAmpU ?? 0.008) * uScale;
    const maxTwist = (cfg.idleTwistDeg ?? 2.5) * DEG2RAD;

    let headX = this.basePos[0];
    let headY = this.basePos[1];
    let headZ = this.basePos[2];
    let headHalfW = 0;

    for (let i = 0; i < this.sampleCount; i++) {
      const s = this.arcLen[i];
      const taper = smoothstep(0, tipTaperLen, headS - s);
      const halfW = this.effHalfW[i] * taper;

      const i3 = i * 3;
      const px = this.basePos[i3] * settleScale;
      const py = this.basePos[i3 + 1] * settleScale;
      let pz = this.basePos[i3 + 2];

      let bx = this.baseB[i3];
      let by = this.baseB[i3 + 1];
      let bz = this.baseB[i3 + 2];

      const nx = this.baseN[i3];
      const ny = this.baseN[i3 + 1];
      const nz = this.baseN[i3 + 2];

      if (idleEnabled) {
        pz += zAmp * Math.sin(phase + s * 0.0025);
        const twist = maxTwist * Math.sin(phase * 0.85 + s * 0.0017);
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
