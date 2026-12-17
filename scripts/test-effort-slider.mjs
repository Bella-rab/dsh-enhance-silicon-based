import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fixture, groups, levels, route, shared } from './model-picker-fixture.mjs'

test('默认和第一档可分别选择，一次拖动只提交一次，取消不写入', async () => {
  const f = fixture()
  const input = f.one('effort-input')
  assert.equal(input.max, 3)
  assert.equal(input['aria-valuetext'], 'providerDefault')
  input.onChange({ target: { value: '1.25' } })
  assert.equal(f.calls.length, 0)
  input.onPointerUp()
  input.onLostPointerCapture()
  input.onBlur()
  f.refresh()
  assert.deepEqual(f.calls, [{ ...route, reasoningEffort: 'low' }])
  await f.settle()
  f.step('Home')
  assert.deepEqual(f.calls.at(-1), route)
  await f.settle()
  const slider = f.one('effort-input')
  slider.onChange({ target: { value: '2.8' } })
  slider.onPointerCancel()
  slider.onLostPointerCapture()
  f.refresh()
  assert.equal(f.calls.length, 2)
})

test('档位颜色跟随预览文字，默认档独立，适配不同数量的档位', () => {
  for (const count of [1, 2, 3, 6]) {
    const scale = Array.from({ length: count }, (_, i) => ({ id: `e${i}`, name: `Level ${i}` }))
    for (const defaultEffort of [undefined, 'e0']) {
      const model = { ...shared, reasoning: { efforts: scale, defaultEffort } }
      const f = fixture({ groups: [{ ...groups[1], models: [model] }] })
      const tone = () => f.one('effort').style['--lmp-tone']
      const offset = defaultEffort === undefined ? 1 : 0
      const colors = new Set()
      if (offset) colors.add(tone())
      for (const [index, level] of scale.entries()) {
        f.refresh({ current: { ...route, reasoningEffort: level.id } })
        assert.equal(f.one('effort-input')['aria-valuetext'], level.name)
        assert.ok(tone() && !/NaN|Infinity/.test(tone()))
        colors.add(tone())
        assert.equal(f.one('effort-bar')['data-peak'], undefined)
      }
      assert.equal(colors.size, count + offset)
      if (count > 1) {
        const maxTone = tone()
        f.refresh({ current: { ...route, reasoningEffort: scale[0].id } })
        const slider = f.one('effort-input')
        slider.onChange({ target: { value: String(slider.max - 0.3) } })
        f.refresh()
        assert.equal(tone(), maxTone)
        assert.equal(f.one('effort-bar')['data-max'], undefined)
      }
    }
  }
})

test('档位标签保留供应商全名，预览和保存时与滑条读值同步', async () => {
  const fullName = '最高强度 · Extended reasoning with a custom provider name'
  const scale = [levels[0], { id: 'deep', name: fullName }]
  const model = { ...shared, reasoning: { efforts: scale } }
  const f = fixture({ groups: [{ ...groups[1], models: [model] }] })
  const checkLabel = (name, top) => {
    assert.equal(f.all('effort-name')[0].children[0], name)
    assert.equal(f.one('effort-value').title, name)
    assert.equal(f.one('effort-input')['aria-valuetext'], name)
    assert.equal(f.one('effort-value')['data-max'], top ? '' : undefined)
    assert.equal(f.all('effort-spark').length, top ? 1 : 0)
    if (top) assert.equal(f.one('effort-spark')['aria-hidden'], true)
  }
  checkLabel('providerDefault', false)
  f.one('effort-input').onChange({ target: { value: '1.8' } })
  f.refresh()
  checkLabel(fullName, true)
  assert.equal(f.one('effort-bar')['data-peak'], undefined)
  const previewKey = f.one('effort-name').key
  f.one('effort-input').onPointerUp()
  f.refresh()
  checkLabel(fullName, true)
  await f.settle()
  assert.equal(f.one('effort-name').key, previewKey)
  f.step('ArrowLeft')
  checkLabel('Low', false)
  assert.notEqual(f.one('effort-name').key, previewKey)
  await f.settle({ message: 'offline' })
  checkLabel(fullName, true)
})

test('最高档蓝紫底色与持续向左的粒子独立于单次光晕和两轮渐变', () => {
  const f = fixture({ current: { ...route, reasoningEffort: 'max' } })
  assert.equal(f.one('effort-bar')['data-peak'], undefined)
  assert.equal(f.one('effort').style['--lmp-tone'], 'var(--lmp-violet)')
  assert.ok(f.all('effort-particle').length > 0)
  const css = f.css()
  assert.match(css, /--lmp-ramp:[^;]*--lmp-blue[^;]*--lmp-violet/)
  assert.match(css, /\.lmp-effort-particle\s*\{[^}]*animation:\s*lmp-drift\b[^}]*\binfinite\b/)
  assert.match(css, /@keyframes lmp-drift[^@]*translateX\(\d+px\)[^@]*translateX\(-\d+px\)/)
  assert.match(css, /animation:\s*lmp-ripple\b[^;}]*\s1\s*[;}]/)
  assert.match(css, /animation:\s*lmp-sweep\b[^,;}]*\blinear\b[^,;}]*\s2\s*,\s*lmp-sheen-fade\b/)
  f.step('ArrowLeft')
  assert.equal(f.all('effort-particle').length, 0)
})

