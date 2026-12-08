import { getSettings, saveSettings } from '../lib/settings.js';
import { loadTemplate } from '../lib/compose.js';
import { kvSet } from '../lib/db.js';

const $ = (s) => document.querySelector(s);
let settings, tpl, cur; // cur = working copy of the active template's layout
let savedTimer, layoutTimer;

const round = (n) => Math.round(n * 100) / 100;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

async function persist(patch) {
  settings = await saveSettings(patch);
  const el = $('#saved');
  el.textContent = 'Saved';
  el.classList.add('on');
  clearTimeout(savedTimer);
  savedTimer = setTimeout(() => el.classList.remove('on'), 1400);
}

/* ------------------------------------------------------------ output settings */

const FIELDS = [
  ['fitMode', String], ['fillAlign', String], ['padding', Number], ['scale', Number],
  ['format', String], ['jpgQuality', Number], ['titleSource', String]
];

function updateVisibility() {
  $('#rowAlign').hidden = settings.fitMode !== 'fill';
  $('#rowQuality').hidden = settings.format !== 'jpg';
}

function bindFields() {
  for (const [key, cast] of FIELDS) {
    const el = $('#' + key);
    el.value = String(settings[key]);
    el.addEventListener('change', async () => {
      const v = cast(el.value);
      if (Number.isNaN(v)) return;
      await persist({ [key]: typeof v === 'number' ? Math.max(0, v) : v });
      updateVisibility();
    });
  }
  updateVisibility();
}

/* ------------------------------------------------------------ template editor */

async function refreshTemplate() {
  tpl = await loadTemplate(settings);
  if (settings.templateMode !== tpl.mode) await persist({ templateMode: tpl.mode });

  const canvas = $('#tplCanvas');
  canvas.width = tpl.width;
  canvas.height = tpl.height;
  canvas.getContext('2d').drawImage(tpl.bitmap, 0, 0);

  cur = structuredClone(tpl.layout);
  $('#tplInfo').textContent =
    tpl.mode === 'custom'
      ? `Using your uploaded template${settings.customName ? ` (${settings.customName})` : ''}, ${tpl.width} × ${tpl.height} px.`
      : `Using the bundled template (assets/template.png), ${tpl.width} × ${tpl.height} px. Default area values come from config.js.`;
  $('#useBundled').hidden = tpl.mode !== 'custom';
  writeInputs();
  positionBox();
}

function positionBox() {
  const a = cur.area;
  Object.assign($('#box').style, {
    left: a.left + '%', top: a.top + '%',
    width: a.right - a.left + '%', height: a.bottom - a.top + '%'
  });
}

function writeInputs() {
  for (const k of ['left', 'top', 'right', 'bottom']) $('#a-' + k).value = round(cur.area[k]);
  $('#radius').value = round(cur.cornerRadiusPct);
  $('#titleY').value = round(cur.titleYPct);
  const a = cur.area, w = tpl.width, h = tpl.height;
  $('#px').textContent =
    `Content area in template pixels: x ${Math.round(a.left / 100 * w)}, y ${Math.round(a.top / 100 * h)}, ` +
    `${Math.round((a.right - a.left) / 100 * w)} × ${Math.round((a.bottom - a.top) / 100 * h)} px.`;
}

function commitLayout() {
  writeInputs();
  positionBox();
  clearTimeout(layoutTimer);
  layoutTimer = setTimeout(() => persist({ layout: { ...settings.layout, [tpl.mode]: structuredClone(cur) } }), 250);
}

// numeric inputs
for (const k of ['left', 'top', 'right', 'bottom']) {
  $('#a-' + k).addEventListener('change', (e) => {
    const next = { ...cur.area, [k]: clamp(Number(e.target.value) || 0, 0, 100) };
    if (next.left < next.right && next.top < next.bottom) cur.area = next;
    commitLayout();
  });
}
$('#radius').addEventListener('change', (e) => { cur.cornerRadiusPct = clamp(Number(e.target.value) || 0, 0, 10); commitLayout(); });
$('#titleY').addEventListener('change', (e) => { cur.titleYPct = clamp(Number(e.target.value) || 0, 0, 100); commitLayout(); });

// drag-to-select
const stage = $('#stage');
const box = $('#box');
let drag = null;

function pointPct(e) {
  const r = $('#tplCanvas').getBoundingClientRect();
  return {
    x: clamp(((e.clientX - r.left) / r.width) * 100, 0, 100),
    y: clamp(((e.clientY - r.top) / r.height) * 100, 0, 100)
  };
}

stage.addEventListener('pointerdown', (e) => {
  const p = pointPct(e);
  const a = cur.area;
  const handle = e.target.dataset && e.target.dataset.h;
  if (handle) {
    const anchors = { nw: [a.right, a.bottom], ne: [a.left, a.bottom], sw: [a.right, a.top], se: [a.left, a.top] };
    drag = { type: 'anchor', ax: anchors[handle][0], ay: anchors[handle][1] };
  } else if (e.target === box) {
    drag = { type: 'move', sx: p.x, sy: p.y, start: { ...a } };
  } else {
    drag = { type: 'anchor', ax: p.x, ay: p.y };
  }
  stage.setPointerCapture(e.pointerId);
  e.preventDefault();
});

stage.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const p = pointPct(e);
  if (drag.type === 'anchor') {
    const next = {
      left: Math.min(drag.ax, p.x), right: Math.max(drag.ax, p.x),
      top: Math.min(drag.ay, p.y), bottom: Math.max(drag.ay, p.y)
    };
    if (next.right - next.left < 0.5 || next.bottom - next.top < 0.5) return;
    cur.area = next;
  } else {
    const s = drag.start;
    const dx = clamp(p.x - drag.sx, -s.left, 100 - s.right);
    const dy = clamp(p.y - drag.sy, -s.top, 100 - s.bottom);
    cur.area = { left: s.left + dx, right: s.right + dx, top: s.top + dy, bottom: s.bottom + dy };
  }
  writeInputs();
  positionBox();
});

const endDrag = () => {
  if (!drag) return;
  drag = null;
  for (const k of Object.keys(cur.area)) cur.area[k] = round(cur.area[k]);
  commitLayout();
};
stage.addEventListener('pointerup', endDrag);
stage.addEventListener('pointercancel', endDrag);

// template actions
$('#upload').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  $('#tplError').textContent = '';
  try {
    const test = await createImageBitmap(file); // throws if it isn't a readable image
    test.close();
    await kvSet('customTemplate', file);
    await persist({
      templateMode: 'custom',
      customName: file.name,
      layout: { ...settings.layout, custom: null } // start from the default area, then adjust
    });
    await refreshTemplate();
  } catch {
    $('#tplError').textContent = "That file couldn't be read as an image. Use a PNG, JPG or WebP file.";
  }
});

$('#useBundled').addEventListener('click', async () => {
  await persist({ templateMode: 'bundled' });
  await refreshTemplate();
});

$('#resetLayout').addEventListener('click', async () => {
  await persist({ layout: { ...settings.layout, [tpl.mode]: null } });
  await refreshTemplate();
});

(async function init() {
  settings = await getSettings();
  bindFields();
  await refreshTemplate();
})();
