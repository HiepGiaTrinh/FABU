param([string]$In, [string]$FFmpeg = 'ffmpeg')
# Do Dynamic Range (cach tinh cua Pleasurize Music Foundation) roi in ra man hinh. Khong ghi file nao.
$ErrorActionPreference = 'Stop'
Add-Type @'
using System; using System.Collections.Generic; using System.Diagnostics; using System.Text;
public static class HsDr {
  static string Q(string s) { return "\"" + s.Replace("\"", "\\\"") + "\""; }
  public static string Run(string ff, string file) {
    var si = new ProcessStartInfo(ff, "-hide_banner -nostdin -i " + Q(file) + " -map 0:a:0 -vn -c:a pcm_f32le -f wav -");
    si.UseShellExecute = false; si.CreateNoWindow = true; si.RedirectStandardOutput = true; si.RedirectStandardError = true;
    using (var p = Process.Start(si)) {
      try { p.PriorityClass = ProcessPriorityClass.BelowNormal; } catch { }
      p.ErrorDataReceived += (o, e) => { }; p.BeginErrorReadLine();
      var s = p.StandardOutput.BaseStream; var b = new byte[1 << 18]; int have = 0, n;
      while (have < 4096 && (n = s.Read(b, have, b.Length - have)) > 0) have += n;
      int pos = 12, ch = 0, rate = 0;
      while (true) {
        if (pos + 8 > have) return "ERR khong doc duoc am thanh";
        string id = Encoding.ASCII.GetString(b, pos, 4); int size = BitConverter.ToInt32(b, pos + 4); pos += 8;
        if (id == "fmt ") { ch = BitConverter.ToInt16(b, pos + 2); rate = BitConverter.ToInt32(b, pos + 4); }
        if (id == "data") break; pos += size + (size & 1);
      }
      int block = rate == 44100 ? 132480 : rate * 3, fr = 0; var sum = new double[ch]; var pk = new double[ch];
      var rms = new List<double>[ch]; var peak = new List<double>[ch]; for (int c = 0; c < ch; c++) { rms[c] = new List<double>(); peak[c] = new List<double>(); }
      Action end = () => { for (int c = 0; c < ch; c++) { rms[c].Add(2 * sum[c] / fr); peak[c].Add(pk[c]); sum[c] = pk[c] = 0; } fr = 0; };
      int left = have - pos; Buffer.BlockCopy(b, pos, b, 0, left); int step = 4 * ch; var f = new float[b.Length / 4];
      do {
        int use = left / step * step; Buffer.BlockCopy(b, 0, f, 0, use);
        for (int i = 0; i < use / 4; i += ch) {
          for (int c = 0; c < ch; c++) { double v = f[i + c]; sum[c] += v * v; if (v < 0) v = -v; if (v > pk[c]) pk[c] = v; }
          if (++fr == block) end();
        }
        left -= use; Buffer.BlockCopy(b, use, b, 0, left);
        n = s.Read(b, left, b.Length - left); left += n;
      } while (n > 0);
      p.WaitForExit(); if (fr > 0) end();
      double dr = 0, top = 0; int used = 0;
      for (int c = 0; c < ch; c++) {
        if (rms[c].Count == 0) return "ERR bai rong";
        rms[c].Sort(); peak[c].Sort(); int m = rms[c].Count, k = Math.Max(1, (int)(m * 0.2)); double q = 0;
        for (int i = 0; i < k; i++) q += rms[c][m - 1 - i];
        q = Math.Sqrt(q / k); double p2 = peak[c][Math.Max(0, m - 2)]; top = Math.Max(top, peak[c][m - 1]);
        if (q > 0 && p2 > 0) dr += 20 * Math.Log10(p2 / q); used++;
      }
      return String.Format(System.Globalization.CultureInfo.InvariantCulture, "DR {0:0.00} PEAK {1:0.00}", dr / Math.Max(1, used), 20 * Math.Log10(Math.Max(top, 1e-9)));
    }
  }
}
'@
[HsDr]::Run($FFmpeg, $In)
