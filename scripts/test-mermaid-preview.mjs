import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { buildSync } from 'esbuild'
import { download, pngSize } from '../packages/mermaid-silicon-based/src/export.js'
import { createDiagramStore, estimateSize } from '../packages/mermaid-silicon-based/src/diagram-store.js'

// Load only the preview module in memory, with the same CSS loader as the client.
const { outputFiles } = buildSync({
  entryPoints: [fileURLToPath(new URL('../packages/mermaid-silicon-based/src/preview.js', import.meta.url))],
  bundle: true, write: false, format: 'iife', globalName: 'preview', external: ['react'], loader: { '.css': 'text' },
})
const { moveView } = vm.runInNewContext(outputFiles[0].text + '\npreview', { require: () => ({}) })
const image = { width: 800, height: 400 }
const box = { width: 400, height: 300 }
const initial = { scale: 1, x: 0, y: 0 }

test('首次绘制按图表默认尺寸预留画布，内容高度估算有界', () => {
  assert.deepEqual(estimateSize('%% comment\r\n  radar-beta\r\n axis a,b,c'), { width: 700, height: 700 })
  assert.deepEqual(estimateSize('xychart-beta\n bar [1]'), { width: 700, height: 500 })
  assert.deepEqual(estimateSize('quadrantChart'), { width: 500, height: 500 })
  assert.deepEqual(estimateSize('sankey\nA,B,3'), { width: 600, height: 400 })
  assert.ok(estimateSize('sequenceDiagram' + '\na->>b:hi'.repeat(24)).height > 760)
  assert.equal(estimateSize('flowchart TD' + '\n'.repeat(50000)).height, 960)
})

test('长图从顶部或左侧开始阅读，可一键适应宽度或查看全图', () => {
  const tall = { width: 500, height: 3000 }
  const opened = moveView(initial, tall, box, { scale: 'open' })
  assert.deepEqual({ ...opened }, { scale: 0.8, x: 0, y: 1050 })
  const wide = { width: 3200, height: 200 }
  assert.deepEqual({ ...moveView(initial, wide, box, { scale: 'open' }) }, { scale: 0.75, x: 1000, y: 0 })
  assert.deepEqual({ ...moveView(initial, wide, box, { scale: 'width' }) }, { scale: 0.125, x: 0, y: 0 })
  assert.deepEqual({ ...moveView(opened, tall, box, { scale: 'fit' }) }, { scale: 0.1, x: 0, y: 0 })
  assert.deepEqual(moveView(initial, image, box, { scale: 'open' }), moveView(initial, image, box, { scale: 'fit' }))
})

test('同一回复的 22 张图提前绘制，结果整批可见，重复图和重新进入直接复用', async t => {
  const requests = [], published = [], revoked = []
  t.mock.method(URL, 'revokeObjectURL', url => revoked.push(url))
  const store = createDiagramStore((code, dark, signal) => new Promise(resolve => requests.push({ code, dark, signal, resolve })))
  const codes = Array.from({ length: 22 }, (_, index) => `pie\n "组" : ${index + 1}`)
  const count = () => codes.filter(code => store.getSnapshot(code, false)).length
  const dispose = codes.map(code => store.subscribe(code, false, () => published.push(count())))
  const repeat = store.subscribe(codes[0], false, () => {})
  assert.equal(requests.length, 22)
  repeat()
  assert.equal(requests[0].signal.aborted, false)
  for (const [i, request] of requests.entries()) {
    assert.equal(count(), 0)
    request.resolve({ image: { src: `blob:${i}`, svg: '<svg/>', width: 800, height: 400 + i } })
    await Promise.resolve()
  }
  assert.deepEqual(published, Array(22).fill(22))
  const previous = store.getSnapshot(codes[0], false)
  dispose.forEach(stop => stop())
  assert.equal(store.getSnapshot(codes[0], false), previous)
  assert.equal(store.getSnapshot(codes[0], true), null)
  const stop = store.subscribe(codes[0], false, () => {})
  assert.equal(requests.length, 22)
  assert.deepEqual(revoked, [])
  store.dispose()
  stop()
  assert.equal(store.getSnapshot(codes[0], false), null)
  assert.equal(new Set(revoked).size, 22)
  assert.equal(revoked.length, 22)
})

