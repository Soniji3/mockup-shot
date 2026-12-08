// Draws a screenshot into the template. Runs on extension pages (needs a real <canvas>).
import { TEMPLATE_CONFIG } from '../config.js';
import { kvGet } from './db.js';

const MAX_SIDE = 16384;

/** Layout described by config.js, converted to percentages for a template of w × h. */
export function configLayout(w, h) {
  const c = TEMPLATE_CONFIG;
  let area;
  if (c.contentAreaPx) {
    const p = c.contentAreaPx;
    area = {
      left: (p.x / w) * 100,
      top: (p.y / h) * 100,
      right: ((p.x + p.width) / w) * 100,
      bottom: ((p.y + p.height) / h) * 100
    };
  } else {
    area = { ...c.contentArea };
  }
  return { area, cornerRadiusPct: c.bottomCornerRadius, titleYPct: c.titleText.y };
}

/** Loads the active template bitmap and its layout. */
export async function loadTemplate(settings) {
  let blob = null;
  if (settings.templateMode === 'custom') blob = await kvGet('customTemplate');
  const mode = blob ? 'custom' : 'bundled';
  if (!blob) {
    const res = await fetch(chrome.runtime.getURL(TEMPLATE_CONFIG.src));
    blob = await res.blob();
  }
  const bitmap = await createImageBitmap(blob);
  const layout = (settings.layout && settings.layout[mode]) || configLayout(bitmap.width, bitmap.height);
  return { bitmap, width: bitmap.width, height: bitmap.height, layout, mode };
}

/** Text for the title bar, based on the "Title text" setting. */
export function titleFor(record, source) {
  if (!record || source === 'none') return '';
  if (source === 'title') return record.title || '';
  const url = record.url || '';
  if (source === 'host') {
    try { return new URL(url).hostname; } catch { return ''; }
  }
  return url.replace(/^https?:\/\//, '').replace(/\/$/, '');
}

function bottomRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.closePath();
}

function ellipsize(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let lo = 0, hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(text.slice(0, mid) + '…').width <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return text.slice(0, lo) + '…';
}

/**
 * opts: { fit: 'contain'|'fill', align: 'center'|'top', padding, scale, title }
 * Returns the output size in pixels.
 */
export function compose(canvas, tpl, shot, opts) {
  let S = Math.max(0.25, Number(opts.scale) || 1);
  S = Math.min(S, MAX_SIDE / tpl.width, MAX_SIDE / tpl.height);
  const W = Math.round(tpl.width * S);
  const H = Math.round(tpl.height * S);
  canvas.width = W;
  canvas.height = H;

  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  // 1. template as the base layer
  ctx.drawImage(tpl.bitmap, 0, 0, W, H);

  // 2. content area (+ padding)
  const { area } = tpl.layout;
  const pad = (Number(opts.padding) || 0) * S;
  const ax = (area.left / 100) * W + pad;
  const ay = (area.top / 100) * H + pad;
  const aw = ((area.right - area.left) / 100) * W - pad * 2;
  const ah = ((area.bottom - area.top) / 100) * H - pad * 2;
  if (aw < 2 || ah < 2) return { width: W, height: H };

  // 3. scale the screenshot, keeping its aspect ratio
  const iw = shot.width, ih = shot.height;
  const fill = opts.fit === 'fill';
  const s = fill ? Math.max(aw / iw, ah / ih) : Math.min(aw / iw, ah / ih);
  const dw = iw * s, dh = ih * s;
  const dx = ax + (aw - dw) / 2;
  const dy = fill && opts.align === 'top' ? ay : ay + (ah - dh) / 2;

  // Visible region: the image itself in Contain mode, the whole area in Fill mode.
  const clip = fill
    ? { x: ax, y: ay, w: aw, h: ah }
    : { x: dx, y: dy, w: dw, h: dh };
  const r = Math.min((tpl.layout.cornerRadiusPct / 100) * W, clip.w / 2, clip.h / 2);

  ctx.save();
  bottomRoundedRect(ctx, clip.x, clip.y, clip.w, clip.h, Math.max(0, r));
  ctx.clip();
  ctx.drawImage(shot, dx, dy, dw, dh);
  ctx.restore();

  // 4. optional title-bar text
  if (opts.title) {
    const t = TEMPLATE_CONFIG.titleText;
    const px = (t.fontSize / 100) * W;
    ctx.font = `500 ${px}px -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif`;
    ctx.fillStyle = t.color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const text = ellipsize(ctx, opts.title, (t.maxWidth / 100) * W);
    const cx = ((area.left + area.right) / 2 / 100) * W;
    ctx.fillText(text, cx, (tpl.layout.titleYPct / 100) * H);
  }

  return { width: W, height: H };
}

export function canvasToBlob(canvas, format, quality = 0.92) {
  const type = format === 'jpg' ? 'image/jpeg' : 'image/png';
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode the image.'))), type, quality)
  );
}
