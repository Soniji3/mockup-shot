// Injected on demand by the service worker. Lets the user drag a rectangle, then reports
// it (in CSS pixels, relative to the viewport) back to the extension.
(() => {
  if (window.__mockupSelectorActive) return;
  window.__mockupSelectorActive = true;

  const host = document.createElement('div');
  host.style.cssText =
    'position:fixed;inset:0;z-index:2147483647;cursor:crosshair;user-select:none;-webkit-user-select:none;touch-action:none;';
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `
    <style>
      .dim { position:fixed; inset:0; background:rgba(0,0,0,.38); }
      .box { position:fixed; display:none; border:1.5px solid #fff; border-radius:2px;
             box-shadow:0 0 0 100vmax rgba(0,0,0,.45), 0 0 0 1px rgba(0,0,0,.35); }
      .size { position:fixed; display:none; padding:2px 7px; border-radius:4px; font:12px/1.5 system-ui,sans-serif;
              color:#fff; background:rgba(20,20,20,.85); pointer-events:none; white-space:nowrap; }
      .hint { position:fixed; top:14px; left:50%; transform:translateX(-50%); padding:7px 14px; border-radius:8px;
              font:13px/1.4 system-ui,sans-serif; color:#fff; background:rgba(20,20,20,.88); pointer-events:none; }
    </style>
    <div class="dim"></div>
    <div class="box"></div>
    <div class="size"></div>
    <div class="hint">Drag to select an area. Press Esc to cancel.</div>`;
  const dim = root.querySelector('.dim');
  const box = root.querySelector('.box');
  const size = root.querySelector('.size');
  document.documentElement.appendChild(host);

  let start = null;
  let rect = null;

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const point = (e) => ({ x: clamp(e.clientX, 0, innerWidth), y: clamp(e.clientY, 0, innerHeight) });

  function draw() {
    box.style.display = size.style.display = 'block';
    box.style.left = rect.x + 'px';
    box.style.top = rect.y + 'px';
    box.style.width = rect.w + 'px';
    box.style.height = rect.h + 'px';
    size.textContent = `${Math.round(rect.w)} × ${Math.round(rect.h)}`;
    size.style.left = rect.x + 'px';
    size.style.top = (rect.y > 28 ? rect.y - 26 : rect.y + rect.h + 6) + 'px';
  }

  function onDown(e) {
    if (e.button !== 0) return;
    start = point(e);
    rect = { x: start.x, y: start.y, w: 0, h: 0 };
    dim.style.background = 'transparent'; // the box's big shadow dims everything else
    host.setPointerCapture(e.pointerId);
    e.preventDefault();
  }

  function onMove(e) {
    if (!start) return;
    const p = point(e);
    rect = {
      x: Math.min(start.x, p.x),
      y: Math.min(start.y, p.y),
      w: Math.abs(p.x - start.x),
      h: Math.abs(p.y - start.y)
    };
    draw();
  }

  function onUp() {
    if (!start) return;
    start = null;
    if (rect.w < 8 || rect.h < 8) { // too small: let the user try again
      box.style.display = size.style.display = 'none';
      dim.style.background = '';
      return;
    }
    const finalRect = rect;
    cleanup();
    // Wait for the overlay to disappear from the next painted frame before the screenshot is taken.
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        setTimeout(() => {
          chrome.runtime.sendMessage({ type: 'area-selected', rect: finalRect, vw: window.innerWidth });
        }, 80)
      )
    );
  }

  function onKey(e) {
    if (e.key === 'Escape') {
      e.stopPropagation();
      cleanup();
    }
  }

  function cleanup() {
    window.removeEventListener('keydown', onKey, true);
    host.remove();
    window.__mockupSelectorActive = false;
  }

  host.addEventListener('pointerdown', onDown);
  host.addEventListener('pointermove', onMove);
  host.addEventListener('pointerup', onUp);
  window.addEventListener('keydown', onKey, true);
})();
