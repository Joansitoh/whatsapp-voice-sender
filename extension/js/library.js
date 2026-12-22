(function () {
  'use strict';

  const ask = (msg) => new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(msg, (res) => resolve(res || { error: chrome.runtime.lastError?.message }));
    } catch {
      resolve({ error: window.wvs.t('err_reload') });
    }
  });

  // Library lists hold metadata only; each uploaded clip lives under its own key so
  // saving a list never rewrites (or duplicates) megabytes of audio.
  const MAX_FAV = 80;
  const MAX_RECENT = 30;
  const audioKey = (id) => `audio:${id}`;
  const stripAudio = ({ audioData, ...meta }) => meta;
  const localIds = (lib) => new Set([...lib.favorites, ...lib.recents].filter((x) => x.local).map((x) => x.id));

  const loadLib = async () => {
    const { favorites = [], recents = [] } = await chrome.storage.local.get(['favorites', 'recents']);
    const moved = {};
    for (const item of [...favorites, ...recents]) {
      if (item.audioData) moved[audioKey(item.id)] = { audioData: item.audioData, mimeType: item.mimeType };
    }
    const lib = { favorites: favorites.map(stripAudio), recents: recents.map(stripAudio) };
    if (Object.keys(moved).length) await chrome.storage.local.set({ ...moved, ...lib });
    return lib;
  };

  const RELEASES_URL = 'https://github.com/Joansitoh/whatsapp-voice-sender/releases/latest';

  let closeActive = null;

  window.wvs.toast = (message, kind = 'info') => {
    document.getElementById('wvs-toast')?.remove();
    const el = document.createElement('div');
    el.id = 'wvs-toast';
    el.className = `wvs-toast wvs-${kind}`;
    el.setAttribute('role', kind === 'err' ? 'alert' : 'status');
    el.textContent = message;
    (document.getElementById('app') || document.body).appendChild(el);
    setTimeout(() => el.classList.add('wvs-show'), 20);
    setTimeout(() => {
      el.classList.remove('wvs-show');
      setTimeout(() => el.remove(), 220);
    }, 2800);
  };

  window.wvs.openLibrary = async () => {
    const { t, handleShowTrimDialog } = window.wvs;
    if (window.wvs.alive && !window.wvs.alive()) return window.wvs.toast(t('err_reload'), 'err');
    closeActive?.(true);
    document.getElementById('wvs-lib-overlay')?.remove();
    const overlay = document.createElement('div');
    overlay.id = 'wvs-lib-overlay';
    overlay.innerHTML = `
      <div id="wvs-lib" role="dialog" aria-label="${t('lib_title')}">
        <header class="wvs-lib-head">
          <strong>${t('lib_title')}</strong>
          <div class="wvs-lib-head-actions">
            <div class="wvs-lib-head-swap">
              <div class="wvs-lib-head-pair wvs-pair-upload">
                <button type="button" id="wvs-lib-upload" aria-label="${t('lib_upload')}" title="${t('lib_upload')}">
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M11 16V7.85l-2.6 2.6L7 9l5-5 5 5-1.4 1.45-2.6-2.6V16zm-7 4v-2h16v2z"/></svg>
                </button>
                <button type="button" id="wvs-lib-folder" aria-label="${t('lib_upload_folder')}" title="${t('lib_upload_folder')}">
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M10 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z"/></svg>
                </button>
              </div>
              <div class="wvs-lib-head-pair wvs-pair-bulk">
                <button type="button" id="wvs-lib-select-all" aria-label="${t('lib_select_all')}" title="${t('lib_select_all')}">
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M3 5h2v2H3zm4 0h14v2H7zM3 11h2v2H3zm4 0h14v2H7zM3 17h2v2H3zm4 0h14v2H7z"/></svg>
                </button>
                <button type="button" id="wvs-lib-bulk-del" aria-label="${t('lib_delete_ok')}" title="${t('lib_delete_ok')}">
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M7 21a2 2 0 0 1-2-2V7H4V5h5V4h6v1h5v2h-1v12a2 2 0 0 1-2 2zm2-4h2V9H9zm4 0h2V9h-2z"/></svg>
                </button>
              </div>
            </div>
            <button type="button" id="wvs-lib-settings" aria-label="${t('lib_settings')}" title="${t('lib_settings')}" aria-expanded="false" aria-controls="wvs-lib-prefs">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M3 17v2h6v-2zM3 5v2h10V5zm10 16v-2h8v-2h-8v-2h-2v6zM7 9v2H3v2h4v2h2V9zm14 4v-2H11v2zm-6-4h2V7h4V5h-4V3h-2z"/></svg>
            </button>
            <button type="button" id="wvs-lib-close" aria-label="${t('trim_cancel')}">✕</button>
          </div>
          <input id="wvs-lib-file" type="file" accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac" multiple hidden>
          <input id="wvs-lib-dir" type="file" webkitdirectory multiple hidden>
        </header>
        <div id="wvs-lib-prefs" class="wvs-lib-prefs" hidden>
          <p>${t('popup_settings')}</p>
          <div class="wvs-fx">${window.wvs.SETTINGS.map(([key, label]) => `
            <button type="button" class="wvs-fx-row" role="switch" data-key="${key}"><span>${t(label)}</span><i class="wvs-sw"></i></button>`).join('')}
          </div>
        </div>
        <div class="wvs-lib-search">
          <input id="wvs-lib-q" type="search" placeholder="${t('lib_search')}" autocomplete="off">
        </div>
        <nav class="wvs-lib-tabs">
          <button type="button" data-tab="trend" class="wvs-on">${t('lib_tab_trend')}</button>
          <button type="button" data-tab="fav">${t('lib_tab_fav')}</button>
          <button type="button" data-tab="recent">${t('lib_tab_recent')}</button>
          <span class="wvs-lib-ink" aria-hidden="true"></span>
        </nav>
        <div id="wvs-lib-list" class="wvs-lib-list wvs-swap">${t('lib_loading')}</div>
        <a id="wvs-lib-update" class="wvs-lib-update" href="${RELEASES_URL}" target="_blank" rel="noopener" hidden></a>
      </div>`;
    (document.getElementById('app') || document.body).appendChild(overlay);
    const place = () => {
      const panel = overlay.querySelector('#wvs-lib');
      const anchor = document.getElementById('wvs-btn-wrap') || window.wvs.findFooter?.();
      if (!panel) return;
      const r = anchor?.getBoundingClientRect?.() || { right: window.innerWidth - 16, top: window.innerHeight - 72 };
      const width = Math.min(360, window.innerWidth - 16);
      panel.style.width = `${width}px`;
      panel.style.left = 'auto';
      panel.style.right = `${Math.max(8, window.innerWidth - r.right)}px`;
      panel.style.bottom = `${Math.max(8, window.innerHeight - r.top + 8)}px`;
    };
    place();
    window.addEventListener('resize', place);

    let tab = 'trend';
    let items = [];
    let lib = { favorites: [], recents: [] };
    const selected = new Set();
    let visibleIds = [];
    const list = overlay.querySelector('#wvs-lib-list');
    const headActions = overlay.querySelector('.wvs-lib-head-actions');
    const btnUpload = overlay.querySelector('#wvs-lib-upload');
    const btnFolder = overlay.querySelector('#wvs-lib-folder');
    const btnSelectAll = overlay.querySelector('#wvs-lib-select-all');
    const bulkDel = overlay.querySelector('#wvs-lib-bulk-del');
    const q = overlay.querySelector('#wvs-lib-q');
    const blobs = [];
    let debounce;
    let trendSeq = 0;
    let previewSeq = 0;
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      const confirmBox = overlay.querySelector('#wvs-lib-confirm');
      if (confirmBox) confirmBox.querySelector('[data-no]')?.click();
      else close();
    };
    const close = (instant = false) => {
      if (closeActive !== close) return;
      closeActive = null;
      clearTimeout(debounce);
      overlay.classList.add('wvs-closing');
      window.removeEventListener('resize', place);
      window.removeEventListener('keydown', onKey, true);
      document.getElementById('wvs-lib-audio')?.pause();
      blobs.forEach((url) => URL.revokeObjectURL(url));
      if (instant) overlay.remove();
      else setTimeout(() => overlay.remove(), 160);
    };
    closeActive = close;
    window.addEventListener('keydown', onKey, true);
    overlay.querySelector('#wvs-lib-close').onclick = () => close();
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

    // Same switches as the toolbar popup, which WhatsApp Desktop has no way to open.
    const prefs = overlay.querySelector('#wvs-lib-prefs');
    const btnSettings = overlay.querySelector('#wvs-lib-settings');
    const paintPrefs = () => prefs.querySelectorAll('[data-key]').forEach((row) => {
      const on = Boolean(window.wvs.settings?.[row.dataset.key] ?? window.wvs.DEFAULTS[row.dataset.key]);
      row.classList.toggle('on', on);
      row.setAttribute('aria-checked', String(on));
    });
    btnSettings.onclick = () => {
      const open = prefs.hidden;
      paintPrefs();
      prefs.hidden = !open;
      btnSettings.setAttribute('aria-expanded', String(open));
      overlay.querySelector('#wvs-lib').classList.toggle('wvs-prefs-open', open);
    };
    prefs.addEventListener('click', async (e) => {
      const row = e.target.closest('[data-key]');
      if (!row) return;
      const { key } = row.dataset;
      const value = !row.classList.contains('on');
      try {
        await chrome.storage.sync.set({ [key]: value });
        window.wvs.settings = { ...window.wvs.DEFAULTS, ...window.wvs.settings, [key]: value };
      } catch (err) {
        window.wvs.toast(err.message, 'err');
      }
      paintPrefs();
    });

    const showUpdate = async () => {
      const { version } = await ask({ type: 'wvs_update' });
      if (!version) return;
      const link = overlay.querySelector('#wvs-lib-update');
      link.textContent = t('lib_update').replace('__V__', version);
      link.hidden = false;
    };
    showUpdate();

    const escape = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const confirmDel = ({ title, bodyHtml }) => new Promise((resolve) => {
      overlay.querySelector('#wvs-lib-confirm')?.remove();
      const box = document.createElement('div');
      box.id = 'wvs-lib-confirm';
      box.innerHTML = `
        <div class="wvs-lib-confirm-card" role="alertdialog" aria-labelledby="wvs-lib-confirm-title">
          <h2 id="wvs-lib-confirm-title">${escape(title)}</h2>
          <p>${bodyHtml}</p>
          <div class="wvs-lib-confirm-actions">
            <button type="button" data-no>${t('trim_cancel')}</button>
            <button type="button" data-yes>${t('lib_delete_ok')}</button>
          </div>
        </div>`;
      overlay.querySelector('#wvs-lib').appendChild(box);
      let settled = false;
      const done = (ok) => {
        if (box.classList.contains('wvs-closing')) return;
        box.classList.add('wvs-closing');
        const finish = () => {
          if (settled) return;
          settled = true;
          box.remove();
          resolve(ok);
        };
        box.addEventListener('animationend', (e) => { if (e.target === box) finish(); });
        setTimeout(finish, 260);
      };
      box.querySelector('[data-no]').onclick = () => done(false);
      box.querySelector('[data-yes]').onclick = () => done(true);
      box.addEventListener('click', (e) => { if (e.target === box) done(false); });
    });
    const isFav = (id) => lib.favorites.some((x) => x.id === id);
    let stored = new Set();
    const saveLib = async () => {
      lib.favorites = lib.favorites.slice(0, MAX_FAV);
      lib.recents = lib.recents.slice(0, MAX_RECENT);
      const keep = localIds(lib);
      const orphans = [...stored].filter((id) => !keep.has(id)).map(audioKey);
      try {
        await chrome.storage.local.set({ favorites: lib.favorites, recents: lib.recents });
        if (orphans.length) await chrome.storage.local.remove(orphans);
        stored = keep;
        return { ok: true };
      } catch (err) {
        return { error: err.message };
      }
    };
    const canSelect = () => tab === 'fav' || tab === 'recent';
    const syncBulk = () => {
      const selecting = canSelect() && selected.size > 0;
      const n = selected.size;
      const allOn = visibleIds.length > 0 && visibleIds.every((id) => selected.has(id));
      headActions.classList.toggle('wvs-selecting', selecting);
      list.classList.toggle('wvs-selecting', selecting);
      const selLabel = allOn ? t('lib_select_none') : t('lib_select_all');
      btnSelectAll.title = selLabel;
      btnSelectAll.setAttribute('aria-label', selLabel);
      btnSelectAll.classList.toggle('on', allOn);
      const delLabel = `${t('lib_delete_ok')} (${n})`;
      bulkDel.title = delLabel;
      bulkDel.setAttribute('aria-label', delLabel);
    };
    const removeIds = (ids) => {
      const drop = new Set(ids);
      lib.favorites = lib.favorites.filter((x) => !drop.has(x.id));
      lib.recents = lib.recents.filter((x) => !drop.has(x.id));
      ids.forEach((id) => selected.delete(id));
    };
    const loadAudio = async (item) => {
      if (!item.local) return ask({ type: 'wvs_download', url: item.mp3 });
      try {
        const key = audioKey(item.id);
        const { [key]: clip } = await chrome.storage.local.get(key);
        if (clip?.audioData) return { audioData: clip.audioData, mimeType: clip.mimeType || item.mimeType || 'audio/mpeg' };
      } catch {}
      return { error: t('toast_download_fail') };
    };

    const goFav = () => {
      tab = 'fav';
      overlay.querySelectorAll('.wvs-lib-tabs button').forEach((b) => b.classList.toggle('wvs-on', b.dataset.tab === 'fav'));
      overlay.querySelector('.wvs-lib-tabs').style.setProperty('--wvs-tab-x', '100%');
      render(true);
    };

    btnUpload.onclick = () => overlay.querySelector('#wvs-lib-file').click();
    btnFolder.onclick = () => overlay.querySelector('#wvs-lib-dir').click();
    const ingestFiles = async (fileList) => {
      const all = [...(fileList || [])];
      const room = MAX_FAV - lib.favorites.length;
      if (room <= 0) return window.wvs.toast(t('lib_full'), 'err');
      const files = all.filter((f) => window.wvs.isAudioUploadFile(f)).slice(0, room);
      if (!files.length) return window.wvs.toast(t('toast_upload_fail'), 'err');
      btnUpload.classList.add('wvs-busy');
      btnFolder.classList.add('wvs-busy');
      const now = Date.now();
      const added = [];
      try {
        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          const id = `local-${now}-${i}`;
          const mimeType = file.type || 'audio/mpeg';
          await chrome.storage.local.set({ [audioKey(id)]: { audioData: await window.wvs.blobToBase64(file), mimeType } });
          const base = String(file.name || '').replace(/^.*[\\/]/, '');
          added.push({ id, title: base.replace(/\.[^.]+$/, '') || base, mimeType, local: true, addedAt: now });
        }
      } catch (err) {
        window.wvs.toast(err.message, 'err');
      } finally {
        btnUpload.classList.remove('wvs-busy');
        btnFolder.classList.remove('wvs-busy');
      }
      if (!added.length) return;
      // Track the new clips so a later delete prunes their audio keys.
      added.forEach((x) => stored.add(x.id));
      lib.favorites = [...added, ...lib.favorites];
      const saved = await saveLib();
      if (saved?.error) return window.wvs.toast(saved.error, 'err');
      const skipped = all.length - added.length;
      if (skipped > 0) window.wvs.toast(t('lib_skipped').replace('__N__', String(skipped)));
      goFav();
    };
    overlay.querySelector('#wvs-lib-file').onchange = async ({ target }) => {
      const list = [...(target.files || [])];
      target.value = '';
      await ingestFiles(list);
    };
    overlay.querySelector('#wvs-lib-dir').onchange = async ({ target }) => {
      const list = [...(target.files || [])];
      target.value = '';
      await ingestFiles(list);
    };

    const sendItem = async (item) => {
      close();
      window.wvs.toast(t('toast_downloading'));
      const res = await loadAudio(item);
      if (res.error || !res.audioData) return window.wvs.toast(res.error || t('toast_download_fail'), 'err');
      lib.recents = [{ ...stripAudio(item), sentAt: Date.now() }, ...lib.recents.filter((x) => x.id !== item.id)];
      await saveLib();
      await handleShowTrimDialog({ name: item.title, type: res.mimeType }, res.audioData);
    };

    const bumpList = () => {
      list.classList.remove('wvs-swap');
      void list.offsetWidth;
      list.classList.add('wvs-swap');
    };

    const render = (animate) => {
      const source = tab === 'fav' ? lib.favorites : tab === 'recent' ? lib.recents : items;
      const rows = tab === 'trend' ? source : window.wvs.filterLibItems(source, q.value);
      const selectable = canSelect();
      list.classList.toggle('wvs-selectable', selectable);
      if (!selectable) selected.clear();
      else {
        const visible = new Set(rows.map((x) => x.id));
        [...selected].forEach((id) => { if (!visible.has(id)) selected.delete(id); });
      }
      visibleIds = rows.map((x) => x.id);
      syncBulk();
      if (!rows.length) {
        list.textContent = source.length
          ? t('lib_empty')
          : tab === 'fav' ? t('lib_empty_fav') : tab === 'recent' ? t('lib_empty_recent') : t('lib_empty');
        if (animate) bumpList();
        return;
      }
      list.innerHTML = rows.map((item) => `
        <div class="wvs-lib-row" data-id="${escape(item.id)}">
          ${selectable ? `<input type="checkbox" class="wvs-lib-check" ${selected.has(item.id) ? 'checked' : ''} aria-label="${t('lib_select')}">` : ''}
          <button type="button" class="wvs-lib-play" data-act="preview" title="${t('lib_preview')}">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
          </button>
          <span class="wvs-lib-name">${escape(item.title)}</span>
          ${selectable || item.local ? `
          <button type="button" class="wvs-lib-del" data-act="del" title="${t('lib_delete')}">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M7 21a2 2 0 0 1-2-2V7H4V5h5V4h6v1h5v2h-1v12a2 2 0 0 1-2 2zm2-4h2V9H9zm4 0h2V9h-2z"/></svg>
          </button>` : `
          <button type="button" class="wvs-lib-star${isFav(item.id) ? ' on' : ''}" data-act="fav" title="${t('lib_fav')}">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M12 17.3 6.2 21l1.6-6.7L2 9.8l6.9-.6L12 3l3.1 6.2 6.9.6-5.8 4.5L17.8 21z"/></svg>
          </button>`}
          <button type="button" class="wvs-lib-send" data-act="send" title="${t('trim_send')}">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M3.4 20.6V13.5L14.2 12 3.4 10.5V3.4L22 12z"/></svg>
          </button>
        </div>`).join('');
      list.querySelectorAll('.wvs-lib-row').forEach((row) => {
        const item = rows.find((x) => x.id === row.dataset.id);
        if (!item) return;
        const check = row.querySelector('.wvs-lib-check');
        if (check) {
          check.onchange = () => {
            if (check.checked) selected.add(item.id);
            else selected.delete(item.id);
            syncBulk();
          };
        }
        row.querySelectorAll('button').forEach((btn) => {
          btn.onclick = async (e) => {
            e.stopPropagation();
            if (btn.dataset.act === 'del') {
              if (!await confirmDel({
                title: t('lib_delete_title'),
                bodyHtml: `<strong>${escape(item.title)}</strong>. ${t('lib_delete_body')}`,
              })) return;
              removeIds([item.id]);
              await saveLib();
              render();
              return;
            }
            if (btn.dataset.act === 'fav') {
              if (!isFav(item.id) && lib.favorites.length >= MAX_FAV) return window.wvs.toast(t('lib_full'), 'err');
              lib.favorites = isFav(item.id)
                ? lib.favorites.filter((x) => x.id !== item.id)
                : [{ ...stripAudio(item), addedAt: Date.now() }, ...lib.favorites];
              await saveLib();
              render();
              return;
            }
            if (btn.dataset.act === 'send') return sendItem(item);
            const prev = document.getElementById('wvs-lib-audio');
            const wasThis = btn.classList.contains('wvs-playing');
            prev?.pause();
            prev?.remove();
            overlay.querySelectorAll('.wvs-lib-play').forEach((b) => b.classList.remove('wvs-playing'));
            if (wasThis) {
              previewSeq++;
              return;
            }
            btn.classList.add('wvs-playing');
            const seq = ++previewSeq;
            const res = await loadAudio(item);
            if (seq !== previewSeq || !overlay.isConnected) return;
            if (res.error || !res.audioData) {
              btn.classList.remove('wvs-playing');
              return window.wvs.toast(res.error || t('toast_download_fail'), 'err');
            }
            const bin = Uint8Array.from(atob(res.audioData), (c) => c.charCodeAt(0));
            const url = URL.createObjectURL(new Blob([bin], { type: res.mimeType || 'audio/mpeg' }));
            blobs.push(url);
            const audio = Object.assign(document.createElement('audio'), { id: 'wvs-lib-audio', src: url, autoplay: true });
            overlay.appendChild(audio);
            audio.onended = () => { btn.classList.remove('wvs-playing'); audio.remove(); };
          };
        });
      });
      if (animate) bumpList();
    };

    const loadTrend = async () => {
      const seq = ++trendSeq;
      list.textContent = t('lib_loading');
      bumpList();
      const res = await ask({ type: 'wvs_catalog', query: q.value });
      if (seq !== trendSeq || tab !== 'trend') return;
      if (res.error) { list.textContent = res.error; return; }
      items = res.items || [];
      render(true);
    };

    btnSelectAll.onclick = () => {
      const allOn = visibleIds.length > 0 && visibleIds.every((id) => selected.has(id));
      if (allOn) visibleIds.forEach((id) => selected.delete(id));
      else visibleIds.forEach((id) => selected.add(id));
      list.querySelectorAll('.wvs-lib-check').forEach((el) => {
        el.checked = selected.has(el.closest('.wvs-lib-row')?.dataset.id);
      });
      syncBulk();
    };

    bulkDel.onclick = async () => {
      const ids = [...selected];
      if (!ids.length) return;
      if (!await confirmDel({
        title: t('lib_delete_many_title').replace('__N__', String(ids.length)),
        bodyHtml: t('lib_delete_many_body'),
      })) return;
      removeIds(ids);
      await saveLib();
      render(true);
    };

    overlay.querySelectorAll('.wvs-lib-tabs button').forEach((btn, i) => {
      btn.onclick = () => {
        overlay.querySelectorAll('.wvs-lib-tabs button').forEach((b) => b.classList.toggle('wvs-on', b === btn));
        overlay.querySelector('.wvs-lib-tabs').style.setProperty('--wvs-tab-x', `${i * 100}%`);
        tab = btn.dataset.tab;
        selected.clear();
        tab === 'trend' ? loadTrend() : render(true);
      };
    });
    q.addEventListener('input', () => {
      clearTimeout(debounce);
      debounce = setTimeout(() => {
        if (tab === 'trend') loadTrend();
        else render(true);
      }, 280);
    });

    q.focus();
    try {
      lib = await loadLib();
    } catch (err) {
      window.wvs.toast(err.message, 'err');
    }
    stored = localIds(lib);
    await loadTrend();
  };
})();
