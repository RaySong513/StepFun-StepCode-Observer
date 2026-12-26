const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const code = fs.readFileSync(__dirname + '/../payload/sessions.js', 'utf8');
const {foldSession,contextInfo} = new Function('fmtTok',code+';return {foldSession,contextInfo}')(String);
const start = {id:'b',turnTiming:{phase:'start',turnId:'1'}};
const end = {id:'e',turnTiming:{phase:'end',turnId:'1',outcome:'completed'}};
const assistant = {id:'c',message:{role:'assistant',usage:{input:10,output:12,cacheRead:20,cacheWrite:4},content:[
  {type:'toolCall',name:'read_file',arguments:{path:'src/test.ts'}},
  {type:'toolCall',name:'apply_patch',arguments:{input:'*** Update File: foo.js\n*** Add File: bar.js'}}
]}};
test('incremental turn totals ignore replayed timing records and count file operations',()=>{
  const {s}=foldSession(null,{id:'one',entries:[{id:'a',message:{role:'user'}},start,assistant]});
  const {completed}=foldSession(s,{id:'one',entriesAfter:'c',entries:[assistant,{...assistant,id:'d'},end]});
  assert.deepEqual(completed,[{id:'1',input:20,output:24,cache:48,total:92,samples:2}]);
  assert.equal(s.reads.get('src/test.ts'),2);
  assert.equal(s.writes.size,2);
  assert.equal(s.calls,4);
  assert.equal(s.rounds,1);
  assert.equal(s.steps,2);
  assert.equal(foldSession(s,{id:'one',entriesAfter:'e',entries:[end]}).completed.length,0);
});
test('historical, aborted and missing usage turns do not trigger notifications',()=>{
  const {s,completed}=foldSession(null,{id:'one',entries:[start,assistant,end]});
  assert.equal(completed.length,0);
  assert.equal(s.last.total,46);
  assert.equal(contextInfo(s).context,'上次输入 34 Token');
  for(const outcome of ['completed','aborted']){
    const prev=foldSession(null,{id:'one',entries:[start]}).s;
    const entries=outcome==='aborted'?[assistant]:[];
    entries.push({...end,turnTiming:{...end.turnTiming,outcome}});
    assert.equal(foldSession(prev,{id:'one',entriesAfter:'b',entries}).completed.length,0);
  }
});
test('context occupancy and cache hit rate have separate denominators',()=>{
  const info=contextInfo({stats:{contextUsage:{tokens:40,contextWindow:100},tokens:{input:10,cacheRead:30,cacheWrite:10}}});
  assert.equal(info.pct,40);
  assert.equal(info.hit,'60.0%');
});

const base = {used:12,period_key:'2026-12',revision:0,cost_currency:'CNY',success_calls:8,total_tokens:100,output_tokens:40,sampledAt:1000};
const finalBill = {...base,used:12.0356,success_calls:9,total_tokens:146,output_tokens:52,sampledAt:3000};
const {turnCharge} = new Function(code+';return {turnCharge}')();
const round = {total:46,samples:1,output:12};
test('currency and scope are explicit, including small and concurrent charges',()=>{
  const value = turnCharge(base,finalBill,round);
  assert.equal(value.text,'¥0.0356');
  assert.equal(value.label,'本轮消耗（估算）');
  assert.equal(turnCharge(base,{...finalBill,success_calls:10},round).label,'同期账户增量');
  assert.equal(turnCharge(base,{...finalBill,used:12.0000002},round).text,'¥<0.000001');
  assert.equal(turnCharge(base,base,round).retry,true);
});
test('incompatible, incomplete and missing snapshots never show a monetary amount',()=>{
  for (const change of [{revision:1},{period_key:'next'},{cost_currency:'USD'},{used:0},{success_calls:8}]) {
    assert.ok(!turnCharge(base,{...finalBill,...change},round).settled);
  }
  assert.ok(!turnCharge(undefined,finalBill,round).settled);
});
test('delayed billing updates the visible bubble using the pre-turn snapshot',async()=>{
  const hud = {bubbleStage:3};
  const replies=[base, finalBill];
  const displays=[];
  const hit={classList:{remove(){}}};
  const root={classList:{toggle(){}},querySelector:()=>hit};
  const run=new Function('hud','document','IDS','fmtTok','esc','clearBubbleFadeTimer','setTimeout','refreshTelemetry','showTurnCompletionBubble',code+
    fs.readFileSync(__dirname+'/../payload/bubble.override.js','utf8')+
    ';return {foldSession,rememberBalance,sessionStats,settleTurn,renderThoughtBubbleContent}')(
      hud,{getElementById:()=>root},{},String,String,()=>{},fn=>fn(),async mode=>{
        assert.equal(mode,'manual');
        return {stepseis:replies.shift()};
      },()=>{run.renderThoughtBubbleContent();displays.push(hit.innerHTML)});
  run.rememberBalance(base);
  const prev=run.foldSession(null,{id:'one',entries:[{...start,turnTiming:{...start.turnTiming,at:1500}}]}).s;
  run.rememberBalance({...base,used:12.02,sampledAt:1800});
  const {s,completed}=run.foldSession(prev,{id:'one',entriesAfter:'b',entries:[assistant,end]});
  run.sessionStats.set('one',s);
  hud.turnSummary=completed[0];
  await run.settleTurn('one',s.last);
  assert.equal(replies.length,0);
  assert.match(displays[0],/¥0.0356/);
  assert.match(displays[0],/46 Token/);
});

test('session cues fire once on live changes, without replay or false success',()=>{
  const {s,cue}=foldSession(null,{id:'one',entries:[start,assistant,end]});
  assert.equal(cue,undefined);
  const next=(entries,extra={})=>foldSession(s,{id:'one',entriesAfter:s.cursor,entries,...extra}).cue;
  assert.equal(next([{...start,id:'new'}]),'thinking');
  assert.equal(next([],{pendingApprovals:[{}]}),'wait');
  assert.equal(next([],{pendingApprovals:[{}]}),undefined);
  assert.equal(next([{...end,id:'failed',turnTiming:{...end.turnTiming,outcome:'failed'}}]),'retry');
  assert.equal(next([{...start,id:'again'},{...end,id:'done'}]),'done');
  assert.equal(next([{...start,id:'cancel'},{...end,id:'abort',turnTiming:{...end.turnTiming,outcome:'aborted'}}]),undefined);
  assert.equal(next([]),undefined);
});
