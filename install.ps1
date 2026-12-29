# Chép giao diện Hiep Streaming vào hồ sơ foobar2000. Mở bằng cách bấm đúp vào install.bat.
# Chỉ chép file giao diện; không xoá gì, không đụng tới bìa, lời nhạc, Stats, danh sách yêu thích đã lưu trong thư mục cũ.
param([string]$Target = '', [switch]$NoPause)
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch { }

function Write-Good($s) { Write-Host "  [OK] $s" -ForegroundColor Green }
function Write-Bad($s) { Write-Host "  [!]  $s" -ForegroundColor Yellow }
function Stop-Here($s, $code) {
    if ($s) { Write-Host ''; Write-Host $s -ForegroundColor Red }
    if (-not $NoPause) { Write-Host ''; [void](Read-Host 'Nhấn Enter để đóng') }
    exit $code
}

# Từ thư mục người dùng đưa vào (thư mục foobar2000 portable, hoặc chính thư mục hồ sơ) suy ra thư mục hồ sơ. Rỗng: không phải.
function Get-ProfileDir([string]$p) {
    $p = $p.Trim().Trim('"').TrimEnd('\')
    if (-not $p -or -not (Test-Path -LiteralPath $p)) { return '' }
    if (Test-Path -LiteralPath $p -PathType Leaf) { $p = Split-Path -Parent $p }
    if (Test-Path -LiteralPath (Join-Path $p 'foobar2000.exe')) {
        $q = Join-Path $p 'profile'
        if (Test-Path -LiteralPath $q) { return $q }
        return ''
    }
    foreach ($n in 'config.sqlite', 'configuration', 'user-components-x64', 'version.txt') { if (Test-Path -LiteralPath (Join-Path $p $n)) { return $p } }
    return ''
}

try {
    Write-Host ''
    Write-Host 'Hiep Streaming - cài giao diện cho foobar2000 64-bit' -ForegroundColor Cyan
    Write-Host ''

    $src = Join-Path $PSScriptRoot 'hiep-streaming'
    $theme = Join-Path $PSScriptRoot 'Hiep Streaming.fth'
    if (-not (Test-Path -LiteralPath (Join-Path $src 'common.js'))) { Stop-Here 'Không thấy thư mục hiep-streaming cạnh file này. Hãy giải nén cả file zip ra trước, rồi chạy lại.' 1 }

    # 1. Tìm hồ sơ foobar2000
    if ($Target) {
        $dest = Get-ProfileDir $Target
        if (-not $dest) { Stop-Here "Không phải thư mục foobar2000: $Target`nBản portable phải có thư mục profile cạnh foobar2000.exe." 1 }
    } else {
        $dest = Join-Path $env:APPDATA 'foobar2000-v2'
        if (-not (Test-Path -LiteralPath $dest)) {
            Write-Bad "Không thấy $dest"
            Write-Host '  Nếu mới cài foobar2000: mở nó lên một lần, tắt đi rồi chạy lại.'
            Write-Host '  Nếu dùng bản portable: kéo thư mục foobar2000 vào cửa sổ này rồi nhấn Enter.'
            if ($NoPause) { exit 1 }
            $dest = Get-ProfileDir (Read-Host '  Thư mục foobar2000')
            if (-not $dest) { Stop-Here 'Không thấy hồ sơ foobar2000 trong thư mục đó. Chưa chép gì cả.' 1 }
        }
    }
    Write-Good "Hồ sơ foobar2000: $dest"

    # 2. foobar2000 phải tắt. Script không tự tắt, để không làm mất bài đang nghe
    while (Get-Process -Name foobar2000 -ErrorAction SilentlyContinue) {
        Write-Bad 'foobar2000 đang mở.'
        if ($NoPause) { exit 2 }
        [void](Read-Host '  Hãy tắt foobar2000, rồi nhấn Enter để tiếp tục')
        Start-Sleep -Milliseconds 800
    }

    # 3. Chép từng file giao diện rồi so lại
    $to = Join-Path $dest 'hiep-streaming'
    $update = Test-Path -LiteralPath (Join-Path $to 'common.js')
    if (-not (Test-Path -LiteralPath $to)) { [void](New-Item -ItemType Directory -Path $to) }
    $files = @(Get-ChildItem -LiteralPath $src -File | Where-Object { '.js', '.ps1', '.png' -contains $_.Extension })
    foreach ($f in $files) {
        $out = Join-Path $to $f.Name
        Copy-Item -LiteralPath $f.FullName -Destination $out -Force
        if ((Get-FileHash -LiteralPath $f.FullName).Hash -ne (Get-FileHash -LiteralPath $out).Hash) { throw "Chép bị lỗi: $($f.Name)" }
    }
    Write-Good "Đã chép $($files.Count) file vào $to"

    # 4. Plugin còn thiếu
    $miss = 0
    $need = @(
        @('foo_uie_jsplitter', 'JSplitter (bắt buộc)', 'https://github.com/dima-lur/jsplitter/releases'),
        @('foo_uie_eslyric', 'ESLyric (lời nhạc)', 'https://github.com/ESLyric/release/releases')
    )
    foreach ($n in $need) {
        if (Test-Path -LiteralPath (Join-Path $dest "user-components-x64\$($n[0])")) { Write-Good "Đã có $($n[1])" }
        else { $miss++; Write-Bad "Chưa thấy $($n[1]). Tải bản x64 ở: $($n[2])" }
    }

    # 5. Việc còn lại phải làm trong foobar2000
    Write-Host ''
    if ($update) {
        Write-Host 'Cập nhật xong. Mở foobar2000 lên là dùng được, không cần import lại theme.' -ForegroundColor Cyan
        if ($miss) { Write-Host '  Plugin còn thiếu ở trên: cài trong File > Preferences > Components > Install...' }
    } else {
        Write-Host 'Còn lại, làm trong foobar2000:' -ForegroundColor Cyan
        $i = 1
        if ($miss) { Write-Host "  $i. File > Preferences > Components > Install... > chọn plugin vừa tải > Apply, rồi khởi động lại."; $i++ }
        Write-Host "  $i. File > Preferences > Advanced > ESLyric > pref.script.expose: đổi thành True, rồi Apply."; $i++
        Write-Host "  $i. File > Preferences > Display > Default User Interface > Import theme... > chọn file:"; $i++
        Write-Host "       $theme"
        Write-Host "  $i. Khởi động lại foobar2000."
        Write-Host ''
        Write-Host '  Import theme sẽ thay bố cục đang dùng. Muốn quay lại được thì bấm Export theme... trước.'
    }
    Stop-Here '' 0
} catch {
    Stop-Here "Có lỗi: $($_.Exception.Message)" 1
}
