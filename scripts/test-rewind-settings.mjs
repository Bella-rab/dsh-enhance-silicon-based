import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createPanelRegistry } from '../packages/config-silicon-based/src/registry.js'
import { Config, readSettings, registerHostSettings } from '../packages/rewind-silicon-based/host/settings.js'
import { registerSettings } from '../packages/rewind-silicon-based/src/settings.js'

const name = 'rewind-silicon-based'
const defaults = {
  enabled: true, showButton: true, refill: true, trackFiles: true,
  defaultMode: 'conversation', maxCheckpoints: 100, maxBytes: 1024 ** 3,
}

test('回溯配置以宿主实时字段为准，禁用自动配置页并在卸载时清理', () => {
  const config = Config({})
  for (const field of Object.keys(defaults)) assert.equal(typeof config[field].get, 'function')
  assert.deepEqual(readSettings(config), defaults)
  assert.deepEqual(readSettings(), defaults)
  let enabled = false
  config.enabled = { get: () => enabled }
  assert.equal(readSettings(config).enabled, false)
  enabled = true
  assert.equal(readSettings(config).enabled, true)
  for (const input of [{ enabled: 'yes' }, { defaultMode: 'delete' }, { maxBytes: -1 }, { maxCheckpoints: '100' }]) {
    assert.throws(() => Config(input))
  }
  const fiber = {}
  let configured = false, dispose
  registerHostSettings({ fiber, inject(keys, register) {
    assert.deepEqual(keys, ['settings'])
    register({
      settings: { configure(options, owner) {
        assert.equal(owner, fiber)
        assert.deepEqual(options, { auto: false })
        configured = true
        return () => { configured = false }
      } },
      effect(run) { dispose = run() },
    })
  } })
  assert.equal(configured, true)
  dispose()
  assert.equal(configured, false)
})

function fixture(withTab = true) {
  const tabs = createPanelRegistry()
  const subscribers = new Set(), cleanup = [], writes = []
  let snapshot = { status: 'ready', writable: true, value: defaults }
  function publish(changes) {
    snapshot = { ...snapshot, ...changes }
    for (const notify of subscribers) notify()
  }
  const form = {
    getSnapshot: () => snapshot,
    subscribe(notify) { subscribers.add(notify); return () => subscribers.delete(notify) },
    async set(field, value) {
      writes.push([field, value])
      publish({ value: readSettings(Config({ ...snapshot.value, [field]: value })) })
      return true
    },
  }
  let language = 'zh', dictionary
  const store = registerSettings({
    configForms: { get(id) { assert.equal(id, name); return form } },
    locale: {
      register(ns, values) { dictionary = values; return () => { dictionary = undefined } },
      bind: () => key => dictionary[language][key],
    },
    inject(keys, register) {
      assert.deepEqual(keys, ['siliconSettings'])
      if (withTab) register({
        siliconSettings: { registerTab: tabs.register },
        effect(run) { cleanup.push(run()) },
      })
    },
  })
  return {
    tabs, tab: tabs.getSnapshot()[0], store, form, publish, subscribers, writes,
    setLocale(locale) { language = locale },
    unmount() { for (const remove of cleanup.reverse()) remove(); assert.equal(dictionary, undefined) },
  }
}

test('回溯独立运行仍订阅配置，加载期间不显示操作，停用时保留用户偏好', () => {
  const { store, subscribers, publish, tabs } = fixture(false)
  assert.deepEqual(tabs.getSnapshot(), [])
  assert.equal(store.getSnapshot(), defaults)
  const changes = []
  const stop = store.subscribe(() => changes.push(store.getSnapshot()))
  publish({ status: 'loading', value: undefined })
  assert.equal(store.getSnapshot().showButton, false)
  assert.equal(store.getSnapshot(), store.getSnapshot())
  const value = { ...defaults, enabled: false, defaultMode: 'both' }
  publish({ status: 'ready', value })
  assert.equal(changes.length, 2)
  assert.equal(changes[1], value)
  stop()
  assert.equal(subscribers.size, 0)
})

test('旧版仅代码偏好回退为仅对话，不写入配置或重建相同快照', async () => {
  const { tab, store, publish, writes } = fixture()
  const value = { ...defaults, defaultMode: 'files' }
  assert.deepEqual(readSettings(Config(value)), defaults)
  publish({ value })
  assert.deepEqual(store.getSnapshot(), defaults)
  assert.equal(store.getSnapshot(), store.getSnapshot())
  assert.equal(tab.store.getSnapshot().defaultMode, 'conversation')
  await tab.rows[0].onChange('files')
  assert.deepEqual(writes, [])
  assert.equal(value.defaultMode, 'files')
})

test('回溯只注册七项双语设置，所有选项经宿主校验并保留正确类型', async () => {
  const f = fixture()
  const { tab, store } = f
  assert.equal(tab.id, name)
  assert.equal(tab.form, f.form)
  assert.deepEqual(tab.switches.map(item => item.field), ['enabled', 'showButton', 'refill', 'trackFiles'])
  assert.deepEqual(tab.rows.map(item => item.field), ['defaultMode', 'maxCheckpoints', 'maxBytes'])
  assert.deepEqual(tab.rows[0].options.map(option => option.id), ['conversation', 'both'])
  assert.equal(tab.store.getSnapshot(), tab.store.getSnapshot())
  assert.deepEqual(tab.store.getSnapshot(), { defaultMode: 'conversation', maxCheckpoints: '100', maxBytes: '1073741824' })
  for (const [locale, title] of [['zh', '回溯'], ['en', 'Rewind']]) {
    f.setLocale(locale)
    assert.equal(tab.title(), title)
    for (const item of [...tab.switches, ...tab.rows]) {
      assert.ok(item.label().length)
      for (const option of item.options ?? []) assert.ok(option.label().length)
    }
    assert.equal(tab.rows[2].options.find(option => option.id === '1073741824').label(), '1 GB')
  }
  for (const { field } of tab.switches) {
    await tab.form.set(field, false)
    assert.equal(store.getSnapshot()[field], false)
  }
  for (const row of tab.rows) {
    for (const { id } of row.options) {
      await row.onChange(id)
      assert.equal(tab.store.getSnapshot()[row.field], id)
      assert.equal(store.getSnapshot()[row.field], row.field === 'defaultMode' ? id : Number(id))
    }
  }
  f.unmount()
  assert.deepEqual(f.tabs.getSnapshot(), [])
})

test('回溯菜单处理只读、写入失败和重试，拒绝未知选项并清理订阅', async () => {
  const { tab, form, publish, writes, subscribers } = fixture()
  const [mode] = tab.rows
  let changes = 0
  const stop = tab.store.subscribe(() => changes++)
  await mode.onChange('unknown')
  publish({ writable: false })
  assert.equal(tab.store.getSnapshot().defaultMode, undefined)
  assert.equal(mode.hint(), '仅回溯对话')
  await mode.onChange('both')
  assert.deepEqual(writes, [])
  publish({ writable: true })
  const set = form.set
  for (const reject of [async () => false, async () => { throw new Error('offline') }]) {
    form.set = reject
    const previous = changes
    await mode.onChange('both')
    assert.ok(changes > previous)
    assert.equal(mode.hint(), '未能保存，请重试。')
    assert.equal(tab.store.getSnapshot().defaultMode, 'conversation')
    form.set = set
    await mode.onChange('conversation')
    assert.equal(mode.hint(), '')
  }
  stop()
  assert.equal(subscribers.size, 0)
})
