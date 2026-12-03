import * as THREE from "three";
import { GALAXY_CONFIG } from "./galaxy.config.js";

const DEG2RAD = Math.PI / 180;

function clamp(v, min, max) {
  return Math.min(Math.max(v, min), max);
}

// Deterministic PRNG (Mulberry32) so galaxy formation is reproducible
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const GALAXY_VERT = /* glsl */ `
  attribute vec3 aTargetPos;
  attribute float aSize;
  attribute float aPhase;
  attribute float aBrightness;
  attribute vec3 aColor;

  uniform float uTime;
  uniform float uForm;
  uniform float uRadius;
  uniform float uPixelRatio;
  uniform float uSpinSpeed;
  uniform float uOrbitTurns;
  uniform float uTiltRad;
  uniform float uRollRad;
  uniform float uShimmerSpeed;

  varying float vAlpha;
  varying vec3 vColor;

  void main() {
    float f = smoothstep(0.0, 1.0, uForm);

    // Orbital spiral convergence from scattered start position to target galaxy position
    vec3 localStart = position * uRadius * 1.9;
    vec3 localTarget = aTargetPos * uRadius;

    float swirlAngle = (1.0 - f) * uOrbitTurns * 6.2831853 + uTime * uSpinSpeed;
    float cs = cos(swirlAngle);
    float sn = sin(swirlAngle);

    // Rotate target in galactic XZ plane
    vec3 spunTarget = vec3(
      localTarget.x * cs - localTarget.z * sn,
      localTarget.y,
      localTarget.x * sn + localTarget.z * cs
    );

    vec3 pos = mix(localStart, spunTarget, f);

    // Apply 3D galactic tilt (Rx) and roll (Rz)
    float ct = cos(uTiltRad);
    float st = sin(uTiltRad);
    vec3 tilted = vec3(
      pos.x,
      pos.y * ct - pos.z * st,
      pos.y * st + pos.z * ct
    );

    float cr = cos(uRollRad);
    float sr = sin(uRollRad);
    vec3 finalLocal = vec3(
      tilted.x * cr - tilted.y * sr,
      tilted.x * sr + tilted.y * cr,
      tilted.z
    );

    vec4 mvPos = modelViewMatrix * vec4(finalLocal, 1.0);
    float shimmer = 0.78 + 0.22 * sin(uTime * uShimmerSpeed + aPhase);
    vAlpha = aBrightness * shimmer * (0.35 + 0.65 * f);
    vColor = aColor;

    gl_PointSize = aSize * (0.8 + 0.35 * f) * uPixelRatio;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const GALAXY_FRAG = /* glsl */ `
  uniform float uReveal;
  varying float vAlpha;
  varying vec3 vColor;

  void main() {
    if (uReveal <= 0.002) discard;
    vec2 c = gl_PointCoord - 0.5;
    float r2 = dot(c, c) * 4.0;
    if (r2 > 1.0) discard;

    float core = exp(-r2 * 4.2);
    float a = core * vAlpha * uReveal;
    gl_FragColor = vec4(vColor * a, a);
  }
`;

const CORE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const CORE_FRAG = /* glsl */ `
  uniform float uReveal;
  uniform float uForm;
  varying vec2 vUv;

  void main() {
    if (uReveal <= 0.002) discard;
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0) discard;

    float f = smoothstep(0.15, 1.0, uForm);
    float inner = exp(-r * r * 14.0);
    float outer = exp(-r * r * 4.0) * 0.45;
    float fade = 1.0 - smoothstep(0.6, 1.0, r);

    vec3 warmCore = vec3(1.0, 0.94, 0.78);
    vec3 violetHalo = vec3(0.58, 0.32, 0.85);
    vec3 col = mix(violetHalo, warmCore, inner);

    float alpha = (inner * 0.65 + outer * 0.55) * fade * uReveal * (0.2 + 0.8 * f);
    gl_FragColor = vec4(col * alpha, alpha);
  }
