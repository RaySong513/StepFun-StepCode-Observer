import { chmodSync, copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync,
  readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { hash, patch, version } from './archive.js'
import { type App, sign, stopped, verify } from './platform.js'

const metadata = 'metadata.json'
const remove = (path: string) => rmSync(path, { recursive: true, force: true })
const backupName = (file: string) => file.endsWith('/CodeResources') ? '_CodeSignature/CodeResources' : basename(file)
function copy(from: string, to: string) {
  mkdirSync(dirname(to), { recursive: true })
  copyFileSync(from, to)
  chmodSync(to, lstatSync(from).mode & 0o777)
}

export function manage(app: App, action: string, hooks = { verify, stopped, sign, patch }) {
  if (!['install','update','uninstall','doctor'].includes(action)) throw Error('未知操作')
  const { root, backup, asar, files, mac } = app
  const live = (name: string) => join(root, name)
  const saved = (name: string) => join(root, backup, backupName(name))
  const installed = existsSync(live(backup))
  const uninstall = action === 'uninstall'
  const doctor = action === 'doctor'
  const temp = join(dirname(root), '.' + basename(root) + '.observer-transaction')
  if (lstatSync(live(backup), { throwIfNoEntry: false })?.isSymbolicLink()) throw Error('备份路径异常')
  if (existsSync(temp)) throw Error('检测到未完成的事务，请保留同级 .observer-transaction 目录并检查备份')
  if (!doctor) hooks.stopped(app)
  hooks.verify(app)
  const fingerprint = hash(readFileSync(live(asar)))
  const original = installed ? saved : live
  if (installed) {
    const allowed = new Set([...files.map(backupName), metadata])
    if (mac) allowed.add('_CodeSignature')
    if (readdirSync(live(backup), {recursive:true, encoding:'utf8'}).some(name =>
      !allowed.has(name.replaceAll('\\','/')))) throw Error('备份内存在未知文件，拒绝覆盖')
    for (const name of [...files, metadata]) {
      const p = saved(name)
      if (!lstatSync(p).isFile() || realpathSync(p) !== p || lstatSync(p).nlink !== 1) throw Error('备份路径异常')
    }
  }
  const meta = installed ? JSON.parse(readFileSync(saved(metadata), 'utf8')) : {}
  if (installed && (meta.stepcode_version !== '1.1.1' || meta.asar_sha256 !== fingerprint))
    throw Error('当前应用与安装记录不一致，拒绝覆盖')
  const keys = ['original_asar_sha256','original_info_sha256','original_executable_sha256','original_seal_sha256']
  const hashes = files.map(file => hash(readFileSync(original(file))))
  if (installed && hashes.some((value, i) => value !== meta[keys[i]] &&
      !(i === 3 && meta.patch_version === '0.3.2' && !meta[keys[i]]))) throw Error('原版备份校验失败')
  if (uninstall && !installed) return '未检测到安装记录'
  if (action === 'install' && installed) throw Error('已有安装记录，请使用 update')
  if (action === 'update' && !installed) throw Error('尚未安装，请使用 install')
  const bytes = readFileSync(original(asar))
  const target = uninstall ? bytes : hooks.patch(bytes)
  const expected = hash(target)
  if (doctor) return `StepCode 1.1.1 · ${installed ? meta.patch_version : '未安装'} · 检查通过`
  if (!uninstall && installed && expected === fingerprint && meta.patch_version === version) return '已是当前版本'

  // This exclusive directory is both the lock and the pre-operation snapshot.
  mkdirSync(temp, { mode: 0o700 })
  const snapshot = (file: string) => join(temp, file)
  const moved = snapshot('previous-backup')
  let keep = false
  let created = false
  try {
    for (const file of files) copy(live(file), snapshot(file))
    if (installed) copy(saved(metadata), snapshot(metadata))
    hooks.stopped(app)
    if (hash(readFileSync(snapshot(asar))) !== fingerprint || hash(readFileSync(live(asar))) !== fingerprint ||
        existsSync(live(backup)) !== installed)
      throw Error('应用已变更，请重试')
    try {
      if (uninstall) {
        for (const file of files) copy(saved(file), live(file))
        // v0.3.2 stored private copies without their original file modes.
        if (mac && meta.legacy_modes !== false) {
          chmodSync(live(app.exe), 0o755)
          chmodSync(live(asar), 0o644)
          chmodSync(live(app.info), 0o644)
        }
        renameSync(live(backup), moved)
      } else {
        if (!installed) {
          mkdirSync(live(backup), { mode: 0o700 })
          created = true
          for (const file of files) copy(snapshot(file), saved(file))
        }
        const record = {
          legacy_modes: installed && meta.legacy_modes !== false,
          patch_version: version, stepcode_version: '1.1.1', asar_sha256: expected,
          ...Object.fromEntries(hashes.map((value, i) => [keys[i], value])) }
        writeFileSync(saved(metadata), JSON.stringify(record), { mode: 0o600 })
        const staged = snapshot('next.asar')
        writeFileSync(staged, target, { mode: lstatSync(live(asar)).mode & 0o777 })
        renameSync(staged, live(asar))
        if (mac) hooks.sign(app, temp, target)
      }
      if (hash(readFileSync(live(asar))) !== expected) throw Error('写入校验失败')
      hooks.verify(app)
    } catch (error) {
      try {
        if (existsSync(moved)) renameSync(moved, live(backup))
        if (created) remove(live(backup))
        if (installed) copy(snapshot(metadata), saved(metadata))
        for (const file of files) copy(snapshot(file), live(file))
        hooks.verify(app)
        if (hash(readFileSync(live(asar))) !== fingerprint) throw Error()
      } catch {
        keep = true
        throw Error('回滚无法确认，请保留应用同级的 .observer-transaction 快照')
      }
      throw Error('操作失败，已回滚到操作前状态', { cause: error })
    }
    return uninstall ? '已恢复原版' : `已安装 StepFun Observer ${version}`
  } finally {
    if (!keep) {
      try { remove(temp) }
      catch { console.warn('请检查应用同级的 .observer-transaction 残留目录') }
    }
  }
}