test('慢图不会挡住已完成的图，取消最后一个订阅时丢弃迟到结果，错误可重试', async t => {
  const requests = [], published = [], revoked = []
  t.mock.method(URL, 'revokeObjectURL', url => revoked.push(url))
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const store = createDiagramStore((code, dark, signal) => new Promise(resolve => requests.push({ signal, resolve })))
  const stopFirst = store.subscribe('first', false, () => published.push('first'))
  const stopSlow = store.subscribe('slow', false, () => published.push('slow'))
  requests[0].resolve({ error: 'timeout' })
  await Promise.resolve()
  assert.deepEqual(published, [])
  t.mock.timers.tick(200)
  assert.deepEqual(published, ['first'])
  stopSlow()
  assert.ok(requests[1].signal.aborted)
  requests[1].resolve({ image: { src: 'blob:late', svg: '<svg/>' } })
  await Promise.resolve()
  assert.deepEqual(revoked, ['blob:late'])
  assert.equal(store.getSnapshot('slow', false), null)
  assert.equal(store.getSnapshot('first', false).error, 'timeout')
  stopFirst()
  store.subscribe('first', false, () => {})
  assert.equal(requests.length, 3)
  store.dispose()
  assert.ok(requests[2].signal.aborted)
})

test('限制历史缓存数量和 SVG 体积，正在展示的图不被回收', async t => {
  const revoked = []
  t.mock.method(URL, 'revokeObjectURL', url => revoked.push(url))
  const store = createDiagramStore(code => ({ image: { src: code, svg: code.startsWith('large') ? 'x'.repeat(1_500_000) : '<svg/>' } }))
  store.subscribe('pinned', true, () => {})
  for (let i = 0; i < 65; i++) {
    const stop = store.subscribe(`item${i}`, false, () => {})
    await Promise.resolve()
    stop()
  }
  assert.deepEqual(revoked, ['item0'])
  for (let i = 0; i < 3; i++) {
    const stop = store.subscribe(`large${i}`, false, () => {})
    await Promise.resolve()
    stop()
  }
  assert.equal(revoked.at(-1), 'large0')
  assert.ok(store.getSnapshot('pinned', true))
  assert.ok(!revoked.includes('pinned'))
  store.dispose()
  assert.equal(revoked.length, 69)
})

test('适应窗口和实际大小会重新居中，超宽图可缩放至 10% 以下', () => {
  const view = moveView({ scale: 2, x: 20, y: 30 }, image, box, { scale: 'fit' })
  assert.deepEqual({ ...view }, { scale: 0.5, x: 0, y: 0 })
  assert.deepEqual({ ...moveView(view, image, box, { scale: 1 }) }, initial)
  assert.equal(moveView(initial, { width: 8000, height: 500 }, box, { scale: 'fit' }).scale, 0.05)
})

test('滚轮保留光标锚点，拖动受图像边界限制', () => {
  const zoomed = moveView(initial, image, box, { factor: 2, x: 100, y: -40 })
  assert.deepEqual({ ...zoomed }, { scale: 2, x: -100, y: 40 })
  assert.deepEqual({ ...moveView(zoomed, image, box, { dx: 5000, dy: -5000 }) }, { scale: 2, x: 800, y: -400 })
  assert.equal(moveView(initial, image, box, { factor: 100 }).scale, 8)
  assert.deepEqual({ ...moveView(initial, image, box, { factor: 0.01, dx: -100 }) }, { scale: 0.1, x: -100, y: 0 })
})

test('适应窗口后无需先放大即可双向平移，重新适应时复位', () => {
  const fit = moveView(initial, image, box, { scale: 'fit' })
  const moved = moveView(fit, image, box, { dx: 70, dy: -40 })
  assert.deepEqual({ ...moved }, { scale: 0.5, x: 70, y: -40 })
  assert.deepEqual(moveView(moved, image, box, { scale: 'fit' }), fit)
})

const inlineSource = buildSync({
  entryPoints: [fileURLToPath(new URL('../packages/mermaid-silicon-based/src/inline.js', import.meta.url))],
  bundle: true, write: false, format: 'iife', globalName: 'inline', external: ['react'],
}).outputFiles[0].text

