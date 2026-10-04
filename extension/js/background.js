'use strict';
importScripts('wvs-core.js');

const core = globalThis.wvs || {};
const ALLOWED = new Set(['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/webm', 'audio/mp4', 'audio/aac', 'audio/flac']);
const MAX_BYTES = 20 * 1024 * 1024;

const countryFromLang = () => {
  const lang = (chrome.i18n.getUILanguage?.() || 'en').toLowerCase();
  if (lang.startsWith('pt')) return 'br';
  if (lang.startsWith('es')) return 'es';
  if (lang.startsWith('fr')) return 'fr';
  if (lang.startsWith('de')) return 'de';
  if (lang.startsWith('it')) return 'it';
  return 'us';
};

const defaults = () => ({ ...core.DEFAULTS, catalogCountry: countryFromLang() });

chrome.runtime.onInstalled.addListener(async () => {
  const current = await chrome.storage.sync.get(null);
  const seed = {};
  for (const [key, value] of Object.entries(defaults())) {
    if (!(key in current)) seed[key] = value;
  }
  if (Object.keys(seed).length) await chrome.storage.sync.set(seed);
});

const searchCatalog = async (query) => {
  const q = String(query || '').trim().slice(0, 80).toLowerCase();
  const bundled = await (await fetch(chrome.runtime.getURL('js/catalog.json'))).json();
  let rows = bundled;
  if (q) {
    rows = bundled.filter((item) => item.title.toLowerCase().includes(q));
    const slug = q.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (slug) {
      const guessed = `https://www.myinstants.com/media/sounds/${slug}.mp3`;
      if (core.isAllowedSoundUrl(guessed) && !rows.some((item) => item.mp3 === guessed)) {
        try {
          const head = await fetch(guessed, { method: 'HEAD' });
          if (head.ok) rows = [{ id: slug, title: query.trim(), mp3: guessed }, ...rows];
        } catch {}
      }
    }
  }
  return core.parseCatalogPayload({ data: rows });
};

const downloadSound = async (url) => {
  if (!core.isAllowedSoundUrl(url)) throw new Error('blocked url');
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const type = (res.headers.get('content-type') || 'audio/mpeg').split(';')[0].trim().toLowerCase();
  if (type && !ALLOWED.has(type) && !type.startsWith('audio/')) throw new Error('not audio');
  const buf = await res.arrayBuffer();
  if (!buf.byteLength || buf.byteLength > MAX_BYTES) throw new Error('audio too large');
  const bytes = new Uint8Array(buf);
  let b64 = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    b64 += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return { audioData: btoa(b64), mimeType: ALLOWED.has(type) ? type : 'audio/mpeg' };
};

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  const run = async () => {
    if (msg?.type === 'wvs_get_settings') {
      return { settings: { ...defaults(), ...(await chrome.storage.sync.get(null)) } };
    }
    if (msg?.type === 'wvs_save_settings') {
      await chrome.storage.sync.set(msg.settings || {});
      return { ok: true };
    }
    if (msg?.type === 'wvs_catalog') {
      return { items: await searchCatalog(msg.query, msg.country) };
    }
    if (msg?.type === 'wvs_download') {
      return await downloadSound(msg.url);
    }
    if (msg?.type === 'wvs_library_get') {
      const { favorites = [], recents = [] } = await chrome.storage.local.get(['favorites', 'recents']);
      return { favorites, recents };
    }
    if (msg?.type === 'wvs_library_set') {
      await chrome.storage.local.set({
        favorites: (msg.favorites || []).slice(0, 80),
        recents: (msg.recents || []).slice(0, 30),
      });
      return { ok: true };
    }
    throw new Error('unknown');
  };
  run().then(sendResponse).catch((err) => sendResponse({ error: err.message }));
  return true;
});
