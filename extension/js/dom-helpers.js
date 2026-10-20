(function () {
  'use strict';

  const core = window.wvs || {};
  const LOG = (...args) => console.log('[WVS]', ...args);
  const t = (key) => (typeof chrome !== 'undefined' && chrome.i18n?.getMessage(key)) || key;

  const OUR = '[id^="wvs-"]';
  const FOOTER = 'footer, [data-testid="compose-box-footer"], [data-testid="conversation-footer"]';
  const COMPOSE = '[contenteditable="true"], [data-testid="conversation-compose-box-input"]';
  const BTN = 'button, [role="button"]';
  const MSG = '[data-testid="conversation-panel-messages"], [data-testid="msg-container"], [role="listitem"]';

  const isOurs = (el) => Boolean(el?.closest?.(OUR));
  const isDisabled = (el) => Boolean(el?.disabled || el?.closest?.('[disabled], [aria-disabled="true"], [inert]'));

  const isVisible = (el) => {
    if (!el?.isConnected || !el.getClientRects?.().length) return false;
    for (let node = el; node; node = node.parentElement) {
      if (node.hidden || node.getAttribute?.('aria-hidden') === 'true') return false;
      const style = window.getComputedStyle(node);
      if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse' || style.opacity === '0') return false;
    }
    return true;
  };

  const tokensOf = (el) => {
    const icons = [];
    const labels = [];
    const visit = (node) => {
      if (!node?.getAttribute) return;
      icons.push(node.getAttribute('data-icon'), node.getAttribute('data-testid'));
      labels.push(node.getAttribute('aria-label'), node.getAttribute('title'));
      if (node.matches?.('svg title')) labels.push(node.textContent);
    };
    visit(el);
    el?.querySelectorAll?.('[data-icon], [data-testid], [aria-label], [title], svg title').forEach(visit);
    return {
      icons: icons.filter(Boolean),
      labels: labels.filter(Boolean),
    };
  };

  const composeHasText = (input) => {
    if (!input) return false;
    const text = String(input.value || input.textContent || '').replace(/[\u200B-\u200D\uFEFF\u00A0]/g, ' ').trim();
    return Boolean(text || input.querySelector?.('img[alt]'));
  };

  const findFooter = () => {
    const mains = [
      ...document.querySelectorAll('#main, [data-testid="conversation-panel-wrapper"], div[role="main"]'),
    ].filter((el) => isVisible(el) && !isOurs(el));
    const main = mains.find((el) => el.contains(document.activeElement)) || mains[0];
    const scope = main || document;
    const footers = [...scope.querySelectorAll(FOOTER)].filter((footer) => (
      isVisible(footer) && !isOurs(footer) && !footer.closest(MSG)
    ));
    return footers.find((footer) => footer.querySelector(COMPOSE) || footer.querySelector('[data-testid="compose-box"]'))
      || footers.find((footer) => footer.querySelector(BTN))
      || null;
  };

  const findChatMain = () => document.querySelector('#main')
    || findFooter()?.closest('[data-testid="conversation-panel-wrapper"], div[role="main"]')
    || null;

  const findComposeInput = () => {
    const footer = findFooter();
    const scoped = footer ? [...footer.querySelectorAll(COMPOSE)] : [];
    return scoped.find((el) => isVisible(el) && !isOurs(el))
      || document.querySelector('[data-testid="conversation-compose-box-input"]')
      || document.querySelector('footer [contenteditable="true"]')
      || document.querySelector('[data-lexical-editor="true"][contenteditable="true"]')
      || document.querySelector('[role="textbox"][contenteditable="true"]');
  };

  const findMicButton = (opts = {}) => {
    const footer = findFooter();
    if (!footer) return null;
    const input = findComposeInput();
    if (!opts.ignoreText && input && composeHasText(input)) return null;
    let best = null;
    let bestScore = 0;
    for (const btn of footer.querySelectorAll(BTN)) {
      if (isOurs(btn) || isDisabled(btn) || !isVisible(btn) || btn.closest(MSG)) continue;
      const score = core.scoreMicControl(tokensOf(btn));
      if (score > bestScore) {
        best = btn;
        bestScore = score;
      }
    }
    return best;
  };

  const matchControl = (el, kinds) => {
    const { icons, labels } = tokensOf(el);
    const hay = [...icons, ...labels].map(core.foldText).join(' ');
    return kinds.some((kind) => hay.includes(kind));
  };

  const findBarButton = (kinds) => {
    const footer = findFooter();
    if (!footer) return null;
    for (const btn of footer.querySelectorAll(BTN)) {
      if (isOurs(btn) || !isVisible(btn) || isDisabled(btn)) continue;
      if (matchControl(btn, kinds)) return btn;
    }
    return null;
  };

  Object.assign(window.wvs, {
    LOG,
    t,
    isVisible,
    findFooter,
    findComposeInput,
    findMicButton,
    // Layered lookups so a WhatsApp redesign degrades gracefully instead of breaking:
    // stable attributes first, then language-independent icon/label scoring.
    findVoiceCluster: () => {
      const footer = findFooter();
      if (!footer) return null;
      const innerMic = [...footer.querySelectorAll('button[data-tab="11"]')].find((btn) => isVisible(btn) && !isOurs(btn))
        || findMicButton({ ignoreText: true });
      if (!innerMic) return null;
      const outer = innerMic.parentElement?.closest('button') || innerMic;
      const micSlot = outer.parentElement;
      const cluster = micSlot?.parentElement;
      if (!cluster || !footer.contains(cluster)) return null;
      const nativeIcon = footer.querySelector(
        '[data-icon*="attach" i], [data-testid*="attach" i], [data-icon*="plus" i], [data-icon*="emoji" i], [data-icon*="smiley" i]',
      );
      const nativeBtn = nativeIcon?.closest(BTN);
      const template = nativeBtn && !isOurs(nativeBtn) ? (nativeBtn.closest('span') || nativeBtn) : null;
      return { cluster, micSlot, template, innerMic };
    },
    composeHasText,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    blobToBase64: (blob) => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1]);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    }),
    waitForElement: (finderFn, timeout, every = 80) => new Promise((resolve) => {
      const start = Date.now();
      const tick = () => {
        const el = finderFn();
        if (el) return resolve(el);
        if (Date.now() - start > timeout) return resolve(null);
        setTimeout(tick, every);
      };
      tick();
    }),
    triggerClick: (el) => {
      if (!el) return;
      const target = el.querySelector?.('button') || el;
      target.focus?.();
      const rect = target.getBoundingClientRect?.() ?? { left: 0, top: 0, width: 24, height: 24 };
      const clientX = rect.left + rect.width / 2;
      const clientY = rect.top + rect.height / 2;
      const opts = {
        bubbles: true, cancelable: true, view: window, clientX, clientY,
        buttons: 1, pointerId: 1, pointerType: 'mouse', isPrimary: true,
      };
      try { target.dispatchEvent(new PointerEvent('pointerdown', opts)); } catch {}
      try { target.dispatchEvent(new MouseEvent('mousedown', opts)); } catch {}
      try { target.dispatchEvent(new PointerEvent('pointerup', { ...opts, buttons: 0 })); } catch {}
      try { target.dispatchEvent(new MouseEvent('mouseup', { ...opts, buttons: 0 })); } catch {}
      try { target.click(); } catch {}
    },
    findCancelButton: () => findBarButton([
      'cancel', 'eliminar', 'delete', 'trash', 'discard', 'descartar', 'borrar',
      'apagar', 'lixeira', 'papelera', 'annuler', 'abbrechen', 'bin', 'garbage',
    ]),
    findRecordingDiscard: () => {
      const footer = findFooter();
      if (!footer) return null;
      const icon = footer.querySelector(
        '[data-icon*="trash" i], [data-icon*="delete" i], [data-testid*="trash" i], [data-testid*="delete" i]',
      );
      const named = icon?.closest(BTN);
      if (named && !isOurs(named) && isVisible(named) && !isDisabled(named)) {
        return named.querySelector('button') || named;
      }
      return findBarButton([
        'trash', 'delete', 'eliminar', 'discard', 'descartar', 'borrar',
        'apagar', 'lixeira', 'papelera', 'bin', 'garbage',
      ]);
    },
    findPauseStopButton: () => {
      const footer = findFooter();
      if (!footer) return null;
      const icon = footer.querySelector('[data-icon*="pause" i], [data-testid*="pause" i], [data-icon*="stop" i]');
      const named = icon?.closest(BTN);
      if (named && !isOurs(named) && isVisible(named) && !isDisabled(named)) {
        return named.querySelector('button') || named;
      }
      return findBarButton(['pause', 'pausar', 'stop', 'detener', 'parar']);
    },
    findRecordingBar: () => {
      const footer = findFooter();
      if (!footer) return null;
      const recording = core.isRecordingUi({
        hasPause: Boolean(window.wvs.findPauseStopButton()),
        hasTrash: Boolean(window.wvs.findRecordingDiscard()),
        hasTimer: /\d:\d{2}/.test(footer.textContent || ''),
      });
      return recording ? footer : null;
    },
    snapshotChat: () => {
      const main = findChatMain();
      const ids = [...(main?.querySelectorAll('[data-id]') || [])].map((el) => el.getAttribute('data-id')).filter(Boolean);
      const msgs = main?.querySelectorAll('[data-testid="msg-container"], [data-testid="msg-dblcheck"], audio') || [];
      return { main, ids: new Set(ids), count: msgs.length };
    },
    outgoingVoiceAppeared: (snap) => {
      const main = findChatMain();
      if (!main) return false;
      const ids = [...main.querySelectorAll('[data-id]')].map((el) => el.getAttribute('data-id')).filter(Boolean);
      if (ids.some((id) => !snap.ids.has(id))) return true;
      const msgs = main.querySelectorAll('[data-testid="msg-container"], [data-testid="msg-dblcheck"], audio');
      return msgs.length > (snap.count || 0);
    },
    handleDebugButtons: () => {
      LOG('footer buttons:');
      const footer = findFooter();
      footer?.querySelectorAll(BTN).forEach((btn, i) => {
        if (!isVisible(btn)) return;
        const { icons, labels } = tokensOf(btn);
        LOG(`  [${i}]`, labels[0] || '', icons[0] || '');
      });
    },
  });
})();
