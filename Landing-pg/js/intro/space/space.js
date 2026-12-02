import * as THREE from "three";
import { SPACE_CONFIG } from "./space.config.js";

function clamp(v, min, max) {
  return Math.min(Math.max(v, min), max);
}

// ============================================================================
// Shaders
// ============================================================================

const NEBULA_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const NEBULA_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uReveal;
  uniform float uAspect;
  uniform float uOpacity;
  uniform float uSeed;
  uniform float uScale;
  uniform float uLowQuality;

  varying vec2 vUv;

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      if (uLowQuality > 0.5 && i >= 2) break;
      v += a * noise(p);
      p = rot * p * 2.04 + vec2(17.1, 31.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    // Isotropic aspect-corrected coordinates centered at screen center
    vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0) * uScale + vec2(uSeed * 3.7, uSeed * 1.9);

    vec2 drift1 = vec2(uTime * 0.45, -uTime * 0.30);
    vec2 drift2 = vec2(-uTime * 0.25, uTime * 0.38);

    float q = fbm(p + drift1);
    float n = fbm(p + q * 1.45 + drift2);
    float detail = fbm(p * 2.1 - q + drift1 * 0.6);

    // Organic cloud density with soft falloff (no rectangular borders)
    float cloud = smoothstep(0.32, 0.82, n * 0.72 + detail * 0.34);
    float radial = 1.0 - smoothstep(0.15, 0.95, length(vUv - 0.5) * 1.15);
    cloud *= mix(0.55, 1.0, radial);

    // Deep space purple/violet palette with subtle cool blue highlights
    vec3 deepVoid = vec3(0.015, 0.008, 0.032);
    vec3 purple   = vec3(0.20, 0.055, 0.36);
    vec3 violet   = vec3(0.36, 0.11, 0.54);
    vec3 blueHi   = vec3(0.10, 0.22, 0.52);

    vec3 col = mix(deepVoid, purple, smoothstep(0.1, 0.55, cloud));
    col = mix(col, violet, smoothstep(0.45, 0.88, n) * 0.65);
    col = mix(col, blueHi, smoothstep(0.56, 0.88, detail) * 0.42);

    float alpha = clamp(cloud * uOpacity * uReveal, 0.0, 1.0);
    gl_FragColor = vec4(col * alpha, alpha);
  }
`;

const STAR_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aBrightness;
  attribute float aPhase;
  attribute vec3 aColor;

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uHalfTan;
  uniform float uAspect;
  uniform float uCamDist;
  uniform float uTwinkleSpeed;

  varying float vAlpha;
  varying vec3 vColor;

  void main() {
    // position.xy are normalized frustum coords [-1.15..1.15], position.z is world Z
    float dist = max(50.0, uCamDist - position.z);
    float halfH = dist * uHalfTan;
    float halfW = halfH * uAspect;

    vec3 worldPos = vec3(position.x * halfW, position.y * halfH, position.z);
    vec4 mvPos = viewMatrix * vec4(worldPos, 1.0);

    float twinkle = 0.68 + 0.32 * sin(uTime * uTwinkleSpeed + aPhase);
    vAlpha = aBrightness * twinkle;
    vColor = aColor;

    gl_PointSize = aSize * uPixelRatio;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const STAR_FRAG = /* glsl */ `
  uniform float uReveal;
  varying float vAlpha;
  varying vec3 vColor;

  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float r2 = dot(c, c) * 4.0;
    if (r2 > 1.0) discard;

    float core = exp(-r2 * 4.5);
    float a = core * vAlpha * uReveal;
    gl_FragColor = vec4(vColor * a, a);
  }
