<div align="center">

<img src="store-assets/src/icons/icon.svg" width="96" height="96" alt="WhatsApp Voice Sender logo">

# WhatsApp Voice Sender

**Send any audio file as a real voice note, on WhatsApp Web and WhatsApp Desktop.**

[![Add to Chrome](https://img.shields.io/badge/Add_to_Chrome-21c063?style=for-the-badge&logo=chromewebstore&logoColor=white)](https://chromewebstore.google.com/detail/whatsapp-voice-sender/iidemdecbafephckoakgaabkcepdomcc)
[![Install on Windows](https://img.shields.io/badge/Install_on_Windows-0078D4?style=for-the-badge)](#whatsapp-desktop-windows)

[![Chrome Web Store version](https://img.shields.io/chrome-web-store/v/iidemdecbafephckoakgaabkcepdomcc?style=flat-square&label=web%20store&color=21c063)](https://chromewebstore.google.com/detail/whatsapp-voice-sender/iidemdecbafephckoakgaabkcepdomcc)
[![Users](https://img.shields.io/chrome-web-store/users/iidemdecbafephckoakgaabkcepdomcc?style=flat-square&color=21c063)](https://chromewebstore.google.com/detail/whatsapp-voice-sender/iidemdecbafephckoakgaabkcepdomcc)
[![Rating](https://img.shields.io/chrome-web-store/rating/iidemdecbafephckoakgaabkcepdomcc?style=flat-square&color=21c063)](https://chromewebstore.google.com/detail/whatsapp-voice-sender/iidemdecbafephckoakgaabkcepdomcc/reviews)
[![MIT license](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](LICENSE)

[Install](#install) · [Usage](#usage) · [Features](#features) · [Troubleshooting](#troubleshooting) · [How it works](#how-it-works) · [Development](#development)

<img src="store-assets/png/marquee-1400x560-en.png" alt="WhatsApp Voice Sender: any audio as a voice note" width="100%">

</div>

If you attach an audio file in WhatsApp, the other person gets a file. Voice Sender makes WhatsApp record that audio as if you had spoken it, so they get a regular voice note, with its waveform and play button.

## Install

| You use | Install it with |
|---|---|
| **WhatsApp Web** in Chrome, Edge, Brave or another Chromium browser | [Chrome Web Store](#whatsapp-web) |
| **WhatsApp Desktop** on Windows 10 or 11 | [One command or an installer](#whatsapp-desktop-windows) |

They are independent. If you use both, install both.

### WhatsApp Web

1. Open **[WhatsApp Voice Sender in the Chrome Web Store](https://chromewebstore.google.com/detail/whatsapp-voice-sender/iidemdecbafephckoakgaabkcepdomcc)** and click **Add to Chrome**.
2. Open [WhatsApp Web](https://web.whatsapp.com), or reload it if it was already open.

The browser keeps it up to date.

<details>
<summary>Install it manually, without the store</summary>

1. Download `whatsapp-voice-sender-v<version>.zip` from the [latest release](https://github.com/Joansitoh/whatsapp-voice-sender/releases/latest) and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the unzipped folder.
4. Reload WhatsApp Web.

This copy doesn't update itself. Don't keep it enabled together with the store version.

</details>

### WhatsApp Desktop (Windows)

You need [WhatsApp from the Microsoft Store](https://apps.microsoft.com/detail/9NKSQGP7F2NH), opened at least once. You **don't** need administrator rights.

Open **PowerShell** and run:

```powershell
irm https://raw.githubusercontent.com/Joansitoh/whatsapp-voice-sender/main/install.ps1 | iex
```

> [!IMPORTANT]
> WhatsApp closes and opens again during the installation. Finish any call or unsent message first.

<details>
<summary>Use the installer instead of the command</summary>

Download [`VoiceSenderSetup.exe`](https://github.com/Joansitoh/whatsapp-voice-sender/releases/latest/download/VoiceSenderSetup.exe) and open it. The file is not signed, so Windows may show "Windows protected your PC". To continue, click **More info** and then **Run anyway**.

</details>

- **Update:** the sound library tells you when there is a new version. Run the command or the new installer again. Your sounds and settings are kept.
- **Uninstall:** go to **Windows Settings > Apps > Installed apps > WhatsApp Voice Sender**. This also deletes your sound library.

## Usage

1. Open a chat and leave the message box empty. WhatsApp hides the mic button while there is text in it.
2. Click the **Voice Sender** button next to the mic, or press `Alt+Shift+V`.
3. Choose a sound from the library, or upload, drop or paste your own.
4. Trim it and adjust volume, speed or pitch if you want.
5. Click **Send**. WhatsApp records the clip and the note is sent when it ends.

The settings button at the top of the library sets the defaults for every note: normalize volume, fade in, fade out, trim silence, and listen while sending. In Chrome, they are also in the extension's toolbar popup, and you can change the shortcut at `chrome://extensions/shortcuts`.

## Features

| | |
|---|---|
| 🎙️ **Native voice notes** | WhatsApp itself records the audio. Nothing is sent as an attachment. |
| 📚 **Sound library** | Trending clips, search, favorites and recents in a panel next to the chat. |
| 📁 **Your own sounds** | Upload files or whole folders, or drop or paste an audio file into the chat. |
| ✂️ **Waveform trimming** | Drag the start and end handles, zoom, and preview. The spacebar plays and pauses. |
| 🔊 **Volume up to 200%** | Loud clips are normalized and limited so they don't distort. |
| 🐿️ **Speed and pitch** | From 0.75× (deep voice) to 2× (chipmunk). The preview matches what gets sent. |
| 🎧 **Listen mode** | Optionally hear the audio while it is being recorded. |
| ⚡ **Sends itself** | After you click Send, the note goes out as soon as the audio ends. |
| ⌨️ **Keyboard shortcut** | `Alt+Shift+V` opens the library. |
| 🌍 **Two languages** | English and Spanish. |

It accepts **MP3, WAV, OGG, M4A, AAC, FLAC** and any other format the browser can decode, up to 12 MB per file.

<table>
  <tr>
    <td width="50%"><img src="store-assets/png/screenshot-1-send-en.png" alt="Send any audio as a real voice note"></td>
    <td width="50%"><img src="store-assets/png/screenshot-2-library-en.png" alt="Sound library with favorites and recents"></td>
  </tr>
  <tr>
    <td width="50%"><img src="store-assets/png/screenshot-3-trim-en.png" alt="Waveform trim editor"></td>
    <td width="50%"><img src="store-assets/png/screenshot-4-effects-en.png" alt="Volume, speed and pitch effects"></td>
  </tr>
</table>

## Troubleshooting

| Problem | Fix |
|---|---|
| The button doesn't appear | Reload WhatsApp after installing. Open a chat and clear the message box. If it is still missing, press `Alt+Shift+V`. |
| "Microphone button not found" | Open a chat first and clear any text in the message box. |
| The note crackles or distorts | Lower the volume below 100%, or update to the latest version. |
| The installer asks you to open WhatsApp once | Open WhatsApp, wait for it to load, and run the installer again. |
| It disappeared from WhatsApp Desktop | Reinstalling or resetting WhatsApp clears its extensions. Run the installer again. |

## Privacy

- Audio is processed **on your device**. There is no backend, account or analytics.
- Uploaded sounds, favorites and recents stay in the extension's storage on your device. Settings use Chrome's synced storage, so Chrome may sync them between your own devices.
- Trending clips and searches are loaded from [Myinstants](https://www.myinstants.com).
- On WhatsApp Desktop only, the extension asks GitHub at most once a day whether there is a new version.
- Your real microphone is not used when you send a clip.

## How it works

```mermaid
flowchart LR
    A[Audio file] --> B["Decode and render<br>trim, volume, speed, fades, limiter"]
    B --> C[Virtual microphone]
    C --> D[WhatsApp records it]
    D --> E[Voice note sent]
    B -.->|optional| F[Your speakers]
```

`extension/js/injector.js` runs in the page and intercepts `getUserMedia` and `MediaRecorder`. While a note is being sent, WhatsApp receives the audio file instead of the microphone. The rest of the time, your microphone works as usual.

### Audio quality

The clip is rendered offline before recording, so the realtime graph does no per-sample work. Peaks are normalized to -3 dBFS. That leaves headroom for WhatsApp's low-bitrate Opus encoder, which otherwise overshoots and crackles on playback. When volume is above 100%, a lookahead limiter caps peaks at -1 dBFS.

When Chrome supports `AudioContext({ sinkId: { type: 'none' } })`, the send runs without touching the output device. That way, speaker-driver underruns (Bluetooth, PipeWire, Windows audio enhancements) can't get into the note. If that context doesn't advance, it falls back to the normal output device.

### WhatsApp Desktop

WhatsApp for Windows is WhatsApp Web inside Microsoft Edge WebView2, so both platforms run the same extension. The installer:

1. Copies the extension to `%LOCALAPPDATA%\WhatsAppVoiceSender`.
2. Registers it in WhatsApp's WebView2 profile with the official [`AddBrowserExtensionAsync`](https://learn.microsoft.com/dotnet/api/microsoft.web.webview2.core.corewebview2profile.addbrowserextensionasync) API. WebView2 remembers it, so it loads however you open WhatsApp.
3. Adds an entry to Windows' installed apps so you can uninstall it.

It doesn't modify WhatsApp's program files, open debugging ports or change system settings.

### When WhatsApp changes

The extension finds WhatsApp's buttons by stable attributes first, and then by icons and labels in several languages. If it can't place its own button, the keyboard shortcut still opens the library.

## Development

You need [Node.js](https://nodejs.org), and the [.NET SDK](https://dotnet.microsoft.com/download) 8 or later for the desktop installer.

```bash
npm install
npm test               # audio processing and matching helpers
npm run build          # asks for a version bump, then zips extension/ into outputs/
npm run build:setup    # builds outputs/setup/VoiceSenderSetup.exe (Windows)
npm run test:setup     # installs, updates and uninstalls in a temporary profile (Windows)
npm run store-assets   # renders the Chrome Web Store images
```

| Path | Contents |
|---|---|
| `extension/` | The extension, shared by Chrome and WhatsApp Desktop |
| `installer/` | The Windows installer (C#, .NET Framework 4.8) |
| `install.ps1` | The one-command install |
| `test/` | Unit tests |
| `store-assets/` | Chrome Web Store images and their source |

`VoiceSenderSetup.exe` also accepts `--silent` and `--uninstall`.

**To publish a version**, bump it with `npm run build`, add it to `extension/js/changelog.json`, commit, and push a matching tag such as `v1.5.0`. GitHub Actions then creates the release with the Chrome zip and the desktop installer.

## Contributing

Issues and pull requests are welcome. Before opening a PR:

1. Run `npm test`, and `npm run test:setup` if you changed the installer.
2. Load the extension and send a voice note to yourself.
3. Add new user-facing text to both `_locales/en` and `_locales/es`.

## Disclaimer

This is an unofficial project. It is **not affiliated with, endorsed by, or sponsored by WhatsApp, Meta or Myinstants**. WhatsApp is a trademark of WhatsApp LLC. WhatsApp's terms don't allow unofficial apps, so use it at your own risk.

## Credits

The microphone icon is from [MingCute](https://github.com/Richard9394/MingCute) (Apache 2.0).

## License

[MIT](LICENSE) © Joansitoh
