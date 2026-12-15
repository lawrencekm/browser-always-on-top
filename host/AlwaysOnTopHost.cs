// Native messaging helper for the "Always On Top" browser extension.
//
// Browser extensions cannot change a window's z-order, so the extension asks this
// helper to do it. The browser runs AlwaysOnTopHost.bat once per request, which runs
// AlwaysOnTopHost.ps1, which compiles this file in memory with Add-Type and calls
// Main(). (It is not built into an .exe because Windows Smart App Control blocks
// unsigned executables; PowerShell itself is signed by Microsoft.)
//
// The browser sends one JSON message on stdin (4-byte little-endian length + UTF-8
// JSON) and reads one reply on stdout in the same format.
//
// Request:  { "action": "toggle" | "on" | "off" | "status" | "offall", "title": "<active tab title>" }
// Reply:    { "ok": true, "topmost": true, "hwnd": 1234, "window": "<window title>" }
//           { "ok": false, "error": "..." }
//
// https://github.com/lawrencekm/browser-always-on-top
// Copyright (c) 2026 Lawrence Njenga. MIT License.

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Web.Script.Serialization;

public static class AlwaysOnTopHost
{
    // Chromium-based browsers whose windows we are willing to pin.
    static readonly HashSet<string> BrowserProcesses = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
    {
        "chrome", "msedge", "brave", "chromium", "vivaldi", "opera"
    };

    public static int Main()
    {
        var json = new JavaScriptSerializer();
        try
        {
            string raw = ReadMessage();
            if (raw == null) return 1;

            var msg = json.Deserialize<Dictionary<string, object>>(raw);
            string action = Get(msg, "action").ToLowerInvariant();
            string hint = Get(msg, "title");

            if (action == "offall")
            {
                int count = 0;
                foreach (IntPtr w in BrowserWindows())
                    if (IsTopmost(w)) { SetTopmost(w, false); count++; }
                WriteMessage(json, new Dictionary<string, object> { { "ok", true }, { "unpinned", count } });
                return 0;
            }

            IntPtr target = FindTarget(hint);
            if (target == IntPtr.Zero)
            {
                WriteMessage(json, Error("Could not find the browser window. Click the button while the browser window is in front."));
                return 0;
            }

            bool current = IsTopmost(target);
            switch (action)
            {
                case "toggle": SetTopmost(target, !current); break;
                case "on": SetTopmost(target, true); break;
                case "off": SetTopmost(target, false); break;
                case "status": break;
                default:
                    WriteMessage(json, Error("Unknown action '" + action + "'."));
                    return 0;
            }

            WriteMessage(json, new Dictionary<string, object>
            {
                { "ok", true },
                { "topmost", IsTopmost(target) },
                { "hwnd", target.ToInt64() },
                { "window", WindowTitle(target) }
            });
            return 0;
        }
        catch (Exception e)
        {
            try { WriteMessage(json, Error(e.Message)); } catch { }
            return 1;
        }
    }

    // ---- Picking the window ------------------------------------------------------

    // The extension only calls us from its popup or keyboard shortcut, so the browser
    // window (or the popup it owns) is normally in front. The active tab's title is used to confirm
    // that, and to find the window by title if something else grabbed the foreground.
    static IntPtr FindTarget(string hint)
    {
        IntPtr fg = GetForegroundWindow();
        if (fg != IntPtr.Zero) fg = GetAncestor(fg, GA_ROOTOWNER);   // from the popup to the window that owns it

        bool fgIsBrowser = IsBrowserWindow(fg);
        if (fgIsBrowser && TitleMatches(fg, hint)) return fg;

        if (hint.Length > 0)
            foreach (IntPtr w in BrowserWindows())   // top of the z-order first
                if (TitleMatches(w, hint)) return w;

        return fgIsBrowser ? fg : IntPtr.Zero;
    }

    static bool TitleMatches(IntPtr hwnd, string hint)
    {
        // Chrome: "<tab title> - Google Chrome"; Edge: "<tab title> and 2 more pages - Profile - Microsoft Edge".
        return hint.Length == 0 || WindowTitle(hwnd).StartsWith(hint, StringComparison.Ordinal);
    }