test('到达最高档或松手吸附都能触发动效，松手和保存保持同一次动画', async () => {
  for (const position of ['3', '2.8']) {
    const f = fixture()
    const bar = () => f.one('effort-bar')
    const slider = () => f.one('effort-input')
    slider().onPointerDown({ button: 0 })
    slider().onChange({ target: { value: position } })
    f.refresh()
    assert.equal(bar()['data-dragging'], '')
    assert.equal(bar()['data-peak'], position === '3' ? '' : undefined)
    assert.equal(f.calls.length, 0)
    slider().onPointerUp()
    f.refresh()
    assert.equal(bar()['data-peak'], '')
    assert.ok(f.one('effort-particle'))
    slider().onLostPointerCapture()
    slider().onBlur()
    await f.settle()
    assert.equal(bar()['data-peak'], '')
    assert.equal(f.calls.length, 1)
    f.step('ArrowLeft')
    assert.equal(bar()['data-peak'], undefined)
    f.step('End')
    assert.equal(bar()['data-peak'], '')
    assert.equal(f.timers.size, 0)
  }
})

test('最高档附近的小幅回拖和吸附不会中断或重复触发动效', () => {
  for (const startAtMax of [false, true]) {
    const f = fixture({ current: startAtMax ? { ...route, reasoningEffort: 'max' } : route })
    const slider = () => f.one('effort-input')
    const expected = startAtMax ? undefined : ''
    slider().onPointerDown({ button: 0 })
    for (const value of ['3', '2.99', '3', '2.9']) {
      slider().onChange({ target: { value } })
      f.refresh()
      assert.equal(slider()['aria-valuetext'], 'Max')
      assert.equal(f.one('effort-bar')['data-peak'], expected)
    }
    slider().onPointerUp()
    f.refresh()
    assert.equal(f.one('effort-bar')['data-peak'], expected)
    assert.equal(f.calls.length, startAtMax ? 0 : 1)
  }
})

test('已在最高档时打开、重复按 End、筛选恢复或取消拖动均不重播', async () => {
  const f = fixture({ current: { ...route, reasoningEffort: 'max' } })
  const peak = () => f.one('effort-bar')['data-peak']
  assert.equal(f.one('effort-bar')['data-max'], '')
  assert.equal(peak(), undefined)
  f.step('End')
  assert.equal(peak(), undefined)
  f.one('effort-input').onChange({ target: { value: '1' } })
  f.refresh()
  f.one('effort-input').onPointerCancel()
  f.refresh()
  assert.equal(peak(), undefined)
  f.step('Home')
  await f.settle()
  f.step('End')
  assert.equal(peak(), '')
  await f.settle()
  f.query('mini')
  f.query('')
  assert.equal(peak(), undefined)
  f.listeners.get('keydown')({ key: 'Escape', preventDefault() {} })
  f.refresh()
  f.one('trigger').onClick()
  f.refresh()
  assert.equal(peak(), undefined)
  assert.ok(f.one('effort-particle'))
})

test('减少动态效果仅保留静态最高档，偏好恢复时不补播', async () => {
  const f = fixture()
  f.props.useMediaQuery = query => query === '(prefers-reduced-motion: reduce)'
  f.refresh()
  f.step('End')
  await f.settle()
  assert.equal(f.one('effort-bar')['data-max'], '')
  assert.equal(f.one('effort-bar')['data-peak'], undefined)
  assert.equal(f.one('effort-value').title, 'Max')
  assert.match(f.css(), /@media\s*\(prefers-reduced-motion:\s*no-preference\)\s*\{\s*\.lmp-effort-name\s*\{[^}]*animation:/)
  f.props.useMediaQuery = () => false
  f.refresh()
  assert.equal(f.one('effort-bar')['data-peak'], undefined)
})

test('连续调档合并至最新选择，支持在写入中回到原值，不产生重试定时器', async () => {
  const f = fixture()
  f.step('ArrowRight')
  f.step('ArrowRight')
  f.step('End')
  assert.equal(f.calls.length, 1)
  assert.equal(f.one('effort-input')['aria-valuetext'], 'Max')
  await f.settle()
  assert.deepEqual(f.calls.map(x => x.reasoningEffort), ['low', 'max'])
  f.step('Home')
  await f.settle()
  assert.deepEqual(f.calls.at(-1), route)
  assert.equal(f.timers.size, 0)
})

test('保存失败会撤销预览和排队值，后续允许手动重试', async () => {
  const f = fixture()
  f.step('ArrowRight')
  f.step('End')
  await f.settle({ code: 'offline', message: 'no connection' })
  assert.equal(f.calls.length, 1)
  assert.equal(f.one('effort-input').value, 0)
  assert.equal(f.one('effort-bar')['data-peak'], undefined)
  assert.equal(f.one('effort-particle'), undefined)
  f.step('End')
  assert.deepEqual(f.calls.at(-1), { ...route, reasoningEffort: 'max' })
  await f.settle()
  assert.equal(f.one('error'), undefined)
})

test('锁定、外部切换模型或修改档位顺序后，旧选择作废', async () => {
  for (const change of ['lock', 'switch', 'scale']) {
    const f = fixture()
    f.step('ArrowRight')
    f.step('End')
    if (change === 'lock') {
      f.props.locked = true
      f.refresh()
      assert.ok(f.one('row').disabled && f.one('effort-input').disabled)
      f.one('row').onClick()
      f.step('ArrowRight')
    } else if (change === 'switch') {
      f.refresh({ pending: { ...route, provider: 'all' } })
      assert.equal(f.one('effort-input').disabled, true)
    } else {
      const changed = { ...shared, reasoning: { efforts: [...levels].reverse() } }
      f.refresh({ groups: [{ ...groups[1], models: [changed] }] })
    }
    await f.settle()
    assert.equal(f.calls.length, 1, change)
  }
})
