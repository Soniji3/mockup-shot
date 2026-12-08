// Service worker: runs captures, stitches/crops images, stores the result, opens the preview.
import { kvGet, kvSet } from './lib/db.js';
import { cropBlob, Stitcher } from './lib/imaging.js';

const PREVIEW_PATH = 'preview/preview.html';
const MAX_CSS_HEIGHT = 40000; // full-page captures stop here (very long / infinite pages)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let busy = false;
let lastShotAt = 0;

/* ------------------------------------------------------------------ messages */

const HANDLERS = {
  // From the popup: { mode: 'visible' | 'area' | 'full', tabId }
  async 'start-capture'({ mode, tabId }) {
    const tab = await chrome.tabs.get(tabId);
    return startCapture(tab, mode);
  },

  // From content/selector.js after the user finishes dragging.
  async 'area-selected'({ rect, vw }, sender) {
    if (busy) return { ok: false };
    busy = true;
    try {
      const tab = await chrome.tabs.get(sender.tab.id);
      const full = await captureTab(tab.windowId);
      const cropped = await cropBlob(full, rect, vw);
      await finishCapture(tab, 'area', cropped);
    } finally {
      busy = false;
    }
    return { ok: true };
  },

  // From the preview page: go back to the source tab and capture again.
  async recapture() {
    const rec = await kvGet('latest');
    if (!rec) throw new Error('Nothing to re-capture yet.');
    let tab;
    try {
      tab = await chrome.tabs.get(rec.tabId);
    } catch {
      throw new Error('The original tab was closed. Open the page and use the extension icon again.');
    }
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
    await sleep(400);
    tab = await chrome.tabs.get(tab.id);
    return startCapture(tab, rec.mode);
  }
};

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const handler = msg && HANDLERS[msg.type];
  if (!handler) return false;
  handler(msg, sender).then(
    (res) => sendResponse(res ?? { ok: true }),
    (err) => {
      const message = friendlyError(err);
      sendResponse({ ok: false, error: message });
      if (msg.type === 'area-selected') flashError(message); // nobody is listening on the page
    }
  );
  return true; // async response
});

/* ------------------------------------------------------------------ capture flow */

async function startCapture(tab, mode) {
  assertCapturable(tab);
  if (busy) throw new Error('A capture is already running.');

  if (mode === 'area') {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content/selector.js'] });
    return { ok: true, pending: true }; // finishes in 'area-selected'
  }

  busy = true;
  try {
    const blob = mode === 'full' ? await captureFullPage(tab) : await captureTab(tab.windowId);
    await finishCapture(tab, mode, blob);
  } finally {
    busy = false;
  }
  return { ok: true };
}

function assertCapturable(tab) {
  const url = tab.url || '';
  if (!/^(https?|file|ftp):/i.test(url)) {
    throw new Error(
      "Chrome doesn't let extensions capture this page (chrome:// pages, the Web Store and new-tab pages are blocked). Open a regular website and try again."
    );
  }
}

/** One viewport screenshot as a PNG blob. Chrome allows ~2 captures per second. */
async function captureTab(windowId) {
  for (let attempt = 0; ; attempt++) {
    const wait = 600 - (Date.now() - lastShotAt);
    if (wait > 0) await sleep(wait);
    lastShotAt = Date.now();
    try {
      const dataUrl = await chrome.tabs.captureVisibleTab(windowId, { format: 'png' });
      return await (await fetch(dataUrl)).blob();
    } catch (err) {
      if (attempt < 2 && /quota|MAX_CAPTURE/i.test(String(err && err.message))) continue;
      throw err;
    }
  }
}

async function finishCapture(tab, mode, blob) {
  const bmp = await createImageBitmap(blob);
  const record = {
    blob,
    width: bmp.width,
    height: bmp.height,
    mode,
    tabId: tab.id,
    windowId: tab.windowId,
    url: tab.url || '',
    title: tab.title || '',
    createdAt: Date.now()
  };
  bmp.close();
  await kvSet('latest', record);
  await openPreview(tab);
}

