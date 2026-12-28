import { execFileSync } from 'node:child_process'
import { readFileSync, lstatSync } from 'node:fs'

const read = path => readFileSync(path, 'utf8')
const pkg = JSON.parse(read('package.json'))
const tracked = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean)
const allowed = new Set(['package.json', 'README.md', 'LICENSE', ...pkg.files])
const sensitive = /(?:^|[/\\])(?:\.env(?:\..*)?|\.npmrc|\.DS_Store|api_key|config\.json|.*observer-(?:backup|transaction))$|\.(?:pem|key|p12|asar|log|zip|tgz)$/i
const secrets = /(?:\/Users\/|\/home\/|[a-z]:\\+Users\\+)[^\s/\\]+|-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:github_pat_|gh[pousr]_|npm_|sk-)[\w-]{20,}|Bearer\s+[A-Za-z0-9._~-]{20,}|(?:api[_-]?key|password|token)["']?\s*[:=]\s*["'][^"'\s]{16,}["']/i
const domains = new Set(['github.com','cdn.jsdelivr.net','www.w3.org','registry.npmjs.org','www.npmjs.com','img.shields.io','github-visitor-counter-tau.vercel.app','example.com','api.example.com','other.example.com'])
for (const path of new Set([...tracked, ...allowed])) {
  if (sensitive.test(path) || !lstatSync(path).isFile()) throw Error('Unexpected file in source or package')
  if (/\.(png|webp|wav)$/.test(path)) {
    const data = readFileSync(path)
    const png = path.endsWith('.png')
    const webp = path.endsWith('.webp')
    if (webp && (data.toString('ascii', 0, 4) !== 'RIFF' || data.toString('ascii', 8, 12) !== 'WEBP' ||
        data.readUInt32LE(4) + 8 !== data.length)) throw Error('Invalid WebP header')
    const chunks = png ? ['IHDR','IDAT','sRGB','IEND'] : webp ? ['VP8X','ALPH','VP8 ','VP8L'] : ['fmt ','data']
    let i = png ? 8 : 12
    while (i < data.length) {
      const size = png ? data.readUInt32BE(i) : data.readUInt32LE(i + 4)
      const pos = png ? i + 4 : i
      const type = data.toString('ascii', pos, pos + 4)
      if (!chunks.includes(type))
        throw Error('Unexpected image or audio metadata')
      i += png ? size + 12 : size + 8 + size % 2
    }
    if (i !== data.length) throw Error('Invalid media length')
    continue
  }
  const text = read(path)
  if (path.endsWith('.svg') && /<(?:script|foreignObject|metadata|image)\b|\b(?:href|on\w+)\s*=|url\(/i.test(text))
    throw Error('Unexpected active content or metadata in SVG')
  if (secrets.test(text)) throw Error('Possible private path or credential. Inspect locally.')
  for (const [url] of text.matchAll(/https?:\/\/[^\s"'<>()`]+/gi)) {
    if (!domains.has(new URL(url).hostname)) throw Error('Unexpected URL host. Inspect locally.')
  }
}

// Catch broken relative image paths and accidental use of full-size artwork.
const images = [...read('README.md').matchAll(/<img\b[^>]*>/g)]
for (const [tag] of images) {
  const url = new URL(tag.match(/src="([^"]+)"/)?.[1] ?? '')
  if (!/alt="[^"]+"/.test(tag)) throw Error('Missing image description')
  if (url.protocol === 'https:' && url.hostname === 'github.com' && url.pathname.endsWith('/badge.svg')) continue
  if (url.protocol === 'https:' && url.hostname === 'img.shields.io') continue
  const file = url.pathname.match(/@[a-f0-9]{40}\/(assets\/readme\/[\w-]+\.(?:webp|svg))$/)?.[1]
  if (url.protocol !== 'https:' || url.hostname !== 'cdn.jsdelivr.net' || !tracked.includes(file))
    throw Error('README images must reference tracked, pinned CDN files')
}

// Check the actual npm file list without logging matching text or credentials.
const [pack] = JSON.parse(execFileSync(process.execPath,
  [process.env.npm_execpath, 'pack', '--ignore-scripts', '--json'], {encoding:'utf8'}))
if (pack.files.length !== allowed.size || pack.files.some(f => !allowed.has(f.path)))
  throw Error('Unexpected package contents')
console.log(`Checked ${tracked.length} tracked files and ${allowed.size} package files · ${pack.filename}`)
