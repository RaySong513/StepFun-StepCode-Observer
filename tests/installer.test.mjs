import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { locate, verify } from '../dist/platform.js'
import { manage } from '../dist/installer.js'
import { digest, patch, preload } from '../dist/archive.js'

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
const original = '/Applications/StepCode.app/Contents/Resources/.stepcode-antigravity-observer-backup/app.asar'
test('real 1.1.1 build and bundled assets', {skip:!existsSync(original)}, () => {
  const data = readFileSync(original)
  const result = patch(data)
  assert.notEqual(digest(data),digest(result))
  assert.ok(result.includes('data:image/png;base64,'))
  assert.ok(result.includes('function pollSession()'))
  assert.ok(!result.includes('/*@include'))
})

test('preload compiles, includes all assets and excludes PNG text metadata', () => {
  const code = preload()
  new Function(code)
  assert.doesNotMatch(code, /\/\*@include|require\('electron'\)/)
  assert.match(code, /createStepCodeNekoIpc\(import_electron.ipcRenderer/)
  assert.match(code, /type="password"/)
  const assets = JSON.parse(code.match(/const __stepcodeNekoAssets = (.*);/)[1])
  assert.equal(Object.keys(assets.sounds).length,15)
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
