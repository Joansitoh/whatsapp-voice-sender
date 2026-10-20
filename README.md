# WhatsApp Voice Sender

Chrome extension that lets you send any audio file as a **real voice note** on WhatsApp Web.

## Features

- **Virtual microphone relay** — audio is played internally and captured as if it were your voice
- **Trim dialog** — visual waveform with drag handles to select start/end, plus preview playback
- **Volume control** — adjustable gain (10%–200%) with real-time preview
- **Speed & pitch** — 0.75×–2× playback (chipmunk / deep voice), previewed exactly as sent
- **Keyboard shortcut** — `Alt+Shift+V` (rebindable at `chrome://extensions/shortcuts`) or the popup's "Open library" button
- **Listen mode** — optionally hear the audio while it's being recorded
- **Inline button** — injected directly into the WhatsApp Web compose toolbar
- **Auto-send** — automatically stops recording and sends when the audio finishes
- Supported formats: MP3, WAV, OGG, M4A, AAC, FLAC, and any format decodable by the Web Audio API

## Installation

### From source (developer mode)

1. Download or clone this repository
2. Open `chrome://extensions` in Chrome
3. Enable **Developer mode** (top-right toggle)
4. Click **Load unpacked** and select the `extension/` folder

### Build for distribution

```bash
npm install
npm run build
```

This minifies JS, copies assets, and produces a zip in the project root. Load `dist/` as an unpacked extension, or upload the zip to the Chrome Web Store.

## Usage

1. Open [WhatsApp Web](https://web.whatsapp.com) and select a conversation
2. Click the WVS button in the compose toolbar (next to the mic/emoji buttons)
3. Adjust volume or toggle listen mode if needed
4. Click **Select audio** and choose an audio file
5. Use the trim dialog to select a range (optional), then click **Send**
6. The extension intercepts `getUserMedia`/`MediaRecorder`, plays the audio through a virtual stream, and WhatsApp records it as a voice note
7. When playback ends, the recording is automatically stopped and sent

## How it works

```
Audio file (base64)
      │
      ▼
injector.js decodes via AudioContext
      │
      ▼
BufferSource → GainNode → MediaStreamDestination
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

The content script is split into three files that share a `window.wvs` namespace:
- `js/dom-helpers.js` — WhatsApp DOM selectors and utility functions
- `js/trim-dialog.js` — audio waveform visualization and trim dialog
- `js/content.js` — orchestration: send flow, button injection, bootstrap

The injector script (`js/injector.js`) runs in the page's main world to intercept `navigator.mediaDevices.getUserMedia` and `window.MediaRecorder`, replacing the real microphone stream with the audio file's stream.

## Project structure

```
whatsapp-voice-sender/
├── extension/                 # Extension source
│   ├── manifest.json          # MV3 manifest
│   ├── popup.html             # Extension popup UI
│   ├── js/
│   │   ├── dom-helpers.js     # WhatsApp DOM selectors + utility functions
│   │   ├── trim-dialog.js     # Audio trim dialog (waveform, drag, preview)
│   │   ├── content.js         # Content script orchestration (send flow, button injection)
│   │   ├── injector.js        # Page script (getUserMedia/MediaRecorder interception)
│   │   └── popup.js           # Popup i18n initialization
│   ├── css/
│   │   └── content.css        # Inline button + trim dialog styles
│   ├── svg/                   # Icons for the inline button
│   ├── _locales/              # i18n messages (en, es)
│   └── icons/                 # Extension icons (16/32/48/128px)
├── build.js                   # Build script (minify + zip)
├── package-extension.bat      # Packaging script for Windows
├── package.json
└── README.md
```

## Notes

- **Microphone permission**: Chrome requires microphone permission for `getUserMedia`. The extension uses it to route audio through the virtual microphone pipeline — no real microphone input is captured.
- **Active chat**: You must have a conversation open in WhatsApp Web before sending.
- **WhatsApp Web updates**: Selectors are layered (stable attributes → language-independent icon/label scoring), with a plain fallback button when the native one can't be cloned. If WhatsApp still changes enough to hide the inline button, the keyboard shortcut and popup keep the library reachable.

## License

MIT
