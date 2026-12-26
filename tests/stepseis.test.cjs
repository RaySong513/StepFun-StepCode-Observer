const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const payload = name => fs.readFileSync(path.join(__dirname, '../payload', name), 'utf8');

test('StepThesis key replacement, isolation and balance refresh', async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'stepseis-test-'));
  const homeKey = process.platform === 'win32' ? 'USERPROFILE' : 'HOME';
  const originalHome = process.env[homeKey];
  t.after(() => {
    process.env[homeKey] = originalHome;
    fs.rmSync(home, { recursive: true, force: true });
  });
  process.env[homeKey] = home;
  assert.equal(os.homedir(), home);
  const file = path.join(home, '.config/stepseis-observer/config.json');
  const url = 'https://api.example.com/usage';
  const config = () => JSON.parse(fs.readFileSync(file,'utf8'));
  const handlers = {};
  const sender = {};
  const calls = [];
  let respond;
  const fetch = async (target, options) => {
    assert.equal(target,url);
    assert.equal(options.redirect,'error');
    calls.push(options.headers.Authorization);
    return respond();
  };
  const reply = used => Response.json({data:{usage_summary:{total:10, used, cost_currency:'CNY'}}});
  const env = {STEPSEIS_API_KEY:'env-key'};
  const register = new Function('ipcMain','trustedWindow','options','fetch','process',payload('main.inject.js'));
  register({handle: (channel, handler) => handlers[channel] = handler},
    event => assert.equal(event, sender), {}, fetch, {env, platform:process.platform});
  const save = (event,key,address=url) => handlers['stepseis-observer:save-key'](event,key,address);
  const endpoint = handlers['stepseis-observer:get-endpoint'];
  const balance = handlers['stepseis-observer:balance'];
  await assert.rejects(save({}, 'untrusted'));
  assert.equal(fs.existsSync(file), false);
  assert.equal(await balance(sender),null);
  assert.deepEqual(calls,[]);
  env.STEPSEIS_API_URL=url;
  respond = () => reply(2);
  assert.equal((await balance(sender)).remaining, 8);
  assert.deepEqual(await save(sender,' first-key\n'), {ok:true});
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  for (const value of ['', 'a\nb', ' ', null, 'a b']) {
    assert.equal((await save(sender,value)).ok, false);
  }
  for(const address of ['http://example.com', 'https://user:pass@example.com', 'https://example.com/?k=test', 'https://example.com/#test', '', null]) {
    assert.deepEqual(await save(sender,'new-key',address),{ok:false,invalidEndpoint:true});
  }
  assert.equal((await save(sender,'','https://other.example.com')).ok,false);
  assert.equal(await endpoint(sender),url);
  assert.deepEqual(config(),{endpoint:url,apiKey:'first-key'});
  let release, started;
  const waiting = new Promise(resolve => started = resolve);
  respond = () => new Promise(resolve => { release = resolve; started(); });
  const old = balance(sender);
  await waiting;
  assert.deepEqual(await save(sender,'second-key'), {ok:true});
  assert.equal(config().apiKey, 'second-key');
  respond = () => reply(4);
  assert.equal((await balance(sender)).remaining, 6);
  release(reply(8));
  assert.equal(await old, null);
  assert.equal((await balance(sender)).remaining, 6);
  assert.deepEqual(calls, ['Bearer env-key','Bearer first-key','Bearer second-key']);
  respond = () => { throw new Error('second-key'); };
  await assert.rejects(balance(sender,true), {message:'余额查询失败'});
  if (process.platform === 'win32') return;
  fs.chmodSync(path.dirname(file),0o500);
  try {
    if (process.getuid() !== 0) assert.deepEqual(await save(sender,'third-key'), {ok:false});
    assert.equal(config().apiKey, 'second-key');
  } finally {
    fs.chmodSync(path.dirname(file),0o700);
  }
});

