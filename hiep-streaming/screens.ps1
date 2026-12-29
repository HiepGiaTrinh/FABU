param([string]$Sig,[string]$Out)
# Do tung man hinh theo pixel that (vi tri, co, DPI) roi ghi ra JSON cho giao dien doc.
Add-Type @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class HsScreens {
  [StructLayout(LayoutKind.Sequential)] public struct R { public int l, t, r, b; }
  delegate bool P(IntPtr m, IntPtr dc, ref R r, IntPtr d);
  [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(IntPtr dc, IntPtr clip, P p, IntPtr d);
  [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
  [DllImport("shcore.dll")] static extern int GetDpiForMonitor(IntPtr m, int t, out uint x, out uint y);
  public static string Get() {
    SetThreadDpiAwarenessContext((IntPtr)(-4)); var o = new List<string>();
    EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (IntPtr m, IntPtr dc, ref R r, IntPtr d) => {
      uint x, y; GetDpiForMonitor(m, 0, out x, out y);
      o.Add("{\"x\":" + r.l + ",\"y\":" + r.t + ",\"w\":" + (r.r - r.l) + ",\"h\":" + (r.b - r.t) + ",\"dpi\":" + x + "}"); return true; }, IntPtr.Zero);
    return string.Join(",", o.ToArray());
  }
}
'@
[IO.File]::WriteAllText($Out, '{"sig":"' + $Sig + '","screens":[' + [HsScreens]::Get() + ']}')
