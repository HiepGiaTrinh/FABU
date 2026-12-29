param([int]$Max = 90)
# Chay ngam trong luc dang keo tha nhac: Windows khong bao lan chuot cho foobar khi dang keo, nen chuong trinh nay nghe con lan
# va chuyen cho khung foobar nam duoi con tro. Tu thoat khi nha nut chuot trai. Khong doc phim, khong ghi gi ngoai ban dich san wheel-*.dll.
$src = @'
using System; using System.Runtime.InteropServices; using System.Text; using System.Windows.Forms;
public class HsWheel : NativeWindow {
    [StructLayout(LayoutKind.Sequential)] struct P { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)] struct Dev { public ushort Page, Usage; public int Flags; public IntPtr Target; }
    [DllImport("user32.dll")] static extern bool RegisterRawInputDevices(Dev[] d, int n, int size);
    [DllImport("user32.dll")] static extern int GetRawInputData(IntPtr h, int cmd, byte[] data, ref int size, int head);
    [DllImport("user32.dll")] static extern bool GetCursorPos(out P p);
    [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(P p);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern IntPtr SendMessageTimeout(IntPtr h, int m, IntPtr w, IntPtr l, int f, int t, out IntPtr r);
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int k);
    [DllImport("user32.dll")] static extern int GetSystemMetrics(int i);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    int sum;
    static bool Held() { return (GetAsyncKeyState(GetSystemMetrics(23) != 0 ? 2 : 1) & 0x8000) != 0; }     // 23: nut chuot trai / phai bi doi cho
    protected override void WndProc(ref Message m) {
        if (m.Msg == 0xFF) {
            int head = 8 + 2 * IntPtr.Size, size = 0; GetRawInputData(m.LParam, 0x10000003, null, ref size, head);
            var b = new byte[Math.Max(size, 64)];
            if (GetRawInputData(m.LParam, 0x10000003, b, ref size, head) > 0 && BitConverter.ToInt32(b, 0) == 0 && (BitConverter.ToUInt16(b, head + 4) & 0x400) != 0) Turn(BitConverter.ToInt16(b, head + 6));
        }
        base.WndProc(ref m);
    }
    void Turn(int d) {
        if (!Held()) return; if ((d > 0) != (sum > 0)) sum = 0; sum += d;
        while (Math.Abs(sum) >= 120) { int s = sum > 0 ? 120 : -120; sum -= s; Send(s); }
    }
    void Send(int d) {
        P p; IntPtr r; GetCursorPos(out p); IntPtr h = WindowFromPoint(p);
        var s = new StringBuilder(64); GetClassName(h, s, 64); if (s.ToString() != "foo_uie_jsplitter_class") return;
        // Phai co co MK_LBUTTON (1): thieu no thi Windows tuong da nha chuot va tha luon bai dang keo. Phai Send, Post se bi nuot mat.
        SendMessageTimeout(h, 0x20A, new IntPtr((d << 16) | 1), new IntPtr((p.Y << 16) | (p.X & 0xffff)), 2, 300, out r);
    }
    public static void Run(int max) {
        SetProcessDPIAware(); if (!Held()) return;
        var w = new HsWheel(); w.CreateHandle(new CreateParams { Parent = new IntPtr(-3) });
        RegisterRawInputDevices(new[] { new Dev { Page = 1, Usage = 2, Flags = 0x100, Target = w.Handle } }, 1, Marshal.SizeOf(typeof(Dev)));
        var end = DateTime.UtcNow.AddSeconds(max); var t = new Timer { Interval = 30 };
        t.Tick += (a, e) => { if (!Held() || DateTime.UtcNow > end) Application.ExitThread(); };
        t.Start(); Application.Run(); w.DestroyHandle();
    }
}
'@
$sum = [BitConverter]::ToString([Security.Cryptography.SHA1]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($src))).Replace('-', '').Substring(0, 10)
$dll = Join-Path $PSScriptRoot "wheel-$sum.dll"
Add-Type -AssemblyName System.Windows.Forms
if (-not (Test-Path $dll)) { try { Add-Type -TypeDefinition $src -ReferencedAssemblies System.Windows.Forms -OutputAssembly $dll -ErrorAction Stop } catch { } }
if (Test-Path $dll) { [void][Reflection.Assembly]::LoadFrom($dll) } else { Add-Type -TypeDefinition $src -ReferencedAssemblies System.Windows.Forms }
[HsWheel]::Run($Max)
