'use strict';

const assert = require('assert');
const core = require('../extension/js/wvs-core.js');

assert.equal(core.foldText('Mensagem de Voz'), 'mensagem de voz');
assert.ok(core.scoreMicControl({ icons: ['mic-outlined'], labels: [] }) >= 2);
assert.equal(core.scoreMicControl({ icons: ['send'], labels: ['send'] }), 0);
assert.ok(core.scoreMicControl({ icons: [], labels: ['voice message'] }) >= 1);

assert.equal(core.shortcutMatches({ altKey: true, ctrlKey: false, metaKey: false, shiftKey: false, key: 'a' }, 'Alt+A'), true);
assert.equal(core.shortcutMatches({ altKey: true, ctrlKey: false, metaKey: false, shiftKey: false, key: 'm' }, 'Alt+A'), false);

const sr = 1000;
const data = new Float32Array(1000);
for (let i = 200; i < 800; i++) data[i] = 0.5;
const bounds = core.silenceBounds(data, sr, 0.01, 20);
assert.ok(bounds.startSec <= 0.22);
assert.ok(bounds.endSec >= 0.78);

const n = new Float32Array([0, 0.1, -0.2]);
core.normalizePeak(n, 0.9);
assert.ok(Math.abs(Math.max(...[...n].map(Math.abs)) - 0.9) < 1e-5);

const mono = core.mixToMono([new Float32Array([1, 1]), new Float32Array([-1, 1])]);
assert.equal(mono[0], 0);
assert.equal(mono[1], 1);

assert.equal(core.isAllowedSoundUrl('https://www.myinstants.com/media/sounds/x.mp3'), true);
assert.equal(core.isAllowedSoundUrl('https://evil.example/x.mp3'), false);

const items = core.parseCatalogPayload({
  data: [{ id: '1', title: 'Bruh', mp3: 'https://www.myinstants.com/media/sounds/bruh.mp3' }],
});
assert.equal(items.length, 1);
assert.equal(items[0].title, 'Bruh');

const htmlItems = core.parseCatalogHtml(`
  <div class="instant"><button onclick="play('/media/sounds/vine-boom.mp3', 'x')"></button>
  <a class="instant-link">VINE BOOM SOUND</a></div>
  <div class="instant"><button onclick="play('/media/sounds/bruh.mp3', 'x')"></button>
  <a class="instant-link">BRUH</a></div>
`);
assert.equal(htmlItems.length, 2);
assert.equal(htmlItems[0].mp3, 'https://www.myinstants.com/media/sounds/vine-boom.mp3');

// Reply quote may have a close/X and even a time — not a recording
assert.equal(core.isRecordingUi({ hasPause: false, hasTrash: false, hasTimer: true }), false);
assert.equal(core.isRecordingUi({ hasPause: false, hasTrash: false, hasTimer: false }), false);
// Live recording: pause control, or trash+timer together
assert.equal(core.isRecordingUi({ hasPause: true, hasTrash: false, hasTimer: false }), true);
assert.equal(core.isRecordingUi({ hasPause: false, hasTrash: true, hasTimer: true }), true);
assert.equal(core.isRecordingUi({ hasPause: false, hasTrash: true, hasTimer: false }), false);

assert.equal(core.isAudioUploadFile({ name: 'meme.mp3', type: 'audio/mpeg', size: 1000 }), true);
assert.equal(core.isAudioUploadFile({ name: 'readme.txt', type: 'text/plain', size: 1000 }), false);
assert.equal(core.isAudioUploadFile({ name: 'big.mp3', type: 'audio/mpeg', size: 13 * 1024 * 1024 }), false);

assert.deepEqual(
  core.filterLibItems([{ title: 'Bruh' }, { title: 'Vine Boom' }], 'vin'),
  [{ title: 'Vine Boom' }],
);
assert.deepEqual(
  core.filterLibItems([{ title: 'Bruh' }, { title: 'Vine Boom' }], ''),
  [{ title: 'Bruh' }, { title: 'Vine Boom' }],
);

console.log('wvs-core tests ok');
