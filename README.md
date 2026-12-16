# Always On Top

[![Latest release](https://img.shields.io/github/v/release/lawrencekm/browser-always-on-top?label=release)](https://github.com/lawrencekm/browser-always-on-top/releases/latest)
[![MIT license](https://img.shields.io/github/license/lawrencekm/browser-always-on-top)](LICENSE)

Keep a browser window above all your other windows. Handy for keeping a video call, a dashboard
or a reference page in view while you work in another app.

Works with Chrome, Edge and Brave on Windows 10 and 11.

![The popup with the switch off and on](docs/popup.png)

## Install

### 1. Download

1. Download **[browser-always-on-top.zip](https://github.com/lawrencekm/browser-always-on-top/releases/latest/download/browser-always-on-top.zip)**.
2. Right-click the ZIP and choose **Properties**. If there's an **Unblock** box at the bottom, tick it and click **OK**.
3. Right-click the ZIP again, choose **Extract All** and pick a folder you'll keep, such as Documents.

### 2. Set up the helper

Open the extracted folder and double-click **`install.cmd`**. When it says *The helper is
installed*, press any key to close it.

### 3. Add it to your browser

1. Open `chrome://extensions` (in Edge `edge://extensions`, in Brave `brave://extensions`).
2. Turn on **Developer mode**.
3. Click **Load unpacked** and choose the **`extension`** folder inside the folder you extracted.
4. Click the puzzle-piece icon in the toolbar and pin **Always On Top**.

![Where to find Developer mode and Load unpacked](docs/load-unpacked.png)

> [!IMPORTANT]
> Don't delete or move the extracted folder. Your browser uses it every time.

## Use

| To | Do this |
| --- | --- |
| Pin or unpin a window | Click the toolbar icon and flip the switch, or press **Alt+Shift+O** |
| Check whether a window is pinned | Look at the icon: blue is pinned, grey isn't |
| Unpin every window | Click the toolbar icon, then **Unpin all** |
| Change the shortcut | Open `chrome://extensions/shortcuts` |

Each window is pinned separately, and stays pinned until you unpin or close it.

## Update

1. Download the new ZIP and extract it into the same folder, replacing the old files.
2. On the extensions page, click the reload icon on **Always On Top**.

## Uninstall

1. Double-click **`uninstall.cmd`** in the folder.
2. On the extensions page, click **Remove** on **Always On Top**.
3. Delete the folder.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| The popup says the helper didn't respond | Double-click `install.cmd` again. You also need to do this if you move or rename the folder. |
| "Manifest file is missing or unreadable" | Choose the `extension` folder itself, not the folder around it. |
| Windows blocks `install.cmd` | Unblock the ZIP (step 1.2), then extract it again. |
| The shortcut does nothing | Another app or extension may use it. Set a different one at `chrome://extensions/shortcuts`. |
| The icon shows a red **!** | The change didn't go through. Hover over the icon to read why, then try again. |
| The first click takes a few seconds | The helper is starting. The icon shows **…** until it's done, and later clicks are quick. |

Still stuck? [Open an issue](https://github.com/lawrencekm/browser-always-on-top/issues/new/choose).

## How it works

Browsers don't let extensions put a window above other apps. So the extension asks a small
helper on your computer to do it, through the browser's
[native messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging).
The helper is a readable PowerShell script in the [`host`](host) folder. It starts when you open
the popup or use the shortcut, which takes a few seconds, and closes after two minutes without use.
The popup only says **ON** once Windows confirms that the window is on top.

## Privacy

Nothing leaves your computer: no network requests, no tracking. The extension asks for:

| Permission | Why |
| --- | --- |
| `nativeMessaging` | To talk to the helper |
| `activeTab` | To read the current tab's title, so the helper finds the right window |
| `storage` | To remember which windows are pinned until you close the browser |
| `contextMenus` | For **Unpin all browser windows** when you right-click the icon |

## Contributing

Bug reports and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) to get started
and the [changelog](CHANGELOG.md) for what's new.

## License

[MIT](LICENSE). Built and maintained by [Lawrence Njenga](https://github.com/lawrencekm).
