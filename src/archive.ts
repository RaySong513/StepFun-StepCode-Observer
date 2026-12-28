import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

export const hash = (data: Buffer) => createHash('sha256').update(data).digest('hex')
const asset = (file: string) => readFileSync(new URL('../' + file, import.meta.url))
const source = (file: string) => asset(file).toString().replaceAll('\r\n', '\n')
export const version: string = JSON.parse(source('package.json')).version
const marker = '// ===== STEPCODE_ANTIGRAVITY_OBSERVER_BEGIN ====='
const legacyMarker = '// ===== STEPSEIS_OBSERVER_BEGIN ====='
const semver = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/

export function preload() {
  const frames = Object.fromEntries(['idle','eat','grin','xd','wait'].map(name =>
    [name, 'data:image/png;base64,' + asset(`stepfun/${name}.png`).toString('base64')]))
  const files: string[] = JSON.parse(source('package.json')).files
  const sounds = Object.fromEntries(files.filter(file => file.endsWith('.wav')).map(file =>
    [file.split('/').pop()!.slice(0, -4), asset(file).toString('base64')]))
  const compat = source('payload/compat.inject.cjs')
    .replace('/*__STEPCODE_NEKO_ASSETS__*/', JSON.stringify({ frames, sounds }))
  const hud = source('vendor/preload_hud.js').replace(/\/\*@include ([a-z.]+)\*\//g,
    (_, file) => source('payload/' + file).trimEnd())
  return [marker, compat, hud, marker.replace('BEGIN', 'END'), ''].join('\n')
}

type Entry = { offset: string, size: number, integrity?: {
  algorithm: string, hash: string, blockSize: number, blocks: string[]
} }

// Keep all existing offsets intact. Append replacements to the original archive body.
function parse(data: Buffer) {
  if (data.length < 16) throw Error('ASAR 头损坏')
  const start = data.readUInt32LE(4) + 8
  const end = data.readUInt32LE(12) + 16
  if (data.readUInt32LE() !== 4 || data.readUInt32LE(8) !== start - 12 ||
      start > data.length || end > start) throw Error('ASAR 头损坏')
  const json = data.subarray(16, end)
  const header = JSON.parse(json.toString())
  const pkgEntry = header.files?.['package.json']
  const dist = header.files?.dist?.files
  if (!pkgEntry || !dist?.['main.js'] || !dist?.['preload.cjs']) throw Error('不支持的 StepCode 应用包')
  const read = (entry: Entry) => {
    const pos = start + Number(entry.offset)
    if (!Number.isSafeInteger(pos) || pos < start || !Number.isSafeInteger(entry.size) ||
        entry.size < 0 || pos + entry.size > data.length) throw Error('ASAR 文件范围无效')
    const bytes = data.subarray(pos, pos + entry.size)
    if (entry.integrity && entry.integrity.hash !== hash(bytes)) throw Error('ASAR 文件校验失败')
    return bytes
  }
  const pkg = JSON.parse(read(pkgEntry).toString())
  if (pkg.name !== 'stepcode-desktop' || typeof pkg.version !== 'string' || !semver.test(pkg.version))
    throw Error('不支持的 StepCode 应用包')
  return { header, start, digest: hash(json), version: pkg.version as string, dist, main: read(dist['main.js']), preload: read(dist['preload.cjs']) }
}

export function inspect(data: Buffer) {
  const app = parse(data)
  const patched = [marker, legacyMarker].some(m => app.main.includes(m) || app.preload.includes(m))
  return { version: app.version, digest: app.digest, patched }
}

export const digest = (data: Buffer) => parse(data).digest

export function patch(data: Buffer) {
  const app = parse(data)
  const mainText = app.main.toString()
  const preloadText = app.preload.toString()
  if ([marker, legacyMarker].some(m => mainText.includes(m) || preloadText.includes(m)))
    throw Error('检测到已安装的补丁标记，请先恢复原版或使用 update')
  const anchor = 'function installDesktopIpc(options) {'
  const anchorAt = mainText.indexOf(anchor)
  if (anchorAt < 0 || mainText.lastIndexOf(anchor) !== anchorAt ||
      !/\bfunction\s+trustedWindow\s*\(\s*event\s*,\s*options\s*\)/.test(mainText) ||
      !/\bimport\s*\{[^}]*\bipcMain\b[^}]*\}\s*from\s*["']electron["']/.test(mainText) ||
      !/\b(?:var|const|let)\s+import_electron\s*=\s*require\(\s*["']electron["']\s*\)/.test(preloadText))
    throw Error('当前 StepCode 版本结构不兼容，请更新 stepfun-observer')
  const main = mainText.replace(anchor, () => anchor + '\n' + source('payload/main.inject.js') + '\n')
  const renderer = preloadText.trimEnd() + '\n\n' + preload() + '\n'
  const parts = [data.subarray(app.start)]
  for (const [file, code, type] of [['main.js', main, 'module'], ['preload.cjs', renderer, 'commonjs']]) {
    if (!code.includes(marker) || code.includes('/*@include')) throw Error('挂件组装失败')
    execFileSync(process.execPath, ['--check', '--input-type=' + type], {
      input: code, stdio: ['pipe','ignore','ignore'], timeout: 30000
    })
    const entry: Entry = app.dist[file]
    const bytes = Buffer.from(code)
    entry.offset = String(parts.reduce((sum, part) => sum + part.length, 0))
    entry.size = bytes.length
    const integrity = entry.integrity
    if (integrity) {
      const size = integrity.blockSize
      if (!Number.isSafeInteger(size) || size < 1 || integrity.algorithm !== 'SHA256')
        throw Error('不支持的 ASAR 完整性格式')
      integrity.hash = hash(bytes)
      integrity.blocks = []
      for (let i = 0; i < bytes.length; i += size) integrity.blocks.push(hash(bytes.subarray(i, i + size)))
    }
    parts.push(bytes)
  }
  const json = Buffer.from(JSON.stringify(app.header))
  const head = Buffer.alloc(16 + Math.ceil(json.length / 4) * 4)
  const sizes = [4, head.length - 8, head.length - 12, json.length]
  sizes.forEach((n, i) => head.writeUInt32LE(n, i * 4))
  json.copy(head, 16)
  const result = Buffer.concat([head, ...parts])
  const check = parse(result)
  if (!check.main.equals(parts[1]) || !check.preload.equals(parts[2])) throw Error('ASAR 回读失败')
  return result
}
