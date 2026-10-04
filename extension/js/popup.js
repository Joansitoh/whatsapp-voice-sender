document.querySelectorAll('[data-i18n]').forEach((el) => {
  const msg = chrome.i18n.getMessage(el.dataset.i18n);
  if (msg) el.textContent = msg;
});

const keys = ['normalize', 'fadeIn', 'fadeOut', 'silenceTrim', 'listen'];
const rows = [...document.querySelectorAll('.row[data-key]')];
const state = { ...(window.wvs?.DEFAULTS || {}) };

const paint = () => {
  for (const row of rows) {
    row.classList.toggle('on', state[row.dataset.key] !== false);
  }
};

const save = () => {
  const settings = {};
  for (const key of keys) settings[key] = state[key] !== false;
  chrome.runtime.sendMessage({ type: 'wvs_save_settings', settings });
};

chrome.runtime.sendMessage({ type: 'wvs_get_settings' }, (res) => {
  Object.assign(state, res?.settings || {});
  paint();
});

document.querySelector('.list').addEventListener('click', (e) => {
  const row = e.target.closest('.row[data-key]');
  if (!row) return;
  const key = row.dataset.key;
  state[key] = state[key] === false;
  paint();
  save();
});
