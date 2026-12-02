import * as THREE from "three";
import { RIBBON_CONFIG } from "./ribbon.config.js";
import { RibbonGeometry, computeLayout } from "./ribbon.geometry.js";
import { createRibbonTexture } from "./ribbon.texture.js";

const DEG2RAD = Math.PI / 180;

function clamp(v, min, max) {
  return Math.min(Math.max(v, min), max);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

const RIBBON_VERT = /* glsl */ `
  attribute float aArc;
  attribute float aTextMask;
  attribute float aProjWidthRatio;
  attribute float aCurvR;
  varying vec2 vUv;
  varying float vWorldZ;
  varying float vArc;
  varying float vTextMask;
  varying float vProjWidthRatio;
  varying float vCurvR;

  void main() {
    vUv = uv;
    vArc = aArc;
    vTextMask = aTextMask;
    vProjWidthRatio = aProjWidthRatio;
    vCurvR = aCurvR;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldZ = worldPos.z;
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const RIBBON_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uHasMap;
  uniform float uSide;
  uniform float uZSoftWidth;
  uniform float uScroll;
  uniform float uHeadS;
  uniform float uTotalArc;
  uniform float uTipGlowFrac;
  uniform float uGlint;
  uniform float uGlintWidthFrac;
  uniform float uGlintBoost;
  uniform float uBaseAlphaMin;
  uniform float uBaseAlphaMax;
  uniform float uEdgeWidth;
  uniform float uEmissiveBoost;
  uniform float uFarAlphaScale;
  uniform float uFarDimScale;
  uniform float uReturnDim;
  uniform float uEdgeGlowOn;
  uniform float uTipGlowOn;
  uniform vec3 uDebugTint;
  uniform float uDebugMix;
  uniform float uLaneDebug;

  varying vec2 vUv;
  varying float vWorldZ;
  varying float vArc;
  varying float vTextMask;
  varying float vProjWidthRatio;
  varying float vCurvR;

  void main() {
    if (uSide < 0.0 && vWorldZ > uZSoftWidth) discard;
    if (uSide > 0.0 && vWorldZ < -uZSoftWidth) discard;
    if (vArc > uHeadS) discard;

    float seamFront = smoothstep(-uZSoftWidth, uZSoftWidth, vWorldZ);
    float seamFactor = uSide > 0.0 ? seamFront : (1.0 - seamFront);

    // Glint band (~8% of path) traveling left to right
    float glintBand = 0.0;
    if (uGlint > 0.001 && uGlint < 0.999) {
      float gw = max(1.0, uTotalArc * uGlintWidthFrac);
      float gCenter = mix(-gw, uTotalArc + gw, uGlint);
      float gDist = abs(vArc - gCenter) / gw;
      glintBand = exp(-gDist * gDist * 3.0);
    }
    float glintMult = 1.0 + (uGlintBoost - 1.0) * glintBand;

    float edgeDist = min(vUv.y, 1.0 - vUv.y);
    float baseAlpha = mix(uBaseAlphaMax, uBaseAlphaMin, smoothstep(0.0, 0.35, edgeDist));
    vec3 goldBase = mix(vec3(0.98, 0.78, 0.36), vec3(0.72, 0.48, 0.16), smoothstep(0.0, 0.5, edgeDist));
    vec3 whiteHot = vec3(1.0, 0.957, 0.812); // #fff4cf

    // Glow normalization: attenuate edge/tip glow where projected width narrows or curvature is tight
    float glowNorm = smoothstep(0.25, 0.7, vProjWidthRatio);
    float tipTurnMask = smoothstep(1.2, 2.5, vCurvR);

    // Tip-only white-hot highlight + extra edge glow over ~6% of path (suppressed at tight turns)
    float tipLen = max(1.0, uTotalArc * uTipGlowFrac);
    float distToHead = max(0.0, uHeadS - vArc);
    float tipGlow = exp(-distToHead / (tipLen * 0.42)) * step(1.0, uHeadS) * glowNorm * tipTurnMask * uTipGlowOn;
    float tipFade = smoothstep(0.0, 6.0, distToHead);

    float softEdge = 1.0 - smoothstep(0.0, uEdgeWidth, edgeDist);
    float coreEdge = 1.0 - smoothstep(0.0, uEdgeWidth * 0.28, edgeDist);
    vec3 edgeColor = mix(vec3(1.0, 0.89, 0.54), whiteHot, tipGlow * 0.65)
      * (softEdge * 0.60 + coreEdge * 0.90) * (glintMult + tipGlow * 0.55) * glowNorm * uEdgeGlowOn;
    float edgeAlpha = (softEdge * 0.50 + coreEdge * 0.45) * glowNorm * uEdgeGlowOn;

    vec3 texRgb = vec3(0.0);
    float texAlpha = 0.0;
    if (uHasMap > 0.5 && vTextMask > 0.005) {
      vec4 texel = texture2D(uMap, vec2(vUv.x - uScroll, vUv.y));
      texRgb = texel.rgb * uEmissiveBoost * glintMult;
      texAlpha = texel.a * vTextMask;
    }

    float surfaceDim = mix(uReturnDim, 1.0, vTextMask);
    vec3 tipHighlight = whiteHot * tipGlow * 0.75;
    vec3 rgb = goldBase + texRgb * texAlpha + edgeColor + tipHighlight;
    float a = clamp((baseAlpha + edgeAlpha) * surfaceDim + texAlpha * 0.95 + tipGlow * 0.45, 0.0, 1.0) * tipFade;

    float farFactor = smoothstep(-220.0, 40.0, vWorldZ);
    a *= mix(uFarAlphaScale, 1.0, farFactor);
    rgb *= mix(uFarDimScale, 1.0, farFactor);

    if (uLaneDebug > 0.5) {
      vec3 laneCol = mix(vec3(0.35, 0.45, 0.65), vec3(0.25, 0.85, 0.45), vTextMask);
      rgb = mix(rgb, laneCol, 0.55);
      a = max(a, 0.55);
    }

    if (uDebugMix > 0.0) {
      rgb = mix(rgb, uDebugTint, uDebugMix);
      a = mix(a, max(a, 0.45), uDebugMix);
    }

    rgb = min(rgb, vec3(1.15));
    a *= seamFactor;
    gl_FragColor = vec4(rgb * a, a);
  }
`;

const HALO_VERT = /* glsl */ `
  attribute vec3 aWidthDir;
  attribute float aArc;
  attribute float aProjWidthRatio;
  uniform float uHaloWidthMult;
  varying vec2 vUv;
  varying float vWorldZ;
  varying float vArc;
  varying float vProjWidthRatio;

  void main() {
    vUv = uv;
    vArc = aArc;
    vProjWidthRatio = aProjWidthRatio;
    vec3 expanded = position + aWidthDir * (uHaloWidthMult - 1.0);
    vec4 worldPos = modelMatrix * vec4(expanded, 1.0);
    vWorldZ = worldPos.z;
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const HALO_FRAG = /* glsl */ `
  uniform float uSide;
  uniform float uZSoftWidth;
  uniform float uHeadS;
  uniform float uHaloOpacity;
  uniform float uHaloBoost;

  varying vec2 vUv;
  varying float vWorldZ;
  varying float vArc;
  varying float vProjWidthRatio;

  void main() {
    if (uSide < 0.0 && vWorldZ > uZSoftWidth) discard;
    if (uSide > 0.0 && vWorldZ < -uZSoftWidth) discard;
    if (vArc > uHeadS) discard;

    float seamFront = smoothstep(-uZSoftWidth, uZSoftWidth, vWorldZ);
    float seamFactor = uSide > 0.0 ? seamFront : (1.0 - seamFront);

    float d = (vUv.y - 0.5) * 2.0;
    float gauss = exp(-d * d * 3.5);
    float tipFade = smoothstep(0.0, 12.0, uHeadS - vArc);
    float glowNorm = smoothstep(0.25, 0.7, vProjWidthRatio);

    float intensity = gauss * uHaloOpacity * uHaloBoost * seamFactor * tipFade * glowNorm;
    vec3 haloRgb = min(vec3(1.0, 0.78, 0.36) * intensity, vec3(1.15));
    gl_FragColor = vec4(haloRgb, 0.0);
  }
`;

const PARTICLE_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  uniform float uPixelRatio;
  varying float vAlpha;
  varying float vWorldZ;

  void main() {
    vAlpha = aAlpha;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldZ = worldPos.z;
    vec4 mvPos = viewMatrix * worldPos;
    gl_PointSize = aSize * uPixelRatio * (900.0 / max(100.0, -mvPos.z));
    gl_Position = projectionMatrix * mvPos;
  }
`;

const PARTICLE_FRAG = /* glsl */ `
  uniform float uSide;
  uniform float uZSoftWidth;
  varying float vAlpha;
  varying float vWorldZ;

  void main() {
    if (vAlpha <= 0.005) discard;
    if (uSide < 0.0 && vWorldZ > uZSoftWidth) discard;
    if (uSide > 0.0 && vWorldZ < -uZSoftWidth) discard;

    vec2 c = gl_PointCoord - 0.5;
    float r2 = dot(c, c) * 4.0;
    if (r2 > 1.0) discard;
    float glow = exp(-r2 * 3.0) * vAlpha;
    vec3 rgb = vec3(1.0, 0.92, 0.65) * glow;
    gl_FragColor = vec4(rgb, 0.0);
  }
`;

function createOverlayCanvas() {
  const canvas = document.createElement("canvas");
  canvas.style.position = "absolute";
  canvas.style.inset = "0";
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.pointerEvents = "none";
  canvas.style.background = "transparent";
  canvas.style.display = "block";
  return canvas;
}

function createRibbonMaterial(cfg, sideSign, threeSide) {
  return new THREE.ShaderMaterial({
    vertexShader: RIBBON_VERT,
    fragmentShader: RIBBON_FRAG,
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    side: threeSide,
    uniforms: {
      uMap: { value: null },
      uHasMap: { value: 0 },
      uSide: { value: sideSign },
      uZSoftWidth: { value: cfg.zSoftWidth },
      uScroll: { value: 0 },
      uHeadS: { value: 0 },
      uTotalArc: { value: 1 },
      uTipGlowFrac: { value: cfg.tipGlowFrac },
      uGlint: { value: 0 },
      uGlintWidthFrac: { value: cfg.glintWidthFrac },
      uGlintBoost: { value: cfg.glintBoost },
      uBaseAlphaMin: { value: cfg.baseAlphaMin },
      uBaseAlphaMax: { value: cfg.baseAlphaMax },
      uEdgeWidth: { value: cfg.edgeWidth },
      uEmissiveBoost: { value: cfg.emissiveBoost },
      uFarAlphaScale: { value: cfg.farAlphaScale },
      uFarDimScale: { value: cfg.farDimScale },
      uReturnDim: { value: cfg.returnDim },
      uEdgeGlowOn: { value: 1.0 },
      uTipGlowOn: { value: 1.0 },
      uDebugTint: { value: new THREE.Color(sideSign < 0 ? 0x3b82f6 : 0xef4444) },
      uDebugMix: { value: 0 },
      uLaneDebug: { value: 0 },
    },
  });
}

function createHaloMaterial(cfg, sideSign) {
  return new THREE.ShaderMaterial({
    vertexShader: HALO_VERT,
    fragmentShader: HALO_FRAG,
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    blending: THREE.CustomBlending,
    blendEquation: THREE.MaxEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    side: THREE.DoubleSide,
    uniforms: {
      uSide: { value: sideSign },
      uZSoftWidth: { value: cfg.zSoftWidth },
      uHeadS: { value: 0 },
      uHaloWidthMult: { value: cfg.haloWidthMult },
      uHaloOpacity: { value: cfg.haloOpacity },
      uHaloBoost: { value: 1.0 },
    },
  });
}

/**
 * Creates the 3D Sanskrit ribbon split across backCanvas (< stage) and frontCanvas (> stage).
 */
export function createRibbon({ stage, config = {} }) {
  const noop = {
    setState() {},
    setProgress() {},
    setIdle() {},
    getLayout() { return null; },
    resize() {},
    dispose() {},
    backCanvas: null,
    frontCanvas: null,
  };

  if (!stage || !stage.parentElement) {
    console.warn("createRibbon: stage or stage.parentElement missing.");
    return noop;
  }

  const cfg = { ...RIBBON_CONFIG, ...config };
  const userOverrides = { ...config };
  const parent = stage.parentElement;

  const backCanvas = createOverlayCanvas();
  const frontCanvas = createOverlayCanvas();
  parent.insertBefore(backCanvas, stage);
  parent.insertBefore(frontCanvas, stage.nextSibling);

  let backRenderer;
  let frontRenderer;
  try {
    const opts = {
      alpha: true,
      premultipliedAlpha: true,
      antialias: true,
      powerPreference: "high-performance",
    };
    backRenderer = new THREE.WebGLRenderer({ canvas: backCanvas, ...opts });
    frontRenderer = new THREE.WebGLRenderer({ canvas: frontCanvas, ...opts });
    backRenderer.setClearColor(0x000000, 0);
    frontRenderer.setClearColor(0x000000, 0);
  } catch (err) {
    console.warn("WebGL unavailable for 3D ribbon, falling back to no-op:", err);
    backCanvas.remove();
    frontCanvas.remove();
    return noop;
  }

  const backScene = new THREE.Scene();
  const frontScene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(cfg.fovDeg, 1, 10, 6000);

  const ribbonGeom = new RibbonGeometry(cfg);

  const backMatBack = createRibbonMaterial(cfg, -1, THREE.BackSide);
  const backMatFront = createRibbonMaterial(cfg, -1, THREE.FrontSide);
  const frontMatBack = createRibbonMaterial(cfg, 1, THREE.BackSide);
  const frontMatFront = createRibbonMaterial(cfg, 1, THREE.FrontSide);
  const ribbonMaterials = [backMatBack, backMatFront, frontMatBack, frontMatFront];

  const backHaloMat = createHaloMaterial(cfg, -1);
  const frontHaloMat = createHaloMaterial(cfg, 1);
  const haloMaterials = [backHaloMat, frontHaloMat];

  const backGroup = new THREE.Group();
  const frontGroup = new THREE.Group();

  function makeMesh(mat, order) {
    const mesh = new THREE.Mesh(ribbonGeom.geometry, mat);
    mesh.renderOrder = order;
    mesh.frustumCulled = false;
    return mesh;
  }

  const backHaloMesh = makeMesh(backHaloMat, -1);
  const frontHaloMesh = makeMesh(frontHaloMat, -1);
  backGroup.add(backHaloMesh);
  backGroup.add(makeMesh(backMatBack, 0));
  backGroup.add(makeMesh(backMatFront, 1));

  frontGroup.add(frontHaloMesh);
  frontGroup.add(makeMesh(frontMatBack, 0));
  frontGroup.add(makeMesh(frontMatFront, 1));

  // Preallocated particle system (tier "high" only)
  const maxP = cfg.maxParticles;
  const pPos = new Float32Array(maxP * 3);
  const pVel = new Float32Array(maxP * 3);
  const pLife = new Float32Array(maxP);
  const pMaxLife = new Float32Array(maxP);
  const pSize = new Float32Array(maxP);
  const pAlpha = new Float32Array(maxP);

  const pGeom = new THREE.BufferGeometry();
  const pPosAttr = new THREE.BufferAttribute(pPos, 3);
  pPosAttr.setUsage(THREE.DynamicDrawUsage);
  const pSizeAttr = new THREE.BufferAttribute(pSize, 1);
  const pAlphaAttr = new THREE.BufferAttribute(pAlpha, 1);
  pAlphaAttr.setUsage(THREE.DynamicDrawUsage);
  pGeom.setAttribute("position", pPosAttr);
  pGeom.setAttribute("aSize", pSizeAttr);
  pGeom.setAttribute("aAlpha", pAlphaAttr);
  pGeom.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 4000);

  const backParticleMat = new THREE.ShaderMaterial({
    vertexShader: PARTICLE_VERT,
    fragmentShader: PARTICLE_FRAG,
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    uniforms: { uSide: { value: -1 }, uZSoftWidth: { value: cfg.zSoftWidth }, uPixelRatio: { value: 1 } },
  });
  const frontParticleMat = new THREE.ShaderMaterial({
    vertexShader: PARTICLE_VERT,
    fragmentShader: PARTICLE_FRAG,
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    uniforms: { uSide: { value: 1 }, uZSoftWidth: { value: cfg.zSoftWidth }, uPixelRatio: { value: 1 } },
  });

  const backPoints = new THREE.Points(pGeom, backParticleMat);
  backPoints.frustumCulled = false;
  backPoints.renderOrder = 2;
  const frontPoints = new THREE.Points(pGeom, frontParticleMat);
  frontPoints.frustumCulled = false;
  frontPoints.renderOrder = 2;
  backGroup.add(backPoints);
  frontGroup.add(frontPoints);

  backScene.add(backGroup);
  frontScene.add(frontGroup);

  // Choreography, marquee & adaptive quality state
  const animState = { head: 0, settle: 0, glint: 0 };
  let idleEnabled = false;
  let idleTime = 0;
  let scrollPhase = 0;
  let needsRender = true;
  let disposed = false;
  let tickerAttached = false;
  let textureResult = null;
  let currentLayout = null;
  let baseCamDist = 1500;
  let currentDpr = 1;
  let qualityTier = "high";
  let lastTickTime = performance.now();
  let lastLowRenderTime = 0;
  let lastFrameMs = 0;
  let currentFps = 0;
  let fpsCount = 0;
  let fpsStart = performance.now();

  const headSamples = new Float32Array(30);
  let headSampleCount = 0;
  let tierLocked = false;
  let prevHeadS = 0;
  let particleCursor = 0;

  const gsap = window.gsap;

  function applyQualityTier(tier) {
    qualityTier = tier;
    const haloOn = cfg.glowEnabled && tier !== "low";
    backHaloMesh.visible = haloOn;
    frontHaloMesh.visible = haloOn;

    const particlesOn = tier === "high";
    backPoints.visible = particlesOn;
    frontPoints.visible = particlesOn;

    if (tier === "low" && idleEnabled) {
      idleEnabled = false;
    }

    if (currentLayout) {
      const cap = tier === "low" ? cfg.lowDpr : tier === "mid" ? cfg.midDpr : cfg.maxDpr;
      currentDpr = Math.min(window.devicePixelRatio || 1, cap);
      backRenderer.setPixelRatio(currentDpr);
      frontRenderer.setPixelRatio(currentDpr);
      backRenderer.setSize(currentLayout.viewportW, currentLayout.viewportH, false);
      frontRenderer.setSize(currentLayout.viewportW, currentLayout.viewportH, false);
      backParticleMat.uniforms.uPixelRatio.value = currentDpr;
      frontParticleMat.uniforms.uPixelRatio.value = currentDpr;
    }
  }

  function updateParticles(dt, frameInfo) {
    if (qualityTier !== "high") return;

    const speed = Math.abs(frameInfo.headS - prevHeadS);
    prevHeadS = frameInfo.headS;
    const spawning = animState.head > 0.02 && animState.head < 0.99 && speed > 0.5;
    const spawnCount = spawning ? Math.min(4, Math.ceil(speed * 0.08)) : 0;

    for (let s = 0; s < spawnCount; s++) {
      const idx = particleCursor;
      particleCursor = (particleCursor + 1) % maxP;
      const i3 = idx * 3;
      const spread = Math.max(4, frameInfo.headHalfW * 0.6);
      pPos[i3] = frameInfo.headX + (Math.random() - 0.5) * spread;
      pPos[i3 + 1] = frameInfo.headY + (Math.random() - 0.5) * spread;
      pPos[i3 + 2] = frameInfo.headZ + (Math.random() - 0.5) * spread;

      pVel[i3] = (Math.random() - 0.5) * 45;
      pVel[i3 + 1] = 15 + Math.random() * 35;
      pVel[i3 + 2] = (Math.random() - 0.5) * 45;

      pMaxLife[idx] = 0.45 + Math.random() * 0.55;
      pLife[idx] = pMaxLife[idx];
      pSize[idx] = 1.5 + Math.random() * 1.5;
    }

    for (let i = 0; i < maxP; i++) {
      if (pLife[i] > 0) {
        pLife[i] -= dt;
        const i3 = i * 3;
        pPos[i3] += pVel[i3] * dt;
        pPos[i3 + 1] += pVel[i3 + 1] * dt;
        pPos[i3 + 2] += pVel[i3 + 2] * dt;
        const t = Math.max(0, pLife[i] / pMaxLife[i]);
        pAlpha[i] = t * 0.85;
      } else {
        pAlpha[i] = 0;
      }
    }

    pPosAttr.needsUpdate = true;
    pSizeAttr.needsUpdate = true;
    pAlphaAttr.needsUpdate = true;
  }

  function renderFrame(dt) {
    if (disposed || document.hidden) return;
    const t0 = performance.now();

    const settle = clamp(animState.settle, 0, 1);
    const frameInfo = ribbonGeom.update({
      head: animState.head,
      settle,
      idleTime,
      idleEnabled: idleEnabled && qualityTier !== "low",
    });

    // Camera dolly & yaw from settle channel
    const dollyDist = baseCamDist * lerp(cfg.settleDollyMult, 1.0, settle);
    const yawRad = lerp(cfg.settleYawDeg, 0.0, settle) * DEG2RAD;
    camera.position.set(Math.sin(yawRad) * dollyDist, 0, Math.cos(yawRad) * dollyDist);
    camera.lookAt(0, 0, 0);

    if (cfg.ribbonSettleScale) {
      const sc = lerp(1.03, 1.0, settle);
      const tf = sc === 1 ? "" : `scale(${sc.toFixed(4)})`;
      stage.style.transform = tf;
      backCanvas.style.transform = tf;
      frontCanvas.style.transform = tf;
    }

    let glintVal = animState.glint;
    if (idleEnabled && animState.glint >= 0.999) {
      const cycle = (idleTime % cfg.idleGlintPeriodSec) / 1.1;
      glintVal = cycle <= 1.0 ? cycle : 0.0;
    }

    const haloBoost = 1.0 + 0.85 * Math.sin(Math.PI * settle);

    for (let i = 0; i < ribbonMaterials.length; i++) {
      const u = ribbonMaterials[i].uniforms;
      u.uHeadS.value = frameInfo.headS;
      u.uTotalArc.value = frameInfo.totalArc;
      u.uScroll.value = scrollPhase;
      u.uGlint.value = glintVal;
    }

    for (let i = 0; i < haloMaterials.length; i++) {
      const u = haloMaterials[i].uniforms;
      u.uHeadS.value = frameInfo.headS;
      u.uHaloBoost.value = haloBoost;
    }

    updateParticles(dt, frameInfo);

    backRenderer.render(backScene, camera);
    frontRenderer.render(frontScene, camera);
    needsRender = false;

    const frameDuration = performance.now() - t0;
    lastFrameMs = frameDuration;

    if (!tierLocked && animState.head > 0.01 && animState.head < 1.0) {
      headSamples[headSampleCount++] = dt * 1000;
      if (headSampleCount >= 30) {
        tierLocked = true;
        const sorted = Array.from(headSamples).sort((a, b) => a - b);
        const median = sorted[15];
        if (median > 30) {
          applyQualityTier("low");
        } else if (median > 22) {
          applyQualityTier("mid");
        } else {
          applyQualityTier("high");
        }
      }
    }

    fpsCount++;
    const now = performance.now();
    if (now - fpsStart >= 500) {
      currentFps = Math.round((fpsCount * 1000) / (now - fpsStart));
      fpsCount = 0;
      fpsStart = now;
    }
  }

  function isMarqueeActive() {
    return cfg.marqueeEnabled && animState.head > 0;
  }

  function onTick() {
    if (disposed || document.hidden) return;
    const now = performance.now();
    const dt = Math.min(0.05, (now - lastTickTime) * 0.001);
    lastTickTime = now;

    const marqueeActive = isMarqueeActive();
    const continuous = marqueeActive || (idleEnabled && qualityTier !== "low");

    if (continuous) {
      if (qualityTier === "low") {
        const minStep = 1000 / cfg.lowTierFps;
        if (now - lastLowRenderTime < minStep && !needsRender) {
          return;
        }
        const effDt = Math.min(0.05, (now - (lastLowRenderTime || now)) * 0.001);
        lastLowRenderTime = now;
        if (marqueeActive) {
          const spd = cfg.marqueeSpeed * lerp(cfg.marqueeEntranceBoost, 1.0, clamp(animState.settle, 0, 1));
          scrollPhase = (scrollPhase + (spd * effDt) / cfg.tileWorldLength) % 1;
        }
        needsRender = true;
        renderFrame(effDt);
      } else {
        if (marqueeActive) {
          const spd = cfg.marqueeSpeed * lerp(cfg.marqueeEntranceBoost, 1.0, clamp(animState.settle, 0, 1));
          scrollPhase = (scrollPhase + (spd * dt) / cfg.tileWorldLength) % 1;
        }
        if (idleEnabled) {
          idleTime += dt;
        }
        needsRender = true;
        renderFrame(dt);
      }
    } else if (needsRender) {
      renderFrame(dt);
    }

    if (!continuous && !needsRender) {
      detachTicker();
    }
  }

  function attachTicker() {
    if (tickerAttached || disposed) return;
    tickerAttached = true;
    lastTickTime = performance.now();
    if (gsap && gsap.ticker) {
      gsap.ticker.add(onTick);
    } else {
      const rafLoop = () => {
        if (!tickerAttached || disposed) return;
        onTick();
        if (tickerAttached) requestAnimationFrame(rafLoop);
      };
      requestAnimationFrame(rafLoop);
    }
  }

  function detachTicker() {
    if (!tickerAttached) return;
    tickerAttached = false;
    if (gsap && gsap.ticker) {
      gsap.ticker.remove(onTick);
    }
  }

  function requestRender() {
    needsRender = true;
    attachTicker();
  }

  function resize() {
    if (disposed) return;
    const parentRect = parent.getBoundingClientRect();
    const stageRect = stage.getBoundingClientRect();

    const width = Math.max(1, parentRect.width || document.documentElement.clientWidth);
    const height = Math.max(1, parentRect.height || document.documentElement.clientHeight);

    const layout = computeLayout(width, height, stageRect, cfg, parentRect);
    currentLayout = layout;

    const merged = {
      ...cfg,
      ...layout,
      ...userOverrides,
    };
    ribbonGeom.rebuild(merged);

    const cap = qualityTier === "low" ? cfg.lowDpr : qualityTier === "mid" ? cfg.midDpr : cfg.maxDpr;
    currentDpr = Math.min(window.devicePixelRatio || 1, cap);

    backRenderer.setPixelRatio(currentDpr);
    frontRenderer.setPixelRatio(currentDpr);
    backRenderer.setSize(width, height, false);
    frontRenderer.setSize(width, height, false);
    backParticleMat.uniforms.uPixelRatio.value = currentDpr;
    frontParticleMat.uniforms.uPixelRatio.value = currentDpr;

    const halfFovRad = THREE.MathUtils.degToRad(cfg.fovDeg * 0.5);
    baseCamDist = (height * 0.5) / Math.tan(halfFovRad);
    camera.aspect = width / height;
    camera.near = Math.max(10, baseCamDist * 0.05);
    camera.far = baseCamDist + 4000;
    camera.updateProjectionMatrix();

    const dx = stageRect.left + stageRect.width * 0.5 - (parentRect.left + width * 0.5);
    const dy = stageRect.top + stageRect.height * 0.5 - (parentRect.top + height * 0.5);

    backGroup.scale.setScalar(layout.s);
    frontGroup.scale.setScalar(layout.s);
    backGroup.position.set(dx, -dy, 0);
    frontGroup.position.set(dx, -dy, 0);

    requestRender();
  }

  let resizeRafId = 0;
  const resizeObserver = new ResizeObserver(() => {
    if (resizeRafId) return;
    resizeRafId = requestAnimationFrame(() => {
      resizeRafId = 0;
      resize();
    });
  });
  resizeObserver.observe(parent);
  resizeObserver.observe(stage);

  function onVisibilityChange() {
    if (!document.hidden && (idleEnabled || isMarqueeActive() || needsRender)) {
      lastTickTime = performance.now();
      lastLowRenderTime = performance.now();
      attachTicker();
    }
  }
  document.addEventListener("visibilitychange", onVisibilityChange);

  function handleContextLost(e) {
    e.preventDefault();
    detachTicker();
  }
  function handleContextRestored() {
    requestRender();
  }
  backCanvas.addEventListener("webglcontextlost", handleContextLost);
  frontCanvas.addEventListener("webglcontextlost", handleContextLost);
  backCanvas.addEventListener("webglcontextrestored", handleContextRestored);
  frontCanvas.addEventListener("webglcontextrestored", handleContextRestored);

  const maxAniso = backRenderer.capabilities.getMaxAnisotropy();
  const textureReady = createRibbonTexture(cfg, maxAniso).then((res) => {
    if (disposed) {
      res.texture.dispose();
      return null;
    }
    textureResult = res;
    for (let i = 0; i < ribbonMaterials.length; i++) {
      ribbonMaterials[i].uniforms.uMap.value = res.texture;
      ribbonMaterials[i].uniforms.uHasMap.value = 1;
    }
    requestRender();
    return res;
  });

  applyQualityTier("high");
  resize();

  let orientTestTexture = null;

  function buildOrientationTestTexture(maxAnisoVal) {
    const c = document.createElement("canvas");
    c.width = cfg.texWidth;
    c.height = cfg.texHeight;
    const ctx = c.getContext("2d");
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = "#fff4cf";
    ctx.font = "bold 140px sans-serif";
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    const cy = c.height * 0.52;
    for (let k = 0; k < 4; k++) {
      const cx = (k + 0.5) * (c.width / 4);
      ctx.fillText("R →", cx, cy);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = Math.min(maxAnisoVal, 8);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  return {
    backCanvas,
    frontCanvas,

    /**
     * Updates choreography channel values in [0, 1] (`unfurl` accepted as no-op).
     */
    setState(next = {}) {
      if (next.head !== undefined) animState.head = clamp(next.head, 0, 1);
      if (next.settle !== undefined) animState.settle = clamp(next.settle, 0, 1);
      if (next.glint !== undefined) animState.glint = clamp(next.glint, 0, 1);
      requestRender();
    },

    /**
     * Compatibility wrapper: p=0 resets all channels, p=1 sets all to final.
     */
    setProgress(p) {
      const v = clamp(Number(p) || 0, 0, 1);
      if (v <= 0) {
        animState.head = 0;
        animState.settle = 0;
        animState.glint = 0;
      } else if (v >= 1) {
        animState.head = 1;
        animState.settle = 1;
        animState.glint = 1;
      } else {
        animState.head = clamp(v * 1.15, 0, 1);
        animState.settle = clamp((v - 0.25) / 0.75, 0, 1);
        animState.glint = clamp((v - 0.6) / 0.4, 0, 1);
      }
      requestRender();
    },

    setIdle(enabled) {
      idleEnabled = Boolean(enabled) && qualityTier !== "low";
      if (idleEnabled || isMarqueeActive()) {
        attachTicker();
      } else {
        requestRender();
      }
    },

    getLayout() {
      return {
        ...currentLayout,
        pathLengthU: ribbonGeom.pathLengthU,
        minCurvatureRadiusU: ribbonGeom.minCurvatureRadiusU,
        minBendRadiusW: ribbonGeom.minBendRadiusW,
        minProjWidthRatio: ribbonGeom.minProjWidthRatio,
        maxDeviationU: ribbonGeom.maxDeviationU,
        tipPointsU: ribbonGeom.tipPointsU,
        topPointsU: ribbonGeom.topPointsU,
        centerlineU: ribbonGeom.centerlineU,
        textMaskArr: ribbonGeom.textMaskArr,
        tier: qualityTier,
        dpr: currentDpr,
        fps: currentFps,
        frameMs: lastFrameMs,
      };
    },

    resize,

    dispose() {
      if (disposed) return;
      disposed = true;
      detachTicker();
      if (resizeRafId) cancelAnimationFrame(resizeRafId);
      resizeObserver.disconnect();
      document.removeEventListener("visibilitychange", onVisibilityChange);

      backCanvas.removeEventListener("webglcontextlost", handleContextLost);
      frontCanvas.removeEventListener("webglcontextlost", handleContextLost);
      backCanvas.removeEventListener("webglcontextrestored", handleContextRestored);
      frontCanvas.removeEventListener("webglcontextrestored", handleContextRestored);

      ribbonGeom.dispose();
      pGeom.dispose();
      for (let i = 0; i < ribbonMaterials.length; i++) ribbonMaterials[i].dispose();
      for (let i = 0; i < haloMaterials.length; i++) haloMaterials[i].dispose();
      backParticleMat.dispose();
      frontParticleMat.dispose();

      if (textureResult && textureResult.texture) {
        textureResult.texture.dispose();
      }
      if (orientTestTexture) {
        orientTestTexture.dispose();
      }

      backRenderer.dispose();
      frontRenderer.dispose();
      backRenderer.forceContextLoss();
      frontRenderer.forceContextLoss();

      backCanvas.remove();
      frontCanvas.remove();
      if (cfg.ribbonSettleScale) {
        stage.style.transform = "";
      }
    },

    // Lab helpers
    _textureReady: textureReady,
    _updateParams(partial) {
      Object.assign(cfg, partial);
      Object.assign(userOverrides, partial);
      if (partial.glowEnabled !== undefined) {
        applyQualityTier(qualityTier);
      }
      ribbonGeom.rebuild({ ...cfg, ...currentLayout, ...userOverrides });
      requestRender();
    },
    _setSeamDebug(enabled) {
      const mixVal = enabled ? 0.65 : 0.0;
      for (let i = 0; i < ribbonMaterials.length; i++) {
        ribbonMaterials[i].uniforms.uDebugMix.value = mixVal;
      }
      requestRender();
    },
    _setLaneDebug(enabled) {
      const val = enabled ? 1.0 : 0.0;
      for (let i = 0; i < ribbonMaterials.length; i++) {
        ribbonMaterials[i].uniforms.uLaneDebug.value = val;
      }
      requestRender();
    },
    _setOrientationTest(enabled) {
      if (enabled && !orientTestTexture) {
        orientTestTexture = buildOrientationTestTexture(maxAniso);
      }
      const tex = enabled ? orientTestTexture : (textureResult && textureResult.texture);
      if (tex) {
        for (let i = 0; i < ribbonMaterials.length; i++) {
          ribbonMaterials[i].uniforms.uMap.value = tex;
          ribbonMaterials[i].uniforms.uHasMap.value = 1;
        }
        requestRender();
      }
    },
    _setWireframe(enabled) {
      for (let i = 0; i < ribbonMaterials.length; i++) {
        ribbonMaterials[i].wireframe = Boolean(enabled);
      }
      requestRender();
    },
    _setIsolateFlags({ edgeGlow, tipGlow }) {
      for (let i = 0; i < ribbonMaterials.length; i++) {
        if (edgeGlow !== undefined) ribbonMaterials[i].uniforms.uEdgeGlowOn.value = edgeGlow ? 1.0 : 0.0;
        if (tipGlow !== undefined) ribbonMaterials[i].uniforms.uTipGlowOn.value = tipGlow ? 1.0 : 0.0;
      }
      requestRender();
    },
  };
}
