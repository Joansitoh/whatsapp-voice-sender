(function () {
  'use strict';

  const {
    LOG, t, sleep, blobToBase64, waitForElement, triggerClick,
    findMicButton, findCancelButton, findPauseStopButton,
    findRecordingSendButton, handleDebugButtons,
    findComposeInput, findToolbarParent, findToolbarSiblingBlock,
    handleShowTrimDialog,
  } = window.wvs;

  let wvsVolume = parseFloat(localStorage.getItem('wvs_volume') ?? '1');
  let wvsListen = localStorage.getItem('wvs_listen') === 'true';
  window.wvs.volume = wvsVolume;

  const handleInjectPageScript = () => {
    try {
      const s = Object.assign(document.createElement('script'), {
        src: chrome.runtime.getURL('js/injector.js'),
        onload: () => s.remove(),
        onerror: () => {
          // Expected in Manifest V3 when page CSP disallows external script tags;
          // injector.js is already running via content_scripts world: MAIN.
          s.remove();
        },
      });
      (document.head ?? document.documentElement).appendChild(s);
    } catch (e) {
      LOG('Note on page script injection:', e.message);
    }
  };
  handleInjectPageScript();

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.action !== 'sendVoiceNote') return;
    handleSendVoiceNote(message.audioData, message.mimeType, message.volume ?? wvsVolume)
      .then(sendResponse)
      .catch(err => sendResponse({ success: false, error: err.message }));
    return true;
  });

  const handleSendVoiceNote = (audioBase64, mimeType, volume = 1, startTime = 0, endTime = null) => {
    LOG('Sending voice note...');

    const micBtn = findMicButton();
    if (!micBtn) return Promise.resolve({ success: false, error: t('err_no_chat') });

    return new Promise((resolve) => {
      let resolved = false;
      let audioReady = false;
      let audioStarted = false;
      let manualObserver = null;
      let recordingStartTime = 0;
      let timeoutId;
      let prepTimeoutId;

      const done = (result) => {
        if (resolved) return;
        resolved = true;
        clearTimeout(timeoutId);
        clearTimeout(prepTimeoutId);
        manualObserver?.disconnect();
        window.removeEventListener('message', onMessage);
        // Delay cleanup slightly so WhatsApp finishes uploading/processing the audio
        setTimeout(() => {
          window.postMessage({ type: 'WVS_CLEANUP' }, '*');
        }, 1200);
        resolve(result);
      };

      prepTimeoutId = setTimeout(() => {
        if (!audioReady && !resolved) {
          LOG('Audio prepare timeout after 7s');
          done({
            success: false,
            error: 'No se pudo inicializar el micrófono virtual. Por favor, recarga la pestaña de WhatsApp.'
          });
        }
      }, 7000);

      const onMessage = ({ source, data }) => {
        if (source !== window || !data) return;
        ({
          WVS_AUDIO_READY: () => {
            audioReady = true;
            clearTimeout(prepTimeoutId);
            LOG('Audio ready, duration:', data.duration.toFixed(1), 's');
            onAudioReady();
          },
          WVS_AUDIO_STARTED: () => {
            audioStarted = true;
            LOG('Interception successful — audio playing in stream');
          },
          WVS_AUDIO_ENDED: () => {
            LOG('Audio finished playing');
            onAudioEnded();
          },
          WVS_ERROR: () => {
            LOG('Error from injector:', data.error);
            done({ success: false, error: data.error });
          },
        }[data.type]?.());
      };

      window.addEventListener('message', onMessage);

      window.postMessage({ type: 'WVS_PREPARE_AUDIO', audioData: audioBase64, mimeType, volume, listen: wvsListen, startTime, endTime }, '*');

      const onAudioReady = async () => {
        await sleep(300);
        const mic = findMicButton();
        if (!mic) return done({ success: false, error: t('err_mic_not_found') });

        LOG('Triggering mic button with pointer/click events...');
        triggerClick(mic);

        // Wait for WhatsApp recording bar to become active
        const cancelBtn = await waitForElement(findCancelButton, 4000);
        if (cancelBtn) {
          LOG('WhatsApp recording bar active! Giving 250ms buffer...');
          await sleep(250);
        } else {
          LOG('Cancel button not found within 4s, proceeding to start playback anyway');
        }

        recordingStartTime = Date.now();
        LOG('Requesting playback start into virtual stream');
        window.postMessage({ type: 'WVS_START_PLAYBACK' }, '*');

        manualObserver = new MutationObserver(() => {
          if (resolved) { manualObserver.disconnect(); return; }
          if (!audioStarted) return;
          if (!findCancelButton()) {
            LOG('Recording stopped manually by user');
            done({ success: true });
          }
        });
        manualObserver.observe(document.body, { childList: true, subtree: true });

        await sleep(2400);
        if (!audioStarted) {
          LOG('getUserMedia/MediaRecorder not intercepted after 3s. Available buttons:');
          handleDebugButtons();
        }
      };

      const onAudioEnded = async () => {
        manualObserver?.disconnect();

        // Ensure minimum recording duration for WhatsApp (at least ~1.8s total)
        // WhatsApp ignores or drops voice notes recorded under ~1.5s
        const elapsed = Date.now() - recordingStartTime;
        if (recordingStartTime > 0 && elapsed < 1800) {
          const waitExtra = 1800 - elapsed;
          LOG(`Waiting ${waitExtra}ms to satisfy WhatsApp minimum recording duration...`);
          await sleep(waitExtra);
        }

        await sleep(400);

        if (!findCancelButton()) {
          LOG('Recording bar already gone — sent or stopped');
          return done({ success: true });
        }

        // Attempt 1: Click the Send button inside the recording bar
        let sendBtn = findRecordingSendButton();
        if (sendBtn) {
          LOG('Send button found in recording bar → clicking');
          triggerClick(sendBtn);
          await sleep(600);
        }

        // Did it send? Check if cancel button is gone
        if (!findCancelButton()) {
          LOG('Recording bar gone after direct send click!');
          return done({ success: true });
        }

        // Attempt 2: If recording bar is still open, click Stop / Pause button first
        LOG('Recording bar still open. Looking for stop/pause button...');
        const stopBtn = findPauseStopButton();
        if (stopBtn) {
          LOG('Stop/pause button found → clicking');
          triggerClick(stopBtn);
          await sleep(800);
        } else {
          LOG('Stop button not found. Available buttons:');
          handleDebugButtons();
        }

        // After pausing, click the send button
        sendBtn = await waitForElement(findRecordingSendButton, 3000);
        if (sendBtn) {
          LOG('Sending voice note after pause...');
          triggerClick(sendBtn);
          await sleep(600);
        }

        // Verify recording bar closed
        const finished = await waitForElement(() => !findCancelButton() ? true : null, 4000);
        if (finished) {
          LOG('Voice note successfully sent!');
          done({ success: true });
        } else {
          LOG('Send button did not close recording bar');
          handleDebugButtons();
          done({ success: false, error: t('err_send_not_found') });
        }
      };

      timeoutId = setTimeout(() => {
        window.postMessage({ type: 'WVS_CANCEL' }, '*');
        done({ success: false, error: t('err_timeout') });
      }, 300_000);
    });
  };
  window.wvs.handleSendVoiceNote = handleSendVoiceNote;

  let cachedToolbarParent = null;

  const svgs = {};
  const handleLoadSvgs = () =>
    Promise.all(['volume', 'mic', 'headphones'].map(async (name) => {
      const res = await fetch(chrome.runtime.getURL(`svg/${name}.svg`));
      svgs[name] = await res.text();
    }));

  const handleInjectButton = () => {
    let debounce = null;
    new MutationObserver(() => {
      clearTimeout(debounce);
      debounce = setTimeout(handleCheckAndInject, 300);
    }).observe(document.body, { childList: true, subtree: true });

    setTimeout(handleCheckAndInject, 1500);
  };

  const handleCheckAndInject = () => {
    if (cachedToolbarParent && document.contains(cachedToolbarParent)) {
      const wvsBtn = document.getElementById('wvs-btn-wrap');
      if (!cachedToolbarParent.contains(wvsBtn)) {
        handleBuildButton(cachedToolbarParent);
      } else if (wvsBtn) {
        const input = findComposeInput();
        if (input && cachedToolbarParent.contains(input)) {
          const inputBlock = [...cachedToolbarParent.children].find((child) => child.contains(input));
          if (inputBlock && wvsBtn.nextElementSibling !== inputBlock) {
            wvsBtn.remove();
            handleBuildButton(cachedToolbarParent);
          }
        }
      }
      return;
    }

    const input = findComposeInput();
    const toolbarParent = input && findToolbarParent(input);
    if (!toolbarParent) return;

    document.getElementById('wvs-btn-wrap')?.remove();
    cachedToolbarParent = toolbarParent;
    handleBuildButton(cachedToolbarParent);
  };

  const handleBuildButton = (parent) => {
    const volPct = Math.round(wvsVolume * 100);
    const wrap = document.createElement('div');
    wrap.id = 'wvs-btn-wrap';
    wrap.innerHTML = `
      <div id="wvs-vol-panel">
        <div class="wvs-vol-row">
          <span class="wvs-vol-icon">${svgs.volume}</span>
          <input type="range" id="wvs-volume" min="10" max="200" value="${volPct}" step="5">
          <span id="wvs-vol-val">${volPct}%</span>
        </div>
        <button id="wvs-pick-btn" class="wvs-pick-btn" style="margin-left: -1px;">${svgs.mic}<span>${t('btn_select_audio')}</span></button>
        <button id="wvs-listen-btn" class="wvs-pick-btn${wvsListen ? ' wvs-listen-active' : ''}">${svgs.headphones}<span>${t('chk_listen_audio')}</span></button>
      </div>
      <button id="wvs-fab-btn" title="${t('btn_title')}">${svgs.mic}</button>
      <input id="wvs-file-input" type="file" accept="audio/*" style="display:none">
    `;

    const input = findComposeInput();
    const inputBlock = input && [...parent.children].find((child) => child.contains(input));
    const siblingBlock = findToolbarSiblingBlock(parent);
    if (siblingBlock?.className) wrap.className = siblingBlock.className;
    parent.insertBefore(wrap, inputBlock ?? null);

    const fabBtn    = wrap.querySelector('#wvs-fab-btn');
    const fileInput = wrap.querySelector('#wvs-file-input');
    const volInput  = wrap.querySelector('#wvs-volume');
    const volVal    = wrap.querySelector('#wvs-vol-val');
    const volPanel  = wrap.querySelector('#wvs-vol-panel');
    const pickBtn   = wrap.querySelector('#wvs-pick-btn');
    const listenBtn = wrap.querySelector('#wvs-listen-btn');

    const nativeBtn = siblingBlock?.querySelector('button') ?? parent.querySelector('button');
    if (nativeBtn) fabBtn.className = nativeBtn.className;

    handleSliderUpdate(volInput, volPct);

    fabBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (volPanel.classList.toggle('wvs-open')) {
        const closeHandler = (ev) => {
          if (wrap.contains(ev.target)) return;
          volPanel.classList.remove('wvs-open');
          document.removeEventListener('click', closeHandler, true);
        };
        document.addEventListener('click', closeHandler, true);
      }
    });

    pickBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      volPanel.classList.remove('wvs-open');
      fileInput.click();
    });

    volInput.addEventListener('input', () => {
      const pct = parseInt(volInput.value, 10);
      wvsVolume = pct / 100;
      window.wvs.volume = wvsVolume;
      volVal.textContent = `${pct}%`;
      handleSliderUpdate(volInput, pct);
      localStorage.setItem('wvs_volume', String(wvsVolume));
    });

    listenBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      wvsListen = !wvsListen;
      listenBtn.classList.toggle('wvs-listen-active', wvsListen);
      localStorage.setItem('wvs_listen', String(wvsListen));
    });

    fileInput.addEventListener('change', async ({ target }) => {
      const file = target.files[0];
      if (!file) return;
      target.value = '';
      try {
        const base64 = await blobToBase64(file);
        await handleShowTrimDialog(file, base64);
      } catch (err) {
        LOG('Error preparing audio:', err);
        alert(`[VoiceSender] Error: ${err.message}`);
      }
    });
  };

  const handleSliderUpdate = (slider, pct) => {
    const fill = ((pct - 10) / 190 * 100).toFixed(1);
    slider.style.background = `linear-gradient(to right, #00a884 ${fill}%, #2a3942 ${fill}%)`;
  };

  handleLoadSvgs()
    .then(handleInjectButton)
    .catch((err) => {
      LOG('Error loading SVGs, using fallback icons:', err);
      svgs.volume = '🔊';
      svgs.mic = '🎤';
      svgs.headphones = '🎧';
      handleInjectButton();
    });

  setInterval(() => {
    if (!document.getElementById('wvs-btn-wrap')) {
      handleCheckAndInject();
    }
  }, 5000);

})();
