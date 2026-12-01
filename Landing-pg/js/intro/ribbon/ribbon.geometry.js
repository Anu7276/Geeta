import * as THREE from "three";
import { RIBBON_CONFIG } from "./ribbon.config.js";

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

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
 * Builds the combined rotation matrix: Rx(tilt) -> Rz(roll) -> Ry(yaw).
 */
function buildHelixRotation(cfg) {
  const mTilt = new THREE.Matrix4().makeRotationX(cfg.tiltDeg * DEG2RAD);
  const mRoll = new THREE.Matrix4().makeRotationZ(cfg.rollDeg * DEG2RAD);
  const mYaw = new THREE.Matrix4().makeRotationY(cfg.yawDeg * DEG2RAD);
  return new THREE.Matrix4().multiplyMatrices(mYaw, mRoll).multiply(mTilt);
}

/**
 * Evaluates a point on the helical coil in design units.
 */
function evalCoilPoint(u, loops, theta0, reachX, pitch, ry, rz, centerOffsetY, rotMat, out) {
  const theta = theta0 + Math.PI * 2 * loops * u;
  const xl = -reachX + pitch * ((theta - theta0) / (Math.PI * 2));
  const env = 0.8 + 0.2 * Math.sin(Math.PI * u);
  const yl = ry * env * Math.sin(theta);
  const zl = rz * env * Math.cos(theta);

  out.set(xl, yl, zl).applyMatrix4(rotMat);
  out.y += centerOffsetY;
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
 * Projects coil samples (including ±halfWidth along the band frame B)
 * through the real PerspectiveCamera and returns screen-space bounding box in CSS px.
 */
function measureCoilScreenBbox({
  viewportW,
  viewportH,
  s,
  dx,
  dy,
  loops,
  reachX,
  pitch,
  ry,
  rz,
  centerOffsetY,
  halfWidthDesign,
  rotMat,
  cam,
  cfg,
}) {
  const axis = new THREE.Vector3(1, 0, 0).applyMatrix4(rotMat).normalize();
  const N = 180;
  const pts = [];
  for (let i = 0; i < N; i++) {
    const p = new THREE.Vector3();
    evalCoilPoint(
      i / (N - 1),
      loops,
      cfg.theta0,
      reachX,
      pitch,
      ry,
      rz,
      centerOffsetY,
      rotMat,
      p
    );
    pts.push(p);
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  const tangent = new THREE.Vector3();
  const binormal = new THREE.Vector3();
  const edgePt = new THREE.Vector3();

  for (let i = 0; i < N; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(N - 1, i + 1)];
    tangent.subVectors(next, prev).normalize();
    binormal.copy(axis).addScaledVector(tangent, -axis.dot(tangent)).normalize();

    for (const sign of [-1, 1]) {
      edgePt.copy(pts[i]).addScaledVector(binormal, sign * halfWidthDesign);
      edgePt.multiplyScalar(s);
      edgePt.x += dx;
      edgePt.y -= dy;
      edgePt.project(cam);

      const sx = (edgePt.x * 0.5 + 0.5) * viewportW;
      const sy = (-edgePt.y * 0.5 + 0.5) * viewportH;
      if (sx < minX) minX = sx;
      if (sx > maxX) maxX = sx;
      if (sy < minY) minY = sy;
      if (sy > maxY) maxY = sy;
    }
  }

  return { minX, maxX, minY, maxY };
}

/**
 * Pure responsive layout calculator with measured perspective vertical band fit.
 * Solves vertical scale (vs) and centerOffsetY so the final-pose coil bbox
 * fills [textCenterY - bandTopRatio*stageH, textCenterY + bandBottomRatio*stageH].
 */
export function computeLayout(viewportW, viewportH, stageRect, config = RIBBON_CONFIG, parentRect = null) {
  const vw = Math.max(1, viewportW);
  const vh = Math.max(1, viewportH);
  const stageW = Math.max(1, stageRect?.width || 1000);
  const stageH = Math.max(1, stageRect?.height || stageW * (1942 / 6237));
  const s = stageW / 1000;
  const textHalf = config.textHalf;
  const viewHalf = (vw * 0.5) / s;

  const loops = vw < config.mobileBreakpointPx ? config.mobileLoops : config.desktopLoops;
  const reachX = clamp(
    viewHalf * config.reachRatio,
    textHalf * config.reachMinMult,
    textHalf * config.reachMaxMult
  );
  const pitch = (2 * reachX) / Math.max(0.5, loops);

  const widthPx = clamp(config.widthStageRatio * stageW, config.widthMinPx, config.widthMaxPx);
  const widthDesign = widthPx / s;
  const halfW = widthDesign * 0.5;

  const leadInStartX = -(viewHalf + 2 * widthDesign);
  const leadOutEndX = +(viewHalf + 2 * widthDesign);

  const dx = parentRect && stageRect?.left !== undefined
    ? stageRect.left + stageW * 0.5 - ((parentRect.left || 0) + vw * 0.5)
    : 0;
  const dy = parentRect && stageRect?.top !== undefined
    ? stageRect.top + stageH * 0.5 - ((parentRect.top || 0) + vh * 0.5)
    : 0;

  const textCenterY = vh * 0.5 + dy;
  const bandTopPx = Math.max(2, textCenterY - config.bandTopRatio * stageH);
  const bandBottomPx = Math.min(vh - 2, textCenterY + config.bandBottomRatio * stageH);
  const bandHeightPx = Math.max(10, bandBottomPx - bandTopPx);
  const bandCenterY = 0.5 * (bandTopPx + bandBottomPx);

  const cam = makeFinalCamera(vw, vh, config.fovDeg);
  const rotMat = buildHelixRotation(config);

  // Pass 1: measure coil span at vs=1.0, offset=0
  const m0 = measureCoilScreenBbox({
    viewportW: vw,
    viewportH: vh,
    s,
    dx,
    dy,
    loops,
    reachX,
    pitch,
    ry: config.ry,
    rz: config.rz,
    centerOffsetY: 0,
    halfWidthDesign: halfW,
    rotMat,
    cam,
    cfg: config,
  });

  const coilSpan0 = Math.max(1, m0.maxY - m0.minY - widthPx);
  const targetSpan = Math.max(1, bandHeightPx - widthPx);
  let vs = clamp(targetSpan / coilSpan0, config.vsMin, config.vsMax);

  // Pass 2: iterative refinement (2 steps) for vs and centerOffsetY to fill band within ±3%
  let centerOffsetY = 0;
  let finalBbox = m0;
  for (let iter = 0; iter < 3; iter++) {
    finalBbox = measureCoilScreenBbox({
      viewportW: vw,
      viewportH: vh,
      s,
      dx,
      dy,
      loops,
      reachX,
      pitch,
      ry: config.ry * vs,
      rz: config.rz * vs,
      centerOffsetY,
      halfWidthDesign: halfW,
      rotMat,
      cam,
      cfg: config,
    });

    const curH = Math.max(1, finalBbox.maxY - finalBbox.minY);
    const curCenter = 0.5 * (finalBbox.minY + finalBbox.maxY);
    centerOffsetY += -(bandCenterY - curCenter) / s;

    const spanErr = (bandHeightPx - widthPx) / Math.max(1, curH - widthPx);
    vs = clamp(vs * spanErr, config.vsMin, config.vsMax);
  }

  finalBbox = measureCoilScreenBbox({
    viewportW: vw,
    viewportH: vh,
    s,
    dx,
    dy,
    loops,
    reachX,
    pitch,
    ry: config.ry * vs,
    rz: config.rz * vs,
    centerOffsetY,
    halfWidthDesign: halfW,
    rotMat,
    cam,
    cfg: config,
  });

  const ry = config.ry * vs;
  const rz = config.rz * vs;
  const topMarginPx = finalBbox.minY - bandTopPx;
  const bottomMarginPx = bandBottomPx - finalBbox.maxY;

  return {
    viewportW: vw,
    viewportH: vh,
    stageW,
    stageH,
    s,
    dx,
    dy,
    viewHalf,
    loops,
    reachX,
    pitch,
    vs,
    ry,
    rz,
    centerOffsetY,
    widthPx,
    widthDesign,
    leadInStartX,
    leadOutEndX,
    bandTopPx,
    bandBottomPx,
    bandHeightPx,
    measuredBbox: {
      minX: finalBbox.minX,
      maxX: finalBbox.maxX,
      minY: finalBbox.minY,
      maxY: finalBbox.maxY,
      topMarginPx,
      bottomMarginPx,
      topMarginPct: (topMarginPx / bandHeightPx) * 100,
      bottomMarginPct: (bottomMarginPx / bandHeightPx) * 100,
    },
  };
}

/**
 * Manages the custom BufferGeometry for the 3D helical Sanskrit ribbon,
 * including per-sample screen-space orientation (aFlip) and switching masks (aMask).
 */
export class RibbonGeometry {
  constructor(config) {
    this.config = { ...config };
    this.geometry = new THREE.BufferGeometry();
    this.sampleCount = 0;
    this.totalArcLength = 0;
    this.avgStrandAngleDeg = 0;
    this.switchingPointCount = 0;

    this.basePos = null;
    this.baseB = null;
    this.baseN = null;
    this.arcLen = null;
    this.posAttr = null;
    this.uvAttr = null;
    this.arcAttr = null;
    this.widthDirAttr = null;
    this.flipAttr = null;
    this.maskAttr = null;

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
    const rotMat = buildHelixRotation(cfg);

    const leadInSamples = Math.max(10, Math.round(cfg.leadInSamples));
    const leadOutSamples = Math.max(10, Math.round(cfg.leadOutSamples));
    const coilSamples = Math.max(60, Math.round(cfg.loops * cfg.samplesPerLoop));
    const totalSamples = leadInSamples + coilSamples + leadOutSamples;
    const needsRealloc = totalSamples !== this.sampleCount;
    this.sampleCount = totalSamples;

    if (needsRealloc) {
      this.basePos = new Float32Array(totalSamples * 3);
      this.baseB = new Float32Array(totalSamples * 3);
      this.baseN = new Float32Array(totalSamples * 3);
      this.arcLen = new Float32Array(totalSamples);

      const vertCount = totalSamples * 2;
      const positions = new Float32Array(vertCount * 3);
      const widthDirs = new Float32Array(vertCount * 3);
      const uvs = new Float32Array(vertCount * 2);
      const arcs = new Float32Array(vertCount);
      const flips = new Float32Array(vertCount * 2);
      const masks = new Float32Array(vertCount);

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
      this.flipAttr = new THREE.BufferAttribute(flips, 2);
      this.maskAttr = new THREE.BufferAttribute(masks, 1);

      this.geometry.setAttribute("position", this.posAttr);
      this.geometry.setAttribute("aWidthDir", this.widthDirAttr);
      this.geometry.setAttribute("uv", this.uvAttr);
      this.geometry.setAttribute("aArc", this.arcAttr);
      this.geometry.setAttribute("aFlip", this.flipAttr);
      this.geometry.setAttribute("aMask", this.maskAttr);
      this.geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    }

    const reachX = cfg.reachX ?? 520;
    const pitch = cfg.pitch ?? (2 * reachX) / cfg.loops;
    const centerOffsetY = cfg.centerOffsetY ?? 0;

    // 1a. Coil endpoints & tangents
    const p0 = new THREE.Vector3();
    const p0Eps = new THREE.Vector3();
    evalCoilPoint(0, cfg.loops, cfg.theta0, reachX, pitch, cfg.ry, cfg.rz, centerOffsetY, rotMat, p0);
    evalCoilPoint(1e-4, cfg.loops, cfg.theta0, reachX, pitch, cfg.ry, cfg.rz, centerOffsetY, rotMat, p0Eps);
    const t0 = p0Eps.sub(p0).normalize();

    const p1 = new THREE.Vector3();
    const p1Eps = new THREE.Vector3();
    evalCoilPoint(1, cfg.loops, cfg.theta0, reachX, pitch, cfg.ry, cfg.rz, centerOffsetY, rotMat, p1);
    evalCoilPoint(1 - 1e-4, cfg.loops, cfg.theta0, reachX, pitch, cfg.ry, cfg.rz, centerOffsetY, rotMat, p1Eps);
    const t1 = p1.clone().sub(p1Eps).normalize();

    // 1b. Lead-in Hermite
    const leadInX = cfg.leadInStartX ?? -1150;
    const pIn = new THREE.Vector3(leadInX, p0.y + 30, p0.z - 60);
    const chordIn = Math.max(200, p0.distanceTo(pIn));
    const m0In = new THREE.Vector3(1, -0.05, 0.08).normalize().multiplyScalar(chordIn * 0.85);
    const m1In = t0.clone().multiplyScalar(chordIn * 0.85);

    const tmp = new THREE.Vector3();
    for (let i = 0; i < leadInSamples; i++) {
      const t = i / leadInSamples;
      const t2 = t * t;
      const t3 = t2 * t;
      const h00 = 2 * t3 - 3 * t2 + 1;
      const h10 = t3 - 2 * t2 + t;
      const h01 = -2 * t3 + 3 * t2;
      const h11 = t3 - t2;

      tmp.set(
        h00 * pIn.x + h10 * m0In.x + h01 * p0.x + h11 * m1In.x,
        h00 * pIn.y + h10 * m0In.y + h01 * p0.y + h11 * m1In.y,
        h00 * pIn.z + h10 * m0In.z + h01 * p0.z + h11 * m1In.z
      );
      this.basePos[i * 3] = tmp.x;
      this.basePos[i * 3 + 1] = tmp.y;
      this.basePos[i * 3 + 2] = tmp.z;
    }

    // 1c. Coil samples
    for (let j = 0; j < coilSamples; j++) {
      const u = j / (coilSamples - 1);
      evalCoilPoint(u, cfg.loops, cfg.theta0, reachX, pitch, cfg.ry, cfg.rz, centerOffsetY, rotMat, tmp);
      const idx = (leadInSamples + j) * 3;
      this.basePos[idx] = tmp.x;
      this.basePos[idx + 1] = tmp.y;
      this.basePos[idx + 2] = tmp.z;
    }

    // 1d. Symmetric lead-out Hermite
    const leadOutX = cfg.leadOutEndX ?? 1150;
    const pOut = new THREE.Vector3(leadOutX, p1.y - 25, p1.z + 40);
    const chordOut = Math.max(200, pOut.distanceTo(p1));
    const m0Out = t1.clone().multiplyScalar(chordOut * 0.85);
    const m1Out = new THREE.Vector3(1, -0.05, 0.08).normalize().multiplyScalar(chordOut * 0.85);

    const outOffset = leadInSamples + coilSamples;
    for (let k = 0; k < leadOutSamples; k++) {
      const t = (k + 1) / leadOutSamples;
      const t2 = t * t;
      const t3 = t2 * t;
      const h00 = 2 * t3 - 3 * t2 + 1;
      const h10 = t3 - 2 * t2 + t;
      const h01 = -2 * t3 + 3 * t2;
      const h11 = t3 - t2;

      tmp.set(
        h00 * p1.x + h10 * m0Out.x + h01 * pOut.x + h11 * m1Out.x,
        h00 * p1.y + h10 * m0Out.y + h01 * pOut.y + h11 * m1Out.y,
        h00 * p1.z + h10 * m0Out.z + h01 * pOut.z + h11 * m1Out.z
      );
      const idx = (outOffset + k) * 3;
      this.basePos[idx] = tmp.x;
      this.basePos[idx + 1] = tmp.y;
      this.basePos[idx + 2] = tmp.z;
    }

    // 2. Cumulative arc length and UVs
    const uvArr = this.uvAttr.array;
    const arcArr = this.arcAttr.array;
    let s = 0;
    this.arcLen[0] = 0;
    for (let i = 0; i < totalSamples; i++) {
      if (i > 0) {
        const dx = this.basePos[i * 3] - this.basePos[(i - 1) * 3];
        const dy = this.basePos[i * 3 + 1] - this.basePos[(i - 1) * 3 + 1];
        const dz = this.basePos[i * 3 + 2] - this.basePos[(i - 1) * 3 + 2];
        s += Math.sqrt(dx * dx + dy * dy + dz * dz);
        this.arcLen[i] = s;
      }
      const uCoord = s / cfg.tileWorldLength;
      const vIdx = i * 4;
      uvArr[vIdx] = uCoord;
      uvArr[vIdx + 1] = 0;
      uvArr[vIdx + 2] = uCoord;
      uvArr[vIdx + 3] = 1;

      arcArr[i * 2] = s;
      arcArr[i * 2 + 1] = s;
    }
    this.totalArcLength = s;
    this.uvAttr.needsUpdate = true;
    this.arcAttr.needsUpdate = true;

    // 3. Stable frames: coil axis a = rotated unit X axis
    const axis = new THREE.Vector3(1, 0, 0).applyMatrix4(rotMat).normalize();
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

      const dot = axis.dot(tangent);
      binormal.copy(axis).addScaledVector(tangent, -dot).normalize();
      normal.crossVectors(tangent, binormal).normalize();

      this.baseB[i * 3] = binormal.x;
      this.baseB[i * 3 + 1] = binormal.y;
      this.baseB[i * 3 + 2] = binormal.z;

      this.baseN[i * 3] = normal.x;
      this.baseN[i * 3 + 1] = normal.y;
      this.baseN[i * 3 + 2] = normal.z;
    }

    // 4. Per-sample screen-space orientation (aFlip) & switching masks (aMask) from final pose
    const vw = cfg.viewportW || 1920;
    const vh = cfg.viewportH || 900;
    const scaleS = cfg.s || 1;
    const offsetX = cfg.dx || 0;
    const offsetY = cfg.dy || 0;
    const cam = makeFinalCamera(vw, vh, cfg.fovDeg);

    const projCenter = new THREE.Vector3();
    const projNext = new THREE.Vector3();
    const projB = new THREE.Vector3();
    const halfW = (cfg.widthDesign ?? cfg.width) * 0.5;

    const suArr = new Int8Array(totalSamples);
    const svArr = new Int8Array(totalSamples);
    let prevSu = 1;
    let prevSignC = 1;
    let angleSum = 0;
    let angleCount = 0;

    for (let i = 0; i < totalSamples; i++) {
      const iPrev = Math.max(0, i - 1);
      const iNext = Math.min(totalSamples - 1, i + 1);

      projCenter.set(
        this.basePos[iPrev * 3] * scaleS + offsetX,
        this.basePos[iPrev * 3 + 1] * scaleS - offsetY,
        this.basePos[iPrev * 3 + 2] * scaleS
      ).project(cam);

      projNext.set(
        this.basePos[iNext * 3] * scaleS + offsetX,
        this.basePos[iNext * 3 + 1] * scaleS - offsetY,
        this.basePos[iNext * 3 + 2] * scaleS
      ).project(cam);

      // True CSS px proportions with +X right, +Y UP
      let tx = (projNext.x - projCenter.x) * (vw * 0.5);
      let ty = (projNext.y - projCenter.y) * (vh * 0.5);
      const tLen = Math.hypot(tx, ty) || 1;
      tx /= tLen;
      ty /= tLen;

      if (i >= leadInSamples && i < outOffset) {
        angleSum += Math.atan2(Math.abs(ty), Math.abs(tx)) * RAD2DEG;
        angleCount++;
      }

      projCenter.set(
        this.basePos[i * 3] * scaleS + offsetX,
        this.basePos[i * 3 + 1] * scaleS - offsetY,
        this.basePos[i * 3 + 2] * scaleS
      ).project(cam);

      projB.set(
        (this.basePos[i * 3] + this.baseB[i * 3] * halfW) * scaleS + offsetX,
        (this.basePos[i * 3 + 1] + this.baseB[i * 3 + 1] * halfW) * scaleS - offsetY,
        (this.basePos[i * 3 + 2] + this.baseB[i * 3 + 2] * halfW) * scaleS
      ).project(cam);

      let bx = (projB.x - projCenter.x) * (vw * 0.5);
      let by = (projB.y - projCenter.y) * (vh * 0.5);
      const bLen = Math.hypot(bx, by) || 1;
      bx /= bLen;
      by /= bLen;

      const c = tx * by - ty * bx;
      // Hysteresis near turns/silhouette
      const su = Math.abs(tx) > 0.04 ? (tx >= 0 ? 1 : -1) : prevSu;
      const signC = Math.abs(c) > 0.04 ? (c >= 0 ? 1 : -1) : prevSignC;
      const sv = su * signC;

      suArr[i] = su;
      svArr[i] = sv;
      prevSu = su;
      prevSignC = signC;
    }

    this.avgStrandAngleDeg = angleCount > 0 ? angleSum / angleCount : 0;

    // Collect switching point arc lengths
    const switchArcs = [];
    for (let i = 1; i < totalSamples; i++) {
      if (suArr[i] !== suArr[i - 1] || svArr[i] !== svArr[i - 1]) {
        switchArcs.push(0.5 * (this.arcLen[i] + this.arcLen[i - 1]));
      }
    }
    this.switchingPointCount = switchArcs.length;

    const flipArr = this.flipAttr.array;
    const maskArr = this.maskAttr.array;
    const fadeRadius = Math.max(1, cfg.widthDesign ?? cfg.width);

    for (let i = 0; i < totalSamples; i++) {
      const fu = suArr[i] < 0 ? 1.0 : 0.0;
      const fv = svArr[i] < 0 ? 1.0 : 0.0;
      const fIdx = i * 4;
      flipArr[fIdx] = fu;
      flipArr[fIdx + 1] = fv;
      flipArr[fIdx + 2] = fu;
      flipArr[fIdx + 3] = fv;

      let minDist = Infinity;
      const sCur = this.arcLen[i];
      for (let k = 0; k < switchArcs.length; k++) {
        const d = Math.abs(sCur - switchArcs[k]);
        if (d < minDist) minDist = d;
      }
      const m = switchArcs.length > 0 ? smoothstep(fadeRadius * 0.08, fadeRadius * 1.08, minDist) : 1.0;
      maskArr[i * 2] = m;
      maskArr[i * 2 + 1] = m;
    }

    this.flipAttr.needsUpdate = true;
    this.maskAttr.needsUpdate = true;
    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 4000);
  }

  update({ head, settle, idleTime, idleEnabled }) {
    const cfg = this.config;
    const totalArc = this.totalArcLength;
    const headS = clamp(head, 0, 1) * totalArc;

    const pitchScale = lerp(cfg.settlePitchMult, 1.0, clamp(settle, 0, 1));
    const radiusScale = lerp(cfg.settleRadiusMult, 1.0, clamp(settle, 0, 1));

    const fullW = cfg.widthDesign ?? cfg.width;
    const halfFull = fullW * 0.5;
    const tipTaperLen = Math.max(1, fullW * cfg.tipTaperFrac);

    const posArr = this.posAttr.array;
    const wDirArr = this.widthDirAttr.array;

    const phase = idleEnabled ? (idleTime / cfg.idlePeriodSec) * Math.PI * 2 : 0;
    const amp = cfg.idleNormalAmp;
    const maxTwist = cfg.idleTwistDeg * DEG2RAD;

    let headX = this.basePos[0];
    let headY = this.basePos[1];
    let headZ = this.basePos[2];
    let headHalfW = 0;

    for (let i = 0; i < this.sampleCount; i++) {
      const s = this.arcLen[i];
      const distBehindHead = headS - s;
      const taper = smoothstep(0, tipTaperLen, distBehindHead);
      const halfW = halfFull * taper;

      const i3 = i * 3;
      let px = this.basePos[i3] * pitchScale;
      let py = this.basePos[i3 + 1] * radiusScale;
      let pz = this.basePos[i3 + 2] * radiusScale;

      let bx = this.baseB[i3];
      let by = this.baseB[i3 + 1];
      let bz = this.baseB[i3 + 2];

      const nx = this.baseN[i3];
      const ny = this.baseN[i3 + 1];
      const nz = this.baseN[i3 + 2];

      if (idleEnabled) {
        const disp = amp * Math.sin(phase + s * 0.0022);
        px += nx * disp;
        py += ny * disp;
        pz += nz * disp;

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
