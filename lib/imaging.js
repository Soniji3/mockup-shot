// Image helpers that run in the service worker (OffscreenCanvas, no DOM).
const MAX_DIM = 16384;   // Chrome's practical canvas side limit
const MAX_AREA = 150e6;  // stay safely below the ~268M pixel area limit

/**
 * Crop a viewport screenshot to a rectangle given in CSS pixels.
 * The device-pixel ratio is derived from the bitmap itself
 * (bitmap width / viewport width), which also copes with browser zoom.
 */
export async function cropBlob(blob, rect, viewportWidth) {
  const bmp = await createImageBitmap(blob);
  const ratio = bmp.width / viewportWidth;
  const sx = Math.max(0, Math.round(rect.x * ratio));
  const sy = Math.max(0, Math.round(rect.y * ratio));
  const sw = Math.max(1, Math.min(bmp.width - sx, Math.round(rect.w * ratio)));
  const sh = Math.max(1, Math.min(bmp.height - sy, Math.round(rect.h * ratio)));
  const canvas = new OffscreenCanvas(sw, sh);
  canvas.getContext('2d').drawImage(bmp, sx, sy, sw, sh, 0, 0, sw, sh);
  bmp.close();
  return canvas.convertToBlob({ type: 'image/png' });
}

/**
 * Draws viewport-sized tiles onto one tall canvas as they arrive.
 * If the page is so tall that the canvas would exceed browser limits, the
 * whole thing is scaled down uniformly instead of being cut off.
 */
export class Stitcher {
  constructor(viewportWidth, totalCssHeight) {
    this.vw = viewportWidth;
    this.totalCss = totalCssHeight;
    this.bottomCss = 0;
    this.canvas = null;
  }

  async add(blob, yCss) {
    const bmp = await createImageBitmap(blob);
    if (!this.canvas) {
      this.ratio = bmp.width / this.vw;
      const fullW = bmp.width;
      const fullH = Math.max(1, Math.round(this.totalCss * this.ratio));
      this.scale = Math.min(1, MAX_DIM / fullW, MAX_DIM / fullH, Math.sqrt(MAX_AREA / (fullW * fullH)));
      this.canvas = new OffscreenCanvas(
        Math.max(1, Math.round(fullW * this.scale)),
        Math.max(1, Math.round(fullH * this.scale))
      );
      this.ctx = this.canvas.getContext('2d');
      this.ctx.imageSmoothingQuality = 'high';
    }
    const k = this.ratio * this.scale;
    this.ctx.drawImage(
      bmp,
      0,
      Math.round(yCss * k),
      Math.round(bmp.width * this.scale),
      Math.round(bmp.height * this.scale)
    );
    this.bottomCss = Math.max(this.bottomCss, yCss + bmp.height / this.ratio);
    bmp.close();
  }

  async finish() {
    const usedH = Math.round(this.bottomCss * this.ratio * this.scale);
    const h = Math.max(1, Math.min(this.canvas.height, usedH));
    let out = this.canvas;
    if (h < this.canvas.height) {
      out = new OffscreenCanvas(this.canvas.width, h);
      out.getContext('2d').drawImage(this.canvas, 0, 0);
    }
    return out.convertToBlob({ type: 'image/png' });
  }
}
