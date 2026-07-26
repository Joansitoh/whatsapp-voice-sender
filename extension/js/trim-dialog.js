(function () {
  'use strict';

  const { LOG, t } = window.wvs;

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

  const drawWave = (ctx, peaks, W, H, sFrac, eFrac, vStart, vEnd) => {
    ctx.clearRect(0, 0, W, H);
    const n      = peaks.length >> 1;
    const vWidth = vEnd - vStart;
    const waveH  = (vWidth < 0.999) ? H - 6 : H;
    const mid    = waveH / 2;

    for (let i = 0; i < W; i++) {
      const audioFrac = vStart + (i / W) * vWidth;
      const pi        = Math.min(n - 1, Math.floor(audioFrac * n));
      const lo = peaks[pi * 2], hi = peaks[pi * 2 + 1];
      ctx.fillStyle = (audioFrac >= sFrac && audioFrac <= eFrac) ? '#00a884' : '#2a3942';
      ctx.fillRect(i, mid + lo * mid, 1, Math.max(1, (hi - lo) * mid));
    }

    const sX = Math.max(0, Math.round((sFrac - vStart) / vWidth * W));
    const eX = Math.min(W, Math.round((eFrac - vStart) / vWidth * W));
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    if (sX > 0) ctx.fillRect(0, 0, sX, waveH);
    if (eX < W) ctx.fillRect(eX, 0, W - eX, waveH);

    for (const fx of [sFrac, eFrac]) {
      if (fx < vStart || fx > vEnd) continue;
      const hx = Math.round((fx - vStart) / vWidth * W);
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(hx - 1, 0, 2, waveH);
      ctx.fillStyle = '#ffffff';
      if (ctx.roundRect) {
        ctx.beginPath();
        ctx.roundRect(hx - 3, mid - 14, 6, 28, 3);
        ctx.fill();
      } else {
        ctx.fillRect(hx - 3, mid - 14, 6, 28);
      }
    }

    if (vWidth < 0.999) {
      const zY = H - 5;
      ctx.fillStyle = '#1a1e24';
      ctx.fillRect(0, zY, W, 5);
      ctx.fillStyle = 'rgba(0,168,132,0.35)';
      ctx.fillRect(Math.round(sFrac * W), zY, Math.max(1, Math.round((eFrac - sFrac) * W)), 5);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.fillRect(Math.round(vStart * W), zY, Math.max(2, Math.round(vWidth * W)), 5);
    }
  };

  window.wvs.handleShowTrimDialog = async (file, base64) => {
    let audioBuffer, decodeCtx;
    try {
      const bin   = atob(base64);
      const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
      decodeCtx   = new AudioContext();
      audioBuffer = await decodeCtx.decodeAudioData(bytes.buffer);
    } catch (_) {
      try { decodeCtx?.close(); } catch {}
      const fabBtn = document.querySelector('#wvs-fab-btn');
      fabBtn?.classList.add('wvs-loading');
      try {
        const result = await window.wvs.handleSendVoiceNote(base64, file.type, window.wvs.volume);
        if (!result.success) alert(`[VoiceSender] ${result.error ?? t('err_send_generic')}`);
      } finally {
        fabBtn?.classList.remove('wvs-loading');
      }
      return;
    }

    const duration = audioBuffer.duration;
    const W = 300, H = 72;
    const peaks = computePeaks(audioBuffer.getChannelData(0), W);
    let sFrac = 0, eFrac = 1;
    let viewStart = 0, viewEnd = 1;

    const fmt = (s) => {
      const m   = Math.floor(s / 60);
      const rem = s % 60;
      return `${m}:${rem.toFixed(1).padStart(4, '0')}`;
    };

    const overlay = document.createElement('div');
    overlay.id = 'wvs-trim-overlay';
    overlay.innerHTML = `
      <div id="wvs-trim-dialog" class="x78zum5 xdt5ytf x1o0tod x6ikm8r x10wlt62 x10l6tqk x13vifvy x1280gxy x137kccz x14n2pz4 copyable-area">
        <header class="x570efc x9f619 x78zum5 x1okw0bk x6s0dn4 xdiz9cm x14ug900 x1280gxy x1fqc64z xs83zq4 xexx8yu x18d9i69 x1xnnf8n xe2zdcy">
          <div class="x78zum5 x1okw0bk x6s0dn4 xh8yej3 x14wi4xw xexx8yu xyri2b x18d9i69 x1c1uobl">
            <div class="x1okw0bk x14qfxbe x1ks1olk"><div><span class="html-span xdj266r x14z9mp xat24cr x1lziwak xexx8yu xyri2b x18d9i69 x1c1uobl x1hl2dhg x16tdsg8 x1vvkbs">
              <button id="wvs-trim-cancel" type="button" aria-label="${t('trim_cancel') || 'Cancel'}" class="html-button xdj266r x14z9mp xat24cr x1lziwak xexx8yu xyri2b x18d9i69 x1c1uobl x178xt8z x1lun4ml xso031l xpilrb4 x1n2onr6 x1ejq31n x18oe1m7 x1sy0etr xstzfhl x1so62im x1syfmzz x1ja2u2z x1ypdohk x1s928wv x1j6awrg x4eaejv x1wsn0xg x1r0yslu x2q1x1w xapdjt xr6f91l x5rv0tg x1akc3lz xikp0eg x1xl5mkn x1mfml39 x1l5mzlr xgmdoj8 x1f1wgk5 x1x3ic1u xjbqb8w xuwfzo9 xy0j11r xg268so x1b4bgnk x1wb366y xtnn1bt x9v5kkp xmw7ebm xrdum7p x2lah0s x1lliihq xk8lq53 x9f619 xt8t1vi x1xc408v x129tdwq x15urzxu x1vqgdyp x100vrsf">
                <div class="html-div xdj266r x14z9mp xat24cr x1lziwak xexx8yu xyri2b x18d9i69 x1c1uobl x78zum5 xdt5ytf">
                  <div class="html-div xdj266r x14z9mp xat24cr x1lziwak xexx8yu xyri2b x18d9i69 x1c1uobl x6s0dn4 x78zum5 x1q0g3np xh8yej3 xl56j7k">
                    <div class="html-div xdj266r x14z9mp xat24cr x1lziwak xexx8yu xyri2b x18d9i69 x1c1uobl x6s0dn4 x78zum5 x1vjfegm">
                      <span aria-hidden="true" class="xxk0z11 xvy4d1p">
                        <svg viewBox="0 0 24 24" height="24" width="24" fill="currentColor">
                          <title>ic-close</title>
                          <path d="M12 13.4L7.09999 18.3C6.91665 18.4834 6.68332 18.575 6.39999 18.575C6.11665 18.575 5.88332 18.4834 5.69999 18.3C5.51665 18.1167 5.42499 17.8834 5.42499 17.6C5.42499 17.3167 5.51665 17.0834 5.69999 16.9L10.6 12L5.69999 7.10005C5.51665 6.91672 5.42499 6.68338 5.42499 6.40005C5.42499 6.11672 5.51665 5.88338 5.69999 5.70005C5.88332 5.51672 6.11665 5.42505 6.39999 5.42505C6.68332 5.42505 6.91665 5.51672 7.09999 5.70005L12 10.6L16.9 5.70005C17.0833 5.51672 17.3167 5.42505 17.6 5.42505C17.8833 5.42505 18.1167 5.51672 18.3 5.70005C18.4833 5.88338 18.575 6.11672 18.575 6.40005C18.575 6.68338 18.4833 6.91672 18.3 7.10005L13.4 12L18.3 16.9C18.4833 17.0834 18.575 17.3167 18.575 17.6C18.575 17.8834 18.4833 18.1167 18.3 18.3C18.1167 18.4834 17.8833 18.575 17.6 18.575C17.3167 18.575 17.0833 18.4834 16.9 18.3L12 13.4Z" fill="currentColor"/>
                        </svg>
                      </span>
                    </div>
                  </div>
                </div>
              </button>
            </span></div></div>
          </div>
          <div class="x1iyjqo2 x6ikm8r x10wlt62 x1mzt3pk xk50ysn">
            <h2 class="html-h2 xdj266r x14z9mp xat24cr x1lziwak xexx8yu xyri2b x18d9i69 x1c1uobl x1vvkbs x1heor9g x1qlqyl8 x1pd3egz x1a2a7pz x193iq5w xeuugli">
              <span>${t('trim_title') || 'Trim audio'}</span>
            </h2>
          </div>
        </header>

        <div class="wvs-trim-body">
          <p class="wvs-trim-filename"></p>
          <div class="wvs-waveform-wrap">
            <canvas id="wvs-wave" width="${W}" height="${H}"></canvas>
            <div id="wvs-playhead"></div>
          </div>
          <div class="wvs-trim-info">
            <span class="wvs-time-badge">${t('trim_start') || 'Start'}<b id="wvs-ts">0:00.0</b></span>
            <button class="wvs-trim-play-btn" id="wvs-play-btn" title="Preview">
              <svg viewBox="0 0 24 24" fill="currentColor" width="15" height="15">
                <path id="wvs-play-path" d="M8 5v14l11-7z"/>
              </svg>
            </button>
            <span class="wvs-time-badge">${t('trim_end') || 'End'}<b id="wvs-te">0:00.0</b></span>
          </div>
          <p class="wvs-trim-dur" id="wvs-tdur"></p>
        </div>

        <div class="xh8yej3 x78zum5 x13a6bvl xwvwv9b x1jn9dgz x11fxgd9">
          <div id="wvs-trim-send" role="button" tabindex="0" aria-label="${t('trim_send') || 'Send'}" class="x78zum5 x6s0dn4 xl56j7k xexx8yu xyri2b x18d9i69 x1c1uobl x1f6kntn xk50ysn xtvhhri x1c9tyrk xeusxvb x1pahc9y x1ertn4p xu306ak xwwtwea x1gfkgh9 x1247r65 xng8ra x1cb1t30 x1wcu8vx xs2xxs2 x1d8287x x1pse0pq xfn3atn">
            <span aria-hidden="true" data-icon="wds-ic-send-filled">
              <svg viewBox="0 0 24 24" width="28" fill="none">
                <title>wds-ic-send-filled</title>
                <path d="M5.4 19.425C5.06667 19.5583 4.75 19.5291 4.45 19.3375C4.15 19.1458 4 18.8666 4 18.5V14L12 12L4 9.99997V5.49997C4 5.1333 4.15 4.85414 4.45 4.66247C4.75 4.4708 5.06667 4.44164 5.4 4.57497L20.8 11.075C21.2167 11.2583 21.425 11.5666 21.425 12C21.425 12.4333 21.2167 12.7416 20.8 12.925L5.4 19.425Z" fill="currentColor"/>
              </svg>
            </span>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
    overlay.querySelector('.wvs-trim-filename').textContent = file.name;

    const canvas    = overlay.querySelector('#wvs-wave');
    const playhead  = overlay.querySelector('#wvs-playhead');
    const tsEl      = overlay.querySelector('#wvs-ts');
    const teEl      = overlay.querySelector('#wvs-te');
    const tdurEl    = overlay.querySelector('#wvs-tdur');
    const playBtn   = overlay.querySelector('#wvs-play-btn');
    const playPath  = overlay.querySelector('#wvs-play-path');
    const cancelBtn = overlay.querySelector('#wvs-trim-cancel');
    const sendBtn   = overlay.querySelector('#wvs-trim-send');
    const ctx2d     = canvas.getContext('2d');

    const redraw = () => {
      drawWave(ctx2d, peaks, W, H, sFrac, eFrac, viewStart, viewEnd);
      tsEl.textContent  = fmt(sFrac * duration);
      teEl.textContent  = fmt(eFrac * duration);
      const sel = (eFrac - sFrac) * duration;
      tdurEl.textContent = `${t('trim_sel') || 'Selection'}: ${fmt(sel)} · ${t('trim_tot') || 'Total'}: ${fmt(duration)}`;
    };
    redraw();

    const GRAB = 10;
    let dragging = null, dragRefX = 0, dragRefSF = 0, dragRefEF = 0, dragRefVS = 0, dragRefVE = 1;

    const toFrac = (e) => {
      const r  = canvas.getBoundingClientRect();
      const cf = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
      return viewStart + cf * (viewEnd - viewStart);
    };

    canvas.addEventListener('mousedown', (e) => {
      const r   = canvas.getBoundingClientRect();
      const px  = e.clientX - r.left;
      const vW  = viewEnd - viewStart;
      const sPx = (sFrac - viewStart) / vW * r.width;
      const ePx = (eFrac - viewStart) / vW * r.width;
      const f   = toFrac(e);
      if      (Math.abs(px - sPx) <= GRAB)         { dragging = 'start'; }
      else if (Math.abs(px - ePx) <= GRAB)         { dragging = 'end'; }
      else if (f > sFrac && f < eFrac)             { dragging = 'region'; dragRefX = e.clientX; dragRefSF = sFrac; dragRefEF = eFrac; }
      else if (vW < 0.999)                         { dragging = 'pan';    dragRefX = e.clientX; dragRefVS = viewStart; dragRefVE = viewEnd; }
      e.preventDefault();
    });

    const onMove = (e) => {
      const r   = canvas.getBoundingClientRect();
      const px  = e.clientX - r.left;
      const f   = toFrac(e);
      const vW  = viewEnd - viewStart;
      if (!dragging) {
        const sPx = (sFrac - viewStart) / vW * r.width;
        const ePx = (eFrac - viewStart) / vW * r.width;
        if      (Math.abs(px - sPx) <= GRAB || Math.abs(px - ePx) <= GRAB) canvas.style.cursor = 'ew-resize';
        else if (f > sFrac && f < eFrac) canvas.style.cursor = 'grab';
        else if (vW < 0.999)             canvas.style.cursor = 'grab';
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
        const df = (e.clientX - dragRefX) / r.width * (dragRefVE - dragRefVS);
        const len = dragRefVE - dragRefVS;
        const ns = Math.max(0, Math.min(1 - len, dragRefVS - df));
        viewStart = ns; viewEnd = ns + len;
      }
      redraw();
    };

    const onUp = () => { if (dragging) { dragging = null; canvas.style.cursor = 'default'; } };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup',   onUp);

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

    const onKeyDown = (e) => {
      if (e.key === 'Escape') { cleanup(); return; }
      if (e.key !== ' ') return;
      if (e.target.closest('#wvs-trim-cancel, #wvs-trim-send')) return;
      e.preventDefault();
      playBtn.click();
    };
    document.addEventListener('keydown', onKeyDown);

    let prevCtx = null, prevSrc = null, prevAnim = null, playing = false;

    const stopPreview = () => {
      if (prevSrc)  { try { prevSrc.onended = null; prevSrc.stop(); } catch {} prevSrc = null; }
      if (prevCtx)  { try { prevCtx.close(); } catch {} prevCtx = null; }
      if (prevAnim) { cancelAnimationFrame(prevAnim); prevAnim = null; }
      if (!playing) return;
      playing = false;
      playhead.style.display = 'none';
      playPath.setAttribute('d', 'M8 5v14l11-7z');
    };

    playBtn.addEventListener('click', () => {
      if (playing) { stopPreview(); return; }
      playing = true;
      playPath.setAttribute('d', 'M6 19h4V5H6v14zm8-14v14h4V5h-4z');

      prevCtx = new AudioContext();
      const buf = prevCtx.createBuffer(audioBuffer.numberOfChannels, audioBuffer.length, audioBuffer.sampleRate);
      for (let ch = 0; ch < audioBuffer.numberOfChannels; ch++) {
        buf.copyToChannel(audioBuffer.getChannelData(ch), ch);
      }
      prevSrc = prevCtx.createBufferSource();
      prevSrc.buffer = buf;
      prevSrc.connect(prevCtx.destination);

      const trimDur = (eFrac - sFrac) * duration;
      const startAt = prevCtx.currentTime;
      prevSrc.start(0, sFrac * duration, trimDur);
      playhead.style.display = 'block';

      const sf = sFrac, ef = eFrac;
      const tick = () => {
        if (!playing) return;
        const pct      = Math.min((prevCtx.currentTime - startAt) / trimDur, 1);
        const audioPos = sf + pct * (ef - sf);
        const vW       = viewEnd - viewStart;
        const canvasPct = (audioPos - viewStart) / vW * 100;
        if (canvasPct >= 0 && canvasPct <= 100) {
          playhead.style.display = 'block';
          playhead.style.left    = canvasPct + '%';
        } else {
          playhead.style.display = 'none';
        }
        if (pct < 1) { prevAnim = requestAnimationFrame(tick); } else { stopPreview(); }
      };
      prevAnim = requestAnimationFrame(tick);
      prevSrc.onended = stopPreview;
    });

    let cleanedUp = false;
    const cleanup = () => {
      if (cleanedUp) return;
      cleanedUp = true;
      stopPreview();
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup',   onUp);
      document.removeEventListener('keydown', onKeyDown);
      try { decodeCtx.close(); } catch {}
      overlay.classList.add('wvs-closing');
      overlay.addEventListener('animationend', (e) => {
        if (e.target === overlay) overlay.remove();
      }, { once: true });
    };

    cancelBtn.addEventListener('click', cleanup);
    sendBtn.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sendBtn.click(); } });
    overlay.addEventListener('click', (e) => { if (e.target === overlay) cleanup(); });

    sendBtn.addEventListener('click', async () => {
      const start = sFrac * duration;
      const end   = eFrac * duration;
      cleanup();
      const fabBtn = document.querySelector('#wvs-fab-btn');
      fabBtn?.classList.add('wvs-loading');
      try {
        const result = await window.wvs.handleSendVoiceNote(base64, file.type, window.wvs.volume, start, end);
        if (!result.success) alert(`[VoiceSender] ${result.error ?? t('err_send_generic')}`);
      } catch (err) {
        LOG('Error:', err);
        alert(`[VoiceSender] Error: ${err.message}`);
      } finally {
        fabBtn?.classList.remove('wvs-loading');
      }
    });
  };
})();
