# ==========================================================================
#  excel2json - run.ps1  (duoc goi tu run.cmd)
#  Chon file Excel va folder output bang hop thoai, roi chuyen sang JSON.
#  Luu file nay dang UTF-8 CO BOM de PowerShell 5.1 doc dung tieng Viet
#  (tieu de hop thoai co dau). Chu in ra console viet KHONG DAU.
# ==========================================================================
param([string]$ExcelFile)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$Host.UI.RawUI.WindowTitle = 'excel2json - Chuyen Excel sang JSON'
Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.Application]::EnableVisualStyles()

$Here = $PSScriptRoot
$ExcelExts = @('.xls', '.xlsx', '.xlsm', '.xlsb')

function Write-Ok($msg)   { Write-Host $msg -ForegroundColor Green }
function Write-Err($msg)  { Write-Host $msg -ForegroundColor Red }
function Write-Info($msg) { Write-Host $msg -ForegroundColor DarkGray }

# Hoi 1 phim, tra ve ky tu (chu hoa) nam trong $Keys
function Read-Choice([string]$Prompt, [string]$Keys) {
    Write-Host $Prompt -NoNewline -ForegroundColor Yellow
    while ($true) {
        $k = [Console]::ReadKey($true)
        $c = ([string]$k.KeyChar).ToUpper()
        if ($c -and $Keys.Contains($c)) { Write-Host $c; return $c }
    }
}

# Cua so an, luon nam tren cung, lam "chu" cho hop thoai de hop thoai
# khong bi chim sau cua so dong lenh.
function New-Owner {
    $f = New-Object System.Windows.Forms.Form
    $f.TopMost = $true; $f.ShowInTaskbar = $false
    $f.StartPosition = 'CenterScreen'; $f.Size = New-Object System.Drawing.Size(1, 1)
    $f.Opacity = 0
    $f.Show(); $f.Activate()
    return $f
}

function Select-ExcelFile([string]$InitialDir) {
    $dlg = New-Object System.Windows.Forms.OpenFileDialog
    $dlg.Title = '1. Vui lòng chọn file excel chứa data'
    $dlg.Filter = 'File Excel (*.xls;*.xlsx;*.xlsm;*.xlsb)|*.xls;*.xlsx;*.xlsm;*.xlsb|Tất cả file (*.*)|*.*'
    $dlg.Multiselect = $false
    if ($InitialDir -and (Test-Path -LiteralPath $InitialDir)) { $dlg.InitialDirectory = $InitialDir }
    $owner = New-Owner
    try {
        if ($dlg.ShowDialog($owner) -eq 'OK') { return $dlg.FileName }
        return $null
    } finally { $owner.Dispose(); $dlg.Dispose() }
}

function Select-OutputFolder([string]$InitialDir) {
    $dlg = New-Object System.Windows.Forms.FolderBrowserDialog
    $dlg.Description = '2. Vui lòng chọn folder chứa JSON output'
    $dlg.ShowNewFolderButton = $true
    if ($InitialDir -and (Test-Path -LiteralPath $InitialDir)) { $dlg.SelectedPath = $InitialDir }
    $owner = New-Owner
    try {
        if ($dlg.ShowDialog($owner) -eq 'OK') { return $dlg.SelectedPath }
        return $null
    } finally { $owner.Dispose(); $dlg.Dispose() }
}

function Read-PathFromUser([string]$Prompt) {
    $p = Read-Host $Prompt
    if ($p) { $p = $p.Trim().Trim('"') }
    return $p
}

# --- Tim chuong trinh chuyen doi: exe canh run.cmd > exe\ > da cai (PATH) > node
$Converter = $null
foreach ($c in @((Join-Path $Here 'excel2json.exe'), (Join-Path $Here 'exe\excel2json.exe'))) {
    if (Test-Path -LiteralPath $c) { $Converter = @($c); break }
}
if (-not $Converter) {
    $cmd = Get-Command excel2json.exe -ErrorAction SilentlyContinue
    if ($cmd) { $Converter = @($cmd.Source) }
}
if (-not $Converter -and (Test-Path -LiteralPath (Join-Path $Here 'excel2json.js')) -and (Get-Command node -ErrorAction SilentlyContinue)) {
    $Converter = @('node', (Join-Path $Here 'excel2json.js'))
}
if (-not $Converter) {
    Write-Err '[LOI] Khong tim thay excel2json.exe.'
    Write-Host '       Hay de excel2json.exe cung thu muc voi run.cmd, hoac chay setup.cmd truoc.'
    exit 1
}