`;

/**
 * Creates the 3D Milky Way galaxy formation layer.
 * Mounts in backScene between the persistent base space and the foreground ribbon.
 */
export function createGalaxyLayer(config = {}) {
  const cfg = { ...GALAXY_CONFIG, ...config };
  const group = new THREE.Group();
  group.position.z = cfg.z;

  const rand = mulberry32(108108);
  const maxN = cfg.countHigh;

  const startPos = new Float32Array(maxN * 3);
  const targetPos = new Float32Array(maxN * 3);
  const sizes = new Float32Array(maxN);
  const phases = new Float32Array(maxN);
  const brights = new Float32Array(maxN);
  const colors = new Float32Array(maxN * 3);

  const cCore = new THREE.Color(0xfff1c9);
  const cWarm = new THREE.Color(0xffd27d);
  const cMagenta = new THREE.Color(0xd06bff);
  const cViolet = new THREE.Color(0x8a4fff);
  const cBlue = new THREE.Color(0x4ea8de);
  const tmpCol = new THREE.Color();

  const coreCount = Math.floor(maxN * cfg.coreFrac);

  for (let i = 0; i < maxN; i++) {
    // Scattered start position in surrounding space
    startPos[i * 3] = (rand() * 2 - 1) * 1.4;
    startPos[i * 3 + 1] = (rand() * 2 - 1) * 1.1;
    startPos[i * 3 + 2] = (rand() * 2 - 1) * 0.9;

    let tx, ty, tz;
    let rNorm = 0;

    if (i < coreCount) {
      // Dense golden-white galactic core
      const r = Math.pow(rand(), 1.8) * cfg.coreRadiusFrac;
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);
      tx = r * Math.sin(phi) * Math.cos(theta);
      ty = r * Math.cos(phi) * 0.42; // slightly oblate bulge
      tz = r * Math.sin(phi) * Math.sin(theta);
      rNorm = r / cfg.coreRadiusFrac;

      tmpCol.copy(cCore).lerp(cWarm, rNorm * 0.7);
      sizes[i] = 1.6 + rand() * 2.4;
      brights[i] = 0.55 + rand() * 0.45;
    } else {
      // 4 logarithmic spiral arms (2 major, 2 minor) + halo
      const armIdx = i % cfg.arms;
      const isMajor = armIdx % 2 === 0;
      const r = cfg.coreRadiusFrac * 0.5 + Math.pow(rand(), 1.35) * (1.0 - cfg.coreRadiusFrac * 0.5);
      rNorm = clamp(r, 0, 1);

      const armBaseAngle = (armIdx / cfg.arms) * Math.PI * 2;
      const spiralAngle = Math.log(1.0 + r * 4.5) * cfg.armSwirl;
      const spread = (rand() + rand() - 1.0) * (isMajor ? 0.28 : 0.42) * (0.45 + 0.8 * rNorm);
      const ang = armBaseAngle + spiralAngle + spread;

      const diskThickness = 0.06 * (1.0 - rNorm * 0.65);
      tx = Math.cos(ang) * r;
      ty = (rand() + rand() - 1.0) * diskThickness;
      tz = Math.sin(ang) * r;

      if (rNorm < 0.35) {
        tmpCol.copy(cWarm).lerp(cMagenta, (rNorm - 0.1) / 0.25);
      } else if (rNorm < 0.70) {
        tmpCol.copy(cMagenta).lerp(cViolet, (rNorm - 0.35) / 0.35);
      } else {
        tmpCol.copy(cViolet).lerp(cBlue, (rNorm - 0.70) / 0.30);
      }

      const isCluster = rand() < 0.08;
      sizes[i] = isCluster ? (2.6 + rand() * 2.2) : (1.1 + rand() * 1.9);
      brights[i] = (isMajor ? 0.45 : 0.30) + rand() * 0.50;
    }

    targetPos[i * 3] = tx;
    targetPos[i * 3 + 1] = ty;
    targetPos[i * 3 + 2] = tz;

    phases[i] = rand() * Math.PI * 2;
    colors[i * 3] = tmpCol.r;
    colors[i * 3 + 1] = tmpCol.g;
    colors[i * 3 + 2] = tmpCol.b;
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.BufferAttribute(startPos, 3));
  geom.setAttribute("aTargetPos", new THREE.BufferAttribute(targetPos, 3));
  geom.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  geom.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
  geom.setAttribute("aBrightness", new THREE.BufferAttribute(brights, 1));
  geom.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
  geom.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 4000);

  const mat = new THREE.ShaderMaterial({
    vertexShader: GALAXY_VERT,
    fragmentShader: GALAXY_FRAG,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    premultipliedAlpha: true,
    uniforms: {
      uTime: { value: 0 },
      uForm: { value: 0 },
      uReveal: { value: 0 },
      uRadius: { value: 300 },
      uPixelRatio: { value: 1 },
      uSpinSpeed: { value: cfg.ambientSpinSpeed },
      uOrbitTurns: { value: cfg.formationOrbitTurns },
      uTiltRad: { value: cfg.tiltDeg * DEG2RAD },
      uRollRad: { value: cfg.rollDeg * DEG2RAD },
      uShimmerSpeed: { value: cfg.shimmerSpeed },
    },
  });

  const points = new THREE.Points(geom, mat);
  points.renderOrder = -10;
  points.frustumCulled = false;

  // Volumetric core glow plane
  const coreGeom = new THREE.PlaneGeometry(1, 1);
  const coreMat = new THREE.ShaderMaterial({
    vertexShader: CORE_VERT,
    fragmentShader: CORE_FRAG,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    premultipliedAlpha: true,
    uniforms: {
      uReveal: { value: 0 },
      uForm: { value: 0 },
    },
  });
  const coreMesh = new THREE.Mesh(coreGeom, coreMat);
  coreMesh.renderOrder = -11;
  coreMesh.frustumCulled = false;

  group.add(coreMesh, points);

  let time = 0;
  let reveal = 0;
  let form = 0;

  return {
    group,

    setState({ reveal: nextReveal, form: nextForm } = {}) {
      if (nextReveal !== undefined) reveal = clamp(nextReveal, 0, 1);
      if (nextForm !== undefined) form = clamp(nextForm, 0, 1);
    },

    setQualityTier(tier) {
      const count = tier === "low" ? cfg.countLow : tier === "mid" ? cfg.countMid : cfg.countHigh;
      geom.setDrawRange(0, count);
    },

    resize(vw, vh, camDist, fovDeg, dpr) {
      const halfTan = Math.tan(THREE.MathUtils.degToRad(fovDeg * 0.5));
      const visH = 2 * (camDist - cfg.z) * halfTan;
      const visW = visH * (vw / Math.max(1, vh));
      const radius = Math.min(visW, visH) * cfg.radiusViewportFrac;

      mat.uniforms.uRadius.value = radius;
      mat.uniforms.uPixelRatio.value = dpr;
      coreMesh.scale.set(radius * 0.9, radius * 0.65, 1);
      coreMesh.rotation.z = cfg.rollDeg * DEG2RAD;
    },

    update(dt) {
      time += dt;
      mat.uniforms.uTime.value = time;
      mat.uniforms.uReveal.value = reveal;
      mat.uniforms.uForm.value = form;
      coreMat.uniforms.uReveal.value = reveal;
      coreMat.uniforms.uForm.value = form;
    },

    dispose() {
      geom.dispose();
      mat.dispose();
      coreGeom.dispose();
      coreMat.dispose();
    },
  };
}