test('settings mask paste and clear input before IPC resolves, including on failure', async () => {
  const element = () => ({style:{}, setAttribute(){}, addEventListener(name,fn){this[name]=fn;}});
  const panel = element(), input = element(), button = element(), status = element();
  const address = element();
  const url = 'https://api.example.com/usage';
  const nodes = {'.gn-panel':panel, '#gn-stepseis-url':address, '#gn-stepseis-key':input, '#gn-stepseis-save':button, '#gn-stepseis-status':status};
  panel.querySelector = sel => nodes[sel];
  const hud = {prefs:{},panelMode:'settings',refreshSeq:0};
  const render = new Function('document','IDS','hud','ipcRenderer','updatePetWidget','refreshTelemetry',
    payload('sounds.js') + payload('settings.override.js') + '\nrenderSettingsPanel();');
  const event = {stopPropagation(){},preventDefault(){},clipboardData:{getData:()=> ' demo-key\n'}};
  for (const ok of [false,true]) {
    const ipc = {invoke(channel,value,target){
      if(channel==='stepseis-observer:get-endpoint')return Promise.resolve(url);
      assert.equal(target,url);
      assert.equal(channel,'stepseis-observer:save-key');
      assert.equal(value,'demo-key');
      return Promise.resolve({ok});
    }};
    render({getElementById:()=>panel},{},hud,ipc,()=>{},async mode=>{assert.equal(mode,'saved'); hud.refreshSeq++; hud.state={stepseis:{}};});
    await Promise.resolve();
    assert.equal((panel.innerHTML.match(/data-gn-soundset=/g)||[]).length,4);
    assert.equal((panel.innerHTML.match(/data-gn-preview=/g)||[]).length,8);
    assert.match(panel.innerHTML,/aria-pressed="true" data-gn-soundset="icepop"/);
    assert.equal(address.value,url);
    input.value='stale';
    address.input();
    assert.equal(input.value,'');
    assert.match(panel.innerHTML,/type="password"/);
    input.paste(event);
    const pending = button.click(event);
    assert.equal(input.value,'');
    await pending;
    assert.equal(input.value,'');
    assert.ok(!status.textContent.includes('demo-key'));
    assert.equal(hud.refreshSeq,Number(ok));
  }
});

test('Ice Pop defaults, original choices, preview while muted and zero volume',async()=>{
  const played=[];
  class AudioContext {
    currentTime=0;
    decodeAudioData=async bytes=>({duration:.15,id:new Uint8Array(bytes)[0]});
    createGain(){return {gain:{},connect(){}}}
    createBufferSource(){return {connect(){},start(){played.push(this.buffer.id)}}}
  }
  const hud={prefs:{soundEnabled:true},soundsB64:{}};
  const {soundSet,soundKey,playCue,soundLabels}=new Function('window','document','hud','setTimeout',
    payload('sounds.js')+';return {soundSet,soundKey,playCue,soundLabels}')({AudioContext},{},hud,()=>0);
  assert.equal(soundSet(),'icepop');
  const keys=Object.keys(soundLabels).map(soundKey);
  assert.equal(new Set(keys).size,8);
  keys.forEach((k,i)=>hud.soundsB64[k]=btoa(String.fromCharCode(i)));
  for (const e of Object.keys(soundLabels)) await playCue(e);
  assert.deepEqual(played,[0,1,2,3,4,5,6,7]);
  hud.prefs.soundEnabled=false;
  await playCue('press');
  await playCue('done',true);
  assert.equal(hud.prefs.soundEnabled,false);
  hud.prefs.volume=0;
  await playCue('wait',true);
  assert.deepEqual(played.slice(8),[5]);
  for(const set of ['boing','nya','duck']){
    hud.prefs.soundSet=set;
    assert.equal(soundKey('release'),set+'_release');
    assert.equal(soundKey('combo'),'combo_chime');
    assert.equal(soundKey('thinking'),undefined);
  }
});
