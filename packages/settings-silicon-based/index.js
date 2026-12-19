/**
 * Host half of DSH 硅基配置 (settings-silicon-based).
 *
 * The page itself is browser UI. This Host half only turns off the automatic
 * config editor for the profile; feature options live in each feature
 * plugin's own Config.
 *
 * @module settings-silicon-based
 */

export function apply(ctx) {
  ctx.inject(['settings'], child => {
    child.effect(() => child.settings.configure({ auto: false }, ctx.fiber))
  })
}
