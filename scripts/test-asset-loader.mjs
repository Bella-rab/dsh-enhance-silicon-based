import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import vm from 'node:vm'
import { build } from 'esbuild'
import { normalizeTextAsset, textAssets } from './asset-loader.mjs'

// An SVG whose bytes differ only by CRLF/LF is the same asset. Both the
// checked-in bundle and a Windows checkout must produce the same client.js.
const icon = fileURLToPath(new URL('../packages/settings-silicon-based/icon.svg', import.meta.url))
const client = fileURLToPath(new URL('../packages/settings-silicon-based/client.js', import.meta.url))

// esbuild may emit the data URL as a single-quoted, double-quoted or template
// literal depending on its content, so read the JS literal rather than assuming quotes.
function stringConstant(source, name) {
  const start = source.indexOf(`var ${name} = `)
  assert.notEqual(start, -1, `missing string constant: ${name}`)
  const literal = source.slice(source.indexOf('= ', start) + 2).trimStart()
  const quote = literal[0]
  assert.ok(['\'', '"', '`'].includes(quote), `unexpected literal: ${literal.slice(0, 20)}`)
  let end = 1
  while (end < literal.length) {
    if (literal[end] === '\\') { end += 2; continue }
    if (literal[end] === quote) break
    end += 1
  }
  assert.ok(end < literal.length, `unterminated literal: ${name}`)
  return vm.runInNewContext(`(${literal.slice(0, end + 1)})`)
}

test('文本资源统一为 LF，CRLF 输入不会改变 SVG data URL', () => {
  assert.equal(normalizeTextAsset('a\r\nb\rc\nd'), 'a\nb\nc\nd')
  assert.equal(normalizeTextAsset('a\nb'), 'a\nb')
})

test('SVG 以 data URL 加载时按 LF 归一，CSS 仍以文本加载', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'asset-loader-'))
  try {
    const crlf = join(dir, 'icon.svg')
    const lf = join(dir, 'icon-lf.svg')
    writeFileSync(crlf, '<svg xmlns="http://www.w3.org/2000/svg">\r\n  <path d="M0 0"/>\r\n</svg>\r\n')
    writeFileSync(lf, '<svg xmlns="http://www.w3.org/2000/svg">\n  <path d="M0 0"/>\n</svg>\n')
    const svgEntry = join(dir, 'entry.js')
    writeFileSync(svgEntry, `import a from ${JSON.stringify(crlf)}; import b from ${JSON.stringify(lf)}; export { a, b }`)
    const result = await build({
      entryPoints: [svgEntry], bundle: true, write: false, format: 'esm', plugins: [textAssets],
    })
    const { a, b } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`)
    assert.equal(a, b)
    assert.match(a, /^data:image\/svg\+xml,/)
    assert.doesNotMatch(decodeURIComponent(a), /\r/)
    assert.doesNotMatch(a, /%0D/i)

    const styleEntry = join(dir, 'style.js')
    const style = join(dir, 'style.css')
    writeFileSync(style, 'a{}\r\nb{}\r\n')
    writeFileSync(styleEntry, `import css from ${JSON.stringify(style)}; export default css`)
    const cssResult = await build({
      entryPoints: [styleEntry], bundle: true, write: false, format: 'esm', loader: { '.css': 'text' }, plugins: [textAssets],
    })
    const text = cssResult.outputFiles[0].text
    assert.match(text, /"a\{\}\\nb\{\}\\n"/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('引号、反斜杠和 Unicode 不会被归一破坏，SVG 与 CSS 结果一致', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'asset-loader-escape-'))
  try {
    const svg = join(dir, 'quote.svg')
    writeFileSync(svg, '<svg xmlns="http://www.w3.org/2000/svg">\r\n  <text>it\'s "quoted" \\ 中文</text>\r\n</svg>\r\n')
    const entry = join(dir, 'entry.js')
    writeFileSync(entry, `import value from ${JSON.stringify(svg)}; export { value }`)
    const result = await build({
      entryPoints: [entry], bundle: true, write: false, format: 'esm', loader: { '.svg': 'dataurl' }, plugins: [textAssets],
    })
    const { value } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`)
    const decoded = decodeURIComponent(value.slice('data:image/svg+xml,'.length))
    assert.match(decoded, /it's "quoted" \\ 中文/)
    assert.doesNotMatch(decoded, /\r/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('仓库内嵌图标的构建结果与签入的 client.js 一致', async () => {
  const result = await build({
    entryPoints: [icon], bundle: true, write: false, format: 'iife', globalName: 'icon',
    loader: { '.svg': 'dataurl' }, plugins: [textAssets],
  })
  const generated = result.outputFiles[0].text
  // The checked-in client embeds the same normalized data URL as `icon_default`.
  const checkedIn = readFileSync(client, 'utf8')
  const dataUrl = stringConstant(checkedIn, 'icon_default')
  assert.equal(stringConstant(generated, 'icon_default'), dataUrl)
  assert.doesNotMatch(dataUrl, /%0D/i)
})