async function openPreview(sourceTab) {
  const url = chrome.runtime.getURL(PREVIEW_PATH);
  const tabs = await chrome.tabs.query({});
  const existing = tabs.find((t) => (t.url || t.pendingUrl || '').startsWith(url));
  if (existing) {
    await chrome.tabs.update(existing.id, { active: true });
    await chrome.windows.update(existing.windowId, { focused: true });
    await chrome.tabs.reload(existing.id);
  } else {
    await chrome.tabs.create({ url, windowId: sourceTab.windowId, index: sourceTab.index + 1 });
  }
}

/* ------------------------------------------------------------------ full page */

async function run(tabId, func, args = []) {
  const [res] = await chrome.scripting.executeScript({ target: { tabId }, func, args });
  return res && res.result;
}

function progress(text) {
  chrome.runtime.sendMessage({ type: 'progress', text }).catch(() => {});
}

async function captureFullPage(tab) {
  const tabId = tab.id;
  const info = await run(tabId, pagePrepare);
  if (!info) throw new Error('Could not read the page. Reload it and try again.');

  const total = Math.min(info.total, MAX_CSS_HEIGHT);
  const positions = [];
  for (let y = 0; y < total; y += info.vh) positions.push(y);
  if (positions.length > 1) positions[positions.length - 1] = Math.max(0, total - info.vh);

  const stitcher = new Stitcher(info.vw, total);
  try {
    let prevY = -1;
    for (let i = 0; i < positions.length; i++) {
      const y = await run(tabId, pageScrollTo, [positions[i]]);
      if (y === prevY) continue; // reached the real bottom
      prevY = y;
      progress(`Capturing part ${i + 1} of ${positions.length}…`);
      await sleep(250); // let lazy content / sticky headers settle
      const blob = await captureTab(tab.windowId);
      await stitcher.add(blob, y);
      if (i === 0) await run(tabId, pageHideFixed); // keep headers/banners from repeating in every tile
    }
    progress('Stitching…');
    return await stitcher.finish();
  } finally {
    await run(tabId, pageRestore).catch(() => {});
  }
}

// ---- The functions below are injected into the page: they must be fully self-contained.

function pagePrepare() {
  const de = document.documentElement;
  window.__mm = {
    x: window.scrollX,
    y: window.scrollY,
    behavior: de.style.scrollBehavior,
    hidden: []
  };
  de.style.scrollBehavior = 'auto';
  const style = document.createElement('style');
  style.id = '__mm_style';
  style.textContent = 'html{scrollbar-width:none!important}::-webkit-scrollbar{display:none!important}';
  de.appendChild(style);
  window.scrollTo(0, 0);
  const body = document.body;
  return {
    total: Math.max(de.scrollHeight, body ? body.scrollHeight : 0),
    vh: window.innerHeight,
    vw: window.innerWidth
  };
}

function pageScrollTo(y) {
  window.scrollTo(0, y);
  return Math.round(window.scrollY);
}

function pageHideFixed() {
  const st = window.__mm;
  if (!st) return;
  for (const el of document.querySelectorAll('body *')) {
    const pos = getComputedStyle(el).position;
    if (pos === 'fixed' || pos === 'sticky') {
      st.hidden.push([el, el.style.getPropertyValue('visibility'), el.style.getPropertyPriority('visibility')]);
      el.style.setProperty('visibility', 'hidden', 'important');
    }
  }
}

function pageRestore() {
  const st = window.__mm;
  if (!st) return;
  for (const [el, value, prio] of st.hidden) {
    if (value) el.style.setProperty('visibility', value, prio);
    else el.style.removeProperty('visibility');
  }
  const style = document.getElementById('__mm_style');
  if (style) style.remove();
  document.documentElement.style.scrollBehavior = st.behavior;
  window.scrollTo(st.x, st.y);
  delete window.__mm;
}

/* ------------------------------------------------------------------ errors */

function friendlyError(err) {
  const msg = String((err && err.message) || err);
  if (/activeTab|<all_urls>|cannot access|permission/i.test(msg)) {
    return 'Chrome has not given the extension access to this tab. Click the extension icon on the page you want to capture.';
  }
  return msg;
}

function flashError(message) {
  chrome.action.setBadgeBackgroundColor({ color: '#c0392b' });
  chrome.action.setBadgeText({ text: '!' });
  chrome.action.setTitle({ title: `Capture failed: ${message}` });
  setTimeout(() => {
    chrome.action.setBadgeText({ text: '' });
    chrome.action.setTitle({ title: 'Capture into mockup (Alt+Shift+S)' });
  }, 6000);
}
