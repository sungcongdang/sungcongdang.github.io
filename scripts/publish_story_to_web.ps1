param(
    [Parameter(Mandatory=$true)][string]$Slug,
    [Parameter(Mandatory=$true)][string]$Title,
    [Parameter(Mandatory=$true)][string]$Author,
    [string]$Status = "hoan-thanh",
    [string]$Length = "trung-thien",
    [bool]$IsOriginal = $false,
    [string[]]$Tags = @("Chủ công", "Sủng công"),
    [string]$Warning = "",
    [string]$Synopsis = "",
    [string]$WpUrl = "https://rockefeller1310.wordpress.com/",
    [string]$CoverSourcePath = "",
    [Parameter(Mandatory=$true)][string]$ChaptersJsonPath,
    [string]$Password = "congkhongdangsungcongdang",
    [int]$LockFromChapter = 1,
    [string]$AirAt = "",
    [string]$CompletedAt = "",
    [switch]$PushGitHub
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$env:Path += ";$env:LOCALAPPDATA\Programs\Git\cmd;C:\Program Files\Git\cmd;C:\Program Files\GitHub CLI"

$webRoot = Split-Path -Parent $PSScriptRoot
$dataDir = Join-Path $webRoot "data"
$storiesDir = Join-Path $dataDir "stories"
$coversDir = Join-Path $webRoot "assets\covers"
$metaPath = Join-Path $dataDir "stories_meta.json"
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

$Tags = @($Tags | ForEach-Object { $_ -split ',' } | ForEach-Object { $_.Trim() } | Where-Object { $_ -ne '' })

$csCode = @'
using System;
using System.Text;
public class ScdCipher {
    public static string EncryptV2(string plainText, string key, string salt) {
        byte[] data = Encoding.UTF8.GetBytes("SCD_OK::" + plainText);
        byte[] seedBytes = Encoding.UTF8.GetBytes(key + "::" + (salt ?? ""));
        uint h1 = 0x811c9dc5u;
        uint h2 = 0x9e3779b9u;
        unchecked {
            for (int i = 0; i < seedBytes.Length; i++) {
                h1 ^= seedBytes[i]; h1 *= 0x01000193u;
                h2 ^= seedBytes[i]; h2 *= 0x85ebca6bu;
            }
            uint x = h1 ^ (h2 >> 1);
            if (x == 0) x = 0x6d2b79f5u;
            byte[] enc = new byte[data.Length];
            for (int i = 0; i < data.Length; i++) {
                x ^= (x << 13); x ^= (x >> 17); x ^= (x << 5);
                enc[i] = (byte)(data[i] ^ (x & 0xffu));
            }
            return "v2:" + Convert.ToBase64String(enc);
        }
    }
}
'@
if (-not ("ScdCipher" -as [type])) { Add-Type -TypeDefinition $csCode }

function Write-JsonAndJs([string]$jsonPath, [string]$jsPath, [string]$jsPrefix, $obj) {
    $json = $obj | ConvertTo-Json -Depth 10 -Compress
    $safeJson = $json.Replace('</script', '<\/script').Replace('</SCRIPT', '<\/SCRIPT')
    [System.IO.File]::WriteAllText($jsonPath, $json, $utf8NoBom)
    [System.IO.File]::WriteAllText($jsPath, ($jsPrefix + $safeJson + ";`n"), $utf8NoBom)
}

# 1. Compress cover to 800x800 JPG if provided
$coverRel = "assets/covers/$Slug.jpg"
if ($CoverSourcePath -and (Test-Path -LiteralPath $CoverSourcePath)) {
    $srcImg = [System.Drawing.Image]::FromFile((Resolve-Path -LiteralPath $CoverSourcePath).Path)
    $bmp = New-Object System.Drawing.Bitmap(800, 800)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.DrawImage($srcImg, 0, 0, 800, 800)
    $g.Dispose(); $srcImg.Dispose()
    $jpgCodec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
    $ep = New-Object System.Drawing.Imaging.EncoderParameters(1)
    $ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, 85L)
    $bmp.Save((Join-Path $coversDir "$Slug.jpg"), $jpgCodec, $ep)
    $bmp.Dispose()
}

