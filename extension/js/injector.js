(function () {
  'use strict';

  if (window.__wvs_injector_active__) {
    console.log('[WVSI] Injector already active');
    return;
  }
  window.__wvs_injector_active__ = true;

  const LOG = (...args) => console.log('[WVSI]', ...args);

  const originalUserMedia = navigator.mediaDevices?.getUserMedia?.bind(navigator.mediaDevices);
  const OriginalMediaRecorder = window.MediaRecorder;

  let pendingAudio = null;
  let interceptsActive = false;
  let playbackRequested = false;
  let streamProvided = false;
  let fallbackTimer = null;

  window.addEventListener('message', async ({ source, data }) => {
    if (source !== window || !data) return;

    if (data.type === 'WVS_PING') {
      window.postMessage({ type: 'WVS_PONG' }, '*');
      return;
    }

    if (data.type === 'WVS_START_PLAYBACK') {
      LOG('WVS_START_PLAYBACK received');
      playbackRequested = true;
      clearTimeout(fallbackTimer);
      if (streamProvided) {
        handleStartAudioPlayback();
      }
      return;
    }

    if (data.type === 'WVS_PREPARE_AUDIO') {
      try {
        LOG('WVS_PREPARE_AUDIO received');
        playbackRequested = false;
        streamProvided = false;
        clearTimeout(fallbackTimer);

        // Clean up any previous pending session
        if (pendingAudio) {
          try { pendingAudio.audioCtx.close(); } catch {}
          pendingAudio = null;
        }

        const binary = atob(data.audioData);
        const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

        if (audioCtx.state === 'suspended') {
          LOG('AudioContext initial state is suspended, attempting resume...');
          try { await audioCtx.resume(); } catch (e) { LOG('Initial resume error:', e); }
        }

        const audioBuffer = await audioCtx.decodeAudioData(bytes.buffer);

        const dest = audioCtx.createMediaStreamDestination();
        const gain = audioCtx.createGain();
        gain.gain.value = Math.max(0, data.volume ?? 1);
        const bufferSource = audioCtx.createBufferSource();
        bufferSource.buffer = audioBuffer;
        bufferSource.connect(gain).connect(dest);
        if (data.listen) gain.connect(audioCtx.destination);

        const trimStart = typeof data.startTime === 'number' ? Math.max(0, data.startTime) : 0;
        const trimEnd   = typeof data.endTime   === 'number' ? Math.min(audioBuffer.duration, data.endTime) : audioBuffer.duration;

        pendingAudio = { audioCtx, source: bufferSource, dest, duration: audioBuffer.duration, started: false, trimStart, trimEnd };

        handleActiveIntercepts();
        LOG('Audio prepared, duration:', audioBuffer.duration.toFixed(1), 's (range:', trimStart.toFixed(1), '-', trimEnd.toFixed(1), ')');
        window.postMessage({ type: 'WVS_AUDIO_READY', duration: audioBuffer.duration }, '*');
      } catch (err) {
        LOG('Error preparing audio:', err);
        handleDeactiveIntercepts();
        window.postMessage({ type: 'WVS_ERROR', error: err.message }, '*');
      }
    }

    if (data.type === 'WVS_CANCEL' || data.type === 'WVS_CLEANUP') {
      LOG('Cleanup / cancel received');
      clearTimeout(fallbackTimer);
      handleDeactiveIntercepts();
      try { pendingAudio?.audioCtx.close(); } catch {}
      pendingAudio = null;
      playbackRequested = false;
      streamProvided = false;
    }
  });

  const handleStartAudioPlayback = async () => {
    if (!pendingAudio || pendingAudio.started) return;
    pendingAudio.started = true;
    clearTimeout(fallbackTimer);
    const { audioCtx, source, trimStart, trimEnd } = pendingAudio;

    try {
      if (audioCtx.state === 'suspended') {
        LOG('Resuming suspended AudioContext...');
        await audioCtx.resume();
      }
    } catch (err) {
      LOG('Error resuming AudioContext:', err);
    }

    const trimDuration = Math.max(0.1, trimEnd - trimStart);

    source.start(0, trimStart, trimDuration);
    source.onended = () => {
      LOG('Audio playback finished');
      window.postMessage({ type: 'WVS_AUDIO_ENDED', duration: trimDuration }, '*');
    };

    LOG('Audio started playing into virtual mic, trimmed duration:', trimDuration.toFixed(1), 's');
    window.postMessage({ type: 'WVS_AUDIO_STARTED', duration: trimDuration }, '*');
  };

  const handleActiveIntercepts = () => {
    if (interceptsActive) return;
    interceptsActive = true;

    if (navigator.mediaDevices && originalUserMedia) {
      navigator.mediaDevices.getUserMedia = async function (constraints) {
        if (pendingAudio && constraints?.audio) {
          LOG('getUserMedia intercepted → returning virtual audio stream');
          streamProvided = true;
          if (playbackRequested) {
            handleStartAudioPlayback();
          } else {
            // Safety fallback: start playback in 1.5s if WVS_START_PLAYBACK is delayed
            fallbackTimer = setTimeout(() => {
              if (pendingAudio && !pendingAudio.started) {
                LOG('Safety fallback: starting audio playback after getUserMedia delay');
                handleStartAudioPlayback();
              }
            }, 1500);
          }
          return pendingAudio.dest.stream;
        }
        return originalUserMedia(constraints);
      };
    }

    if (OriginalMediaRecorder) {
      window.MediaRecorder = new Proxy(OriginalMediaRecorder, {
        construct(Target, [stream, opts]) {
          if (pendingAudio) {
            LOG('MediaRecorder intercepted → replacing stream with virtual stream');
            streamProvided = true;
            if (playbackRequested) {
              handleStartAudioPlayback();
            }
            return new Target(pendingAudio.dest.stream, opts);
          }
          return new Target(stream, opts);
        },
      });
    }
  };

  const handleDeactiveIntercepts = () => {
    if (!interceptsActive) return;
    interceptsActive = false;
    clearTimeout(fallbackTimer);

    if (navigator.mediaDevices && originalUserMedia) {
      navigator.mediaDevices.getUserMedia = originalUserMedia;
    }
    if (OriginalMediaRecorder) {
      window.MediaRecorder = OriginalMediaRecorder;
    }
    LOG('Intercepts deactivated');
  };

  LOG('WhatsApp Voice Sender Injector initialized');
})();