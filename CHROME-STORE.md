# Chrome Web Store listing

## Short description

```
Send audio and sounds as native WhatsApp Web voice notes. Trim, library, favorites — all in the chat.
```

## Detailed description

```
Send any audio as a native voice note on WhatsApp Web. No re-recording, no extra apps.

Open a chat, click the Voice Sender button next to the mic, pick a file or a sound, trim it if you want, and send. It shows up like any other voice note.

What you can do
• Send MP3, WAV, OGG, M4A and similar files as voice notes
• Sound library in the chat: trending clips, search, favorites, and recents
• Save your own audios in Favorites and resend them later
• Trim with a waveform: start/end, zoom, preview (spacebar to play/pause)
• Volume up to 200% with a built-in limiter (no distortion), plus normalize, fade in/out, and silence trim
• Speed & pitch: chipmunk voice at 2× or a deep voice at 0.75×
• Drag & drop or paste an audio file straight into the chat
• Open the library from anywhere with Alt+Shift+V or the extension icon
• Optional listen-while-sending, from the extension icon in Chrome

Works on WhatsApp Web in Chrome. Your files are processed in the browser and stored only on this device (Favorites/Recents). If you use the trending library, clips are loaded from Myinstants. We don’t run our own upload server or collect your chats.

Unofficial. Not affiliated with WhatsApp, Meta, or Myinstants.
```

## Descripción corta (ES)

```
Envía audios y sonidos como notas de voz nativas en WhatsApp Web. Recorte, biblioteca y favoritos.
```

## Descripción detallada (ES)

```
Envía cualquier audio como nota de voz nativa en WhatsApp Web. Sin volver a grabar, sin extra apps.

Abre un chat, pulsa el botón de Voice Sender junto al micrófono, elige un archivo o un sonido, recórtalo si quieres y envía. Aparece como cualquier otra nota de voz.

Qué puedes hacer
• Enviar MP3, WAV, OGG, M4A y similares como notas de voz
• Biblioteca en el chat: tendencias, búsqueda, favoritos y recientes
• Guardar tus audios en Favoritos y reenviarlos cuando quieras
• Recortar con la onda: inicio/fin, zoom, vista previa (espacio para play/pausa)
• Volumen hasta 200% con limitador (sin distorsión), más normalizar, fades y recorte de silencio
• Velocidad y tono: voz de ardilla a 2× o voz grave a 0.75×
• Arrastra o pega un audio directamente en el chat
• Abre la biblioteca desde cualquier sitio con Alt+Shift+V o el icono de la extensión
• Opción de escuchar al enviar, desde el icono de la extensión en Chrome

Funciona en WhatsApp Web en Chrome. Tus archivos se procesan en el navegador y se guardan solo en este dispositivo (Favoritos/Recientes). Si usas la biblioteca de tendencias, los clips se cargan desde Myinstants. No tenemos servidor de subida ni recogemos tus chats.

No oficial. No está afiliada a WhatsApp, Meta ni Myinstants.
```

## Justificación de storage

```
Usamos chrome.storage para guardar solo datos de la extensión en el dispositivo del usuario, no chats de WhatsApp.

chrome.storage.sync: preferencias (normalizar, fades, recorte de silencio, volumen, escuchar al enviar) para que se apliquen al mandar una nota de voz y, si el usuario tiene Chrome Sync, se conserven entre equipos.

chrome.storage.local: biblioteca local (favoritos, recientes y audios subidos) y lastSeenVersion para el diálogo de novedades.

Sin este permiso no se pueden recordar ajustes ni la biblioteca. No se usa para analítica ni para enviar datos a un servidor nuestro.
```

## Justificación de unlimitedStorage

```
La biblioteca guarda en chrome.storage.local los audios que el usuario sube o marca (favoritos y recientes), en el propio dispositivo, para reenviarlos como notas de voz sin volver a elegir el archivo.

Un clip de unos segundos en base64 ya ocupa bastante; con varios favoritos se supera el límite por defecto de ~10 MB de storage. unlimitedStorage evita que Chrome borre o rechace esos audios.

El cupo está acotado en la extensión (hasta 80 favoritos y 30 recientes). No se usa para copiar el historial de WhatsApp ni para almacenar datos ajenos a la biblioteca y los ajustes.
```

## Justificación de permiso de host

```
https://web.whatsapp.com/* : la extensión solo funciona en WhatsApp Web. Inyecta el botón junto al micrófono, el recorte y la biblioteca, y reproduce el audio elegido como si fuera el micrófono para que WhatsApp lo grabe como nota de voz. Sin este host no hay producto.

https://*.myinstants.com/* y https://myinstants.com/* : solo cuando el usuario abre la pestaña Tendencias o busca un sonido. Descargamos el MP3 que el usuario elige para enviarlo como nota de voz. No rastreamos otras páginas ni leemos la cuenta de WhatsApp fuera de web.whatsapp.com.

No pedimos <all_urls>. No usamos estos hosts para publicidad ni analítica.
```

