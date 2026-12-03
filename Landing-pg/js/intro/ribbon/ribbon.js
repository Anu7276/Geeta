import * as THREE from "three";
import { RIBBON_CONFIG } from "./ribbon.config.js";
import { RibbonGeometry, computeLayout } from "./ribbon.geometry.js";
import { createRibbonTexture } from "./ribbon.texture.js";
import { createSpaceBackground } from "../space/space.js";
import { createGalaxyLayer } from "../space/galaxy.js";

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
  attribute float aRunFlip;
  attribute float aTwistHot;
  attribute float aProjWidthRatio;
  varying vec2 vUv;
  varying float vWorldZ;
  varying float vArc;
  varying float vTextMask;
  varying float vRunFlip;
  varying float vTwistHot;
  varying float vProjWidthRatio;

  void main() {
    vUv = uv;
    vArc = aArc;
    vTextMask = aTextMask;
    vRunFlip = aRunFlip;
    vTwistHot = aTwistHot;
    vProjWidthRatio = aProjWidthRatio;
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
  uniform float uHeadFlash;
  uniform float uGlint;
  uniform float uGlintWidthFrac;
  uniform float uGlintBoost;
  uniform float uRimAlpha;
  uniform float uCenterAlpha;
  uniform float uSpecularV;
  uniform float uSpecularInt;
  uniform float uBackDim;
  uniform float uEmissiveBoost;
  uniform float uEdgeGlowOn;
  uniform float uTipGlowOn;
  uniform float uGlowFade;
  uniform float uFgOpacity;
  uniform vec3 uDebugTint;
  uniform float uDebugMix;
  uniform float uLaneDebug;

  varying vec2 vUv;
  varying float vWorldZ;
  varying float vArc;
  varying float vTextMask;
  varying float vRunFlip;
  varying float vTwistHot;
  varying float vProjWidthRatio;

  vec3 amberRamp(float d) {
    vec3 cRim  = vec3(1.000, 0.902, 0.541); // #ffe68a
    vec3 c04   = vec3(1.000, 0.714, 0.098); // #ffb619
    vec3 c10   = vec3(0.878, 0.541, 0.000); // #e08a00
    vec3 c18   = vec3(0.588, 0.286, 0.000); // #964900
    vec3 c26   = vec3(0.376, 0.169, 0.000); // #602b00
    vec3 cMid  = vec3(0.157, 0.063, 0.000); // #281000

    vec3 col = mix(cRim, c04, smoothstep(0.025, 0.04, d));
    col = mix(col, c10, smoothstep(0.04, 0.10, d));
    col = mix(col, c18, smoothstep(0.10, 0.18, d));
    col = mix(col, c26, smoothstep(0.18, 0.26, d));
    col = mix(col, cMid, smoothstep(0.26, 0.48, d));
    return col;
  }

  void main() {
    if (uSide < -0.5 && vWorldZ > uZSoftWidth) discard;
    if (uSide > 0.5 && vWorldZ < -uZSoftWidth) discard;
    if (vArc > uHeadS) discard;

    float seamFactor = 1.0;
    if (abs(uSide) > 0.5) {
      float seamFront = smoothstep(-uZSoftWidth, uZSoftWidth, vWorldZ);
      seamFactor = uSide > 0.0 ? seamFront : (1.0 - seamFront);
    }

    float glintBand = 0.0;
    if (uGlint > 0.001 && uGlint < 0.999) {
      float gw = max(1.0, uTotalArc * uGlintWidthFrac);
      float gCenter = mix(-gw, uTotalArc + gw, uGlint);
      float gDist = abs(vArc - gCenter) / gw;
      glintBand = exp(-gDist * gDist * 3.0);
    }
    float glintMult = 1.0 + (uGlintBoost - 1.0) * glintBand;

    float dEdge = min(vUv.y, 1.0 - vUv.y);
    float aa = max(fwidth(dEdge), 0.002);
    float edgeAA = smoothstep(0.0, aa * 1.5, dEdge);

    vec3 glassCol = amberRamp(dEdge);
    float rimLine = 1.0 - smoothstep(0.020, 0.032, dEdge);
    float fillAlpha = mix(uRimAlpha, uCenterAlpha, smoothstep(0.03, 0.42, dEdge));
    float baseAlpha = max(fillAlpha, rimLine);

    // Soft specular streak at v ~ 0.30 modulated slowly along arc & by glint
    float specWave = 0.65 + 0.35 * sin(vArc * 0.011);
    float spec = exp(-pow((vUv.y - uSpecularV) / 0.055, 2.0)) * uSpecularInt * (specWave + glintBand * 0.8);
    glassCol += vec3(1.0, 0.88, 0.55) * spec;

    // Soft warm sheen on elliptical turns without harsh pinch
    float hotMask = smoothstep(0.78, 0.52, vProjWidthRatio);
    vec3 whiteGold = vec3(1.0, 0.941, 0.667); // (255, 240, 170)
    glassCol = mix(glassCol, whiteGold, hotMask * 0.35);

    // Rim highlight control
    glassCol = mix(glassCol * (0.4 + 0.6 * uEdgeGlowOn), glassCol, smoothstep(0.0, 0.04, dEdge));

    // Arrival head bloom + initial flash
    float tipLen = max(1.0, uTotalArc * uTipGlowFrac);
    float distToHead = max(0.0, uHeadS - vArc);
    float tipGlow = exp(-distToHead / (tipLen * 0.42)) * step(1.0, uHeadS) * uTipGlowOn * uGlowFade;
    float tipFade = smoothstep(0.0, 5.0, distToHead);
    glassCol += whiteGold * (tipGlow * 0.75 + uHeadFlash * 0.45 * tipGlow);

    vec3 texRgb = vec3(0.0);
    float texAlpha = 0.0;
    if (uHasMap > 0.5 && vTextMask > 0.005) {
      float flip = step(0.5, vRunFlip);
      float uTex = mix(vUv.x - uScroll, -vUv.x - uScroll, flip);
      float vTex = mix(vUv.y, 1.0 - vUv.y, flip);
      vec4 texel = texture2D(uMap, vec2(uTex, vTex));
      texRgb = texel.rgb * uEmissiveBoost * glintMult;
      texAlpha = texel.a * vTextMask;
    }

    vec3 rgb = glassCol + texRgb * texAlpha;
    if (!gl_FrontFacing) {
      rgb *= uBackDim;
    }
    float a = clamp(baseAlpha + texAlpha * 0.95 + tipGlow * 0.35, 0.0, 1.0) * tipFade * edgeAA;

    if (uLaneDebug > 0.5) {
      vec3 laneCol = mix(vec3(0.30, 0.38, 0.55), vec3(0.25, 0.85, 0.45), vTextMask);
      if (vRunFlip > 0.5 && vTextMask > 0.1) laneCol = vec3(0.95, 0.60, 0.20);
      rgb = mix(rgb, laneCol, 0.55);
      a = max(a, 0.55);
    }

    if (uDebugMix > 0.0) {
      rgb = mix(rgb, uDebugTint, uDebugMix);
      a = mix(a, max(a, 0.45), uDebugMix);
    }

    rgb = min(rgb, vec3(1.15));
    a *= seamFactor * uFgOpacity;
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
  uniform float uHaloWidthMult;
  uniform float uHaloFalloffWidth;
  uniform float uGlowFade;
  uniform float uFgOpacity;

  varying vec2 vUv;
  varying float vWorldZ;
  varying float vArc;
  varying float vProjWidthRatio;

  void main() {
    if (uSide < -0.5 && vWorldZ > uZSoftWidth) discard;
    if (uSide > 0.5 && vWorldZ < -uZSoftWidth) discard;
    if (vArc > uHeadS) discard;

    float seamFactor = 1.0;
    if (abs(uSide) > 0.5) {
      float seamFront = smoothstep(-uZSoftWidth, uZSoftWidth, vWorldZ);
      seamFactor = uSide > 0.0 ? seamFront : (1.0 - seamFront);
    }

    // Map vUv.y in [0,1] (expanded to uHaloWidthMult) -> distance outside ribbon edge in band widths
    float halfNorm = 0.5 / max(1.0, uHaloWidthMult);
    float distFromCenter = abs(vUv.y - 0.5);
    float distOutside = max(0.0, distFromCenter - halfNorm) * uHaloWidthMult;
    float falloff = exp(-pow(distOutside / max(0.05, uHaloFalloffWidth), 2.0));
    float tipFade = smoothstep(0.0, 12.0, uHeadS - vArc);
    float glowNorm = smoothstep(0.25, 0.7, vProjWidthRatio);

    float intensity = falloff * uHaloOpacity * uHaloBoost * seamFactor * tipFade * glowNorm * uGlowFade * uFgOpacity;
    vec3 haloRgb = vec3(1.0, 0.549, 0.0) * intensity; // (255, 140, 0)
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
  uniform float uFgOpacity;
  varying float vAlpha;
  varying float vWorldZ;

  void main() {
    if (vAlpha <= 0.005 || uFgOpacity <= 0.002) discard;
    if (uSide < -0.5 && vWorldZ > uZSoftWidth) discard;
    if (uSide > 0.5 && vWorldZ < -uZSoftWidth) discard;

    vec2 c = gl_PointCoord - 0.5;
    float r2 = dot(c, c) * 4.0;
    if (r2 > 1.0) discard;
    float glow = exp(-r2 * 3.0) * vAlpha * uFgOpacity;
    vec3 rgb = vec3(1.0, 0.90, 0.58) * glow;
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

function createRibbonMaterial(cfg, sideSign) {
  return new THREE.ShaderMaterial({
    vertexShader: RIBBON_VERT,
    fragmentShader: RIBBON_FRAG,
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: null },
      uHasMap: { value: 0 },
      uSide: { value: sideSign },
      uZSoftWidth: { value: cfg.zSoftWidth },
      uScroll: { value: 0 },
      uHeadS: { value: 0 },
      uTotalArc: { value: 1 },
      uTipGlowFrac: { value: cfg.tipGlowFrac },
      uHeadFlash: { value: 0 },
      uGlint: { value: 0 },
      uGlintWidthFrac: { value: cfg.glintWidthFrac },
      uGlintBoost: { value: cfg.glintBoost },
      uRimAlpha: { value: cfg.rimAlpha },
      uCenterAlpha: { value: cfg.centerAlpha },
      uSpecularV: { value: cfg.specularV },
      uSpecularInt: { value: cfg.specularIntensity },
      uBackDim: { value: cfg.backDim },
      uEmissiveBoost: { value: cfg.emissiveBoost },
      uEdgeGlowOn: { value: 1.0 },
      uTipGlowOn: { value: 1.0 },
      uGlowFade: { value: 1.0 },
      uFgOpacity: { value: 1.0 },
      uDebugTint: { value: new THREE.Color(sideSign > 0.5 ? 0xef4444 : 0x3b82f6) },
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
      uHaloFalloffWidth: { value: cfg.haloFalloffWidth },
      uGlowFade: { value: 1.0 },
      uFgOpacity: { value: 1.0 },
    },
  });
}

/**
 * Creates the 3D Sanskrit ribbon (single back canvas by default when useFrontCanvas=false).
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
  const useFront = Boolean(cfg.useFrontCanvas);

  const backCanvas = createOverlayCanvas();
  parent.insertBefore(backCanvas, stage);

  let frontCanvas = null;
  if (useFront) {
    frontCanvas = createOverlayCanvas();
    parent.insertBefore(frontCanvas, stage.nextSibling);
  }

  let backRenderer;
  let frontRenderer = null;
  try {
    const opts = {
      alpha: true,
      premultipliedAlpha: true,
      antialias: true,
      powerPreference: "high-performance",
    };
    backRenderer = new THREE.WebGLRenderer({ canvas: backCanvas, ...opts });
    backRenderer.setClearColor(0x000000, 0);
    if (useFront && frontCanvas) {
      frontRenderer = new THREE.WebGLRenderer({ canvas: frontCanvas, ...opts });
      frontRenderer.setClearColor(0x000000, 0);
    }
  } catch (err) {
    console.warn("WebGL unavailable for 3D ribbon, falling back to no-op:", err);
    backCanvas.remove();
    if (frontCanvas) frontCanvas.remove();
    return noop;
  }

  const backScene = new THREE.Scene();
  const frontScene = useFront ? new THREE.Scene() : null;
  const camera = new THREE.PerspectiveCamera(cfg.fovDeg, 1, 10, 6000);

  const ribbonGeom = new RibbonGeometry(cfg);

  const backSideFlag = useFront ? -1.0 : 0.0;
  const backMat = createRibbonMaterial(cfg, backSideFlag);
  const backHaloMat = createHaloMaterial(cfg, backSideFlag);
  const ribbonMaterials = [backMat];
  const haloMaterials = [backHaloMat];

  const backGroup = new THREE.Group();
  const frontGroup = useFront ? new THREE.Group() : null;

  function makeMesh(mat, order) {
    const mesh = new THREE.Mesh(ribbonGeom.geometry, mat);
    mesh.renderOrder = order;
    mesh.frustumCulled = false;
    return mesh;
  }

  const backHaloMesh = makeMesh(backHaloMat, -1);
  backGroup.add(backHaloMesh);
  backGroup.add(makeMesh(backMat, 0));

  let frontHaloMesh = null;
  if (useFront && frontScene && frontGroup) {
    const frontMat = createRibbonMaterial(cfg, 1.0);
    const frontHaloMat = createHaloMaterial(cfg, 1.0);
    ribbonMaterials.push(frontMat);
    haloMaterials.push(frontHaloMat);
    frontHaloMesh = makeMesh(frontHaloMat, -1);
    frontGroup.add(frontHaloMesh);
    frontGroup.add(makeMesh(frontMat, 0));
    frontScene.add(frontGroup);
  }

  // Ambient sparkle dust (at most 140 points near ribbon edges, tier "high" only)
  const maxP = cfg.maxParticles;
  const pPos = new Float32Array(maxP * 3);
  const pSampleIdx = new Uint16Array(maxP);
  const pEdgeOffset = new Float32Array(maxP);
  const pPhase = new Float32Array(maxP);
  const pSpeed = new Float32Array(maxP);
  const pSize = new Float32Array(maxP);
  const pAlpha = new Float32Array(maxP);

  for (let i = 0; i < maxP; i++) {
    pSampleIdx[i] = Math.floor(Math.random() * Math.max(1, ribbonGeom.sampleCount));
    pEdgeOffset[i] = (Math.random() > 0.5 ? 1 : -1) * (0.7 + Math.random() * 0.6);
    pPhase[i] = Math.random() * Math.PI * 2;
    pSpeed[i] = 0.8 + Math.random() * 1.4;
    pSize[i] = 1.5 + Math.random() * 1.8;
  }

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
    uniforms: { uSide: { value: backSideFlag }, uZSoftWidth: { value: cfg.zSoftWidth }, uPixelRatio: { value: 1 }, uFgOpacity: { value: 1.0 } },
  });
  const backPoints = new THREE.Points(pGeom, backParticleMat);
  backPoints.frustumCulled = false;
  backPoints.renderOrder = 2;
  backGroup.add(backPoints);

  let frontParticleMat = null;
  let frontPoints = null;
  if (useFront && frontGroup) {
    frontParticleMat = new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VERT,
      fragmentShader: PARTICLE_FRAG,
      transparent: true,
      depthWrite: false,
      premultipliedAlpha: true,
      uniforms: { uSide: { value: 1.0 }, uZSoftWidth: { value: cfg.zSoftWidth }, uPixelRatio: { value: 1 } },
    });
    frontPoints = new THREE.Points(pGeom, frontParticleMat);
    frontPoints.frustumCulled = false;
    frontPoints.renderOrder = 2;
    frontGroup.add(frontPoints);
  }

  backScene.add(backGroup);

  const space = cfg.spaceEnabled ? createSpaceBackground() : null;
  if (space) {
    backScene.add(space.group);
  }

  const galaxy = cfg.galaxyEnabled ? createGalaxyLayer() : null;
  if (galaxy) {
    backScene.add(galaxy.group);
  }

  const animState = { head: 0, settle: 0, glint: 0 };
  let spaceRevealVal = 0;
  let galaxyRevealVal = 0;
  let fgOpacityVal = 1.0;
  let idleEnabled = false;
  let idleTime = 0;
  let totalTime = 0;
  let scrollPhase = 0;
  let needsRender = true;
  let disposed = false;
  let tickerAttached = false;
  let textureResult = null;
  let orientTestTexture = null;
  let currentLayout = null;
  let baseCamDist = 1500;
  let currentDpr = 1;
  let qualityTier = "high";
  let exitGlowFade = 1.0;
  let lastTickTime = performance.now();
  let lastLowRenderTime = 0;
  let lastFrameMs = 0;
  let currentFps = 0;
  let fpsCount = 0;
  let fpsStart = performance.now();

  const headSamples = new Float32Array(30);
  let headSampleCount = 0;
  let tierLocked = false;

  const gsap = window.gsap;

  function applyQualityTier(tier) {
    qualityTier = tier;
    const haloOn = cfg.glowEnabled && tier !== "low";
    backHaloMesh.visible = haloOn;
    if (frontHaloMesh) frontHaloMesh.visible = haloOn;

    const particlesOn = tier === "high";
    backPoints.visible = particlesOn;
    if (frontPoints) frontPoints.visible = particlesOn;

    if (tier === "low" && idleEnabled) {
      idleEnabled = false;
    }

    if (space) {
      space.setQualityTier(tier);
    }
    if (galaxy) {
      galaxy.setQualityTier(tier);
    }

    if (currentLayout) {
      const cap = tier === "low" ? cfg.lowDpr : tier === "mid" ? cfg.midDpr : cfg.maxDpr;
      currentDpr = Math.min(window.devicePixelRatio || 1, cap);
      backRenderer.setPixelRatio(currentDpr);
      backRenderer.setSize(currentLayout.viewportW, currentLayout.viewportH, false);
      backParticleMat.uniforms.uPixelRatio.value = currentDpr;
      if (frontRenderer && frontParticleMat) {
        frontRenderer.setPixelRatio(currentDpr);
        frontRenderer.setSize(currentLayout.viewportW, currentLayout.viewportH, false);
        frontParticleMat.uniforms.uPixelRatio.value = currentDpr;
      }
    }
  }

  function updateAmbientDust(frameInfo) {
    if (qualityTier !== "high" || animState.head <= 0.01) return;
    const nSamples = ribbonGeom.sampleCount;
    const basePos = ribbonGeom.basePos;
    const baseB = ribbonGeom.baseB;
    const baseN = ribbonGeom.baseN;
    const arcLen = ribbonGeom.arcLen;
    const effHalfW = ribbonGeom.effHalfW;
    const settleScale = lerp(cfg.settleScale ?? 1.06, 1.0, clamp(animState.settle, 0, 1));
    const headCount = animState.head < 0.99 ? Math.floor(maxP * 0.35) : 0;

    for (let i = 0; i < maxP; i++) {
      if (i < headCount) {
        // Head spark trail
        const trailFrac = (i / Math.max(1, headCount));
        const age = (totalTime * 1.6 + pPhase[i]) % 1.0;
        const spread = Math.max(4, frameInfo.headHalfW * 0.7);
        pPos[i * 3] = frameInfo.headX + (Math.random() - 0.5) * spread * age;
        pPos[i * 3 + 1] = frameInfo.headY + (Math.random() - 0.5) * spread * age + age * 14;
        pPos[i * 3 + 2] = frameInfo.headZ;
        pAlpha[i] = (1 - age) * 0.85 * exitGlowFade * (1 - trailFrac * 0.3);
        continue;
      }

      const idx = pSampleIdx[i] % nSamples;
      const s = arcLen[idx];
      if (s > frameInfo.headS || s < ribbonGeom.sIn || s > ribbonGeom.sOut) {
        pAlpha[i] = 0;
        continue;
      }
      const i3 = idx * 3;
      const hw = effHalfW[idx] * pEdgeOffset[i];
      const drift = Math.sin(totalTime * 0.55 + pPhase[i]) * 8;
      pPos[i * 3] = basePos[i3] * settleScale + baseB[i3] * hw + baseN[i3] * drift;
      pPos[i * 3 + 1] = basePos[i3 + 1] * settleScale + baseB[i3 + 1] * hw + baseN[i3 + 1] * drift;
      pPos[i * 3 + 2] = basePos[i3 + 2] + baseB[i3 + 2] * hw + baseN[i3 + 2] * drift;

      const tw = 0.5 + 0.5 * Math.sin(totalTime * pSpeed[i] + pPhase[i]);
      pAlpha[i] = tw * 0.72 * exitGlowFade;
    }

    pPosAttr.needsUpdate = true;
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

    const dollyDist = baseCamDist * lerp(cfg.settleDollyMult, 1.0, settle);
    const yawRad = lerp(cfg.settleYawDeg, 0.0, settle) * DEG2RAD;
    camera.position.set(Math.sin(yawRad) * dollyDist, 0, Math.cos(yawRad) * dollyDist);
    camera.lookAt(0, 0, 0);

    if (cfg.ribbonSettleScale) {
      const sc = lerp(1.03, 1.0, settle);
      const tf = sc === 1 ? "" : `scale(${sc.toFixed(4)})`;
      stage.style.transform = tf;
      backCanvas.style.transform = tf;
      if (frontCanvas) frontCanvas.style.transform = tf;
    }

    let glintVal = animState.glint;
    if (idleEnabled && animState.glint >= 0.999) {
      const cycle = (idleTime % cfg.idleGlintPeriodSec) / 1.1;
      glintVal = cycle <= 1.0 ? cycle : 0.0;
    }

    const haloBoost = 1.0 + 0.85 * Math.sin(Math.PI * settle);
    const headFlash = animState.head > 0.001 && animState.head < 0.25 ? Math.exp(-animState.head * 14.0) : 0.0;

    for (let i = 0; i < ribbonMaterials.length; i++) {
      const u = ribbonMaterials[i].uniforms;
      u.uHeadS.value = frameInfo.headS;
      u.uTotalArc.value = frameInfo.totalArc;
      u.uHeadFlash.value = headFlash;
      u.uScroll.value = scrollPhase;
      u.uGlint.value = glintVal;
      u.uGlowFade.value = exitGlowFade;
    }

    for (let i = 0; i < haloMaterials.length; i++) {
      const u = haloMaterials[i].uniforms;
      u.uHeadS.value = frameInfo.headS;
      u.uHaloBoost.value = haloBoost;
      u.uGlowFade.value = exitGlowFade;
    }

    updateAmbientDust(frameInfo);
    if (space) {
      space.update(dt, exitGlowFade);
    }
    if (galaxy) {
      galaxy.update(dt);
    }

    backRenderer.render(backScene, camera);
    if (frontRenderer && frontScene) {
      frontRenderer.render(frontScene, camera);
    }
    needsRender = false;

    lastFrameMs = performance.now() - t0;

    if (!tierLocked && animState.head > 0.01 && animState.head < 1.0) {
      headSamples[headSampleCount++] = dt * 1000;
      if (headSampleCount >= 30) {
        tierLocked = true;
        const sorted = Array.from(headSamples).sort((a, b) => a - b);
        const median = sorted[15];
        if (median > 30) applyQualityTier("low");
        else if (median > 22) applyQualityTier("mid");
        else applyQualityTier("high");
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
    totalTime += dt;

    const marqueeActive = isMarqueeActive() && fgOpacityVal > 0.002;
    const spaceActive = Boolean(space && spaceRevealVal > 0.001);
    const galaxyActive = Boolean(galaxy && galaxyRevealVal > 0.001);
    const continuous = marqueeActive || spaceActive || galaxyActive || (idleEnabled && qualityTier !== "low");

    if (continuous) {
      if (qualityTier === "low") {
        const minStep = 1000 / cfg.lowTierFps;
        if (now - lastLowRenderTime < minStep && !needsRender) return;
        const effDt = Math.min(0.05, (now - (lastLowRenderTime || now)) * 0.001);
        lastLowRenderTime = now;
        const baseSpd = cfg.marqueeIdleSpeed ?? cfg.marqueeSpeed;
        if (marqueeActive) {
          const spd = baseSpd * lerp(cfg.marqueeEntranceBoost, 1.0, clamp(animState.settle, 0, 1));
          scrollPhase = (scrollPhase + (spd * effDt) / cfg.tileWorldLength) % 1;
        }
        needsRender = true;
        renderFrame(effDt);
      } else {
        const baseSpd = cfg.marqueeIdleSpeed ?? cfg.marqueeSpeed;
        if (marqueeActive) {
          const spd = baseSpd * lerp(cfg.marqueeEntranceBoost, 1.0, clamp(animState.settle, 0, 1));
          scrollPhase = (scrollPhase + (spd * dt) / cfg.tileWorldLength) % 1;
        }
        if (idleEnabled) idleTime += dt;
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

    const width = Math.max(1, document.documentElement.clientWidth || parentRect.width);
    const height = Math.max(1, document.documentElement.clientHeight || parentRect.height);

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
    backRenderer.setSize(width, height, false);
    backParticleMat.uniforms.uPixelRatio.value = currentDpr;

    if (frontRenderer && frontParticleMat) {
      frontRenderer.setPixelRatio(currentDpr);
      frontRenderer.setSize(width, height, false);
      frontParticleMat.uniforms.uPixelRatio.value = currentDpr;
    }

    const halfFovRad = THREE.MathUtils.degToRad(cfg.fovDeg * 0.5);
    baseCamDist = (height * 0.5) / Math.tan(halfFovRad);
    camera.aspect = width / height;
    camera.near = Math.max(10, baseCamDist * 0.05);
    camera.far = baseCamDist + 5000;
    camera.updateProjectionMatrix();

    if (space) {
      space.resize(width, height, baseCamDist, cfg.fovDeg, currentDpr);
    }
    if (galaxy) {
      galaxy.resize(width, height, baseCamDist, cfg.fovDeg, currentDpr);
    }

    const dx = stageRect.left + stageRect.width * 0.5 - (parentRect.left + width * 0.5);
    const dy = stageRect.top + stageRect.height * 0.5 - (parentRect.top + height * 0.5);

    backGroup.scale.setScalar(layout.s);
    backGroup.position.set(dx, -dy, 0);
    if (frontGroup) {
      frontGroup.scale.setScalar(layout.s);
      frontGroup.position.set(dx, -dy, 0);
    }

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
    if (!document.hidden && (idleEnabled || isMarqueeActive() || (space && spaceRevealVal > 0.001) || (galaxy && galaxyRevealVal > 0.001) || needsRender)) {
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
  backCanvas.addEventListener("webglcontextrestored", handleContextRestored);
  if (frontCanvas) {
    frontCanvas.addEventListener("webglcontextlost", handleContextLost);
    frontCanvas.addEventListener("webglcontextrestored", handleContextRestored);
  }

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

  applyQualityTier("high");
  resize();

  return {
    backCanvas,
    frontCanvas,

    setState(next = {}) {
      if (next.head !== undefined) animState.head = clamp(next.head, 0, 1);
      if (next.settle !== undefined) animState.settle = clamp(next.settle, 0, 1);
      if (next.glint !== undefined) animState.glint = clamp(next.glint, 0, 1);
      requestRender();
    },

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

    setExitGlow(g) {
      exitGlowFade = clamp(g, 0, 1);
      requestRender();
    },

    setSpaceReveal(v) {
      spaceRevealVal = clamp(v, 0, 1);
      if (space) {
        space.setReveal(spaceRevealVal);
      }
      requestRender();
    },

    setForegroundOpacity(v) {
      fgOpacityVal = clamp(v, 0, 1);
      for (let i = 0; i < ribbonMaterials.length; i++) {
        ribbonMaterials[i].uniforms.uFgOpacity.value = fgOpacityVal;
      }
      for (let i = 0; i < haloMaterials.length; i++) {
        haloMaterials[i].uniforms.uFgOpacity.value = fgOpacityVal;
      }
      backParticleMat.uniforms.uFgOpacity.value = fgOpacityVal;
      if (frontParticleMat && frontParticleMat.uniforms.uFgOpacity) {
        frontParticleMat.uniforms.uFgOpacity.value = fgOpacityVal;
      }
      requestRender();
    },

    setGalaxyState({ reveal, form } = {}) {
      if (reveal !== undefined) galaxyRevealVal = clamp(reveal, 0, 1);
      if (galaxy) {
        galaxy.setState({ reveal, form });
      }
      requestRender();
    },

    getLayout() {
      return {
        ...currentLayout,
        pathLengthU: ribbonGeom.pathLengthU,
        minROrdU: ribbonGeom.minROrdU,
        minRTwistU: ribbonGeom.minRTwistU,
        minProjWidthRatio: ribbonGeom.minProjWidthRatio,
        maxDeviationU: ribbonGeom.maxDeviationU,
        twistTurnPointsU: ribbonGeom.twistTurnPointsU,
        runRangesU: ribbonGeom.runRangesU,
        centerlineU: ribbonGeom.centerlineU,
        samplePosU: ribbonGeom.samplePosU,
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
      backCanvas.removeEventListener("webglcontextrestored", handleContextRestored);
      if (frontCanvas) {
        frontCanvas.removeEventListener("webglcontextlost", handleContextLost);
        frontCanvas.removeEventListener("webglcontextrestored", handleContextRestored);
      }

      ribbonGeom.dispose();
      pGeom.dispose();
      if (space) space.dispose();
      if (galaxy) galaxy.dispose();
      for (let i = 0; i < ribbonMaterials.length; i++) ribbonMaterials[i].dispose();
      for (let i = 0; i < haloMaterials.length; i++) haloMaterials[i].dispose();
      backParticleMat.dispose();
      if (frontParticleMat) frontParticleMat.dispose();

      if (textureResult && textureResult.texture) textureResult.texture.dispose();
      if (orientTestTexture) orientTestTexture.dispose();

      backRenderer.dispose();
      backRenderer.forceContextLoss();
      backCanvas.remove();

      if (frontRenderer) {
        frontRenderer.dispose();
        frontRenderer.forceContextLoss();
      }
      if (frontCanvas) frontCanvas.remove();
      if (cfg.ribbonSettleScale) {
        stage.style.transform = "";
      }
    },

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
