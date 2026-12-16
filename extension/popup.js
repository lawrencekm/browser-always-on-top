// The popup shows whether this window is pinned and lets you switch it.
// All the work happens in background.js, so it finishes even if the popup closes.
//
// https://github.com/lawrencekm/browser-always-on-top
// Copyright (c) 2026 Lawrence Njenga. MIT License.

const CONFIRM_MS = 1800; // how long the popup stays up after the keyboard shortcut

const $ = (id) => document.getElementById(id);
let latest = 0; // number of the newest request, so a slow older reply can't overwrite it

const target = chrome.tabs.query({ active: true, currentWindow: true })
  .then(([tab]) => ({ tabId: tab.id, windowId: tab.windowId, title: tab.title || '' }));

// on: true, false, or null when we couldn't find out
function show(on) {
  $('switch').setAttribute('aria-checked', String(!!on));
  $('switch').removeAttribute('aria-busy');
  $('state').textContent = on ? 'ON' : on === null ? 'Unknown' : 'OFF';
  $('detail').textContent = on
    ? 'This window stays above your other apps.'
    : on === null ? "Couldn't check this window." : 'Other apps can cover this window.';
}

// The switch only moves once Windows has confirmed the change.
function showWorking(text) {
  $('switch').setAttribute('aria-busy', 'true');
  $('state').textContent = text;
  $('detail').textContent = 'You can close this. It finishes by itself.';
  showError(null);
}

function showError(reply) {
  $('error').hidden = !reply;
  if (!reply) return;
  $('error-text').textContent = reply.unreachable
    ? `The Windows helper didn't respond. ${reply.error}`
    : reply.error;
  $('setup').hidden = !reply.unreachable;
}

async function request(type, extra = {}) {
  const id = ++latest;
  const reply = await chrome.runtime.sendMessage({ type, ...(await target), ...extra });
  if (id !== latest) return;
  show(!reply.ok && reply.on ? null : reply.on);
  showError(reply.ok ? null : reply);
}

$('switch').addEventListener('click', () => {
  if ($('switch').hasAttribute('aria-busy')) return;
  const on = $('switch').getAttribute('aria-checked') !== 'true';
  showWorking(on ? 'Turning on…' : 'Turning off…');
  request('set', { on });
});

$('unpin-all').addEventListener('click', () => {
  showWorking('Unpinning…');
  request('unpin-all');
});

$('setup').addEventListener('click', async () => {
  await chrome.tabs.create({ url: chrome.runtime.getURL('help.html') });
  window.close();
});

async function init() {
  const { on, confirming } = await chrome.runtime.sendMessage({ type: 'get', ...(await target) });
  if (latest === 0) show(on); // unless the switch was already clicked

  const command = (await chrome.commands.getAll()).find((c) => c.name === 'toggle-pin');
  $('shortcut').textContent = command?.shortcut || 'not set';

  if (confirming) {
    // Opened by the shortcut just to confirm the change: close again unless it's being used.
    const timer = setTimeout(() => window.close(), CONFIRM_MS);
    for (const event of ['pointerenter', 'keydown']) {
      document.documentElement.addEventListener(event, () => clearTimeout(timer), { once: true });
    }
  } else if (latest === 0) {
    $('detail').textContent = 'Checking…'; // something else may have changed the window
    request('check'); // this also starts the helper, so a click is quick
  }
}

init();
