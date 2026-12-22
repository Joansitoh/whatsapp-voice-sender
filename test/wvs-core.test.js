'use strict';

const assert = require('assert');
const core = require('../extension/js/wvs-core.js');

assert.equal(core.foldText('Mensagem de Voz'), 'mensagem de voz');
assert.ok(core.scoreMicControl({ icons: ['mic-outlined'], labels: [] }) >= 2);
assert.equal(core.scoreMicControl({ icons: ['send'], labels: ['send'] }), 0);
assert.ok(core.scoreMicControl({ icons: [], labels: ['voice message'] }) >= 1);

assert.ok(core.compareVersions('1.10.0', '1.9.9') > 0);
assert.ok(core.compareVersions('v1.5.0', '1.5.0') === 0);
assert.ok(core.compareVersions('', '1.5.0') < 0);
assert.ok(core.SETTINGS.every(([key]) => key in core.DEFAULTS));

const sr = 1000;
const data = new Float32Array(1000);
for (let i = 200; i < 800; i++) data[i] = 0.5;
const bounds = core.silenceBounds(data, sr, 0.01, 20);
assert.ok(bounds.startSec <= 0.22);
assert.ok(bounds.endSec >= 0.78);

const n = new Float32Array([0, 0.1, -0.2]);
core.normalizePeak(n, 0.9);
assert.ok(Math.abs(Math.max(...[...n].map(Math.abs)) - 0.9) < 1e-5);
// Default target leaves headroom for Opus (-3 dBFS), below the limiter ceiling.
assert.ok(Math.abs(core.peakOf(core.normalizePeak(new Float32Array([0.5, -1]))) - core.PEAK_TARGET) < 1e-6);
assert.ok(core.PEAK_TARGET < core.PEAK_CEILING && core.PEAK_CEILING < 1);

// Limiter: a 200% boost of a dense signal never exceeds the ceiling and stays loud.
const lsr = 48000;
const loud = new Float32Array(lsr);
for (let i = 0; i < loud.length; i++) loud[i] = 1.6 * Math.sin(2 * Math.PI * 220 * i / lsr);
core.limitPeaks(loud, lsr);
assert.ok(core.peakOf(loud) <= core.PEAK_CEILING + 1e-6);
assert.ok(core.peakOf(loud.subarray(lsr / 2)) > core.PEAK_CEILING * 0.95);
// Below the ceiling the limiter is a no-op.
const quiet = new Float32Array([0.1, -0.5, 0.7]);
core.limitPeaks(quiet, lsr);
assert.deepEqual([...quiet], [...new Float32Array([0.1, -0.5, 0.7])]);
// A single spike is ducked smoothly: neighbours are attenuated, nothing is clipped flat.
const spike = new Float32Array(2000).fill(0.5);
spike[1000] = 2;
core.limitPeaks(spike, lsr);
assert.ok(spike[1000] <= core.PEAK_CEILING + 1e-6);
assert.ok(spike[995] < 0.5 && spike[995] > 0.2);

// Fades: edges reach zero even with fades off (de-click), interior untouched.
const flat = () => new Float32Array(lsr).fill(0.5);
const off = core.applyFades(flat(), lsr, { fadeIn: false, fadeOut: false });
assert.equal(off[0], 0);
assert.ok(off[off.length - 1] < 0.01);
assert.equal(off[Math.floor(0.006 * lsr)], 0.5);
const on = core.applyFades(flat(), lsr, { fadeIn: true, fadeOut: true });
assert.ok(on[Math.floor(0.04 * lsr)] < 0.3);
assert.equal(on[lsr / 2], 0.5);

(async () => {
  // renderClip: trim + normalize + volume, then limiter; rate goes through the resampler.
  const src = new Float32Array(lsr * 2);
  for (let i = 0; i < src.length; i++) src[i] = 0.25 * Math.sin(2 * Math.PI * 440 * i / lsr);
  const clip = await core.renderClip(src, lsr, { start: 0.5, end: 1.5, volume: 1, fadeIn: false, fadeOut: false });
  assert.equal(clip.length, lsr);
  assert.ok(Math.abs(core.peakOf(clip) - core.PEAK_TARGET) < 0.01);
  const boosted = await core.renderClip(src, lsr, { volume: 2 });
  assert.ok(core.peakOf(boosted) <= core.PEAK_CEILING + 1e-6);
  const raw = await core.renderClip(src, lsr, { normalize: false, volume: 1, fadeIn: false, fadeOut: false });
  assert.ok(Math.abs(core.peakOf(raw) - 0.25) < 0.01);
  let seen = 0;
  const fast = await core.renderClip(src, lsr, { rate: 2 }, async (s, _sr, r) => {
    seen = r;
    return s.slice(0, Math.ceil(s.length / r));
  });
  assert.equal(seen, 2);
  assert.equal(fast.length, lsr);
  console.log('renderClip tests ok');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});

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

// Reply quote may have a close/X and even a time — not a recording
assert.equal(core.isRecordingUi({ hasPause: false, hasTrash: false, hasTimer: true }), false);
assert.equal(core.isRecordingUi({ hasPause: false, hasTrash: false, hasTimer: false }), false);
// Live recording: pause control, or trash+timer together
assert.equal(core.isRecordingUi({ hasPause: true, hasTrash: false, hasTimer: false }), true);
assert.equal(core.isRecordingUi({ hasPause: false, hasTrash: true, hasTimer: true }), true);
assert.equal(core.isRecordingUi({ hasPause: false, hasTrash: true, hasTimer: false }), false);

assert.equal(core.isAudioUploadFile({ name: 'meme.mp3', type: 'audio/mpeg', size: 1000 }), true);
assert.equal(core.isAudioUploadFile({ name: 'readme.txt', type: 'text/plain', size: 1000 }), false);
assert.equal(core.isAudioFile({ name: 'voice.opus', type: '' }), true);
assert.equal(core.isAudioUploadFile({ name: 'empty.mp3', type: 'audio/mpeg', size: 0 }), false);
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
