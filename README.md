<p align="center">
  <img src="store-assets/src/icons/icon.svg" width="96" height="96" alt="WhatsApp Voice Sender logo">
</p>

<h1 align="center">WhatsApp Voice Sender</h1>

<p align="center">
  <strong>Send any audio file as a native voice note on WhatsApp Web.</strong><br>
  Sound library, waveform trimming, volume, speed and pitch, right inside your chats.
</p>

<p align="center">
  <a href="extension/manifest.json"><img src="https://img.shields.io/github/manifest-json/v/Joansitoh/whatsapp-voice-sender?filename=extension%2Fmanifest.json&label=version&color=21c063" alt="Version"></a>
  <img src="https://img.shields.io/badge/Manifest-V3-21c063" alt="Manifest V3">
  <img src="https://img.shields.io/badge/Chrome-extension-4285F4?logo=googlechrome&logoColor=white" alt="Chrome extension">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
</p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#installation">Installation</a> ·
  <a href="#usage">Usage</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#development">Development</a> ·
  <a href="#privacy">Privacy</a>
</p>

<p align="center">
  <img src="store-assets/png/marquee-1400x560-en.png" alt="WhatsApp Voice Sender: any audio as a voice note" width="100%">
</p>

## Why

WhatsApp Web only lets you send voice notes by recording them live. Sharing an audio file attaches it as a document, and the recipient sees a file instead of a voice note. **WhatsApp Voice Sender** feeds the file through a virtual microphone so WhatsApp records it as if you had spoken it. The recipient gets a regular voice note, with the waveform and the play button they expect.

## Features

| | |
|---|---|
| 🎙️ **Native voice notes** | Audio is played into a virtual microphone and recorded by WhatsApp itself. No re-uploading, no attachments. |
| 📚 **Sound library** | Trending clips, search, favorites and recents in a panel next to the chat. |
| ✂️ **Waveform trimming** | Drag the start and end handles, zoom, and preview (spacebar plays and pauses). |
| 🔊 **Volume up to 200%** | Peak normalization and a lookahead limiter keep loud clips from distorting. |
| 🐿️ **Speed & pitch** | 0.75× to 2×, from a deep voice to a chipmunk voice. The preview matches what gets sent. |
| 🖱️ **Drag & drop / paste** | Drop or paste an audio file straight into the chat. |
| ⌨️ **Keyboard shortcut** | `Alt+Shift+V` opens the library from anywhere. You can rebind it at `chrome://extensions/shortcuts`. |
| 🎧 **Listen mode** | Optionally hear the audio while it is being recorded. |
| ⚡ **Auto-send** | Recording stops and the note is sent as soon as the audio ends. |
| 🌍 **Localized** | English and Spanish. |

Supported formats: **MP3, WAV, OGG, M4A, AAC, FLAC**, and anything else the Web Audio API can decode.

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="store-assets/png/screenshot-1-send-en.png" alt="Send any audio as a real voice note"></td>
    <td width="50%"><img src="store-assets/png/screenshot-2-library-en.png" alt="Sound library with favorites and recents"></td>
  </tr>
  <tr>
    <td align="center"><sub>Sends as a real voice note</sub></td>
    <td align="center"><sub>Sound library</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="store-assets/png/screenshot-3-trim-en.png" alt="Waveform trim editor"></td>
    <td width="50%"><img src="store-assets/png/screenshot-4-effects-en.png" alt="Volume, speed and pitch effects"></td>
  </tr>
  <tr>
    <td align="center"><sub>Waveform trim editor</sub></td>
    <td align="center"><sub>Volume, speed & pitch</sub></td>
  </tr>
  <tr>
    <td colspan="2"><img src="store-assets/png/screenshot-5-files-en.png" alt="Use your own audio files"></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><sub>Your own files, by drag & drop or paste</sub></td>
  </tr>
</table>

## Installation

### From source (developer mode)

