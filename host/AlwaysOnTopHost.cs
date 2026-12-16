// Native messaging helper for the "Always On Top" browser extension.
//
// Browser extensions cannot change a window's z-order, so the extension asks this
// helper to do it. The browser runs AlwaysOnTopHost.bat, which runs AlwaysOnTopHost.ps1,
// which compiles this file in memory with Add-Type and calls Main(). (It is not built
// into an .exe because Windows Smart App Control blocks unsigned executables; PowerShell
// itself is signed by Microsoft.) Starting up takes a few seconds, so the helper then
// keeps answering requests until the browser closes the connection.
//
// Messages are JSON, each preceded by its length (4 bytes, little-endian).
//
// Request:  { "action": "toggle" | "on" | "off" | "status", "title": "<active tab title>",
//             "hwnd": <window handle from an earlier reply, or 0>,
//             "others": [<handles known to belong to other windows>],
//             "bounds": { "left": 0, "top": 0, "width": 800, "height": 600 } }
//           { "action": "offall" }
// Reply:    { "ok": true, "topmost": true, "hwnd": 1234, "sure": true, "window": "<window title>" }
//           { "ok": false, "error": "..." }
// "sure" is false when the window was only the best guess.
//
// https://github.com/lawrencekm/browser-always-on-top
// Copyright (c) 2026 Lawrence Njenga. MIT License.

using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

public static class AlwaysOnTopHost
{
    // Chromium-based browsers whose windows we are willing to pin.
    static readonly HashSet<string> BrowserProcesses = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
    {
        "chrome", "msedge", "brave", "chromium", "vivaldi", "opera"
    };

    static int browserPid;   // the browser that started us; 0 if unknown

    public static int Main()
    {
        var json = new JavaScriptSerializer();
        browserPid = FindBrowserPid();
        string raw;
        while ((raw = ReadMessage()) != null)
        {
            Dictionary<string, object> reply;
            try { reply = Handle(json.Deserialize<Dictionary<string, object>>(raw)); }
            catch (Exception e) { reply = Error(e.Message); }
            WriteMessage(json, reply);
        }
        return 0;
    }

    static Dictionary<string, object> Handle(Dictionary<string, object> msg)
    {
        string action = Get(msg, "action").ToLowerInvariant();
        if (action == "offall")
        {
            int count = 0;
            foreach (IntPtr w in BrowserWindows())
                if (IsTopmost(w)) { SetTopmost(w, false); count++; }
            return new Dictionary<string, object> { { "ok", true }, { "unpinned", count } };
        }

        bool sure;
        IntPtr target = FindTarget(msg, out sure);
        if (target == IntPtr.Zero)
            return Error("Could not find the browser window. Try again with the window in front.");

        bool wanted = IsTopmost(target);
        switch (action)
        {
            case "toggle": wanted = !wanted; break;
            case "on": wanted = true; break;
            case "off": wanted = false; break;
            case "status": break;
            default: return Error("Unknown action '" + action + "'.");
        }
        if (action != "status")
        {
            SetTopmost(target, wanted);
            Thread.Sleep(50);   // then look again, so we only report what really happened
            if (IsTopmost(target) != wanted)
                return Error("Windows didn't " + (wanted ? "keep this window on top." : "release this window.") + " Please try again.");
        }

        return new Dictionary<string, object>
        {
            { "ok", true },
            { "topmost", wanted },
            { "hwnd", target.ToInt64() },
            { "sure", sure },
            { "window", WindowTitle(target) }
        };
    }

    // ---- Picking the window ------------------------------------------------------

    // By the time we run, the user may already be in another app, so the window in front is
    // only one of the clues. The tab's title is the best one, but it's empty on pages that
    // extensions can't read, such as chrome://extensions. The window with the most clues
    // wins; if there's a tie, it's the one used last.
    static IntPtr FindTarget(Dictionary<string, object> msg, out bool sure)
    {
        string title = Get(msg, "title");
        var known = new IntPtr(Number(msg, "hwnd"));
        var others = new HashSet<long>();
        object list;
        if (msg.TryGetValue("others", out list) && list is IEnumerable)
            foreach (object o in (IEnumerable)list) others.Add(Convert.ToInt64(o));
        object value;
        msg.TryGetValue("bounds", out value);
        var bounds = value as Dictionary<string, object>;

        IntPtr front = GetForegroundWindow();
        if (front != IntPtr.Zero) front = GetAncestor(front, GA_ROOTOWNER);   // from the popup to the window that owns it

        IntPtr best = IntPtr.Zero;
        int bestScore = -1;
        foreach (IntPtr w in BrowserWindows())   // top of the z-order first
        {
            if (w != known && (others.Contains(w.ToInt64()) || IsIconic(w))) continue;
            int score = (title.Length > 0 && TitleMatches(w, title) ? 8 : 0)
                      + (w == known ? 4 : 0)
                      + (BoundsMatch(w, bounds) ? 2 : 0)
                      + (w == front ? 1 : 0);
            if (score > bestScore) { best = w; bestScore = score; }
        }
        sure = bestScore > 0;
        return best;
    }

