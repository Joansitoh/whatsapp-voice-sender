(function () {
  'use strict';

  const {
    LOG, t, sleep, blobToBase64, waitForElement, triggerClick,
    findMicButton, findVoiceCluster, findCancelButton, findPauseStopButton,
    findRecordingBar, findRecordingDiscard, handleDebugButtons,
    findFooter, findComposeInput, composeHasText, snapshotChat, outgoingVoiceAppeared,
    handleShowTrimDialog, isAudioFile, MAX_UPLOAD_BYTES,
  } = window.wvs;

  // After an extension update/reload this old content script keeps running but can't talk to Chrome.
  const alive = () => {
    try { return Boolean(chrome.runtime?.id); } catch { return false; }
  };
  window.wvs.alive = alive;
  // chrome.i18n can throw once the context is invalidated, so resolve this up front.
  const RELOAD_MSG = t('err_reload');

  const loadSettings = async () => {
    window.wvs.settings = { ...window.wvs.DEFAULTS };
    try {
      Object.assign(window.wvs.settings, await chrome.storage.sync.get(null));
    } catch (err) {
      LOG('settings', err);
    }
    window.wvs.volume = window.wvs.settings.volume ?? 1;
    return window.wvs.settings;
  };

  const waitForInjector = (wanted, sendId, timeout) => new Promise((resolve) => {
    const timer = setTimeout(() => {
      window.removeEventListener('message', onMessage);
      resolve(null);
    }, timeout);
    const onMessage = ({ source, data }) => {
      if (source !== window || !data || data.source !== 'wvs-injector') return;
      if (data.sendId && sendId && data.sendId !== sendId) return;
      if (data.type === wanted || data.type === 'WVS_ERROR') {
        clearTimeout(timer);
        window.removeEventListener('message', onMessage);
        resolve(data);
      }
    };
    window.addEventListener('message', onMessage);
  });

  let sending = false;

  const handleSendVoiceNote = (audioBase64, mimeType, volume, startTime = 0, endTime = null, fx = {}) => {
    const settings = window.wvs.settings || window.wvs.DEFAULTS;
    const fail = (key) => {
      window.wvs.toast(t(key), 'err');
      return Promise.resolve({ success: false, error: t(key) });
    };
    if (sending) return fail('err_busy');
    const input = findComposeInput();
    if (input && composeHasText(input)) return fail('err_compose_text');
    if (!findMicButton()) return fail('err_no_chat');

    sending = true;
    // The button is hidden while recording; skip DOM scans so the page stays responsive.
    document.getElementById('wvs-btn-wrap')?.classList.add('wvs-hidden');
    const sendId = `wvs-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    return new Promise((resolve) => {
      let resolved = false;
      const done = (result) => {
        if (resolved) return;
        resolved = true;
        sending = false;
        setTimeout(() => window.postMessage({ type: 'WVS_CLEANUP', sendId }, '*'), 800);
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
          rate: fx.rate ?? 1,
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

  const svgs = { mic: '' };
  const handleLoadSvgs = async () => {
    try {
      svgs.mic = await (await fetch(chrome.runtime.getURL('svg/mic.svg'))).text();
    } catch {}
  };

  let stopUi = () => {};
  const handleCheckAndInject = () => {
    const existing = document.getElementById('wvs-btn-wrap');
    if (!alive()) {
      // Orphaned after an extension update: stop all work but leave the button in place,
      // so a click explains that WhatsApp needs a reload instead of the button vanishing.
      stopUi();
      existing?.classList.add('wvs-stale');
      existing?.querySelector('#wvs-fab-btn')?.setAttribute('title', RELOAD_MSG);
      return;
    }
    if (sending) return;
    const input = findComposeInput();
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
      cloned.removeAttribute('id');
      const btn = cloned.matches('button') ? cloned : (cloned.querySelector('button') || cloned);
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
      wrap.innerHTML = `<button type="button" id="wvs-fab-btn" class="wvs-fab-own"></button>`;
      const btn = wrap.firstElementChild;
      btn.title = t('btn_library');
      btn.setAttribute('aria-label', t('btn_library'));
      btn.innerHTML = svgs.mic;
    }

    cluster.insertBefore(wrap, micSlot);
    wrap.querySelector('#wvs-fab-btn').addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!alive()) {
        window.wvs.toast(RELOAD_MSG, 'err');
        return;
      }
      window.wvs.openLibrary();
    });
  };

  // Drag/paste an audio file into an open chat → trim dialog.
  const takeAudio = async (files, e) => {
    const file = [...(files || [])].find((f) => isAudioFile(f));
    if (!file || !findFooter()) return;
    e.preventDefault();
    if (!alive()) return window.wvs.toast(RELOAD_MSG, 'err');
    if (!file.size || file.size > MAX_UPLOAD_BYTES) return window.wvs.toast(t('err_too_big'), 'err');
    await handleShowTrimDialog(file, await blobToBase64(file));
  };
  document.addEventListener('dragover', (e) => {
    if ([...(e.dataTransfer?.items || [])].some((i) => String(i.type).startsWith('audio/'))) e.preventDefault();
  });
  document.addEventListener('drop', (e) => takeAudio(e.dataTransfer?.files, e));
  document.addEventListener('paste', (e) => takeAudio(e.clipboardData?.files, e));

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.action === 'openLibrary') window.wvs.openLibrary();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync' || !window.wvs.settings) return;
    for (const [key, { newValue }] of Object.entries(changes)) window.wvs.settings[key] = newValue;
  });

  const startUi = () => {
    // Throttle, not debounce: WhatsApp mutates constantly and a debounce could never fire.
    let pending = null;
    const observer = new MutationObserver(() => {
      pending ||= setTimeout(() => {
        pending = null;
        handleCheckAndInject();
      }, 250);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    setTimeout(handleCheckAndInject, 800);
    const interval = setInterval(handleCheckAndInject, 5000);
    stopUi = () => {
      observer.disconnect();
      clearInterval(interval);
      clearTimeout(pending);
    };
    setTimeout(() => window.wvs.showWhatsNew?.(), 1600);
  };

  loadSettings()
    .then(handleLoadSvgs)
    .then(startUi)
    .catch((err) => {
      LOG(err);
      startUi();
    });
})();
