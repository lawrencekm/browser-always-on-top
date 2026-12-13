// Always On Top: toggles the browser window's "topmost" flag through a small
// native helper (host/AlwaysOnTopHost.bat). Extensions have no API for z-order,
// so the helper does the actual Win32 call.
//
// https://github.com/lawrencekm/browser-always-on-top
// Copyright (c) 2026 Lawrence Njenga. MIT License.

const HOST = 'com.alwaysontop.host';
const SHORTCUT = 'Alt+Shift+P';

// ---- State: which browser windows are pinned (cleared when the browser quits) ----

async function getPinned() {
  const { pinned = {} } = await chrome.storage.session.get('pinned');
  return pinned;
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
    await chrome.action.setTitle({
      tabId,
      title: on
        ? `Always on top: ON. Click to unpin this window (${SHORTCUT})`
        : `Always on top: off. Click to pin this window (${SHORTCUT})`,
    });
    await chrome.action.setBadgeText({ tabId, text: '' });
  } catch {
    // The tab closed in the meantime.
  }
}

async function paintWindow(windowId) {
  const on = !!(await getPinned())[windowId];
  const tabs = await chrome.tabs.query({ windowId });
  await Promise.all(tabs.map((t) => paintTab(t.id, on)));
}

async function paintTabInWindow(tabId, windowId) {
  const on = !!(await getPinned())[windowId];
  await paintTab(tabId, on);
}

// ---- Talking to the native helper ----

async function callHost(message) {
  try {
    const reply = await chrome.runtime.sendNativeMessage(HOST, message);
    return reply ?? { ok: false, error: 'The helper sent an empty reply.' };
  } catch (e) {
    return { ok: false, error: e.message, unreachable: true };
  }
}

async function showError(tab, reply) {
  await chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color: '#d93025' });
  await chrome.action.setBadgeText({ tabId: tab.id, text: '!' });
  await chrome.action.setTitle({ tabId: tab.id, title: `Always On Top: ${reply.error}` });
  if (reply.unreachable) {
    // Most likely the helper isn't installed yet: show the setup page.
    const url = chrome.runtime.getURL(`help.html?error=${encodeURIComponent(reply.error)}`);
    await chrome.tabs.create({ url, windowId: tab.windowId });
  }
}

// ---- Toolbar click / keyboard shortcut ----

chrome.action.onClicked.addListener(async (tab) => {
  // activeTab gives us this tab's title, which the helper uses to confirm it found the right window.
  const reply = await callHost({ action: 'toggle', title: tab.title || '' });
  if (!reply.ok) return showError(tab, reply);
  await setPinned(tab.windowId, reply.topmost);
  await paintWindow(tab.windowId);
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
  const reply = await callHost({ action: 'offall' });
  if (!reply.ok) return tab && showError(tab, reply);
  const windowIds = Object.keys(await getPinned()).map(Number);
  await chrome.storage.session.set({ pinned: {} });
  await Promise.all(windowIds.map((id) => paintWindow(id).catch(() => {})));
});

// ---- Keep icons right as tabs move around ----

chrome.tabs.onActivated.addListener(({ tabId, windowId }) => paintTabInWindow(tabId, windowId));
chrome.tabs.onCreated.addListener((tab) => paintTabInWindow(tab.id, tab.windowId));
chrome.tabs.onAttached.addListener((tabId, { newWindowId }) => paintTabInWindow(tabId, newWindowId));
chrome.windows.onRemoved.addListener((windowId) => setPinned(windowId, false));
