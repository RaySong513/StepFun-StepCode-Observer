// Adapted from antigravity-observer. See vendor/LICENSE.
(function () {
  try {
    if (!['http:', 'https:'].includes(location.protocol) || window.top !== window || globalThis.__GEMINI_NEKO_PRELOAD_HUD__) return;
    globalThis.__GEMINI_NEKO_PRELOAD_HUD__ = true;

    const ipcRenderer = createStepCodeNekoIpc(import_electron.ipcRenderer, __stepcodeNekoAssets);

    const IDS = {
      style: 'gemini-neko-hud-style',
      petRoot: 'gemini-neko-pet-root',
      modal: 'gemini-neko-observer-modal',
    };

    const PAT_CURSOR_SVG = encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 28 28"><path d="M12.5 4.2c-.9 0-1.6.7-1.6 1.6v6.7l-.9-.9c-.7-.7-1.8-.7-2.4 0-.7.7-.6 1.8.1 2.4l4.1 4.2c1.1 1.1 2.5 1.8 4.1 1.8h2.6c2.7 0 4.9-2.2 4.9-4.9V9.8c0-.8-.7-1.5-1.5-1.5s-1.5.7-1.5 1.5v1.6h-.5V7.1c0-.8-.7-1.5-1.5-1.5s-1.5.7-1.5 1.5v3.6h-.5V5.8c0-.9-.7-1.6-1.6-1.6s-1.6.7-1.6 1.6v4.9h-.5V5.8c0-.9-.7-1.6-1.6-1.6z" fill="#fff" stroke="#075985" stroke-width="1.5" stroke-linejoin="round"/></svg>`
    );

    const BUILTIN_DIALOGUES = [
      '我是 StepFun，今天一起写点什么？',
      '右键点我，可以查看 StepThesis 余额。',
      '写完这一段，记得跑测试哦。',
      '调试累了？一起休息一下吧！'
    ];
    const CSS = `
/*@include sky.css*/
`;

    // ---- Formatting helpers ----
    function fmtTok(n) {
      const v = Number(n) || 0;
      if (v <= 0) return '0';
      if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(v >= 10_000_000 ? 1 : 2).replace(/\.0+$/, '')}M`;
      if (v >= 1_000) return `${(v / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
      return String(Math.round(v));
    }

    function esc(s) {
      return String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    function pctColor(pct, invertForRemaining = false) {
      const val = Number(pct) || 0;
      if (invertForRemaining) {
        if (val <= 15) return '#ef4444';
        if (val <= 35) return '#f59e0b';
        return '#10b981';
      }
      if (val >= 90) return '#ef4444';
      if (val >= 78) return '#f97316';
      if (val >= 62) return '#eab308';
      return '#10b981';
    }

    function detectDomBusy() {
      return Boolean(document.querySelector('[data-testid*="cancel" i], [data-testid*="stop" i], [aria-label*="停止" i], [aria-label*="Stop" i]'));
    }

    function injectStyles() {
      if (document.getElementById(IDS.style)) return;
      const st = document.createElement('style');
      st.id = IDS.style;
      st.textContent = CSS;
      (document.head || document.documentElement).appendChild(st);
    }

    // ---- HUD State ----
    const hud = {
      prefs: {
        prefsVersion: 2,
        enabled: true,
        size: 112,
        bubbleScale: 1,
        bubbleAutoHideSec: 8,
        bubbleStyle: 'bars',
        opacity: 1,
        soundEnabled: true,
        soundSet: 'boing',
        volume: 0.78,
        completionEasterEgg: true,
        completionSound: false,
        anchor: { v: 2, hAnchor: 'right', hDist: 0, vAnchor: 'bottom', vDist: 0 },
        patCount: 0,
        customDialogues: [],
      },
      frames: {},
      soundsB64: {},
      refreshSeq: 0,
      state: null,
      modalOpen: false,
      modalConvId: '',
      pollTimer: null,
      // Pet runtime state
      composing: false,
      bubbleStage: 0, // 0 = closed, 1 = quota & context, 2 = dialogue line, 3 = turn-end quota cost (10s)
      currentDialogue: '',
      lastDialogueText: '',
      panelMode: '', // '' | 'card' (StepCode) | 'settings'
      pokeUntil: 0,
      pokeTimer: null,
      celebrateUntil: 0,
      celebrateTimer: null,
      pokeCombo: 0,
      lastPokeAt: 0,
      wasThinking: false,
      turnBubbleTimer: null,
      pokeBubbleTimer: null,
      bubbleFadeTimer: null,
      bubbleHovered: false,
      turnSummary: null,
      curPose: 'idle'
    };

    // ---- Web Audio Engine (Pre-decoded IPC buffers + IME guard + Idle Suspend) ----
    const AUDIO_IDLE_MS = 60000;
    const RELEASE_LEAD_MS = 28;
    let audioCtx = null;
    let audioSuspendTimer = null;
    const decodedAudio = Object.create(null);
    const decodingAudio = Object.create(null);
    let lastPressPlayback = { startedAt: 0, duration: 0, key: '' };

    function suspendAudioNow() {
      if (audioSuspendTimer) {
        clearTimeout(audioSuspendTimer);
        audioSuspendTimer = null;
      }
      if (audioCtx && audioCtx.state === 'running') {
        try { audioCtx.suspend(); } catch {}
      }
    }

    function armAudioIdle() {
      if (audioSuspendTimer) clearTimeout(audioSuspendTimer);
      audioSuspendTimer = setTimeout(() => {
        audioSuspendTimer = null;
        suspendAudioNow();
      }, AUDIO_IDLE_MS);
    }

    function getAudioCtx(createIfNeeded = true) {
      if (!hud.prefs.soundEnabled) return null;
      if (!audioCtx && createIfNeeded) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try {
          audioCtx = new AC({ latencyHint: 'interactive' });
        } catch {
          return null;
        }
      }
      if (audioCtx && audioCtx.state === 'suspended') {
        try { audioCtx.resume(); } catch {}
      }
      if (audioCtx) armAudioIdle();
      return audioCtx;
    }

    function base64ToArrayBuffer(b64) {
      const bin = atob(b64);
      const len = bin.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      return bytes.buffer;
    }

    function decodeSoundKey(key, b64) {
      if (!key || !b64) return Promise.resolve(null);
      if (decodedAudio[key]) return Promise.resolve(decodedAudio[key]);
      if (decodingAudio[key]) return decodingAudio[key];
      const ctx = getAudioCtx(true);
      if (!ctx) return Promise.resolve(null);
      try {
        const rawBuf = base64ToArrayBuffer(b64);
        decodingAudio[key] = new Promise((resolve) => {
          try {
            ctx.decodeAudioData(
              rawBuf,
              (buf) => {
                decodedAudio[key] = buf;
                delete decodingAudio[key];
                resolve(buf);
              },
              () => {
                delete decodingAudio[key];
                resolve(null);
              }
            );
          } catch {
            delete decodingAudio[key];
            resolve(null);
          }
        });
        return decodingAudio[key];
      } catch {
        return Promise.resolve(null);
      }
    }

    function warmActiveSounds() {
      if (!hud.prefs.soundEnabled) return;
      if (hud.composing) return;
      const set = hud.prefs.soundSet || 'boing';
        const activeSet = ['boing', 'nya', 'duck'].includes(set) ? set : 'boing';
        if (hud.soundsB64[`${activeSet}_press`]) void decodeSoundKey(`${activeSet}_press`, hud.soundsB64[`${activeSet}_press`]);
        if (hud.soundsB64[`${activeSet}_release`]) void decodeSoundKey(`${activeSet}_release`, hud.soundsB64[`${activeSet}_release`]);
      if (hud.soundsB64.combo_chime) void decodeSoundKey('combo_chime', hud.soundsB64.combo_chime);
    }

    function playOscFallback(kind) {
      const ctx = getAudioCtx(true);
      if (!ctx) return;
      try {
        const now = ctx.currentTime;
        const vol = Math.max(0, Math.min(1, Number(hud.prefs.volume) || 0.78)) * 0.22;
        if (vol <= 0.001) return;
        if (kind === 'alert') {
          const notes = [880, 1108.73, 1318.51];
          notes.forEach((freq, idx) => {
            const t0 = now + idx * 0.095;
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, t0);
            gain.gain.setValueAtTime(0.001, t0);
            gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
            gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.14);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(t0);
            osc.stop(t0 + 0.15);
          });
          return;
        }
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        if (kind === 'press') {
          osc.frequency.setValueAtTime(340, now);
          osc.frequency.exponentialRampToValueAtTime(240, now + 0.055);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(vol, now + 0.008);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.065);
        } else {
          osc.frequency.setValueAtTime(520, now);
          osc.frequency.exponentialRampToValueAtTime(860, now + 0.09);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(vol, now + 0.01);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.15);
        }
      } catch {}
    }

    function playDecodedBuffer(buf, delaySec = 0) {
      const ctx = getAudioCtx(true);
      if (!ctx || !buf) return false;
      const vol = Math.max(0, Math.min(1, Number(hud.prefs.volume) ?? 0.78));
      if (vol <= 0.001) return true;
      try {
        const gain = ctx.createGain();
        gain.gain.value = vol;
        gain.connect(ctx.destination);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(gain);
        src.start(delaySec > 0 ? ctx.currentTime + delaySec : 0);
        return true;
      } catch {
        return false;
      }
    }

    function playKeyedSound(key, b64, delaySec = 0, fallbackKind = 'release') {
      if (!hud.prefs.soundEnabled) return;
      const vol = Math.max(0, Math.min(1, Number(hud.prefs.volume) ?? 0.78));
      if (vol <= 0.001) return;
      if (decodedAudio[key]) {
        playDecodedBuffer(decodedAudio[key], delaySec);
        return;
      }
      if (b64) {
        decodeSoundKey(key, b64).then((buf) => {
          if (buf) playDecodedBuffer(buf, 0);
          else playOscFallback(fallbackKind);
        });
        return;
      }
      playOscFallback(fallbackKind);
    }

    function playPressSound() {
      if (!hud.prefs.soundEnabled) return;
      const set = hud.prefs.soundSet || 'boing';
      const key = `${set}_press`;
      const b64 = hud.soundsB64[key];
      const buf = decodedAudio[key];
      if (buf) {
        lastPressPlayback = { startedAt: performance.now(), duration: buf.duration, key };
        playDecodedBuffer(buf, 0);
      } else {
        lastPressPlayback = { startedAt: performance.now(), duration: 0.06, key };
        playKeyedSound(key, b64, 0, 'press');
      }
    }

    function playPokeReleaseSound(isCombo = false) {
      if (!hud.prefs.soundEnabled) return;
      if (isCombo && hud.soundsB64.combo_chime) {
        playKeyedSound('combo_chime', hud.soundsB64.combo_chime, 0.02, 'release');
        return;
      }
      const set = hud.prefs.soundSet || 'boing';
      const activeSet = ['boing', 'nya', 'duck'].includes(set) ? set : 'boing';
      const key = `${activeSet}_release`;
      const b64 = hud.soundsB64[key];
      let delaySec = 0;
      if (lastPressPlayback.startedAt > 0 && lastPressPlayback.duration > 0) {
        const elapsed = (performance.now() - lastPressPlayback.startedAt) / 1000;
        const remain = lastPressPlayback.duration - elapsed;
        if (remain > 0.005) {
          delaySec = Math.max(0, remain - RELEASE_LEAD_MS / 1000);
        }
      }
      playKeyedSound(key, b64, delaySec, 'release');
    }

    function playCompletionSound() {
      if (!hud.prefs.soundEnabled || !hud.prefs.completionSound) return;
      if (hud.soundsB64.combo_chime) {
        playKeyedSound('combo_chime', hud.soundsB64.combo_chime, 0, 'release');
      }
    }

    function savePrefsPatch(patch) {
      hud.prefs = { ...hud.prefs, ...patch };
      applyPetPositionFromAnchor();
      updatePetWidget();
      return ipcRenderer.invoke('neko-hud:save-prefs', patch).then((saved) => {
        if (saved && typeof saved === 'object') {
          hud.prefs = { ...hud.prefs, ...saved };
        }
        return hud.prefs;
      }).catch(() => hud.prefs);
    }

    function computeAnchorFromRect(left, top, size) {
      const vw = Math.max(200, window.innerWidth || 1280);
      const vh = Math.max(200, window.innerHeight || 800);
      const leftDist = Math.max(0, left);
      const rightDist = Math.max(0, vw - (left + size));
      const topDist = Math.max(0, top);
      const bottomDist = Math.max(0, vh - (top + size));
      return {
        v: 2,
        hAnchor: leftDist <= rightDist ? 'left' : 'right',
        hDist: Math.round(Math.min(leftDist, rightDist)),
        vAnchor: topDist <= bottomDist ? 'top' : 'bottom',
        vDist: Math.round(Math.min(topDist, bottomDist))
      };
    }

    function anchorToLeftTop(anchor, size) {
      const vw = Math.max(200, window.innerWidth || 1280);
      const vh = Math.max(200, window.innerHeight || 800);
      const a = anchor || { v: 2, hAnchor: 'right', hDist: 0, vAnchor: 'bottom', vDist: 0 };
      const maxLeft = Math.max(0, vw - size);
      const maxTop = Math.max(0, vh - size);
      const hDist = Math.min(Math.max(0, Number(a.hDist) || 0), maxLeft);
      const vDist = Math.min(Math.max(0, Number(a.vDist) || 0), maxTop);
      return {
        left: a.hAnchor === 'left' ? hDist : Math.max(0, vw - size - hDist),
        top: a.vAnchor === 'top' ? vDist : Math.max(0, vh - size - vDist)
      };
    }

    function updateOrientationClasses(left, top, size) {
      const root = document.getElementById(IDS.petRoot);
      if (!root) return;
      const vw = Math.max(200, window.innerWidth || 1280);
      const vh = Math.max(200, window.innerHeight || 800);
      const cx = left + size / 2;
      const cy = top + size / 2;
      root.classList.toggle('is-left', cx < vw * 0.5);
      root.classList.toggle('is-top', cy < vh * 0.42);
    }

    function setPetLeftTop(left, top) {
      const root = document.getElementById(IDS.petRoot);
      if (!root) return;
      const sz = hud.prefs.size || 112;
      const vw = Math.max(200, window.innerWidth || 1280);
      const vh = Math.max(200, window.innerHeight || 800);
      const clampedL = Math.min(Math.max(0, Math.round(left)), Math.max(0, vw - sz));
      const clampedT = Math.min(Math.max(0, Math.round(top)), Math.max(0, vh - sz));
      root.style.left = `${clampedL}px`;
      root.style.top = `${clampedT}px`;
      root.style.right = 'auto';
      root.style.bottom = 'auto';
      updateOrientationClasses(clampedL, clampedT, sz);
      return { left: clampedL, top: clampedT };
    }

    function applyPetPositionFromAnchor() {
      const root = document.getElementById(IDS.petRoot);
      if (!root) return;
      const sz = Math.max(64, Math.min(200, Number(hud.prefs.size) || 112));
      const bs = Math.max(0.65, Math.min(1.6, Number(hud.prefs.bubbleScale) || 1));
      root.style.setProperty('--gn-size', `${sz}px`);
      root.style.setProperty('--gn-bubble-scale', String(bs));
      root.style.opacity = String(Math.max(0.35, Math.min(1, Number(hud.prefs.opacity) ?? 1)));
      const pos = anchorToLeftTop(hud.prefs.anchor, sz);
      setPetLeftTop(pos.left, pos.top);
    }

    function isThinkingNow() {
      return Boolean(hud.session?.turn) || detectDomBusy();
    }

    function computePetPose() {
      const now = Date.now();
      if (now < hud.pokeUntil) return 'xd';
      if (hud.session?.waiting) return 'wait';
      if (now < hud.celebrateUntil) return 'grin';
      if (isThinkingNow()) return 'eat';
      return 'idle';
    }

    function clearTurnBubbleTimer() {
      if (hud.turnBubbleTimer) {
        clearTimeout(hud.turnBubbleTimer);
        hud.turnBubbleTimer = null;
      }
    }

    function clearPokeBubbleTimer() {
      if (hud.pokeBubbleTimer) {
        clearTimeout(hud.pokeBubbleTimer);
        hud.pokeBubbleTimer = null;
      }
    }

    function clearBubbleFadeTimer() {
      if (hud.bubbleFadeTimer) {
        clearTimeout(hud.bubbleFadeTimer);
        hud.bubbleFadeTimer = null;
      }
    }

    function schedulePokeBubbleAutoHide() {
      clearPokeBubbleTimer();
      const rawSec = Number(hud.prefs.bubbleAutoHideSec);
      const autoSec = Number.isFinite(rawSec) ? rawSec : 8;
      if (autoSec <= 0 || hud.bubbleHovered) return;
      if (hud.bubbleStage !== 1 && hud.bubbleStage !== 2) return;
      hud.pokeBubbleTimer = setTimeout(() => {
        hud.pokeBubbleTimer = null;
        if (hud.bubbleHovered) return;
        if (hud.bubbleStage === 1 || hud.bubbleStage === 2) {
          hud.bubbleStage = 0;
          hud.currentDialogue = '';
          renderThoughtBubbleContent(false);
        }
      }, autoSec * 1000);
    }

    function showTurnCompletionBubble(summary) {
      clearTurnBubbleTimer();
      clearPokeBubbleTimer();
      hud.turnSummary = summary;
      hud.bubbleStage = 3;
      hud.currentDialogue = '';
      renderThoughtBubbleContent(false);
      hud.turnBubbleTimer = setTimeout(() => {
        hud.turnBubbleTimer = null;
        if (hud.bubbleStage === 3) {
          summary.expired = true;
          hud.bubbleStage = 0;
          hud.turnSummary = null;
          renderThoughtBubbleContent(false);
        }
      }, 10000);
    }

    function syncThinkingTransition() {
      const thinking = isThinkingNow();
      if (hud.wasThinking && !thinking) {
        if (hud.prefs.completionEasterEgg !== false) {
          triggerCelebrate(2400);
          playCompletionSound();
        }
      }
      hud.wasThinking = thinking;
    }

    function triggerCelebrate(ms = 2200) {
      hud.celebrateUntil = Date.now() + ms;
      if (hud.celebrateTimer) clearTimeout(hud.celebrateTimer);
      hud.celebrateTimer = setTimeout(() => {
        hud.celebrateTimer = null;
        updatePetPoseDom();
      }, ms + 30);
      updatePetPoseDom();
    }

    function updatePetPoseDom() {
      const root = document.getElementById(IDS.petRoot);
      if (!root) return;
      const pose = computePetPose();
      if (hud.curPose !== pose || root.getAttribute('data-pose') !== pose) {
        hud.curPose = pose;
        root.setAttribute('data-pose', pose);
        const imgs = root.querySelectorAll('.gn-frame');
        for (const img of imgs) {
          img.classList.toggle('is-active', img.getAttribute('data-frame') === pose);
        }
      }
    }

    function pickRandomDialogue() {
      const custom = Array.isArray(hud.prefs.customDialogues) ? hud.prefs.customDialogues : [];
      const pool = [...custom, ...BUILTIN_DIALOGUES];
      let chosen = pool[Math.floor(Math.random() * pool.length)] || 'StepFun 在这里！';
      if (pool.length > 1 && chosen === hud.lastDialogueText) {
        chosen = pool[(pool.indexOf(chosen) + 1) % pool.length];
      }
      hud.lastDialogueText = chosen;

      const stats = hud.session?.stats;
      const quota = hud.state?.stepseis;
      const fields = {
        model: hud.session?.model || 'StepCode',
        tokens: tokenText(stats?.tokens?.total),
        ctx_used: tokenText(stats?.contextUsage?.tokens),
        ctx_max: tokenText(stats?.contextUsage?.contextWindow),
        ctx_pct: contextInfo(hud.session).pct?.toFixed(1),
        quota_5h: quota?.total ? Math.round(quota.remaining / quota.total * 100) : null,
        quota_week: null
      };
      return String(chosen).replace(/\{(\w+)\}/g, (text, key) =>
        Object.hasOwn(fields, key) ? fields[key] ?? '—' : text);
    }

    /*@include bubble.override.js*/
    function spawnParticles(clientX, clientY, isCombo) {
      if (!document.body) return;
      const glyphs = isCombo ? ['✦', '♥', '✨', '♪', '★'] : ['><', '✦', '♥'];
      const colors = ['#a78bfa', '#f472b6', '#60a5fa', '#fbbf24'];
      const count = isCombo ? 6 : 3;
      for (let i = 0; i < count; i++) {
        const el = document.createElement('span');
        el.className = 'gn-particle';
        el.textContent = glyphs[(i + Math.floor(Math.random() * glyphs.length)) % glyphs.length];
        el.style.color = colors[(i + Math.floor(Math.random() * colors.length)) % colors.length];
        el.style.left = `${Math.round(clientX + (Math.random() - 0.5) * 44)}px`;
        el.style.top = `${Math.round(clientY - 12 + (Math.random() - 0.5) * 20)}px`;
        document.body.appendChild(el);
        setTimeout(() => {
          try { el.remove(); } catch {}
        }, 950);
      }
    }

    function handleCharacterLeftClick(e) {
      const now = Date.now();
      if (now - hud.lastPokeAt <= 1600) {
        hud.pokeCombo += 1;
      } else {
        hud.pokeCombo = 1;
      }
      hud.lastPokeAt = now;

      const isCombo = hud.pokeCombo >= 3;
      if (isCombo) {
        hud.pokeCombo = 0;
        hud.pokeUntil = 0;
        triggerCelebrate(2200);
      } else {
        hud.pokeUntil = now + 1150;
        if (hud.pokeTimer) clearTimeout(hud.pokeTimer);
        hud.pokeTimer = setTimeout(() => {
          hud.pokeTimer = null;
          updatePetPoseDom();
        }, 1170);
      }

      playPokeReleaseSound(isCombo);

      const nextPat = (hud.prefs.patCount || 0) + 1;
      hud.prefs.patCount = nextPat;
      ipcRenderer.invoke('neko-hud:save-prefs', { patCount: nextPat }).catch(() => {});

      const root = document.getElementById(IDS.petRoot);
      const rect = root ? root.getBoundingClientRect() : null;
      const px = e && Number.isFinite(e.clientX) ? e.clientX : (rect ? rect.left + rect.width * 0.5 : window.innerWidth - 60);
      const py = e && Number.isFinite(e.clientY) ? e.clientY : (rect ? rect.top + rect.height * 0.3 : window.innerHeight - 90);
      spawnParticles(px, py, isCombo);

      // Left-click character cycles: Closed/Alert/TurnEnd -> Stage 1 (Quota) -> Stage 2 (Dialogue) -> Closed
      clearTurnBubbleTimer();
      clearPokeBubbleTimer();
      hud.turnSummary = null;
      if (hud.panelMode) {
        hud.panelMode = '';
        syncPanelVisibility();
      }
      if (hud.bubbleStage === 1) {
        hud.bubbleStage = 2;
        hud.currentDialogue = pickRandomDialogue();
        updatePetPoseDom();
        renderThoughtBubbleContent(true);
        schedulePokeBubbleAutoHide();
      } else if (hud.bubbleStage === 2) {
        hud.bubbleStage = 0;
        hud.currentDialogue = '';
        updatePetPoseDom();
        renderThoughtBubbleContent(false);
      } else {
        const wasOpen = hud.bubbleStage > 0;
        hud.bubbleStage = 1;
        hud.currentDialogue = '';
        updatePetPoseDom();
        renderThoughtBubbleContent(wasOpen);
        schedulePokeBubbleAutoHide();
        refreshTelemetry(true);
      }
    }

    function handleBubbleLeftClick(e) {
      e.stopPropagation();
      clearTurnBubbleTimer();
      clearPokeBubbleTimer();
      if (hud.bubbleStage === 1) {
        hud.bubbleStage = 2;
        hud.currentDialogue = pickRandomDialogue();
        renderThoughtBubbleContent(true);
        schedulePokeBubbleAutoHide();
      } else {
        hud.bubbleStage = 0;
        hud.currentDialogue = '';
        hud.turnSummary = null;
        renderThoughtBubbleContent(false);
      }
    }

    function syncPanelVisibility() {
      const root = document.getElementById(IDS.petRoot);
      if (!root) return;
      const keyInput = root.querySelector('#gn-stepseis-key');
      if (keyInput) keyInput.value = '';
      root.classList.toggle('is-panel-open', Boolean(hud.panelMode));
      if (hud.panelMode === 'card') {
        renderTelemetryCard();
      } else if (hud.panelMode === 'settings') {
        renderSettingsPanel();
      }
      renderThoughtBubbleContent(false);
    }

    /*@include card.override.js*/
    /*@include settings.override.js*/
    function updatePetWidget() {
      const root = document.getElementById(IDS.petRoot);
      if (!root) return;
      syncThinkingTransition();
      updatePetPoseDom();
      if (hud.bubbleStage > 0) {
        renderThoughtBubbleContent(false);
      }
      if (hud.panelMode === 'card') {
        renderTelemetryCard();
      }
    }

    function mountPetWidget() {
      if (hud.prefs.enabled === false) {
        const old = document.getElementById(IDS.petRoot);
        if (old) old.remove();
        return;
      }
      if (document.getElementById(IDS.petRoot) || !document.body) return;

      const root = document.createElement('div');
      root.id = IDS.petRoot;
      root.setAttribute('data-pose', 'idle');

      const frameKeys = ['idle', 'eat', 'grin', 'xd', 'wait'];
      const framesHtml = frameKeys.map((k) => {
        const src = hud.frames[k] || hud.frames.idle || '';
        return `<img class="gn-frame ${k === 'idle' ? 'is-active' : ''}" data-frame="${k}" alt="StepFun ${k}" draggable="false" ${src ? `src="${src}"` : ''} />`;
      }).join('');

      root.innerHTML = `
        <div class="gn-stage">
          <div class="gn-thought-wrap">
            <svg class="gn-thought-svg" viewBox="0 0 222 152" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
              <ellipse cx="111" cy="57" rx="102" ry="50" fill="#ffffff" fill-opacity="0.96" stroke="#279ed4" stroke-width="2" />
              <ellipse cx="150" cy="116" rx="11" ry="7.5" fill="#ffffff" fill-opacity="0.96" stroke="#279ed4" stroke-width="1.6" />
              <ellipse cx="168" cy="134" rx="7" ry="5" fill="#ffffff" fill-opacity="0.96" stroke="#279ed4" stroke-width="1.5" />
            </svg>
            <div class="gn-thought-hit"></div>
          </div>

          <div class="gn-panel"></div>

          <div class="gn-avatar-btn" role="button" aria-label="StepCode · StepFun 挂件" title="">
            <div class="gn-avatar-flip">
              <div class="gn-avatar-anim">
                ${framesHtml}
              </div>
            </div>
          </div>
        </div>
      `;

      document.body.appendChild(root);
      applyPetPositionFromAnchor();

      const avatarBtn = root.querySelector('.gn-avatar-btn');
      const thoughtHit = root.querySelector('.gn-thought-hit');

      // Right-click on character toggles StepCode telemetry card (with standalone Settings button)
      avatarBtn.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (hud.panelMode) {
          hud.panelMode = '';
        } else {
          hud.panelMode = 'card';
          if (hud.bubbleStage > 0) {
            clearTurnBubbleTimer();
            clearPokeBubbleTimer();
            hud.bubbleStage = 0;
            hud.turnSummary = null;
          }
          refreshTelemetry(true);
        }
        syncPanelVisibility();
      });

      // Bubble left-click: Stage 1 -> Stage 2 (dialogue) -> Close; hover pauses auto-hide
      if (thoughtHit) {
        thoughtHit.addEventListener('click', (e) => {
          handleBubbleLeftClick(e);
        });
        thoughtHit.addEventListener('mouseenter', () => {
          hud.bubbleHovered = true;
          clearPokeBubbleTimer();
        });
        thoughtHit.addEventListener('mouseleave', () => {
          hud.bubbleHovered = false;
          schedulePokeBubbleAutoHide();
        });
      }

      // Pointer drag + quarter-edge snap (flush 0px!) + Q-elastic press/poke
      let drag = null;

      avatarBtn.addEventListener('focus', () => {
        try { avatarBtn.blur(); } catch {}
      });

      avatarBtn.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        const r = root.getBoundingClientRect();
        drag = {
          id: e.pointerId,
          sx: e.clientX,
          sy: e.clientY,
          ox: r.left,
          oy: r.top,
          moved: false,
          t: Date.now()
        };
        avatarBtn.classList.add('is-pressed');
        try { avatarBtn.setPointerCapture(e.pointerId); } catch {}
        playPressSound();
      });

      avatarBtn.addEventListener('pointermove', (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        const dx = e.clientX - drag.sx;
        const dy = e.clientY - drag.sy;
        if (!drag.moved && dx * dx + dy * dy >= 81) {
          drag.moved = true;
          avatarBtn.classList.remove('is-pressed');
          root.classList.add('is-dragging');
        }
        if (!drag.moved) return;
        setPetLeftTop(drag.ox + dx, drag.oy + dy);
      });

      function finishDragOrPoke(e, canceled) {
        if (!drag || e.pointerId !== drag.id) return;
        const curDrag = drag;
        drag = null;
        avatarBtn.classList.remove('is-pressed');
        root.classList.remove('is-dragging');
        try { avatarBtn.releasePointerCapture(e.pointerId); } catch {}
        if (canceled) return;

        if (!curDrag.moved && Date.now() - curDrag.t < 750) {
          handleCharacterLeftClick(e);
          return;
        }

        // Quarter-region edge snap flush to viewport border (0px on left/right/bottom)
        const vw = Math.max(200, window.innerWidth || 1280);
        const vh = Math.max(200, window.innerHeight || 800);
        const sz = hud.prefs.size || 112;
        const r = root.getBoundingClientRect();
        const cx = r.left + sz / 2;
        const cy = r.top + sz / 2;

        let targetL = r.left;
        let targetT = r.top;
        if (cx < vw * 0.25) targetL = 0;
        else if (cx > vw * 0.75) targetL = vw - sz;

        if (cy < vh * 0.25) targetT = 36;
        else if (cy > vh * 0.75) targetT = vh - sz;

        const finalPos = setPetLeftTop(targetL, targetT) || { left: targetL, top: targetT };
        const newAnchor = computeAnchorFromRect(finalPos.left, finalPos.top, sz);
        savePrefsPatch({ anchor: newAnchor });
      }

      avatarBtn.addEventListener('pointerup', (e) => finishDragOrPoke(e, false));
      avatarBtn.addEventListener('pointercancel', (e) => finishDragOrPoke(e, true));

      function addCustomDialogueFromInput() {
        const inp = root.querySelector('#gn-custom-dialogue-input');
        if (!inp) return;
        const text = String(inp.value || '').trim().slice(0, 120);
        if (!text) return;
        const prev = Array.isArray(hud.prefs.customDialogues) ? hud.prefs.customDialogues : [];
        if (prev.includes(text)) {
          inp.value = '';
          return;
        }
        const next = [text, ...prev].slice(0, 60);
        savePrefsPatch({ customDialogues: next }).then(() => {
          renderSettingsPanel();
        });
      }

      // Click handlers inside right-click card & settings panel
      root.addEventListener('click', (e) => {
        const actEl = e.target && e.target.closest ? e.target.closest('[data-gn-pet]') : null;
        if (actEl) {
          e.stopPropagation();
          const act = actEl.getAttribute('data-gn-pet');
          if (act === 'close-panel') {
            hud.panelMode = '';
            syncPanelVisibility();
          } else if (act === 'open-settings') {
            hud.panelMode = 'settings';
            syncPanelVisibility();
          } else if (act === 'back-card') {
            hud.panelMode = 'card';
            syncPanelVisibility();
          } else if (act === 'open-observer') {
            hud.panelMode = '';
            syncPanelVisibility();
            openObserverModal();
          } else if (act === 'refresh') {
            refreshTelemetry('manual');
          } else if (act === 'add-dialogue') {
            addCustomDialogueFromInput();
          } else if (act === 'toggle-sound') {
            const next = !hud.prefs.soundEnabled;
            savePrefsPatch({ soundEnabled: next });
            if (next) warmActiveSounds();
            else suspendAudioNow();
            renderSettingsPanel();
          } else if (act === 'test-sound') {
            if (!hud.prefs.soundEnabled) savePrefsPatch({ soundEnabled: true });
            warmActiveSounds();
            playPokeReleaseSound(false);
          }
          return;
        }

        const bubbleSizeEl = e.target && e.target.closest ? e.target.closest('[data-gn-bubble-size]') : null;
        if (bubbleSizeEl) {
          e.stopPropagation();
          const nextScale = Math.max(0.65, Math.min(1.6, Math.round(Number(bubbleSizeEl.getAttribute('data-gn-bubble-size')) * 100) / 100));
          savePrefsPatch({ bubbleScale: nextScale });
          renderSettingsPanel();
          return;
        }

        const bubbleStepEl = e.target && e.target.closest ? e.target.closest('[data-gn-bubble-step]') : null;
        if (bubbleStepEl) {
          e.stopPropagation();
          const cur = Math.max(0.65, Math.min(1.6, Number(hud.prefs.bubbleScale) || 1));
          const delta = Number(bubbleStepEl.getAttribute('data-gn-bubble-step')) || 0;
          const nextScale = Math.max(0.65, Math.min(1.6, Math.round((cur + delta) * 100) / 100));
          savePrefsPatch({ bubbleScale: nextScale });
          renderSettingsPanel();
          return;
        }

        const autoHideEl = e.target && e.target.closest ? e.target.closest('[data-gn-bubble-autohide]') : null;
        if (autoHideEl) {
          e.stopPropagation();
          const raw = Number(autoHideEl.getAttribute('data-gn-bubble-autohide'));
          const nextSec = Number.isFinite(raw) ? (raw <= 0 ? 0 : Math.max(3, Math.min(60, Math.round(raw)))) : 8;
          savePrefsPatch({ bubbleAutoHideSec: nextSec });
          if (hud.bubbleStage === 1 || hud.bubbleStage === 2) {
            if (nextSec <= 0) clearPokeBubbleTimer();
            else schedulePokeBubbleAutoHide();
          }
          renderSettingsPanel();
          return;
        }

        const bubbleStyleEl = e.target && e.target.closest ? e.target.closest('[data-gn-bubble-style]') : null;
        if (bubbleStyleEl) {
          e.stopPropagation();
          const st = bubbleStyleEl.getAttribute('data-gn-bubble-style') === 'text' ? 'text' : 'bars';
          savePrefsPatch({ bubbleStyle: st });
          if (hud.bubbleStage === 1) renderThoughtBubbleContent(false);
          renderSettingsPanel();
          return;
        }

        const delDlgEl = e.target && e.target.closest ? e.target.closest('[data-gn-del-dialogue]') : null;
        if (delDlgEl) {
          e.stopPropagation();
          const idx = Number(delDlgEl.getAttribute('data-gn-del-dialogue'));
          const prev = Array.isArray(hud.prefs.customDialogues) ? hud.prefs.customDialogues : [];
          if (Number.isInteger(idx) && idx >= 0 && idx < prev.length) {
            const next = prev.filter((_, i) => i !== idx);
            savePrefsPatch({ customDialogues: next }).then(() => {
              renderSettingsPanel();
            });
          }
          return;
        }

        const setEl = e.target && e.target.closest ? e.target.closest('[data-gn-soundset]') : null;
        if (setEl) {
          e.stopPropagation();
          const set = setEl.getAttribute('data-gn-soundset');
          savePrefsPatch({ soundSet: set, soundEnabled: true });
          warmActiveSounds();
          playPokeReleaseSound(false);
          renderSettingsPanel();
          return;
        }

        const cornerEl = e.target && e.target.closest ? e.target.closest('[data-gn-corner]') : null;
        if (cornerEl) {
          e.stopPropagation();
          const key = cornerEl.getAttribute('data-gn-corner');
          const [vAnchor, hAnchor] = key.split('-');
          const anchor = {
            v: 2,
            hAnchor: hAnchor === 'left' ? 'left' : 'right',
            hDist: 0,
            vAnchor: vAnchor === 'top' ? 'top' : 'bottom',
            vDist: vAnchor === 'top' ? 36 : 0
          };
          savePrefsPatch({ anchor });
          renderSettingsPanel();
        }
      });

      // Handle Enter inside custom dialogue input
      root.addEventListener('keydown', (e) => {
        if (e.target && e.target.id === 'gn-custom-dialogue-input') {
          e.stopPropagation();
          if (e.key === 'Enter') {
            e.preventDefault();
            addCustomDialogueFromInput();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            hud.panelMode = '';
            syncPanelVisibility();
          }
        }
      });

      // Live slider input without CSS transition jitter
      root.addEventListener('input', (e) => {
        const range = e.target && e.target.closest ? e.target.closest('[data-gn-range]') : null;
        if (!range) return;
        const kind = range.getAttribute('data-gn-range');
        const val = Number(range.value);
        if (kind === 'size') {
          root.classList.add('is-resizing');
          hud.prefs.size = val;
          const lbl = root.querySelector('[data-gn-val="size"]');
          if (lbl) lbl.textContent = `${val}px`;
          applyPetPositionFromAnchor();
        } else if (kind === 'opacity') {
          hud.prefs.opacity = Math.round(val) / 100;
          const lbl = root.querySelector('[data-gn-val="opacity"]');
          if (lbl) lbl.textContent = `${val}%`;
          applyPetPositionFromAnchor();
        } else if (kind === 'volume') {
          hud.prefs.volume = Math.round(val) / 100;
          const lbl = root.querySelector('[data-gn-val="volume"]');
          if (lbl) lbl.textContent = `${val}%`;
        }
      });

      root.addEventListener('change', (e) => {
        const range = e.target && e.target.closest ? e.target.closest('[data-gn-range]') : null;
        if (!range) return;
        root.classList.remove('is-resizing');
        const kind = range.getAttribute('data-gn-range');
        const val = Number(range.value);
        if (kind === 'size') {
          savePrefsPatch({ size: val });
        } else if (kind === 'opacity') {
          savePrefsPatch({ opacity: Math.round(val) / 100 });
        } else if (kind === 'volume') {
          savePrefsPatch({ volume: Math.round(val) / 100 });
        }
      });

      updatePetWidget();
    }

    // ---- Component B: In-Window Context Observer Modal ----
    function ensureObserverModal() {
      let modal = document.getElementById(IDS.modal);
      if (modal || !document.body) return modal;
      modal = document.createElement('div');
      modal.id = IDS.modal;
      modal.innerHTML = `
        <div class="gn-modal-card">
          <div class="gn-modal-head">
            <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;">
              <span style="font-size:15px;font-weight:800;white-space:nowrap;">✦ StepCode · 上下文深度观察</span>
              <select id="gn-conv-select" style="max-width:300px;padding:4px 8px;border-radius:8px;border:1px solid rgba(148,163,184,.35);background:transparent;color:inherit;font-size:12px;"></select>
            </div>
            <button type="button" class="gn-chip" data-gn-close-modal="1" style="font-size:14px;padding:4px 10px;">关闭 ×</button>
          </div>
          <div class="gn-modal-body" id="gn-modal-body"></div>
        </div>
      `;
      modal.addEventListener('click', (e) => {
        if (e.target === modal || e.target.closest('[data-gn-close-modal]')) {
          closeObserverModal();
        }
      });
      modal.addEventListener('change', (e) => {
        const sel = e.target.closest('#gn-conv-select');
        if (sel) {
          hud.modalConvId = sel.value || '';
          if (hud.modalConvId) {
            loadObserverBreakdown(hud.modalConvId);
          }
        }
      });
      document.body.appendChild(modal);
      return modal;
    }

    /*@include sessions.js*/
    // ---- Telemetry Loop ----
    let refreshInFlight = null;
    function refreshTelemetry(mode = false) {
      if (refreshInFlight && mode !== 'manual' && mode !== 'saved') return refreshInFlight;
      const seq = ++hud.refreshSeq;
      refreshInFlight = ipcRenderer.invoke('neko-hud:get-state', null, mode).then(data => {
        if (seq !== hud.refreshSeq) return;
        hud.state = data;
        rememberBalance(data.stepseis);
        updatePetWidget();
        return data;
      }).finally(() => {
        if (seq === hud.refreshSeq) refreshInFlight = null;
      });
      return refreshInFlight;
    }

    async function bootHud() {
      try {
        const boot = await ipcRenderer.invoke('neko-hud:get-boot');
        if (boot && boot.prefs) hud.prefs = { ...hud.prefs, ...boot.prefs };
        if (boot && boot.frames) hud.frames = boot.frames;
        if (boot && boot.sounds) hud.soundsB64 = boot.sounds;
      } catch {}

      const startDom = () => {
        if (!document.body) return;
        injectStyles();
        mountPetWidget();
        refreshTelemetry(true);

        // IME composition tracking + lazy audio unlock
        document.addEventListener('compositionstart', () => {
          hud.composing = true;
        }, true);
        document.addEventListener('compositionend', () => {
          hud.composing = false;
        }, true);

        const audioUnlock = (ev) => {
          if (hud.composing || (ev && (ev.isComposing === true || ev.keyCode === 229))) return;
          if (!hud.prefs.soundEnabled) return;
          warmActiveSounds();
          document.removeEventListener('pointerdown', audioUnlock, true);
          document.removeEventListener('keydown', audioUnlock, true);
        };
        document.addEventListener('pointerdown', audioUnlock, true);
        document.addEventListener('keydown', audioUnlock, true);
        document.addEventListener('visibilitychange', () => {
          if (document.hidden) suspendAudioNow();
          else refreshTelemetry(false);
        });

        let rafScheduled = false;
        const obs = new MutationObserver(() => {
          if (rafScheduled) return;
          rafScheduled = true;
          requestAnimationFrame(() => {
            rafScheduled = false;
            if (hud.prefs.enabled !== false && !document.getElementById(IDS.petRoot)) {
              mountPetWidget();
            }
            syncThinkingTransition();
            updatePetPoseDom();
          });
        });
        obs.observe(document.body, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['data-cascade-id', 'hidden', 'aria-hidden']
        });

        let resizeTimer = null;
        window.addEventListener('resize', () => {
          if (resizeTimer) clearTimeout(resizeTimer);
          resizeTimer = setTimeout(() => {
            resizeTimer = null;
            requestAnimationFrame(applyPetPositionFromAnchor);
          }, 90);
        });

        document.addEventListener('click', (e) => {
          const petRoot = document.getElementById(IDS.petRoot);
          if (hud.panelMode && petRoot && !petRoot.contains(e.target)) {
            hud.panelMode = '';
            syncPanelVisibility();
          }
        }, true);

        document.addEventListener('keydown', (e) => {
          if (e.target && e.target.id === 'gn-custom-dialogue-input') return;
          if (e.key === 'Escape') {
            if (hud.modalOpen) {
              closeObserverModal();
              return;
            }
            if (hud.panelMode) {
              hud.panelMode = '';
              syncPanelVisibility();
              return;
            }
            if (hud.bubbleStage > 0) {
              clearTurnBubbleTimer();
              clearPokeBubbleTimer();
              hud.bubbleStage = 0;
              hud.turnSummary = null;
              renderThoughtBubbleContent(false);
              return;
            }
          }
        }, true);

        pollSession();
        let pollTick = 0;
        hud.pollTimer = setInterval(() => {
          pollTick += 1;
          syncThinkingTransition();
          updatePetPoseDom();
          if (pollTick % 6 === 0) {
            pollSession();
            refreshTelemetry(false);
          }
        }, 250);
      };

      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', startDom, { once: true });
      } else {
        startDom();
      }
    }

    bootHud();
  } catch (err) {
    try { console.error('[StepThesis Observer] preload error:', err); } catch {}
  }
})();