function inlineFixture({ width = 400, preview = true, pointerType = 'mouse', platform = 'MacIntel' } = {}) {
  const refs = [], captured = []
  let index, moved, opened = 0, mount, listener, observeResize
  const react = {
    createElement: (type, props, ...children) => ({ type, props, children }),
    useRef(value) { return refs[index++] ??= { current: value } },
    useState(value) { return [moved ?? value, next => { moved = next }] },
    useLayoutEffect(fn) { mount = fn },
  }
  const { InlineDiagram } = vm.runInNewContext(inlineSource + '\ninline', {
    require: () => react, navigator: { platform },
    ResizeObserver: class { constructor(fn) { observeResize = fn } observe() {} disconnect() {} },
  })
  function render() {
    index = 0
    return InlineDiagram({ image, fit: width === 400, t: key => key, open: preview ? () => opened++ : null, onWide() {} })
  }
  const surface = render()
  const [container] = surface.children
  const [canvas] = container.children
  const frame = container.props.ref.current = {
    clientWidth: 400, clientHeight: 200, scrollWidth: width, scrollHeight: 200,
    scrollLeft: 0, scrollTop: 0, scrollTo(x, y) { this.scrollLeft = x; this.scrollTop = y },
    getBoundingClientRect: () => ({ left: 10, top: 20, width: 400, height: 200 }),
  }
  surface.props.ref.current = {
    addEventListener(name, fn, options) { assert.equal(name, 'wheel'); assert.equal(options.passive, false); listener = fn },
    removeEventListener(name, fn) { assert.equal(name, 'wheel'); assert.equal(listener, fn); listener = null },
  }
  const img = canvas.children[0].props.ref.current = {
    offsetWidth: width, offsetHeight: 200, style: {}, parentElement: { focus() {} },
    getBoundingClientRect: () => ({ left: 10 - frame.scrollLeft, top: 20, width, height: 200 }),
  }
  const cleanup = mount()
  function wheel(options) {
    const handled = []
    listener?.({ deltaY: -100, deltaMode: 0, clientX: 310, clientY: 70, ...options,
      preventDefault() { handled.push('default') }, stopPropagation() { handled.push('bubble') } })
    return handled
  }
  function fire(type, x = 0, y = 0, id = 1, detail = 1) {
    let prevented = false
    canvas.props[type]({
      button: 0, clientX: x, clientY: y, pointerId: id, detail, pointerType,
      currentTarget: { setPointerCapture: pointer => captured.push(pointer) },
      preventDefault() { prevented = true }, stopPropagation() {},
    })
    return prevented
  }
  return { render, fire, frame, img, captured, wheel, cleanup, opens: () => opened,
    resize: () => observeResize([{ contentRect: { width: frame.clientWidth } }]) }
}

test('⌘ + 滚轮缩放只作用于图框，保留指针位置、普通滚动及原始布局', () => {
  const { wheel, img, render, cleanup, opens, frame } = inlineFixture({ preview: false })
  assert.match(render().children[0].children[0].props.title, /zoomWheelMac/)
  for (const input of [{}, { ctrlKey: true }, { metaKey: true, deltaY: 0 }, { metaKey: true, defaultPrevented: true }]) {
    assert.deepEqual(wheel(input), [])
  }
  assert.equal(img.style.transform, undefined)
  assert.deepEqual(wheel({ metaKey: true }), ['default', 'bubble'])
  const scale = Math.exp(0.25), dx = 100 * (1 - scale), dy = -50 * (1 - scale)
  assert.equal(img.style.transform, `translate(${dx}px, ${dy}px) scale(${scale})`)
  assert.equal(frame.scrollTop, 0)
  assert.equal(render().children[0].children[0].children[0].props.style.width, 800)
  assert.equal(render().children[1].children[0].children[0], '64%')
  assert.equal(render().children[1].props['aria-label'], '64% · reset')
  img.getBoundingClientRect = () => ({ left: 210 + dx - 200 * scale, top: 120 + dy - 100 * scale,
    width: 400 * scale, height: 200 * scale })
  assert.deepEqual(wheel({ metaKey: true, deltaY: 100, target: render().children[1] }), ['default', 'bubble'])
  assert.doesNotMatch(img.style.transform, /scale/)
  render().children[0].children[0].props.onKeyDown({ key: '0', preventDefault() {}, stopPropagation() {} })
  assert.equal(render().children[1], false)
  assert.equal(opens(), 0)
  cleanup()
  assert.deepEqual(wheel({ metaKey: true }), [])
})

