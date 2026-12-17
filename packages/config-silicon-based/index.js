import z from '@deepseek-ai/schemastery'

// DSH projects volatile fields into the shared, profile-backed settings form.
export const Config = z.object({
  holiday: z.boolean().default(true).volatile(),
  // Only used to honor a disabled legacy setting until an environment is picked.
  seasonal: z.boolean().default(true).volatile(),
})

export function apply(ctx) {
  ctx.inject(['settings'], child => {
    child.effect(() => child.settings.configure({ auto: false }, ctx.fiber))
  })
}
