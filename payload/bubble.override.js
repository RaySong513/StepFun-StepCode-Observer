    function balanceStatus() {
      if (hud.state?.missingKey) return '请在挂件设置中配置地址和密钥';
      if (hud.state?.ok === false) return '查询失败，请检查密钥、文件权限或网络';
      return '同步中…';
    }

    function renderThoughtBubbleContent(withFade = false) {
      const root = document.getElementById(IDS.petRoot);
      if (!root) return;
      root.classList.toggle('is-bubble-open', hud.bubbleStage > 0);
      const hit = root.querySelector('.gn-thought-hit');
      if (hud.bubbleStage === 0) {
        clearBubbleFadeTimer();
        if (hit) hit.classList.remove('is-fading');
        return;
      }
      if (!hit) return;

      const buildInner = () => {
        if (hud.bubbleStage === 1) {
          const summary = hud.state && hud.state.stepseis;
          if (!summary) {
            return `<div class="gn-th-label">StepThesis 余额</div><div class="gn-th-sub">${balanceStatus()}</div>`;
          }
          const currency = summary.cost_currency;
          const fmt = (value) => new Intl.NumberFormat('zh-CN', {
            minimumFractionDigits: 0,
            maximumFractionDigits: 4
          }).format(value);
          if (summary.unlimited) {
            return `
              <div class="gn-th-label">StepThesis 余额</div>
              <div class="gn-th-hero" style="color:#0284bd;">无限额度</div>
              <div class="gn-th-sub">已使用 ${esc(fmt(summary.used))} ${esc(currency)}</div>
            `;
          }
          const remainingPct = summary.total > 0
            ? Math.max(0, Math.min(100, summary.remaining / summary.total * 100))
            : null;
          if (hud.prefs.bubbleStyle === 'text') {
            return `
              <div class="gn-th-label">StepThesis 余额</div>
              <div class="gn-th-hero" style="color:${pctColor(remainingPct, true)};">${esc(fmt(summary.remaining))} ${esc(currency)}</div>
              <div class="gn-th-sub">总额度 ${esc(fmt(summary.total))} · 已用 ${esc(fmt(summary.used))}</div>
              <div class="gn-th-sub">${esc(summary.period_key || '计费周期 --')}</div>
            `;
          }
          const renderBarRow = (label, pct, rightText, fillCol) => `
            <div class="gn-th-bar-row">
              <div class="gn-th-bar-meta"><span>${esc(label)}</span><span style="color:#000000;">${esc(rightText)}</span></div>
              <div class="gn-th-bar-track"><div class="gn-th-bar-fill" style="width:${pct === null ? 0 : pct}%;background:${fillCol};"></div></div>
            </div>
          `;
          return `
            <div class="gn-th-label">StepThesis 余额</div>
            <div class="gn-th-bars">
              ${renderBarRow('剩余额度', remainingPct, `${fmt(summary.remaining)} ${currency}`, pctColor(remainingPct, true))}
              ${renderBarRow('已用比例', remainingPct === null ? null : 100 - remainingPct, `${fmt(summary.used)} ${currency}`, '#0ea5e9')}
            </div>
            <div class="gn-th-hint" style="color:#000000;opacity:.75;margin-top:calc(2px * var(--gn-bubble-scale, 1));font-size:calc(9.5px * var(--gn-bubble-scale, 1));">总额度 ${esc(fmt(summary.total))} ${esc(currency)} · ${esc(summary.period_key || '周期 --')}</div>
          `;
        }
        if (hud.bubbleStage === 2) {
          return `<div class="gn-th-line">${esc(hud.currentDialogue || pickRandomDialogue())}</div>`;
        }
        if (hud.bubbleStage === 3) {
          const t = hud.turnSummary;
          if (!t) return '';
          const charge = t.charge || {text:'金额暂不可用'};
          return `<div class="gn-th-label">${esc(charge.label || '本轮消耗')}</div>
            <div class="gn-th-hero" style="color:#0369a1;font-size:calc(${charge.text.length > 9 ? 15 : 20}px * var(--gn-bubble-scale,1))">${esc(charge.text)}</div>
            <div class="gn-th-sub">${numberText(t.total)} Token · 含缓存 ${fmtTok(t.cache)}</div>`;
        }
        return `<div class="gn-th-line">${esc(hud.currentDialogue || pickRandomDialogue())}</div>`;
      };

      const nextHtml = buildInner();
      clearBubbleFadeTimer();
      hit.classList.remove('is-fading');
      if (hit.__gnHtml !== nextHtml) {
        hit.__gnHtml = nextHtml;
        hit.innerHTML = nextHtml;
        if (withFade) {
          hit.classList.add('is-fading');
          void hit.offsetWidth;
          hit.classList.remove('is-fading');
        }
      }
    }
