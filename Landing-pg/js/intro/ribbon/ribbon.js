import * as THREE from "three";
import { RIBBON_CONFIG } from "./ribbon.config.js";
import { RibbonGeometry } from "./ribbon.geometry.js";
import { createRibbonTexture } from "./ribbon.texture.js";

const VERTEX_SHADER = /* glsl */ `
  attribute float aArc;
  varying vec2 vUv;
  varying float vWorldZ;
  varying float vArc;

  void main() {
    vUv = uv;
    vArc = aArc;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldZ = worldPos.z;
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uHasMap;
  uniform float uSide;
  uniform float uZOverlap;
  uniform float uFlipU;
  uniform float uHeadS;
  uniform float uBaseAlphaMin;
  uniform float uBaseAlphaMax;
  uniform float uEdgeWidth;
  uniform float uEmissiveBoost;
  uniform float uFarAlphaScale;
  uniform float uFarDimScale;
  uniform vec3 uDebugTint;
  uniform float uDebugMix;

  varying vec2 vUv;
  varying float vWorldZ;
  varying float vArc;

  void main() {
    if (uSide < 0.0 && vWorldZ > uZOverlap) discard;
    if (uSide > 0.0 && vWorldZ < -uZOverlap) discard;
    if (vArc > uHeadS) discard;

    float edgeDist = min(vUv.y, 1.0 - vUv.y);
    float baseAlpha = mix(uBaseAlphaMax, uBaseAlphaMin, smoothstep(0.0, 0.35, edgeDist));
    vec3 baseColor = mix(vec3(0.98, 0.78, 0.36), vec3(0.72, 0.48, 0.16), smoothstep(0.0, 0.5, edgeDist));

    float softEdge = 1.0 - smoothstep(0.0, uEdgeWidth, edgeDist);
    float coreEdge = 1.0 - smoothstep(0.0, uEdgeWidth * 0.28, edgeDist);
    vec3 edgeColor = vec3(1.0, 0.89, 0.54) * (softEdge * 0.60 + coreEdge * 0.90);
    float edgeAlpha = softEdge * 0.50 + coreEdge * 0.45;

    vec3 texRgb = vec3(0.0);
    float texAlpha = 0.0;
    if (uHasMap > 0.5) {
      float uTex = mix(vUv.x, -vUv.x, uFlipU);
      vec4 texel = texture2D(uMap, vec2(uTex, vUv.y));
      texRgb = texel.rgb * uEmissiveBoost;
      texAlpha = texel.a;
    }

    float tipFade = smoothstep(0.0, 16.0, uHeadS - vArc);
    float headGlow = exp(-max(0.0, uHeadS - vArc) / 40.0) * step(1.0, uHeadS);
    vec3 headColor = vec3(1.0, 0.90, 0.58) * headGlow * 0.75;

    vec3 rgb = baseColor + texRgb * texAlpha + edgeColor + headColor;
    float a = clamp(baseAlpha + texAlpha * 0.95 + edgeAlpha + headGlow * 0.38, 0.0, 1.0) * tipFade;

    float farFactor = smoothstep(-520.0, 60.0, vWorldZ);
    a *= mix(uFarAlphaScale, 1.0, farFactor);
    rgb *= mix(uFarDimScale, 1.0, farFactor);

    if (uDebugMix > 0.0) {
      rgb = mix(rgb, uDebugTint, uDebugMix);
      a = mix(a, max(a, 0.45), uDebugMix);
    }

    gl_FragColor = vec4(rgb * a, a);
  }
`;

/**
 * Creates a styled transparent WebGL canvas.
 * @returns {HTMLCanvasElement}
 */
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

/**
 * Creates a ShaderMaterial instance for either BackSide or FrontSide on a given canvas side.
 * @param {Object} cfg
 * @param {number} sideSign - -1 for back canvas, +1 for front canvas.
 * @param {number} threeSide - THREE.BackSide or THREE.FrontSide.
 * @param {number} flipU - 1 for BackSide (inner surface), 0 for FrontSide.
 * @returns {THREE.ShaderMaterial}
 */
