# Installs, updates and uninstalls into a throwaway WebView2 profile, never into the
# real WhatsApp. Run after building: powershell -File installer\test.ps1
param([string]$Setup = "$PSScriptRoot\..\outputs\setup\VoiceSenderSetup.exe")
$ErrorActionPreference = 'Stop'

$Setup = (Resolve-Path $Setup).Path
$dir = Join-Path $env:TEMP "voice-sender-test-$PID"
$key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\WhatsAppVoiceSender.Test'
$prefs = "$dir\profile\EBWebView\Default\Secure Preferences"
$env:VOICE_SENDER_TEST_DIR = $dir

function Assert($condition, $message) {
    if (-not $condition) { throw "FAILED: $message" }
    "ok: $message"
}
function Invoke-Setup([string]$exe, [string[]]$arguments) {
    & $exe @arguments | ForEach-Object { "   $_" } | Out-Host
    $LASTEXITCODE
}
function Test-Registered([string]$id) {
    $settings = (Get-Content $prefs -Raw -Encoding UTF8 | ConvertFrom-Json).extensions.settings
    # Chromium leaves an empty entry behind after removing an extension.
    [bool]$settings.$id.path
}

try {
    New-Item -ItemType Directory $dir | Out-Null
    Assert ((Invoke-Setup $Setup '--silent') -eq 0) 'install exits with 0'
    $entry = Get-ItemProperty $key
    $manifest = Get-Content "$dir\app\extension\manifest.json" -Raw | ConvertFrom-Json
    Assert ($entry.DisplayVersion -eq $manifest.version) 'uninstall entry has the extension version'
    Assert (Test-Path "$dir\app\extension\desktop.json") 'desktop marker is written'
    Assert (Test-Registered $entry.ExtensionId) 'extension is saved in the profile'

    # Installing again is what an update does. The user's library must survive.
    $library = "$dir\profile\EBWebView\Default\Local Extension Settings\$($entry.ExtensionId)"
    New-Item -ItemType Directory $library -Force | Out-Null
    Set-Content "$library\test-marker" 'x'
    Assert ((Invoke-Setup $Setup '--silent') -eq 0) 'reinstall exits with 0'
    Assert ((Get-ItemProperty $key).ExtensionId -eq $entry.ExtensionId) 'extension id does not change'
    Assert (Test-Path "$library\test-marker") 'extension data survives'

    Assert ((Invoke-Setup $entry.DisplayIcon '--uninstall', '--silent') -eq 0) 'uninstall exits with 0'
    Assert (-not (Test-Registered $entry.ExtensionId)) 'extension is removed from the profile'
    Assert (-not (Test-Path "$library\test-marker")) 'extension data is deleted'
    Assert (-not (Test-Path $key)) 'uninstall entry is removed'
    for ($i = 0; (Test-Path "$dir\app") -and $i -lt 40; $i++) { Start-Sleep -Milliseconds 250 }
    Assert (-not (Test-Path "$dir\app")) 'installed files are removed'
    'All installer tests passed.'
} finally {
    Remove-Item Env:VOICE_SENDER_TEST_DIR
    Remove-Item $key -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue
}
