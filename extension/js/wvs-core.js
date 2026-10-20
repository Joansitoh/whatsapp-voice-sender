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

  const normalizePeak = (samples, target = 0.9) => {
    let peak = 0;
    for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
    if (peak <= 0.00001) return samples;
    const gain = target / peak;
    for (let i = 0; i < samples.length; i++) samples[i] *= gain;
    return samples;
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

  return {
    foldText,
    scoreMicControl,
    mixToMono,
    silenceBounds,
    normalizePeak,
    isAllowedSoundUrl,
    parseCatalogPayload,
    isRecordingUi,
    isAudioFile,
    isAudioUploadFile,
    MAX_UPLOAD_BYTES,
    filterLibItems,
    DEFAULTS,
  };
});
