# 文件下载站 · 生成文件清单（Windows 零依赖）
#
# 用法：右键「使用 PowerShell 运行」，或
#   powershell -ExecutionPolicy Bypass -File .\scan.ps1
#
# 作用：扫描 public\files，生成 public\files.json，
#       并把清单内联进 index.html（这样双击 index.html 也能看到列表）。
#
# 作者：新力 | 杨博骞   © 2026

param(
    [string]$PublicDir = (Join-Path $PSScriptRoot 'public')
)

$ErrorActionPreference = 'Stop'

$FilesDir = Join-Path $PublicDir 'files'
$IndexFile = Join-Path $PublicDir 'index.html'
$ManifestPath = Join-Path $PublicDir 'files.json'

if (-not (Test-Path -LiteralPath $IndexFile)) { throw "找不到 $IndexFile" }
if (-not (Test-Path -LiteralPath $FilesDir)) { New-Item -ItemType Directory -Path $FilesDir -Force | Out-Null }

$items = @()
Get-ChildItem -LiteralPath $FilesDir -File |
    Where-Object { $_.Name -notlike '.*' } |
    Sort-Object Name |
    ForEach-Object {
        $items += [pscustomobject]@{
            name  = $_.Name
            size  = [int64]$_.Length
            mtime = $_.LastWriteTime.ToString('yyyy-MM-dd')
        }
    }

$today = (Get-Date).ToString('yyyy-MM-dd')

# 1) 静态清单 files.json（静态托管时代替接口）
$manifestObj = [pscustomobject]@{
    updated = $today
    source  = 'scan'
    files   = @($items)
}
$json = $manifestObj | ConvertTo-Json -Depth 4
[IO.File]::WriteAllText($ManifestPath, [string]$json)

# 2) 内联进 index.html（file:// 下不能 fetch，所以清单写进页面）
function JsStr([string]$s) {
    return $s.Replace('\', '\\').Replace('"', '\"')
}

$sb = New-Object Text.StringBuilder
[void]$sb.AppendLine('<script id="siteData">')
[void]$sb.AppendLine('window.SITE = {')
[void]$sb.AppendLine('  title: "文件下载站",')
[void]$sb.AppendLine("  updated: `"$today`",")
[void]$sb.AppendLine('  base: "files/",')
if ($items.Count -eq 0) {
    [void]$sb.AppendLine('  files: []')
} else {
    [void]$sb.AppendLine('  files: [')
    for ($i = 0; $i -lt $items.Count; $i++) {
        $it = $items[$i]
        $sep = if ($i -lt $items.Count - 1) { ',' } else { '' }
        [void]$sb.AppendLine("    { name: `"$(JsStr $it.name)`", size: $($it.size), mtime: `"$($it.mtime)`" }$sep")
    }
    [void]$sb.AppendLine('  ]')
}
[void]$sb.AppendLine('};')
[void]$sb.Append('</script>')

$html = [IO.File]::ReadAllText($IndexFile, [Text.Encoding]::UTF8)
$pattern = '(?s)<script id="siteData">.*?</script>'
if ($html -match $pattern) {
    $html = [regex]::Replace($html, $pattern, { param($m) $sb.ToString() })
} else {
    throw 'index.html 里找不到 <script id="siteData"> 标记，未做内联替换'
}
[IO.File]::WriteAllText($IndexFile, [string]$html)

$total = ($items | Measure-Object -Property size -Sum).Sum
if (-not $total) { $total = 0 }
Write-Host ""
Write-Host "  已更新清单：$($items.Count) 个文件，合计 $([math]::Round($total / 1024, 1)) KB" -ForegroundColor Green
Write-Host "  files.json  ->  $ManifestPath"
Write-Host "  index.html  ->  内联清单已同步"
Write-Host ""
$items | Select-Object -First 20 | ForEach-Object {
    Write-Host ("    · {0,-32} {1,8} KB  {2}" -f $_.name, [math]::Round($_.size / 1024, 1), $_.mtime)
}
if ($items.Count -gt 20) { Write-Host "    … 其余 $($items.Count - 20) 个" }
