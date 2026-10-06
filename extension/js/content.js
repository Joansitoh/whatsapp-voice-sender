(function () {
  'use strict';

  const {
    LOG, t, sleep, blobToBase64, waitForElement, triggerClick,
    findMicButton, findVoiceCluster, findCancelButton, findPauseStopButton,
    findRecordingSendButton, findRecordingBar, findRecordingDiscard, handleDebugButtons,
    findComposeInput,
    composeHasText, snapshotChat, outgoingVoiceAppeared,
    handleShowTrimDialog,
  } = window.wvs;

  const ask = (msg) => new Promise((resolve) => {
    chrome.runtime.sendMessage(msg, (res) => resolve(res || { error: chrome.runtime.lastError?.message }));
  });

  const loadSettings = async () => {
    window.wvs.settings = { ...window.wvs.DEFAULTS };
    window.wvs.volume = window.wvs.settings.volume ?? 1;
    try {
      const res = await Promise.race([
        ask({ type: 'wvs_get_settings' }),
        sleep(2000).then(() => ({ error: 'timeout' })),
      ]);
      if (!res?.error) {
        window.wvs.settings = { ...window.wvs.DEFAULTS, ...(res.settings || {}) };
        window.wvs.volume = window.wvs.settings.volume ?? 1;
      }
    } catch {}
    return window.wvs.settings;
  };

  const waitForInjector = (wanted, sendId, timeout) => new Promise((resolve) => {
    const timer = setTimeout(() => {
      window.removeEventListener('message', onMessage);
      resolve(null);
    }, timeout);
    const onMessage = ({ source, data }) => {
      if (source !== window || !data || data.source !== 'wvs-injector') return;
      if (data.sendId && sendId && data.sendId !== sendId && data.type !== 'WVS_ERROR') return;
      if (data.type === wanted || data.type === 'WVS_ERROR') {
        clearTimeout(timer);
        window.removeEventListener('message', onMessage);
        resolve(data);
      }
    };
    window.addEventListener('message', onMessage);
  });

  const handleSendVoiceNote = (audioBase64, mimeType, volume, startTime = 0, endTime = null, fx = {}) => {
    const settings = window.wvs.settings || window.wvs.DEFAULTS;
    const sendId = `wvs-${Date.now()}`;
    const input = findComposeInput();
    if (input && composeHasText(input)) {
      window.wvs.toast(t('err_compose_text'), 'err');
      return Promise.resolve({ success: false, error: t('err_compose_text') });
    }
    if (!findMicButton()) {
      window.wvs.toast(t('err_no_chat'), 'err');
      return Promise.resolve({ success: false, error: t('err_no_chat') });
    }

    return new Promise((resolve) => {
      let resolved = false;
      const done = (result) => {
        if (resolved) return;
        resolved = true;
        setTimeout(() => window.postMessage({ type: 'WVS_CLEANUP' }, '*'), 800);
        resolve(result);
        if (result.quiet) return;
        if (result.success) window.wvs.toast(t('toast_sent'), 'ok');
        else window.wvs.toast(result.error || t('err_send_generic'), 'err');
      };

      (async () => {
        window.postMessage({
          type: 'WVS_PREPARE_AUDIO',
          sendId,
          audioData: audioBase64,
          mimeType,
          volume: volume ?? settings.volume ?? 1,
          listen: settings.listen === true,
          startTime,
          endTime,
          normalize: fx.normalize ?? settings.normalize !== false,
          fadeIn: fx.fadeIn ?? settings.fadeIn !== false,
          fadeOut: fx.fadeOut ?? settings.fadeOut !== false,
          silenceTrim: fx.silenceTrim ?? settings.silenceTrim !== false,
          silenceThreshold: settings.silenceThreshold,
          silenceMarginMs: settings.silenceMarginMs,
        }, '*');

        const ready = await waitForInjector('WVS_AUDIO_READY', sendId, 8000);
        if (!ready || ready.type === 'WVS_ERROR') {
          return done({ success: false, error: ready?.error || t('err_audio_init') });
        }

        const mic = await waitForElement(findMicButton, 2500)
          || findVoiceCluster()?.innerMic;
        if (!mic) return done({ success: false, error: t('err_mic_not_found') });
        const streamP = waitForInjector('WVS_STREAM_DELIVERED', sendId, 8000);
        triggerClick(mic);
        const bar = await waitForElement(findRecordingBar, 8000);
        const stream = await streamP;
        if (!bar || !stream || stream.type === 'WVS_ERROR') {
          handleDebugButtons();
          const discard = findRecordingDiscard() || findCancelButton();
          if (discard) triggerClick(discard);
          return done({ success: false, error: t('err_rec_not_started') });
        }

        const snap = snapshotChat();
        const recStart = Date.now();
        const startedP = waitForInjector('WVS_AUDIO_STARTED', sendId, 3000);
        const endedP = waitForInjector('WVS_AUDIO_ENDED', sendId, 300000);
        window.postMessage({ type: 'WVS_START_PLAYBACK', sendId }, '*');
        const started = await startedP;
        if (!started) LOG('playback start not confirmed, continuing');

        const ended = await endedP;
        if (!ended) return done({ success: false, error: t('err_timeout') });

        const elapsed = Date.now() - recStart;
        if (elapsed < 1200) await sleep(1200 - elapsed);
        await sleep(150);

        const pauseBtn = findPauseStopButton();
        if (pauseBtn) {
          triggerClick(pauseBtn);
          await sleep(220);
        }

        if (outgoingVoiceAppeared(snap) || !findRecordingBar()) {
          return done({ success: true });
        }
        return done({ success: true, quiet: true });
      })().catch((err) => done({ success: false, error: err.message }));
    });
  };
  window.wvs.handleSendVoiceNote = handleSendVoiceNote;

  const svgs = {};
  const handleLoadSvgs = () => Promise.all(['mic'].map(async (name) => {
    try {
      svgs[name] = await (await fetch(chrome.runtime.getURL(`svg/${name}.svg`))).text();
    } catch {
      svgs[name] = '';
    }
  }));

  const handleCheckAndInject = () => {
    const input = findComposeInput();
    const existing = document.getElementById('wvs-btn-wrap');
    const typing = Boolean(input && composeHasText(input));
    const recording = Boolean(findRecordingBar());
    const spot = recording ? null : findVoiceCluster();
    if (!spot?.cluster || !spot.micSlot || typing || recording) {
      existing?.classList.add('wvs-hidden');
      return;
    }
    if (existing && existing.parentElement === spot.cluster && existing.nextElementSibling === spot.micSlot) {
      existing.classList.remove('wvs-hidden');
      return;
    }
    existing?.remove();
    handleBuildButton(spot);
  };

  const handleBuildButton = ({ cluster, micSlot, template }) => {
    const wrap = document.createElement('div');
    wrap.id = 'wvs-btn-wrap';

    if (template) {
      const cloned = template.cloneNode(true);
      const btn = cloned.querySelector('button') || cloned;
      btn.id = 'wvs-fab-btn';
      btn.type = 'button';
      btn.tabIndex = 0;
      btn.setAttribute('aria-label', t('btn_library'));
      btn.setAttribute('title', t('btn_library'));
      btn.removeAttribute('aria-expanded');
      btn.removeAttribute('aria-haspopup');
      btn.removeAttribute('data-tab');
      const host = cloned.querySelector('svg')?.parentElement;
      if (host) {
        host.innerHTML = svgs.mic;
        const svg = host.querySelector('svg');
        if (svg) {
          svg.setAttribute('width', '24');
          svg.setAttribute('height', '24');
          svg.setAttribute('viewBox', '0 0 24 24');
        }
      }
      wrap.appendChild(cloned);
    } else {
      wrap.insertAdjacentHTML('beforeend', `<button type="button" id="wvs-fab-btn" title="${t('btn_library')}">${svgs.mic}</button>`);
    }

    cluster.insertBefore(wrap, micSlot);
    wrap.querySelector('#wvs-fab-btn').addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      window.wvs.openLibrary();
    });
  };

  const onDrop = async (e) => {
    const file = [...(e.dataTransfer?.files || [])].find((f) => f.type.startsWith('audio/'));
    if (!file) return;
    e.preventDefault();
    const base64 = await blobToBase64(file);
    await handleShowTrimDialog(file, base64);
  };
  document.addEventListener('dragover', (e) => {
    if ([...(e.dataTransfer?.items || [])].some((i) => String(i.type).startsWith('audio/'))) e.preventDefault();
  });
  document.addEventListener('drop', onDrop);

  document.addEventListener('paste', async (e) => {
    const file = [...(e.clipboardData?.files || [])].find((f) => f.type.startsWith('audio/'));
    if (!file) return;
    e.preventDefault();
    const base64 = await blobToBase64(file);
    await handleShowTrimDialog(file, base64);
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.action !== 'sendVoiceNote') return;
    handleSendVoiceNote(message.audioData, message.mimeType, message.volume ?? window.wvs.volume)
      .then(sendResponse)
      .catch((err) => sendResponse({ success: false, error: err.message }));
    return true;
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync' || !window.wvs.settings) return;
    for (const [key, { newValue }] of Object.entries(changes)) window.wvs.settings[key] = newValue;
  });

  const startUi = () => {
    new MutationObserver(() => {
      clearTimeout(window.__wvs_inj_t);
      window.__wvs_inj_t = setTimeout(handleCheckAndInject, 250);
    }).observe(document.body, { childList: true, subtree: true });
    setTimeout(handleCheckAndInject, 800);
    setInterval(() => { if (!document.getElementById('wvs-btn-wrap')) handleCheckAndInject(); }, 5000);
    setTimeout(() => window.wvs.showWhatsNew?.(), 1600);
  };

  loadSettings()
    .then(handleLoadSvgs)
    .then(startUi)
    .catch((err) => {
      LOG(err);
      handleLoadSvgs().finally(startUi);
    });
})();
