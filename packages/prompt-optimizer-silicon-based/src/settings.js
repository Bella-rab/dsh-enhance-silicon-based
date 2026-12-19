import { NS } from './locale.js'

export const DEFAULTS = {
  direction: 'default',
  language: 'zh',
  mode: 'fast',
  maxTokens: 8192,
  timeoutSeconds: 120,
  temperature: 0.2,
  autoMaxTokens: true,
}

// Keep in sync with the Host Config schema (host/settings.js).
export const CHOICE_FIELDS = {
  direction: ['default', 'concise', 'detailed', 'structured'],
  language: ['zh', 'en'],
  mode: ['fast', 'full'],
  maxTokens: [4096, 8192, 16384, 32768],
  timeoutSeconds: [60, 120, 300, 600],
  temperature: [0, 0.2, 0.5, 1],
}
const BOOLEAN_FIELDS = ['autoMaxTokens']

export function normalizeSettings(raw) {
  const source = raw && typeof raw === 'object' ? raw : {}
  const values = { ...DEFAULTS }
  for (const [field, allowed] of Object.entries(CHOICE_FIELDS)) {
    if (allowed.includes(source[field])) values[field] = source[field]
  }
  for (const field of BOOLEAN_FIELDS) {
    if (typeof source[field] === 'boolean') values[field] = source[field]
  }
  return values
}

export function createSettings(ctx) {
  const form = ctx.configForms.get(NS)
  const t = ctx.locale.bind(NS)
  const listeners = new Set()
  const failures = new Set()
  let unsubscribeForm = null

  let cachedMenu = null
  let menuForm = null
  let cachedValues = null
  let valuesForm = null
  let valuesRaw = null

  const notify = () => {
    for (const listener of [...listeners]) listener()
  }

  function subscribe(listener) {
    listeners.add(listener)
    if (!unsubscribeForm) {
      const off = form?.subscribe?.(() => notify())
      unsubscribeForm = () => {
        try {
          off?.()
        } catch {
          // The form may already be disposed.
        }
      }
    }
    return () => {
      listeners.delete(listener)
      if (!listeners.size && unsubscribeForm) {
        unsubscribeForm()
        unsubscribeForm = null
      }
    }
  }

  function formSnapshot() {
    return form?.getSnapshot?.() ?? { status: 'loading' }
  }

  // Menu-shaped snapshot for the config page rows: every choice value is a string id.
  function menuSnapshot() {
    const raw = formSnapshot()
    if (raw !== menuForm) {
      menuForm = raw
      const stored = raw.status === 'ready' ? raw.value ?? {} : {}
      const next = {}
      for (const [field, allowed] of Object.entries(CHOICE_FIELDS)) {
        next[field] = allowed.some(option => String(option) === String(stored[field]))
          ? String(stored[field])
          : String(DEFAULTS[field])
      }
      cachedMenu = next
    }
    return cachedMenu
  }

  // Normalized values for the optimizer controller; stable reference until the form changes.
  function values() {
    const raw = formSnapshot()
    if (raw !== valuesForm || raw.value !== valuesRaw) {
      valuesForm = raw
      valuesRaw = raw.value
      cachedValues = normalizeSettings(raw.status === 'ready' ? raw.value ?? {} : {})
    }
    return cachedValues
  }

  async function setField(field, id) {
    const current = form?.getSnapshot?.()
    if (!current || current.status !== 'ready' || current.writable === false) return
    const allowed = CHOICE_FIELDS[field]
    if (!allowed) return
    const value = allowed.includes(id) ? id : allowed.find(option => String(option) === id)
    if (value === undefined) return
    let saved = false
    try {
      saved = await form.set(field, value)
    } catch {
      saved = false
    }
    if (saved) {
      if (failures.delete(field)) notify()
    } else if (!failures.has(field)) {
      failures.add(field)
      notify()
    }
  }

  const failureHint = field => () => (failures.has(field) ? t('saveFailed') : '')

  const literalOptions = values => values.map(value => ({ id: String(value), label: () => String(value) }))
  const rows = [
    {
      field: 'direction',
      label: () => t('settingsDirection'),
      hint: failureHint('direction'),
      options: CHOICE_FIELDS.direction.map(id => ({ id, label: () => t(`direction${id[0].toUpperCase()}${id.slice(1)}`) })),
      onChange: id => { void setField('direction', id) },
    },
    {
      field: 'language',
      label: () => t('settingsLanguage'),
      hint: () => (failures.has('language') ? t('saveFailed') : t('settingsLanguageHint')),
      options: [{ id: 'zh', label: () => t('languageZh') }, { id: 'en', label: () => t('languageEn') }],
      onChange: id => { void setField('language', id) },
    },
    {
      field: 'mode',
      label: () => t('settingsMode'),
      hint: () => (failures.has('mode') ? t('saveFailed') : t('settingsModeHint')),
      options: [{ id: 'fast', label: () => t('modeFast') }, { id: 'full', label: () => t('modeFull') }],
      onChange: id => { void setField('mode', id) },
    },
    {
      field: 'maxTokens',
      label: () => t('settingsMaxTokens'),
      hint: failureHint('maxTokens'),
      options: literalOptions(CHOICE_FIELDS.maxTokens),
      onChange: id => { void setField('maxTokens', id) },
    },
    {
      field: 'timeoutSeconds',
      label: () => t('settingsTimeout'),
      hint: failureHint('timeoutSeconds'),
      options: CHOICE_FIELDS.timeoutSeconds.map(seconds => ({ id: String(seconds), label: () => t('seconds', { n: seconds }) })),
      onChange: id => { void setField('timeoutSeconds', id) },
    },
    {
      field: 'temperature',
      label: () => t('settingsTemperature'),
      hint: failureHint('temperature'),
      options: literalOptions(CHOICE_FIELDS.temperature),
      onChange: id => { void setField('temperature', id) },
    },
  ]

  return { form, subscribe, menuSnapshot, values, rows }
}

// Declare the rows through the shared settings page; the boolean rides the Host form's switches.
export function registerSiliconSettings(ctx, settings) {
  ctx.inject(['siliconSettings'], child => {
    const t = ctx.locale.bind(NS)
    child.effect(() => child.siliconSettings.registerGeneralSection({
      id: NS,
      order: 30,
      title: () => t('title'),
      form: settings.form,
      switches: [
        { field: 'autoMaxTokens', label: () => t('settingsAutoMaxTokens'), hint: () => t('settingsAutoMaxTokensHint') },
      ],
      store: { subscribe: settings.subscribe, getSnapshot: settings.menuSnapshot },
      rows: settings.rows,
    }))
  })
}