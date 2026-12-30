// Always On Top: sets the browser window's "topmost" flag through a small
// native helper (host/AlwaysOnTopHost.bat). Extensions have no API for z-order,
// so the helper does the actual Win32 call.
//
// https://github.com/lawrencekm/browser-always-on-top
// Copyright (c) 2026 Lawrence Njenga. MIT License.

const HOST = 'com.alwaysontop.host';

// ---- State (cleared when the browser quits) ----
// pinned:  { windowId: true } for windows that are on top
// handles: { windowId: hwnd } for windows the helper has already identified

async function getState() {
  const { pinned = {}, handles = {} } = await chrome.storage.session.get(['pinned', 'handles']);
  return { pinned, handles };
}

async function isPinned(windowId) {
  return !!(await getState()).pinned[windowId];
}

async function saveWindow(windowId, reply) {
  const { pinned, handles } = await getState();
  if (reply.topmost) pinned[windowId] = true;
  else delete pinned[windowId];
  if (reply.sure) handles[windowId] = reply.hwnd;
  await chrome.storage.session.set({ pinned, handles });
}

async function forgetWindow(windowId) {
  const { pinned, handles } = await getState();
  delete pinned[windowId];
  delete handles[windowId];
  await chrome.storage.session.set({ pinned, handles });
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
// The helper takes a few seconds to start, so it's kept running for a while between requests.

const IDLE_MS = 2 * 60 * 1000;
const TIMEOUT_MS = 30 * 1000;
let port = null;
let settle = null; // hands the reply to the request that's waiting for it
let timer;

function connect() {
  const p = chrome.runtime.connectNative(HOST);
  p.onMessage.addListener((reply) => settle?.(reply));
  p.onDisconnect.addListener(() => {
    const error = chrome.runtime.lastError?.message || 'The helper closed.';
    if (port !== p) return;
    port = null;
    settle?.({ ok: false, error, unreachable: true });
  });
  return p;
}

function disconnect() {
  port?.disconnect();
  port = null;
}

function sendToHost(message) {
  return new Promise((resolve) => {
    settle = (reply) => {
      settle = null;
      clearTimeout(timer);
      if (port) timer = setTimeout(disconnect, IDLE_MS);
      resolve(reply);
    };
    clearTimeout(timer);
    timer = setTimeout(() => {
      disconnect();
      settle?.({ ok: false, error: 'It took too long to answer.', unreachable: true });
    }, TIMEOUT_MS);
    port ??= connect();
    port.postMessage(message);
  });
}

// One request at a time, so each one sees the result of the one before.
let queue = Promise.resolve();
function inTurn(task) {
  const result = queue.then(task);
  queue = result.catch(() => {});
  return result;
}

// action: "on", "off", "toggle" or "status". The rest are clues that let the helper pick the
// right window: the tab's title (available through activeTab), where the window is, and the
// handles we already know.
function changeWindow(action, { tabId, windowId, title = '' }) {
  return inTurn(async () => {
    // Again: the request before this one may have cleared it.
    if (action !== 'status') await showWorkingOnButton(tabId);
    const { handles } = await getState();
    const { [windowId]: hwnd = 0, ...rest } = handles;
    const { left, top, width, height } = await chrome.windows.get(windowId).catch(() => ({}));
    const bounds = { left, top, width, height };
    const reply = await sendToHost({ action, title, bounds, hwnd, others: Object.values(rest) });
    if (reply.ok) {
      await saveWindow(windowId, reply);
      await paintWindow(windowId);
    }
    return { ...reply, on: await isPinned(windowId) };
  });
}

// tabId: the tab it was used from. Its button shows the progress and any error.
async function unpinAll(tabId) {
  await showWorkingOnButton(tabId);
  return inTurn(async () => {
    await showWorkingOnButton(tabId); // again: the request before this one may have cleared it
    const reply = await sendToHost({ action: 'offall' });
    if (reply.ok) {
      const windowIds = Object.keys((await getState()).pinned).map(Number);
      await chrome.storage.session.set({ pinned: {} });
      await Promise.all(windowIds.map((id) => paintWindow(id).catch(() => {})));
      await paintTab(tabId, false); // its window may not have been pinned
    } else {
      await showErrorOnButton(tabId, reply);
    }
    return reply;
  });
}

// The button shows "…" while a change is on its way, so it's visible without the popup.
async function showWorkingOnButton(tabId) {
  try {
    await chrome.action.setBadgeBackgroundColor({ tabId, color: '#5f6368' });
    await chrome.action.setBadgeText({ tabId, text: '…' });
  } catch {
    // The tab closed in the meantime.
  }
}

// The popup may be closed by the time something fails, so the button shows it too.
async function showErrorOnButton(tabId, reply) {
  try {
    await chrome.action.setBadgeBackgroundColor({ tabId, color: '#d93025' });
    await chrome.action.setBadgeText({ tabId, text: '!' });
    await chrome.action.setTitle({ tabId, title: `Always On Top: ${reply.error}` });
  } catch {
    // The tab closed in the meantime.
  }
}

async function openSetup(reply, windowId) {
  const url = chrome.runtime.getURL(`help.html?error=${encodeURIComponent(reply.error)}`);
  await chrome.tabs.create({ url, windowId });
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
    case 'set': {
      await showWorkingOnButton(message.tabId);
      const reply = await changeWindow(message.on ? 'on' : 'off', message);
      if (!reply.ok) await showErrorOnButton(message.tabId, reply);
      return reply;
    }
    case 'unpin-all': {
      const reply = await unpinAll(message.tabId);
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
  await showWorkingOnButton(tab.id);
  const reply = await changeWindow('toggle', {
    tabId: tab.id,
    windowId: tab.windowId,
    title: tab.title,
  });
  if (!reply.ok) {
    await showErrorOnButton(tab.id, reply);
    // Most likely the helper isn't set up yet.
    if (reply.unreachable) await openSetup(reply, tab.windowId);
    return;
  }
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

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== 'unpin-all') return;
  unpinAll(tab?.id ?? chrome.tabs.TAB_ID_NONE); // without a tab there's no button to update
});

// ---- Keep icons right as tabs move around ----

chrome.tabs.onActivated.addListener(({ tabId, windowId }) => paintTabInWindow(tabId, windowId));
chrome.tabs.onCreated.addListener((tab) => paintTabInWindow(tab.id, tab.windowId));
chrome.tabs.onAttached.addListener((tabId, { newWindowId }) => paintTabInWindow(tabId, newWindowId));
chrome.windows.onRemoved.addListener((windowId) => inTurn(() => forgetWindow(windowId)));
