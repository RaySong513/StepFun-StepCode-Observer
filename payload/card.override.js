    function renderTelemetryCard() {
      const root = document.getElementById(IDS.petRoot);
      if (!root || hud.panelMode !== 'card') return;
      const panel = root.querySelector('.gn-panel');
      if (!panel) return;
      const summary = hud.state && hud.state.stepseis;
      const pose = computePetPose();
      const poseInfo = pose === 'wait'
        ? { cls: 'is-wait', txt: '等待确认' }
        : (pose === 'eat'
            ? { cls: 'is-eat', txt: 'StepCode 思考中…' }
            : (pose === 'xd'
                ? { cls: 'is-xd', txt: '被戳啦 ><' }
                : (pose === 'grin'
                    ? { cls: 'is-grin', txt: '任务完成' }
                    : { cls: '', txt: '待机中' })));
      const fmt = (value) => new Intl.NumberFormat('zh-CN', {
        minimumFractionDigits: 0,
        maximumFractionDigits: 4
      }).format(value);
      let balanceHtml = `<div style="font-size:11px;opacity:.65;">${balanceStatus()}</div>`;
      if (summary) {
        const currency = esc(summary.cost_currency);
        if (summary.unlimited) {
          balanceHtml = `
            <div class="gn-kv-grid">
              <div class="gn-kv"><div class="gn-kv-k">额度类型</div><div class="gn-kv-v" style="color:#0284bd;">无限</div></div>
              <div class="gn-kv"><div class="gn-kv-k">已使用</div><div class="gn-kv-v">${esc(fmt(summary.used))} ${currency}</div></div>
            </div>
          `;
        } else {
          const remainingPct = summary.total > 0 ? summary.remaining / summary.total * 100 : 0;
          balanceHtml = `
            <div class="gn-kv-grid">
              <div class="gn-kv"><div class="gn-kv-k">剩余额度</div><div class="gn-kv-v" style="color:${pctColor(remainingPct, true)};">${esc(fmt(summary.remaining))} ${currency}</div></div>
              <div class="gn-kv"><div class="gn-kv-k">总额度</div><div class="gn-kv-v">${esc(fmt(summary.total))} ${currency}</div></div>
              <div class="gn-kv"><div class="gn-kv-k">已使用</div><div class="gn-kv-v">${esc(fmt(summary.used))} ${currency}</div></div>
              <div class="gn-kv"><div class="gn-kv-k">计费周期</div><div class="gn-kv-v">${esc(summary.period_key || '--')}</div></div>
            </div>
          `;
        }
      }
      panel.style.minHeight = '';
      panel.style.display = '';
      panel.style.flexDirection = '';
      panel.setAttribute('data-mode', 'card');
      const html = `
        <div class="gn-card-head">
          <div class="gn-card-title"><span>✦ StepCode · StepFun</span><span class="gn-state-tag ${poseInfo.cls}">${poseInfo.txt}</span></div>
          <button type="button" class="gn-chip" data-gn-pet="close-panel" title="关闭" style="padding:1px 6px;">×</button>
        </div>
        <div class="gn-card-sec">
          <div class="gn-card-sec-title"><span>💰 StepThesis 余额</span><span style="font-size:10px;opacity:.65;">额度查询</span></div>
          ${balanceHtml}
        </div>
        ${sessionCard()}
        <div class="gn-card-actions">
          <button type="button" class="gn-btn gn-btn-primary" data-gn-pet="refresh">🔄 刷新余额</button>
          <button type="button" class="gn-btn" data-gn-pet="open-settings">⚙️ 挂件设置</button>
        </div>
      `;
      if (panel.__gnCardHtml !== html) panel.innerHTML = panel.__gnCardHtml = html;
    }
