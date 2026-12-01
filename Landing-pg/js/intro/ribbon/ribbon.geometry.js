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
 * Builds the combined rotation matrix: Rx(tilt) -> Rz(roll) -> Ry(yaw).
 * @param {Object} cfg
 * @returns {THREE.Matrix4}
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
  camDist,
  fovDeg,
  yawOffsetDeg = 0,
  pitchScale = 1,
  radiusScale = 1,
  cfg,
}) {
  const cam = new THREE.PerspectiveCamera(fovDeg, viewportW / viewportH, 10, camDist + 4000);
  const yawRad = yawOffsetDeg * DEG2RAD;
  cam.position.set(Math.sin(yawRad) * camDist, 0, Math.cos(yawRad) * camDist);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();

  const axis = new THREE.Vector3(1, 0, 0).applyMatrix4(rotMat).normalize();
  const N = 160;
  const pts = [];
  for (let i = 0; i < N; i++) {
    const p = new THREE.Vector3();
    evalCoilPoint(
      i / (N - 1),
      loops,
      cfg.theta0,
      reachX,
      pitch,
      ry * radiusScale,
      rz * radiusScale,
      centerOffsetY,
      rotMat,
      p
    );
    p.x *= pitchScale;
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
 * Pure responsive layout calculator with measured perspective vertical fit.
 * Solves vertical scale (vs) and centerOffsetY so the final-pose coil bbox
 * lies strictly inside [safeTopFrac, 1 - safeBotFrac] of viewport height.
 *
 * @param {number} viewportW
 * @param {number} viewportH
 * @param {{ width: number, height: number, left?: number, top?: number }} stageRect
 * @param {Object} [config=RIBBON_CONFIG]
 * @param {{ left?: number, top?: number }} [parentRect]
 * @returns {Object}
 */
export function computeLayout(viewportW, viewportH, stageRect, config = RIBBON_CONFIG, parentRect = null) {
  const vw = Math.max(1, viewportW);
  const vh = Math.max(1, viewportH);
  const stageW = Math.max(1, stageRect?.width || 1000);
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
    ? stageRect.top + (stageRect.height || 0) * 0.5 - ((parentRect.top || 0) + vh * 0.5)
    : 0;

  const halfFovRad = THREE.MathUtils.degToRad(config.fovDeg * 0.5);
  const baseCamDist = (vh * 0.5) / Math.tan(halfFovRad);
  const rotMat = buildHelixRotation(config);

  const safeTop = vh * config.safeTopFrac;
  const safeBot = vh * (1 - config.safeBotFrac);
  const safeHeight = safeBot - safeTop;
  const safeCenterY = 0.5 * (safeTop + safeBot);

  // Pass 1: measure coil height at vs=1.0, offset=0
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
    camDist: baseCamDist,
    fovDeg: config.fovDeg,
    cfg: config,
  });

  const bandPadPx = widthPx;
  const coilSpan0 = Math.max(1, m0.maxY - m0.minY - bandPadPx);
  const targetSpan = Math.max(1, safeHeight - bandPadPx);
  let vs = clamp(targetSpan / coilSpan0, config.vsMin, config.vsMax);

  // Pass 2: measure at solved vs to compute exact vertical shift
  const m1 = measureCoilScreenBbox({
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
    centerOffsetY: 0,
    halfWidthDesign: halfW,
    rotMat,
    camDist: baseCamDist,
    fovDeg: config.fovDeg,
    cfg: config,
  });

  const curCenterY = 0.5 * (m1.minY + m1.maxY);
  const shiftScreenY = safeCenterY - curCenterY;
  const centerOffsetY = -shiftScreenY / s;

  // Pass 3: verify final pose & check transient (settle=0)
  let finalBbox = measureCoilScreenBbox({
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
    camDist: baseCamDist,
    fovDeg: config.fovDeg,
    cfg: config,
  });

  // Ensure final bbox strictly fits inside [safeTop, safeBot]
  if (finalBbox.minY < safeTop || finalBbox.maxY > safeBot) {
    const overH = Math.max(1, finalBbox.maxY - finalBbox.minY);
    const shrink = (safeHeight / overH) * 0.98;
    vs = clamp(vs * shrink, config.vsMin, config.vsMax);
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
      camDist: baseCamDist,
      fovDeg: config.fovDeg,
      cfg: config,
    });
  }

  const ry = config.ry * vs;
  const rz = config.rz * vs;
  const topMarginPx = finalBbox.minY;
  const bottomMarginPx = vh - finalBbox.maxY;

  return {
    viewportW: vw,
    viewportH: vh,
    stageW,
    s,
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
    measuredBbox: {
      minX: finalBbox.minX,
      maxX: finalBbox.maxX,
      minY: finalBbox.minY,
      maxY: finalBbox.maxY,
      topMarginPx,
      bottomMarginPx,
      topMarginPct: (topMarginPx / vh) * 100,
      bottomMarginPct: (bottomMarginPx / vh) * 100,
    },
  };
}

/**
 * Manages the custom BufferGeometry for the 3D helical Sanskrit ribbon,
 * including C1-continuous lead-in and lead-out segments, stable coil-axis frames,
 * arc-length UVs, and zero-allocation in-place vertex updates.
 */
export class RibbonGeometry {
  constructor(config) {
    this.config = { ...config };
    this.geometry = new THREE.BufferGeometry();
    this.sampleCount = 0;
    this.totalArcLength = 0;

    this.basePos = null;
    this.baseB = null;
    this.baseN = null;
    this.arcLen = null;
    this.posAttr = null;
    this.uvAttr = null;
    this.arcAttr = null;
    this.widthDirAttr = null;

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

      this.geometry.setAttribute("position", this.posAttr);
      this.geometry.setAttribute("aWidthDir", this.widthDirAttr);
      this.geometry.setAttribute("uv", this.uvAttr);
      this.geometry.setAttribute("aArc", this.arcAttr);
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

    // 1b. Lead-in Hermite (beyond left edge -> p0)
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

    // 1d. Symmetric lead-out Hermite (p1 -> beyond right edge)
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

    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 4000);
  }

  /**
   * Updates vertex positions in place with full band width behind the head
   * and a smooth tapered point at the leading tip (over tipTaperFrac * width).
   */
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