`;

const GALAXY_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const GALAXY_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uReveal;
  uniform float uOpacity;
  uniform float uSpin;

  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0) discard;

    float ang = atan(p.y, p.x) + uTime * uSpin;
    // Two logarithmic spiral arms
    float spiral = cos(ang * 2.0 - log(max(0.04, r)) * 4.2);
    float armMask = smoothstep(-0.2, 0.9, spiral);

    float core = exp(-r * r * 14.0);
    float disk = exp(-r * 3.4) * (0.45 + 0.55 * armMask);
    float edgeFade = 1.0 - smoothstep(0.65, 1.0, r);

    vec3 coreCol = vec3(0.62, 0.50, 0.85);
    vec3 armCol  = vec3(0.28, 0.22, 0.62);
    vec3 col = mix(armCol, coreCol, core);

    float alpha = (core * 0.75 + disk * 0.55) * edgeFade * uOpacity * uReveal;
    gl_FragColor = vec4(col * alpha, alpha);
  }
`;

const DUST_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uHalfTan;
  uniform float uAspect;
  uniform float uCamDist;
  uniform float uDriftSpeed;

  varying float vAlpha;

  void main() {
    float dist = max(50.0, uCamDist - position.z);
    float halfH = dist * uHalfTan;
    float halfW = halfH * uAspect;

    float driftX = sin(uTime * uDriftSpeed + aPhase) * 0.04;
    float driftY = cos(uTime * uDriftSpeed * 0.8 + aPhase * 1.3) * 0.035;
    vec3 worldPos = vec3((position.x + driftX) * halfW, (position.y + driftY) * halfH, position.z);
    vec4 mvPos = viewMatrix * vec4(worldPos, 1.0);

    vAlpha = 0.22 + 0.18 * sin(uTime * 0.9 + aPhase);
    gl_PointSize = aSize * uPixelRatio;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const DUST_FRAG = /* glsl */ `
  uniform float uReveal;
  varying float vAlpha;

  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float r2 = dot(c, c) * 4.0;
    if (r2 > 1.0) discard;

    float soft = exp(-r2 * 2.6);
    float a = soft * vAlpha * uReveal;
    vec3 col = vec3(0.55, 0.42, 0.82);
    gl_FragColor = vec4(col * a, a);
  }
`;

const SPARK_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute float aSpeed;
  attribute vec3 aColor;

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uHalfTan;
  uniform float uAspect;
  uniform float uCamDist;

  varying float vAlpha;
  varying float vFlare;
  varying vec3 vColor;

  void main() {
    float dist = max(50.0, uCamDist - position.z);
    float halfH = dist * uHalfTan;
    float halfW = halfH * uAspect;

    // Gentle floating cosmic drift
    float dx = sin(uTime * 0.16 + aPhase) * 0.035;
    float dy = mod(position.y + uTime * (0.012 + 0.008 * aSpeed) + 1.15, 2.30) - 1.15;
    vec3 worldPos = vec3((position.x + dx) * halfW, dy * halfH, position.z);
    vec4 mvPos = viewMatrix * vec4(worldPos, 1.0);

    // Sharp spark flare cycle
    float wave = 0.5 + 0.5 * sin(uTime * aSpeed + aPhase);
    float flare = pow(wave, 3.0);
    vFlare = flare;
    vAlpha = 0.18 + 0.72 * flare;
    vColor = aColor;

    gl_PointSize = aSize * (0.75 + 0.45 * flare) * uPixelRatio;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const SPARK_FRAG = /* glsl */ `
  uniform float uReveal;
  varying float vAlpha;
  varying float vFlare;
  varying vec3 vColor;

  void main() {
    vec2 c = (gl_PointCoord - 0.5) * 2.0;
    float r = length(c);
    if (r > 1.0) discard;

    // 4-point star spark rays + bright core
    float rayX = exp(-abs(c.y) * 9.0) * exp(-abs(c.x) * 2.2);
    float rayY = exp(-abs(c.x) * 9.0) * exp(-abs(c.y) * 2.2);
    float core = exp(-r * r * 10.0);
    float halo = exp(-r * r * 2.8) * 0.35;

    float shape = core + (rayX + rayY) * (0.45 + 0.55 * vFlare) + halo;
    float a = clamp(shape * vAlpha * uReveal, 0.0, 1.0);
    gl_FragColor = vec4(vColor * a, a);
  }
`;

/**
 * Creates the multi-layered animated deep-space background inside a THREE.Group.
 * Designed to mount directly into the existing backScene behind the 3D ribbon.
 *
 * @param {Object} [config]
 * @returns {Object} Space background controller.
 */
export function createSpaceBackground(config = {}) {
  const cfg = { ...SPACE_CONFIG, ...config };
  const group = new THREE.Group();
  const disposables = [];

  // --------------------------------------------------------------------------
  // Layer B: Procedural Purple/Violet Nebula Planes (deep + mid depth)
  // --------------------------------------------------------------------------
  const planeGeom = new THREE.PlaneGeometry(1, 1);
  disposables.push(planeGeom);

  const nebulaDeepMat = new THREE.ShaderMaterial({
    vertexShader: NEBULA_VERT,
    fragmentShader: NEBULA_FRAG,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    premultipliedAlpha: true,
    uniforms: {
      uTime: { value: 0 },
      uReveal: { value: 0 },
      uAspect: { value: 1.77 },
      uOpacity: { value: cfg.nebulaDeepOpacity },
      uSeed: { value: 1.2 },
      uScale: { value: 2.1 },
      uLowQuality: { value: 0 },
    },
  });
  const nebulaMidMat = new THREE.ShaderMaterial({
    vertexShader: NEBULA_VERT,
    fragmentShader: NEBULA_FRAG,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    premultipliedAlpha: true,
    uniforms: {
      uTime: { value: 0 },
      uReveal: { value: 0 },
      uAspect: { value: 1.77 },
      uOpacity: { value: cfg.nebulaMidOpacity },
      uSeed: { value: 4.7 },
      uScale: { value: 2.8 },
      uLowQuality: { value: 0 },
    },
  });
  disposables.push(nebulaDeepMat, nebulaMidMat);

  const nebulaDeepMesh = new THREE.Mesh(planeGeom, nebulaDeepMat);
  nebulaDeepMesh.position.z = cfg.nebulaDeepZ;
  nebulaDeepMesh.renderOrder = -30;
  nebulaDeepMesh.frustumCulled = false;

  const nebulaMidMesh = new THREE.Mesh(planeGeom, nebulaMidMat);
  nebulaMidMesh.position.z = cfg.nebulaMidZ;
  nebulaMidMesh.renderOrder = -28;
  nebulaMidMesh.frustumCulled = false;

  group.add(nebulaDeepMesh, nebulaMidMesh);

  // --------------------------------------------------------------------------
  // Layer C: Distant Spiral Galaxies (off-axis, muted purple/blue)
  // --------------------------------------------------------------------------
  const galaxyMeshes = [];
  const galaxyMats = [];
  for (let i = 0; i < cfg.galaxies.length; i++) {
    const g = cfg.galaxies[i];
    const mat = new THREE.ShaderMaterial({
      vertexShader: GALAXY_VERT,
      fragmentShader: GALAXY_FRAG,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      premultipliedAlpha: true,
      uniforms: {
        uTime: { value: 0 },
        uReveal: { value: 0 },
        uOpacity: { value: g.opacity },
        uSpin: { value: g.spinSpeed },
      },
    });
    const mesh = new THREE.Mesh(planeGeom, mat);
    mesh.position.z = cfg.galaxyZ - i * 80;
    mesh.rotation.set(g.tilt, 0, g.rotZ);
    mesh.renderOrder = -25;
    mesh.frustumCulled = false;
    group.add(mesh);
    galaxyMeshes.push(mesh);
    galaxyMats.push(mat);
    disposables.push(mat);
  }

  // --------------------------------------------------------------------------
  // Layer A: Deep Space Starfield (Points)
  // --------------------------------------------------------------------------
  const maxStars = cfg.starCountHigh;
  const starPos = new Float32Array(maxStars * 3);
  const starSize = new Float32Array(maxStars);
  const starBright = new Float32Array(maxStars);
  const starPhase = new Float32Array(maxStars);
  const starCol = new Float32Array(maxStars * 3);

  const starPalette = [
    [0.95, 0.96, 1.00], // cool white
    [0.78, 0.86, 1.00], // faint blue-white
    [0.88, 0.80, 1.00], // soft lavender
    [0.98, 0.92, 0.96], // warm faint white
  ];

  for (let i = 0; i < maxStars; i++) {
    starPos[i * 3] = (Math.random() * 2 - 1) * 1.15;
    starPos[i * 3 + 1] = (Math.random() * 2 - 1) * 1.15;
    starPos[i * 3 + 2] = cfg.starMinZ + Math.random() * (cfg.starMaxZ - cfg.starMinZ);

    const r = Math.random();
    starSize[i] = cfg.starMinSizePx + Math.pow(r, 2.6) * (cfg.starMaxSizePx - cfg.starMinSizePx);
    starBright[i] = 0.25 + Math.pow(Math.random(), 1.8) * 0.72;
    starPhase[i] = Math.random() * Math.PI * 2;

    const pal = starPalette[i % starPalette.length];
    starCol[i * 3] = pal[0];
    starCol[i * 3 + 1] = pal[1];
    starCol[i * 3 + 2] = pal[2];
  }

  const starGeom = new THREE.BufferGeometry();
  starGeom.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  starGeom.setAttribute("aSize", new THREE.BufferAttribute(starSize, 1));
  starGeom.setAttribute("aBrightness", new THREE.BufferAttribute(starBright, 1));
  starGeom.setAttribute("aPhase", new THREE.BufferAttribute(starPhase, 1));
  starGeom.setAttribute("aColor", new THREE.BufferAttribute(starCol, 3));
  starGeom.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, -1500), 4000);
  disposables.push(starGeom);

  const starMat = new THREE.ShaderMaterial({
    vertexShader: STAR_VERT,
    fragmentShader: STAR_FRAG,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    premultipliedAlpha: true,
    uniforms: {
      uTime: { value: 0 },
      uReveal: { value: 0 },
      uPixelRatio: { value: 1 },
      uHalfTan: { value: Math.tan(THREE.MathUtils.degToRad(15)) },
      uAspect: { value: 1.77 },
      uCamDist: { value: 1500 },
      uTwinkleSpeed: { value: cfg.starTwinkleSpeed },
    },
  });
  disposables.push(starMat);

  const starPoints = new THREE.Points(starGeom, starMat);
  starPoints.renderOrder = -20;
  starPoints.frustumCulled = false;
  group.add(starPoints);

  // --------------------------------------------------------------------------
  // Layer D: Subtle Cosmic Dust (tier "high" only)
  // --------------------------------------------------------------------------
  const dustCount = cfg.dustCount;
  const dustPos = new Float32Array(dustCount * 3);
  const dustSize = new Float32Array(dustCount);
  const dustPhase = new Float32Array(dustCount);

  for (let i = 0; i < dustCount; i++) {
    dustPos[i * 3] = (Math.random() * 2 - 1) * 1.1;
    dustPos[i * 3 + 1] = (Math.random() * 2 - 1) * 1.1;
    dustPos[i * 3 + 2] = cfg.dustMinZ + Math.random() * (cfg.dustMaxZ - cfg.dustMinZ);
    dustSize[i] = 1.2 + Math.random() * 1.3;
    dustPhase[i] = Math.random() * Math.PI * 2;
  }

  const dustGeom = new THREE.BufferGeometry();
  dustGeom.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
  dustGeom.setAttribute("aSize", new THREE.BufferAttribute(dustSize, 1));
  dustGeom.setAttribute("aPhase", new THREE.BufferAttribute(dustPhase, 1));
  dustGeom.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, -900), 3000);
  disposables.push(dustGeom);

  const dustMat = new THREE.ShaderMaterial({
    vertexShader: DUST_VERT,
    fragmentShader: DUST_FRAG,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    premultipliedAlpha: true,
    uniforms: {
      uTime: { value: 0 },
      uReveal: { value: 0 },
      uPixelRatio: { value: 1 },
      uHalfTan: { value: Math.tan(THREE.MathUtils.degToRad(15)) },
      uAspect: { value: 1.77 },
      uCamDist: { value: 1500 },
      uDriftSpeed: { value: cfg.dustDriftSpeed },
    },
  });
  disposables.push(dustMat);

  const dustPoints = new THREE.Points(dustGeom, dustMat);
  dustPoints.renderOrder = -15;
  dustPoints.frustumCulled = false;
  group.add(dustPoints);

  // --------------------------------------------------------------------------
  // Layer E: Background Spark Particles (4-point star sparks with flare pulse)
  // --------------------------------------------------------------------------
  const maxSparks = cfg.sparkCountHigh;
  const spPos = new Float32Array(maxSparks * 3);
  const spSize = new Float32Array(maxSparks);
  const spPhase = new Float32Array(maxSparks);
  const spSpeed = new Float32Array(maxSparks);
  const spCol = new Float32Array(maxSparks * 3);

  const sparkPalette = [
    [0.92, 0.86, 1.00], // lavender-white spark
    [0.74, 0.86, 1.00], // ice-blue spark
    [1.00, 0.94, 0.82], // subtle warm starlight
    [0.85, 0.68, 1.00], // soft violet spark
  ];

  for (let i = 0; i < maxSparks; i++) {
    spPos[i * 3] = (Math.random() * 2 - 1) * 1.12;
    spPos[i * 3 + 1] = (Math.random() * 2 - 1) * 1.12;
    spPos[i * 3 + 2] = cfg.sparkMinZ + Math.random() * (cfg.sparkMaxZ - cfg.sparkMinZ);
    spSize[i] = cfg.sparkMinSizePx + Math.pow(Math.random(), 2.0) * (cfg.sparkMaxSizePx - cfg.sparkMinSizePx);
    spPhase[i] = Math.random() * Math.PI * 2;
    spSpeed[i] = 0.7 + Math.random() * 1.6;
    const pal = sparkPalette[i % sparkPalette.length];
    spCol[i * 3] = pal[0];
    spCol[i * 3 + 1] = pal[1];
    spCol[i * 3 + 2] = pal[2];
  }

  const sparkGeom = new THREE.BufferGeometry();
  sparkGeom.setAttribute("position", new THREE.BufferAttribute(spPos, 3));
  sparkGeom.setAttribute("aSize", new THREE.BufferAttribute(spSize, 1));
  sparkGeom.setAttribute("aPhase", new THREE.BufferAttribute(spPhase, 1));
  sparkGeom.setAttribute("aSpeed", new THREE.BufferAttribute(spSpeed, 1));
  sparkGeom.setAttribute("aColor", new THREE.BufferAttribute(spCol, 3));
  sparkGeom.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, -900), 3000);
  disposables.push(sparkGeom);

  const sparkMat = new THREE.ShaderMaterial({
    vertexShader: SPARK_VERT,
    fragmentShader: SPARK_FRAG,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    premultipliedAlpha: true,
    uniforms: {
      uTime: { value: 0 },
      uReveal: { value: 0 },
      uPixelRatio: { value: 1 },
      uHalfTan: { value: Math.tan(THREE.MathUtils.degToRad(15)) },
      uAspect: { value: 1.77 },
      uCamDist: { value: 1500 },
    },
  });
  disposables.push(sparkMat);

  const sparkPoints = new THREE.Points(sparkGeom, sparkMat);
  sparkPoints.renderOrder = -14;
  sparkPoints.frustumCulled = false;
  group.add(sparkPoints);

  let time = 0;
  let reveal = 0;

  return {
    group,

    setReveal(v) {
      reveal = clamp(Number(v) || 0, 0, 1);
    },

    setQualityTier(tier) {
      const isLow = tier === "low";
      const isMid = tier === "mid";
      starGeom.setDrawRange(0, isLow ? cfg.starCountLow : isMid ? cfg.starCountMid : cfg.starCountHigh);
      sparkGeom.setDrawRange(0, isLow ? cfg.sparkCountLow : isMid ? cfg.sparkCountMid : cfg.sparkCountHigh);

      nebulaMidMesh.visible = !isLow && !isMid;
      nebulaDeepMat.uniforms.uLowQuality.value = isLow ? 1.0 : 0.0;
      dustPoints.visible = !isLow && !isMid;

      for (let i = 0; i < galaxyMeshes.length; i++) {
        galaxyMeshes[i].visible = isLow ? false : isMid ? i < 2 : true;
      }
    },

    resize(vw, vh, camDist, fovDeg, dpr) {
      const aspect = Math.max(0.2, vw / Math.max(1, vh));
      const halfTan = Math.tan(THREE.MathUtils.degToRad(fovDeg * 0.5));

      // Size nebula planes to 115% of visible frustum at their exact Z depth
      const visHDeep = 2 * (camDist - cfg.nebulaDeepZ) * halfTan;
      const visWDeep = visHDeep * aspect;
      nebulaDeepMesh.scale.set(visWDeep * 1.15, visHDeep * 1.15, 1);
      nebulaDeepMat.uniforms.uAspect.value = aspect;

      const visHMid = 2 * (camDist - cfg.nebulaMidZ) * halfTan;
      const visWMid = visHMid * aspect;
      nebulaMidMesh.scale.set(visWMid * 1.15, visHMid * 1.15, 1);
      nebulaMidMat.uniforms.uAspect.value = aspect;

      // Position & scale distant galaxies in frustum coordinates
      for (let i = 0; i < galaxyMeshes.length; i++) {
        const g = cfg.galaxies[i];
        const m = galaxyMeshes[i];
        const visHG = 2 * (camDist - m.position.z) * halfTan;
        const visWG = visHG * aspect;
        const sz = Math.min(visWG, visHG) * g.sizeFrac;
        m.position.x = g.nx * visWG;
        m.position.y = g.ny * visHG;
        m.scale.set(sz, sz, 1);
      }

      starMat.uniforms.uAspect.value = aspect;
      starMat.uniforms.uHalfTan.value = halfTan;
      starMat.uniforms.uCamDist.value = camDist;
      starMat.uniforms.uPixelRatio.value = dpr;

      dustMat.uniforms.uAspect.value = aspect;
      dustMat.uniforms.uHalfTan.value = halfTan;
      dustMat.uniforms.uCamDist.value = camDist;
      dustMat.uniforms.uPixelRatio.value = dpr;

      sparkMat.uniforms.uAspect.value = aspect;
      sparkMat.uniforms.uHalfTan.value = halfTan;
      sparkMat.uniforms.uCamDist.value = camDist;
      sparkMat.uniforms.uPixelRatio.value = dpr;
    },

    update(dt, exitGlow = 1.0) {
      time += dt;
      const effReveal = reveal * cfg.maxOpacity * clamp(exitGlow, 0, 1);

      nebulaDeepMat.uniforms.uTime.value = time * cfg.nebulaDriftSpeed;
      nebulaDeepMat.uniforms.uReveal.value = effReveal;

      nebulaMidMat.uniforms.uTime.value = time * cfg.nebulaDriftSpeed * 1.25;
      nebulaMidMat.uniforms.uReveal.value = effReveal;

      starMat.uniforms.uTime.value = time;
      starMat.uniforms.uReveal.value = effReveal;

      dustMat.uniforms.uTime.value = time;
      dustMat.uniforms.uReveal.value = effReveal;

      sparkMat.uniforms.uTime.value = time;
      sparkMat.uniforms.uReveal.value = effReveal;

      for (let i = 0; i < galaxyMats.length; i++) {
        galaxyMats[i].uniforms.uTime.value = time;
        galaxyMats[i].uniforms.uReveal.value = effReveal;
      }
    },

    dispose() {
      for (let i = 0; i < disposables.length; i++) {
        disposables[i].dispose();
      }
    },
  };
}
