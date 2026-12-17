/* [硅基]季节&节日氛围 — composer-effects-silicon-based client half. */
window.__ModuleLoader__.load({
  id: 'composer-effects-silicon-based',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    /* ------------------------------------------------------------------
     * 季节&节日氛围 — the composer-effects-silicon-based client plugin.
     *
     * A decorative layer inside the resident composer card, registered in the
     * session-scoped list slot `conversation.input.overlay` whose anchor is the
     * card's first child. It is absolutely positioned, clipped to the card's
     * panel radius, aria-hidden, ignores the pointer and has no flow footprint,
     * so typing and the toolbar are untouched. Every motion is a CSS transform
     * or opacity keyframe: no rAF loop and no timer, and the particle
     * descriptors are built once from a seeded PRNG (no per-keystroke state).
     * ------------------------------------------------------------------ */
    const SCE_NS = 'composer-effects-silicon-based'
    const SCE_KEY = 'dsh.silicon-based.composer-effects.effect'
    const SCE_EFFECTS = ['off', 'snow', 'stars', 'bubbles', 'rain']
    const SCE_DEFAULT = 'snow'

    const SCE_DICTIONARIES = {
      en: {
        title: 'Seasonal & holiday atmosphere',
        description: 'Decorate the message box with snow and frost, starlight, bubbles, or rain. Effects pause when Reduce Motion is on.',
        label: 'Seasonal & holiday atmosphere',
        'option.off': 'Off',
        'option.snow': 'Snow & frost',
        'option.stars': 'Starlight',
        'option.bubbles': 'Bubbles',
        'option.rain': 'Rain',
      },
      zh: {
        title: '季节&节日氛围',
        description: '为输入框添加落雪与冰霜、星光、气泡或雨滴。系统开启「减少动态效果」时自动暂停。',
        label: '季节&节日氛围',
        'option.off': '关闭',
        'option.snow': '落雪与冰霜',
        'option.stars': '星光',
        'option.bubbles': '气泡',
        'option.rain': '雨滴',
      },
    }

    /* Keep the current selection usable even when storage rejects writes. */
    const isSceEffect = (value) => SCE_EFFECTS.includes(value)
    let sessionEffect
    function readComposerEffect() {
      if (sessionEffect !== undefined) return sessionEffect
      try {
        const raw = window.localStorage?.getItem(SCE_KEY)
        return isSceEffect(raw) ? raw : SCE_DEFAULT
      } catch {
        return SCE_DEFAULT
      }
    }
    const sceListeners = new Set()
    const sceNotify = () => { for (const listener of Array.from(sceListeners)) listener() }
    const onSceStorage = (event) => {
      if (event.key !== null && event.key !== SCE_KEY) return
      sessionEffect = undefined
      sceNotify()
    }
    const subscribeComposerEffect = (listener) => {
      sceListeners.add(listener)
      if (sceListeners.size === 1) window.addEventListener?.('storage', onSceStorage)
      return () => {
        sceListeners.delete(listener)
        if (sceListeners.size === 0) window.removeEventListener?.('storage', onSceStorage)
      }
    }
    const writeComposerEffect = (value) => {
      const next = isSceEffect(value) ? value : SCE_DEFAULT
      try {
        window.localStorage.setItem(SCE_KEY, next)
        sessionEffect = undefined
      } catch {
        sessionEffect = next
      }
      sceNotify()
    }

    function useComposerEffect(useMediaQuery) {
      const effect = React.useSyncExternalStore(subscribeComposerEffect, readComposerEffect)
      return useMediaQuery('(prefers-reduced-motion: reduce)') ? 'off' : effect
    }

    /* Reuse the same seeded elements across renders. CSS animates them. */
    function sceRandom(seed) {
      let state = seed >>> 0
      return () => {
        state = (state + 0x6d2b79f5) >>> 0
        let t = state
        t = Math.imul(t ^ (t >>> 15), t | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
      }
    }
    const sceNum = (value, digits) => Number(value.toFixed(digits))
    const sceRange = (rnd, min, max, digits) => sceNum(min + (max - min) * rnd(), digits)
    function particles(className, count, seed, style) {
      const rnd = sceRandom(seed)
      return Array.from({ length: count }, (_, key) => h('i', { key, className, style: style(rnd) }))
    }

    const SCE_PARTICLES = {
      stars: particles('sce-p sce-stars', 20, 0x57a2, rnd => ({
        '--sce-x': `${sceRange(rnd, 3, 96, 1)}%`,
        '--sce-y': `${sceRange(rnd, 5, 88, 1)}%`,
        '--sce-size': `${sceRange(rnd, 3.5, 8, 1)}px`,
        '--sce-dur': `${sceRange(rnd, 2.4, 6.2, 2)}s`,
        '--sce-delay': `-${sceRange(rnd, 0, 6.2, 2)}s`,
        '--sce-rot': String(sceRange(rnd, 0, 90, 0)),
        '--sce-o': String(sceRange(rnd, 0.5, 0.95, 2)),
      })),
      bubbles: particles('sce-p sce-bubbles', 16, 0xb0bb1e, rnd => ({
        '--sce-x': `${sceRange(rnd, 4, 95, 1)}%`,
        '--sce-size': `${sceRange(rnd, 7, 19, 1)}px`,
        '--sce-dur': `${sceRange(rnd, 6, 13.5, 2)}s`,
        '--sce-delay': `-${sceRange(rnd, 0, 13.5, 2)}s`,
        '--sce-drift': `${sceRange(rnd, -14, 14, 1)}px`,
        '--sce-o': String(sceRange(rnd, 0.3, 0.6, 2)),
      })),
      rain: particles('sce-p sce-rain', 24, 0x7a1a, rnd => ({
        '--sce-x': `${sceRange(rnd, 0, 100, 1)}%`,
        '--sce-len': `${sceRange(rnd, 8, 20, 1)}px`,
        '--sce-w': `${sceRange(rnd, 1, 1.6, 1)}px`,
        '--sce-dur': `${sceRange(rnd, 0.7, 1.5, 2)}s`,
        '--sce-delay': `-${sceRange(rnd, 0, 1.5, 2)}s`,
        '--sce-drift': `${sceRange(rnd, 10, 30, 1)}px`,
        '--sce-tilt': `${sceRange(rnd, -16, -8, 0)}deg`,
        '--sce-o': String(sceRange(rnd, 0.3, 0.6, 2)),
      })),
    }

    const SCE_SKY_PARTICLES = particles('sce-flake', 56, 0x5c1, rnd => {
      const duration = 8 + rnd() * 14
      return {
        '--sce-x': `${sceNum(rnd() * 100, 1)}%`,
        '--sce-size': `${sceNum(0.8 + rnd() ** 2.1 * 3.4, 1)}px`,
        '--sce-dur': `${sceNum(duration, 2)}s`,
        '--sce-delay': `-${sceNum(rnd() * duration, 2)}s`,
        '--sce-drift': `${sceNum((rnd() - 0.5) * 30, 1)}px`,
        '--sce-o': String(sceNum(0.25 + rnd() * 0.7, 2)),
      }
    })

    /* Join adjacent peaks at their midpoint for a soft, continuous drift.
     * The open path fills down to the edge without stroking the baseline. */
    const SCE_CREST_PATH = (() => {
      const rnd = sceRandom(0xc0ffee)
      let d = 'M0 14'
      let y = 14
      for (let x = 0; x < 1000; x += 20) {
        const taper = Math.min(1, (x + 20) / 80, (980 - x) / 80)
        const next = 14 - (2 + rnd() * 7) * taper
        d += `Q${x} ${sceNum(y, 1)} ${x + 10} ${sceNum((y + next) / 2, 1)}`
        y = next
      }
      return `${d}L1000 14`
    })()

    /* Draw in CSS pixels. The crystal stems grow from both edges and split
     * at roughly 60°. Batch the facets and grains into three paths per corner. */
    function makeFrost(corner, seed, width, height) {
      const rnd = sceRandom(seed)
      const point = (x, y) => `${sceNum(x, 1)} ${sceNum(y, 1)}`
      let ice = ''
      let glints = ''
      let grains = ''
      function crystal(x, y, angle, length, thickness) {
        const dx = Math.cos(angle)
        const dy = Math.sin(angle)
        const spine = `M${point(x, y)}L${point(x + length * dx, y + length * dy)}`
        ice += `${spine}L${point(x - dy * thickness, y + dx * thickness)}Z`
        glints += `${spine}L${point(x + dy * thickness * .6, y - dx * thickness * .6)}Z`
        if (thickness < .35) return
        for (const side of [-1, 1]) {
          for (let d = 1 + rnd() * 3; d < length - 2; d += 2 + rnd() * 3) {
            const size = Math.min(11, (length - d) * .6) * (.25 + rnd() * .75)
            crystal(x + dx * d, y + dy * d, angle + side * (1 + rnd() * .12), size, thickness * .52)
          }
        }
      }
      for (let i = 0; i < 4; i++) {
        crystal(5, 5, (i + rnd()) * Math.PI / 8, 18 + rnd() * 21, .85)
      }
      for (let x = 12; x < width; x += 5 + rnd() * 12) {
        crystal(x, 0, 1 + rnd() * .8, (7 + rnd() * 21) * (1 - .65 * x / width), .65)
      }
      for (let y = 14; y < height; y += 6 + rnd() * 9) {
        crystal(0, y, rnd() * .55 - .15, 9 + rnd() * 20, .65)
      }
      for (let i = 0; i < width * 3; i++) {
        const r = sceNum(.2 + rnd() ** 3 * .55, 1)
        grains += `M${point(width * rnd() ** 2, height * rnd() ** 1.5)}l${r} ${r}l${-r} ${r}l${-r} ${-r}Z`
      }
      return h('svg', { key: corner, className: `sce-frost sce-frost-${corner}`, width, height },
        h('path', { d: ice }),
        h('path', { d: glints, fill: 'white' }),
        h('path', { d: grains, opacity: .75 }),
      )
    }

    const SCE_FROST = [
      makeFrost('tr', 0x51e0c1, 156, 72),
      makeFrost('bl', 0x51e0b1, 68, 43),
      makeFrost('br', 0x51e0a1, 62, 40),
    ]

    const SCE_SNOW_COLORS = `
  --sce-blue:var(--dsw-alias-state-business-primary,var(--dsw-alias-brand-primary));
  --sce-snow:light-dark(color-mix(in srgb,var(--sce-blue) 44%,var(--dsw-alias-bg-base)),color-mix(in srgb,var(--sce-blue) 18%,white));
    `
    const SCE_SKY_CSS = `
.sce-sky-dock{position:relative;height:0;margin-top:calc(-1 * var(--dsh-composer-stack-gap));pointer-events:none}
.sce-sky{${SCE_SNOW_COLORS}--sce-sky-h:80px;position:absolute;left:50%;bottom:calc(-1 * var(--dsh-composer-stack-gap));transform:translateX(-50%);width:min(calc(100% - 2 * var(--dsh-composer-side-clearance)),var(--dsh-composer-card-max-width));height:var(--sce-sky-h);overflow:hidden;pointer-events:none;z-index:3}
[data-queue-dock]:has(~ .sce-sky-dock){position:relative;z-index:2}
.sce-flake{position:absolute;top:0;left:var(--sce-x);width:var(--sce-size);height:var(--sce-size);border-radius:50%;corner-shape:round;background:var(--sce-snow);opacity:0;animation:sce-dust-fall var(--sce-dur) linear var(--sce-delay) infinite both}
@keyframes sce-dust-fall{0%{transform:translate3d(0,-10px,0);opacity:0}6%{opacity:var(--sce-o)}88%{opacity:var(--sce-o)}100%{transform:translate3d(var(--sce-drift),calc(var(--sce-sky-h) + 16px),0);opacity:0}}
@media (prefers-reduced-motion:reduce){.sce-sky-dock{display:none}}
    `

    const SCE_CSS = `
[data-composer-card]:has(.sce-fx){isolation:isolate}
.sce-root{
  --sce-ice:light-dark(color-mix(in srgb,var(--dsw-alias-state-business-primary) 42%,var(--dsw-alias-bg-base)),var(--dsw-alias-label-primary));
  --sce-star:light-dark(var(--dsw-alias-state-warn-primary),var(--dsw-alias-state-warn-secondary,var(--dsw-alias-state-warn-primary)));
  --sce-gleam:light-dark(var(--dsw-alias-label-primary-foreground),var(--dsw-alias-label-primary));
  position:absolute;top:0;left:0;width:100%;height:0;z-index:-1;pointer-events:none
}
.sce-root[data-sce-effect="snow"]{${SCE_SNOW_COLORS}}
.sce-root[data-sce-effect="snow"]::before{content:"";position:absolute;left:0;bottom:0;width:100%;height:20px;background:linear-gradient(transparent,var(--dsw-alias-bg-base))}
.sce-crest{position:absolute;bottom:0;left:30px;width:calc(100% - 60px);height:14px;display:block;fill:var(--sce-snow);fill-opacity:.36;stroke:var(--sce-snow);stroke-opacity:.7;stroke-width:.8}
.sce-fx{box-sizing:border-box;position:absolute;top:0;left:0;width:100%;height:var(--sce-h,0px);z-index:-1;overflow:hidden;border-radius:var(--dsw-radius-panel);pointer-events:none;user-select:none;-webkit-user-select:none;contain:strict}
.sce-frost{
  position:absolute;display:block;
  fill:light-dark(color-mix(in srgb,var(--sce-blue) 50%,var(--dsw-alias-label-secondary)),color-mix(in srgb,var(--sce-blue) 45%,white));
  --sce-rime:color-mix(in srgb,var(--sce-snow) 18%,transparent);
  background:radial-gradient(ellipse 70% 90% at 0 0,color-mix(in srgb,var(--sce-snow) 32%,transparent),transparent),
    linear-gradient(var(--sce-rime),transparent 15px),linear-gradient(90deg,var(--sce-rime),transparent 12px);
  mask-image:radial-gradient(ellipse 100% 100% at 0 0,#000 8%,#0008 47%,transparent);
  animation:sce-frost-reveal .9s ease-out
}
@keyframes sce-frost-reveal{from{opacity:0}}
.sce-frost-br{right:0;bottom:0;transform:scale(-1);opacity:.36}
.sce-frost-bl{left:0;bottom:0;transform:scaleY(-1);opacity:.6}
.sce-frost-tr{right:0;top:0;transform:scaleX(-1);opacity:.72}
.sce-p{position:absolute;display:block;pointer-events:none}
.sce-stars{top:var(--sce-y);left:var(--sce-x);width:var(--sce-size);height:var(--sce-size);background:var(--sce-star);clip-path:polygon(50% 0%,60% 40%,100% 50%,60% 60%,50% 100%,40% 60%,0% 50%,40% 40%);animation:sce-twinkle var(--sce-dur) ease-in-out var(--sce-delay) infinite both}
@keyframes sce-twinkle{0%,100%{opacity:calc(var(--sce-o) * .15);transform:scale(.5) rotate(0deg)}50%{opacity:var(--sce-o);transform:scale(1) rotate(calc(var(--sce-rot) * 1deg))}}
.sce-bubbles{box-sizing:border-box;top:100%;left:var(--sce-x);width:var(--sce-size);height:var(--sce-size);border:1px solid color-mix(in srgb,var(--sce-ice) 70%,transparent);border-radius:50%;corner-shape:round;background:radial-gradient(circle at 32% 30%,color-mix(in srgb,var(--sce-gleam) 80%,transparent) 0%,color-mix(in srgb,var(--sce-gleam) 80%,transparent) 9%,transparent 32%),color-mix(in srgb,var(--sce-ice) 10%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--sce-ice) 16%,transparent);animation:sce-bubble-rise var(--sce-dur) ease-in-out var(--sce-delay) infinite both}
@keyframes sce-bubble-rise{0%{transform:translate3d(0,0,0) scale(.86);opacity:0}10%{opacity:var(--sce-o)}25%{transform:translate3d(var(--sce-drift),calc((var(--sce-h) + 24px) * -.25),0) scale(.96)}50%{transform:translate3d(0,calc((var(--sce-h) + 24px) * -.5),0) scale(1)}75%{transform:translate3d(calc(var(--sce-drift) * -.6),calc((var(--sce-h) + 24px) * -.75),0) scale(1.03)}88%{opacity:var(--sce-o)}100%{transform:translate3d(0,calc((var(--sce-h) + 24px) * -1),0) scale(1.08);opacity:0}}
.sce-rain{top:-24px;left:var(--sce-x);width:var(--sce-w);height:var(--sce-len);border-radius:999px;corner-shape:round;background:linear-gradient(to bottom,transparent,var(--sce-ice));animation:sce-rain-fall var(--sce-dur) linear var(--sce-delay) infinite both}
@keyframes sce-rain-fall{0%{transform:translate3d(0,0,0) rotate(var(--sce-tilt));opacity:0}12%{opacity:var(--sce-o)}82%{opacity:var(--sce-o)}100%{transform:translate3d(var(--sce-drift),calc(var(--sce-h) + 30px),0) rotate(var(--sce-tilt));opacity:0}}
@media (prefers-reduced-motion:reduce){.sce-root{display:none}}
    `

    /* Same cell rhythm as the FontSizeRow: title + one-line description on the
     * left, the control on the right, a hairline under the row. The host group
     * strips the last row's divider itself. */
    const SCE_SETTING_CSS = `
.sce-setting{display:flex;align-items:center;gap:8px;padding:16px 0;border-bottom:0.5px solid var(--dsw-alias-border-l2)}
.sce-setting-text{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px;padding-right:48px}
.sce-setting-title{font-size:14px;font-weight:400;line-height:22px;color:var(--dsw-alias-label-primary)}
.sce-setting-desc{margin:0;font-size:12px;font-weight:400;line-height:18px;color:var(--dsw-alias-label-tertiary)}
.sce-setting-control{flex:none;display:inline-flex;align-items:center}
.sce-select{box-sizing:border-box;height:36px;min-width:132px;padding:0 10px;border:0.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);font:inherit;font-size:14px;line-height:22px;cursor:pointer}
.sce-select:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px}
@media (hover:hover){.sce-select:hover{border-color:var(--dsw-alias-border-l3);background:var(--dsw-alias-interactive-bg-hover)}}
@media (max-width:640px){.sce-setting{flex-wrap:wrap}.sce-setting-text{padding-right:0}}
    `

    /**
     * The decorative layer. The overlay anchor is the composer card's first
     * child and is zero-height (inset:0 0 auto), so the layer is absolutely
     * positioned at its top-left and takes its height from the card itself:
     * `--sce-h` is measured from `[data-composer-card]` before a ResizeObserver
     * starts watching it (auto-grow, attachments, window resizes). The custom
     * property drives every keyframe's vertical travel.
     */
    function ComposerEffects({ useMediaQuery }) {
      const effect = useComposerEffect(useMediaQuery)
      const active = effect !== 'off'
      const rootRef = React.useRef(null)
      const snowfall = effect === 'snow'

      React.useLayoutEffect(() => {
        if (!active) return
        const root = rootRef.current
        const card = root?.closest('[data-composer-card]') ?? root?.parentElement?.parentElement
        if (!card) return
        const setHeight = height => root.style.setProperty('--sce-h', `${height}px`)
        setHeight(card.offsetHeight)
        if (typeof ResizeObserver !== 'function') return
        const observer = new ResizeObserver(([entry]) => setHeight(entry.borderBoxSize?.[0]?.blockSize ?? card.offsetHeight))
        observer.observe(card, { box: 'border-box' })
        return () => observer.disconnect()
      }, [active])

      if (!active) return null
      return h(
        'div',
        { ref: rootRef, className: 'sce-root', 'data-sce-effect': effect, 'aria-hidden': 'true' },
        h('style', { key: 'sce-css' }, SCE_CSS),
        snowfall && h(
          'svg',
          {
            key: 'sce-crest', className: 'sce-crest', viewBox: '0 0 1000 14',
            preserveAspectRatio: 'none', 'aria-hidden': 'true',
          },
          h('path', { d: SCE_CREST_PATH }),
        ),
        h(
          'div',
          { className: 'sce-fx', 'data-sce-effect': effect, 'aria-hidden': 'true' },
          snowfall ? SCE_FROST : SCE_PARTICLES[effect],
        ),
      )
    }

    /**
     * Falling snow lives in the `conversation.input.dock` list, after the queue
     * dock, instead of inside the card's stacking context. That lets a queued
     * message card cover the snowdrift crest while these flakes stay above it,
     * and keeps the sky above the card's top edge without taking layout space.
     * The zero-height wrapper cancels the flex gap it adds; its bottom edge is
     * the card's top edge, where the absolutely positioned sky is anchored.
     */
    function ComposerEffectsSky({ useMediaQuery }) {
      if (useComposerEffect(useMediaQuery) !== 'snow') return null
      return h(
        'div',
        { className: 'sce-sky-dock', 'aria-hidden': 'true' },
        h('style', { key: 'sce-sky-css' }, SCE_SKY_CSS),
        h('div', { key: 'sce-sky', className: 'sce-sky' }, SCE_SKY_PARTICLES),
      )
    }

    /** Settings → General → Preferences: title + description left, select right. */
    function ComposerEffectsSetting({ t }) {
      const effect = React.useSyncExternalStore(subscribeComposerEffect, readComposerEffect)
      return h(
        'div',
        { className: 'sce-setting' },
        h('style', { key: 'sce-setting-css' }, SCE_SETTING_CSS),
        h(
          'div',
          { className: 'sce-setting-text' },
          h('div', { className: 'sce-setting-title' }, t('title')),
          h('p', { className: 'sce-setting-desc' }, t('description')),
        ),
        h(
          'div',
          { className: 'sce-setting-control' },
          h(
            'select',
            {
              className: 'sce-select',
              value: effect,
              'aria-label': t('label'),
              onChange: (event) => { writeComposerEffect(event.target.value) },
            },
            SCE_EFFECTS.map((id) => h('option', { key: id, value: id }, t(`option.${id}`))),
          ),
        ),
      )
    }

    /** The client plugin for this package: the atmosphere layer + its settings row. */
    const ComposerEffectsPlugin = {
      name: 'composer-effects-silicon-based',
      inject: ['slots', 'locale'],
      apply(pctx) {
        pctx.effect(
          () => pctx.locale.register(SCE_NS, SCE_DICTIONARIES),
          'composer-effects-silicon-based: dictionaries',
        )
        pctx.slots.inject('conversation.input.overlay', () => pctx.slots.register({
          name: 'conversation.input.overlay',
          id: 'composer-effects-silicon-based',
          // Before the built-in occupants (slash-menu is 0): it is only the
          // card's backdrop, not a control.
          order: -10,
          locale: SCE_NS,
        }, ComposerEffects))
        pctx.slots.inject('conversation.input.dock', () => pctx.slots.register({
          name: 'conversation.input.dock',
          id: 'composer-effects-silicon-based-sky',
          // After the queue dock (20): the sky layer uses z-index above it.
          order: 30,
          locale: SCE_NS,
        }, ComposerEffectsSky))
        pctx.slots.inject('settings.general.item', () => pctx.slots.register({
          name: 'settings.general.item',
          id: 'composer-effects-silicon-based',
          // After Appearance (10) and Font size (11).
          order: 12,
          locale: SCE_NS,
        }, ComposerEffectsSetting))
      },
    }

    return ComposerEffectsPlugin
  },
})
