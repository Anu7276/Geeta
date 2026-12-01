import * as THREE from "three";

const DEG2RAD = Math.PI / 180;

function smoothstep(edge0, edge1, x) {
  const t = Math.min(Math.max((x - edge0) / (edge1 - edge0), 0), 1);
  return t * t * (3 - 2 * t);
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
 * Manages the custom BufferGeometry for the 3D helical Sanskrit ribbon.
 * Precomputes centerline, stable coil-axis frames, and arc-length UVs,
 * and updates vertex positions in place with zero per-frame allocations.
 */
export class RibbonGeometry {
  /**
   * @param {Object} config - RIBBON_CONFIG object.
   */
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

    this.rebuild(this.config);
  }

  /**
   * Evaluates a point on the helical coil for u in [0, 1].
   * @param {number} u
   * @param {Object} cfg
   * @param {THREE.Matrix4} rotMat
   * @param {THREE.Vector3} out
   * @returns {THREE.Vector3}
   */
  _evalCoil(u, cfg, rotMat, out) {
    const theta = cfg.theta0 + Math.PI * 2 * cfg.loops * u;
    const xl = cfg.x0 + cfg.pitch * ((theta - cfg.theta0) / (Math.PI * 2));
    const env = 0.8 + 0.2 * Math.sin(Math.PI * u);
    const yl = cfg.ry * env * Math.sin(theta);
    const zl = cfg.rz * env * Math.cos(theta);

    out.set(xl, yl, zl).applyMatrix4(rotMat);
    out.y += cfg.centerOffsetY;
    return out;
  }

  /**
   * Rebuilds the curve, frames, and BufferGeometry attributes from config.
   * @param {Object} [nextConfig]
   */
  rebuild(nextConfig) {
    if (nextConfig) {
      this.config = { ...this.config, ...nextConfig };
    }
    const cfg = this.config;
    const rotMat = buildHelixRotation(cfg);

    const leadSamples = Math.max(10, Math.round(cfg.leadInSamples));
    const coilSamples = Math.max(60, Math.round(cfg.loops * cfg.samplesPerLoop));
    const totalSamples = leadSamples + coilSamples;
    const needsRealloc = totalSamples !== this.sampleCount;
    this.sampleCount = totalSamples;

    if (needsRealloc) {
      this.basePos = new Float32Array(totalSamples * 3);
      this.baseB = new Float32Array(totalSamples * 3);
      this.baseN = new Float32Array(totalSamples * 3);
      this.arcLen = new Float32Array(totalSamples);

      const vertCount = totalSamples * 2;
      const positions = new Float32Array(vertCount * 3);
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
      this.uvAttr = new THREE.BufferAttribute(uvs, 2);
      this.arcAttr = new THREE.BufferAttribute(arcs, 1);

      this.geometry.setAttribute("position", this.posAttr);
      this.geometry.setAttribute("uv", this.uvAttr);
      this.geometry.setAttribute("aArc", this.arcAttr);
      this.geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    }

    // 1. Compute coil start point P0 and unit tangent T0 for C1 Hermite lead-in
    const p0 = new THREE.Vector3();
    const pEps = new THREE.Vector3();
    this._evalCoil(0, cfg, rotMat, p0);
    this._evalCoil(1e-4, cfg, rotMat, pEps);
    const t0 = pEps.sub(p0).normalize();

    const pStart = new THREE.Vector3(
      cfg.leadInStartX,
      p0.y + cfg.leadInStartYOffset,
      p0.z + cfg.leadInStartZOffset
    );
    const chord = p0.distanceTo(pStart);
    const m0 = new THREE.Vector3(1, -0.05, 0.08).normalize().multiplyScalar(chord * 0.8);
    const m1 = t0.clone().multiplyScalar(chord * 0.8);

    const tmp = new THREE.Vector3();
    for (let i = 0; i < leadSamples; i++) {
      const t = i / leadSamples;
      const t2 = t * t;
      const t3 = t2 * t;
      const h00 = 2 * t3 - 3 * t2 + 1;
      const h10 = t3 - 2 * t2 + t;
      const h01 = -2 * t3 + 3 * t2;
      const h11 = t3 - t2;

      tmp.set(
        h00 * pStart.x + h10 * m0.x + h01 * p0.x + h11 * m1.x,
        h00 * pStart.y + h10 * m0.y + h01 * p0.y + h11 * m1.y,
        h00 * pStart.z + h10 * m0.z + h01 * p0.z + h11 * m1.z
      );
      this.basePos[i * 3] = tmp.x;
      this.basePos[i * 3 + 1] = tmp.y;
      this.basePos[i * 3 + 2] = tmp.z;
    }

    for (let j = 0; j < coilSamples; j++) {
      const u = j / (coilSamples - 1);
      this._evalCoil(u, cfg, rotMat, tmp);
      const idx = (leadSamples + j) * 3;
      this.basePos[idx] = tmp.x;
      this.basePos[idx + 1] = tmp.y;
      this.basePos[idx + 2] = tmp.z;
    }

    // 2. Compute cumulative arc length and UVs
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

    // 3. Compute stable frames: coil axis a = rotated unit X axis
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

      // B = normalize(a - (a . T) * T)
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

    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 3000);
  }

  /**
   * Updates vertex positions in place for the given progress and idle state.
   * @param {Object} params
   * @param {number} params.progress - Reveal progress in [0, 1].
   * @param {number} params.idleTime - Elapsed idle time in seconds.
   * @param {boolean} params.idleEnabled - Whether subtle idle motion is active.
   * @returns {number} Current head arc length (for shader clipping).
   */
  update({ progress, idleTime, idleEnabled }) {
    const cfg = this.config;
    const p = Math.min(Math.max(progress, 0), 1);
    const headPos = p * (this.totalArcLength + cfg.growLength);

    const posArr = this.posAttr.array;
    const halfFull = cfg.width * 0.5;
    const growLen = Math.max(1, cfg.growLength);
    const minFrac = cfg.minWidthFrac;

    const phase = idleEnabled ? (idleTime / cfg.idlePeriodSec) * Math.PI * 2 : 0;
    const amp = cfg.idleNormalAmp;
    const maxTwist = cfg.idleTwistDeg * DEG2RAD;

    for (let i = 0; i < this.sampleCount; i++) {
      const s = this.arcLen[i];
      const distBehind = headPos - s;
      const growT = smoothstep(0, growLen, distBehind);
      const halfW = halfFull * (minFrac + (1 - minFrac) * growT);

      const i3 = i * 3;
      let px = this.basePos[i3];
      let py = this.basePos[i3 + 1];
      let pz = this.basePos[i3 + 2];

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

      const v0 = i * 6;
      posArr[v0] = px - bx * halfW;
      posArr[v0 + 1] = py - by * halfW;
      posArr[v0 + 2] = pz - bz * halfW;

      posArr[v0 + 3] = px + bx * halfW;
      posArr[v0 + 4] = py + by * halfW;
      posArr[v0 + 5] = pz + bz * halfW;
    }

    this.posAttr.needsUpdate = true;
    return headPos;
  }

  /**
   * Disposes GPU geometry resources.
   */
  dispose() {
    this.geometry.dispose();
  }
}