1. Download or clone this repository:
   ```bash
   git clone https://github.com/Joansitoh/whatsapp-voice-sender.git
   ```
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (toggle in the top-right corner).
4. Click **Load unpacked** and select the `extension/` folder.
5. Open or reload [WhatsApp Web](https://web.whatsapp.com).

## Usage

1. Open [WhatsApp Web](https://web.whatsapp.com) and select a conversation.
2. Click the **Voice Sender** button in the compose toolbar, next to the mic. You can also press `Alt+Shift+V`.
3. Choose a sound from the library, or upload, drag or paste your own audio file.
4. Optionally trim the clip and adjust volume, speed or pitch.
5. Click **Send**. The extension takes over the microphone, WhatsApp records the clip, and the note is sent automatically when playback ends.

> [!TIP]
> Leave the message box empty before sending. WhatsApp hides the mic button while there is text in it.

## How it works

```
Audio file (base64)
      │
      ▼
injector.js decodes, mixes to mono and pre-renders the clip
(trim → normalize to -3 dBFS → volume → speed → fades → limiter ≤ -1 dBFS)
      │
      ▼
BufferSource → MediaStreamDestination  (device-less AudioContext unless "listen" is on)
      │                        │
      ▼                        ▼
Optional speaker output   getUserMedia / MediaRecorder intercept
                                   │
                                   ▼
                         WhatsApp records the stream
                                   │
                                   ▼
                         Auto-stop + send on audio end
```

The injector script (`js/injector.js`) runs in the page's main world and intercepts `navigator.mediaDevices.getUserMedia` and `window.MediaRecorder`. It replaces the real microphone stream with the audio file's stream, so WhatsApp's own recorder produces the voice note.

### Audio quality

The clip is rendered offline before recording, so the realtime graph does no per-sample work. Peaks are normalized to -3 dBFS. That leaves headroom for WhatsApp's low-bitrate Opus encoder, which otherwise overshoots and crackles on playback. When volume is above 100%, a lookahead limiter caps peaks at -1 dBFS.

When Chrome supports `AudioContext({ sinkId: { type: 'none' } })`, the send runs without touching the output device. That way, speaker-driver underruns (Bluetooth, PipeWire, Windows audio enhancements) can't get into the note. If that context doesn't advance, it falls back to the normal output device.

### Resilience to WhatsApp updates

Selectors are layered: stable attributes come first, then language-independent icon and label scoring. If the native button can't be cloned, a plain fallback button is used instead. If a WhatsApp update hides the inline button anyway, the keyboard shortcut and the popup still open the library.

## Development

Requires [Node.js](https://nodejs.org).

```bash
npm install
npm test               # unit tests for js/wvs-core.js (audio DSP + matching helpers)
npm run build          # optional version bump, then zip to outputs/
npm run store-assets   # render Chrome Web Store images to store-assets/png/
```

`build.js` asks whether to bump the version (in `manifest.json` and `package.json`). It then zips `extension/` into `outputs/whatsapp-voice-sender-v<version>-<branch>-<hash>.zip`, ready for the Chrome Web Store. There is no minification step.

`store-assets/render.js` uses a local headless Chrome or Edge. Set `CHROME_PATH` if yours isn't in a standard location.

The logo sources live in `store-assets/src/icons/`. `icon.svg` is used for 48 and 128 px. `icon-16.svg` and `icon-32.svg` are pixel-aligned variants that keep the bars sharp in the toolbar.

### Project structure

```
whatsapp-voice-sender/
├── extension/                 # Extension source (load this folder unpacked)
│   ├── manifest.json          # MV3 manifest
│   ├── popup.html             # Extension popup UI
│   ├── js/
│   │   ├── wvs-core.js        # Pure shared helpers (DSP, renderClip, scoring), unit-tested
│   │   ├── dom-helpers.js     # WhatsApp DOM selectors + utility functions
│   │   ├── trim-dialog.js     # Trim dialog (waveform, drag, preview)
│   │   ├── library.js         # Sound library, favorites, uploads, toasts
│   │   ├── whatsnew.js        # "What's new" dialog fed by changelog.json
│   │   ├── content.js         # Content script orchestration (send flow, button injection)
│   │   ├── injector.js        # Page script (getUserMedia/MediaRecorder interception)
│   │   ├── background.js      # Service worker: catalog search, downloads, shortcut
│   │   └── popup.js           # Popup settings
│   ├── css/content.css        # Inline button, library and dialog styles
│   ├── svg/                   # Icons for the inline button
│   ├── _locales/              # i18n messages (en, es)
│   └── icons/                 # Extension icons (16/32/48/128 px)
├── store-assets/
│   ├── src/assets.html        # Store images source (screenshots, marquee, promo tile)
│   ├── src/icons/             # Logo SVG sources
│   ├── png/                   # Rendered store images
│   └── render.js              # Headless Chrome renderer
├── test/                      # Unit tests
├── build.js                   # Version bump + zip to outputs/
└── package.json
```

`injector.js` and `wvs-core.js` run in the page's main world. The other content scripts run in the extension's isolated world and share a `window.wvs` namespace.

## Privacy

- Audio is processed **locally in your browser**. There is no backend, no account and no analytics.
- Your uploaded sounds, favorites and recents are stored only on your device, in extension storage.
- The trending library loads public clips from [Myinstants](https://www.myinstants.com). That is the only third-party host the extension talks to besides WhatsApp Web.
- The microphone stream is replaced by the selected audio. Your real microphone is never recorded.

## Troubleshooting

| Problem | Fix |
|---|---|
| The button doesn't appear | Reload WhatsApp Web. If it is still missing, use `Alt+Shift+V` or the extension popup. |
| "Microphone button not found" | Open a chat first and clear any text in the message box. |
| Sent note crackles or clips | Lower the volume below 100%, or update to the latest version. |

## Contributing

Issues and pull requests are welcome. Before opening a PR:

1. Run `npm test` and make sure it passes.
2. Load the unpacked extension and try a full send on WhatsApp Web.
3. Add any new user-facing strings to both `_locales/en` and `_locales/es`.

## Disclaimer

This is an unofficial project. It is **not affiliated with, endorsed by, or sponsored by WhatsApp, Meta, or Myinstants**. WhatsApp is a trademark of WhatsApp LLC. Use it in accordance with WhatsApp's Terms of Service.

## License

[MIT](LICENSE) © Joansitoh