test('放大已横移的原图，支持行滚轮、键盘和复位，非 Mac 可用 Ctrl', () => {
  const { wheel, img, render, frame, cleanup } = inlineFixture({ width: 800, platform: 'Win32' })
  frame.scrollLeft = 200
  assert.deepEqual(wheel({ ctrlKey: true, deltaMode: 1, deltaY: -5 }), ['default', 'bubble'])
  assert.ok(Math.abs(frame.scrollLeft - (200 + 100 * (Math.exp(0.2) - 1))) < 1e-8)
  render().children[1].props.onClick()
  assert.equal(frame.scrollLeft, 0)
  assert.equal(img.style.transform, 'translate(0px, 0px)')
  const key = key => render().children[0].children[0].props.onKeyDown({ key, preventDefault() {}, stopPropagation() {} })
  key('+')
  assert.match(img.style.transform, /scale\(1\.25\)/)
  render().children[0].children[0].props.onKeyDown({ key: 'ArrowDown', shiftKey: true, preventDefault() {}, stopPropagation() {} })
  assert.match(img.style.transform, /-48px\) scale\(1\.25\)/)
  key('-')
  assert.doesNotMatch(img.style.transform, /scale/)
  for (let i = 0; i < 30; i++) wheel({ ctrlKey: true, deltaMode: 2, deltaY: 1 })
  assert.match(img.style.transform, /scale\(0\.25\)/)
  for (let i = 0; i < 30; i++) wheel({ ctrlKey: true, deltaMode: 2, deltaY: -1 })
  assert.match(img.style.transform, /scale\(8\)/)
  cleanup()
})

test('320px 图框里连续微量缩放时，原图横向滚动取整不会让指针锚点漂移', () => {
  const { wheel, img, frame, render, cleanup } = inlineFixture({ width: 800 })
  frame.clientWidth = 320
  frame.scrollLeft = 200
  frame.scrollTo = x => { frame.scrollLeft = Math.round(x) }
  frame.getBoundingClientRect = () => ({ left: 10, top: 20, width: 320, height: 200 })
  img.getBoundingClientRect = () => {
    const [x = 0, y = 0, scale = 1] = (img.style.transform?.match(/[-+\d.e]+(?=px|\))/g) ?? []).map(Number)
    return { left: 410 - frame.scrollLeft + x - 400 * scale, top: 120 + y - 100 * scale,
      width: 800 * scale, height: 200 * scale }
  }
  const scroll = render().children[0].props.onScroll
  let drift = 0
  for (const deltaY of [-1, 1]) {
    for (let i = 0; i < 120; i++) {
      const previous = frame.scrollLeft
      wheel({ metaKey: true, clientX: 110, clientY: 70, deltaY })
      if (frame.scrollLeft !== previous) scroll()
      const rect = img.getBoundingClientRect()
      drift = Math.max(drift, Math.abs(rect.left + 0.375 * rect.width - 110), Math.abs(rect.top + 0.25 * rect.height - 70))
    }
  }
  cleanup()
  assert.ok(drift < 0.01, `最大偏移 ${drift.toFixed(2)}px`)
  assert.equal(frame.scrollLeft, 200)
})

test('分栏从 320px 展宽后仍遵守 800% 上限，再放大不会突然缩小', () => {
  const { wheel, img, frame, render, resize, cleanup } = inlineFixture()
  function setWidth(width) {
    frame.scrollWidth = frame.clientWidth = img.offsetWidth = width
    frame.scrollHeight = frame.clientHeight = img.offsetHeight = width / 2
    frame.getBoundingClientRect = img.getBoundingClientRect = () => ({ left: 0, top: 0, width, height: width / 2 })
    resize()
  }
  setWidth(320)
  for (let i = 0; i < 12; i++) wheel({ metaKey: true, deltaY: -120, clientX: 160, clientY: 80 })
  assert.match(img.style.transform, /scale\(20\)/)
  setWidth(800)
  assert.equal(render().children[1].props['aria-label'], '800% · reset')
  assert.equal(img.style.transform, 'translate(0px, 0px) scale(8)')
  wheel({ metaKey: true, deltaY: -1 })
  assert.equal(img.style.transform, 'translate(0px, 0px) scale(8)')
  cleanup()
})

