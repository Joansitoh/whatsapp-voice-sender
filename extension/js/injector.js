(function () {
  'use strict';

  const LOG = (...args) => console.debug('[WVSI]', ...args);

  const originalUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  const OriginalMediaRecorder = window.MediaRecorder;

  let pendingAudio = null;

  window.addEventListener('message', async ({ source, data }) => {
    if (source !== window || !data) return;

    if (data.type === 'WVS_PREPARE_AUDIO') {
      try {
        const binary = atob(data.audioData);
        const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
        const audioCtx = new AudioContext();
        const audioBuffer = await audioCtx.decodeAudioData(bytes.buffer);

        const dest = audioCtx.createMediaStreamDestination();
        const gain = audioCtx.createGain();
        gain.gain.value = Math.max(0, data.volume ?? 1);
        const source = audioCtx.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(gain).connect(dest);
        if (data.listen) gain.connect(audioCtx.destination);

        const trimStart = typeof data.startTime === 'number' ? data.startTime : 0;
        const trimEnd   = typeof data.endTime   === 'number' ? data.endTime   : audioBuffer.duration;

        pendingAudio = { audioCtx, source, dest, duration: audioBuffer.duration, started: false, trimStart, trimEnd };

        handleActiveIntercepts();
        LOG('Audio prepared, duration:', audioBuffer.duration.toFixed(1), 's');
        window.postMessage({ type: 'WVS_AUDIO_READY', duration: audioBuffer.duration }, '*');
      } catch (err) {
        LOG('Error preparing audio:', err);
        handleDeactiveIntercepts();
        window.postMessage({ type: 'WVS_ERROR', error: err.message }, '*');
      }
    }

    if (data.type === 'WVS_CANCEL') {
      handleDeactiveIntercepts();
      try { pendingAudio?.audioCtx.close(); } catch {}
      pendingAudio = null;
    }
  });

  const handleStartAudioPlayback = () => {
    if (!pendingAudio || pendingAudio.started) return;
    pendingAudio.started = true;
    const { source, trimStart, trimEnd } = pendingAudio;
    const trimDuration = trimEnd - trimStart;

    source.start(0, trimStart, trimDuration);
    source.onended = () => {
      LOG('Audio ended');
      window.postMessage({ type: 'WVS_AUDIO_ENDED' }, '*');
    };

    LOG('Audio started, trimmed duration:', trimDuration.toFixed(1), 's');
    window.postMessage({ type: 'WVS_AUDIO_STARTED', duration: trimDuration }, '*');
  }

  const handleActiveIntercepts = () => {
    navigator.mediaDevices.getUserMedia = async function (constraints) {
      if (pendingAudio && !pendingAudio.started && constraints?.audio) {
        LOG('getUserMedia intercepted → returning audio stream');
        handleStartAudioPlayback();
        const stream = pendingAudio.dest.stream;
        handleDeactiveIntercepts();
        return stream;
      }
      return originalUserMedia(constraints);
    };

    window.MediaRecorder = new Proxy(OriginalMediaRecorder, {
      construct(Target, [stream, opts]) {
        if (pendingAudio && !pendingAudio.started) {
          LOG('MediaRecorder intercepted → replacing stream');
          handleStartAudioPlayback();
          const ourStream = pendingAudio.dest.stream;
          handleDeactiveIntercepts();
          return new Target(ourStream, opts);
        }
        return new Target(stream, opts);
      },
    });
  }

  const handleDeactiveIntercepts = () => {
    navigator.mediaDevices.getUserMedia = originalUserMedia;
    window.MediaRecorder = OriginalMediaRecorder;
  }
})();