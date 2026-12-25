# Runs the wedding show on this laptop only, at http://localhost:8722. No internet and no installation needed.
param([switch]$NoBrowser)
$address = 'http://localhost:8722/'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'files'))
$types = @{ '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript'; '.css' = 'text/css'; '.json' = 'application/json'; '.webmanifest' = 'application/manifest+json'; '.svg' = 'image/svg+xml'; '.png' = 'image/png'; '.woff2' = 'font/woff2'; '.mp3' = 'audio/mpeg'; '.txt' = 'text/plain; charset=utf-8' }

function Open-Show {
  if ($NoBrowser) { return }
  foreach ($browser in 'chrome.exe', 'msedge.exe') {
    foreach ($hive in 'HKLM:', 'HKCU:') {
      $key = Get-ItemProperty "$hive\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\$browser" -ErrorAction SilentlyContinue
      if ($key -and $key.'(default)') { Start-Process $key.'(default)' $address; return }
    }
  }
  Start-Process $address
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add($address)
try { $listener.Start() } catch {
  # Usually it is already running in another window, so only open the page.
  try { $null = Invoke-WebRequest "${address}files.json" -UseBasicParsing -TimeoutSec 3; Open-Show; exit 0 }
  catch { Write-Host 'The wedding show could not start. Restart the laptop and try again.' -ForegroundColor Yellow; Read-Host 'Press Enter to close'; exit 1 }
}
$Host.UI.RawUI.WindowTitle = 'Wedding show - keep this window open'
Write-Host 'The wedding show is running. Keep this window open.'
Write-Host "Page: $address"
Open-Show

while ($listener.IsListening) {
  $context = $listener.GetContext(); $response = $context.Response
  try {
    $path = [Uri]::UnescapeDataString($context.Request.Url.AbsolutePath).TrimStart('/')
    if ($path -eq '') { $path = 'index.html' }
    $file = [IO.Path]::GetFullPath((Join-Path $root $path))
    $response.Headers.Add('Cache-Control', 'no-cache'); $response.Headers.Add('X-Content-Type-Options', 'nosniff')
    if ($context.Request.HttpMethod -ne 'GET') { $response.StatusCode = 405 }
    elseif (-not $file.StartsWith($root + [IO.Path]::DirectorySeparatorChar) -or -not (Test-Path -LiteralPath $file -PathType Leaf)) { $response.StatusCode = 404 }
    else {
      $bytes = [IO.File]::ReadAllBytes($file)
      $type = $types[[IO.Path]::GetExtension($file).ToLower()]
      if ($type) { $response.ContentType = $type } else { $response.ContentType = 'application/octet-stream' }
      $response.ContentLength64 = $bytes.Length
      $response.OutputStream.Write($bytes, 0, $bytes.Length)
    }
  } catch { Write-Host $_.Exception.Message } finally { try { $response.Close() } catch { } }
}
