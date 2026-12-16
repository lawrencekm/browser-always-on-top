# Changelog

## 1.1.2 (2026-12-16)

- Fixed the popup saying **ON** when the window wasn't on top. It now waits for Windows to confirm.
- Fixed windows not going on top while another app was in front, and on pages such as
  `chrome://extensions` and the new tab page.
- Much faster: once the helper has started, changes take effect almost immediately.
- The toolbar icon shows **…** while a change is on its way and **!** if it fails, even after the
  popup is closed.
- **Unpin all** only affects the browser you use it in.

## 1.1.1 (2026-12-15)

- Set up the helper by double-clicking `install.cmd`, and remove it with `uninstall.cmd`.
- Shorter, step-by-step instructions with screenshots.

## 1.1.0 (2026-12-15)

- The toolbar button opens a popup that says whether the window is pinned, with a switch to
  change it and an **Unpin all** button.
- The shortcut pins or unpins straight away and shows the popup briefly to confirm it.
- The shortcut is now **Alt+Shift+O**. Chrome and Edge reserve Alt+Shift+P, so it never worked.
- Problems with the helper are explained in the popup.

## 1.0.0 (2026-12-13)

First release.

- Pin or unpin the current browser window with the toolbar button or **Alt+Shift+P**.
- Each window is pinned separately, and the toolbar icon turns blue in pinned windows.
- **Unpin all browser windows** item on the toolbar button's right-click menu.
- The helper runs through PowerShell, so it works with Smart App Control on.
- `install.ps1` / `uninstall.ps1` for Chrome, Edge, Brave and Chromium.
