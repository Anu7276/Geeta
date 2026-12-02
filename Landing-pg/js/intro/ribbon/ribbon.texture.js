import * as THREE from "three";

/**
 * Draws a symmetrical line-art lotus icon centered at (cx, cy) with given size.
 */
function drawLotusIcon(ctx, cx, cy, size, strokeStyle) {
  const s = size * 0.5;
  ctx.save();
  ctx.translate(cx, cy + s * 0.08);
  ctx.strokeStyle = strokeStyle;
  ctx.fillStyle = "rgba(255, 210, 31, 0.16)";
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
 * Builds a seamless repeating CanvasTexture tile:
 * [phrase ॥][gap][one lotus][gap] — single lotus between phrases at any scroll phase.
 */
export async function createRibbonTexture(config, maxAnisotropy = 8) {
  const {
    texWidth,
    texHeight,
    mantraText,
    fontFamily,
    fontWeight,
    fontSizePx,
    textColor = "#ffd21f",
  } = config;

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

  ctx.direction = "ltr";
  ctx.font = `${fontWeight} ${fontSizePx}px "${fontFamily}", serif`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";

  const metrics = ctx.measureText(mantraText);
  const textW = metrics.width;
  const lotusSize = Math.round(texHeight * 0.46);
  const gap = Math.max(36, (texWidth - textW - lotusSize) * 0.5);

  const startX = gap * 0.5;
  const lotusX = startX + textW + gap + lotusSize * 0.5;
  const centerY = texHeight * 0.53;

  ctx.save();
  // Soft orange outer glow
  ctx.shadowColor = "rgba(255, 130, 0, 0.78)";
  ctx.shadowBlur = 10;
  ctx.fillStyle = textColor;
  ctx.fillText(mantraText, startX, centerY);

  // 1px dark inner shadow/outline for contrast on bright rim, then crisp #ffd21f fill
  ctx.shadowBlur = 0;
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "rgba(40, 16, 0, 0.75)";
  ctx.strokeText(mantraText, startX, centerY);
  ctx.fillStyle = textColor;
  ctx.fillText(mantraText, startX, centerY);

  drawLotusIcon(ctx, lotusX, texHeight * 0.5, lotusSize, textColor);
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
