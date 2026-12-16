# SKY LIMIT booth launcher.
# Serves the game folder on http://localhost:8766 (this PC only, no internet needed)
# and opens it in Microsoft Edge (or Chrome) as a full-screen app window.
# On the first click the game opens the live leaderboard on the second screen.
# Works with the PowerShell that ships with Windows. No install, no admin rights.

param(
  [int]$Port = 8766,
  [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$prefix = "http://localhost:$Port/"
$types = @{
  ".html" = "text/html; charset=utf-8"; ".js" = "text/javascript; charset=utf-8"; ".css" = "text/css; charset=utf-8"
  ".svg" = "image/svg+xml"; ".png" = "image/png"; ".json" = "application/json"; ".webmanifest" = "application/manifest+json"; ".ttf" = "font/ttf"
  ".ico" = "image/x-icon"
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add($prefix)
$listener.Start()
Write-Host "SKY LIMIT is running at $prefix  (close this window to stop)"

if (-not $NoBrowser) {
  $url = "${prefix}index.html?kiosk=1&board=2"
  $profileDir = Join-Path $env:LOCALAPPDATA "SkyLimitBooth"
  $browsers = @(
    "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
    "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
  )
  $exe = $browsers | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
  if ($exe) {
    # A separate browser profile keeps booth scores apart from personal browsing.
    Start-Process $exe -ArgumentList "--app=$url", "--start-fullscreen", "--user-data-dir=`"$profileDir`"", "--no-first-run", "--autoplay-policy=no-user-gesture-required"
  } else {
    Start-Process $url
  }
}

try {
  while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    $res = $ctx.Response
    try {
      $path = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath)
      if ($path -eq "/") { $path = "/index.html" }
      $full = [IO.Path]::GetFullPath((Join-Path $root $path.TrimStart("/")))
      # Never serve anything outside the game folder.
      $inside = $full.StartsWith($root + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)
      if ($ctx.Request.HttpMethod -ne "GET" -or -not $inside -or -not (Test-Path $full -PathType Leaf)) {
        $res.StatusCode = 404
      } else {
        $ext = [IO.Path]::GetExtension($full).ToLowerInvariant()
        $res.ContentType = if ($types.ContainsKey($ext)) { $types[$ext] } else { "application/octet-stream" }
        $res.Headers.Add("Cache-Control", "no-cache")
        $bytes = [IO.File]::ReadAllBytes($full)
        $res.ContentLength64 = $bytes.Length
        $res.OutputStream.Write($bytes, 0, $bytes.Length)
      }
    } catch {
      $res.StatusCode = 500
    } finally {
      $res.Close()
    }
  }
} finally {
  $listener.Stop()
}
