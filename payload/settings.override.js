    function renderSettingsPanel() {
      const root = document.getElementById(IDS.petRoot);
      if (!root || hud.panelMode !== 'settings') return;
      const panel = root.querySelector('.gn-panel');
      if (!panel) return;
      const curSize = hud.prefs.size || 112;
      const curBubbleScale = Math.max(0.65, Math.min(1.6, Number(hud.prefs.bubbleScale) || 1));
      const curAutoHide = Number.isFinite(Number(hud.prefs.bubbleAutoHideSec)) ? Number(hud.prefs.bubbleAutoHideSec) : 8;
      const curOpacity = Math.round((hud.prefs.opacity ?? 1) * 100);
      const curVol = Math.round((hud.prefs.volume ?? 0.78) * 100);
      const curSet = soundSet();
      const anchor = hud.prefs.anchor || { hAnchor: 'right', vAnchor: 'bottom' };
      const curCorner = `${anchor.vAnchor}-${anchor.hAnchor}`;
      const customDialogues = Array.isArray(hud.prefs.customDialogues) ? hud.prefs.customDialogues : [];
      panel.style.minHeight = '';
      panel.style.display = '';
      panel.style.flexDirection = '';
      panel.setAttribute('data-mode', 'settings');
      panel.__gnCardHtml = '';
      panel.innerHTML = `
        <div class="gn-card-head">
          <div style="display:flex;align-items:center;gap:6px;">
            <button type="button" class="gn-chip" data-gn-pet="back-card" title="返回信息卡片">← 返回</button>
            <span class="gn-card-title">StepFun 设置</span>
          </div>
          <button type="button" class="gn-chip" data-gn-pet="close-panel" title="关闭">×</button>
        </div>
        <div class="gn-set-row" style="border-top:0;padding-top:4px;">
          <label class="gn-set-label" for="gn-stepseis-url">API 接口地址</label>
          <div class="gn-input-row" style="margin-bottom:8px">
            <input id="gn-stepseis-url" class="gn-text-input" type="url" autocomplete="off" spellcheck="false" autocapitalize="off" placeholder="https://api.example.com/usage" />
          </div>
          <label class="gn-set-label" for="gn-stepseis-key">StepThesis API 密钥</label>
          <div class="gn-input-row">
            <input id="gn-stepseis-key" class="gn-text-input" type="password" autocomplete="off" spellcheck="false" autocapitalize="off" placeholder="粘贴新密钥" />
            <button type="button" class="gn-chip is-active" id="gn-stepseis-save">保存</button>
          </div>
          <div role="status" id="gn-stepseis-status" style="font-size:11px;margin-top:5px;">仅使用可信 HTTPS 接口。保存时需重新输入密钥。</div>
        </div>
        <div class="gn-set-row">
          <div class="gn-set-label"><span>📏 挂件大小</span><span class="gn-mono" data-gn-val="size">${curSize}px</span></div>
          <input type="range" class="gn-range" min="64" max="180" step="2" value="${curSize}" data-gn-range="size" />
        </div>
        <div class="gn-set-row">
          <div class="gn-set-label"><span>💭 气泡大小</span><span class="gn-mono">${Math.round(curBubbleScale * 100)}%</span></div>
          <div class="gn-chip-row">
            <button type="button" class="gn-chip" data-gn-bubble-step="-0.1">－</button>
            ${[[0.8, '小'], [1, '默认'], [1.2, '大'], [1.45, '超大']].map(([scale, label]) => `<button type="button" class="gn-chip ${Math.abs(curBubbleScale - scale) < 0.03 ? 'is-active' : ''}" data-gn-bubble-size="${scale}">${label}</button>`).join('')}
            <button type="button" class="gn-chip" data-gn-bubble-step="0.1">＋</button>
          </div>
        </div>
        <div class="gn-set-row">
          <div class="gn-set-label"><span>⏱️ 互动气泡自动收起</span><span class="gn-mono">${curAutoHide <= 0 ? '手动关闭' : `${curAutoHide} 秒`}</span></div>
          <div class="gn-chip-row">
            ${[[0, '关闭'], [5, '5秒'], [8, '8秒'], [15, '15秒'], [30, '30秒']].map(([seconds, label]) => `<button type="button" class="gn-chip ${curAutoHide === seconds ? 'is-active' : ''}" data-gn-bubble-autohide="${seconds}">${label}</button>`).join('')}
          </div>
        </div>
        <div class="gn-set-row">
          <div class="gn-set-label"><span>📊 气泡显示样式</span><span style="font-size:10px;opacity:.65;">${hud.prefs.bubbleStyle === 'text' ? '文字描述' : '进度条'}</span></div>
          <div class="gn-chip-row">
            ${[['bars', '进度条'], ['text', '文字描述']].map(([style, label]) => `<button type="button" class="gn-chip ${(hud.prefs.bubbleStyle || 'bars') === style ? 'is-active' : ''}" data-gn-bubble-style="${style}">${label}</button>`).join('')}
          </div>
        </div>
        <div class="gn-set-row">
          <div class="gn-set-label"><span>👁 透明度</span><span class="gn-mono" data-gn-val="opacity">${curOpacity}%</span></div>
          <input type="range" class="gn-range" min="35" max="100" step="5" value="${curOpacity}" data-gn-range="opacity" />
        </div>
        <div class="gn-set-row">
          <div class="gn-set-label"><span>💬 自定义气泡对话</span><span style="font-size:10px;opacity:.65;">已添加 ${customDialogues.length} 条</span></div>
          <div class="gn-input-row">
            <input id="gn-custom-dialogue-input" type="text" class="gn-text-input" maxlength="120" placeholder="输入自定义气泡台词" />
            <button type="button" class="gn-chip is-active" data-gn-pet="add-dialogue">+ 添加对话</button>
          </div>
          ${customDialogues.length > 0 ? `<div class="gn-dialogue-list">${customDialogues.map((line, index) => `<div class="gn-dialogue-item"><span title="${esc(line)}">${esc(line)}</span><button type="button" class="gn-del-btn" data-gn-del-dialogue="${index}">×</button></div>`).join('')}</div>` : '<div style="font-size:10px;opacity:.6;margin-top:4px;">第二次点击 StepFun 或点击气泡时随机出现</div>'}
        </div>
        <div class="gn-set-row">
          <div class="gn-set-label"><span>🔊 交互音效</span><button type="button" class="gn-chip ${hud.prefs.soundEnabled ? 'is-active' : ''}" data-gn-pet="toggle-sound">${hud.prefs.soundEnabled ? '已开启' : '已静音'}</button></div>
          <div class="gn-chip-row" style="margin-bottom:6px;">
            ${Object.entries(soundSets).map(([id, label]) => `<button type="button" class="gn-chip ${curSet === id ? 'is-active' : ''}" aria-pressed="${curSet === id}" data-gn-soundset="${id}">${label}</button>`).join('')}
          </div>
          <div class="gn-set-label"><span style="font-size:10.5px;opacity:.8;">音量</span><span class="gn-mono" data-gn-val="volume">${curVol}%</span></div>
          <input type="range" class="gn-range" min="0" max="100" step="5" value="${curVol}" data-gn-range="volume" />
          <div class="gn-set-label"><span>逐项试听</span>
            ${curSet === 'icepop' ? `<button type="button" class="gn-chip ${hud.prefs.sessionSounds ? 'is-active' : ''}" data-gn-pet="toggle-session-sounds">会话提示 · ${hud.prefs.sessionSounds ? '开' : '关'}</button>` : ''}
          </div>
          <div class="gn-chip-row">
            ${Object.entries(soundLabels).filter(([id]) => soundKey(id) && (curSet === 'icepop' || id !== 'done')).map(([id,label]) =>
              `<button type="button" class="gn-chip" data-gn-preview="${id}">▶ ${label}</button>`).join('')}
          </div>
        </div>
        <div class="gn-set-row">
          <div class="gn-set-label"><span>📍 贴边停靠角落 (支持直接拖拽)</span></div>
          <div class="gn-chip-row">
            ${[['bottom-right', '右下角'], ['bottom-left', '左下角'], ['top-right', '右上角'], ['top-left', '左上角']].map(([corner, label]) => `<button type="button" class="gn-chip ${curCorner === corner ? 'is-active' : ''}" data-gn-corner="${corner}">${label}</button>`).join('')}
          </div>
        </div>
      `;
      const input = panel.querySelector('#gn-stepseis-key');
      const save = panel.querySelector('#gn-stepseis-save');
      const status = panel.querySelector('#gn-stepseis-status');
      const address = panel.querySelector('#gn-stepseis-url');
      let edited = false;
      address.addEventListener('input', () => {
        edited = true;
        input.value = '';
        status.textContent = '地址已修改，请重新输入密钥。';
      });
      address.addEventListener('keydown', event => event.stopPropagation());
      address.addEventListener('paste', event => event.stopPropagation());
      ipcRenderer.invoke('stepseis-observer:get-endpoint').then(url => {
        if (!edited && !address.value) address.value = url;
      }).catch(() => {
        if (!edited) status.textContent = '无法读取配置，请检查文件权限。';
      });
      input.addEventListener('paste', event => {
        event.stopPropagation();
        if (!event.clipboardData) return;
        event.preventDefault();
        const key = event.clipboardData.getData('text/plain').trim();
        input.value = /\s/.test(key) ? '' : key;
        status.textContent = input.value ? '点击保存以覆盖本地密钥。' : '请粘贴单行密钥。';
      });
      input.addEventListener('keydown', event => {
        event.stopPropagation();
        if (event.key === 'Enter' && !event.isComposing) {
          event.preventDefault();
          save.click();
        } else if (event.key === 'Escape') {
          hud.panelMode = '';
          syncPanelVisibility();
        }
      });
      save.addEventListener('click', async event => {
        event.stopPropagation();
        const key = input.value;
        input.value = '';
        address.disabled = input.disabled = save.disabled = true;
        status.textContent = '正在保存…';
        try {
          const result = await ipcRenderer.invoke('stepseis-observer:save-key', key, address.value.trim());
          if (!result.ok) {
            status.textContent = result.invalidEndpoint ? '请输入 HTTPS 地址，不含账号、参数或片段。'
              : result.invalid ? '请输入有效的单行密钥。' : '保存失败，请检查配置目录权限。';
            return;
          }
          hud.state = null;
          updatePetWidget();
          status.textContent = '已保存，正在查询余额…';
          await refreshTelemetry('saved');
          status.textContent = hud.state?.stepseis ? '已保存，余额已更新。' : '已保存，暂未获取余额，请检查密钥或网络。';
        } catch {
          status.textContent = '保存失败，请重试。';
        } finally {
          address.disabled = input.disabled = save.disabled = false;
        }
      });
    }
