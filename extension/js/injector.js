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
    const fakeGranted = () => ({
      state: 'granted',
      status: 'granted',
      name: 'microphone',
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() { return true; },
    });
    navigator.permissions.query = async function (desc) {
      if (desc?.name !== 'microphone' || !session) return originalQuery(desc);
      // Keep a real PermissionStatus (instanceof checks, listeners) and only report "granted".
      try {
        const status = await originalQuery(desc);
        Object.defineProperty(status, 'state', { configurable: true, get: () => 'granted' });
        return status;
      } catch {
        return fakeGranted();
      }
    };
  }

  // Render without an output device unless the user wants to hear it: the realtime
  // context is clocked by the speaker driver, and its underruns (Bluetooth, PipeWire,
  // Windows "enhancements"...) would otherwise be recorded into the voice note as crackles.
  const createDeviceContext = (Ctx) => {
    try {
      return new Ctx({ latencyHint: 'playback' });
    } catch {
      return new Ctx();
    }
  };

  const createContext = async (listen) => {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (listen || !('setSinkId' in Ctx.prototype)) return createDeviceContext(Ctx);
    let ctx = null;
    try {
      ctx = new Ctx({ latencyHint: 'playback', sinkId: { type: 'none' } });
      if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
      // Self-check: a device-less context must still advance in real time, else fall back.
      if (ctx.state !== 'running') return ctx;
      const t0 = ctx.currentTime;
      await new Promise((resolve) => setTimeout(resolve, 150));
      if (ctx.currentTime - t0 > 0.05) return ctx;
      LOG('device-less context stalled, using the output device');
    } catch (err) {
      LOG('device-less context unavailable', err?.message);
    }
    try { ctx?.close(); } catch {}
    return createDeviceContext(Ctx);
  };

  const toMono = (audioBuffer) => {
    const channels = [];
    for (let i = 0; i < audioBuffer.numberOfChannels; i++) channels.push(audioBuffer.getChannelData(i));
    return core.mixToMono(channels);
  };

  const cleanupSession = () => {
    if (!session) return;
    clearTimeout(session.endTimer);
    try { session.source?.stop(); } catch {}
    try { session.source?.disconnect(); } catch {}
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
    const { audioCtx, source, wallDuration } = current;
    try {
      if (audioCtx.state === 'suspended') await audioCtx.resume();
    } catch {}
    if (session !== current) return;
    source.start();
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
      construct(Target, args, newTarget) {
        const [stream, ...rest] = args;
        const hasVideo = Boolean(stream?.getVideoTracks?.().length);
        const use = session?.armed && !hasVideo ? deliverClone() : stream;
        // Reflect.construct keeps subclasses (class X extends MediaRecorder) working.
        return Reflect.construct(Target, [use, ...rest], newTarget === window.MediaRecorder ? Target : newTarget);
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

    let audioCtx = null;
    try {
      cleanupSession();
      const listen = data.listen === true;
      audioCtx = await createContext(listen);
      if (audioCtx.state === 'suspended') await audioCtx.resume().catch(() => {});

      const bin = atob(data.audioData);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const decoded = await audioCtx.decodeAudioData(bytes.buffer);
      const sampleRate = decoded.sampleRate;
      const mono = toMono(decoded);

      let trimStart = Math.max(0, Number(data.startTime) || 0);
      let trimEnd = Math.min(decoded.duration, data.endTime == null ? decoded.duration : Number(data.endTime));
      if (data.silenceTrim !== false) {
        const sliceStart = Math.floor(trimStart * sampleRate);
        const sliceEnd = Math.floor(trimEnd * sampleRate);
        const slice = mono.subarray(sliceStart, Math.max(sliceStart + 1, sliceEnd));
        const bounds = core.silenceBounds(slice, sampleRate, data.silenceThreshold ?? 0.012, data.silenceMarginMs ?? 40);
        trimEnd = trimStart + bounds.endSec;
        trimStart += bounds.startSec;
      }
      if (trimEnd - trimStart < 0.2) trimEnd = Math.min(decoded.duration, trimStart + 0.2);

      const samples = await core.renderClip(mono, sampleRate, {
        start: trimStart,
        end: trimEnd,
        rate: data.rate,
        volume: data.volume,
        normalize: data.normalize !== false,
        fadeIn: data.fadeIn !== false,
        fadeOut: data.fadeOut !== false,
      });
      const buffer = audioCtx.createBuffer(1, samples.length, sampleRate);
      buffer.copyToChannel(samples, 0);
      const wallDuration = buffer.duration;

      const source = audioCtx.createBufferSource();
      source.buffer = buffer;
      const dest = audioCtx.createMediaStreamDestination();
      dest.channelCount = 1;
      source.connect(dest);
      if (listen) source.connect(audioCtx.destination);

      session = {
        sendId: data.sendId || String(Date.now()),
        audioCtx,
        source,
        dest,
        clones: [],
        armed: true,
        started: false,
        wallDuration,
      };
      post({ type: 'WVS_AUDIO_READY', duration: wallDuration, sendId: session.sendId });
    } catch (err) {
      if (session?.audioCtx !== audioCtx) try { audioCtx?.close(); } catch {}
      cleanupSession();
      post({ type: 'WVS_ERROR', error: err.message, sendId: data.sendId });
    }
  });

  LOG('injector ready');
})();
