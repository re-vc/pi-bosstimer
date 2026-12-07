# PI Boss Timer: install / update from https://github.com/re-vc/pi-bosstimer (the newest release).
# The extension lives in %LOCALAPPDATA%\PI_BossTimer\extension - the folder Opera loads ("Load unpacked").
# A running extension notices new files within a minute and reloads itself (extension\bg.js).
# The first run installs and puts an "Update PI Boss Timer" shortcut on the desktop; later runs update.
#
# First install, in PowerShell:
#   & ([scriptblock]::Create((Invoke-RestMethod https://raw.githubusercontent.com/re-vc/pi-bosstimer/main/update.ps1)))
param([switch]$Quiet)

$ErrorActionPreference = 'Stop'
$Repo = 're-vc/pi-bosstimer'
$Dir = Join-Path $env:LOCALAPPDATA 'PI_BossTimer'
$Ext = Join-Path $Dir 'extension'
$Ua = @{ 'User-Agent' = 'pi-bosstimer-updater' }
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

function Say([string]$Text, [string]$Color = 'Gray') { Write-Host $Text -ForegroundColor $Color }
# (return, never exit: run with the one-liner, exit would close the PowerShell window)
function Pause-End { if (-not $Quiet) { Start-Sleep -Seconds 6 } }

function Add-Shortcut {
  $lnk = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Update PI Boss Timer.lnk'
  if (Test-Path $lnk) { return }
  $sh = New-Object -ComObject WScript.Shell
  $s = $sh.CreateShortcut($lnk)
  $s.TargetPath = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
  $s.Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$Dir\update.ps1`""
  $s.WorkingDirectory = $Dir
  $s.Description = 'Downloads the newest PI Boss Timer'
  $ico = Join-Path $Ext 'icons\icon.ico'
  if (Test-Path $ico) { $s.IconLocation = $ico }
  $s.Save()
  Say "Put 'Update PI Boss Timer' on your desktop."
}

$tmp = $null
try {
  Say 'PI Boss Timer updater' 'Yellow'
  $mf = Join-Path $Ext 'manifest.json'
  $installed = $null
  if (Test-Path $mf) { $installed = (Get-Content $mf -Raw -Encoding UTF8 | ConvertFrom-Json).version }

  $rel = Invoke-RestMethod "https://api.github.com/repos/$Repo/releases/latest" -Headers $Ua
  $latest = $rel.tag_name -replace '^v', ''
  $asset = $rel.assets | Where-Object { $_.name -like 'pi-bosstimer-*.zip' } | Select-Object -First 1
  if (-not $asset) { throw "Release v$latest has no pi-bosstimer-*.zip to download." }

  if ($installed -and ([version]$installed -ge [version]$latest)) {
    Say "Up to date (v$installed)." 'Green'
    Add-Shortcut
    Pause-End; return
  }

  Say ("Downloading v$latest" + $(if ($installed) { " (you have v$installed)" } else { '' }) + ' ...')
  $tmp = Join-Path ([IO.Path]::GetTempPath()) ('pbt-' + [guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path $tmp | Out-Null
  $zip = Join-Path $tmp 'release.zip'
  Invoke-WebRequest $asset.browser_download_url -OutFile $zip -UseBasicParsing -Headers $Ua
  Expand-Archive -Path $zip -DestinationPath (Join-Path $tmp 'x') -Force
  $new = Join-Path $tmp 'x\extension'
  if (-not (Test-Path (Join-Path $new 'manifest.json'))) { throw 'The download has no extension\manifest.json.' }

  # over the folder Opera has loaded (it must stay the same folder); manifest.json last: the extension reloads
  # when its version on disk changes, by then everything else is in place
  New-Item -ItemType Directory -Path $Ext -Force | Out-Null
  robocopy $new $Ext /MIR /XF manifest.json /R:2 /W:1 /NJH /NJS /NFL /NDL /NP | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "Copying the files failed (robocopy code $LASTEXITCODE)." }
  Copy-Item (Join-Path $new 'manifest.json') $mf -Force
  $upd = Join-Path $tmp 'x\update.ps1'
  if (Test-Path $upd) { Copy-Item $upd (Join-Path $Dir 'update.ps1') -Force }
  Add-Shortcut

  if ($installed) {
    Say "Updated to v$latest. Opera picks it up within a minute (the panel comes back by itself)." 'Green'
  } else {
    Set-Clipboard -Value $Ext
    Say "Installed v$latest to $Ext" 'Green'
    Say 'Once in Opera: opera://extensions -> Developer mode on -> Load unpacked -> pick that folder' 'Yellow'
    Say '(the path is on your clipboard: paste it into the folder box). Then reload the game tab.' 'Yellow'
    Start-Process explorer.exe $Dir
    if (-not $Quiet) { Start-Sleep -Seconds 20 }
  }
  Pause-End; return
} catch {
  Say "Update failed: $($_.Exception.Message)" 'Red'
  Pause-End; return
} finally {
  if ($tmp -and (Test-Path $tmp)) { Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue }
}
