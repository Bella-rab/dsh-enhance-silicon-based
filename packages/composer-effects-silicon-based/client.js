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
        description: 'Adds optional seasonal atmosphere around the composer: snowfall, starlight, bubbles, or rain. Pauses when reduced motion is preferred.',
        label: 'Seasonal & holiday atmosphere',
        'option.off': 'Off',
        'option.snow': 'Snow',
        'option.stars': 'Starlight',
        'option.bubbles': 'Bubbles',
        'option.rain': 'Rain',
      },
      zh: {
        title: '季节&节日氛围',
        description: '为输入框周围铺一层可选的季节氛围：落雪、星光、气泡或雨滴。系统开启「减少动态效果」时自动暂停。',
        label: '季节&节日氛围',
        'option.off': '关闭',
        'option.snow': '落雪',
        'option.stars': '星光',
        'option.bubbles': '气泡',
        'option.rain': '雨滴',
      },
    }

    /* The chosen effect is one user preference, kept where DSH keeps its other
     * UI state (localStorage). Reads are whitelisted so a stale or hand-edited
     * value falls back to the default; `sceMemory` mirrors the last known
     * value for realms whose storage throws. */
    let sceMemory = SCE_DEFAULT
    const isSceEffect = (value) => SCE_EFFECTS.includes(value)

    const readComposerEffect = () => {
      try {
        const raw = window.localStorage?.getItem(SCE_KEY)
        const value = isSceEffect(raw) ? raw : SCE_DEFAULT
        sceMemory = value
        return value
      } catch {
        return sceMemory
      }
    }
    const sceListeners = new Set()
    const sceNotify = () => { for (const listener of Array.from(sceListeners)) listener() }
    const onSceStorage = (event) => {
      // `key === null` means storage.clear(): re-read either way.
      if (event.key === null || event.key === undefined || event.key === SCE_KEY) sceNotify()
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
      sceMemory = next
      try {
        window.localStorage?.setItem(SCE_KEY, next)
      } catch {
        // Storage can be unavailable in a sandboxed realm; this run still uses `sceMemory`.
      }
      sceNotify()
    }

    /* reduced-motion is both a CSS guard (SCE_CSS) and this JS query: the
     * layer renders nothing at all when the query matches, and follows a
     * change without a reload. A harness without matchMedia simply gets false. */
    const SCE_REDUCED_QUERY = '(prefers-reduced-motion: reduce)'
    const scePrefersReducedMotion = () => {
      try {
        return typeof window.matchMedia === 'function' && window.matchMedia(SCE_REDUCED_QUERY).matches === true
      } catch {
        return false
      }
    }
    const subscribeSceReducedMotion = (listener) => {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {}
      let query
      try { query = window.matchMedia(SCE_REDUCED_QUERY) } catch { return () => {} }
      if (typeof query?.addEventListener === 'function') {
        query.addEventListener('change', listener)
        return () => query.removeEventListener('change', listener)
      }
      // Safari before 14 only had the legacy listener pair.
      if (typeof query?.addListener === 'function') {
        query.addListener(listener)
        return () => query.removeListener(listener)
      }
      return () => {}
    }

    /* Particle descriptors are generated once at module load from a tiny seeded
     * PRNG, so re-rendering (typing, a theme switch, another window) never
     * reshuffles the layout. Each descriptor is a set of CSS custom properties
     * consumed by SCE_CSS; the keyframes only animate transform and opacity. */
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
    const SCE_COUNTS = { snow: 0, stars: 20, bubbles: 16, rain: 24 }

    const SCE_PARTICLES = {
      snow: (() => {
        const rnd = sceRandom(0x5f0a)
        return Array.from({ length: SCE_COUNTS.snow }, () => ({
          '--sce-x': `${sceRange(rnd, 2, 98, 1)}%`,
          '--sce-size': `${sceRange(rnd, 1.4, 4.4, 1)}px`,
          '--sce-dur': `${sceRange(rnd, 6.5, 15, 2)}s`,
          '--sce-delay': `-${sceRange(rnd, 0, 15, 2)}s`,
          '--sce-drift': `${sceRange(rnd, -22, 22, 1)}px`,
          '--sce-rot': `${sceRange(rnd, -260, 260, 0)}deg`,
          '--sce-o': String(sceRange(rnd, 0.25, 0.7, 2)),
        }))
      })(),
      stars: (() => {
        const rnd = sceRandom(0x57a2)
        return Array.from({ length: SCE_COUNTS.stars }, () => ({
          '--sce-x': `${sceRange(rnd, 3, 96, 1)}%`,
          '--sce-y': `${sceRange(rnd, 5, 88, 1)}%`,
          '--sce-size': `${sceRange(rnd, 3.5, 8, 1)}px`,
          '--sce-dur': `${sceRange(rnd, 2.4, 6.2, 2)}s`,
          '--sce-delay': `-${sceRange(rnd, 0, 6.2, 2)}s`,
          '--sce-rot': String(sceRange(rnd, 0, 90, 0)),
          '--sce-o': String(sceRange(rnd, 0.5, 0.95, 2)),
        }))
      })(),
      bubbles: (() => {
        const rnd = sceRandom(0xb0bb1e)
        return Array.from({ length: SCE_COUNTS.bubbles }, () => ({
          '--sce-x': `${sceRange(rnd, 4, 95, 1)}%`,
          '--sce-size': `${sceRange(rnd, 7, 19, 1)}px`,
          '--sce-dur': `${sceRange(rnd, 6, 13.5, 2)}s`,
          '--sce-delay': `-${sceRange(rnd, 0, 13.5, 2)}s`,
          '--sce-drift': `${sceRange(rnd, -14, 14, 1)}px`,
          '--sce-o': String(sceRange(rnd, 0.3, 0.6, 2)),
        }))
      })(),
      rain: (() => {
        const rnd = sceRandom(0x7a1a)
        return Array.from({ length: SCE_COUNTS.rain }, () => ({
          '--sce-x': `${sceRange(rnd, 0, 100, 1)}%`,
          '--sce-len': `${sceRange(rnd, 8, 20, 1)}px`,
          '--sce-w': `${sceRange(rnd, 1, 1.6, 1)}px`,
          '--sce-dur': `${sceRange(rnd, 0.7, 1.5, 2)}s`,
          '--sce-delay': `-${sceRange(rnd, 0, 1.5, 2)}s`,
          '--sce-drift': `${sceRange(rnd, 10, 30, 1)}px`,
          '--sce-tilt': `${sceRange(rnd, -16, -8, 0)}deg`,
          '--sce-o': String(sceRange(rnd, 0.3, 0.6, 2)),
        }))
      })(),
    }

    /* The scene has three pieces around the card: a wide "sky" of snow dust
     * drifting above the card, a wavy snowdrift crest on the card's top edge,
     * and crystal frost in the card's corners behind its content. The sky is
     * its own occupant of `conversation.input.dock` (after the queue dock), so
     * a queue card covers the crest while the flakes stay above it via z-index;
     * its wrapper is zero-height and cancels the flex gap it adds. The crest
     * and frost sit inside the card's stacking context (an isolated card; see
     * SCE_CSS) and are measured from the card. All colors are theme tokens;
     * the light/dark choice goes through light-dark() over variables. */
    const SCE_SKY_PARTICLES = (() => {
      const rnd = sceRandom(0x5c1)
      return Array.from({ length: 56 }, () => {
        const duration = 8 + rnd() * 14
        return {
          '--sce-x': `${sceNum(rnd() * 100, 1)}%`,
          '--sce-size': `${sceNum(0.8 + Math.pow(rnd(), 2.1) * 3.4, 1)}px`,
          '--sce-dur': `${sceNum(duration, 2)}s`,
          '--sce-delay': `-${sceNum(rnd() * duration, 2)}s`,
          '--sce-drift': `${sceNum((rnd() - 0.5) * 30, 1)}px`,
          '--sce-o': String(sceNum(0.25 + rnd() * 0.7, 2)),
        }
      })
    })()

    /* One wavy snowdrift path (viewBox 1000x14), stretched across the card
     * width: a soft fill plus a hairline on the same silhouette. */
    const SCE_CREST_PATH = (() => {
      const rnd = sceRandom(0xc0ffee)
      const WIDTH = 1000
      const BASE = 13
      let x = 0
      let d = `M0 ${BASE}`
      while (x < WIDTH - 1) {
        const step = 12 + rnd() * 20
        const end = Math.min(WIDTH, x + step)
        // Taper both ends into the card edge instead of cutting the ribbon off.
        const taper = Math.min(1, x / 60, (WIDTH - x) / 60)
        const top = BASE - (4 + rnd() * 4.5) * taper
        const mid = BASE - (5 + rnd() * 3.5) * taper
        d += ` Q ${sceNum(x + step * 0.42, 1)} ${sceNum(mid, 1)} ${sceNum(end, 1)} ${sceNum(top, 1)}`
        x = end
      }
      return `${d} L${WIDTH} ${BASE} Z`
    })()

    /* Corner frost: feathery fern-like frost. Each corner gets its own
     * generated fronds — a spine with short alternating branchlets and a twig
     * level — plus a few small fronds along its two edge axes and its own
     * dust. Seeds differ per corner so no two corners repeat one silhouette.
     * Paths stay authored for the top-left corner and are mirrored with CSS
     * transforms; the reveal animation grows a circle from that origin. */
    const makeFrostPaths = (seed) => {
      const rnd = sceRandom(seed)
      const layers = [[], [], []]
      const add = (level, x1, y1, x2, y2) => {
        layers[level].push(`M${sceNum(x1, 1)} ${sceNum(y1, 1)}L${sceNum(x2, 1)} ${sceNum(y2, 1)}`)
      }
      const frond = (x, y, angle, length, level) => {
        let remaining = length
        let index = 0
        const stepLength = 4 + rnd() * 2.5
        while (remaining > 1.5) {
          const step = Math.min(remaining, stepLength)
          const sway = (rnd() - 0.5) * 0.22
          const nx = x + Math.cos(angle + sway) * step
          const ny = y + Math.sin(angle + sway) * step
          add(level, x, y, nx, ny)
          if (level < 2 && remaining > 6 && index % 2 === 1) {
            const side = index % 4 === 1 ? 1 : -1
            const branchLength = (0.28 + rnd() * 0.42) * Math.min(remaining, 60) * (0.55 + rnd() * 0.5)
            frond(nx, ny, angle + side * (0.85 + rnd() * 0.35), branchLength, level + 1)
          }
          x = nx
          y = ny
          remaining -= step
          index += 1
        }
      }
      const arms = 4 + Math.floor(rnd() * 3)
      for (let i = 0; i < arms; i += 1) {
        const angle = ((i + 0.2 + rnd() * 0.6) / arms) * Math.PI / 2
        frond(0, 0, angle, 55 + rnd() * 150, 0)
      }
      for (let i = 0, edges = 2 + Math.floor(rnd() * 3); i < edges; i += 1) {
        frond(20 + rnd() * 100, 0, Math.PI / 2 + (rnd() - 0.5) * 0.5, 20 + rnd() * 50, 1)
      }
      for (let i = 0, edges = 2 + Math.floor(rnd() * 3); i < edges; i += 1) {
        frond(0, 20 + rnd() * 80, (rnd() - 0.5) * 0.5, 20 + rnd() * 40, 1)
      }
      return layers.map((parts) => parts.join(''))
    }

    const makeFrostDots = (seed) => {
      const rnd = sceRandom(seed)
      return Array.from({ length: 18 }, () => {
        const angle = rnd() * Math.PI * 0.5
        const reach = Math.pow(rnd(), 0.65)
        return {
          x: sceNum(Math.cos(angle) * 230 * reach, 1),
          y: sceNum(Math.sin(angle) * 150 * reach, 1),
          r: sceNum(0.35 + rnd() * 1.05, 2),
        }
      })
    }

    /* One independent seed pair per corner. */
    const SCE_FROST = {
      br: { paths: makeFrostPaths(0x51e0a1), dots: makeFrostDots(0x51e0a2) },
      bl: { paths: makeFrostPaths(0x51e0b1), dots: makeFrostDots(0x51e0b2) },
      tr: { paths: makeFrostPaths(0x51e0c1), dots: makeFrostDots(0x51e0c2) },
    }

    const SCE_CSS = `
[data-composer-card]:has(.sce-fx){isolation:isolate}
.sce-root,.sce-sky{--sce-sky-h:80px}
.sce-root{--sce-ice:light-dark(color-mix(in srgb,var(--dsw-alias-state-business-primary) 42%,var(--dsw-alias-bg-base)),var(--dsw-alias-label-primary));--sce-star:light-dark(var(--dsw-alias-state-warn-primary),var(--dsw-alias-state-warn-secondary));--sce-gleam:light-dark(var(--dsw-alias-label-primary-foreground),var(--dsw-alias-label-primary));position:absolute;top:0;left:0;width:100%;height:0;z-index:-1;pointer-events:none;--sce-crest-h:14px;}
.sce-fade{position:absolute;left:0;bottom:0;width:100%;height:calc(var(--sce-sky-h, 80px) / 3);pointer-events:none;background:linear-gradient(180deg,color-mix(in srgb,var(--dsw-alias-bg-base) 0%,transparent) 0px,color-mix(in srgb,var(--dsw-alias-bg-base) 45%,transparent) 45%,color-mix(in srgb,var(--dsw-alias-bg-base) 80%,transparent) 78%,var(--dsw-alias-bg-base) 100%)}
.sce-sky-dock{position:relative;height:0;margin-top:calc(-1 * var(--dsh-composer-stack-gap));pointer-events:none}
.sce-sky{--sce-ice:light-dark(color-mix(in srgb,var(--dsw-alias-state-business-primary) 42%,var(--dsw-alias-bg-base)),var(--dsw-alias-label-primary));position:absolute;left:50%;bottom:calc(-1 * var(--dsh-composer-stack-gap));transform:translateX(-50%);width:min(calc(100% - 2 * var(--dsh-composer-side-clearance)),var(--dsh-composer-card-max-width));height:var(--sce-sky-h);overflow:hidden;pointer-events:none;z-index:3}
[data-queue-dock]{position:relative;z-index:2}
.sce-flake{position:absolute;top:0;left:var(--sce-x);width:var(--sce-size);height:var(--sce-size);border-radius:50%;corner-shape:round;background:var(--sce-ice);opacity:0;animation:sce-dust-fall var(--sce-dur) linear var(--sce-delay) infinite both}
@keyframes sce-dust-fall{0%{transform:translate3d(0,-10px,0);opacity:0}6%{opacity:var(--sce-o)}88%{opacity:var(--sce-o)}100%{transform:translate3d(var(--sce-drift),calc(var(--sce-sky-h) + 16px),0);opacity:0}}
.sce-crest{position:absolute;top:0;left:30px;width:calc(100% - 60px);height:var(--sce-crest-h,14px);display:block;transform:translateY(-100%);pointer-events:none}
.sce-crest .sce-crest-fill{fill:var(--sce-ice);opacity:.42}
.sce-crest .sce-crest-line{fill:none;stroke:var(--sce-ice);stroke-width:1;opacity:.7}
.sce-fx{box-sizing:border-box;position:absolute;top:0;left:0;width:100%;height:var(--sce-h,0px);z-index:-1;overflow:hidden;border-radius:var(--dsw-radius-panel);pointer-events:none;user-select:none;-webkit-user-select:none;contain:strict;background:linear-gradient(90deg,color-mix(in srgb,var(--sce-ice) 14%,transparent) 0,transparent 9%,transparent 88%,color-mix(in srgb,var(--sce-ice) 17%,transparent) 100%),radial-gradient(100px 70px at 100% 100%,color-mix(in srgb,var(--sce-ice) 22%,transparent),transparent 70%),radial-gradient(60px 45px at 0 100%,color-mix(in srgb,var(--sce-ice) 14%,transparent),transparent 70%)}
.sce-frost{position:absolute;display:block;color:var(--sce-ice);pointer-events:none;overflow:visible;clip-path:circle(260px at 0 0);animation:sce-frost-reveal 1.3s cubic-bezier(.22,.9,.3,1) var(--sce-frost-delay,0ms) both}
@keyframes sce-frost-reveal{from{clip-path:circle(0px at 0 0)}to{clip-path:circle(260px at 0 0)}}
.sce-frost path{fill:none;stroke:currentColor;stroke-linecap:round;stroke-linejoin:round}
.sce-frost circle{fill:var(--sce-ice);opacity:.5}
.sce-frost-br{right:0;bottom:0;width:58px;height:36px;transform:scale(-1);opacity:.55;--sce-frost-delay:60ms}
.sce-frost-bl{left:0;bottom:0;width:43px;height:27px;transform:scaleY(-1);opacity:.5;--sce-frost-delay:0ms}
.sce-frost-tr{right:0;top:0;width:90px;height:55px;transform:scaleX(-1);opacity:.42;--sce-frost-delay:140ms}
.sce-p{position:absolute;display:block;pointer-events:none;animation-fill-mode:both;animation-iteration-count:infinite}
.sce-snow{top:-12px;left:var(--sce-x);width:var(--sce-size);height:var(--sce-size);border-radius:50%;corner-shape:round;background:var(--sce-ice);box-shadow:0 0 calc(var(--sce-size) * 2.4) color-mix(in srgb,var(--sce-ice) 45%,transparent);animation:sce-snow-fall var(--sce-dur) linear var(--sce-delay) infinite both}
@keyframes sce-snow-fall{0%{transform:translate3d(0,0,0) rotate(0deg);opacity:0}8%{opacity:var(--sce-o)}50%{transform:translate3d(var(--sce-drift),calc(var(--sce-h) * .52),0) rotate(calc(var(--sce-rot) * .5))}92%{opacity:var(--sce-o)}100%{transform:translate3d(calc(var(--sce-drift) * -.6),calc(var(--sce-h) + 18px),0) rotate(var(--sce-rot));opacity:0}}
.sce-stars{top:var(--sce-y);left:var(--sce-x);width:var(--sce-size);height:var(--sce-size);background:var(--sce-star);clip-path:polygon(50% 0%,60% 40%,100% 50%,60% 60%,50% 100%,40% 60%,0% 50%,40% 40%);animation:sce-twinkle var(--sce-dur) ease-in-out var(--sce-delay) infinite both}
@keyframes sce-twinkle{0%,100%{opacity:calc(var(--sce-o) * .15);transform:scale(.5) rotate(0deg)}50%{opacity:var(--sce-o);transform:scale(1) rotate(calc(var(--sce-rot) * 1deg))}}
.sce-bubbles{box-sizing:border-box;top:100%;left:var(--sce-x);width:var(--sce-size);height:var(--sce-size);border:1px solid color-mix(in srgb,var(--sce-ice) 70%,transparent);border-radius:50%;corner-shape:round;background:radial-gradient(circle at 32% 30%,color-mix(in srgb,var(--sce-gleam) 80%,transparent) 0%,color-mix(in srgb,var(--sce-gleam) 80%,transparent) 9%,transparent 32%),color-mix(in srgb,var(--sce-ice) 10%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--sce-ice) 16%,transparent);animation:sce-bubble-rise var(--sce-dur) ease-in-out var(--sce-delay) infinite both}
@keyframes sce-bubble-rise{0%{transform:translate3d(0,0,0) scale(.86);opacity:0}10%{opacity:var(--sce-o)}25%{transform:translate3d(var(--sce-drift),calc((var(--sce-h) + 24px) * -.25),0) scale(.96)}50%{transform:translate3d(0,calc((var(--sce-h) + 24px) * -.5),0) scale(1)}75%{transform:translate3d(calc(var(--sce-drift) * -.6),calc((var(--sce-h) + 24px) * -.75),0) scale(1.03)}88%{opacity:var(--sce-o)}100%{transform:translate3d(0,calc((var(--sce-h) + 24px) * -1),0) scale(1.08);opacity:0}}
.sce-rain{top:-24px;left:var(--sce-x);width:var(--sce-w);height:var(--sce-len);border-radius:999px;corner-shape:round;background:linear-gradient(to bottom,transparent,var(--sce-ice));animation:sce-rain-fall var(--sce-dur) linear var(--sce-delay) infinite both}
@keyframes sce-rain-fall{0%{transform:translate3d(0,0,0) rotate(var(--sce-tilt));opacity:0}12%{opacity:var(--sce-o)}82%{opacity:var(--sce-o)}100%{transform:translate3d(var(--sce-drift),calc(var(--sce-h) + 30px),0) rotate(var(--sce-tilt));opacity:0}}
@media (prefers-reduced-motion:reduce){.sce-root{display:none}.sce-p{animation:none!important;opacity:0!important}}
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
    function ComposerEffects() {
      const effect = React.useSyncExternalStore(subscribeComposerEffect, readComposerEffect)
      const reduced = React.useSyncExternalStore(subscribeSceReducedMotion, scePrefersReducedMotion)
      const active = effect !== 'off' && !reduced
      const rootRef = React.useRef(null)
      const particles = React.useMemo(() => (active ? SCE_PARTICLES[effect] || [] : []), [effect, active])
      const snowfall = effect === 'snow'

      React.useEffect(() => {
        if (!active) return undefined
        const root = rootRef.current
        if (root === null || root === undefined) return undefined
        const card = typeof root.closest === 'function' ? root.closest('[data-composer-card]') : null
        const host = card ?? root.parentElement?.parentElement ?? root.parentElement ?? null
        if (host === null || host === undefined) return undefined
        const measure = () => {
          let height = 0
          if (typeof host.getBoundingClientRect === 'function') {
            const rect = host.getBoundingClientRect()
            if (rect && typeof rect.height === 'number') height = rect.height
          }
          if (!(height > 0)) height = host.clientHeight || host.offsetHeight || 0
          root.style?.setProperty('--sce-h', `${Math.max(0, Math.round(height))}px`)
        }
        // Measure before observing so the first animation frame already knows
        // the travel distances.
        measure()
        if (typeof ResizeObserver !== 'function') return undefined
        const observer = new ResizeObserver(measure)
        observer.observe(host)
        return () => { observer.disconnect() }
      }, [active])

      if (!active) return null
      return h(
        'div',
        { ref: rootRef, className: 'sce-root', 'data-sce-effect': effect, 'aria-hidden': 'true' },
        h('style', { key: 'sce-css' }, SCE_CSS),
        h('div', { key: 'sce-fade', className: 'sce-fade' }),
        snowfall && h(
          'svg',
          {
            key: 'sce-crest', className: 'sce-crest', viewBox: '0 0 1000 14',
            preserveAspectRatio: 'none', 'aria-hidden': 'true',
          },
          h('path', { key: 'fill', className: 'sce-crest-fill', d: SCE_CREST_PATH }),
          h('path', { key: 'line', className: 'sce-crest-line', d: SCE_CREST_PATH }),
        ),
        h(
          'div',
          { className: 'sce-fx', 'data-sce-effect': effect, 'aria-hidden': 'true' },
          particles.map((style, index) => h('i', { key: index, className: `sce-p sce-${effect}`, style })),
          snowfall && ['br', 'bl', 'tr'].map((corner) => h(
            'svg',
            {
              key: `sce-frost-${corner}`, className: `sce-frost sce-frost-${corner}`,
              viewBox: '0 0 260 160', 'aria-hidden': 'true',
            },
            [
              ...SCE_FROST[corner].paths.map((d, index) => h('path', { key: index, d, strokeWidth: [1, 0.7, 0.5][index] })),
              ...SCE_FROST[corner].dots.map((dot, index) => h('circle', { key: `dot-${index}`, cx: dot.x, cy: dot.y, r: dot.r })),
            ],
          )),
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
    function ComposerEffectsSky() {
      const effect = React.useSyncExternalStore(subscribeComposerEffect, readComposerEffect)
      const reduced = React.useSyncExternalStore(subscribeSceReducedMotion, scePrefersReducedMotion)
      if (effect !== 'snow' || reduced) return null
      return h(
        'div',
        { className: 'sce-sky-dock', 'aria-hidden': 'true' },
        h('style', { key: 'sce-sky-css' }, SCE_CSS),
        h(
          'div',
          { key: 'sce-sky', className: 'sce-sky' },
          SCE_SKY_PARTICLES.map((style, index) => h('i', { key: index, className: 'sce-flake', style })),
        ),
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
