/**
 * Loads each package's Client half in an isolated VM and verifies that it
 * registers only its own slots and menu actions. Exercise the atmosphere
 * preference through its registered settings, overlay and dock callbacks.
 * Run: node scripts/test-clients.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const failures = []
const check = (name, condition, detail) => {
  if (!condition) failures.push(`${name}${detail === undefined ? '' : ` — ${detail}`}`)
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${name}${condition ? '' : `  (${detail})`}`)
}

const cases = [
  {
    dir: 'delete-session-silicon-based',
    name: 'delete-session-silicon-based',
    slots: ['contextMenu.icon', 'shell.overlay'],
    menus: 1,
  },
  {
    dir: 'model-picker-silicon-based',
    name: 'model-picker-silicon-based',
    slots: ['conversation.input.model'],
    menus: 0,
  },
  {
    dir: 'composer-effects-silicon-based',
    name: 'composer-effects-silicon-based',
    slots: ['conversation.input.overlay', 'conversation.input.dock', 'settings.general.item'],
    menus: 0,
  },
]

for (const expected of cases) {
  const source = fs.readFileSync(path.join(ROOT, 'packages', expected.dir, 'client.js'), 'utf8')
  let definition
  const context = vm.createContext({
    window: {
      __ModuleLoader__: { load(value) { definition = value } },
      localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
      addEventListener() {},
      removeEventListener() {},
    },
  })
  try {
    new vm.Script(source, { filename: `${expected.dir}/client.js` }).runInContext(context)
  } catch (error) {
    check(`${expected.dir}: Client 可加载`, false, error.message)
    continue
  }

  check(`${expected.dir}: 模块 id 是包名`, definition?.id === expected.name, definition?.id)
  let mod
  const react = { createElement: (type, props, ...children) => ({ type, props, children }) }
  try {
    mod = definition.factory(() => react)
  } catch (error) {
    check(`${expected.dir}: factory 可执行`, false, error.message)
    continue
  }

  check(`${expected.dir}: Client 导出插件`, typeof mod?.apply === 'function')
  const slots = []
  const components = {}
  const menuIds = []
  const locales = []
  const ctx = {
    locale: {
      register(namespace) { locales.push(namespace); return () => {} },
      bind: () => (key) => key,
    },
    effect(fn) { return fn() },
    slots: {
      inject(_slot, fn) { return fn() },
      register(options, component) {
        slots.push(options.name)
        components[options.name] = component
        return () => {}
      },
    },
    contextMenus: { register(config) { menuIds.push(config.id); return () => {} } },
    get: () => undefined,
    modelDirectories: { directoryFor() { throw new Error('not called during registration') } },
  }
  try {
    mod.apply(ctx)
  } catch (error) {
    check(`${expected.dir}: Client apply 可执行`, false, error.message)
    continue
  }

  check(`${expected.dir}: 只注册自己的槽位`,
    JSON.stringify([...slots].sort()) === JSON.stringify([...expected.slots].sort()), JSON.stringify(slots))
  check(`${expected.dir}: 菜单注册数量正确`, menuIds.length === expected.menus, String(menuIds.length))
  check(`${expected.dir}: locale 命名空间用包名`, locales.includes(expected.name), JSON.stringify(locales))

  if (expected.name === 'composer-effects-silicon-based') {
    let saved = 'invalid'
    const storage = context.window.localStorage
    storage.getItem = () => saved
    storage.setItem = (_, value) => { saved = value }
    react.useSyncExternalStore = (_, read) => read()
    react.useRef = () => ({ current: null })
    react.useLayoutEffect = () => {}
    const props = { t: key => key, useMediaQuery: () => false }
    const overlay = () => components['conversation.input.overlay'](props)
    const sky = () => components['conversation.input.dock'](props)
    const setting = components['settings.general.item'](props)
    const select = setting.children.at(-1).children[0]
    const choose = value => select.props.onChange({ target: { value } })
    const decoration = () => overlay().children.at(-1).children[0]
    const frost = decoration()
    check('无效配置回退到落雪', select.props.value === 'snow' && sky()?.props['aria-hidden'] === 'true')
    check('角霜复用有效的 SVG 路径', frost === decoration() && frost.length === 3 && frost.every(svg =>
      svg.type === 'svg' && svg.children.every(({ props: { d } }) => d.startsWith('M') && !/NaN|Infinity/.test(d))))
    for (const mode of ['stars', 'bubbles', 'rain']) {
      choose(mode)
      check(`${mode} 只渲染对应粒子`, saved === mode && sky() === null && decoration().length > 0 &&
        decoration().every(node => node.props.className.includes(`sce-${mode}`)))
    }
    choose('snow')
    props.useMediaQuery = query => query === '(prefers-reduced-motion: reduce)'
    check('减少动态效果时隐藏两层，保留选择', overlay() === null && sky() === null && saved === 'snow')
    props.useMediaQuery = () => false
    check('恢复动态效果后继续落雪', decoration() === frost && sky() !== null)
    storage.setItem = () => { throw new Error('storage full') }
    choose('off')
    check('无法写入存储时仍能关闭氛围', overlay() === null && sky() === null)
  }
}

console.log('')
if (failures.length === 0) {
  console.log('全部通过')
  process.exit(0)
}
console.log(`${failures.length} 项失败:`)
for (const failure of failures) console.log('  - ' + failure)
process.exit(1)
