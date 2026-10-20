(function () {
  'use strict';

  if (window.__wvs_injector_active__) return;
  window.__wvs_injector_active__ = true;

  const core = window.wvs || {};
  const LOG = (...args) => console.log('[WVSI]', ...args);

  const originalUserMedia = navigator.mediaDevices?.getUserMedia?.bind(navigator.mediaDevices);
  const originalQuery = navigator.permissions?.query?.bind(navigator.permissions);
  const OriginalMediaRecorder = window.MediaRecorder;

  let session = null;

  const post = (payload) => window.postMessage({ ...payload, source: 'wvs-injector' }, '*');

  const unlockAudio = () => {
    const ctx = session?.audioCtx;
    if (ctx?.state === 'suspended') ctx.resume().catch(() => {});
  };
  document.addEventListener('pointerdown', unlockAudio, true);
  document.addEventListener('keydown', unlockAudio, true);

  if (navigator.permissions && originalQuery) {
    navigator.permissions.query = function (desc) {
      if (desc?.name === 'microphone' && session) {
        return Promise.resolve({
          state: 'granted',
          status: 'granted',
          name: 'microphone',
          onchange: null,
          addEventListener() {},
          removeEventListener() {},
          dispatchEvent() { return true; },
        });
      }
      return originalQuery(desc);
    };
  }

  const copyToMonoBuffer = (audioBuffer, ctx) => {
    const channels = [];
    for (let i = 0; i < audioBuffer.numberOfChannels; i++) channels.push(audioBuffer.getChannelData(i));
    const mono = core.mixToMono(channels);
    const out = ctx.createBuffer(1, mono.length, audioBuffer.sampleRate);
    out.copyToChannel(mono, 0);
    return out;
  };

  const cleanupSession = () => {
    if (!session) return;
    clearTimeout(session.endTimer);
    try { session.source?.stop(); } catch {}
    try { session.source?.disconnect(); } catch {}
    try { session.gain?.disconnect(); } catch {}
    session.clones.forEach((stream) => stream.getTracks().forEach((track) => track.stop()));
    session.dest?.stream.getTracks().forEach((track) => track.stop());
    try { session.audioCtx?.close(); } catch {}
    session = null;
  };

  const deliverClone = () => {
    const clone = session.dest.stream.clone();
    session.clones.push(clone);
    post({ type: 'WVS_STREAM_DELIVERED', sendId: session.sendId });
    return clone;
  };

  const startPlayback = async () => {
    if (!session || session.started) return;
    const current = session;
    current.started = true;
    const { audioCtx, source, gain, trimStart, trimDuration, wallDuration, fadeIn, fadeOut, volume } = current;
    try {
      if (audioCtx.state === 'suspended') await audioCtx.resume();
    } catch {}
    const now = audioCtx.currentTime;
    const fade = Math.min(0.08, wallDuration / 4);
    if (fadeIn) {
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume, now + fade);
    } else {
      gain.gain.setValueAtTime(volume, now);
    }
    if (fadeOut && wallDuration > fade) {
      gain.gain.setValueAtTime(volume, now + wallDuration - fade);
      gain.gain.linearRampToValueAtTime(0.0001, now + wallDuration);
    }
    source.start(0, trimStart, trimDuration);
    let ended = false;
    const finish = () => {
      if (ended) return;
      ended = true;
      clearTimeout(current.endTimer);
      // Stop hijacking the mic once our clip is over; later calls get the real device.
      current.armed = false;
      post({ type: 'WVS_AUDIO_ENDED', sendId: current.sendId, duration: wallDuration });
    };
    source.onended = finish;
    current.endTimer = setTimeout(finish, Math.ceil((wallDuration + 0.45) * 1000));
    post({ type: 'WVS_AUDIO_STARTED', sendId: current.sendId, duration: wallDuration });
  };

  if (navigator.mediaDevices && originalUserMedia) {
    navigator.mediaDevices.getUserMedia = async function (constraints) {
      const audioOnly = Boolean(constraints?.audio) && !constraints?.video;
      if (session?.armed && audioOnly) {
        unlockAudio();
        return deliverClone();
      }
      return originalUserMedia(constraints);
    };
  }

  if (OriginalMediaRecorder) {
    window.MediaRecorder = new Proxy(OriginalMediaRecorder, {
      construct(Target, [stream, opts]) {
        const hasVideo = Boolean(stream?.getVideoTracks?.().length);
        if (session?.armed && !hasVideo) return new Target(deliverClone(), opts);
        return new Target(stream, opts);
      },
    });
  }

  window.addEventListener('message', async ({ source, data }) => {
    if (source !== window || !data || data.source === 'wvs-injector') return;
    // Ignore commands meant for an older send (e.g. a late cleanup).
    const stale = Boolean(data.sendId && session && data.sendId !== session.sendId);

    if (data.type === 'WVS_START_PLAYBACK') {
      if (session && !stale) await startPlayback();
      return;
    }

    if (data.type === 'WVS_CANCEL' || data.type === 'WVS_CLEANUP') {
      if (!stale) cleanupSession();
      return;
    }

    if (data.type !== 'WVS_PREPARE_AUDIO') return;

    try {
      cleanupSession();
      const Ctx = window.AudioContext || window.webkitAudioContext;
      const audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') await audioCtx.resume();

      const bytes = Uint8Array.from(atob(data.audioData), (c) => c.charCodeAt(0));
      const decoded = await audioCtx.decodeAudioData(bytes.buffer);
      const buffer = copyToMonoBuffer(decoded, audioCtx);
      const samples = buffer.getChannelData(0);
      if (data.normalize !== false) core.normalizePeak(samples, 0.9);

      let trimStart = Math.max(0, Number(data.startTime) || 0);
      let trimEnd = Math.min(buffer.duration, data.endTime == null ? buffer.duration : Number(data.endTime));
      if (data.silenceTrim !== false) {
        const sliceStart = Math.floor(trimStart * buffer.sampleRate);
        const sliceEnd = Math.floor(trimEnd * buffer.sampleRate);
        const slice = samples.subarray(sliceStart, Math.max(sliceStart + 1, sliceEnd));
        const bounds = core.silenceBounds(slice, buffer.sampleRate, data.silenceThreshold ?? 0.012, data.silenceMarginMs ?? 40);
        trimEnd = trimStart + bounds.endSec;
        trimStart += bounds.startSec;
      }
      const trimDuration = Math.max(0.2, trimEnd - trimStart);
      const volume = Math.max(0, data.volume ?? 1);
      // Speed also shifts pitch (chipmunk / deep voice); trimDuration stays in buffer time.
      const rate = Math.min(2, Math.max(0.5, Number(data.rate) || 1));
      const wallDuration = trimDuration / rate;

      const source = audioCtx.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = rate;
      const gain = audioCtx.createGain();
      gain.gain.value = volume;
      const dest = audioCtx.createMediaStreamDestination();
      dest.channelCount = 1;
      source.connect(gain).connect(dest);
      if (data.listen) gain.connect(audioCtx.destination);

      session = {
        sendId: data.sendId || String(Date.now()),
        audioCtx,
        source,
        gain,
        dest,
        clones: [],
        armed: true,
        started: false,
        trimStart,
        trimDuration,
        wallDuration,
        fadeIn: data.fadeIn !== false,
        fadeOut: data.fadeOut !== false,
        volume,
      };
      post({ type: 'WVS_AUDIO_READY', duration: wallDuration, sendId: session.sendId });
    } catch (err) {
      cleanupSession();
      post({ type: 'WVS_ERROR', error: err.message, sendId: data.sendId });
    }
  });

  LOG('injector ready');
})();
