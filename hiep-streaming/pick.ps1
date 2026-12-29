param([string]$Out)
# Hop chon anh lam bia playlist. Chi doc anh nguoi dung chon va ghi mot ban JPG thu nho (canh dai nhat 1200 px) vao $Out.
$ErrorActionPreference = 'Stop'
try {
    Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    $o = New-Object Windows.Forms.Form -Property @{ TopMost = $true; ShowInTaskbar = $false }
    $d = New-Object Windows.Forms.OpenFileDialog -Property @{ Title = 'Choose a playlist cover'; Filter = 'Pictures|*.jpg;*.jpeg;*.png;*.bmp;*.gif'; InitialDirectory = [Environment]::GetFolderPath('MyPictures') }
    if ($d.ShowDialog($o) -ne 'OK') { 'NONE'; exit 0 }
    $i = [Drawing.Image]::FromFile($d.FileName); $k = [Math]::Min(1, 1200 / [Math]::Max($i.Width, $i.Height))
    $b = New-Object Drawing.Bitmap ([Math]::Max(1, [int]($i.Width * $k))), ([Math]::Max(1, [int]($i.Height * $k)))
    $g = [Drawing.Graphics]::FromImage($b); $g.InterpolationMode = 'HighQualityBicubic'; $g.PixelOffsetMode = 'HighQuality'; $g.Clear([Drawing.Color]::Black); $g.DrawImage($i, 0, 0, $b.Width, $b.Height); $g.Dispose()
    $c = [Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
    $p = New-Object Drawing.Imaging.EncoderParameters 1; $p.Param[0] = New-Object Drawing.Imaging.EncoderParameter ([Drawing.Imaging.Encoder]::Quality), 92L
    $b.Save($Out, $c, $p); $b.Dispose(); $i.Dispose(); 'SAVED'
} catch { 'ERROR ' + $_.Exception.Message; exit 1 }
