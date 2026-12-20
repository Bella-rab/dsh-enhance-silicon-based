import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { build } from 'esbuild'
import { normalizeTextAsset, textAssets } from './asset-loader.mjs'

// An SVG whose bytes differ only by CRLF/LF is the same asset. Both the
// checked-in bundle and a Windows checkout must produce the same client.js.
const icon = fileURLToPath(new URL('../packages/settings-silicon-based/icon.svg', import.meta.url))
const client = fileURLToPath(new URL('../packages/settings-silicon-based/client.js', import.meta.url))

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
    assert.doesNotMatch(decodeURIComponent(a), /%0D|\r/)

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

test('仓库内嵌图标的构建结果与签入的 client.js 一致', async () => {
  const result = await build({
    entryPoints: [icon], bundle: true, write: false, format: 'iife', globalName: 'icon',
    loader: { '.svg': 'dataurl' }, plugins: [textAssets],
  })
  const generated = result.outputFiles[0].text
  // The checked-in client embeds the same normalized data URL as `icon_default`.
  const checkedIn = readFileSync(client, 'utf8')
  const match = /var icon_default = '([^']+)'/.exec(checkedIn)
  assert.ok(match, 'settings client should embed the SVG data URL')
  const dataUrl = match[1].replace(/\\u([\da-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
  assert.ok(generated.includes(dataUrl), 'generated data URL differs from the checked-in bundle')
  assert.doesNotMatch(dataUrl, /%0D/)
})
