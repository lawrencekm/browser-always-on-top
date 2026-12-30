# Contributing

Thanks for helping out. For anything bigger than a small fix, please open an issue first so we
can agree on the approach.

## Set up

There's nothing to build.

1. Clone the repository and double-click `install.cmd`.
2. On the extensions page, turn on **Developer mode**, click **Load unpacked** and choose `extension`.
3. After changing a file in `extension`, click the reload icon on the extension. Changes in `host`
   take effect straight away.

## Where things are

| Path | What it does |
| --- | --- |
| `extension/background.js` | Keeps track of pinned windows, handles the shortcut, talks to the helper |
| `extension/popup.*` | The on/off switch |
| `extension/help.*` | Setup page shown when the helper can't be reached |
| `host/AlwaysOnTopHost.bat` | What the browser starts; runs the PowerShell script |
| `host/AlwaysOnTopHost.ps1` | Compiles the C# file in memory and runs it |
| `host/AlwaysOnTopHost.cs` | Finds the window and calls `SetWindowPos` |
| `install.ps1`, `uninstall.ps1` | Add and remove the helper's registration for the current user |
| `test/` | Automated tests for `extension/background.js`; not part of the release ZIP |

The helper is a script rather than an `.exe` because Smart App Control in Windows 11 blocks
unsigned programs.

The `key` in `manifest.json` keeps the extension's ID the same on every computer
(`pgckgmjonbmigdonpachhlpnmpcgmeko`). The helper only accepts messages from that ID, so please
leave the key as it is.

## Running the tests

You need [Node.js](https://nodejs.org) 22 or newer and nothing else. From the repository's folder:

```
node --test
```

The tests run `extension/background.js` against a stand-in for the browser and the helper, so they
work on any system and don't touch your windows.

## Before you open a pull request

Run the tests.

With two browser windows open, check that pinning and unpinning work from both the popup and the
shortcut. Include the cases that are easy to miss:

- Click another app straight after flipping the switch. The window should still end up on top.
- Pin a window that's showing `chrome://extensions`, where the extension can't read the tab's title.

## Releasing

1. Raise `version` in `extension/manifest.json` and add a section to `CHANGELOG.md`.
2. Commit and push, then push a matching tag: `git tag v1.2.0` and `git push origin v1.2.0`.

GitHub builds the ZIP and publishes the release.
