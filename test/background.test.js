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

function load() {
  const buttons = {}; // { tabId: { text, title } }
  const sent = []; // messages the helper received
  const session = {};
  const events = {};
  const event = (name) => ({ addListener: (listener) => { events[name] = listener; } });
  const setOnButton = (key) => async ({ tabId, [key]: value }) => {
    (buttons[tabId] ??= { text: '', title: '' })[key] = value;
  };

  const chrome = {
    action: {
      setIcon: async () => {},
      setBadgeBackgroundColor: async () => {},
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
    sent,
    // What popup.js sends. Resolves to the reply the popup gets.
    popup: (type) => new Promise((resolve) => {
      events.message({ type, tabId: TAB.id, windowId: TAB.windowId, title: TAB.title }, {}, resolve);
    }),
    menu: () => { events.menu({ menuItemId: 'unpin-all' }, TAB); },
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