function createRibbonMaterial(cfg, sideSign, threeSide, flipU) {
  return new THREE.ShaderMaterial({
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    side: threeSide,
    uniforms: {
      uMap: { value: null },
      uHasMap: { value: 0 },
      uSide: { value: sideSign },
      uZOverlap: { value: cfg.zOverlap },
      uFlipU: { value: flipU },
      uHeadS: { value: 0 },
      uBaseAlphaMin: { value: cfg.baseAlphaMin },
      uBaseAlphaMax: { value: cfg.baseAlphaMax },
      uEdgeWidth: { value: cfg.edgeWidth },
      uEmissiveBoost: { value: cfg.emissiveBoost },
      uFarAlphaScale: { value: cfg.farAlphaScale },
      uFarDimScale: { value: cfg.farDimScale },
      uDebugTint: { value: new THREE.Color(sideSign < 0 ? 0x3b82f6 : 0xef4444) },
      uDebugMix: { value: 0 },
    },
  });
}

/**
 * Creates the 3D Sanskrit ribbon split across backCanvas (< stage) and frontCanvas (> stage).
 *
 * @param {Object} options
 * @param {HTMLElement} options.stage - The .intro-stage element containing SVG + flute.
 * @param {Object} [options.config] - Optional partial overrides for RIBBON_CONFIG.
 * @returns {{
 *   setProgress: (p: number) => void,
 *   setIdle: (enabled: boolean) => void,
 *   resize: () => void,
 *   dispose: () => void,
 *   backCanvas: HTMLCanvasElement|null,
 *   frontCanvas: HTMLCanvasElement|null,
 * }}
 */
