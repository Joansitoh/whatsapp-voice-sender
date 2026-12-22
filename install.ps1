# Installs WhatsApp Voice Sender in WhatsApp Desktop, for the current user only:
#   irm https://raw.githubusercontent.com/Joansitoh/whatsapp-voice-sender/main/install.ps1 | iex
# Uninstall it from Windows Settings > Apps.
& {
    $ErrorActionPreference = 'Stop'
    $ProgressPreference = 'SilentlyContinue' # the progress bar makes downloads very slow in Windows PowerShell
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

    $es = (Get-UICulture).TwoLetterISOLanguageName -eq 'es'
    $url = 'https://github.com/Joansitoh/whatsapp-voice-sender/releases/latest/download/VoiceSenderSetup.exe'
    if ($env:VOICE_SENDER_SETUP_URL) { $url = $env:VOICE_SENDER_SETUP_URL } # used by tests

    if (-not $env:VOICE_SENDER_TEST_DIR -and (Get-Process WhatsApp.Root -ErrorAction SilentlyContinue)) {
        if ($es) { $question = 'WhatsApp se va a cerrar y volver a abrir. Pulsa Intro para continuar o Ctrl+C para cancelar' }
        else { $question = 'WhatsApp will close and open again. Press Enter to continue or Ctrl+C to cancel' }
        Read-Host $question | Out-Null
    }

    $folder = Join-Path ([IO.Path]::GetTempPath()) ('voice-sender-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory $folder | Out-Null
    try {
        if ($es) { Write-Host 'Descargando Voice Sender...' } else { Write-Host 'Downloading Voice Sender...' }
        $setup = Join-Path $folder 'VoiceSenderSetup.exe'
        Invoke-WebRequest $url -OutFile $setup -UseBasicParsing
        & $setup --silent | Out-Host
        if ($LASTEXITCODE -ne 0) {
            if ($es) { Write-Host 'No se ha podido instalar.' -ForegroundColor Red }
            else { Write-Host 'Installation failed.' -ForegroundColor Red }
        }
    } finally {
        Remove-Item $folder -Recurse -Force -ErrorAction SilentlyContinue
    }
}
