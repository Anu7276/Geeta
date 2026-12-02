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

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Evaluates a 2D centripetal Catmull-Rom segment between p1 and p2 (alpha = 0.5).
 */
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

/**
 * Builds the PerspectiveCamera matching the final-pose (settle=1) render camera.
 */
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

/**
 * Pure responsive layout calculator.
 * Scales 1 U = stageW * inkWidthRatio, ensures edge-to-edge bleed using
 * clientWidth, and checks vertical 5% viewport safety.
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

  // Vertical safety check: path spans y in [-0.172, +0.119] U plus half band width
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
 * with centripetal Catmull-Rom spline, tip fillets, edge-on tip twists,
 * rising/return depth separation, and aTextMask for text-bearing strands.
 */
export class RibbonGeometry {
  constructor(config) {
    this.config = { ...config };
    this.geometry = new THREE.BufferGeometry();
    this.sampleCount = 0;
    this.totalArcLength = 0;
    this.pathLengthU = 0;
    this.minCurvatureRadiusU = 0;
    this.tipPointsU = [];
    this.centerlineU = [];
    this.textMaskArr = null;

    this.basePos = null;
    this.baseB = null;
    this.baseN = null;
    this.arcLen = null;
    this.posAttr = null;
    this.uvAttr = null;
    this.arcAttr = null;
    this.widthDirAttr = null;
    this.textMaskAttr = null;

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
    const totalSamples = Math.max(120, Math.round(cfg.sampleCount || 720));
    const needsRealloc = totalSamples !== this.sampleCount;
    this.sampleCount = totalSamples;

    if (needsRealloc) {
      this.basePos = new Float32Array(totalSamples * 3);
      this.baseB = new Float32Array(totalSamples * 3);
      this.baseN = new Float32Array(totalSamples * 3);
      this.arcLen = new Float32Array(totalSamples);
      this.textMaskArr = new Float32Array(totalSamples);

      const vertCount = totalSamples * 2;
      const positions = new Float32Array(vertCount * 3);
      const widthDirs = new Float32Array(vertCount * 3);
      const uvs = new Float32Array(vertCount * 2);
      const arcs = new Float32Array(vertCount);
      const textMasks = new Float32Array(vertCount);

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

      this.geometry.setAttribute("position", this.posAttr);
      this.geometry.setAttribute("aWidthDir", this.widthDirAttr);
      this.geometry.setAttribute("uv", this.uvAttr);
      this.geometry.setAttribute("aArc", this.arcAttr);
      this.geometry.setAttribute("aTextMask", this.textMaskAttr);
      this.geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    }

    // 1. Build filleted control points in U + tangent lead-in / lead-out extensions
    const raw = cfg.waypoints;
    const tipSet = new Set(cfg.tipIndices || [15, 35, 57]);
    const filletDist = cfg.tipFilletMult * widthU;
    const ctrl = [];
    const tipMarkerIndices = [];

    for (let i = 0; i < raw.length; i++) {
      if (tipSet.has(i) && i > 0 && i < raw.length - 1) {
        const prev = raw[i - 1];
        const v = raw[i];
        const next = raw[i + 1];
        const dIn = Math.hypot(prev[0] - v[0], prev[1] - v[1]) || 1;
        const dOut = Math.hypot(next[0] - v[0], next[1] - v[1]) || 1;
        const trimIn = Math.min(filletDist, dIn * 0.45);
        const trimOut = Math.min(filletDist, dOut * 0.45);

        const q1 = [v[0] + ((prev[0] - v[0]) / dIn) * trimIn, v[1] + ((prev[1] - v[1]) / dIn) * trimIn];
        const q2 = [v[0] + ((next[0] - v[0]) / dOut) * trimOut, v[1] + ((next[1] - v[1]) / dOut) * trimOut];
        const qMid = [
          lerp(0.5 * (q1[0] + q2[0]), v[0], 0.5),
          lerp(0.5 * (q1[1] + q2[1]), v[1], 0.5),
        ];
        ctrl.push(q1);
        tipMarkerIndices.push(ctrl.length);
        ctrl.push(qMid);
        ctrl.push(q2);
      } else {
        ctrl.push([raw[i][0], raw[i][1]]);
      }
    }

    // Extend first and last segments along their tangents beyond visible edges
    const first = ctrl[0];
    const second = ctrl[1];
    const tStartX = second[0] - first[0];
    const tStartY = second[1] - first[1];
    const tStartLen = Math.hypot(tStartX, tStartY) || 1;
    const targetStartX = cfg.leadInStartX ?? -1.2;
    const extStartDist = Math.max(0.15, (first[0] - targetStartX) / Math.max(0.2, tStartX / tStartLen));
    const pLeadIn = [
      first[0] - (tStartX / tStartLen) * extStartDist,
      first[1] - (tStartY / tStartLen) * extStartDist,
    ];

    const last = ctrl[ctrl.length - 1];
    const prevLast = ctrl[ctrl.length - 2];
    const tEndX = last[0] - prevLast[0];
    const tEndY = last[1] - prevLast[1];
    const tEndLen = Math.hypot(tEndX, tEndY) || 1;
    const targetEndX = cfg.leadOutEndX ?? 1.2;
    const extEndDist = Math.max(0.15, (targetEndX - last[0]) / Math.max(0.2, tEndX / tEndLen));
    const pLeadOut = [
      last[0] + (tEndX / tEndLen) * extEndDist,
      last[1] + (tEndY / tEndLen) * extEndDist,
    ];

    const fullCtrl = [pLeadIn, ...ctrl, pLeadOut];
    const shiftedTips = tipMarkerIndices.map((idx) => idx + 1);

    // Phantom endpoints for Catmull-Rom
    const phantomStart = [
      2 * fullCtrl[0][0] - fullCtrl[1][0],
      2 * fullCtrl[0][1] - fullCtrl[1][1],
    ];
    const phantomEnd = [
      2 * fullCtrl[fullCtrl.length - 1][0] - fullCtrl[fullCtrl.length - 2][0],
      2 * fullCtrl[fullCtrl.length - 1][1] - fullCtrl[fullCtrl.length - 2][1],
    ];
    const padded = [phantomStart, ...fullCtrl, phantomEnd];

    // 2. Dense centripetal Catmull-Rom sampling + arc length table
    const SUB = 36;
    const segCount = fullCtrl.length - 1;
    const densePts = new Float32Array((segCount * SUB + 1) * 2);
    const denseArc = new Float32Array(segCount * SUB + 1);
    const outPt = [0, 0];
    const tipArcs = [];

    let dIdx = 0;
    let accum = 0;
    for (let seg = 0; seg < segCount; seg++) {
      const p0 = padded[seg];
      const p1 = padded[seg + 1];
      const p2 = padded[seg + 2];
      const p3 = padded[seg + 3];

      if (shiftedTips.includes(seg + 1)) {
        tipArcs.push(accum);
      }

      const steps = seg === segCount - 1 ? SUB + 1 : SUB;
      for (let k = 0; k < steps; k++) {
        const t = k / SUB;
        evalCentripetalCR(p0, p1, p2, p3, t, outPt);
        densePts[dIdx * 2] = outPt[0];
        densePts[dIdx * 2 + 1] = outPt[1];
        if (dIdx > 0) {
          const dx = outPt[0] - densePts[(dIdx - 1) * 2];
          const dy = outPt[1] - densePts[(dIdx - 1) * 2 + 1];
          accum += Math.hypot(dx, dy);
        }
        denseArc[dIdx] = accum;
        dIdx++;
      }
    }

    const totalArcU = accum;
    this.pathLengthU = totalArcU;
    this.tipPointsU = shiftedTips.map((idx) => fullCtrl[idx]);

    // 3. Uniform arc-length resampling to totalSamples
    const sampleU = new Float32Array(totalSamples * 2);
    let ptrD = 0;
    for (let i = 0; i < totalSamples; i++) {
      const targetS = (i / (totalSamples - 1)) * totalArcU;
      while (ptrD < dIdx - 2 && denseArc[ptrD + 1] < targetS) {
        ptrD++;
      }
      const s0 = denseArc[ptrD];
      const s1 = denseArc[ptrD + 1];
      const frac = s1 > s0 ? (targetS - s0) / (s1 - s0) : 0;
      sampleU[i * 2] = lerp(densePts[ptrD * 2], densePts[(ptrD + 1) * 2], frac);
      sampleU[i * 2 + 1] = lerp(densePts[ptrD * 2 + 1], densePts[(ptrD + 1) * 2 + 1], frac);
      this.arcLen[i] = targetS * uScale;
    }
    this.totalArcLength = totalArcU * uScale;
    this.centerlineU = [];
    for (let i = 0; i < totalSamples; i += 4) {
      this.centerlineU.push([sampleU[i * 2], sampleU[i * 2 + 1]]);
    }

    // 4. Compute tangent in XY, min curvature radius, depth z(s), and frames B, N
    const txArr = new Float32Array(totalSamples);
    const tyArr = new Float32Array(totalSamples);
    let minCurvR = Infinity;
    const dsU = totalArcU / (totalSamples - 1);

    for (let i = 0; i < totalSamples; i++) {
      const iPrev = Math.max(0, i - 1);
      const iNext = Math.min(totalSamples - 1, i + 1);
      const dx = sampleU[iNext * 2] - sampleU[iPrev * 2];
      const dy = sampleU[iNext * 2 + 1] - sampleU[iPrev * 2 + 1];
      const len = Math.hypot(dx, dy) || 1;
      txArr[i] = dx / len;
      tyArr[i] = dy / len;
    }

    for (let i = 1; i < totalSamples - 1; i++) {
      const dtx = txArr[i + 1] - txArr[i - 1];
      const dty = tyArr[i + 1] - tyArr[i - 1];
      const kappa = Math.hypot(dtx, dty) / (2 * dsU);
      if (kappa > 1e-4) {
        const r = 1 / kappa;
        if (r < minCurvR) minCurvR = r;
      }
    }
    this.minCurvatureRadiusU = minCurvR === Infinity ? 0 : minCurvR;

    // Depth z(s): +A on rising strands, -A on return strands, smooth across crossings
    const crossArcs = [];
    for (let i = 1; i < totalSamples; i++) {
      if ((txArr[i - 1] >= 0 && txArr[i] < 0) || (txArr[i - 1] < 0 && txArr[i] >= 0)) {
        crossArcs.push(0.5 * (this.arcLen[i - 1] + this.arcLen[i]));
      }
    }
    const depthAmp = cfg.depthAmpU * uScale;
    const depthTrans = Math.max(1, cfg.depthTransWidths * widthDesign);
    const frontSign = cfg.frontSign ?? 1;

    for (let i = 0; i < totalSamples; i++) {
      const s = this.arcLen[i];
      let minDist = Infinity;
      for (let k = 0; k < crossArcs.length; k++) {
        const d = Math.abs(s - crossArcs[k]);
        if (d < minDist) minDist = d;
      }
      const signed = (txArr[i] >= 0 ? 1 : -1) * minDist;
      const z = frontSign * depthAmp * (2 * smoothstep(-depthTrans, depthTrans, signed) - 1);

      this.basePos[i * 3] = sampleU[i * 2] * uScale;
      this.basePos[i * 3 + 1] = sampleU[i * 2 + 1] * uScale;
      this.basePos[i * 3 + 2] = z;
    }

    // Frames: n = rot90(T) in screen plane, rotated about T by tau(s) -> 90° at tips
    const baseTilt = cfg.baseTiltDeg * DEG2RAD;
    const tipEdgeOnLen = Math.max(1, cfg.tipEdgeOnWidths * widthDesign);
    const tipArcsDesign = tipArcs.map((a) => a * uScale);

    const tangent = new THREE.Vector3();
    const binormal = new THREE.Vector3();
    const normal = new THREE.Vector3();

    for (let i = 0; i < totalSamples; i++) {
      const iPrev = Math.max(0, i - 1);
      const iNext = Math.min(totalSamples - 1, i + 1);
      tangent.set(
        this.basePos[iNext * 3] - this.basePos[iPrev * 3],
        this.basePos[iNext * 3 + 1] - this.basePos[iPrev * 3 + 1],
        this.basePos[iNext * 3 + 2] - this.basePos[iPrev * 3 + 2]
      ).normalize();

      // In-plane normal rot90(T): (-ty, tx, 0) -> points UP on rightward strands
      const nx = -tyArr[i];
      const ny = txArr[i];

      let tipWeight = 0;
      const s = this.arcLen[i];
      for (let k = 0; k < tipArcsDesign.length; k++) {
        const w = 1 - smoothstep(0, tipEdgeOnLen, Math.abs(s - tipArcsDesign[k]));
        if (w > tipWeight) tipWeight = w;
      }
      const tau = lerp(baseTilt, Math.PI * 0.5, tipWeight);
      const ct = Math.cos(tau);
      const st = Math.sin(tau);

      // Rotate n around T (approx in-plane): B = n*cos(tau) + (0,0,1)*sin(tau), orthogonalized
      binormal.set(nx * ct, ny * ct, st);
      binormal.addScaledVector(tangent, -binormal.dot(tangent)).normalize();
      normal.crossVectors(tangent, binormal).normalize();

      this.baseB[i * 3] = binormal.x;
      this.baseB[i * 3 + 1] = binormal.y;
      this.baseB[i * 3 + 2] = binormal.z;

      this.baseN[i * 3] = normal.x;
      this.baseN[i * 3 + 1] = normal.y;
      this.baseN[i * 3 + 2] = normal.z;
    }

    // 5. Text-bearing strands (T_s.x > 0.35 * |T_s| with hysteresis) from final pose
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
      const m = maskBoundaries.length > 0
        ? smoothstep(-halfMaskTrans, halfMaskTrans, signedD)
        : (isText[i] ? 1.0 : 0.0);

      this.textMaskArr[i] = m;
      maskArr[i * 2] = m;
      maskArr[i * 2 + 1] = m;
    }

    this.uvAttr.needsUpdate = true;
    this.arcAttr.needsUpdate = true;
    this.textMaskAttr.needsUpdate = true;
    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 4000);
  }

  update({ head, settle, idleTime, idleEnabled }) {
    const cfg = this.config;
    const totalArc = this.totalArcLength;
    const headS = clamp(head, 0, 1) * totalArc;
    const settleScale = lerp(cfg.settleScale ?? 1.10, 1.0, clamp(settle, 0, 1));

    const fullW = cfg.widthDesign ?? cfg.width;
    const halfFull = fullW * 0.5;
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
      const halfW = halfFull * taper;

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
        // Subtle breathing of z (<= 0.01 U) and twist (<= 3 deg), no 2D layout drift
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
