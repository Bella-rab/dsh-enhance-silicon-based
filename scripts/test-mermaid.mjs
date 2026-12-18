import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildSync } from 'esbuild'
import { fileURLToPath } from 'node:url'
import { Worker } from 'node:worker_threads'
import { once } from 'node:events'
import vm from 'node:vm'

// Exercise the real browser-targeted Mermaid bundle on a worker thread, with
// just the message transport adapted to Node. No browser, network or font files.
const bundle = buildSync({
  entryPoints: [fileURLToPath(new URL('../packages/mermaid-silicon-based/src/diagram.worker.js', import.meta.url))],
  bundle: true, minify: true, write: false, platform: 'browser',
}).outputFiles[0].text

function engine(t) {
  const worker = new Worker(`
    const { parentPort } = require('node:worker_threads')
    globalThis.self = { postMessage: data => parentPort.postMessage(data) }
    ;${bundle}
    parentPort.on('message', data => self.onmessage({data}))
  `, { eval: true })
  t.after(() => worker.terminate())
  let n = 0
  return async (code, dark = false) => {
    worker.postMessage({ id: `smm-${++n}`, code, dark })
    const [result] = await once(worker, 'message')
    return result
  }
}

test('离线渲染多种图表和中文，顺序切换主题且每张图有独立 ID', { timeout: 15000 }, async t => {
  const render = engine(t)
  const flow = 'flowchart LR\n A[请求] --> B{校验通过？}\n B -->|是| C[执行]\n B -->|否| D[返回错误]'
  const light = await render(flow)
  const dark = await render(flow, true)
  assert.match(light.svg, /id="smm-1"/)
  assert.match(dark.svg, /id="smm-2"/)
  assert.match(dark.svg, /校验通过？/)
  assert.notEqual(light.svg.replaceAll('smm-1', 'smm-2'), dark.svg)
  assert.equal((await render(flow)).svg.replaceAll('smm-3', 'smm-1'), light.svg)
  const directive = await render(`%%{init: {"theme":"default"}}%%\n${flow}`, true)
  assert.equal(directive.svg.replaceAll('smm-4', 'smm-2'), dark.svg)
  for (const code of [
    'sequenceDiagram\n Alice->>Bob: 你好', 'pie\n "中文": 20', 'classDiagram\n Animal <|-- Dog',
    'stateDiagram-v2\n [*] --> Start', 'erDiagram\n CUSTOMER ||--o{ ORDER : places',
    'mindmap\n  root\n    A\n    B', 'gantt\n title Project\n section Work\n Task :2026-01-01, 5d',
    'gitGraph\n commit\n commit', 'timeline\n 2026 : Start', 'journey\n section Home\n Run: 5: Me',
    'sankey-beta\n\nA,B,10', 'xychart-beta\n bar [1,2,3]', 'architecture-beta\n service api(server)[API]',
  ]) {
    const result = await render(code)
    assert.ok(result.width > 0 && result.height > 0, `${code} ${result.detail}`)
    assert.match(result.svg, /^<svg .*viewBox=/)
    assert.doesNotMatch(result.svg, /<(script|foreignObject|iframe|image)\b/i)
  }
})

test('两种主题的画布、细描边和分组配色生效，同时保留手写样式', { timeout: 15000 }, async t => {
  const render = engine(t)
  for (const dark of [false, true]) {
    const flow = await render('flowchart LR\nA(输入) --> B[异常]\nstyle B fill:#fff900,stroke:#ba0505', dark)
    assert.equal(flow.background, dark ? '#1b1b1c' : '#f9fafb')
    assert.match(flow.svg, /stroke-width="1\.25"/)
    assert.match(flow.svg, /rx="8"/)
    assert.doesNotMatch(flow.svg, /drop-shadow/)
    assert.match(flow.svg, /fill="#fff900" stroke="#ba0505"/)
    const sequence = await render('sequenceDiagram\n Alice->>Bob: 信号', dark)
    for (const accent of dark ? ['#7aaaff', '#5ac8b0'] : ['#537fcf', '#348e80']) {
      assert.ok(sequence.svg.includes(accent))
    }
  }
})

test('图表中文兼容仅补齐出错的标签，保留原生名称、标题和关系', { timeout: 15000 }, async t => {
  const render = engine(t)
  const xy = 'xychart-beta\n title "各地销量"\n x-axis [华北, "A, B", 东南, West]\n bar [2, 4, 6, 8]'
  const chart = await render(xy)
  assert.match(chart.svg, />华北</)
  assert.match(chart.svg, />东南</)
  assert.match(chart.svg, />A, B</)
  // The repaired chart must lay out exactly like its native quoted equivalent.
  const quoted = await render(xy.replace('华北', '"华北"').replace('东南', '"东南"'))
  assert.equal(chart.svg.replaceAll('smm-1', 'smm-2'), quoted.svg)

  const requirement = await render(`requirementDiagram
    functionalRequirement 容量限制 {
      id: 5
      text: 每组最多 8 人
      risk: low
      verifymethod: inspection
    }
    element "档案" {
      type: ui
    }
    "档案" - satisfies -> 容量限制`)
  assert.match(requirement.svg, />容量限制</)
  assert.match(requirement.svg, /每组最多 8 人/)
  assert.match(requirement.svg, />档案</)
  assert.match(requirement.svg, /satisfies/)

  const radar = await render(`radar-beta
    title 区域指标
    axis 速度, 成本, smm0["质量"]
    curve 本期{2,3,1}
    curve prior["上期"]{3,1,2}
    max 5`, true)
  for (const name of ['区域指标', '速度', '成本', '质量', '本期', '上期']) {
    assert.ok(radar.svg?.includes(`>${name}<`), `${name} ${radar.detail ?? ''}`)
  }
  assert.match(radar.svg, /data-id="axis:smm0"/)
})

