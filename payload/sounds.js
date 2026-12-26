    const soundSets = { icepop: '冰蓝泡泡', boing: 'Q弹叮咚', nya: '软萌喵呜', duck: '小黄鸭' };
    const soundLabels = { press: '按下', release: '松开', snap: '贴边', thinking: '思考',
      wait: '等待', done: '完成', retry: '失败', combo: '三连点' };
    const soundSet = () => Object.hasOwn(soundSets, hud.prefs.soundSet) ? hud.prefs.soundSet : 'icepop';
    function soundKey(event) {
      if (!Object.hasOwn(soundLabels, event)) return;
      const set = soundSet();
      if (set === 'icepop' || event === 'press' || event === 'release') return set + '_' + event;
      if (event === 'combo' || event === 'done') return 'combo_chime';
    }

    let audioCtx, idleTimer, generation = 0, releaseAfter = 0;
    const buffers = new Map();
    const playing = new Set();

    function suspendAudioNow() {
      generation++;
      releaseAfter = 0;
      clearTimeout(idleTimer);
      for (const src of playing) src.stop();
      playing.clear();
      if (audioCtx?.state === 'running') audioCtx.suspend().catch(() => {});
    }

    function audioContext() {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audioCtx ??= new AC({ latencyHint: 'interactive' });
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      clearTimeout(idleTimer);
      idleTimer = setTimeout(suspendAudioNow, 60000);
      return audioCtx;
    }

    function decodeCue(ctx, key) {
      if (!buffers.has(key)) {
        const bytes = Uint8Array.from(atob(hud.soundsB64[key]), c => c.charCodeAt(0));
        buffers.set(key, ctx.decodeAudioData(bytes.buffer).catch(() => {
          buffers.delete(key);
          return null;
        }));
      }
      return buffers.get(key);
    }

    function warmActiveSounds() {
      if (!hud.prefs.soundEnabled || hud.composing) return;
      try {
        const ctx = audioContext();
        if (!ctx) return;
        for (const key of Object.keys(soundLabels).map(soundKey)) {
          if (key && hud.soundsB64[key]) void decodeCue(ctx, key);
        }
      } catch {}
    }

    async function playCue(event, preview = false) {
      const key = soundKey(event);
      const volume = Math.min(1, Number(hud.prefs.volume ?? 0.78));
      if (!key || !hud.soundsB64[key] || !(volume > 0)) return;
      if (!preview && (!hud.prefs.soundEnabled || hud.prefs.enabled === false || document.hidden)) return;
      const ticket = generation;
      try {
        const ctx = audioContext();
        if (!ctx) return;
        const buffer = await decodeCue(ctx, key);
        if (!buffer || ticket !== generation || key !== soundKey(event)) return;
        const gain = ctx.createGain();
        gain.gain.value = volume;
        gain.connect(ctx.destination);
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.connect(gain);
        const now = ctx.currentTime;
        if (!preview && event === 'press') releaseAfter = now + Math.min(0.12, buffer.duration * 0.7);
        src.onended = () => playing.delete(src);
        src.start(!preview && event === 'release' ? Math.max(now, releaseAfter) : now);
        playing.add(src);
      } catch {}
    }
