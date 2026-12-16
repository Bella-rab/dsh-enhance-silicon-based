/**
 * Checks the bundle's plugin icons.
 *
 * The icons are hand-authored vector art (assets/icon.svg, copied to each
 * plugin directory), so there is nothing to build. What still needs guarding is
 * the contract DSH reads them through — dsh-app-boot's package-meta.ts:
 *
 *   - each `./icon` export resolves to a file inside this package;
 *   - the extension is one DSH accepts (svg, png, jpeg, webp);
 *   - the file is a regular file of at most 256 KiB;
 *   - an SVG is self-contained (no scripts, no external references), because
 *     DSH inlines it as a base64 data URL and the page renders it as an <img>.
 *
 * Run: node scripts/build-icon.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const MAX_ICON_BYTES = 256 * 1024
const ICON_EXTENSIONS = new Set(['.svg', '.png', '.jpg', '.jpeg', '.webp'])

/**
 * Resolve a package export subpath the way Node's `exports` glob does.
 * @param {Record<string, string>} exportsMap - the package's `exports` field.
 * @param {string} specifier - the subpath to resolve, such as `./plugins/x/icon`.
 * @returns {string | undefined} the mapped target, or undefined when no pattern matches.
 */
function resolveSubpath(exportsMap, specifier) {
  if (Object.hasOwn(exportsMap, specifier) && !specifier.includes('*')) return exportsMap[specifier]
  let best
  for (const [key, value] of Object.entries(exportsMap)) {
    const star = key.indexOf('*')
    if (star === -1) continue
    const prefix = key.slice(0, star)
    const suffix = key.slice(star + 1)
    if (!specifier.startsWith(prefix) || !specifier.endsWith(suffix)) continue
    if (specifier.length < prefix.length + suffix.length) continue
    // Node's PATTERN_KEY_COMPARE: the longer base prefix wins, then the longer key.
    const candidate = { prefix: prefix.length, key: key.length, match: specifier.slice(prefix.length, specifier.length - suffix.length), value }
    if (best === undefined || candidate.prefix > best.prefix || (candidate.prefix === best.prefix && candidate.key > best.key)) best = candidate
  }
  return best === undefined ? undefined : best.value.replace('*', best.match)
}

const failures = []
const fail = (message) => { failures.push(message) }

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
const exportsMap = manifest.exports ?? {}
const iconKeys = Object.keys(exportsMap).filter((key) => key === './icon' || key.endsWith('/icon'))

if (iconKeys.length === 0) fail('package.json declares no icon export')

/**
 * Expand one icon export key into the concrete subpaths DSH asks for: a bare
 * `./icon`, or one `./plugins/<name>/icon` per plugin directory the key's
 * pattern covers. A pattern is never itself a file path.
 * @param {string} key - an `exports` key ending in `/icon`.
 * @returns {string[]} the specifiers to verify.
 */
function expandIconKey(key) {
  const star = key.indexOf('*')
  if (star === -1) return [key]
  const prefix = key.slice(0, star)
  const suffix = key.slice(star + 1)
  if (prefix !== './plugins/' || suffix !== '/icon') return [key]
  const pluginsDir = path.join(ROOT, 'plugins')
  if (!fs.existsSync(pluginsDir)) return []
  return fs.readdirSync(pluginsDir)
    .filter((name) => fs.statSync(path.join(pluginsDir, name)).isDirectory())
    .map((name) => `./plugins/${name}/icon`)
}

const iconSpecifiers = iconKeys.flatMap(expandIconKey)
if (iconSpecifiers.length === 0) fail('no plugin directory provides an icon')

for (const specifier of iconSpecifiers) {
  const target = resolveSubpath(exportsMap, specifier)
  if (target === undefined) { fail(`${specifier}: no export pattern matches`); continue }
  const file = path.resolve(ROOT, target)
  if (!file.startsWith(ROOT + path.sep)) { fail(`${specifier}: ${target} escapes the package`); continue }
  if (!fs.existsSync(file)) { fail(`${specifier}: ${target} does not exist`); continue }
  const stat = fs.statSync(file)
  if (!stat.isFile()) { fail(`${specifier}: ${target} is not a regular file`); continue }
  if (stat.size > MAX_ICON_BYTES) { fail(`${specifier}: ${target} is ${stat.size} bytes, over the 256 KiB limit`); continue }
  const extension = path.extname(file).toLowerCase()
  if (!ICON_EXTENSIONS.has(extension)) { fail(`${specifier}: ${target} is ${extension}, not SVG/PNG/JPEG/WebP`); continue }

  if (extension === '.svg') {
    const svg = fs.readFileSync(file, 'utf8')
    if (!/viewBox="[^"]+"/.test(svg)) fail(`${specifier}: ${target} has no viewBox`)
    if (/<script\b/i.test(svg)) fail(`${specifier}: ${target} contains a <script>`)
    const external = [...svg.matchAll(/\shref="([^"]*)"/g)].map((match) => match[1]).filter((href) => href !== '' && !href.startsWith('#'))
    if (external.length > 0) fail(`${specifier}: ${target} references external resources: ${external.slice(0, 3).join(', ')}`)
  }
  console.log(`${specifier.padEnd(32)} ${target.padEnd(34)} ${stat.size} bytes`)
}

if (failures.length > 0) {
  console.error('')
  for (const message of failures) console.error(`  - ${message}`)
  process.exit(1)
}
console.log(`\n${iconSpecifiers.length} icon export(s) OK`)
