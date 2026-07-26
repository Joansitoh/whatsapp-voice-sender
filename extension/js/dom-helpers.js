(function () {
  'use strict';

  const LOG = (...args) => console.debug('[WVS]', ...args);
  const t = (key) => chrome.i18n.getMessage(key);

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

    findCancelButton: () =>
      document.querySelector('button[aria-label="Cancelar"], button[aria-label="Cancel"]'),

    findMicButton: () =>
      document.querySelector('[data-icon="mic-outlined"]')?.closest('button') ??
      document.querySelector('button[aria-label="Mensaje de voz"]') ??
      document.querySelector('button[aria-label="Voice message"]') ??
      document.querySelector('[data-icon="ptt"]')?.closest('button'),

    findPauseStopButton: () => {
      const svgTitles = new Set(['ic-pause', 'ptt-stop', 'recorder-stop', 'ic-stop']);
      for (const el of document.querySelectorAll('svg title')) {
        if (svgTitles.has(el.textContent)) return el.closest('button');
      }
      return document.querySelector('[data-icon="ptt-pause"], [data-icon="rec-stop"]')?.closest('button')
        ?? document.querySelector('button[aria-label*="ausar"], button[aria-label*="ause"], button[aria-label*="etener"], button[aria-label*="top record"]');
    },

    findButtonBySvgTitle: (titleText) => {
      for (const el of document.querySelectorAll('svg title')) {
        if (el.textContent === titleText) return el.closest('button');
      }
      return null;
    },

    findRecordingSendButton: () => {
      const btn = window.wvs.findButtonBySvgTitle('ic-send-filled');
      if (btn) return btn;
      const cancelBtn = window.wvs.findCancelButton();
      if (!cancelBtn) return null;
      const toolbar =
        cancelBtn.closest('div[tabindex="0"]') ??
        cancelBtn.parentElement?.parentElement?.parentElement;
      return toolbar?.querySelector('button[aria-label="Enviar"], button[aria-label="Send"]') ?? null;
    },

    handleDebugButtons: () => {
      LOG('All visible buttons with aria-label:');
      document.querySelectorAll('button[aria-label]').forEach((btn, i) => {
        if (!btn.offsetParent) return;
        LOG(
          `  [${i}]`,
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