test('内嵌图在浏览器解码之前保留宽高比，允许原图宽度和适应宽度', () => {
  for (const width of [400, 800]) {
    const canvas = inlineFixture({ width }).render().children[0].children[0]
    const img = canvas.children[0].props
    assert.equal(img.style.aspectRatio, '800 / 400')
    assert.equal(img.loading, 'lazy')
    assert.equal(img.decoding, 'async')
    assert.equal(canvas.props.style.minWidth, width === 400 ? 0 : 800)
  }
})

test('内嵌图聚焦后上下键仍滚动对话，左右键平移，0 复位', () => {
  const { render, frame } = inlineFixture({ width: 800 })
  const canvas = render().children[0].children[0]
  const handled = []
  for (const key of ['ArrowUp', 'ArrowDown', 'ArrowRight', '0']) {
    canvas.props.onKeyDown({ key, preventDefault() { handled.push(key) }, stopPropagation() {} })
    assert.equal(frame.scrollLeft, key === 'ArrowRight' ? 48 : 0)
  }
  assert.deepEqual(handled, ['ArrowRight', '0'])
})

test('内嵌图拖动松手不打开预览，轻微抖动、键盘点击仍可打开，支持复位', () => {
  const { render, fire, img, captured, opens } = inlineFixture()
  fire('onPointerDown', 40, 50)
  fire('onPointerMove', 42, 51)
  assert.equal(render().children[1], false)
  fire('onPointerMove', 80, 70)
  fire('onPointerMove', 90, 64)
  assert.equal(img.style.transform, 'translate(50px, 14px)')
  fire('onPointerUp')
  fire('onLostPointerCapture')
  assert.equal(fire('onClick'), true)
  assert.equal(opens(), 0)
  assert.deepEqual(captured, [1])
  fire('onClick', 0, 0, 1, 0)
  fire('onPointerDown')
  fire('onPointerMove', 1, 1)
  fire('onPointerUp')
  fire('onClick')
  assert.equal(opens(), 2)
  render().children[1].props.onClick()
  assert.equal(img.style.transform, 'translate(0px, 0px)')
  assert.equal(render().children[1], false)
})

test('关闭预览仍可平移超宽图，边界可拉回，取消后忽略其他指针和残余移动', () => {
  const { fire, img, frame, opens } = inlineFixture({ width: 800, preview: false })
  fire('onPointerDown')
  fire('onPointerMove', -150, 20)
  assert.equal(frame.scrollLeft, 150)
  assert.equal(img.style.transform, 'translate(0px, 20px)')
  fire('onPointerMove', -800, 20)
  assert.equal(frame.scrollLeft, 400)
  assert.equal(img.style.transform, 'translate(-200px, 20px)')
  fire('onPointerMove', -500, 20)
  assert.equal(frame.scrollLeft, 300)
  fire('onPointerMove', 0, 0, 2)
  fire('onPointerCancel')
  fire('onPointerMove', 0, 0)
  assert.equal(frame.scrollLeft, 300)
  assert.equal(opens(), 0)
})

test('触摸横拖不抢占上下滚动，原生滚动回原点时消除边缘位移', () => {
  const { fire, img, frame, render } = inlineFixture({ width: 800, pointerType: 'touch' })
  fire('onPointerDown')
  fire('onPointerMove', -520, 24)
  fire('onPointerUp')
  assert.equal(img.style.transform, 'translate(-120px, 0px)')
  frame.scrollLeft = 0
  render().children[0].props.onScroll()
  assert.equal(img.style.transform, 'translate(0px, 0px)')
  assert.equal(render().children[1], false)
})

