param([string]$Out, [string]$Small = '', [int]$Max = 1200, [string]$Title = 'Choose a playlist cover')
# Hop chon anh lam bia playlist hay hinh nen. Chi doc anh nguoi dung chon va ghi ban JPG thu nho (canh dai nhat $Max px) vao $Out; co $Small thi ghi them ban 480 px.
$ErrorActionPreference = 'Stop'
function Save-Copy($i, [int]$max, [string]$to) {
    $k = [Math]::Min([double]1, [double]$max / [Math]::Max($i.Width, $i.Height))
    $b = New-Object Drawing.Bitmap ([Math]::Max(1, [int]($i.Width * $k))), ([Math]::Max(1, [int]($i.Height * $k)))
    $g = [Drawing.Graphics]::FromImage($b); $g.InterpolationMode = 'HighQualityBicubic'; $g.PixelOffsetMode = 'HighQuality'; $g.Clear([Drawing.Color]::Black)
    $w = New-Object Drawing.Imaging.ImageAttributes; $w.SetWrapMode('TileFlipXY'); $g.DrawImage($i, (New-Object Drawing.Rectangle 0, 0, $b.Width, $b.Height), 0, 0, $i.Width, $i.Height, 'Pixel', $w); $g.Dispose()
    $c = [Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
    $p = New-Object Drawing.Imaging.EncoderParameters 1; $p.Param[0] = New-Object Drawing.Imaging.EncoderParameter ([Drawing.Imaging.Encoder]::Quality), 92L
    $b.Save($to, $c, $p); $b.Dispose()
}
try {
    Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    $o = New-Object Windows.Forms.Form -Property @{ TopMost = $true; ShowInTaskbar = $false }
    $d = New-Object Windows.Forms.OpenFileDialog -Property @{ Title = $Title; Filter = 'Pictures|*.jpg;*.jpeg;*.png;*.bmp;*.gif'; InitialDirectory = [Environment]::GetFolderPath('MyPictures') }
    if ($d.ShowDialog($o) -ne 'OK') { 'NONE'; exit 0 }
    $i = [Drawing.Image]::FromFile($d.FileName)
    # Anh chup dien thoai ghi huong xoay trong EXIF
    if ($i.PropertyIdList -contains 274) { $r = @{ 3 = 'Rotate180FlipNone'; 6 = 'Rotate90FlipNone'; 8 = 'Rotate270FlipNone' }[[int]$i.GetPropertyItem(274).Value[0]]; if ($r) { $i.RotateFlip($r) } }
    Save-Copy $i $Max $Out; if ($Small) { Save-Copy $i 480 $Small }
    $i.Dispose(); 'SAVED'
} catch { 'ERROR ' + $_.Exception.Message; exit 1 }