export function createRibbon({ stage, config = {} }) {
  const noop = {
    setProgress() { },
    setIdle() { },
    resize() { },
    dispose() { },
    backCanvas: null,
    frontCanvas: null,
  };

  if (!stage || !stage.parentElement) {
    console.warn("createRibbon: stage or stage.parentElement missing.");
    return noop;
  }

  const cfg = { ...RIBBON_CONFIG, ...config };
  const parent = stage.parentElement;

  const backCanvas = createOverlayCanvas();
  const frontCanvas = createOverlayCanvas();

  function applyGlow(enabled) {
    const val = enabled ? cfg.glowFilter : "none";
    backCanvas.style.filter = val;
    frontCanvas.style.filter = val;
  }
  applyGlow(cfg.glowEnabled);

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
  const camera = new THREE.PerspectiveCamera(cfg.fovDeg, 1, 10, 5000);

  const ribbonGeom = new RibbonGeometry(cfg);

  const backMatBack = createRibbonMaterial(cfg, -1, THREE.BackSide, 1.0);
  const backMatFront = createRibbonMaterial(cfg, -1, THREE.FrontSide, 0.0);
  const frontMatBack = createRibbonMaterial(cfg, 1, THREE.BackSide, 1.0);
  const frontMatFront = createRibbonMaterial(cfg, 1, THREE.FrontSide, 0.0);
  const allMaterials = [backMatBack, backMatFront, frontMatBack, frontMatFront];

  const backGroup = new THREE.Group();
  const frontGroup = new THREE.Group();

  function makeMesh(mat, order) {
    const mesh = new THREE.Mesh(ribbonGeom.geometry, mat);
    mesh.renderOrder = order;
    mesh.frustumCulled = false;
    return mesh;
  }

  backGroup.add(makeMesh(backMatBack, 0));
  backGroup.add(makeMesh(backMatFront, 1));
  frontGroup.add(makeMesh(frontMatBack, 0));
  frontGroup.add(makeMesh(frontMatFront, 1));

  backScene.add(backGroup);
  frontScene.add(frontGroup);

  let progress = 0;
  let idleEnabled = false;
  let idleTime = 0;
  let needsRender = true;
  let disposed = false;
  let tickerAttached = false;
  let textureResult = null;
  let lastTickTime = performance.now();

  const gsap = window.gsap;

  function renderFrame() {
    if (disposed) return;
    const headS = ribbonGeom.update({ progress, idleTime, idleEnabled });
    for (let i = 0; i < allMaterials.length; i++) {
      allMaterials[i].uniforms.uHeadS.value = headS;
    }
    backRenderer.render(backScene, camera);
    frontRenderer.render(frontScene, camera);
    needsRender = false;
  }

  function onTick() {
    if (disposed) return;
    const now = performance.now();
    const dt = Math.min(0.1, (now - lastTickTime) * 0.001);
    lastTickTime = now;

    if (idleEnabled) {
      idleTime += dt;
      needsRender = true;
    }

    if (needsRender) {
      renderFrame();
    }

    if (!idleEnabled && !needsRender) {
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

    const width = Math.max(1, parentRect.width);
    const height = Math.max(1, parentRect.height);
    const stageWidth = Math.max(1, stageRect.width);

    const isStrongDevice =
      (navigator.hardwareConcurrency || 4) >= 8 && (window.devicePixelRatio || 1) >= 2;
    const dprCap = isStrongDevice ? 2 : cfg.maxDpr;
    const dpr = Math.min(window.devicePixelRatio || 1, dprCap);

    backRenderer.setPixelRatio(dpr);
    frontRenderer.setPixelRatio(dpr);
    backRenderer.setSize(width, height, false);
    frontRenderer.setSize(width, height, false);

    // Camera distance so z=0 plane maps 1 world unit = 1 CSS px
    const halfFovRad = THREE.MathUtils.degToRad(cfg.fovDeg * 0.5);
    const dist = (height * 0.5) / Math.tan(halfFovRad);
    camera.aspect = width / height;
    camera.near = Math.max(10, dist * 0.05);
    camera.far = dist + 3000;
    camera.position.set(0, 0, dist);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();

    // Scale ribbon by stageWidth / 1000 and align to stage center
    const scale = stageWidth / 1000;
    const dx = stageRect.left + stageRect.width * 0.5 - (parentRect.left + width * 0.5);
    const dy = stageRect.top + stageRect.height * 0.5 - (parentRect.top + height * 0.5);

    backGroup.scale.setScalar(scale);
    frontGroup.scale.setScalar(scale);
    backGroup.position.set(dx, -dy, 0);
    frontGroup.position.set(dx, -dy, 0);

    requestRender();
  }

  const resizeObserver = new ResizeObserver(() => resize());
  resizeObserver.observe(parent);
  resizeObserver.observe(stage);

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

  // Load font & build CanvasTexture asynchronously
  const maxAniso = backRenderer.capabilities.getMaxAnisotropy();
  const textureReady = createRibbonTexture(cfg, maxAniso).then((res) => {
    if (disposed) {
      res.texture.dispose();
      return null;
    }
    textureResult = res;
    for (let i = 0; i < allMaterials.length; i++) {
      allMaterials[i].uniforms.uMap.value = res.texture;
      allMaterials[i].uniforms.uHasMap.value = 1;
    }
    requestRender();
    return res;
  });

  resize();

  return {
    backCanvas,
    frontCanvas,

    /**
     * Sets reveal progress in [0, 1] and schedules an on-demand render.
     * @param {number} p
     */
    setProgress(p) {
      progress = Math.min(Math.max(Number(p) || 0, 0), 1);
      requestRender();
    },

    /**
     * Enables or disables subtle idle sine motion.
     * @param {boolean} enabled
     */
    setIdle(enabled) {
      idleEnabled = Boolean(enabled);
      if (idleEnabled) {
        attachTicker();
      } else {
        requestRender();
      }
    },

    resize,

    /**
     * Releases all GPU/DOM resources and listeners.
     */
    dispose() {
      if (disposed) return;
      disposed = true;
      detachTicker();
      resizeObserver.disconnect();

      backCanvas.removeEventListener("webglcontextlost", handleContextLost);
      frontCanvas.removeEventListener("webglcontextlost", handleContextLost);
      backCanvas.removeEventListener("webglcontextrestored", handleContextRestored);
      frontCanvas.removeEventListener("webglcontextrestored", handleContextRestored);

      ribbonGeom.dispose();
      for (let i = 0; i < allMaterials.length; i++) {
        allMaterials[i].dispose();
      }
      if (textureResult && textureResult.texture) {
        textureResult.texture.dispose();
      }

      backRenderer.dispose();
      frontRenderer.dispose();
      backRenderer.forceContextLoss();
      frontRenderer.forceContextLoss();

      backCanvas.remove();
      frontCanvas.remove();
    },

    // Lab helpers (non-breaking additions for ribbon-lab.js)
    _textureReady: textureReady,
    _updateParams(partial) {
      Object.assign(cfg, partial);
      ribbonGeom.rebuild(cfg);
      applyGlow(cfg.glowEnabled);
      requestRender();
    },
    _setSeamDebug(enabled) {
      const mixVal = enabled ? 0.65 : 0.0;
      for (let i = 0; i < allMaterials.length; i++) {
        allMaterials[i].uniforms.uDebugMix.value = mixVal;
      }
      requestRender();
    },
  };
}