    // The browser gives its bounds in scaled pixels, so allow for the display's scaling.
    static bool BoundsMatch(IntPtr hwnd, Dictionary<string, object> bounds)
    {
        RECT r;
        if (bounds == null || !GetWindowRect(hwnd, out r)) return false;
        double scale = GetDpiForWindow(hwnd) / 96.0;
        return Near(r.Left, Number(bounds, "left") * scale) && Near(r.Top, Number(bounds, "top") * scale)
            && Near(r.Right - r.Left, Number(bounds, "width") * scale) && Near(r.Bottom - r.Top, Number(bounds, "height") * scale);
    }

    static bool Near(double a, double b) { return Math.Abs(a - b) <= 3; }

    static bool TitleMatches(IntPtr hwnd, string hint)
    {
        // Chrome: "<tab title> - Google Chrome"; Edge: "<tab title> and 2 more pages - Profile - Microsoft Edge".
        return WindowTitle(hwnd).StartsWith(hint, StringComparison.Ordinal);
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
        return browserPid != 0 ? pid == browserPid : IsBrowserProcess((int)pid);
    }

    static bool IsBrowserProcess(int pid)
    {
        try
        {
            using (var p = Process.GetProcessById(pid))
                return BrowserProcesses.Contains(p.ProcessName);
        }
        catch { return false; }
    }

    // Walks up from this process (browser > cmd > powershell) so that we never touch the
    // windows of another browser that happens to be open.
    static int FindBrowserPid()
    {
        var parents = new Dictionary<int, int>();
        IntPtr snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        var entry = new PROCESSENTRY32 { dwSize = (uint)Marshal.SizeOf(typeof(PROCESSENTRY32)) };
        for (bool more = Process32First(snapshot, ref entry); more; more = Process32Next(snapshot, ref entry))
            parents[(int)entry.th32ProcessID] = (int)entry.th32ParentProcessID;
        CloseHandle(snapshot);

        int pid = Process.GetCurrentProcess().Id;
        for (int i = 0; i < 6 && parents.TryGetValue(pid, out pid); i++)
            if (IsBrowserProcess(pid)) return pid;
        return 0;
    }

    // ---- Win32 -------------------------------------------------------------------

    static bool IsTopmost(IntPtr hwnd)
    {
        return (GetWindowLong(hwnd, GWL_EXSTYLE) & WS_EX_TOPMOST) != 0;
    }

    static void SetTopmost(IntPtr hwnd, bool on)
    {
        MoveTo(hwnd, on ? HWND_TOPMOST : HWND_NOTOPMOST);
        if (on && !IsTopmost(hwnd))
        {
            // While another app is in front, Windows can report success and still ignore
            // HWND_TOPMOST. Asking again doesn't help, but clearing it first does.
            MoveTo(hwnd, HWND_NOTOPMOST);
            MoveTo(hwnd, HWND_TOPMOST);
        }
    }

    static void MoveTo(IntPtr hwnd, IntPtr insertAfter)
    {
        if (!SetWindowPos(hwnd, insertAfter, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE))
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
    const uint TH32CS_SNAPPROCESS = 0x2;
    const uint SWP_NOSIZE = 0x1, SWP_NOMOVE = 0x2, SWP_NOACTIVATE = 0x10;
    static readonly IntPtr HWND_TOPMOST = new IntPtr(-1);
    static readonly IntPtr HWND_NOTOPMOST = new IntPtr(-2);

    delegate bool EnumWindowsProc(IntPtr hwnd, IntPtr lParam);

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct PROCESSENTRY32
    {
        public uint dwSize, cntUsage, th32ProcessID;
        public IntPtr th32DefaultHeapID;
        public uint th32ModuleID, cntThreads, th32ParentProcessID;
        public int pcPriClassBase;
        public uint dwFlags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string szExeFile;
    }

    [DllImport("kernel32.dll")] static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint pid);
    [DllImport("kernel32.dll", EntryPoint = "Process32FirstW", CharSet = CharSet.Unicode)]
    static extern bool Process32First(IntPtr snapshot, ref PROCESSENTRY32 entry);
    [DllImport("kernel32.dll", EntryPoint = "Process32NextW", CharSet = CharSet.Unicode)]
    static extern bool Process32Next(IntPtr snapshot, ref PROCESSENTRY32 entry);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
    [StructLayout(LayoutKind.Sequential)]
    struct RECT { public int Left, Top, Right, Bottom; }

    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out RECT rect);
    [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr hwnd);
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

    static long Number(Dictionary<string, object> msg, string key)
    {
        long n;
        return long.TryParse(Get(msg, key), out n) ? n : 0;
    }

    static string Get(Dictionary<string, object> msg, string key)
    {
        object v;
        return msg != null && msg.TryGetValue(key, out v) && v != null ? v.ToString() : "";
    }
}
