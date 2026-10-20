(function () {
  'use strict';

  const { LOG, t } = window.wvs;
  const RATES = [0.75, 1, 1.25, 1.5, 2];
  let closeActive = null;

  const persist = (values) => {
    try { chrome.storage.sync.set(values).catch(() => {}); } catch {}
  };

  const computePeaks = (channelData, numBars) => {
    const len  = channelData.length;
    const step = len / numBars;
    const peaks = new Float32Array(numBars * 2);
    for (let i = 0; i < numBars; i++) {
      let lo = 0, hi = 0;
      const s = Math.floor(i * step);
      const e = Math.floor((i + 1) * step);
      for (let j = s; j < e; j++) {
        const v = channelData[j];
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      peaks[i * 2]     = lo;
      peaks[i * 2 + 1] = hi;
    }
    return peaks;
  };

  const drawWave = (ctx, peaks, W, H, sFrac, eFrac, vStart, vEnd, accent, mute, fx) => {
    ctx.clearRect(0, 0, W, H);
    const n      = peaks.length >> 1;
    const vWidth = vEnd - vStart;
    const waveH  = (vWidth < 0.999) ? H - 6 : H;
    const mid    = waveH / 2;
    const fadeF  = Math.min(0.12, (eFrac - sFrac) / 4);
    const amp0   = Math.min(1.35, (fx.vol || 1) * (fx.normalize ? fx.normGain : 1));

    const envAt = (frac) => {
      if (frac < sFrac || frac > eFrac) return amp0 * 0.28;
      let e = amp0;
      if (fx.fadeIn && fadeF > 0) {
        const t = (frac - sFrac) / fadeF;
        if (t < 1) e *= Math.max(0.06, t);
      }
      if (fx.fadeOut && fadeF > 0) {
        const t = (eFrac - frac) / fadeF;
        if (t < 1) e *= Math.max(0.06, t);
      }
      return e;
    };

    for (let i = 0; i < W; i++) {
      const audioFrac = vStart + (i / W) * vWidth;
      const pi        = Math.min(n - 1, Math.floor(audioFrac * n));
      const lo = peaks[pi * 2], hi = peaks[pi * 2 + 1];
      const amp = envAt(audioFrac);
      const inside = audioFrac >= sFrac && audioFrac <= eFrac;
      ctx.fillStyle = inside ? accent : mute;
      ctx.globalAlpha = inside ? 1 : 0.55;
      ctx.fillRect(i, mid + lo * mid * amp, 1, Math.max(1, (hi - lo) * mid * amp));
    }
    ctx.globalAlpha = 1;

    const sX = Math.max(0, Math.round((sFrac - vStart) / vWidth * W));
    const eX = Math.min(W, Math.round((eFrac - vStart) / vWidth * W));
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    if (sX > 0) ctx.fillRect(0, 0, sX, waveH);
    if (eX < W) ctx.fillRect(eX, 0, W - eX, waveH);

    if (vWidth < 0.999) {
      // Zoom scrollbar so users know they can pan.
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillRect(vStart * W, H - 3, Math.max(8, vWidth * W), 3);
    }

    for (const fxh of [sFrac, eFrac]) {
      if (fxh < vStart || fxh > vEnd) continue;
      const hx = Math.round((fxh - vStart) / vWidth * W);
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.fillRect(hx - 1, 0, 2, waveH);
      ctx.fillStyle = '#fff';
      if (ctx.roundRect) {
        ctx.beginPath();
        ctx.roundRect(hx - 3, mid - 12, 6, 24, 3);
        ctx.fill();
      } else {
        ctx.fillRect(hx - 3, mid - 12, 6, 24);
      }
    }
  };

  window.wvs.handleShowTrimDialog = async (file, base64) => {
    closeActive?.(true);
    let audioBuffer;
    let decodeCtx;
    try {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      decodeCtx   = new AudioContext();
      audioBuffer = await decodeCtx.decodeAudioData(bytes.buffer);
    } catch (err) {
      LOG('decode failed', err);
      window.wvs.toast(t('err_decode'), 'err');
      return;
    } finally {
      try { decodeCtx?.close(); } catch {}
    }

    // Preview exactly what gets sent: the injector mixes to mono.
    const channels = [];
    for (let ch = 0; ch < audioBuffer.numberOfChannels; ch++) channels.push(audioBuffer.getChannelData(ch));
    const mono = window.wvs.mixToMono(channels);
    const sampleRate = audioBuffer.sampleRate;
    const duration = audioBuffer.duration;
    let peak = 0;
    for (let i = 0; i < mono.length; i++) peak = Math.max(peak, Math.abs(mono[i]));
    const normGain = peak > 0.00001 ? 0.9 / peak : 1;
    const sil = window.wvs.silenceBounds(mono, sampleRate, 0.012, 40);
    let sFrac = 0, eFrac = 1;
    let viewStart = 0, viewEnd = 1;
    let rate = 1;

    const fmt = (s) => {
      const m   = Math.floor(s / 60);
      const rem = s % 60;
      return `${m}:${rem.toFixed(1).padStart(4, '0')}`;
    };

    const volPct = Math.round((window.wvs.volume ?? 1) * 100);
    const overlay = document.createElement('div');
    overlay.id = 'wvs-trim-overlay';
    overlay.innerHTML = `
      <div id="wvs-trim-dialog" role="dialog" aria-modal="true" aria-labelledby="wvs-trim-title">
        <header class="wvs-trim-head">
          <button id="wvs-trim-cancel" type="button" aria-label="${t('trim_cancel')}" title="${t('trim_cancel')}">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M12 13.4 7.1 18.3a.97.97 0 0 1-1.4 0 .97.97 0 0 1 0-1.4L10.6 12 5.7 7.1a.97.97 0 0 1 0-1.4.97.97 0 0 1 1.4 0L12 10.6l4.9-4.9a.97.97 0 0 1 1.4 0 .97.97 0 0 1 0 1.4L13.4 12l4.9 4.9a.97.97 0 0 1 0 1.4.97.97 0 0 1-1.4 0z"/></svg>
          </button>
          <div class="wvs-trim-head-text">
            <h2 id="wvs-trim-title">${t('trim_title')}</h2>
            <p class="wvs-trim-filename"></p>
          </div>
        </header>
        <div class="wvs-trim-body">
          <div class="wvs-waveform-wrap">
            <canvas id="wvs-wave"></canvas>
            <div id="wvs-playhead"></div>
          </div>
          <div class="wvs-trim-info">
            <span class="wvs-time-badge">${t('trim_start')}<b id="wvs-ts">0:00.0</b></span>
            <button class="wvs-trim-play-btn" id="wvs-play-btn" type="button" title="${t('lib_preview')}" aria-label="${t('lib_preview')}">
              <svg viewBox="0 0 24 24" fill="currentColor" width="16" height="16">
                <path id="wvs-play-path" d="M8 5v14l11-7z"/>
              </svg>
            </button>
            <span class="wvs-time-badge">${t('trim_end')}<b id="wvs-te">0:00.0</b></span>
          </div>
          <p class="wvs-trim-dur" id="wvs-tdur"></p>
          <div class="wvs-vol-row">
            <span class="wvs-vol-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
                <path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path>
                <path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>
              </svg>
            </span>
            <input type="range" id="wvs-trim-vol" min="10" max="200" value="${volPct}" step="5" aria-label="${t('trim_volume')}">
            <span id="wvs-trim-vol-val">${volPct}%</span>
          </div>
          <div class="wvs-speed">
            <span class="wvs-speed-label" id="wvs-speed-label">${t('trim_speed')}</span>
            <div class="wvs-speed-opts" role="radiogroup" aria-labelledby="wvs-speed-label">
              ${RATES.map((r) => `<button type="button" role="radio" data-rate="${r}" aria-checked="${r === 1}">${r}×</button>`).join('')}
              <span class="wvs-speed-pill" aria-hidden="true"></span>
            </div>
          </div>
          <div class="wvs-fx">
            <button type="button" class="wvs-fx-row" data-fx="normalize"><span>${t('opt_normalize')}</span><i class="wvs-sw"></i></button>
            <button type="button" class="wvs-fx-row" data-fx="fadeIn"><span>${t('opt_fade_in')}</span><i class="wvs-sw"></i></button>
            <button type="button" class="wvs-fx-row" data-fx="fadeOut"><span>${t('opt_fade_out')}</span><i class="wvs-sw"></i></button>
            <button type="button" class="wvs-fx-row" data-fx="silenceTrim"><span>${t('opt_silence')}</span><i class="wvs-sw"></i></button>
          </div>
        </div>
        <button type="button" id="wvs-trim-send" aria-label="${t('trim_send')}" title="${t('trim_send')}">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M5.4 19.43c-.33.13-.65.1-.95-.1-.3-.19-.45-.47-.45-.84V14l8-2-8-2V5.5c0-.37.15-.65.45-.84.3-.19.62-.22.95-.09L20.8 11.08c.42.18.63.49.63.92s-.21.74-.63.92z"/></svg>
        </button>
      </div>
    `;
    (document.getElementById('app') || document.body).appendChild(overlay);
    overlay.querySelector('.wvs-trim-filename').textContent = file.name || '';

    const canvas    = overlay.querySelector('#wvs-wave');
    const playhead  = overlay.querySelector('#wvs-playhead');
    const tsEl      = overlay.querySelector('#wvs-ts');
    const teEl      = overlay.querySelector('#wvs-te');
    const tdurEl    = overlay.querySelector('#wvs-tdur');
    const playBtn   = overlay.querySelector('#wvs-play-btn');
    const playPath  = overlay.querySelector('#wvs-play-path');
    const cancelBtn = overlay.querySelector('#wvs-trim-cancel');
    const sendBtn   = overlay.querySelector('#wvs-trim-send');
    const volInput  = overlay.querySelector('#wvs-trim-vol');
    const volVal    = overlay.querySelector('#wvs-trim-vol-val');
    const speedOpts = overlay.querySelector('.wvs-speed-opts');
    const ctx2d     = canvas.getContext('2d');
    const cs        = getComputedStyle(overlay.querySelector('#wvs-trim-dialog'));
    const accent    = (cs.getPropertyValue('--wvs-accent').trim() || '#21C063');
    const mute      = (cs.getPropertyValue('--wvs-input').trim() || '#161717');

    // Size the canvas to its real CSS box × devicePixelRatio so the waveform is sharp, not stretched.
    const W   = Math.max(120, Math.round(canvas.clientWidth || 340));
    const H   = Math.max(40, Math.round(canvas.clientHeight || 80));
    const dpr = window.devicePixelRatio || 1;
    canvas.width  = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    const peaks = computePeaks(mono, W);

    let vol         = Math.max(0.1, Number(volInput.value) / 100);
    const st        = window.wvs.settings || window.wvs.DEFAULTS || {};
    const fx        = {
      normalize: st.normalize !== false,
      fadeIn: st.fadeIn !== false,
      fadeOut: st.fadeOut !== false,
      silenceTrim: st.silenceTrim !== false,
      vol,
      normGain,
    };

    const applySilence = () => {
      if (!fx.silenceTrim) return;
      sFrac = Math.max(0, sil.startSec / duration);
      eFrac = Math.min(1, sil.endSec / duration);
      if (eFrac - sFrac < 0.02) { sFrac = 0; eFrac = 1; }
    };
    applySilence();

    const redraw = () => {
      drawWave(ctx2d, peaks, W, H, sFrac, eFrac, viewStart, viewEnd, accent, mute, fx);
      tsEl.textContent  = fmt(sFrac * duration);
      teEl.textContent  = fmt(eFrac * duration);
      const sel = (eFrac - sFrac) * duration / rate;
      tdurEl.textContent = `${t('trim_sel')}: ${fmt(sel)} · ${t('trim_tot')}: ${fmt(duration)}`;
    };

    const paintChips = () => {
      overlay.querySelectorAll('.wvs-fx-row').forEach((chip) => {
        const on = fx[chip.dataset.fx] === true;
        chip.classList.toggle('on', on);
        chip.setAttribute('aria-pressed', String(on));
      });
    };

    const paintSpeed = () => {
      const buttons = [...speedOpts.querySelectorAll('[data-rate]')];
      const idx = buttons.findIndex((b) => Number(b.dataset.rate) === rate);
      buttons.forEach((b, i) => b.setAttribute('aria-checked', String(i === idx)));
      speedOpts.style.setProperty('--wvs-speed-i', String(idx));
      speedOpts.style.setProperty('--wvs-speed-n', String(buttons.length));
    };

    const paintSlider = () => {
      const pct = Number(volInput.value);
      const fill = ((pct - 10) / 190 * 100).toFixed(1);
      volInput.style.background = `linear-gradient(to right, ${accent} ${fill}%, ${mute} ${fill}%)`;
      volVal.textContent = `${pct}%`;
    };

    let prevCtx = null, prevSrc = null, prevGain = null, prevAnim = null, prevEndTimer = null, playing = false;
    let prevStartAt = 0, prevWall = 0, prevFade = 0;

    const stopPreview = () => {
      if (prevSrc)  { try { prevSrc.onended = null; prevSrc.stop(); } catch {} prevSrc = null; }
      if (prevCtx)  { try { prevCtx.close(); } catch {} prevCtx = null; }
      prevGain = null;
      if (prevAnim) { cancelAnimationFrame(prevAnim); prevAnim = null; }
      if (prevEndTimer) { clearTimeout(prevEndTimer); prevEndTimer = null; }
      if (!playing) return;
      playing = false;
      playBtn.classList.remove('wvs-playing');
      playhead.style.display = 'none';
      playPath.setAttribute('d', 'M8 5v14l11-7z');
    };

    const scheduleFadeOut = (from) => {
      if (fx.fadeOut && prevWall > prevFade) {
        prevGain.gain.setValueAtTime(vol, Math.max(from, prevStartAt + prevWall - prevFade));
        prevGain.gain.linearRampToValueAtTime(0.0001, prevStartAt + prevWall);
      }
    };

    const startPreview = async () => {
      if (playing) return;
      playing = true;
      playBtn.classList.add('wvs-playing');
      playPath.setAttribute('d', 'M6 19h4V5H6v14zm8-14v14h4V5h-4z');

      const ctx = new AudioContext();
      prevCtx = ctx;
      try { if (ctx.state === 'suspended') await ctx.resume(); } catch {}
      if (prevCtx !== ctx) return;
      const buf = ctx.createBuffer(1, mono.length, sampleRate);
      buf.copyToChannel(mono, 0);
      if (fx.normalize) window.wvs.normalizePeak(buf.getChannelData(0), 0.9);
      prevSrc = ctx.createBufferSource();
      prevSrc.buffer = buf;
      prevSrc.playbackRate.value = rate;
      prevGain = ctx.createGain();
      prevSrc.connect(prevGain).connect(ctx.destination);

      const content = Math.max(0.05, (eFrac - sFrac) * duration);
      prevWall = content / rate;
      prevStartAt = ctx.currentTime;
      prevFade = Math.min(0.08, prevWall / 4);
      if (fx.fadeIn) {
        prevGain.gain.setValueAtTime(0.0001, prevStartAt);
        prevGain.gain.linearRampToValueAtTime(vol, prevStartAt + prevFade);
      } else {
        prevGain.gain.setValueAtTime(vol, prevStartAt);
      }
      scheduleFadeOut(prevStartAt);
      prevSrc.start(prevStartAt, sFrac * duration, content);
      playhead.style.display = 'block';

      const sf = sFrac, ef = eFrac;
      const tick = () => {
        if (!playing || !prevCtx) return;
        const pct      = Math.min((prevCtx.currentTime - prevStartAt) / prevWall, 1);
        const audioPos = sf + pct * (ef - sf);
        const canvasPct = (audioPos - viewStart) / (viewEnd - viewStart) * 100;
        if (canvasPct >= 0 && canvasPct <= 100) {
          playhead.style.display = 'block';
          playhead.style.left    = canvasPct + '%';
        } else {
          playhead.style.display = 'none';
        }
        if (pct < 1) prevAnim = requestAnimationFrame(tick);
        else stopPreview();
      };
      prevAnim = requestAnimationFrame(tick);
      prevSrc.onended = stopPreview;
      prevEndTimer = setTimeout(stopPreview, Math.ceil((prevWall + 0.2) * 1000));
    };

    const restartPreview = () => {
      if (!playing) return;
      stopPreview();
      startPreview();
    };

    paintChips();
    paintSpeed();
    paintSlider();
    redraw();

    overlay.querySelector('.wvs-fx').addEventListener('click', (e) => {
      const chip = e.target.closest('.wvs-fx-row');
      if (!chip) return;
      const key = chip.dataset.fx;
      fx[key] = !fx[key];
      if (window.wvs.settings) window.wvs.settings[key] = fx[key];
      persist({ [key]: fx[key] });
      if (key === 'silenceTrim') {
        if (fx.silenceTrim) applySilence();
        else { sFrac = 0; eFrac = 1; }
      }
      paintChips();
      redraw();
      restartPreview();
    });

    speedOpts.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-rate]');
      if (!btn) return;
      rate = Number(btn.dataset.rate) || 1;
      paintSpeed();
      redraw();
      restartPreview();
    });

    volInput.addEventListener('input', () => {
      vol = Math.max(0.1, Number(volInput.value) / 100);
      fx.vol = vol;
      window.wvs.volume = vol;
      if (window.wvs.settings) window.wvs.settings.volume = vol;
      if (prevGain && prevCtx) {
        const now = prevCtx.currentTime;
        prevGain.gain.cancelScheduledValues(now);
        prevGain.gain.setValueAtTime(vol, now);
        scheduleFadeOut(now);
      }
      paintSlider();
      redraw();
    });
    // Persist once per drag; storage.sync allows ~120 writes/minute.
    volInput.addEventListener('change', () => persist({ volume: vol }));

    const GRAB = 10;
    let dragging = null, dragRefX = 0, dragRefSF = 0, dragRefEF = 0, dragRefVS = 0, dragRefVE = 1;

    const toFrac = (e) => {
      const r  = canvas.getBoundingClientRect();
      const cf = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
      return viewStart + cf * (viewEnd - viewStart);
    };

    canvas.addEventListener('pointerdown', (e) => {
      const r   = canvas.getBoundingClientRect();
      const px  = e.clientX - r.left;
      const vW  = viewEnd - viewStart;
      const sPx = (sFrac - viewStart) / vW * r.width;
      const ePx = (eFrac - viewStart) / vW * r.width;
      const grab = e.pointerType === 'touch' ? GRAB * 2 : GRAB;
      const f   = toFrac(e);
      if      (Math.abs(px - sPx) <= grab)         { dragging = 'start'; }
      else if (Math.abs(px - ePx) <= grab)         { dragging = 'end'; }
      else if (f > sFrac && f < eFrac)             { dragging = 'region'; dragRefX = e.clientX; dragRefSF = sFrac; dragRefEF = eFrac; }
      else if (vW < 0.999)                         { dragging = 'pan';    dragRefX = e.clientX; dragRefVS = viewStart; dragRefVE = viewEnd; }
      if (dragging) {
        canvas.setPointerCapture(e.pointerId);
        canvas.style.cursor = dragging === 'start' || dragging === 'end' ? 'ew-resize' : 'grabbing';
      }
      e.preventDefault();
    });

    canvas.addEventListener('pointermove', (e) => {
      const r   = canvas.getBoundingClientRect();
      const px  = e.clientX - r.left;
      const f   = toFrac(e);
      const vW  = viewEnd - viewStart;
      if (!dragging) {
        const sPx = (sFrac - viewStart) / vW * r.width;
        const ePx = (eFrac - viewStart) / vW * r.width;
        if      (Math.abs(px - sPx) <= GRAB || Math.abs(px - ePx) <= GRAB) canvas.style.cursor = 'ew-resize';
        else if (f > sFrac && f < eFrac || vW < 0.999) canvas.style.cursor = 'grab';
        else                             canvas.style.cursor = 'default';
        return;
      }
      if (dragging === 'start') {
        sFrac = Math.max(0, Math.min(eFrac - 1 / W, f));
      } else if (dragging === 'end') {
        eFrac = Math.min(1, Math.max(sFrac + 1 / W, f));
      } else if (dragging === 'region') {
        const df  = (e.clientX - dragRefX) / r.width * vW;
        const len = dragRefEF - dragRefSF;
        const ns  = Math.max(0, Math.min(1 - len, dragRefSF + df));
        sFrac = ns; eFrac = ns + len;
      } else if (dragging === 'pan') {
        const len = dragRefVE - dragRefVS;
        const df = (e.clientX - dragRefX) / r.width * len;
        const ns = Math.max(0, Math.min(1 - len, dragRefVS - df));
        viewStart = ns; viewEnd = ns + len;
      }
      redraw();
    });

    const endDrag = () => {
      if (!dragging) return;
      const changedSelection = dragging !== 'pan';
      dragging = null;
      canvas.style.cursor = 'default';
      if (changedSelection) restartPreview();
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);

    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const pivot  = toFrac(e);
      const vWidth = viewEnd - viewStart;
      const factor = e.deltaY > 0 ? 1.3 : 1 / 1.3;
      const newVW  = Math.min(1, Math.max(1 / 64, vWidth * factor));
      let   ns     = pivot - (pivot - viewStart) * (newVW / vWidth);
      ns = Math.max(0, Math.min(1 - newVW, ns));
      viewStart = ns;
      viewEnd   = ns + newVW;
      redraw();
    }, { passive: false });

    // Capture phase on window so WhatsApp never sees Escape (it would close the chat) or Space.
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        cleanup();
        return;
      }
      if (e.key !== ' ' || !overlay.contains(e.target) && e.target !== document.body) return;
      e.stopPropagation();
      if (e.target.closest?.('button')) return;
      e.preventDefault();
      playBtn.click();
    };
    window.addEventListener('keydown', onKeyDown, true);

    playBtn.addEventListener('click', () => {
      if (playing) stopPreview();
      else startPreview();
    });

    const previousFocus = document.activeElement;
    let cleanedUp = false;
    const cleanup = (instant = false) => {
      if (cleanedUp) return;
      cleanedUp = true;
      if (closeActive === cleanup) closeActive = null;
      stopPreview();
      window.removeEventListener('keydown', onKeyDown, true);
      if (instant) {
        overlay.remove();
        return;
      }
      overlay.classList.add('wvs-closing');
      const remove = () => overlay.remove();
      overlay.addEventListener('animationend', (e) => { if (e.target === overlay) remove(); });
      setTimeout(remove, 260);
      if (previousFocus?.isConnected) previousFocus.focus?.({ preventScroll: true });
    };
    closeActive = cleanup;

    cancelBtn.addEventListener('click', () => cleanup());

    sendBtn.addEventListener('click', async () => {
      const start = sFrac * duration;
      const end   = eFrac * duration;
      cleanup();
      const fabBtn = document.querySelector('#wvs-fab-btn');
      fabBtn?.classList.add('wvs-loading');
      try {
        await window.wvs.handleSendVoiceNote(base64, file.type, vol, start, end, {
          normalize: fx.normalize,
          fadeIn: fx.fadeIn,
          fadeOut: fx.fadeOut,
          // The selection above already reflects silence trimming; don't trim twice.
          silenceTrim: false,
          rate,
        });
      } catch (err) {
        LOG('Error:', err);
        window.wvs.toast?.(err.message, 'err');
      } finally {
        fabBtn?.classList.remove('wvs-loading');
      }
    });

    sendBtn.focus({ preventScroll: true });
  };
})();
