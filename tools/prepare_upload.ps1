# מכין תיקייה נקייה להעלאה ל-Cloudflare Pages: רק קבצי האפליקציה, בלי בדיקות, כלים ותיעוד.
# הרצה: powershell -ExecutionPolicy Bypass -File "tools\prepare_upload.ps1"
$src = Split-Path -Parent $PSScriptRoot
$dst = Join-Path (Split-Path -Parent $src) 'תיק רפואי - להעלאה'
if (Test-Path $dst) { Remove-Item $dst -Recurse -Force -Confirm:$false }
New-Item -ItemType Directory -Force $dst | Out-Null
foreach ($f in 'index.html', 'manifest.webmanifest', 'sw.js') { Copy-Item (Join-Path $src $f) $dst }
foreach ($d in 'css', 'js', 'icons') { Copy-Item (Join-Path $src $d) $dst -Recurse }
Write-Output "ready: $dst"
