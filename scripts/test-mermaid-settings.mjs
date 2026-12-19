import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { buildSync } from 'esbuild'
import { createPanelRegistry } from '../packages/settings-silicon-based/src/registry.js'

const source = buildSync({
  entryPoints: [fileURLToPath(new URL('../packages/mermaid-silicon-based/src/settings.js', import.meta.url))],
  bundle: true, write: false, format: 'iife', globalName: 'settings',
  external: ['react'], loader: { '.css': 'text' },
}).outputFiles[0].text
const name = 'mermaid-silicon-based'
const key = 'dsh.silicon-based.mermaid.settings'
const defaults = { view: 'diagram', theme: 'auto', fit: true, toolbar: true, preview: true }

function fixture(raw) {
  const handlers = new Set()
  const storage = {
    raw,
    getItem(id) { assert.equal(id, key); return this.raw ?? null },
    setItem(id, value) { assert.equal(id, key); this.raw = value },
  }
  const window = {
    localStorage: storage,
    addEventListener(type, fn) { assert.equal(type, 'storage'); handlers.add(fn) },
    removeEventListener(type, fn) { assert.equal(type, 'storage'); handlers.delete(fn) },
  }
  let subscribe
  const react = {
    createElement: (type, props, ...children) => ({ type, props, children }),
    useSyncExternalStore(connect, read) { subscribe = connect; return read() },
  }
  const api = vm.runInNewContext(`${source}\nsettings`, { window, require: () => react })
  const sections = createPanelRegistry()
  let language = 'zh'
  function mount() {
    let remove
    api.registerSettings({
      locale: { bind(id) { assert.equal(id, name); return k => api.settingsLocales[language][k] } },
      inject([service], apply) {
        assert.equal(service, 'siliconSettings')
        apply({
          siliconSettings: { registerGeneralSection: sections.register },
          effect(run) { remove = run() },
        })
      },
    }, name)
    return remove
  }
  function controls(locale = 'zh') {
    language = locale
    const { rows, store } = sections.getSnapshot()[0]
    return rows.map(row => ({ label: row.label(), value: store.getSnapshot()[row.field], onChange: row.onChange }))
  }
  return {
    ...api, controls, mount, sections, handlers, storage,
    subscribe: fn => subscribe(fn),
    change(id, value) {
      storage.raw = value
      for (const handler of handlers) handler({ key: id, storageArea: storage })
    },
  }
}

test('Mermaid 独立运行时提供稳定默认值，对损坏和部分无效的偏好逐项回退', () => {
  for (const raw of [undefined, '{', 'null', 'false', '[]']) {
    const { useSettings } = fixture(raw)
    assert.deepEqual({ ...useSettings() }, defaults)
    assert.equal(useSettings(), useSettings())
  }
  const { useSettings } = fixture(JSON.stringify({
    view: 'other', theme: 'dark', fit: 0, toolbar: 'false', preview: false, unknown: 'ignore',
  }))
  assert.deepEqual({ ...useSettings() }, { ...defaults, theme: 'dark', preview: false })
})

test('常规页五项设置支持双语，更新可持久化并同步给图表，卸载清理注册', () => {
  const f = fixture()
  const remove = f.mount()
  const [section] = f.sections.getSnapshot()
  assert.equal(section.id, name)
  assert.equal(section.title(), 'Mermaid')
  assert.deepEqual(Object.keys(f.settingsLocales.zh).sort(), Object.keys(f.settingsLocales.en).sort())
  for (const locale of ['zh', 'en']) {
    assert.deepEqual(f.controls(locale).map(row => row.label),
      Object.keys(defaults).map(field => f.settingsLocales[locale][`settings.${field}`]))
  }
  const changes = []
  const stop = section.store.subscribe(() => changes.push(f.useSettings()))
  const [view, theme, fit, toolbar, preview] = f.controls()
  view.onChange('source')
  theme.onChange('light')
  for (const toggle of [fit, toolbar, preview]) toggle.onChange(!toggle.value)
  assert.equal(changes.length, 5)
  const expected = { view: 'source', theme: 'light', fit: false, toolbar: false, preview: false }
  assert.deepEqual(JSON.parse(f.storage.raw), expected)
  assert.deepEqual({ ...fixture(f.storage.raw).useSettings() }, expected)
  assert.deepEqual(f.controls().map(row => row.value), Object.values(expected))
  stop()
  remove()
  assert.deepEqual(f.sections.getSnapshot(), [])
})

test('多图共用单个 storage 监听器，其他窗口更改或清空后刷新快照', () => {
  const f = fixture()
  const initial = f.useSettings()
  let count = 0
  const first = f.subscribe(() => count++)
  const second = f.subscribe(() => count++)
  assert.equal(f.handlers.size, 1)
  f.change('other', '{"fit":false}')
  assert.equal(f.useSettings(), initial)
  f.change(key, '{"fit":false}')
  assert.equal(f.useSettings().fit, false)
  f.change(key, '{"fit":false}')
  assert.equal(count, 2)
  first()
  f.change(null, null)
  assert.equal(count, 3)
  assert.deepEqual({ ...f.useSettings() }, defaults)
  second()
  assert.equal(f.handlers.size, 0)
  f.storage.raw = '{"view":"source"}'
  assert.equal(f.useSettings().view, 'source')
})

test('存储拒绝读写时保留内存偏好，恢复后下一次更新保存完整状态', () => {
  const f = fixture()
  const { getItem, setItem } = f.storage
  f.storage.getItem = f.storage.setItem = () => { throw new Error('blocked') }
  f.mount()
  f.controls()[2].onChange(false)
  Object.assign(f.storage, { getItem, setItem })
  assert.equal(f.useSettings().fit, false)
  f.controls()[4].onChange(false)
  assert.deepEqual(JSON.parse(f.storage.raw), { ...defaults, fit: false, preview: false })
})
