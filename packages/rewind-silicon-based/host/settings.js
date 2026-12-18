import z from '@deepseek-ai/schemastery'

const MiB = 1024 ** 2

// Volatile fields keep the checkpoint recorder mounted during preference changes.
export const Config = z.object({
  enabled: z.boolean().default(true).volatile(),
  showButton: z.boolean().default(true).volatile(),
  refill: z.boolean().default(true).volatile(),
  trackFiles: z.boolean().default(true).volatile(),
  // Accept the legacy value so existing profiles can still load.
  defaultMode: z.union(['conversation', 'both', 'files']).default('conversation').volatile(),
  maxCheckpoints: z.union([10, 25, 50, 100, 200, 500]).default(100).volatile(),
  maxBytes: z.union([128, 256, 512, 1024, 2048, 4096].map(n => n * MiB)).default(1024 * MiB).volatile(),
})

const defaults = Config({})

export function readSettings(config) {
  const values = {}
  for (const [field, fallback] of Object.entries(defaults)) {
    const setting = config?.[field] ?? fallback
    values[field] = typeof setting.get === 'function' ? setting.get() : setting
  }
  if (values.defaultMode === 'files') values.defaultMode = 'conversation'
  return values
}

export function registerHostSettings(ctx) {
  ctx.inject(['settings'], child => {
    child.effect(() => child.settings.configure({ auto: false }, ctx.fiber))
  })
}
