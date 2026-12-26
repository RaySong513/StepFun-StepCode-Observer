import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

export const hash = (data: Buffer) => createHash('sha256').update(data).digest('hex')
const asset = (file: string) => readFileSync(new URL('../' + file, import.meta.url))
const source = (file: string) => asset(file).toString().replaceAll('\r\n', '\n')
export const version: string = JSON.parse(source('package.json')).version
const marker = '// ===== STEPCODE_ANTIGRAVITY_OBSERVER_BEGIN ====='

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
  const start = data.readUInt32LE(4) + 8
  const end = data.readUInt32LE(12) + 16
  if (data.readUInt32LE() !== 4 || data.readUInt32LE(8) !== start - 12 ||
      start > data.length || end > start) throw Error('ASAR 头损坏')
  const json = data.subarray(16, end)
  const header = JSON.parse(json.toString())
  const read = (entry: Entry) => {
    const pos = start + Number(entry.offset)
    if (!Number.isSafeInteger(pos) || pos < start || !Number.isSafeInteger(entry.size) ||
        entry.size < 0 || pos + entry.size > data.length) throw Error('ASAR 文件范围无效')
    const bytes = data.subarray(pos, pos + entry.size)
    if (entry.integrity && entry.integrity.hash !== hash(bytes)) throw Error('ASAR 文件校验失败')
    return bytes
  }
  if (JSON.parse(read(header.files['package.json']).toString()).version !== '1.1.1')
    throw Error('仅支持 StepCode 1.1.1')
  const dist = header.files.dist.files
  return { header, start, digest: hash(json), dist, main: read(dist['main.js']), preload: read(dist['preload.cjs']) }
}

export const digest = (data: Buffer) => parse(data).digest
export function patch(data: Buffer) {
  const app = parse(data)
  if (hash(app.main) !== '9f1f008066282c48a6634adbfefa25466f6f79e370148f64feb8ae815440ee69' ||
      hash(app.preload) !== 'd7d34bc9aa19c656825aa9ae0d4421b519e0bdc2d9b35d3e3b6e51fd15437ea5')
    throw Error('脚本哈希不匹配，请检查构建版本或旧补丁')
  const anchor = 'function installDesktopIpc(options) {'
  const main = app.main.toString().replace(anchor, () => anchor + '\n' + source('payload/main.inject.js') + '\n')
  const renderer = app.preload.toString().trimEnd() + '\n\n' + preload() + '\n'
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