    static List<IntPtr> BrowserWindows()
    {
        var list = new List<IntPtr>();
        EnumWindows((h, l) =>
        {
            if (IsWindowVisible(h) && IsBrowserWindow(h)) list.Add(h);
            return true;
        }, IntPtr.Zero);
        return list;
    }

    static bool IsBrowserWindow(IntPtr hwnd)
    {
        if (hwnd == IntPtr.Zero || !IsWindow(hwnd)) return false;

        var cls = new StringBuilder(256);
        GetClassName(hwnd, cls, cls.Capacity);
        if (!cls.ToString().StartsWith("Chrome_WidgetWin_", StringComparison.Ordinal)) return false;
        if (WindowTitle(hwnd).Length == 0) return false;   // hidden helper windows have no title

        uint pid;
        GetWindowThreadProcessId(hwnd, out pid);
        try
        {
            using (var p = Process.GetProcessById((int)pid))
                return BrowserProcesses.Contains(p.ProcessName);
        }
        catch { return false; }
    }

    // ---- Win32 -------------------------------------------------------------------

    static bool IsTopmost(IntPtr hwnd)
    {
        return (GetWindowLong(hwnd, GWL_EXSTYLE) & WS_EX_TOPMOST) != 0;
    }

    static void SetTopmost(IntPtr hwnd, bool on)
    {
        if (!SetWindowPos(hwnd, on ? HWND_TOPMOST : HWND_NOTOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE))
            throw new InvalidOperationException("SetWindowPos failed (Win32 error " + Marshal.GetLastWin32Error() + ").");
    }

    static string WindowTitle(IntPtr hwnd)
    {
        int len = GetWindowTextLength(hwnd);
        if (len <= 0) return "";
        var sb = new StringBuilder(len + 1);
        GetWindowText(hwnd, sb, sb.Capacity);
        return sb.ToString();
    }

    const uint GA_ROOTOWNER = 3;
    const int GWL_EXSTYLE = -20;
    const int WS_EX_TOPMOST = 0x8;
    const uint SWP_NOSIZE = 0x1, SWP_NOMOVE = 0x2, SWP_NOACTIVATE = 0x10;
    static readonly IntPtr HWND_TOPMOST = new IntPtr(-1);
    static readonly IntPtr HWND_NOTOPMOST = new IntPtr(-2);

    delegate bool EnumWindowsProc(IntPtr hwnd, IntPtr lParam);

    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr hwnd, uint flags);
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumWindowsProc callback, IntPtr lParam);
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr hwnd, int index);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32.dll", SetLastError = true)]
    static extern bool SetWindowPos(IntPtr hwnd, IntPtr insertAfter, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, StringBuilder sb, int max);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hwnd, StringBuilder sb, int max);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextLength(IntPtr hwnd);

    // ---- Native messaging framing -------------------------------------------------

    static string ReadMessage()
    {
        Stream stdin = Console.OpenStandardInput();
        byte[] header = ReadExactly(stdin, 4);
        if (header == null) return null;
        int length = BitConverter.ToInt32(header, 0);
        if (length <= 0 || length > 1024 * 1024) return null;
        byte[] body = ReadExactly(stdin, length);
        return body == null ? null : Encoding.UTF8.GetString(body);
    }

    static byte[] ReadExactly(Stream s, int count)
    {
        var buf = new byte[count];
        int read = 0;
        while (read < count)
        {
            int n = s.Read(buf, read, count - read);
            if (n <= 0) return null;
            read += n;
        }
        return buf;
    }

    static void WriteMessage(JavaScriptSerializer json, object reply)
    {
        byte[] body = Encoding.UTF8.GetBytes(json.Serialize(reply));
        Stream stdout = Console.OpenStandardOutput();
        stdout.Write(BitConverter.GetBytes(body.Length), 0, 4);
        stdout.Write(body, 0, body.Length);
        stdout.Flush();
    }

    static Dictionary<string, object> Error(string message)
    {
        return new Dictionary<string, object> { { "ok", false }, { "error", message } };
    }

    static string Get(Dictionary<string, object> msg, string key)
    {
        object v;
        return msg != null && msg.TryGetValue(key, out v) && v != null ? v.ToString() : "";
    }
}
