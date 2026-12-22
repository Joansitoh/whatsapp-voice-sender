(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.wvs = Object.assign(root.wvs || {}, api);
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MIC_ICON = /^(?:(?:ic-|wds-ic-)?(?:mic|microphone)(?:-(?:outlined|outline|filled|fill|solid|btn))?|ptt(?:-btn|-mic)?)$/i;
  const BLOCK_ICON = /(?:^|[-_\s])(?:send|check|checkmark|cancel|delete|trash|discard|play|playback|pause|resume|stop)(?:$|[-_\s])/i;
  const MIC_LABEL = /(?:^|[^\p{L}\p{N}])(?:mensagem de voz|voice messages?|message vocal|message vocale|sprachnachricht|messaggio vocale|mensaje de voz|microfone|microphone|mikrofon|microfono|gravar|record(?:ing)?|enregistrer|aufnehmen|grabar|registrare|ptt|mic)(?=$|[^\p{L}\p{N}])|语音消息|录音|麦克风|音声メッセージ|マイク/iu;
  const BLOCK_LABEL = /(?:^|[^\p{L}\p{N}])(?:enviar|send|confirmar|confirm|cancelar|cancel|apagar|delete|descartar|discard|reproduzir|play|pause|pausar|retomar|resume|stop|parar|envoyer|annuler|senden|abbrechen|inviare|borrar|eliminar)(?=$|[^\p{L}\p{N}])|发送|取消|删除|送信|キャンセル/iu;

  const foldText = (value) => String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

  const scoreMicControl = ({ icons = [], labels = [] } = {}) => {
    const iconTokens = icons.map(foldText).filter(Boolean);
    const labelTokens = labels.map(foldText).filter(Boolean);
    if (iconTokens.some((token) => BLOCK_ICON.test(token))) return 0;
    if (labelTokens.some((token) => BLOCK_LABEL.test(token))) return 0;
    if (iconTokens.some((token) => MIC_ICON.test(token))) return 2;
    if (labelTokens.some((token) => MIC_LABEL.test(token))) return 1;
    return 0;
  };

  const mixToMono = (channels) => {
    if (!channels?.length) return new Float32Array(0);
    if (channels.length === 1) return channels[0];
    const length = channels[0].length;
    const out = new Float32Array(length);
    for (let i = 0; i < length; i++) {
      let sum = 0;
      for (const channel of channels) sum += channel[i];
      out[i] = sum / channels.length;
    }
    return out;
  };

  const silenceBounds = (samples, sampleRate, threshold = 0.012, marginMs = 40) => {
    const duration = samples.length / sampleRate;
    let first = 0;
    let last = samples.length - 1;
    while (first < samples.length && Math.abs(samples[first]) <= threshold) first++;
    while (last > first && Math.abs(samples[last]) <= threshold) last--;
    if (first >= samples.length) return { startSec: 0, endSec: duration };
    const margin = (marginMs / 1000);
    return {
      startSec: Math.max(0, first / sampleRate - margin),
      endSec: Math.min(duration, last / sampleRate + margin),
    };
  };

  // Headroom for WhatsApp's low-bitrate Opus + resampling: peaks near 0 dBFS overshoot
  // after encoding and crackle on the receiver. Normalize to -3 dBFS, never exceed -1 dBFS.
  const PEAK_TARGET = 0.708;
  const PEAK_CEILING = 0.891;
  const DECLICK_SEC = 0.005;
  const FADE_SEC = 0.08;

  const peakOf = (samples) => {
    let peak = 0;
    for (let i = 0; i < samples.length; i++) {
      const a = Math.abs(samples[i]);
      if (a > peak) peak = a;
    }
    return peak;
  };

  const normalizePeak = (samples, target = PEAK_TARGET) => {
    const peak = peakOf(samples);
    if (peak <= 0.00001) return samples;
    const gain = target / peak;
    for (let i = 0; i < samples.length; i++) samples[i] *= gain;
    return samples;
  };

  // Linear fades; even with fades off a few ms ramp avoids a click when the cut lands mid-wave.
  const applyFades = (samples, sampleRate, { fadeIn = true, fadeOut = true } = {}) => {
    const n = samples.length;
    if (!n) return samples;
    const wall = n / sampleRate;
    const long = Math.min(FADE_SEC, wall / 4);
    const short = Math.min(DECLICK_SEC, wall / 4);
    const lenIn = Math.floor((fadeIn ? long : short) * sampleRate);
    const lenOut = Math.floor((fadeOut ? long : short) * sampleRate);
    for (let i = 0; i < lenIn && i < n; i++) samples[i] *= i / lenIn;
    for (let i = 0; i < lenOut && i < n; i++) samples[n - 1 - i] *= i / lenOut;
    return samples;
  };

  // Lookahead brickwall limiter: gain dips smoothly before a peak and recovers slowly, so
  // boosted volume (>100%) gets louder without hard clipping (the "crackle").
  const limitPeaks = (samples, sampleRate, ceiling = PEAK_CEILING, { lookaheadMs = 3, releaseMs = 80 } = {}) => {
    const n = samples.length;
    if (!n || peakOf(samples) <= ceiling) return samples;
    const L = Math.max(1, Math.round(sampleRate * lookaheadMs / 1000));
    const reqAt = (j) => {
      const a = Math.abs(samples[j]);
      return a > ceiling ? ceiling / a : 1;
    };
    // m[i] = min(req[i-L .. i+L]) via a monotonic ring deque (only m is full-length).
    const m = new Float32Array(n);
    const cap = 2 * L + 3;
    const dqI = new Int32Array(cap);
    const dqV = new Float32Array(cap);
    let head = 0, size = 0;
    for (let j = 0; j < n + L; j++) {
      if (j < n) {
        const v = reqAt(j);
        while (size && dqV[(head + size - 1) % cap] >= v) size--;
        const at = (head + size) % cap;
        dqI[at] = j;
        dqV[at] = v;
        size++;
      }
      const i = j - L;
      if (i < 0) continue;
      while (dqI[head] < i - L) { head = (head + 1) % cap; size--; }
      m[i] = dqV[head];
    }
    // Box-average m over ±L/2: every term is ≤ req[i], so the result never overshoots.
    const h = Math.max(1, L >> 1);
    const rel = 1 - Math.exp(-1 / (sampleRate * releaseMs / 1000));
    let sum = 0;
    for (let k = 0; k <= Math.min(h, n - 1); k++) sum += m[k];
    let g = 1;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - h);
      const b = Math.min(n - 1, i + h);
      g = Math.min(sum / (b - a + 1), g + (1 - g) * rel);
      const v = samples[i] * g;
      samples[i] = v > ceiling ? ceiling : v < -ceiling ? -ceiling : v;
      if (i + h + 1 < n) sum += m[i + h + 1];
      if (i - h >= 0) sum -= m[i - h];
    }
    return samples;
  };

  const resampleOffline = async (samples, sampleRate, rate) => {
    const Offline = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
    const length = Math.max(1, Math.ceil(samples.length / rate));
    const ctx = new Offline(1, length, sampleRate);
    const buf = ctx.createBuffer(1, samples.length, sampleRate);
    buf.copyToChannel(samples, 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    src.connect(ctx.destination);
    src.start(0);
    return new Float32Array((await ctx.startRendering()).getChannelData(0));
  };

  // The exact clip that gets sent (and previewed): trim → gain → speed → fades → limiter.
  // Rendered ahead of time so the realtime graph is a bare buffer → stream, with no
  // per-quantum work that an overloaded audio device could glitch.
  const renderClip = async (mono, sampleRate, opts = {}, resample = resampleOffline) => {
    const rate = Math.min(2, Math.max(0.5, Number(opts.rate) || 1));
    const start = Math.max(0, Math.floor((Number(opts.start) || 0) * sampleRate));
    const endSec = opts.end == null ? mono.length / sampleRate : Number(opts.end);
    const end = Math.min(mono.length, Math.max(start + 1, Math.ceil(endSec * sampleRate)));
    const peak = opts.normalize === false ? 0 : (opts.peak ?? peakOf(mono));
    const gain = Math.max(0, opts.volume ?? 1) * (peak > 0.00001 ? PEAK_TARGET / peak : 1);
    let out = mono.slice(start, end);
    for (let i = 0; i < out.length; i++) out[i] *= gain;
    if (Math.abs(rate - 1) > 1e-6) out = await resample(out, sampleRate, rate);
    applyFades(out, sampleRate, { fadeIn: opts.fadeIn !== false, fadeOut: opts.fadeOut !== false });
    return limitPeaks(out, sampleRate, PEAK_CEILING);
  };

  const isAllowedSoundUrl = (value) => {
    try {
      const url = new URL(value);
      const host = url.hostname.toLowerCase();
      const okHost = host === 'www.myinstants.com' || host === 'myinstants.com';
      return url.protocol === 'https:' && okHost && url.pathname.startsWith('/media/sounds/');
    } catch {
      return false;
    }
  };

  const parseCatalogPayload = (payload) => {
    const rows = Array.isArray(payload?.data) ? payload.data
      : Array.isArray(payload?.results) ? payload.results
      : [];
    return rows.map((row, index) => {
      const mp3 = row?.mp3 || row?.sound || '';
      const title = String(row?.title || row?.name || '').trim();
      const id = String(row?.id || row?.slug || title || `item-${index}`);
      if (!title || !isAllowedSoundUrl(mp3)) return null;
      return { id, title, mp3 };
    }).filter(Boolean).slice(0, 80);
  };

  const DEFAULTS = {
    normalize: true,
    fadeIn: true,
    fadeOut: true,
    silenceTrim: true,
    silenceThreshold: 0.012,
    silenceMarginMs: 40,
    listen: false,
    volume: 1,
  };

  // Pause is unique to the PTT bar. Trash+timer avoids mistaking reply close/X for discard.
  const isRecordingUi = ({ hasPause = false, hasTrash = false, hasTimer = false } = {}) => {
    if (hasPause) return true;
    return Boolean(hasTrash && hasTimer);
  };

  const AUDIO_EXT = /\.(mp3|wav|ogg|oga|m4a|aac|flac|opus|webm)$/i;
  const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
  const isAudioFile = ({ name = '', type = '' } = {}) => String(type).startsWith('audio/') || AUDIO_EXT.test(name);
  const isAudioUploadFile = (file = {}) => file.size > 0 && file.size <= MAX_UPLOAD_BYTES && isAudioFile(file);

  const filterLibItems = (items, query) => {
    const needle = foldText(query);
    if (!needle) return items || [];
    return (items || []).filter((item) => foldText(item?.title).includes(needle));
  };

  // Global send settings, in display order: [storage key, i18n label].
  const SETTINGS = [
    ['normalize', 'opt_normalize'],
    ['fadeIn', 'opt_fade_in'],
    ['fadeOut', 'opt_fade_out'],
    ['silenceTrim', 'opt_silence'],
    ['listen', 'opt_listen'],
  ];

  const compareVersions = (a, b) => {
    const parts = (v) => String(v || '0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
    const pa = parts(a);
    const pb = parts(b);
    for (let i = 0; i < 3; i++) {
      const diff = (pa[i] || 0) - (pb[i] || 0);
      if (diff) return diff;
    }
    return 0;
  };

  return {
    foldText,
    scoreMicControl,
    mixToMono,
    silenceBounds,
    normalizePeak,
    peakOf,
    applyFades,
    limitPeaks,
    renderClip,
    PEAK_TARGET,
    PEAK_CEILING,
    isAllowedSoundUrl,
    parseCatalogPayload,
    isRecordingUi,
    isAudioFile,
    isAudioUploadFile,
    MAX_UPLOAD_BYTES,
    filterLibItems,
    DEFAULTS,
    SETTINGS,
    compareVersions,
  };
});
