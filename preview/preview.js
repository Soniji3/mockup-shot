import { getSettings, saveSettings } from '../lib/settings.js';
import { kvGet } from '../lib/db.js';
import { loadTemplate, compose, titleFor, canvasToBlob } from '../lib/compose.js';

const $ = (s) => document.querySelector(s);
const canvas = $('#canvas');
const toastEl = $('#toast');

let settings, record, shot, tpl;
let renderTimer, toastTimer;

function toast(text, isError = false) {
  toastEl.textContent = text;
  toastEl.classList.toggle('error', isError);
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), isError ? 5000 : 2200);
}

function syncControls() {
  $('#fitMode').value = settings.fitMode;
  $('#scale').value = String(settings.scale);
  $('#format').value = settings.format;
  $('#download').textContent = `Download ${settings.format.toUpperCase()}`;
}

function render() {
  if (!record) return;
  const { width, height } = compose(canvas, tpl, shot, {
    fit: settings.fitMode,
    align: settings.fillAlign,
    padding: settings.padding,
    scale: settings.scale,
    title: titleFor(record, settings.titleSource)
  });
  $('#meta').textContent = `${width} × ${height} px, ${settings.format.toUpperCase()}`;
}

function scheduleRender() {
  clearTimeout(renderTimer);
  renderTimer = setTimeout(render, 60);
}

async function init() {
  settings = await getSettings();
  syncControls();
  record = await kvGet('latest');
  if (!record) {
    $('#empty').hidden = false;
    ['#recapture', '#copy', '#download'].forEach((s) => ($(s).disabled = true));
    return;
  }
  [shot, tpl] = await Promise.all([createImageBitmap(record.blob), loadTemplate(settings)]);
  canvas.hidden = false;
  render();
}

/* ---- controls ---- */
const bind = (sel, key, cast) =>
  $(sel).addEventListener('change', async (e) => {
    settings = await saveSettings({ [key]: cast(e.target.value) });
    syncControls();
    scheduleRender();
  });
bind('#fitMode', 'fitMode', String);
bind('#scale', 'scale', Number);
bind('#format', 'format', String);

/* ---- actions ---- */
function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

$('#download').addEventListener('click', async () => {
  try {
    const blob = await canvasToBlob(canvas, settings.format, settings.jpgQuality);
    const url = URL.createObjectURL(blob);
    let host = 'page';
    try { host = new URL(record.url).hostname.replace(/[^a-z0-9.-]/gi, '') || 'page'; } catch {}
    await chrome.downloads.download({ url, filename: `mockup-${host}-${stamp()}.${settings.format}` });
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    toast('Download started');
  } catch (err) {
    toast(`Download failed: ${err.message}`, true);
  }
});

$('#copy').addEventListener('click', async () => {
  try {
    const blob = await canvasToBlob(canvas, 'png'); // the clipboard only accepts PNG
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    toast('Copied to clipboard');
  } catch (err) {
    toast(`Copy failed: ${err.message}`, true);
  }
});

$('#recapture').addEventListener('click', async () => {
  const btn = $('#recapture');
  btn.disabled = true;
  toast('Going back to the original tab…');
  try {
    const res = await chrome.runtime.sendMessage({ type: 'recapture' });
    if (!res || !res.ok) throw new Error((res && res.error) || 'Re-capture failed.');
    if (res.pending) toast('Drag a new area on the original tab.');
    // Otherwise the service worker reloads this tab with the new capture.
  } catch (err) {
    toast(err.message, true);
  } finally {
    btn.disabled = false;
  }
});

init().catch((err) => toast(`Could not load the capture: ${err.message}`, true));
