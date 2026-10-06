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
    findVoiceCluster: () => {
      const footer = findFooter();
      if (!footer) return null;
      const innerMic = [...footer.querySelectorAll('button[data-tab="11"]')].find((btn) => isVisible(btn) && !isOurs(btn))
        || [...footer.querySelectorAll('button')].find((btn) => {
          if (isOurs(btn) || !isVisible(btn) || !String(btn.className).includes('html-button')) return false;
          return /voz|voice|mic|ptt/i.test(btn.getAttribute('aria-label') || '');
        });
      const outerVoice = [...footer.querySelectorAll('button[aria-label="Mensaje de voz"], button[aria-label="Voice message"]')]
        .find((btn) => isVisible(btn) && !isOurs(btn));
      const voiceBtn = innerMic || outerVoice;
      if (!voiceBtn) return null;
      const outer = innerMic?.parentElement?.closest('button') || outerVoice || innerMic;
      const micSlot = (outer && outer !== innerMic ? outer : voiceBtn).parentElement;
      const cluster = micSlot?.parentElement;
      if (!cluster) return null;
      const attachIcon = footer.querySelector('[data-icon="ic-attach-file"], [data-testid="ic-attach-file"]');
      const attachBtn = attachIcon?.closest('button')
        || footer.querySelector('button[aria-label="Adjuntar"], button[aria-label="Attach"]');
      const template = attachBtn?.closest('span')
        || footer.querySelector('button[aria-label*="Emoji"]')?.closest('span');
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
      try { target.dispatchEvent(new PointerEvent('click', { ...opts, buttons: 0 })); } catch {}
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
    findRecordingSendButton: () => {
      const footer = findFooter();
      if (!footer) return null;
      const icon = footer.querySelector('[data-icon*="send" i], [data-testid*="ptt-send" i], [data-testid*="send" i], button[aria-label*="Enviar" i], button[aria-label*="Send" i]');
      const named = icon?.closest(BTN);
      if (named && !isOurs(named)) return named.querySelector('button') || named;
      const btns = [...footer.querySelectorAll(BTN)].filter((btn) => (
        btn.isConnected && !isOurs(btn) && btn.getClientRects().length
      ));
      let best = null;
      let bestX = -Infinity;
      for (const btn of btns) {
        if (matchControl(btn, ['delete', 'trash', 'eliminar', 'pause', 'pausar', 'play', 'reproduc', 'mic', 'voz'])) continue;
        const x = btn.getBoundingClientRect().right;
        if (x > bestX) {
          bestX = x;
          best = btn;
        }
      }
      return best;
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
    findToolbarParent: (input) => {
      const footer = findFooter();
      let node = input?.parentElement;
      while (node && node !== document.body && node !== footer) {
        const kids = [...node.children];
        const inputBlock = kids.find((child) => child.contains(input));
        const iconSibling = kids.some((child) => (
          child !== inputBlock && child.querySelector(BTN) && !child.id?.startsWith?.('wvs-')
        ));
        if (inputBlock && iconSibling) return node;
        node = node.parentElement;
      }
      if (footer && input && footer.contains(input)) {
        const kids = [...footer.children];
        const inputBlock = kids.find((child) => child.contains(input));
        if (inputBlock && kids.length > 1) return footer;
      }
      return input?.parentElement || null;
    },
    findComposeRow: (input) => window.wvs.findToolbarParent(input),
    findToolbarSiblingBlock: (parent) => {
      const kids = [...parent.children];
      const input = findComposeInput();
      const inputBlock = input && kids.find((child) => child.contains(input));
      const native = parent.querySelector(
        'button[aria-label*="emoji" i], button[aria-label*="sticker" i], button[aria-label*="adjunt" i], button[aria-label*="attach" i], [data-icon*="plus" i], [data-icon*="attach" i]'
      );
      return (native && kids.find((child) => child.contains(native)))
        || kids.find((child) => child !== inputBlock && child.querySelector(BTN) && child.id !== 'wvs-btn-wrap')
        || null;
    },
    snapshotChat: () => {
      const main = document.querySelector('#main');
      const ids = [...(main?.querySelectorAll('[data-id]') || [])].map((el) => el.getAttribute('data-id')).filter(Boolean);
      const msgs = main?.querySelectorAll('[data-testid="msg-container"], [data-testid="msg-dblcheck"], audio') || [];
      return { main, ids: new Set(ids), count: msgs.length };
    },
    outgoingVoiceAppeared: (snap) => {
      const main = document.querySelector('#main');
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
