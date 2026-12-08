const statusEl = document.getElementById('status');
const buttons = [...document.querySelectorAll('.opt')];

function setStatus(text, isError = false) {
  statusEl.textContent = text;
  statusEl.classList.toggle('error', isError);
}

async function start(mode) {
  buttons.forEach((b) => (b.disabled = true));
  setStatus(mode === 'area' ? 'Starting selection…' : 'Capturing…');
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab) throw new Error('No active tab found.');
    const res = await chrome.runtime.sendMessage({ type: 'start-capture', mode, tabId: tab.id });
    if (res && res.ok) {
      window.close();
    } else {
      throw new Error((res && res.error) || 'Capture failed.');
    }
  } catch (err) {
    setStatus(err.message || String(err), true);
    buttons.forEach((b) => (b.disabled = false));
  }
}

buttons.forEach((b) => b.addEventListener('click', () => start(b.dataset.mode)));

document.addEventListener('keydown', (e) => {
  const btn = buttons.find((b) => b.dataset.key === e.key);
  if (btn && !btn.disabled) start(btn.dataset.mode);
});

document.getElementById('settings').addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
  window.close();
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg && msg.type === 'progress') setStatus(msg.text);
});

buttons[0].focus();
