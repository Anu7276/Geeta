import * as THREE from "three";

/**
 * Draws a symmetrical line-art lotus icon centered at (cx, cy) with given size.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} cx
 * @param {number} cy
 * @param {number} size - Approximate overall height/width in px.
 * @param {CanvasGradient|string} strokeStyle
 */
function drawLotusIcon(ctx, cx, cy, size, strokeStyle) {
  const s = size * 0.5;
  ctx.save();
  ctx.translate(cx, cy + s * 0.08);
  ctx.strokeStyle = strokeStyle;
  ctx.fillStyle = "rgba(245, 198, 106, 0.12)";
  ctx.lineWidth = Math.max(2.5, size * 0.036);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  // Center petal
  ctx.beginPath();
  ctx.moveTo(0, s * 0.55);
  ctx.bezierCurveTo(-s * 0.34, s * 0.1, -s * 0.3, -s * 0.55, 0, -s * 0.92);
  ctx.bezierCurveTo(s * 0.3, -s * 0.55, s * 0.34, s * 0.1, 0, s * 0.55);
  ctx.fill();
  ctx.stroke();

  // Inner left & right petals
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(dir * s * 0.12, s * 0.52);
    ctx.bezierCurveTo(
      dir * s * 0.62, s * 0.25,
      dir * s * 0.68, -s * 0.35,
      dir * s * 0.42, -s * 0.72
    );
    ctx.bezierCurveTo(
      dir * s * 0.2, -s * 0.45,
      dir * s * 0.15, -s * 0.05,
      dir * s * 0.12, s * 0.52
    );
    ctx.fill();
    ctx.stroke();
  }

  // Outer left & right petals
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(dir * s * 0.22, s * 0.55);
    ctx.bezierCurveTo(
      dir * s * 0.85, s * 0.42,
      dir * s * 1.02, -s * 0.08,
      dir * s * 0.86, -s * 0.42
    );
    ctx.bezierCurveTo(
      dir * s * 0.56, -s * 0.25,
      dir * s * 0.42, s * 0.08,
      dir * s * 0.22, s * 0.55
    );
    ctx.fill();
    ctx.stroke();
  }

  // Subtle base arc / calyx
  ctx.beginPath();
  ctx.moveTo(-s * 0.52, s * 0.64);
  ctx.quadraticCurveTo(0, s * 0.8, s * 0.52, s * 0.64);
  ctx.stroke();

  ctx.restore();
}

/**
 * Loads the configured Devanagari font and builds a seamless repeating
 * CanvasTexture tile containing the mantra and a vector lotus icon.
 *
 * @param {Object} config - RIBBON_CONFIG object.
 * @param {number} [maxAnisotropy=8] - Renderer's capabilities.getMaxAnisotropy().
 * @returns {Promise<{ texture: THREE.CanvasTexture, canvas: HTMLCanvasElement }>}
 */
export async function createRibbonTexture(config, maxAnisotropy = 8) {
  const {
    texWidth,
    texHeight,
    mantraText,
    fontFamily,
    fontWeight,
    fontSizePx,
    textColorTop,
    textColorMid,
    textColorBot,
  } = config;

  // Ensure the @font-face is loaded before drawing onto the 2D canvas
  try {
    await document.fonts.load(`${fontWeight} ${fontSizePx}px "${fontFamily}"`, mantraText);
    await document.fonts.ready;
  } catch (err) {
    console.warn("Font load warning for ribbon texture:", err);
  }

  const canvas = document.createElement("canvas");
  canvas.width = texWidth;
  canvas.height = texHeight;

  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, texWidth, texHeight);

  // Explicit LTR, no letterSpacing so Devanagari matras & ligatures shape properly
  ctx.direction = "ltr";
  ctx.font = `${fontWeight} ${fontSizePx}px "${fontFamily}", serif`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";

  const metrics = ctx.measureText(mantraText);
  const textW = metrics.width;
  const lotusSize = Math.round(texHeight * 0.50);
  const gap = Math.max(32, (texWidth - textW - lotusSize) * 0.5);

  // Center the [mantra + gap + lotus] pattern seamlessly across the tile
  const startX = gap * 0.5;
  const centerY = texHeight * 0.53; // slight optical centering for Devanagari shirorekha

  const grad = ctx.createLinearGradient(0, texHeight * 0.2, 0, texHeight * 0.8);
  grad.addColorStop(0, textColorTop);
  grad.addColorStop(0.5, textColorMid);
  grad.addColorStop(1, textColorBot);

  // Soft warm glow behind text & lotus
  ctx.save();
  ctx.shadowColor = "rgba(255, 185, 70, 0.65)";
  ctx.shadowBlur = 10;
  ctx.fillStyle = grad;
  ctx.fillText(mantraText, startX, centerY);

  // Draw crisp pass on top
  ctx.shadowBlur = 0;
  ctx.fillText(mantraText, startX, centerY);

  const lotusX = startX + textW + gap;
  drawLotusIcon(ctx, lotusX, texHeight * 0.5, lotusSize, grad);
  ctx.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = Math.min(maxAnisotropy, 8);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;

  return { texture, canvas };
}
