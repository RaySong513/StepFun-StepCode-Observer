import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { locate, verify } from '../dist/platform.js'
import { manage } from '../dist/installer.js'
import { digest, hash, inspect, patch, preload } from '../dist/archive.js'

function buildAsar(files) {
  const header = { files: {} }
  const parts = []
  let offset = 0
  for (const [rel, content] of Object.entries(files)) {
    const bytes = Buffer.from(content)
    const segs = rel.split('/')
    let node = header.files
    for (let i = 0; i < segs.length - 1; i++) {
      node[segs[i]] ??= { files: {} }
      node = node[segs[i]].files
    }
    node[segs.at(-1)] = {
      offset: String(offset),
      size: bytes.length,
      integrity: { algorithm: 'SHA256', hash: hash(bytes), blockSize: 4194304, blocks: [hash(bytes)] }
    }
    parts.push(bytes)
    offset += bytes.length
  }
  const json = Buffer.from(JSON.stringify(header))
  const head = Buffer.alloc(16 + Math.ceil(json.length / 4) * 4)
  ;[4, head.length - 8, head.length - 12, json.length].forEach((n, i) => head.writeUInt32LE(n, i * 4))
  json.copy(head, 16)
  return Buffer.concat([head, ...parts])
}

function fixture(t, os) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'observer test-')))
  t.after(() => rmSync(root, {recursive:true, force:true}))
  const mac = os === 'darwin'
  const resources = join(root, mac ? 'Contents/Resources' : 'resources')
  mkdirSync(resources,{recursive:true})
  if (mac) {
    mkdirSync(join(root,'Contents/MacOS'))
    mkdirSync(join(root,'Contents/_CodeSignature'))
    writeFileSync(join(root,'Contents/Info.plist'),'plist')
    writeFileSync(join(root,'Contents/_CodeSignature/CodeResources'),'seal')
  }
  writeFileSync(join(root, mac ? 'Contents/MacOS/StepCode' : os === 'win32' ? 'StepCode.exe' : 'stepcode'),'exe')
  writeFileSync(join(resources,'app.asar'),'original')
  return locate(root, os)
}
for (const os of ['win32','linux','darwin']) {
  test(os + ' lifecycle, failed writes and stale backups', t => {
    const app = fixture(t, os)
    const path = join(app.root, app.asar)
    const backup = join(app.root, app.backup)
    const read = () => readFileSync(path,'utf8')
    let build = 'v1'
    let fail = ''
    const hooks = {
      stopped(){}, sign(){writeFileSync(join(app.root,app.info),build)},
      verify(){ if (fail === read()) throw Error('failed verification') },
      patch(bytes){assert.equal(bytes.toString(),'original'); return Buffer.from(build)}
    }
    const run = cmd => manage(app,cmd,hooks)
    run('doctor')
    assert.equal(existsSync(backup),false)
    fail = 'v1'
    assert.throws(()=>run('install'), /已回滚/)
    assert.equal(read(),'original')
    assert.equal(existsSync(backup),false)
    fail = ''
    run('install')
    assert.throws(()=>run('install'), /已有/)
    build = 'v2'
    fail = build
    assert.throws(()=>run('update'), /已回滚/)
    assert.equal(read(),'v1')
    if (app.mac) assert.equal(readFileSync(join(app.root,app.info),'utf8'),'v1')
    fail = ''
    run('update')
    assert.equal(read(),'v2')
    fail = 'original'
    assert.throws(()=>run('uninstall'), /已回滚/)
    assert.equal(read(),'v2')
    fail = ''
    writeFileSync(path,'unknown')
    assert.throws(()=>run('uninstall'), /不一致/)
    writeFileSync(path,build)
    writeFileSync(join(backup,'app.asar'),'bad')
    assert.throws(()=>run('update'), /备份校验/)
    writeFileSync(join(backup,'app.asar'),'original')
    run('uninstall')
    assert.equal(read(),'original')
    assert.equal(existsSync(backup),false)
  })
}
test('unknown Windows integrity policy and damaged archives fail closed', t => {
  assert.throws(()=>verify(fixture(t,'win32')), /Windows/)
  assert.throws(()=>patch(Buffer.alloc(16)))
})
const backupAsar = '/Applications/StepCode.app/Contents/Resources/.stepcode-antigravity-observer-backup/app.asar'
const liveAsar = '/Applications/StepCode.app/Contents/Resources/app.asar'
const realAsar = existsSync(backupAsar) ? backupAsar : liveAsar
test('real StepCode build and bundled assets', {skip:!existsSync(realAsar)}, () => {
  const data = readFileSync(realAsar)
  const info = inspect(data)
  assert.match(info.version, /^\d+\.\d+\.\d+/)
  assert.equal(info.patched, false)
  const result = patch(data)
  assert.notEqual(digest(data), digest(result))
  assert.equal(inspect(result).patched, true)
  assert.ok(result.includes('data:image/png;base64,'))
  assert.ok(result.includes('function pollSession()'))
  assert.ok(!result.includes('/*@include'))
  assert.throws(() => patch(result), /已安装/)
})