$lastDir = $null
$xls = $ExcelFile

while ($true) {
    Clear-Host
    Write-Host '=================================================='
    Write-Host '   EXCEL2JSON - Chuyen file Excel sang JSON'
    Write-Host '=================================================='

    # ---------------- Buoc 1: chon file Excel ----------------
    while ($true) {
        Write-Host ''
        Write-Host '1. Vui long chon file excel chua data.' -ForegroundColor Cyan
        if (-not $xls) { $xls = Select-ExcelFile $lastDir }
        if (-not $xls) {
            Write-Host '   Ban chua chon file nao.'
            $k = Read-Choice '   [C] Chon lai   [N] Nhap/keo tha duong dan   [T] Thoat: ' 'CNT'
            if ($k -eq 'T') { exit 0 }
            if ($k -eq 'N') { $xls = Read-PathFromUser '   Keo tha file Excel vao day roi bam Enter' }
            if (-not $xls) { continue }
        }
        if (-not (Test-Path -LiteralPath $xls -PathType Leaf)) {
            Write-Err "   [LOI] Khong tim thay file: $xls"; $xls = $null; continue
        }
        $xls = (Resolve-Path -LiteralPath $xls).ProviderPath
        if ($ExcelExts -notcontains [IO.Path]::GetExtension($xls).ToLower()) {
            Write-Err "   [LOI] File khong phai Excel (.xls, .xlsx, .xlsm, .xlsb): $xls"; $xls = $null; continue
        }
        break
    }
    Write-Info "   -> $xls"
    $xlsDir = Split-Path -Parent $xls

    # ---------------- Buoc 2: chon folder output ----------------
    while ($true) {
        Write-Host ''
        Write-Host '2. Vui long chon folder chua JSON output.' -ForegroundColor Cyan
        $outDir = Select-OutputFolder $xlsDir
        if (-not $outDir) {
            Write-Host '   Ban chua chon folder nao.'
            $k = Read-Choice '   [C] Chon lai   [G] Dung folder cua file Excel   [N] Nhap duong dan   [T] Thoat: ' 'CGNT'
            if ($k -eq 'T') { exit 0 }
            if ($k -eq 'G') { $outDir = $xlsDir }
            if ($k -eq 'N') { $outDir = Read-PathFromUser '   Keo tha folder vao day roi bam Enter' }
            if (-not $outDir) { continue }
        }
        if (-not (Test-Path -LiteralPath $outDir -PathType Container)) {
            Write-Err "   [LOI] Folder khong hop le: $outDir"; continue
        }
        $out = Join-Path $outDir ([IO.Path]::GetFileNameWithoutExtension($xls) + '.json')
        Write-Info "   -> $outDir"
        if (Test-Path -LiteralPath $out) {
            Write-Host ''
            Write-Host "   File da ton tai: $out"
            $k = Read-Choice '   Ghi de? [C] Co   [K] Khong (chon folder khac): ' 'CK'
            if ($k -eq 'K') { continue }
        }
        break
    }

    # ---------------- Chuyen doi ----------------
    Write-Host ''
    Write-Host 'Dang chuyen...'
    $exe = $Converter[0]
    $exeArgs = @($Converter | Select-Object -Skip 1) + @($xls, $out)
    & $exe @exeArgs
    $code = $LASTEXITCODE

    if ($code -eq 0 -and (Test-Path -LiteralPath $out)) {
        Write-Host ''
        Write-Ok "[OK] Da tao: $out"
        Write-Host ''
        $k = Read-Choice 'Mo folder chua file JSON? [C] Co   [K] Khong: ' 'CK'
        if ($k -eq 'C') { Start-Process explorer.exe -ArgumentList "/select,`"$out`"" }
    } else {
        Write-Host ''
        Write-Err '[THAT BAI] Khong chuyen duoc file. Xem thong bao loi o tren.'
        Write-Host '  - File Excel co dang mo va bi khoa khong?'
        Write-Host '  - Folder output co quyen ghi khong?'
    }

    Write-Host ''
    $k = Read-Choice 'Chuyen tiep file khac? [C] Co   [K] Khong: ' 'CK'
    if ($k -eq 'K') { exit 0 }
    $lastDir = $xlsDir
    $xls = $null
}
