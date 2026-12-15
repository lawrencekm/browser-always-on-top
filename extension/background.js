// Always On Top: sets the browser window's "topmost" flag through a small
// native helper (host/AlwaysOnTopHost.bat). Extensions have no API for z-order,
// so the helper does the actual Win32 call.
//
// https://github.com/lawrencekm/browser-always-on-top
// Copyright (c) 2026 Lawrence Njenga. MIT License.

const HOST = 'com.alwaysontop.host';

// ---- State: which browser windows are pinned (cleared when the browser quits) ----

async function getPinned() {
  const { pinned = {} } = await chrome.storage.session.get('pinned');
  return pinned;
}

async function isPinned(windowId) {
  return !!(await getPinned())[windowId];
}

async function setPinned(windowId, on) {
  const pinned = await getPinned();
  if (on) pinned[windowId] = true;
  else delete pinned[windowId];
  await chrome.storage.session.set({ pinned });
}

// ---- Toolbar icon (set per tab, so each window shows its own state) ----

function iconPaths(on) {
  const state = on ? 'on' : 'off';
  return { 16: `icons/${state}-16.png`, 32: `icons/${state}-32.png` };
}

async function paintTab(tabId, on) {
  try {
    await chrome.action.setIcon({ tabId, path: iconPaths(on) });
    await chrome.action.setTitle({ tabId, title: `Always on top: ${on ? 'ON' : 'OFF'}` });
    await chrome.action.setBadgeText({ tabId, text: '' });
  } catch {
    // The tab closed in the meantime.
  }
}

async function paintWindow(windowId) {
  const on = await isPinned(windowId);
  const tabs = await chrome.tabs.query({ windowId });
  await Promise.all(tabs.map((t) => paintTab(t.id, on)));
}

async function paintTabInWindow(tabId, windowId) {
  await paintTab(tabId, await isPinned(windowId));
}

// ---- Talking to the native helper ----

async function sendToHost(message) {
  try {
    const reply = await chrome.runtime.sendNativeMessage(HOST, message);
    return reply ?? { ok: false, error: 'The helper sent an empty reply.' };
  } catch (e) {
    return { ok: false, error: e.message, unreachable: true };
  }
}

// One request at a time, so a quick second click can't overtake the first.
let queue = Promise.resolve();
function callHost(message) {
  const reply = queue.then(() => sendToHost(message));
  queue = reply;
  return reply;
}

// action: "on", "off", "toggle" or "status". The tab title (available through activeTab)
// lets the helper confirm it found the right window.
async function changeWindow(action, { windowId, title = '' }) {
  const reply = await callHost({ action, title });
  if (reply.ok) {
    await setPinned(windowId, reply.topmost);
    await paintWindow(windowId);
  }
  return { ...reply, on: await isPinned(windowId) };
}

async function unpinAll() {
  const reply = await callHost({ action: 'offall' });
  if (reply.ok) {
    const windowIds = Object.keys(await getPinned()).map(Number);
    await chrome.storage.session.set({ pinned: {} });
    await Promise.all(windowIds.map((id) => paintWindow(id).catch(() => {})));
  }
  return reply;
}

// For errors that happen while the popup isn't open to show them.
async function showErrorOnButton(tab, reply) {
  await chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color: '#d93025' });
  await chrome.action.setBadgeText({ tabId: tab.id, text: '!' });
  await chrome.action.setTitle({ tabId: tab.id, title: `Always On Top: ${reply.error}` });
  if (reply.unreachable) {
    // Most likely the helper isn't installed yet: show the setup page.
    const url = chrome.runtime.getURL(`help.html?error=${encodeURIComponent(reply.error)}`);
    await chrome.tabs.create({ url, windowId: tab.windowId });
  }
}

// ---- Popup ----

let confirming = false; // true while the popup is being opened to confirm a shortcut press

async function handleMessage(message) {
  switch (message.type) {
    case 'get': {
      const reply = { on: await isPinned(message.windowId), confirming };
      confirming = false;
      return reply;
    }
    case 'check':
      return changeWindow('status', message);
    case 'set':
      return changeWindow(message.on ? 'on' : 'off', message);
    case 'unpin-all': {
      const reply = await unpinAll();
      return { ...reply, on: await isPinned(message.windowId) };
    }
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message).then(sendResponse);
  return true; // the reply comes later
});

// ---- Keyboard shortcut: toggle at once, then open the popup briefly to confirm ----

async function toggleFromShortcut(tab) {
  const reply = await changeWindow('toggle', tab);
  if (!reply.ok) return showErrorOnButton(tab, reply);
  try {
    confirming = true;
    await chrome.action.openPopup({ windowId: tab.windowId });
  } catch {
    // The window lost focus, or the browser is too old. The icon still shows the state.
    confirming = false;
  }
}

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'toggle-pin' && tab) toggleFromShortcut(tab);
});

// ---- Right-click menu on the toolbar button ----

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: 'unpin-all',
    title: 'Unpin all browser windows',
    contexts: ['action'],
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== 'unpin-all') return;
  const reply = await unpinAll();
  if (!reply.ok && tab) await showErrorOnButton(tab, reply);
});

// ---- Keep icons right as tabs move around ----

chrome.tabs.onActivated.addListener(({ tabId, windowId }) => paintTabInWindow(tabId, windowId));
chrome.tabs.onCreated.addListener((tab) => paintTabInWindow(tab.id, tab.windowId));
chrome.tabs.onAttached.addListener((tabId, { newWindowId }) => paintTabInWindow(tabId, newWindowId));
chrome.windows.onRemoved.addListener((windowId) => setPinned(windowId, false));
