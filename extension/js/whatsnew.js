(function () {
  'use strict';

  const LOGO = '<svg viewBox="0 0 24 24" width="36" height="36" fill="currentColor"><path d="M19.946 1.677a1 1 0 0 0-1.893 0l-.129.378a3 3 0 0 1-1.87 1.87l-.377.129a1 1 0 0 0 0 1.892l.378.13a3 3 0 0 1 1.87 1.869l.128.378a1 1 0 0 0 1.893 0l.13-.378a3 3 0 0 1 1.869-1.87l.378-.129a1 1 0 0 0 0-1.892l-.378-.13a3 3 0 0 1-1.87-1.869zM12 2a5 5 0 0 0-5 5v5a5 5 0 0 0 10 0v-2a1 1 0 1 0-2 0v2a3 3 0 0 1-6 0V7a3 3 0 0 1 3.75-2.906a1 1 0 1 0 .5-1.936A5 5 0 0 0 12 2m1 17.938a8.004 8.004 0 0 0 6.919-6.796a1 1 0 0 0-1.98-.284a6.002 6.002 0 0 1-11.878 0a1 1 0 0 0-1.98.284A8.004 8.004 0 0 0 11 19.938V21a1 1 0 1 0 2 0z"/></svg>';

  const cmpVer = (a, b) => {
    const pa = String(a || '0').split('.').map(Number);
    const pb = String(b || '0').split('.').map(Number);
    for (let i = 0; i < 3; i++) {
      const d = (pa[i] || 0) - (pb[i] || 0);
      if (d) return d;
    }
    return 0;
  };

  const esc = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  const dismiss = async (ver) => {
    try { await chrome.storage.local.set({ lastSeenVersion: ver }); } catch {}
  };

  window.wvs.showWhatsNew = async () => {
    const t = window.wvs.t;
    if (document.getElementById('wvs-news-overlay')) return;
    if (window.wvs.alive && !window.wvs.alive()) return;
    const ver = chrome.runtime.getManifest().version;
    let lastSeenVersion;
    try {
      ({ lastSeenVersion } = await chrome.storage.local.get('lastSeenVersion'));
    } catch {
      return;
    }
    const last = lastSeenVersion || '0.0.0';
    if (cmpVer(ver, last) <= 0) return;

    let log = [];
    try {
      log = await (await fetch(chrome.runtime.getURL('js/changelog.json'))).json();
    } catch {
      await dismiss(ver);
      return;
    }

    const lang = (chrome.i18n.getUILanguage?.() || 'en').toLowerCase().startsWith('es') ? 'es' : 'en';
    const entries = log
      .filter((entry) => cmpVer(entry.version, last) > 0)
      .sort((a, b) => cmpVer(b.version, a.version));
    if (!entries.length) {
      await dismiss(ver);
      return;
    }

    const itemTitle = (item) => (lang === 'es' ? item.title_es : item.title_en) || item.title_en || '';
    const itemBody = (item) => (lang === 'es' ? item.es : item.en) || item.en || '';

    const body = entries.map((entry) => {
      const rows = (entry.items || []).map((item) => `
        <li class="wvs-news-item">
          <strong>${esc(itemTitle(item))}</strong>
          <p>${esc(itemBody(item))}</p>
        </li>`).join('');
      return `
        <section class="wvs-news-release">
          <h2>${t('whatsnew_version')} ${esc(entry.version)}</h2>
          <ul>${rows}</ul>
        </section>`;
    }).join('');

    document.getElementById('wvs-news-overlay')?.remove();
    const overlay = document.createElement('div');
    overlay.id = 'wvs-news-overlay';
    overlay.innerHTML = `
      <div id="wvs-news" role="dialog" aria-modal="true" aria-labelledby="wvs-news-title">
        <button type="button" id="wvs-news-close" aria-label="${t('whatsnew_close')}">
          <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><path d="m12 13.4-4.9 4.9a.95.95 0 1 1-1.4-1.4L10.6 12 5.7 7.1a.95.95 0 1 1 1.4-1.4L12 10.6l4.9-4.9a.95.95 0 1 1 1.4 1.4L13.4 12l4.9 4.9a.95.95 0 1 1-1.4 1.4z"/></svg>
        </button>
        <div class="wvs-news-hero">
          <span class="wvs-news-logo" aria-hidden="true">${LOGO}</span>
          <h1 id="wvs-news-title">${t('whatsnew_title')}</h1>
        </div>
        <div class="wvs-news-log">${body}</div>
        <button type="button" id="wvs-news-ok">${t('whatsnew_continue')}</button>
      </div>`;
    (document.getElementById('app') || document.body).appendChild(overlay);

    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      close();
    };
    const close = () => {
      window.removeEventListener('keydown', onKey, true);
      dismiss(ver);
      overlay.classList.add('wvs-closing');
      overlay.addEventListener('animationend', (e) => { if (e.target === overlay) overlay.remove(); });
      setTimeout(() => overlay.remove(), 280);
    };

    window.addEventListener('keydown', onKey, true);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    overlay.querySelector('#wvs-news-ok').onclick = close;
    overlay.querySelector('#wvs-news-close').onclick = close;
    overlay.querySelector('#wvs-news-ok').focus({ preventScroll: true });
  };
})();
