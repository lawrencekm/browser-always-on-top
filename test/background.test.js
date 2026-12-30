// Runs extension/background.js as it is, with stand-ins for the browser and the native helper.
// Run with: node --test

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const FILE = path.join(__dirname, '..', 'extension', 'background.js');
const SOURCE = fs.readFileSync(FILE, 'utf8');

const TAB = { id: 11, windowId: 1, title: 'Used from here' };
const OTHER_TAB = { id: 22, windowId: 2, title: 'Another window' };

// Lets everything that isn't waiting for the helper finish.
const settled = () => new Promise((resolve) => setImmediate(resolve));

// closedTabId: changing this tab's button fails, as it does in the browser once a tab is closed.
function load({ pinned = {}, closedTabId = null } = {}) {
  const buttons = {}; // { tabId: { text, title } }
  const icons = {}; // { tabId: path of the 16-pixel icon }
  const sent = []; // messages the helper received
  const session = { pinned };
  const events = {};
  const event = (name) => ({ addListener: (listener) => { events[name] = listener; } });
  const checkTab = (tabId) => {
    if (tabId === closedTabId || tabId === -1) throw new Error(`No tab with id: ${tabId}.`);
  };
  const setOnButton = (key) => async ({ tabId, [key]: value }) => {
    checkTab(tabId);
    (buttons[tabId] ??= { text: '', title: '' })[key] = value;
  };

  const chrome = {
    action: {
      setIcon: async ({ tabId, path: paths }) => {
        checkTab(tabId);
        icons[tabId] = paths[16];
      },
      setBadgeBackgroundColor: async ({ tabId }) => checkTab(tabId),
      setBadgeText: setOnButton('text'),
      setTitle: setOnButton('title'),
    },
    commands: { onCommand: event('command') },
    contextMenus: { create() {}, onClicked: event('menu') },
    runtime: {
      onInstalled: event('installed'),
      onMessage: event('message'),
      connectNative: () => ({
        onMessage: event('reply'),
        onDisconnect: event('disconnect'),
        postMessage: (message) => sent.push(message),
        disconnect() {},
      }),
    },
    storage: {
      session: {
        get: async () => structuredClone(session),
        set: async (values) => { Object.assign(session, structuredClone(values)); },
      },
    },
    tabs: {
      TAB_ID_NONE: -1,
      query: async ({ windowId }) => [TAB, OTHER_TAB].filter((t) => t.windowId === windowId),
      onActivated: event('activated'),
      onCreated: event('created'),
      onAttached: event('attached'),
    },
    windows: {
      get: async () => ({ left: 0, top: 0, width: 800, height: 600 }),
      onRemoved: event('removed'),
    },
  };

  // The timers never fire, so the helper's timeouts can't hold up the test run.
  vm.runInNewContext(SOURCE, { chrome, setTimeout() {}, clearTimeout() {} }, { filename: FILE });

  return {
    buttons,
    icons,
    sent,
    session,
    // What popup.js sends. Resolves to the reply the popup gets.
    popup: (type, extra = {}) => new Promise((resolve) => {
      const target = { tabId: TAB.id, windowId: TAB.windowId, title: TAB.title };
      events.message({ type, ...target, ...extra }, {}, resolve);
    }),
    menu: () => { events.menu({ menuItemId: 'unpin-all' }, TAB); },
    shortcut: () => { events.command('toggle-pin', TAB); },
    menuWithoutTab: () => { events.menu({ menuItemId: 'unpin-all' }, undefined); },
    helperCloses: async () => {
      events.disconnect();
      await settled();
    },
    helperReplies: async (reply) => {
      events.reply(reply);
      await settled();
    },
  };
}

for (const from of ['popup', 'menu']) {
  test(`Unpin all from the ${from} shows "…", then clears it when no window was pinned`, async () => {
    const browser = load();
    browser[from]('unpin-all');
    await settled();
    assert.deepEqual(browser.sent.map((m) => m.action), ['offall']);
    assert.equal(browser.buttons[TAB.id]?.text, '…');

    await browser.helperReplies({ ok: true });
    assert.deepEqual(browser.buttons, { [TAB.id]: { text: '', title: 'Always on top: OFF' } });
  });

  test(`Unpin all from the ${from} shows "…", then "!" and the reason when it fails`, async () => {
    const browser = load();
    browser[from]('unpin-all');
    await settled();
    assert.equal(browser.buttons[TAB.id]?.text, '…');

    await browser.helperReplies({ ok: false, error: 'Access denied.' });
    assert.deepEqual(browser.buttons, {
      [TAB.id]: { text: '!', title: 'Always On Top: Access denied.' },
    });
  });
}

