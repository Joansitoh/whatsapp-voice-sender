(function () {
  'use strict';

  const LOG = (...args) => console.log('[WVS]', ...args);
  const t = (key) => chrome.i18n.getMessage(key);

  const isExternalToWVS = (el) =>
    el && !el.closest('#wvs-btn-wrap') && !el.closest('#wvs-trim-overlay');

  window.wvs = {
    LOG,
    t,

    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),

    blobToBase64: (blob) =>
      new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(',')[1]);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      }),

    waitForElement: (finderFn, timeout) =>
      new Promise((resolve) => {
        const start = Date.now();
        const check = () => {
          const el = finderFn();
          if (el) return resolve(el);
          if (Date.now() - start > timeout) return resolve(null);
          setTimeout(check, 200);
        };
        check();
      }),

    triggerClick: (el) => {
      if (!el) return;
      el.focus?.();
      const rect = el.getBoundingClientRect?.() ?? { left: 0, top: 0, width: 24, height: 24 };
      const clientX = rect.left + rect.width / 2;
      const clientY = rect.top + rect.height / 2;
      const eventOpts = {
        bubbles: true,
        cancelable: true,
        view: window,
        clientX,
        clientY,
        buttons: 1,
        pointerId: 1,
        pointerType: 'mouse',
        isPrimary: true,
      };

      try { el.dispatchEvent(new PointerEvent('pointerdown', eventOpts)); } catch {}
      try { el.dispatchEvent(new MouseEvent('mousedown', eventOpts)); } catch {}
      try { el.dispatchEvent(new PointerEvent('pointerup', { ...eventOpts, buttons: 0 })); } catch {}
      try { el.dispatchEvent(new MouseEvent('mouseup', { ...eventOpts, buttons: 0 })); } catch {}
      try { el.click(); } catch {}
    },

    findCancelButton: () => {
      const candidates = [
        ...document.querySelectorAll('button[aria-label*="ancel" i], [role="button"][aria-label*="ancel" i]'),
        ...document.querySelectorAll('button[aria-label*="eliminar" i], [role="button"][aria-label*="eliminar" i]'),
        ...document.querySelectorAll('button[aria-label*="delete" i], [role="button"][aria-label*="delete" i]'),
        ...[...document.querySelectorAll('[data-icon*="trash"], [data-icon*="delete"], [data-icon="x"]')].map(el => el.closest('button, [role="button"]')),
      ];
      return candidates.find(isExternalToWVS) ?? null;
    },

    findMicButton: () => {
      // 1. Search inside footer or compose area first
      const input = window.wvs.findComposeInput();
      const scope = input?.closest('footer') ?? window.wvs.findToolbarParent(input) ?? document.body;

      const selectors = [
        '[data-icon="mic-outlined"]',
        '[data-icon="ptt"]',
        '[data-icon="mic"]',
        '[data-icon*="mic"]',
        '[data-icon*="ptt"]',
      ];

      for (const sel of selectors) {
        for (const icon of scope.querySelectorAll(sel)) {
          const btn = icon.closest('button, [role="button"]');
          if (isExternalToWVS(btn)) return btn;
        }
      }

      const ariaSelectors = [
        'button[aria-label*="voz" i], [role="button"][aria-label*="voz" i]',
        'button[aria-label*="voice" i], [role="button"][aria-label*="voice" i]',
        'button[aria-label*="grabar" i], [role="button"][aria-label*="grabar" i]',
        'button[aria-label*="record" i], [role="button"][aria-label*="record" i]',
      ];

      for (const sel of ariaSelectors) {
        for (const btn of scope.querySelectorAll(sel)) {
          if (isExternalToWVS(btn)) return btn;
        }
      }

      // 2. Check svg titles inside footer
      for (const title of scope.querySelectorAll('svg title')) {
        const text = title.textContent?.toLowerCase() ?? '';
        if (text.includes('mic') || text.includes('ptt')) {
          const btn = title.closest('button, [role="button"]');
          if (isExternalToWVS(btn)) return btn;
        }
      }

      return null;
    },

    findPauseStopButton: () => {
      const cancelBtn = window.wvs.findCancelButton();
      const bar = cancelBtn?.closest('footer') ??
                  cancelBtn?.closest('div[tabindex]') ??
                  cancelBtn?.parentElement?.parentElement?.parentElement ??
                  document.querySelector('footer');

      if (!bar) return null;

      const byIcon = bar.querySelector(
        '[data-icon*="pause"], [data-icon*="stop"], [data-icon="rec-stop"], [data-icon="ptt-pause"], [data-icon="ptt-stop"]'
      );
      if (byIcon) {
        const btn = byIcon.closest('button, [role="button"]');
        if (isExternalToWVS(btn)) return btn;
      }

      const byAria = bar.querySelector(
        'button[aria-label*="ausar" i], [role="button"][aria-label*="ausar" i], ' +
        'button[aria-label*="ause" i], [role="button"][aria-label*="ause" i], ' +
        'button[aria-label*="etener" i], [role="button"][aria-label*="etener" i], ' +
        'button[aria-label*="stop" i], [role="button"][aria-label*="stop" i]'
      );
      if (isExternalToWVS(byAria)) return byAria;

      for (const el of bar.querySelectorAll('svg title')) {
        const txt = el.textContent?.toLowerCase() ?? '';
        if (txt.includes('pause') || txt.includes('stop')) {
          const btn = el.closest('button, [role="button"]');
          if (isExternalToWVS(btn)) return btn;
        }
      }

      return null;
    },

    findButtonBySvgTitle: (titleText) => {
      for (const el of document.querySelectorAll('svg title')) {
        if (el.textContent === titleText || el.textContent?.includes(titleText)) {
          const btn = el.closest('button, [role="button"]');
          if (isExternalToWVS(btn)) return btn;
        }
      }
      return null;
    },

    findRecordingSendButton: () => {
      const cancelBtn = window.wvs.findCancelButton();
      const bar = cancelBtn?.closest('footer') ??
                  cancelBtn?.closest('div[tabindex]') ??
                  cancelBtn?.parentElement?.parentElement?.parentElement ??
                  document.querySelector('footer');

      if (!bar) return null;

      const byIcon = bar.querySelector(
        '[data-icon="wds-ic-send-filled"], [data-icon="ic-send-filled"], [data-icon*="send"]'
      );
      if (byIcon) {
        const btn = byIcon.closest('button, [role="button"]');
        if (isExternalToWVS(btn)) return btn;
      }

      const byAria = bar.querySelector(
        'button[aria-label*="enviar" i], [role="button"][aria-label*="enviar" i], ' +
        'button[aria-label*="send" i], [role="button"][aria-label*="send" i]'
      );
      if (isExternalToWVS(byAria)) return byAria;

      for (const el of bar.querySelectorAll('svg title')) {
        const txt = el.textContent?.toLowerCase() ?? '';
        if (txt.includes('send')) {
          const btn = el.closest('button, [role="button"]');
          if (isExternalToWVS(btn)) return btn;
        }
      }

      return null;
    },

    handleDebugButtons: () => {
      LOG('All visible buttons / role=button:');
      document.querySelectorAll('button, [role="button"]').forEach((btn, i) => {
        if (!btn.offsetParent || !isExternalToWVS(btn)) return;
        LOG(
          `  [${i}] <${btn.tagName.toLowerCase()}>`,
          `label="${btn.getAttribute('aria-label')}"`,
          `data-icon="${btn.querySelector('[data-icon]')?.getAttribute('data-icon') ?? ''}"`,
          `svg-title="${btn.querySelector('svg title')?.textContent ?? ''}"`,
        );
      });
    },

    findComposeInput: () =>
      document.querySelector('[data-testid="conversation-compose-box-input"]') ??
      document.querySelector('[data-lexical-editor="true"][contenteditable="true"]') ??
      document.querySelector('footer [contenteditable="true"]') ??
      document.querySelector('[role="textbox"][contenteditable="true"][aria-label^="Escribir un mensaje"]') ??
      document.querySelector('[role="textbox"][contenteditable="true"][aria-label^="Type a message"]') ??
      document.querySelector('[role="textbox"][contenteditable="true"]') ??
      document.querySelector('.lexical-rich-text-input'),

    findToolbarParent: (input) => {
      const root = window.wvs.findComposeRow(input);
      if (root) return root;
      const footer = input.closest('footer');
      if (footer) return footer;
      const tabContainer = input.closest('div[tabindex="-1"]');
      if (tabContainer) return tabContainer;
      let node = input.parentElement;
      while (node && node !== document.body) {
        const children = [...node.children];
        const inputBlock = children.find((child) => child.contains(input));
        if (inputBlock && children.some((c) => c !== inputBlock && c.querySelector('button, [role="button"]'))) {
          return node;
        }
        node = node.parentElement;
      }
      return input.parentElement;
    },

    findComposeRow: (input) => {
      if (!input) return null;
      let node = input.parentElement;
      while (node && node !== document.body) {
        const children = [...node.children];
        const inputBlock = children.find((child) => child.contains(input));
        if (inputBlock) {
          const hasToolbarSibling = children.some(
            (child) => child !== inputBlock && child.querySelector('button, [role="button"]')
          );
          if (hasToolbarSibling) return node;
        }
        node = node.parentElement;
      }
      return null;
    },

    findToolbarSiblingBlock: (parent) => {
      const children = [...parent.children];
      const input = window.wvs.findComposeInput();
      const inputBlock = input && children.find((child) => child.contains(input));
      const attachButton = parent.querySelector('button[aria-label="Adjuntar"], button[aria-label="Attach"]');
      const emojiButton = parent.querySelector('button[aria-label*="Emojis"], button[aria-label*="Emoji"]');
      return (emojiButton && children.find((child) => child.contains(emojiButton))) ??
        (attachButton && children.find((child) => child.contains(attachButton))) ??
        children.find((child) => child !== inputBlock && child.querySelector('button, [role="button"]')) ??
        null;
    },
  };
})();
