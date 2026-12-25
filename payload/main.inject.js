// ===== STEPCODE_ANTIGRAVITY_OBSERVER_BEGIN =====
(() => {
  const CHANNEL = "stepseis-observer:balance";
  const MAX_RESPONSE_BYTES = 1024 * 1024;
  let cached = null;
  let cachedAt = 0;

  const numberOf = (value, field) => {
    const number = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
    if (typeof number !== "number" || !Number.isFinite(number)) {
      throw new Error(`响应字段 ${field} 无效`);
    }
    return number;
  };

  let revision = 0;
  let pending = null;
  let failedUntil = 0;

  const configFile = async () => {
    const fs = await import("node:fs/promises");
    const os = await import("node:os");
    const path = await import("node:path");
    const dir = path.join(os.homedir(), ".config", "stepseis-observer");
    return { fs, dir, file: path.join(dir, "config.json") };
  };

  const normalize = value => {
    if (typeof value !== "string") return "";
    const key = value.trim();
    return /^[\x21-\x7e]{1,4096}$/.test(key) ? key : "";
  };

  const normalizeEndpoint = value => {
    if (typeof value !== "string") return "";
    const text = value.trim();
    if (!/^https:\/\/[^/]/i.test(text) || text.length > 2048 || /[\s\\?#]/.test(text)) return "";
    try {
      const url = new URL(text);
      if (!url.hostname || url.username || url.password || text.split("/")[2].includes("@")) return "";
      return url.href;
    } catch {
      return "";
    }
  };

  const readConfig = async () => {
    const { fs, file } = await configFile();
    let config;
    try {
      const info = await fs.lstat(file);
      if (!info.isFile() || (process.platform !== "win32" && (info.mode & 0o077))) throw new Error("Invalid config permissions");
      config = JSON.parse(await fs.readFile(file, "utf8"));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      config = { endpoint: process.env.STEPSEIS_API_URL, apiKey: process.env.STEPSEIS_API_KEY };
    }
    return { endpoint: normalizeEndpoint(config.endpoint), apiKey: normalize(config.apiKey) };
  };

  ipcMain.handle("stepseis-observer:get-endpoint", async event => {
    trustedWindow(event, options);
    return (await readConfig()).endpoint;
  });

  ipcMain.handle("stepseis-observer:save-key", async (event, value, address) => {
    trustedWindow(event, options);
    const endpoint = normalizeEndpoint(address);
    if (!endpoint) return { ok: false, invalidEndpoint: true };
    const apiKey = normalize(value);
    if (!apiKey) return { ok: false, invalid: true };
    try {
      const { fs, dir, file } = await configFile();
      const { randomUUID } = await import("node:crypto");
      await fs.mkdir(dir, { recursive: true, mode: 0o700 });
      const temp = file + "." + randomUUID();
      try {
        await fs.writeFile(temp, JSON.stringify({ endpoint, apiKey }) + "\n", { flag: "wx", mode: 0o600 });
        await fs.rename(temp, file);
      } finally {
        await fs.unlink(temp).catch(() => {});
      }
      revision++;
      cached = pending = null;
      failedUntil = 0;
      return { ok: true };
    } catch {
      return { ok: false };
    }
  });

  const queryBalance = async () => {
    const { endpoint, apiKey } = await readConfig();
    if (!endpoint || !apiKey) return null;
    const response = await fetch(endpoint, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
        "User-Agent": "stepthesis-observer/0.4.0-beta.1"
      },
      redirect: "error",
      signal: AbortSignal.timeout(15_000)
    });
    if (!response.ok) throw new Error(`接口返回 HTTP ${response.status}`);
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength > MAX_RESPONSE_BYTES) throw new Error("接口响应超过大小限制");
    const payload = JSON.parse(new TextDecoder().decode(buffer));
    const summary = payload?.data?.usage_summary;
    if (!summary || typeof summary !== "object" || Array.isArray(summary)) {
      throw new Error("接口响应缺少 data.usage_summary");
    }
    const unlimited = summary.unlimited ?? false;
    if (typeof unlimited !== "boolean") throw new Error("响应字段 unlimited 无效");
    const used = numberOf(summary.used, "used");
    if (used < 0) throw new Error("响应字段 used 不能为负数");
    const currency = typeof summary.cost_currency === "string" ? summary.cost_currency.trim() : "";
    if (!currency) throw new Error("响应字段 cost_currency 无效");
    const result = {
      unlimited, used, cost_currency: currency, revision, sampledAt: Date.now(),
      period_key: typeof summary.period_key === "string" ? summary.period_key : null
    };
    for (const key of ["success_calls", "total_tokens", "output_tokens"]) {
      if (Number.isSafeInteger(summary[key]) && summary[key] >= 0) result[key] = summary[key];
    }
    if (!unlimited) {
      const total = numberOf(summary.total, "total");
      if (total < 0) throw new Error("响应字段 total 不能为负数");
      const periodKey = summary.period_key;
      if (periodKey !== undefined && periodKey !== null && typeof periodKey !== "string") {
        throw new Error("响应字段 period_key 无效");
      }
      Object.assign(result, {
        total,
        remaining: Math.max(total - used, 0),
        period_key: periodKey ?? null
      });
    }
    return result;
  };

  ipcMain.handle(CHANNEL, async (event, manual) => {
    trustedWindow(event, options);
    if (manual !== true) {
      if (cached && Date.now() - cachedAt < 60_000) return cached;
      if (Date.now() < failedUntil) throw new Error("余额查询失败");
    }
    const version = revision;
    pending ??= queryBalance();
    try {
      const result = await pending;
      if (version !== revision) return null;
      cached = result;
      cachedAt = Date.now();
      failedUntil = 0;
      return result;
    } catch {
      if (version === revision) {
        cached = null;
        failedUntil = Date.now() + 15_000;
      }
      throw new Error("余额查询失败");
    } finally {
      if (version === revision) pending = null;
    }
  });
})();
// ===== STEPCODE_ANTIGRAVITY_OBSERVER_END =====
