const __stepcodeNekoAssets = /*__STEPCODE_NEKO_ASSETS__*/;

function createStepCodeNekoIpc(nativeIpc, assets) {
  const PREFS_KEY = "stepcode-antigravity-observer:prefs";
  const readPrefs = () => {
    try {
      const value = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}");
      return value && typeof value === "object" && !Array.isArray(value) ? value : {};
    } catch {
      return {};
    }
  };

  const writePrefs = (patch) => {
    const prefs = { ...readPrefs(), ...patch };
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {}
    return prefs;
  };

  return {
    invoke(channel, ...args) {
      if (channel === "neko-hud:get-boot") {
        return Promise.resolve({ prefs: readPrefs(), frames: assets.frames, sounds: assets.sounds });
      }
      if (channel === "neko-hud:save-prefs") {
        return Promise.resolve(writePrefs(args[0]));
      }
      if (channel === "stepseis-observer:get-endpoint") return nativeIpc.invoke(channel);
      if (channel === "stepseis-observer:save-key") {
        return nativeIpc.invoke(channel, args[0], args[1]);
      }
      if (channel === "neko-hud:get-state") {
        return nativeIpc.invoke("stepseis-observer:balance", args[1] === "manual")
          .then(summary => summary ? { ok: true, stepseis: summary } : { ok: false, missingKey: true })
          .catch(() => ({ ok: false }));
      }
      return Promise.reject(new Error(`Unsupported channel: ${channel}`));
    }
  };
}
