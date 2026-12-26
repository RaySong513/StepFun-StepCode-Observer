    // StepCode 1.1.1 projects branch entries incrementally. Keep counters, never message bodies.
    const observerStarted = Date.now();
    const sessionStats = new Map();
    const sessionRequests = new Map();
    const buckets = [['input','普通输入'], ['cacheRead','缓存读取'], ['cacheWrite','缓存写入'], ['output','输出']];
    const numberText = n => Number.isFinite(n) ? n.toLocaleString('zh-CN') : '—';
    const tokenText = n => Number.isFinite(n) ? fmtTok(n) : '—';
    const sessionTitle = s => String(s.name || s.title || s.firstMessage || s.id).slice(0, 80);

    function activeSession() {
      return document.querySelector('.session-row.active[data-session-id]')?.dataset.sessionId || '';
    }

    async function sessionApi(path = '') {
      const response = await fetch('/api/v1/sessions' + path, {
        mode: 'same-origin', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15000)
      });
      if (!response.ok) throw new Error('StepCode 会话暂不可用');
      return response.json();
    }

    // Keep only recent account samples. A turn retains its own pre-turn sample
    // even when automatic balance refreshes happen halfway through a long run.
    const balanceHistory = [];
    function rememberBalance(sample) {
      if (!sample || balanceHistory[0]?.sampledAt === sample.sampledAt) return;
      balanceHistory.unshift(sample);
      if (balanceHistory.length > 8) balanceHistory.pop();
    }

    function turnCharge(before, after, turn) {
      if (!before || !after) return {text:'金额暂不可用'};
      if (before.revision !== after.revision || before.cost_currency !== after.cost_currency ||
          before.period_key !== after.period_key || after.used < before.used) {
        return {text:'计费信息已变更'};
      }
      const delta = after.used - before.used;
      const calls = after.success_calls - before.success_calls;
      const tokens = after.total_tokens - before.total_tokens;
      const output = after.output_tokens - before.output_tokens;
      if (!delta || calls < turn.samples) return {text:'待结算', retry:true};
      const matched = calls === turn.samples && (tokens === turn.total || output === turn.output);
      const currency = after.cost_currency;
      const amount = delta < 0.000001 ? '<0.000001' :
        delta.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:6});
      const text = currency === 'CNY' ? '¥' + amount : amount + ' ' + currency;
      return {text, label: matched ? '本轮消耗（估算）' : '同期账户增量', settled:true};
    }

    async function settleTurn(id, turn) {
      const before = turn.before;
      delete turn.before;
      if (!before) {
        turn.charge = {text: hud.state?.missingKey ? '未配置密钥' : '无起始余额'};
        return;
      }
      turn.charge = {text:'结算中…'};
      for (const delay of [0, 2200, 4500, 9000]) {
        if (delay) await new Promise(resolve => setTimeout(resolve, delay));
        if (sessionStats.get(id)?.last !== turn) return;
        const data = await refreshTelemetry('manual').catch(() => null);
        turn.charge = turnCharge(before, data?.stepseis, turn);
        if (hud.bubbleStage === 3 && hud.turnSummary === turn) {
          if (turn.charge.settled) showTurnCompletionBubble(turn);
          else renderThoughtBubbleContent(false);
        } else if (turn.charge.settled && turn.expired && activeSession() === id) {
          turnQueue.push({id,turn});
        }
        if (hud.modalOpen && hud.modalConvId === id) renderObserverModal();
        if (!turn.charge.retry && data?.stepseis) return;
      }
    }

    function foldSession(prev, snapshot) {
      const id = snapshot.id;
      const incremental = !!prev && !!prev.cursor && snapshot.entriesAfter === prev.cursor;
      const s = incremental ? prev : {
        id, seen: new Set(), tools: new Map(), reads: new Map(), writes: new Map(),
        rounds: 0, steps: 0, failures: 0, calls: 0, turn: null
      };
      s.title = snapshot.name || s.title || id;
      const bump = (map, key) => { if (typeof key === 'string' && key) map.set(key, (map.get(key) || 0) + 1); };
      const completed = [];
      const wasWaiting = prev?.waiting;
      let cue;
      for (const entry of snapshot.entries) {
        if (s.seen.has(entry.id)) continue; // timing updates may repeat assistant entries
        s.seen.add(entry.id);
        s.cursor = entry.id;
        const t = entry.turnTiming;
        const fresh = incremental || (prev ? !prev.seen.has(entry.id) : t?.at >= observerStarted);
        if (t?.phase === 'start') {
          if (fresh) cue = 'thinking';
          s.turn = { id: t.turnId, input: 0, output: 0, cache: 0, samples: 0 };
          const start = t.at ?? Date.parse(entry.timestamp);
          const before = balanceHistory.find(x => x.sampledAt <= start && start - x.sampledAt < 90000);
          if (before) s.turn.before = before;
        } else if (t?.phase === 'end' && s.turn && s.turn.id === t.turnId) {
          if (fresh) cue = t.outcome === 'completed' ? 'done' : t.outcome === 'failed' ? 'retry' : undefined;
          if (t.outcome === 'completed' && s.turn.samples) {
            s.last = { ...s.turn, total: s.turn.input + s.turn.output + s.turn.cache };
            if (fresh) completed.push(s.last);
          }
          s.turn = null;
        }
        const m = entry.message;
        if (m?.role === 'user') s.rounds++;
        if (m?.role === 'toolResult' && m.isError) s.failures++;
        if (m?.role !== 'assistant') continue;
        s.steps++;
        s.model = m.model || s.model;
        const u = entry.usage || m.usage;
        if (Number.isFinite(u?.input) && m.stopReason !== 'error') {
          s.lastInput = u.input + (u.cacheRead || 0) + (u.cacheWrite || 0);
        }
        if (s.turn && u && Number.isFinite(u.input) && Number.isFinite(u.output)) {
          s.turn.input += u.input;
          s.turn.output += u.output;
          s.turn.cache += (u.cacheRead || 0) + (u.cacheWrite || 0);
          s.turn.samples++;
        }
        for (const c of Array.isArray(m.content) ? m.content : []) {
          if (c.type !== 'toolCall') continue;
          s.calls++;
          bump(s.tools, c.name);
          const args = c.arguments || {};
          if (c.name === 'read_file') bump(s.reads, args.path);
          if (['write_file','edit_file'].includes(c.name)) bump(s.writes, args.path);
          if (c.name === 'apply_patch') {
            for (const match of String(args.input || '').matchAll(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm)) {
              bump(s.writes, match[1].trim());
            }
          }
        }
      }
      s.window = snapshot.contextWindow;
      s.waiting = ['pendingApprovals','pendingClarifications','pendingSelections','pendingTextInputs'].some(k => snapshot[k]?.length);
      if (s.waiting && !wasWaiting && (prev || cue)) cue = 'wait';
      return { s, completed, cue };
    }

    function loadSession(id) {
      if (sessionRequests.has(id)) return sessionRequests.get(id);
      const request = (async () => {
        const prev = sessionStats.get(id);
        const base = '/' + encodeURIComponent(id);
        const after = prev?.cursor ? '?after=' + encodeURIComponent(prev.cursor) : '';
        const snapshot = await sessionApi(base + after);
        if (snapshot.id !== id || !Array.isArray(snapshot.entries)) throw new Error('无会话记录');
        const {s, completed, cue} = foldSession(prev, snapshot);
        sessionStats.set(id, s);
        if (activeSession() === id) {
          if (cue && hud.prefs.sessionSounds && soundSet() === 'icepop' &&
              (hud.session?.id === id || !prev)) playCue(cue);
          for (const turn of completed) {
            turnQueue.push({id, turn});
            void settleTurn(id, turn);
          }
        }
        if (!prev || snapshot.entries.length || hud.modalOpen || hud.panelMode === 'card' || !s.stats) {
          const inspector = await sessionApi(base + '/inspector').catch(() => null);
          s.stats = inspector?.sessionId === id ? inspector.stats : null;
        }
        return s;
      })().finally(() => sessionRequests.delete(id));
      sessionRequests.set(id, request);
      return request;
    }

    const turnQueue = [];
    function pollSession() {
      const id = activeSession();
      if (hud.session?.id !== id) hud.session = null;
      if (id && !sessionRequests.has(id)) {
        loadSession(id).then(s => {
          if (id !== activeSession()) return;
          hud.sessionError = '';
          hud.session = s;
          updatePetWidget();
          if (hud.modalOpen && hud.modalConvId === id) renderObserverModal();
        }).catch(() => {
          if (activeSession() !== id) return;
          hud.sessionError = id;
          hud.session = null;
          updatePetWidget();
        });
      }
      if (!hud.panelMode && !hud.modalOpen && hud.bubbleStage !== 3 && !document.hidden && turnQueue.length) {
        const next = turnQueue.shift();
        if (next.id === id) showTurnCompletionBubble(next.turn);
      }
    }

    function contextInfo(s) {
      const c = s?.stats?.contextUsage;
      const tokens = s?.stats?.tokens;
      const input = tokens && tokens.input + tokens.cacheRead + tokens.cacheWrite;
      const pct = Number.isFinite(c?.tokens) && c.contextWindow > 0 ? c.tokens / c.contextWindow * 100 : null;
      return {
        context: pct != null ? tokenText(c.tokens) + ' / ' + tokenText(c.contextWindow) + ' · ' + pct.toFixed(1) + '%'
          : Number.isFinite(c?.tokens) ? tokenText(c.tokens) + ' Token'
          : Number.isFinite(s?.lastInput) ? '上次输入 ' + tokenText(s.lastInput) + (s.window > 0 ? ' / ' + tokenText(s.window) : ' Token')
          : '暂无数据',
        hit: input > 0 ? (tokens.cacheRead / input * 100).toFixed(1) + '%' : '—',
        pct, tokens
      };
    }

    function sessionCard() {
      const id = activeSession();
      const s = hud.sessionError === id ? null : sessionStats.get(id);
      const {context,hit,tokens,pct} = contextInfo(s);
      return `<div class="gn-card-sec">
        <div class="gn-card-sec-title">上下文与对话 <span>${esc(s?.model || '')}</span></div>
        ${s ? `<div class="st-title">${esc(s.title)}</div>
          <div class="st-line">上下文 <b>${context}</b></div>
          ${pct == null ? '' : meter(pct)}
          <div class="st-line">${s.rounds} 轮 · ${s.steps} 步 · ${s.calls} 次工具调用</div>
          <div class="st-line">累计 ${tokenText(tokens?.total)} Token <span>缓存命中 ${hit}</span></div>`
          : id ? (hud.sessionError === id ? '读取失败，正在重试…' : '正在读取会话…') : '请打开对话，或在观察窗口选择会话'}
        <button type="button" class="gn-btn gn-btn-primary" style="width:100%;margin-top:9px" data-gn-pet="open-observer">上下文深度观察窗口 ↗</button>
      </div>`;
    }

    function meter(pct) {
      return `<div class="st-track"><div style="width:${Math.min(100,Math.max(0,pct))}%"></div></div>`;
    }

    async function openObserverModal() {
      const modal = ensureObserverModal();
      if (!modal) return;
      hud.modalOpen = true;
      modal.classList.add('is-open');
      const select = modal.querySelector('select');
      const body = modal.querySelector('.gn-modal-body');
      body.textContent = '正在读取会话…';
      select.replaceChildren();
      try {
        const {sessions} = await sessionApi();
        const rows = sessions.filter(row => row.id);
        const id = activeSession();
        if (id && !rows.some(row => row.id === id)) rows.unshift({id, name:'当前会话'});
        for (const row of rows) select.add(new Option((row.archived ? '已归档 · ' : '') + sessionTitle(row), row.id));
        hud.modalConvId = select.value = id || rows[0]?.id || '';
        if (hud.modalConvId) await loadObserverBreakdown(hud.modalConvId);
        else body.textContent = '暂无会话';
      } catch { body.textContent = '无法读取会话列表，请重新打开窗口。'; }
    }

    async function loadObserverBreakdown(id) {
      const body = document.getElementById(IDS.modal).querySelector('.gn-modal-body');
      body.textContent = '正在读取会话…';
      try {
        await loadSession(id);
        if (id === hud.modalConvId) renderObserverModal();
      } catch {
        if (id === hud.modalConvId) body.textContent = '无法读取此会话，请重新选择。';
      }
    }

    function closeObserverModal() {
      hud.modalOpen = false;
      document.getElementById(IDS.modal)?.classList.remove('is-open');
    }

    function renderObserverModal() {
      const s = sessionStats.get(hud.modalConvId);
      if (!hud.modalOpen || !s) return;
      const body = document.getElementById(IDS.modal).querySelector('.gn-modal-body');
      const {context,hit,tokens} = contextInfo(s);
      const list = (label, map) => `<section class="gn-box"><div class="gn-box-title">${label} · ${map.size} 项</div>
        ${[...map].sort((a,b)=>b[1]-a[1]).map(([name,n]) =>
          `<div class="st-line"><span style="overflow-wrap:anywhere">${esc(name)}</span><b>×${n}</b></div>`).join('') || '暂无记录'}</section>`;
      const html = `<div class="st-line"><b>${esc(s.title)}</b><span>${esc(s.model || '')}</span></div>
        <div class="gn-stat-cards">
          ${[['上下文占用',context],['对话轮次 / 模型步骤',s.rounds+' 轮 · '+s.steps+' 步'],['输入缓存命中率',hit],
            [s.last?.charge?.label || '上轮消耗',s.last ? (s.last.charge ? esc(s.last.charge.text)+' · ' : '') + numberText(s.last.total)+' Token' : '—']].map(([key,val])=>
            `<div class="gn-box"><div class="gn-kv-k">${key}</div><strong>${val}</strong></div>`).join('')}
        </div>
        <section class="gn-box">
          <div class="gn-box-title">服务端 Token 分桶 · 会话累计 <span>${numberText(tokens?.total)} Token</span></div>
          ${tokens ? buckets.map(([key,label])=>{
            const pct = tokens.total ? tokens[key] / tokens.total * 100 : 0;
            return `<div class="st-line">${label}<span>${numberText(tokens[key])} · ${pct.toFixed(1)}%</span></div>${meter(pct)}`;
          }).join('') : '服务端暂未返回统计'}
        </section>
        <div class="st-line">当前分支 · 工具调用 ${s.calls} 次，失败 ${s.failures} 次</div>
        <div class="st-lists">${list('工具',s.tools)}${list('读取文件',s.reads)}${list('写入与修改',s.writes)}</div>
        <small>文件按工具调用及补丁目标统计，含失败尝试，不含终端命令内部的读写。</small>`;
      if (body.__html !== html || !body.children.length) {
        const top = body.scrollTop;
        body.innerHTML = body.__html = html;
        body.scrollTop = top;
      }
    }
