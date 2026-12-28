import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync, realpathSync, lstatSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { digest, inspect } from './archive.js'

export function locate(path?: string, os = process.platform) {
  const home = homedir()
  const candidates: (string | undefined)[] = {
    darwin: ['/Applications/StepCode.app', join(home, 'Applications/StepCode.app')],
    win32: [process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs/StepCode'),
      process.env.ProgramFiles && join(process.env.ProgramFiles, 'StepCode')],
    linux: ['/opt/StepCode', '/opt/stepcode', '/usr/lib/stepcode', join(home, '.local/opt/StepCode')]
  }[os as 'darwin'|'linux'|'win32']
  if (!candidates) throw Error('不支持的系统')
  const mac = os === 'darwin'
  const win = os === 'win32'
  const resources = mac ? 'Contents/Resources' : 'resources'
  const roots = path ? [resolve(path)] : candidates.filter((p): p is string =>
    !!p && existsSync(join(p, resources, 'app.asar')))
  if (roots.length !== 1) throw Error('无法唯一定位 StepCode，请使用 --app 指定应用目录')
  const root = realpathSync(roots[0])
  const exe = mac ? 'Contents/MacOS/StepCode' : win ? 'StepCode.exe' :
    existsSync(join(root, 'stepcode')) ? 'stepcode' : 'StepCode'
  const asar = resources + '/app.asar'
  const backup = resources + '/.stepcode-antigravity-observer-backup'
  const info = 'Contents/Info.plist'
  const seal = 'Contents/_CodeSignature/CodeResources'
  const files = mac ? [asar, info, exe, seal] : [asar]
  for (const file of new Set([...files, exe])) {
    const p = join(root, file)
    if (!lstatSync(p).isFile() || realpathSync(p) !== p || lstatSync(p).nlink !== 1) throw Error('应用文件路径异常')
  }
  return { root, mac, win, files, asar, backup, info, exe, seal }
}
export type App = ReturnType<typeof locate>

export function stopped(app: App) {
  if (app.win) {
    const list = execFileSync(join(process.env.SystemRoot!, 'System32/tasklist.exe'),
      ['/FO','CSV','/NH'], { encoding: 'utf8' })
    if (!/^"StepCode\.exe",/im.test(list)) return
  } else {
    const { status } = spawnSync('/usr/bin/pgrep', ['-ix', 'StepCode'])
    if (status === 1) return
    if (status !== 0) throw Error('无法检测 StepCode 进程')
  }
  throw Error('请先完全退出 StepCode')
}

const run = (bin: string, ...args: string[]) =>
  execFileSync(bin, args, { stdio: ['ignore','pipe','pipe'], timeout: 180000 })
const key = ':ElectronAsarIntegrity:Resources/app.asar:hash'
const buddy = '/usr/libexec/PlistBuddy'

export function verify(app: App) {
  const { root, info, asar, exe } = app
  if (app.mac) {
    const plist = join(root, info)
    const asarInfo = inspect(readFileSync(join(root, asar)))
    if (run(buddy, '-c', 'Print :CFBundleShortVersionString', plist).toString().trim() !== asarInfo.version ||
        run(buddy, '-c', 'Print ' + key, plist).toString().trim() !== asarInfo.digest)
      throw Error('macOS 版本或 ASAR 完整性检查失败')
    try { run('/usr/bin/codesign', '--verify', '--deep', '--strict', root) }
    catch { throw Error('应用签名无效，请先恢复受信任的原版 StepCode') }
  } else if (app.win) {
    // Only support Electron builds with embedded ASAR enforcement explicitly off.
    const pe = readFileSync(join(root, exe))
    const sentinel = 'dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX'
    const index = pe.indexOf(sentinel)
    const wire = index + sentinel.length
    if (index < 0 || pe.lastIndexOf(sentinel) !== index || pe[wire] !== 1 ||
        pe[wire + 1] < 5 || pe[wire + 6] !== 48)
      throw Error('无法确认 Windows ASAR 兼容性，已停止。不会修改 EXE 或完整性策略')
  }
}

export function sign(app: App, temp: string, bytes: Buffer) {
  const entitlements = join(temp, 'entitlements.plist')
  const data = run('/usr/bin/codesign', '-d', '--entitlements', ':-', app.root)
  if (!data.length) throw Error('无法读取应用权限')
  writeFileSync(entitlements, data, { mode: 0o600 })
  run(buddy, '-c', 'Set ' + key + ' ' + digest(bytes), join(app.root, app.info))
  run('/usr/bin/codesign', '--force', '--sign', '-', '--entitlements', entitlements, app.root)
}
