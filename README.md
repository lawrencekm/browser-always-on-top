<p align="center">
  <img src="extension/icons/on-128.png" width="96" alt="Always On Top icon">
</p>

<h1 align="center">Always On Top</h1>

<p align="center">
  Keep a browser window above all your other windows on Windows.<br>
  Flip the switch to pin it. Flip it back to unpin it.
</p>

---

Always On Top is a browser extension for Chrome, Edge and Brave on Windows. It keeps the
current browser window above every other app, so a reference page, a dashboard, a video call
or a live stream stays in view while you work somewhere else.

Browsers don't have this feature, and extensions aren't allowed to change a window's
stacking order on their own. Always On Top gets around that with a small Windows helper
that the extension talks to through the browser's native messaging. See
[How it works](#how-it-works).

## Features

- **A clear on/off switch.** Click the toolbar button to see whether the window is pinned, and
  flip the switch to change it.
- **One shortcut.** Press **Alt+Shift+O** to pin or unpin straight away. The popup appears for a
  moment to confirm it.
- **Per window.** Pin one window and leave the rest alone. The toolbar icon turns blue in
  pinned windows.
- **Unpin everything.** Click **Unpin all** in the popup, or right-click the toolbar button.
- **Works with Smart App Control.** The helper doesn't use an unsigned `.exe`, so it runs on
  Windows 11 PCs where Smart App Control is on.
- **No admin rights, no network, no tracking.** Everything stays on your machine.

## Requirements

- Windows 10 or 11
- Google Chrome, Microsoft Edge, Brave or Chromium
- Windows PowerShell 5.1 (built into Windows)

## Install

### 1. Get the files

Clone the repository:

```powershell
git clone https://github.com/lawrencekm/browser-always-on-top.git
```

Or download the ZIP from the [latest release](https://github.com/lawrencekm/browser-always-on-top/releases/latest)
and extract it.

Put the folder somewhere permanent, such as `Documents\browser-always-on-top`. The browser
runs the helper from this folder, so don't delete or move it after installing.

### 2. Register the helper

Open PowerShell in the folder and run:

```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

This registers the helper for Chrome, Edge, Brave and Chromium under your Windows user
account. It doesn't need admin rights and doesn't compile anything to disk.

### 3. Load the extension

1. Open `chrome://extensions` (or `edge://extensions`, `brave://extensions`).
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select the `extension` folder.
4. Pin **Always On Top** to the toolbar from the puzzle-piece menu.

The extension ID is always `pgckgmjonbmigdonpachhlpnmpcgmeko`. It's fixed by the `key`
in `manifest.json`, so the helper accepts it on every machine.

## Usage

| What | How |
| --- | --- |
| See whether this window is pinned | Click the toolbar button |
| Pin or unpin the current window | Flip the switch in the popup, or press **Alt+Shift+O** |
| Unpin every browser window | **Unpin all** in the popup, or right-click the toolbar button |
| Change the shortcut | `chrome://extensions/shortcuts` |

A blue icon means the window is pinned; grey means it isn't. Pinning lasts until you unpin
the window or close it.

## How it works

```
switch or shortcut ──► extension ──native messaging──► AlwaysOnTopHost.bat
                                                    └─► powershell.exe
                                                          └─► AlwaysOnTopHost.cs (compiled in memory)
                                                                └─► SetWindowPos(HWND_TOPMOST)
```

1. When you flip the switch, the extension sends `{ "action": "on", "title": "<tab title>" }`
   to the helper.
2. The helper finds the browser window that's in front, using the tab title to confirm it
   has the right one. It then sets or clears the window's always-on-top flag with the Win32
   `SetWindowPos` call, replies with the new state and exits.
3. The helper only touches windows that belong to a Chromium browser process (Chrome, Edge,
   Brave, Chromium, Vivaldi, Opera).

The helper is a PowerShell script rather than an `.exe` on purpose. Smart App Control, which
is on by default on many new Windows 11 PCs, blocks unsigned executables. `powershell.exe`
is signed by Microsoft, so the script runs anywhere. The trade-off is about 0.8 seconds per
click while PowerShell starts.

## Permissions

| Permission | Why it's needed |
| --- | --- |
| `nativeMessaging` | Talk to the helper that changes the window's stacking order |
| `activeTab` | Read the current tab's title when you open the popup or use the shortcut, to find the right window |
| `storage` | Remember which windows are pinned (cleared when the browser closes) |
| `contextMenus` | The **Unpin all browser windows** item when you right-click the toolbar button |

The extension makes no network requests and collects no data.

## Troubleshooting

**The popup says the helper didn't respond.** The browser can't reach the helper. Run
`install.ps1` again. If you moved the folder, run it from the new location.

**The button shows a red `!`.** The shortcut couldn't pin the window. Hover over the button to
see the error, then try again while the browser window is in front.

**Alt+Shift+O doesn't work.** Another app or extension may already use that shortcut. You
can set a different one at `chrome://extensions/shortcuts`.

**Downloaded from a ZIP and nothing happens.** Windows marks downloaded files as untrusted.
`install.ps1` unblocks the helper files. If you extracted the ZIP again later, run
`install.ps1` again.

## Uninstall

```powershell
powershell -ExecutionPolicy Bypass -File .\uninstall.ps1
```

Then remove the extension from the browser's extensions page and delete the folder.

## Project layout

```
extension/              Manifest V3 browser extension
  manifest.json
  background.js         shortcut, per-window state, talks to the helper
  popup.html, .css, .js the on/off switch
  help.html, help.js    setup page shown when the helper can't be reached
  icons/
host/
  AlwaysOnTopHost.bat   what the browser runs; starts PowerShell
  AlwaysOnTopHost.ps1   compiles AlwaysOnTopHost.cs in memory and runs it
  AlwaysOnTopHost.cs    finds the window and calls SetWindowPos
install.ps1             registers the helper for Chrome, Edge, Brave and Chromium
uninstall.ps1           removes the registration
```

## Contributing

Bug reports, ideas and pull requests are welcome. If something doesn't work on your setup,
[open an issue](https://github.com/lawrencekm/browser-always-on-top/issues) and include your
Windows version, your browser and the error shown on the toolbar button.

## License

[MIT](LICENSE) © 2026 Lawrence Njenga

---

Built and maintained by **Lawrence Njenga** ([@lawrencekm](https://github.com/lawrencekm)).
