// The popup shows whether this window is pinned and lets you switch it.
// All the work happens in background.js, so it finishes even if the popup closes.
//
// https://github.com/lawrencekm/browser-always-on-top
// Copyright (c) 2026 Lawrence Njenga. MIT License.

const CONFIRM_MS = 1800; // how long the popup stays up after the keyboard shortcut

const $ = (id) => document.getElementById(id);
let target; // { tabId, windowId, title }
let latest = 0; // number of the newest request, so a slow older reply can't overwrite it

function show(on) {
  $('switch').setAttribute('aria-checked', String(on));
  $('state').textContent = on ? 'ON' : 'OFF';
  $('detail').textContent = on
    ? 'This window stays above your other apps.'
    : 'Other apps can cover this window.';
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
  const reply = await chrome.runtime.sendMessage({ type, ...target, ...extra });
  if (id !== latest) return;
  $('switch').removeAttribute('aria-busy');
  show(reply.on);
  showError(reply.ok ? null : reply);
}

$('switch').addEventListener('click', () => {
  const on = $('switch').getAttribute('aria-checked') !== 'true';
  show(on); // show it straight away; the reply corrects it if the helper fails
  $('switch').setAttribute('aria-busy', 'true');
  request('set', { on });
});

$('unpin-all').addEventListener('click', () => {
  show(false);
  request('unpin-all');
});

$('setup').addEventListener('click', async () => {
  await chrome.tabs.create({ url: chrome.runtime.getURL('help.html') });
  window.close();
});

async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  target = { tabId: tab.id, windowId: tab.windowId, title: tab.title || '' };

  const { on, confirming } = await chrome.runtime.sendMessage({ type: 'get', ...target });
  show(on);

  const command = (await chrome.commands.getAll()).find((c) => c.name === 'toggle-pin');
  $('shortcut').textContent = command?.shortcut || 'not set';

  if (confirming) {
    // Opened by the shortcut just to confirm the change: close again unless it's being used.
    const timer = setTimeout(() => window.close(), CONFIRM_MS);
    for (const event of ['pointerenter', 'keydown']) {
      document.documentElement.addEventListener(event, () => clearTimeout(timer), { once: true });
    }
  } else if (latest === 0) {
    request('check'); // another tool may have changed the window since we last looked
  }
}

init();
