(function () {
  'use strict';

  const ICONS = {
    logo: '<svg viewBox="0 0 24 24" width="36" height="36" fill="currentColor"><path d="M19.946 1.677a1 1 0 0 0-1.893 0l-.129.378a3 3 0 0 1-1.87 1.87l-.377.129a1 1 0 0 0 0 1.892l.378.13a3 3 0 0 1 1.87 1.869l.128.378a1 1 0 0 0 1.893 0l.13-.378a3 3 0 0 1 1.869-1.87l.378-.129a1 1 0 0 0 0-1.892l-.378-.13a3 3 0 0 1-1.87-1.869zM12 2a5 5 0 0 0-5 5v5a5 5 0 0 0 10 0v-2a1 1 0 1 0-2 0v2a3 3 0 0 1-6 0V7a3 3 0 0 1 3.75-2.906a1 1 0 1 0 .5-1.936A5 5 0 0 0 12 2m1 17.938a8.004 8.004 0 0 0 6.919-6.796a1 1 0 0 0-1.98-.284a6.002 6.002 0 0 1-11.878 0a1 1 0 0 0-1.98.284A8.004 8.004 0 0 0 11 19.938V21a1 1 0 1 0 2 0z"/></svg>',
    library: '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M4 5h2v14H4zm4 0h2v14H8zm3.5 0 7.5 3.6v10.2L11.5 19z"/></svg>',
    upload: '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M11 16V7.85l-2.6 2.6L7 9l5-5 5 5-1.4 1.45-2.6-2.6V16zm-7 4v-2h16v2z"/></svg>',
    wave: '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M12 3v18h-2V3zm-4 4v10H6V7zm8 2v6h-2V9zm4-4v14h-2V5zM4 9v6H2V9z"/></svg>',
    sliders: '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M3 7h10v2H3zm14 0h4v2h-4zm-8 8H3v2h6zm4-10a2 2 0 1 1 0 4 2 2 0 0 1 0-4zm-4 8a2 2 0 1 1 0 4 2 2 0 0 1 0-4zm8 0h4v2h-4z"/></svg>',
  };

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

  const preview = (kind) => {
    const bars = [10, 22, 34, 18, 42, 26, 38, 14, 30, 20, 36, 16, 28, 12, 24];
    if (kind === 'wave') {
      return `<div class="wvs-np wvs-np-wave" aria-hidden="true">
        <div class="wvs-np-bars">${bars.map((h, n) => `<i style="--h:${h}px;--d:${n * 60}ms"></i>`).join('')}</div>
      </div>`;
    }
    const icon = ICONS[kind] || ICONS.library;
    return `<div class="wvs-np" aria-hidden="true">
      <span class="wvs-np-badge">${icon}</span>
      <div class="wvs-np-skel"><i></i><i></i><i class="short"></i></div>
    </div>`;
  };

  const dismiss = (ver) => chrome.storage.local.set({ lastSeenVersion: ver });

  window.wvs.showWhatsNew = async () => {
    const t = window.wvs.t;
    const ver = chrome.runtime.getManifest().version;
    const { lastSeenVersion } = await chrome.storage.local.get('lastSeenVersion');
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
    const items = log
      .filter((entry) => cmpVer(entry.version, last) > 0)
      .sort((a, b) => cmpVer(b.version, a.version))
      .flatMap((entry) => (entry.items || []).map((item) => ({ ...item, version: entry.version })));
    if (!items.length) {
      await dismiss(ver);
      return;
    }

    const txt = (item) => (lang === 'es' ? item.es : item.en) || item.en || '';
    const title = (item) => (lang === 'es' ? item.title_es : item.title_en) || item.title_en || txt(item);
    const shot = (item) => item.image
      ? `<img class="wvs-np-img" src="${chrome.runtime.getURL(item.image)}" alt="">`
      : preview(item.preview || item.icon);

    document.getElementById('wvs-news-overlay')?.remove();
    const overlay = document.createElement('div');
    overlay.id = 'wvs-news-overlay';
    overlay.innerHTML = `
      <div id="wvs-news" role="dialog" aria-labelledby="wvs-news-title">
        <button type="button" id="wvs-news-close" aria-label="${t('whatsnew_close')}">
          <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><path d="m12 13.4-4.9 4.9a.95.95 0 1 1-1.4-1.4L10.6 12 5.7 7.1a.95.95 0 1 1 1.4-1.4L12 10.6l4.9-4.9a.95.95 0 1 1 1.4 1.4L13.4 12l4.9 4.9a.95.95 0 1 1-1.4 1.4z"/></svg>
        </button>
        <div class="wvs-news-hero">
          <span class="wvs-news-logo" aria-hidden="true">${ICONS.logo}</span>
          <h1 id="wvs-news-title">${t('whatsnew_title')}</h1>
          <span class="wvs-news-ver">${t('whatsnew_version')} ${esc(items[0].version || ver)}</span>
        </div>
        <div class="wvs-news-stage"></div>
        <div class="wvs-news-dots" hidden></div>
        <button type="button" id="wvs-news-ok"></button>
      </div>`;
    (document.getElementById('app') || document.body).appendChild(overlay);

    const stage = overlay.querySelector('.wvs-news-stage');
    const dots = overlay.querySelector('.wvs-news-dots');
    const ok = overlay.querySelector('#wvs-news-ok');
    let i = 0;

    const paint = (dir) => {
      const item = items[i];
      stage.innerHTML = `
        ${shot(item)}
        <div class="wvs-news-copy">
          <span class="wvs-news-icon">${ICONS[item.icon] || ICONS.library}</span>
          <div>
            <h2>${esc(title(item))}</h2>
            <p>${esc(txt(item))}</p>
          </div>
        </div>`;
      stage.classList.remove('wvs-news-fwd', 'wvs-news-back');
      if (dir) {
        void stage.offsetWidth;
        stage.classList.add(dir > 0 ? 'wvs-news-fwd' : 'wvs-news-back');
      }
      if (items.length > 1) {
        dots.hidden = false;
        dots.innerHTML = items.map((_, n) => `<button type="button" data-i="${n}" class="${n === i ? 'on' : ''}" aria-label="${n + 1}"></button>`).join('');
      }
      ok.textContent = i === items.length - 1 ? t('whatsnew_continue') : t('whatsnew_next');
    };

    const go = (next) => {
      if (next === i || next < 0 || next >= items.length) return;
      const dir = next > i ? 1 : -1;
      i = next;
      paint(dir);
    };

    const close = () => {
      dismiss(ver);
      overlay.classList.add('wvs-closing');
      overlay.addEventListener('animationend', () => overlay.remove(), { once: true });
      setTimeout(() => overlay.remove(), 280);
    };

    paint();
    ok.onclick = () => (i < items.length - 1 ? go(i + 1) : close());
    dots.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-i]');
      if (btn) go(Number(btn.dataset.i));
    });
    overlay.querySelector('#wvs-news-close').onclick = close;
    overlay.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') go(i + 1);
      if (e.key === 'ArrowLeft') go(i - 1);
    });
  };
})();