test('原生模态打开后支持键盘缩放、平移、退出，卸载时恢复焦点并清理监听', () => {
  const effects = [], calls = []
  let view, resize, viewport = box
  const react = {
    createElement: (type, props, ...children) => ({ type, props, children }),
    useRef: current => ({ current }), useLayoutEffect: fn => effects.push(fn), useEffect() {},
    useState(initial) { return [initial, update => { view = update(view ?? initial) }] },
  }
  const { Preview } = vm.runInNewContext(outputFiles[0].text + '\npreview', {
    require: () => react,
    ResizeObserver: class { constructor(fn) { resize = fn } observe() {} disconnect() { calls.push('disconnect') } },
  })
  const modal = Preview({ image, t: key => key, onClose: () => calls.push('dismiss') })
  const ownerDocument = { body: {}, activeElement: { isConnected: true, focus: () => calls.push('focus') } }
  modal.props.ref.current = {
    ownerDocument, showModal() { calls.push('show') },
    close() { calls.push('close'); ownerDocument.activeElement = ownerDocument.body },
  }
  let wheel
  modal.children.find(child => child.props?.className === 'smm-preview-stage').props.ref.current = {
    getBoundingClientRect: () => viewport,
    addEventListener(name, fn, options) { assert.equal(options.passive, false); wheel = fn },
    removeEventListener(name, fn) { assert.equal(name, 'wheel'); assert.equal(fn, wheel); calls.push('remove') },
  }
  const cleanup = effects.map(setup => setup())
  const keyDown = key => modal.props.onKeyDown({ key, nativeEvent: {}, stopPropagation() {}, preventDefault() {} })
  assert.equal(view.scale, 0.5)
  keyDown('1')
  keyDown('+')
  keyDown('ArrowDown')
  viewport = { ...box, height: 220 }
  resize()
  assert.equal(view.scale, 1.25)
  assert.equal(view.y, -48)
  keyDown('w')
  assert.equal(view.scale, 0.5)
  assert.equal(view.y, 0)
  viewport = { width: 320, height: 400 }
  resize()
  assert.equal(view.scale, 0.4)
  viewport = box
  keyDown('0')
  assert.equal(view.scale, 0.5)
  keyDown('Escape')
  cleanup.forEach(dispose => dispose())
  assert.deepEqual(calls, ['show', 'dismiss', 'close', 'focus', 'disconnect', 'remove'])
})

test('PNG 默认双倍分辨率并限制最大边长和面积', () => {
  assert.deepEqual(pngSize(image), [1600, 800])
  assert.deepEqual(pngSize({ width: 10000, height: 10000 }), [4096, 4096])
  assert.deepEqual(pngSize({ width: 2, height: 100000 }), [1, 8192])
  for (const width of [Infinity, NaN, 0, -1]) assert.throws(() => pngSize({ width, height: 200 }), RangeError)
})

test('SVG 复用原图，PNG 以 data URL 传递中文和 foreignObject，失败释放画布', async t => {
  const source = { ...image, src: 'blob:source', svg: '<svg><foreignObject>中文 #1</foreignObject></svg>' }
  const links = [], revoked = []
  const canvas = {
    getContext: () => ({ drawImage(img, x, y, w, h) {
      assert.equal(img.src, `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source.svg)}`)
      assert.deepEqual([x, y, w, h], [0, 0, 1600, 800])
    } }),
    toBlob: (done, type) => done(new Blob([], { type })),
  }
  t.after(() => { delete globalThis.document; delete globalThis.Image })
  globalThis.document = { createElement: tag => tag === 'canvas' ? canvas : { click() { links.push([this.href, this.download]) } } }
  globalThis.Image = class { async decode() {} }
  t.mock.method(URL, 'createObjectURL', blob => { assert.equal(blob.type, 'image/png'); return 'blob:png' })
  t.mock.method(URL, 'revokeObjectURL', url => revoked.push(url))
  t.mock.method(globalThis, 'setTimeout', run => run())
  await download(source, 'svg')
  await download(source, 'png')
  assert.deepEqual(links, [['blob:source', 'mermaid.svg'], ['blob:png', 'mermaid.png']])
  assert.deepEqual(revoked, ['blob:png'])
  canvas.toBlob = done => done(null)
  await assert.rejects(download(source, 'png'), /PNG encoding failed/)
  assert.equal(canvas.width, 0)
  assert.equal(canvas.height, 0)
  assert.equal(links.length, 2)
})