# 2. Load chapters array [{title, body/paragraphs, wpUrl}] and encrypt locked chapters
$rawChaps = [System.IO.File]::ReadAllText((Resolve-Path -LiteralPath $ChaptersJsonPath).Path, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
$outChaps = New-Object System.Collections.Generic.List[object]
$lockedCount = 0
$idx = 0
foreach ($ch in $rawChaps) {
    $idx++
    $chTitle = if ($ch.PSObject.Properties['title'] -and $ch.title) { [string]$ch.title } else { "Chương $idx" }
    $chUrl   = if ($ch.PSObject.Properties['wpUrl'] -and $ch.wpUrl) { [string]$ch.wpUrl } else { $WpUrl }
    $paras = @()
    if ($ch.PSObject.Properties['paragraphs'] -and $ch.paragraphs) {
        $paras = @($ch.paragraphs | ForEach-Object { ([string]$_).Trim() } | Where-Object { $_ -ne '' })
    } elseif ($ch.PSObject.Properties['body'] -and $ch.body) {
        $paras = @(([string]$ch.body -replace "`r`n", "`n") -split "`n+" | ForEach-Object { $_.Trim() } | Where-Object { $_ -ne '' })
    }
    $shouldLock = (-not [string]::IsNullOrEmpty($Password)) -and ($idx -ge $LockFromChapter)
    if ($shouldLock) {
        $lockedCount++
        $cipher = [ScdCipher]::EncryptV2(($paras -join "`n"), $Password, "$Slug::$idx")
        $outChaps.Add([ordered]@{ id = $idx; title = $chTitle; paragraphs = @(); cipher = $cipher; wpUrl = $chUrl; locked = $true })
    } else {
        $outChaps.Add([ordered]@{ id = $idx; title = $chTitle; paragraphs = $paras; wpUrl = $chUrl; locked = $false })
    }
}

$storyObj = [ordered]@{
    slug        = $Slug
    title       = $Title
    author      = $Author
    status      = $Status
    length      = $Length
    isOriginal  = $IsOriginal
    tags        = $Tags
    warning     = $Warning
    cover       = $coverRel
    synopsis    = $Synopsis
    wpUrl       = $WpUrl
    lockedCount = $lockedCount
    updatedAt   = (Get-Date).ToString("yyyy-MM-dd")
    chapters    = $outChaps.ToArray()
}
Write-JsonAndJs (Join-Path $storiesDir "$Slug.json") (Join-Path $storiesDir "$Slug.js") ("window.SCD_STORIES=window.SCD_STORIES||{};window.SCD_STORIES[`"$Slug`"]=") $storyObj

# 3. Upsert into stories_meta.json (at top, preserving airAt/completedAt) & rebuild catalog.json / catalog.js
$existingMeta = [System.IO.File]::ReadAllText($metaPath, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
$prevMetaItem = $existingMeta | Where-Object { $_.slug -eq $Slug } | Select-Object -First 1
$effAirAt = if ($AirAt) { $AirAt } elseif ($prevMetaItem -and $prevMetaItem.PSObject.Properties['airAt'] -and $prevMetaItem.airAt) { [string]$prevMetaItem.airAt } else { "" }
$effCompAt = if ($CompletedAt) { $CompletedAt } elseif ($prevMetaItem -and $prevMetaItem.PSObject.Properties['completedAt'] -and $prevMetaItem.completedAt) { [string]$prevMetaItem.completedAt } else { (Get-Date).ToString("yyyy-MM-dd") }

$newMetaHash = [ordered]@{
    slug       = $Slug
    title      = $Title
    author     = $Author
    status     = $Status
    length     = $Length
    isOriginal = $IsOriginal
    tags       = $Tags
    warning    = $Warning
    cover      = $coverRel
    synopsis   = $Synopsis
    wpUrl      = $WpUrl
    sourceType = ""
    sourcePath = ""
    completedAt = $effCompAt
}
if ($effAirAt) { $newMetaHash['airAt'] = $effAirAt }
if ($prevMetaItem -and $prevMetaItem.PSObject.Properties['completedAirAt'] -and $prevMetaItem.completedAirAt) { $newMetaHash['completedAirAt'] = $prevMetaItem.completedAirAt }
if ($prevMetaItem -and $prevMetaItem.PSObject.Properties['scheduleParts'] -and $prevMetaItem.scheduleParts) { $newMetaHash['scheduleParts'] = $prevMetaItem.scheduleParts }
$newMetaEntry = [pscustomobject]$newMetaHash
$finalMeta = New-Object System.Collections.Generic.List[object]
$finalMeta.Add($newMetaEntry)
foreach ($m in $existingMeta) {
    if ($m.slug -ne $Slug) { $finalMeta.Add($m) }
}
[System.IO.File]::WriteAllText($metaPath, ($finalMeta | ConvertTo-Json -Depth 10), $utf8NoBom)

$catItems = New-Object System.Collections.Generic.List[object]
$totStories = 0; $totChaps = 0; $totLocked = 0
foreach ($m in $finalMeta) {
    $s = [string]$m.slug
    $sf = Join-Path $storiesDir "$s.json"
    $chCnt = 0; $lkCnt = 0; $hasLoc = $false
    if (Test-Path $sf) {
        $so = [System.IO.File]::ReadAllText($sf, [System.Text.Encoding]::UTF8) | ConvertFrom-Json
        $chCnt = @($so.chapters).Count
        $lkCnt = if ($so.PSObject.Properties['lockedCount']) { [int]$so.lockedCount } else { @($so.chapters | Where-Object { $_.locked }).Count }
        $hasLoc = ($chCnt -gt 0)
        if ($hasLoc) { $totStories++; $totChaps += $chCnt; $totLocked += $lkCnt }
    }
    $entryObj = [ordered]@{
        slug         = $s
        title        = [string]$m.title
        author       = [string]$m.author
        status       = [string]$m.status
        length       = [string]$m.length
        isOriginal   = [bool]$m.isOriginal
        tags         = @($m.tags)
        warning      = $(if ($m.PSObject.Properties['warning']) { [string]$m.warning } else { "" })
        cover        = [string]$m.cover
        synopsis     = [string]$m.synopsis
        wpUrl        = [string]$m.wpUrl
        chapterCount = $chCnt
        lockedCount  = $lkCnt
        hasLocal     = $hasLoc
    }
    if ($m.PSObject.Properties['airAt'] -and $m.airAt) { $entryObj['airAt'] = [string]$m.airAt }
    if ($m.PSObject.Properties['completedAirAt'] -and $m.completedAirAt) { $entryObj['completedAirAt'] = [string]$m.completedAirAt }
    if ($m.PSObject.Properties['completedAt'] -and $m.completedAt) { $entryObj['completedAt'] = [string]$m.completedAt }
    if ($m.PSObject.Properties['scheduleParts'] -and $m.scheduleParts) { $entryObj['scheduleParts'] = $m.scheduleParts }
    $catItems.Add($entryObj)
}
$prevCat = [System.IO.File]::ReadAllText((Join-Path $dataDir "catalog.json"), [System.Text.Encoding]::UTF8) | ConvertFrom-Json
$ghHome = if ($prevCat.PSObject.Properties['githubHome'] -and $prevCat.githubHome) { [string]$prevCat.githubHome } else { "https://sungcongdang.github.io/" }
$catPayload = [ordered]@{
    siteName        = "Công Khống Đảng – Sủng Công Đảng"
    owner           = "Nguyễn Anh"
    wpHome          = "https://rockefeller1310.wordpress.com/"
    githubHome      = $ghHome
    wpPassword      = "https://rockefeller1310.wordpress.com/password/"
    youtubeAudio    = "https://www.youtube.com/@SungCongAudio"
    fanpageFb       = "https://www.facebook.com/C%C3%B4ng-Kh%E1%BB%91ng-%C4%90%E1%BA%A3ng-S%E1%BB%A7ng-C%C3%B4ng-%C4%90%E1%BA%A3ng-411596689207359/"
    generatedAt     = (Get-Date).ToString("yyyy-MM-dd HH:mm")
    totalStories    = $catItems.Count
    readableStories = $totStories
    totalChapters   = $totChaps
    totalLocked     = $totLocked
    stories          = $catItems.ToArray()
}
Write-JsonAndJs (Join-Path $dataDir "catalog.json") (Join-Path $dataDir "catalog.js") "window.SCD_CATALOG=" $catPayload

# Bump PWA Service Worker & HTML cache-busting query strings so installed App SCĐ auto-refreshes immediately!
$verStamp = "v" + (Get-Date).ToString("yyyyMMddHHmm")
$swPath = Join-Path $webRoot "sw.js"
if (Test-Path $swPath) {
    $swTxt = [System.IO.File]::ReadAllText($swPath, [System.Text.Encoding]::UTF8)
    $swTxt = [regex]::Replace($swTxt, "const CACHE_VERSION = '[^']+';", "const CACHE_VERSION = 'scd-pwa-tet2027-$verStamp';")
    [System.IO.File]::WriteAllText($swPath, $swTxt, $utf8NoBom)
}
foreach ($hf in @("index.html", "read.html", "quiz-gu-truyen.html")) {
    $hp = Join-Path $webRoot $hf
    if (Test-Path $hp) {
        $ht = [System.IO.File]::ReadAllText($hp, [System.Text.Encoding]::UTF8)
        $ht = [regex]::Replace($ht, 'data/catalog\.js(?=\?v=|["''])(\?v=[^"'']+)?', "data/catalog.js?v=$verStamp")
        $ht = [regex]::Replace($ht, "var APP_BUILD = '[^']+';", "var APP_BUILD = '$verStamp';")
        $ht = [regex]::Replace($ht, '\.js\?v=v?202\d[0-9a-zA-Z]+', ".js?v=$verStamp")
        $ht = [regex]::Replace($ht, '\.css\?v=v?202\d[0-9a-zA-Z]+', ".css?v=$verStamp")
        $ht = [regex]::Replace($ht, '(?<!catalog)\.json\?v=v?202\d[0-9a-zA-Z]+', ".json?v=$verStamp")
        [System.IO.File]::WriteAllText($hp, $ht, $utf8NoBom)
    }
}

Write-Output "[WEB & APP OK] $Slug ($($outChaps.Count) chapters, $lockedCount encrypted, PWA=$verStamp) -> Total $totStories stories / $totChaps chapters."

# 4. Auto git commit & push if requested and .git exists
if ($PushGitHub -and (Test-Path (Join-Path $webRoot ".git"))) {
    Push-Location $webRoot
    try {
        git add -A
        $diff = git status --porcelain
        if ($diff) {
            git commit -m "Update library: $Title ($($outChaps.Count) parts)"
            git push origin main
            Write-Output "[GITHUB PAGES OK] Pushed to origin/main!"
        } else {
            Write-Output "[GITHUB PAGES] No changes to push."
        }
    } finally {
        Pop-Location
    }
}