test('Unpin all keeps showing "…" when the check before it finishes', async () => {
  const browser = load();
  browser.popup('check'); // the popup does this when it opens
  await settled();
  const reply = browser.popup('unpin-all');
  await settled();
  assert.deepEqual(browser.sent.map((m) => m.action), ['status']);
  assert.equal(browser.buttons[TAB.id]?.text, '…');

  await browser.helperReplies({ ok: true, topmost: true, sure: true, hwnd: 7 });
  assert.deepEqual(browser.sent.map((m) => m.action), ['status', 'offall']);
  assert.equal(browser.buttons[TAB.id].text, '…');

  await browser.helperReplies({ ok: true });
  assert.equal(browser.buttons[TAB.id].text, '');
  assert.deepEqual({ ...(await reply) }, { ok: true, on: false });
});

test('Unpin all turns off the button of every pinned window', async () => {
  const browser = load({ pinned: { [TAB.windowId]: true, [OTHER_TAB.windowId]: true } });
  browser.popup('unpin-all');
  await settled();
  assert.equal(browser.buttons[OTHER_TAB.id], undefined); // "…" only where it was used

  await browser.helperReplies({ ok: true });
  const off = { text: '', title: 'Always on top: OFF' };
  assert.deepEqual(browser.buttons, { [TAB.id]: off, [OTHER_TAB.id]: off });
  assert.deepEqual(browser.icons, {
    [TAB.id]: 'icons/off-16.png',
    [OTHER_TAB.id]: 'icons/off-16.png',
  });
  assert.deepEqual(browser.session.pinned, {});
});

test('Unpin all keeps the windows pinned and shows "!" when the helper closes', async () => {
  const browser = load({ pinned: { [TAB.windowId]: true } });
  const reply = browser.popup('unpin-all');
  await settled();
  await browser.helperCloses();
  assert.deepEqual(browser.buttons, {
    [TAB.id]: { text: '!', title: 'Always On Top: The helper closed.' },
  });
  assert.deepEqual(browser.session.pinned, { [TAB.windowId]: true });
  assert.equal((await reply).on, true);
});

test('Unpin all still works when its tab has closed or there is no tab', async () => {
  for (const [from, options] of [['popup', { closedTabId: TAB.id }], ['menuWithoutTab', {}]]) {
    const browser = load({ ...options, pinned: { [OTHER_TAB.windowId]: true } });
    browser[from]('unpin-all');
    await settled();
    assert.deepEqual(browser.sent.map((m) => m.action), ['offall']);

    await browser.helperReplies({ ok: true });
    assert.deepEqual(browser.session.pinned, {});
    assert.deepEqual(browser.buttons, {
      [OTHER_TAB.id]: { text: '', title: 'Always on top: OFF' },
    });
  }
});

for (const [name, change] of [
  ['the switch', (browser) => browser.popup('set', { on: true })],
  ['the shortcut', (browser) => browser.shortcut()],
]) {
  test(`A change from ${name} keeps showing "…" when Unpin all before it finishes`, async () => {
    const browser = load();
    browser.menu();
    await settled();
    change(browser);
    await settled();
    assert.deepEqual(browser.sent.map((m) => m.action), ['offall']);

    await browser.helperReplies({ ok: true });
    assert.equal(browser.sent.length, 2);
    assert.equal(browser.buttons[TAB.id].text, '…');

    await browser.helperReplies({ ok: true, topmost: true, sure: true, hwnd: 7 });
    assert.deepEqual(browser.buttons[TAB.id], { text: '', title: 'Always on top: ON' });
  });
}

test('Checking a window does not show "…"', async () => {
  const browser = load();
  browser.popup('check');
  await settled();
  assert.deepEqual(browser.buttons, {});
});
