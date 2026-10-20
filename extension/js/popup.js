document.documentElement.lang = chrome.i18n.getUILanguage();
document.querySelectorAll('[data-i18n]').forEach((el) => {
  const msg = chrome.i18n.getMessage(el.dataset.i18n);
  if (msg) el.textContent = msg;
});

const rows = [...document.querySelectorAll('.row[data-key]')];
const state = { ...(window.wvs?.DEFAULTS || {}) };

const paint = () => {
  for (const row of rows) {
    const on = state[row.dataset.key] !== false;
    row.classList.toggle('on', on);
    row.setAttribute('aria-pressed', String(on));
  }
};

chrome.storage.sync.get(null).then((stored) => {
  Object.assign(state, stored);
  paint();
});

document.querySelector('.list').addEventListener('click', (e) => {
  const row = e.target.closest('.row[data-key]');
  if (!row) return;
  const key = row.dataset.key;
  state[key] = state[key] === false;
  paint();
  chrome.storage.sync.set({ [key]: state[key] });
});

document.getElementById('open-lib').addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'wvs_open_library' }, () => {
    void chrome.runtime.lastError;
    window.close();
  });
});

chrome.commands.getAll().then((commands) => {
  const shortcut = commands.find((c) => c.name === 'open-library')?.shortcut;
  document.getElementById('shortcut').textContent = shortcut || chrome.i18n.getMessage('popup_shortcut_none');
});
