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
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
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
    clearInterval(session.meter);
    try { session.source?.stop(); } catch {}
    try { session.source?.disconnect(); } catch {}
    try { session.gain?.disconnect(); } catch {}
    try { session.analyser?.disconnect(); } catch {}
    session.clones.forEach((stream) => stream.getTracks().forEach((track) => track.stop()));
    session.dest?.stream.getTracks().forEach((track) => track.stop());
    try { session.audioCtx?.close(); } catch {}
    session = null;
  };

  const deliverClone = () => {
    const clone = session.dest.stream.clone();
    session.clones.push(clone);
    session.streamDelivered = true;
    post({ type: 'WVS_STREAM_DELIVERED', sendId: session.sendId });
    return clone;
  };

  const startPlayback = async () => {
    if (!session || session.started) return;
    session.started = true;
    const { audioCtx, source, gain, trimStart, trimDuration, fadeIn, fadeOut } = session;
    try {
      if (audioCtx.state === 'suspended') await audioCtx.resume();
    } catch {}
    const now = audioCtx.currentTime;
    const fade = Math.min(0.08, trimDuration / 4);
    if (gain) {
      if (fadeIn) {
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(session.volume, now + fade);
      } else {
        gain.gain.setValueAtTime(session.volume, now);
      }
      if (fadeOut && trimDuration > fade) {
        gain.gain.setValueAtTime(session.volume, now + trimDuration - fade);
        gain.gain.linearRampToValueAtTime(0.0001, now + trimDuration);
      }
    }
    source.start(0, trimStart, trimDuration);
    let ended = false;
    const finish = () => {
      if (ended) return;
      ended = true;
      clearTimeout(session?.endTimer);
      post({ type: 'WVS_AUDIO_ENDED', sendId: session?.sendId, duration: trimDuration });
    };
    source.onended = finish;
    if (session) session.endTimer = setTimeout(finish, Math.ceil((trimDuration + 0.45) * 1000));
    post({ type: 'WVS_AUDIO_STARTED', sendId: session.sendId, duration: trimDuration });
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
        if (session?.armed) return new Target(deliverClone(), opts);
        return new Target(stream, opts);
      },
    });
  }

  window.addEventListener('message', async ({ source, data }) => {
    if (source !== window || !data || data.source === 'wvs-injector') return;

    if (data.type === 'WVS_PING') {
      post({ type: 'WVS_PONG', intercept: Boolean(session || originalUserMedia) });
      return;
    }

    if (data.type === 'WVS_START_PLAYBACK') {
      if (session) await startPlayback();
      return;
    }

    if (data.type === 'WVS_CANCEL' || data.type === 'WVS_CLEANUP') {
      cleanupSession();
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
      let buffer = copyToMonoBuffer(decoded, audioCtx);
      const samples = buffer.getChannelData(0);
      if (data.normalize !== false) core.normalizePeak(samples, 0.9);

      let trimStart = Math.max(0, Number(data.startTime) || 0);
      let trimEnd = Math.min(buffer.duration, data.endTime == null ? buffer.duration : Number(data.endTime));
      if (data.silenceTrim !== false) {
        const sliceStart = Math.floor(trimStart * buffer.sampleRate);
        const sliceEnd = Math.floor(trimEnd * buffer.sampleRate);
        const slice = samples.subarray(sliceStart, Math.max(sliceStart + 1, sliceEnd));
        const bounds = core.silenceBounds(slice, buffer.sampleRate, data.silenceThreshold ?? 0.012, data.silenceMarginMs ?? 40);
        trimStart += bounds.startSec;
        trimEnd = trimStart - bounds.startSec + bounds.endSec;
      }
      const trimDuration = Math.max(0.2, trimEnd - trimStart);

      const source = audioCtx.createBufferSource();
      source.buffer = buffer;
      const gain = audioCtx.createGain();
      gain.gain.value = Math.max(0, data.volume ?? 1);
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
        analyser: null,
        clones: [],
        armed: true,
        started: false,
        streamDelivered: false,
        trimStart,
        trimDuration,
        fadeIn: data.fadeIn !== false,
        fadeOut: data.fadeOut !== false,
        volume: Math.max(0, data.volume ?? 1),
      };
      dest.stream.getAudioTracks().forEach((track) => { track.enabled = true; });
      post({ type: 'WVS_AUDIO_READY', duration: trimDuration, sendId: session.sendId });
    } catch (err) {
      cleanupSession();
      post({ type: 'WVS_ERROR', error: err.message });
    }
  });

  LOG('injector ready');
})();