test('supports compatible StepCode versions and rejects incompatible layouts', () => {
  const validMain = 'import { ipcMain } from "electron";\nfunction trustedWindow(event, options) {}\nfunction installDesktopIpc(options) {}\n'
  const validPreload = 'var import_electron = require("electron");\n'
  for (const ver of ['1.1.1', '1.1.2', '1.2.0']) {
    const asar = buildAsar({
      'package.json': JSON.stringify({ name: 'stepcode-desktop', version: ver }),
      'dist/main.js': validMain,
      'dist/preload.cjs': validPreload
    })
    assert.equal(inspect(asar).version, ver)
    const patched = patch(asar)
    assert.equal(inspect(patched).patched, true)
    assert.throws(() => patch(patched), /已安装/)
  }
  const cases = [
    [{ 'package.json': JSON.stringify({ name: 'other-app', version: '1.1.2' }), 'dist/main.js': validMain, 'dist/preload.cjs': validPreload }, /不支持/],
    [{ 'package.json': JSON.stringify({ name: 'stepcode-desktop', version: '1.1.2' }), 'dist/main.js': 'import { ipcMain } from "electron";\n', 'dist/preload.cjs': validPreload }, /不兼容/],
    [{ 'package.json': JSON.stringify({ name: 'stepcode-desktop', version: '1.1.2' }), 'dist/main.js': 'function installDesktopIpc(options) {}', 'dist/preload.cjs': validPreload }, /不兼容/],
    [{ 'package.json': JSON.stringify({ name: 'stepcode-desktop', version: '1.1.2' }), 'dist/main.js': validMain, 'dist/preload.cjs': 'module.exports = {};' }, /不兼容/],
  ]
  for (const [files, pattern] of cases) assert.throws(() => patch(buildAsar(files)), pattern)
})

test('update works after clean StepCode upgrade and replaces stale version backups', t => {
  const app = fixture(t, 'darwin')
  const asarPath = join(app.root, app.asar)
  const backupDir = join(app.root, app.backup)
  let currentVer = '1.1.1'
  let patched = false
  const hooks = {
    stopped() {},
    sign() { writeFileSync(join(app.root, app.info), currentVer) },
    verify() {},
    inspect: bytes => ({ version: currentVer, digest: hash(bytes), patched }),
    patch: bytes => { patched = true; return Buffer.from('patched-' + bytes.toString()) }
  }
  // 1) update on a clean upgraded app (no backup present) installs seamlessly
  assert.match(manage(app, 'update', hooks), /已安装.*1\.1\.1/)
  assert.equal(readFileSync(asarPath, 'utf8'), 'patched-original')
  // 2) simulate an in-place StepCode upgrade to clean 1.1.2 while leaving 1.1.1 backup behind
  currentVer = '1.1.2'
  patched = false
  writeFileSync(asarPath, 'original-1.1.2')
  assert.throws(() => manage(app, 'uninstall', hooks), /不一致/)
  assert.match(manage(app, 'update', hooks), /已安装.*1\.1\.2/)
  assert.equal(readFileSync(asarPath, 'utf8'), 'patched-original-1.1.2')
  assert.equal(readFileSync(join(backupDir, 'app.asar'), 'utf8'), 'original-1.1.2')
  // 3) uninstall restores clean 1.1.2
  patched = true
  assert.equal(manage(app, 'uninstall', hooks), '已恢复原版')
  assert.equal(readFileSync(asarPath, 'utf8'), 'original-1.1.2')
  assert.equal(existsSync(backupDir), false)
})

test('preload compiles, includes all assets and excludes PNG text metadata', () => {
  const code = preload()
  new Function(code)
  assert.doesNotMatch(code, /\/\*@include|require\('electron'\)/)
  assert.match(code, /createStepCodeNekoIpc\(import_electron.ipcRenderer/)
  assert.match(code, /type="password"/)
  const assets = JSON.parse(code.match(/const __stepcodeNekoAssets = (.*);/)[1])
  assert.equal(Object.keys(assets.sounds).length,8)
  assert.equal(Object.keys(assets.frames).length,5)
  for (const frame of Object.values(assets.frames)) {
    const png = Buffer.from(frame.split(',')[1],'base64')
    assert.equal(png.readUInt32BE(16),540)
    assert.equal(png.readUInt32BE(20),540)
    for (let i=8; i<png.length; i+=12+png.readUInt32BE(i))
      assert.doesNotMatch(png.toString('ascii',i+4,i+8), /eXIf|zTXt|iTXt|tEXt/)
  }
})

test('failed rollback retains snapshot and blocks another operation', t => {
  const app = fixture(t,'linux')
  let calls = 0
  const hooks = { stopped(){}, patch(){return Buffer.from('next')},
    verify(){ if (++calls > 1) throw Error('simulated error') } }
  const run = () => manage(app,'install',hooks)
  assert.throws(run,/回滚无法确认/)
  const dir = join(app.root,'..','.' + app.root.split(/[\\/]/).at(-1) + '.observer-transaction')
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  assert.equal(readFileSync(join(dir,app.asar),'utf8'),'original')
  assert.throws(run,/未完成的事务/)
})