test('桑基图按中文节点合并流量，支持混排和 CSV 引号，映射仅在当前图生效', { timeout: 15000 }, async t => {
  const render = engine(t)
  const chart = await render(`---
title: 流向
---
sankey-beta
"部门,甲",仓库,30
分部B,仓库,15
仓库,[smm0]出口,45`)
  assert.match(chart.svg, />流向</)
  assert.match(chart.svg, />部门,甲 30</)
  assert.match(chart.svg, />分部B 15</)
  assert.match(chart.svg, />仓库 45</)
  assert.match(chart.svg, />\[smm0\]出口 45</)
  assert.match(chart.svg, /data-id="link:仓库-&gt;\[smm0\]出口"/)
  assert.equal(chart.svg.match(/class="node"/g).length, 4)
  const plain = await render('sankey\n[smm1],B,1')
  assert.match(plain.svg, />\[smm1\] 1</)
  assert.doesNotMatch(plain.svg, /部门|仓库/)
  const fresh = await render('sankey\n原料,成品,5', true)
  assert.match(fresh.svg, />原料 5</)
  assert.match(fresh.svg, />成品 5</)
})

test('中文兼容保留原始错误位置、循环检查、资源限制和安全输出', { timeout: 15000 }, async t => {
  const render = engine(t)
  const syntax = await render('xychart-beta\n x-axis [红, 蓝]\n bar [1,')
  assert.equal(syntax.error, 'invalid')
  assert.match(syntax.detail, /line 2.*红/)
  assert.match(syntax.detail, /x-axis \[红, 蓝\]/)
  const cycle = await render('sankey\n北,南,1\n南,北,1')
  assert.equal(cycle.error, 'invalid')
  assert.match(cycle.detail, /北,南,1/)
  assert.equal((await render('sankey\n甲,乙,1,2')).error, 'invalid')
  const many = Array.from({ length: 501 }, (_, i) => `物料${i},仓库,2`).join('\n')
  assert.equal((await render('sankey\n' + many)).error, 'limit')
  const safe = await render('sankey\n"标签<script>文字</script>",终点,3')
  assert.match(safe.svg, />终点 3</)
  assert.doesNotMatch(safe.svg, /<(?:script|image|foreignObject)\b|(?:href|onclick)=/i)
})

test('语法错误与超限只影响当前图表，图中指令无法解除资源限制', { timeout: 15000 }, async t => {
  const render = engine(t)
  const error = await render('graph LR\n A --> B[')
  assert.equal(error.error, 'invalid')
  assert.match(error.detail, /line 2/)
  assert.equal((await render('graph LR\n' + 'A'.repeat(50001))).error, 'limit')
  const nodes = Array.from({ length: 510 }, (_, i) => `A${i}`).join(' --> ')
  assert.equal((await render(`%%{init: {"limits":{"maxNodes":800}}}%%\ngraph LR\n${nodes}`)).error, 'limit')
  const next = await render('flowchart TD\nA --> B\nclick A "https://example.com"')
  assert.match(next.svg, /^<svg /)
  assert.doesNotMatch(next.svg, /(?:href=|onclick=|<script\b)/i)
})

test('队列串行绘制，取消、卸载和超时时清理线程，下一次可重新绘制', async () => {
  const source = buildSync({
    entryPoints: [fileURLToPath(new URL('../packages/mermaid-silicon-based/src/renderer.js', import.meta.url))],
    bundle: true, external: ['./diagram.worker.js'], write: false, format: 'iife', globalName: 'renderer',
  }).outputFiles[0].text
  const posts = [], timers = new Map()
  let active, terminated = 0
  const { draw, disposeRenderer } = vm.runInNewContext(`${source}\nrenderer`, {
    require: () => 'unused worker source', Blob, URL,
    Worker: class {
      postMessage({ code }) { posts.push(code); active = this }
      terminate() { terminated++ }
    },
    setTimeout(fn, ms) { timers.set(ms, fn); return ms },
    clearTimeout(ms) { timers.delete(ms) },
  })
  const c = new AbortController()
  const enqueue = code => draw(code, false, new AbortController().signal)
  const first = draw('first', false, c.signal)
  const next = enqueue('next')
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(posts, ['first'])
  c.abort()
  assert.equal(await first, null)
  await new Promise(resolve => setImmediate(resolve))
  timers.get(10000)()
  assert.equal((await next).error, 'timeout')
  const running = enqueue('running'), stale = enqueue('stale')
  await new Promise(resolve => setImmediate(resolve))
  disposeRenderer()
  assert.equal(await running, null)
  assert.equal(await stale, undefined)
  const last = enqueue('last')
  await new Promise(resolve => setImmediate(resolve))
  active.onmessage({ data: { svg: 'ok' } })
  assert.equal((await last).svg, 'ok')
  disposeRenderer()
  assert.equal(timers.size, 0)
  assert.equal(terminated, 4)
  assert.deepEqual(posts, ['first', 'next', 'running', 'last'])
})
