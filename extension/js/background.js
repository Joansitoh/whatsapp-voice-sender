'use strict';
importScripts('wvs-core.js');

const core = globalThis.wvs || {};
const ALLOWED = new Set(['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/webm', 'audio/mp4', 'audio/aac', 'audio/flac']);
const MAX_BYTES = 20 * 1024 * 1024;
const WA_URL = 'https://web.whatsapp.com/';

chrome.runtime.onInstalled.addListener(({ reason }) => {
  // Fresh installs shouldn't see the whole changelog as "what's new".
  if (reason === 'install') chrome.storage.local.set({ lastSeenVersion: chrome.runtime.getManifest().version });
});

let catalog = null;
const loadCatalog = async () => {
  catalog ||= await (await fetch(chrome.runtime.getURL('js/catalog.json'))).json();
  return catalog;
};

const searchCatalog = async (query) => {
  const q = String(query || '').trim().slice(0, 80).toLowerCase();
  const bundled = await loadCatalog();
  let rows = bundled;
  if (q) {
    rows = bundled.filter((item) => item.title.toLowerCase().includes(q));
    const slug = q.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (slug) {
      const guessed = `https://www.myinstants.com/media/sounds/${slug}.mp3`;
      if (core.isAllowedSoundUrl(guessed) && !rows.some((item) => item.mp3 === guessed)) {
        try {
          const head = await fetch(guessed, { method: 'HEAD' });
          if (head.ok) rows = [{ id: slug, title: String(query).trim(), mp3: guessed }, ...rows];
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

// Chrome updates the extension through the store. WhatsApp Desktop can't, so there we
// ask GitHub once a day. Only the desktop installer writes desktop.json.
const RELEASES_API = 'https://api.github.com/repos/Joansitoh/whatsapp-voice-sender/releases/latest';
const UPDATE_EVERY_MS = 24 * 60 * 60 * 1000;

const isDesktop = async () => {
  try {
    return (await fetch(chrome.runtime.getURL('desktop.json'))).ok;
  } catch {
    return false;
  }
};

const findUpdate = async () => {
  if (!await isDesktop()) return {};
  let { updateCheck } = await chrome.storage.local.get('updateCheck');
  if (!updateCheck || Date.now() - updateCheck.at > UPDATE_EVERY_MS) {
    let latest = updateCheck?.latest || '';
    try {
      const res = await fetch(RELEASES_API, { credentials: 'omit' });
      if (res.ok) latest = String((await res.json()).tag_name || '').replace(/^v/i, '');
    } catch {}
    updateCheck = { at: Date.now(), latest };
    await chrome.storage.local.set({ updateCheck });
  }
  const { version } = chrome.runtime.getManifest();
  return core.compareVersions(updateCheck.latest, version) > 0 ? { version: updateCheck.latest } : {};
};

// Works even if WhatsApp changes its DOM and our inline button can't be placed.
const openLibraryInWhatsApp = async () => {
  const [tab] = await chrome.tabs.query({ url: `${WA_URL}*` });
  if (!tab) {
    await chrome.tabs.create({ url: WA_URL });
    return;
  }
  await chrome.tabs.update(tab.id, { active: true });
  await chrome.windows.update(tab.windowId, { focused: true });
  chrome.tabs.sendMessage(tab.id, { action: 'openLibrary' }).catch(() => {});
};

chrome.commands.onCommand.addListener((command) => {
  if (command === 'open-library') openLibraryInWhatsApp();
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  const run = async () => {
    if (msg?.type === 'wvs_catalog') return { items: await searchCatalog(msg.query) };
    if (msg?.type === 'wvs_download') return downloadSound(msg.url);
    if (msg?.type === 'wvs_update') return findUpdate();
    if (msg?.type === 'wvs_open_library') {
      await openLibraryInWhatsApp();
      return { ok: true };
    }
    throw new Error('unknown');
  };
  run().then(sendResponse).catch((err) => sendResponse({ error: err.message }));
  return true;
});
