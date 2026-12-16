/* Better DSH — Client half.
 *
 * Adds one red "delete session" row to the Session menu, below the built-in
 * Archive action, behind a confirmation dialog. The removal itself happens in
 * the Host half (./index.js): the browser cannot touch session files.
 *
 * DSH keeps an opened Session live for the whole app run and offers no way to
 * close one, so deleting the Session this window shows means moving the main
 * view to another Session first (`uiWorkspace.openSession`), then removing the
 * files. The Host hides the fileless live Session by archiving it, because it
 * lists live Sessions from memory until the next launch.
 *
 * The row goes through `ctx.contextMenus`, the same extension point the
 * shipped actions use, so it joins the shared popup with host keyboard
 * navigation and focus return. The dialog mounts in `shell.overlay`.
 */
window.__ModuleLoader__.load({
  id: 'dsh-enhance-silicon-based',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'silicon-based'
    // Document-relative form of the Host route registered in index.js.
    const DELETE_ROUTE = 'api/silicon-based.delete-session'

    const DICTIONARIES = {
      en: {
        action: 'Delete session',
        title: 'Delete this session?',
        body: 'Its messages are removed from disk. The interface cannot undo this.',
        cancel: 'Cancel',
        confirm: 'Delete',
        working: 'Deleting…',
        failed: 'Could not delete the session',
        errorRunning: 'This session is still running. Stop it, then delete it again.',
        errorLocked: 'Its files are still in use, so the system refused to remove them. Restart DeepSeek Harness, then delete it again.',
        close: 'Close',
      },
      zh: {
        action: '删除会话',
        title: '删除这个会话？',
        body: '它的消息记录会从磁盘移除，界面上无法撤销。',
        cancel: '取消',
        confirm: '删除',
        working: '正在删除…',
        failed: '无法删除该会话',
        errorRunning: '这个会话还在运行。先停止它，再删除。',
        errorLocked: '它的文件仍被占用，系统不允许删除。请重启 DeepSeek Harness 后再删除。',
        close: '关闭',
      },
    }

    /**
     * Refusal codes the Host answers with, mapped to this bundle's own words.
     * An unknown code keeps the Host's message, which is English only.
     */
    const REFUSALS = {
      'session-running': 'errorRunning',
      'session-locked': 'errorLocked',
    }

    // Copied from the host Modal (dsh-client-ui-primitives Modal.module.css) and
    // Button.module.css. A plugin may not import those packages, so the exact
    // markup, metrics and tokens are reproduced here instead.
    const styles = {
      root: {
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 'max(24px, var(--dsh-frame-overlay-top, 24px)) 24px',
      },
      mask: {
        position: 'absolute',
        inset: 'var(--dsh-frame-chrome-top, 0px) 0 0',
        backdropFilter: 'var(--dsw-mask-blur)',
        background: 'var(--dsw-alias-bg-mask-1)',
      },
      dialog: {
        boxSizing: 'border-box',
        position: 'relative',
        zIndex: 1,
        display: 'flex',
        flexDirection: 'column',
        gap: '20px',
        width: 'min(380px, 100%)',
        padding: '0 0 24px',
        overflow: 'hidden',
        border: 0,
        borderRadius: 'var(--dsw-radius-panel)',
        background: 'var(--dsw-alias-bg-layer-2)',
        boxShadow: 'var(--dsw-elevation-prominent)',
        color: 'var(--dsw-alias-label-primary)',
      },
      content: { display: 'flex', flexDirection: 'column', width: '100%' },
      header: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', padding: '22px 24px 12px' },
      title: { margin: 0, fontSize: '16px', lineHeight: '24px', fontWeight: 500, color: 'var(--dsw-alias-label-primary)' },
      close: {
        flex: 'none',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: '28px',
        height: '28px',
        padding: 0,
        border: 'none',
        borderRadius: 'var(--dsw-radius-sm)',
        background: 'transparent',
        color: 'var(--dsw-alias-label-secondary)',
        cursor: 'pointer',
      },
      description: { margin: 0, padding: '0 24px', fontSize: '14px', lineHeight: '22px', fontWeight: 400, color: 'var(--dsw-alias-label-primary)' },
      body: { display: 'flex', flexDirection: 'column', gap: '8px', minWidth: 0, marginTop: '8px', padding: '0 24px' },
      subject: { margin: 0, fontSize: '13px', lineHeight: '20px', color: 'var(--dsw-alias-label-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
      error: { margin: 0, fontSize: '12px', lineHeight: '18px', color: 'var(--dsw-alias-state-error-primary)' },
      footer: { display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '8px', padding: '0 24px' },
      // Host Button, md size, outline variant.
      button: {
        boxSizing: 'border-box',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '4px',
        height: '36px',
        padding: '0 14px',
        border: '0.5px solid transparent',
        borderRadius: 'var(--dsw-radius-md)',
        background: 'transparent',
        boxShadow: 'inset 0 0 0 var(--dsh-hairline-width, 0.5px) var(--dsh-button-outline-color, var(--dsw-alias-border-l3))',
        color: 'var(--dsw-alias-label-primary)',
        fontSize: '14px',
        lineHeight: '22px',
        cursor: 'pointer',
      },
      // Solid destructive confirm. The host has no danger-fill token, so the
      // error colour fills it and the primary foreground carries the label;
      // both are theme tokens, so dark mode adapts on its own.
      danger: {
        boxSizing: 'border-box',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '4px',
        height: '36px',
        padding: '0 14px',
        border: 'none',
        borderRadius: 'var(--dsw-radius-md)',
        background: 'var(--dsw-alias-state-error-primary)',
        color: 'var(--dsw-alias-label-primary-foreground)',
        fontSize: '14px',
        lineHeight: '22px',
        cursor: 'pointer',
      },
      // Hover/disabled states the inline style cannot express as a pseudo-class.
      dangerHover: { filter: 'brightness(0.92)' },
      buttonDisabled: { opacity: '0.4', cursor: 'not-allowed' },
    }

    /** One trash glyph for the menu row; drawn here so no Client package is imported. */
    function TrashIcon() {
      return h(
        'svg',
        { width: 15, height: 15, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', {
          d: 'M2.75 4.25h10.5M6.25 4.25V3a.75.75 0 0 1 .75-.75h2a.75.75 0 0 1 .75.75v1.25M4 4.25l.55 8.4a.9.9 0 0 0 .9.85h5.1a.9.9 0 0 0 .9-.85l.55-8.4M6.6 6.8v4.4M9.4 6.8v4.4',
          stroke: 'currentColor',
          strokeWidth: 1.2,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
      )
    }

    /** Close glyph for the dialog header, matching the host's 14px close icon. */
    function CloseIcon() {
      return h(
        'svg',
        { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', {
          d: 'M4 4l8 8M12 4l-8 8',
          stroke: 'currentColor',
          strokeWidth: 1.4,
          strokeLinecap: 'round',
        }),
      )
    }

    /** Tiny observable for the one pending deletion request. */
    function createPendingStore() {
      let value = null
      const listeners = new Set()
      const emit = () => { for (const listener of listeners) listener() }
      return {
        get: () => value,
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        request(next) { value = next; emit() },
        settle() { value = null; emit() },
      }
    }

    /**
     * One confirmation dialog; in-flight and error state die with the request.
     * `onDelete` owns the whole removal (navigation included) and rejects with a
     * user-facing message, so the dialog only paints progress and that message.
     */
    function DeleteSessionDialog({ request, onSettle, onDelete, onDeleted, t }) {
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState(null)
      const [hovering, setHovering] = React.useState(false)

      React.useEffect(() => {
        const onKey = (event) => { if (event.key === 'Escape' && !busy) onSettle() }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [busy, onSettle])

      const confirm = () => {
        setBusy(true)
        setError(null)
        Promise.resolve()
          .then(() => onDelete(request.sessionId))
          .then(() => {
            setBusy(false)
            onSettle()
            onDeleted()
          })
          .catch((reason) => {
            setBusy(false)
            setError(`${t('failed')}: ${reason instanceof Error ? reason.message : String(reason)}`)
          })
      }

      return h(
        'div',
        { style: styles.root, role: 'presentation' },
        h('div', { style: styles.mask, 'aria-hidden': true, onClick: () => { if (!busy) onSettle() } }),
        h(
          'div',
          { style: styles.dialog, role: 'dialog', 'aria-modal': 'true', 'aria-label': t('title'), tabIndex: -1 },
          h(
            'div',
            { style: styles.content },
            h(
              'div',
              { style: styles.header },
              h('h2', { style: styles.title }, t('title')),
              h('button', { type: 'button', style: styles.close, 'aria-label': t('close'), disabled: busy, onClick: onSettle }, h(CloseIcon)),
            ),
            h('p', { style: styles.description }, t('body')),
            h(
              'div',
              { style: styles.body },
              request.displayTitle ? h('p', { style: styles.subject }, request.displayTitle) : null,
              error === null ? null : h('p', { style: styles.error, role: 'alert' }, error),
            ),
          ),
          h(
            'div',
            { style: styles.footer },
            h('button', {
              type: 'button',
              style: busy ? { ...styles.button, ...styles.buttonDisabled } : styles.button,
              disabled: busy,
              onClick: onSettle,
            }, t('cancel')),
            h('button', {
              type: 'button',
              style: busy
                ? { ...styles.danger, ...styles.buttonDisabled }
                : hovering ? { ...styles.danger, ...styles.dangerHover } : styles.danger,
              disabled: busy,
              onClick: confirm,
              onMouseEnter: () => setHovering(true),
              onMouseLeave: () => setHovering(false),
            }, busy ? t('working') : t('confirm')),
          ),
        ),
      )
    }

    /* ------------------------------------------------------------------
     * Model picker — the bundle's second plugin.
     *
     * It replaces the composer model seat (`conversation.input.model`) by
     * registering at a lower priority than the shipped selector: a `single`
     * slot renders only its lowest-priority occupant, so this shadows the
     * shipped menu without touching host code (the documented
     * "shadows-shipped-ui" path). The panel is a centered overlay — search on
     * top, a provider rail on the left, the model list on the right, and a
     * thinking-effort slider at the bottom — reading the SAME shared
     * `modelDirectories` state as the /model popup, so a switch made here shows
     * up there and vice versa.
     * ------------------------------------------------------------------ */
    const MODEL_NS = 'silicon-based-model-picker'

    /* The provider rail's width is a user preference: keep it in localStorage,
     * the same place DSH stores its own UI state, so it survives reopening the
     * panel and restarting the app. Values are clamped to the drag limits. */
    const RAIL_WIDTH_KEY = 'dsh.silicon-based.model-picker.rail-width'
    const RAIL_WIDTH_DEFAULT = 176
    const RAIL_WIDTH_MIN = 110
    const RAIL_WIDTH_MAX = 360
    const clampRailWidth = (value) => Math.min(RAIL_WIDTH_MAX, Math.max(RAIL_WIDTH_MIN, value))
    const readRailWidth = () => {
      try {
        const raw = window.localStorage?.getItem(RAIL_WIDTH_KEY)
        const value = raw === null || raw === undefined ? Number.NaN : Number(raw)
        return Number.isFinite(value) ? clampRailWidth(value) : RAIL_WIDTH_DEFAULT
      } catch {
        return RAIL_WIDTH_DEFAULT
      }
    }
    const writeRailWidth = (value) => {
      try {
        window.localStorage?.setItem(RAIL_WIDTH_KEY, String(clampRailWidth(value)))
      } catch {
        // Storage can be unavailable in a sandboxed realm; the current run still keeps the width.
      }
    }

    const MODEL_DICTIONARIES = {
      en: {
        title: 'Models',
        search: 'Search models…',
        empty: 'No models available.',
        noResults: 'No matching models.',
        reasoning: 'Effort',
        loading: 'Loading models…',
        close: 'Close',
        failed: 'Could not change the model',
        inUse: 'This session is in use by another running DSH instance. Quit the others and try again.',
        select: 'Select model',
        providerAccount: 'DeepSeek Account',
        providerDefault: 'Default',
        all: 'All providers',
        resize: 'Drag to resize the provider list',
      },
      zh: {
        title: '选择模型',
        search: '搜索模型…',
        empty: '暂无可用模型',
        noResults: '没有匹配的模型',
        reasoning: '思考强度',
        loading: '正在加载模型…',
        close: '关闭',
        failed: '无法切换模型',
        inUse: '当前会话被其他正在运行的 DSH 占用，请退出其他实例后重试。',
        select: '请选择模型',
        providerAccount: 'DeepSeek 账号',
        providerDefault: '默认',
        all: '全部供应商',
        resize: '拖动调整来源栏宽度',
      },
    }

    /** Account first, official second, then catalog order (matches the host). */
    function providerRank(id) {
      return id === 'deepseek-account' ? 0 : id === 'deepseek-official' ? 1 : 2
    }
    function orderedGroups(groups) {
      return groups.slice().sort((left, right) => providerRank(left.id) - providerRank(right.id))
    }
    /* Search follows the shipped @deepseek-ai/dsh-util-text-search rules, so
     * this picker matches the /model popup:
     *   - the query splits into whitespace-separated terms and EVERY term must
     *     match some key of the model;
     *   - a fuzzy key (name, id) matches as a substring, or as a subsequence
     *     whose FIRST character sits at a word start (after a separator, at a
     *     camel-case hump, or in an unspaced script). That is what keeps
     *     "ds" from matching "MiniMax-M3.1-Flash · MiniMax Code": the "d" of
     *     "Code" is not at a word start.
     *   - a substring key (description) matches only as a contiguous string.
     *   - ranking: fuzzy prefix, then fuzzy substring, then a fuzzy
     *     subsequence (tighter alignment first), then a substring-key hit.
     */
    const WORD_CHAR = /[\p{L}\p{N}]/u
    const UPPER = /\p{Lu}/u
    const LOWER = /\p{Ll}/u
    const UNSPACED = /[\p{scx=Han}\p{scx=Hira}\p{scx=Kana}\p{scx=Hang}]/u
    const DIACRITIC = /[\u0300-\u036f]/gu
    const STROKED = { 'ø': 'o', 'ł': 'l', 'đ': 'd', 'ð': 'd', 'ı': 'i', 'ħ': 'h', 'ŧ': 't' }
    const STROKED_CHAR = /[øłđðıħŧ]/gu

    /** Width-, diacritic- and stroke-insensitive form that keeps case. */
    function stripText(value) {
      return value
        .normalize('NFKD')
        .replace(DIACRITIC, '')
        .normalize('NFKC')
        .replace(STROKED_CHAR, (char) => STROKED[char] ?? char)
    }
    const foldText = (value) => stripText(value).toLowerCase()

    /** The code point starting at UTF-16 offset `index`. */
    function codePointAt(text, index) {
      return String.fromCodePoint(text.codePointAt(index))
    }
    /** The code point ending just before UTF-16 offset `index`. */
    function codePointBefore(text, index) {
      const low = text.charCodeAt(index - 1)
      const start = low >= 0xdc00 && low <= 0xdfff && index >= 2 ? index - 2 : index - 1
      return codePointAt(text, start)
    }
    /** Whether the code point at `index` starts a word. */
    function isWordStart(text, index) {
      if (index === 0) return true
      const char = codePointAt(text, index)
      const previous = codePointBefore(text, index)
      return !WORD_CHAR.test(previous) || UNSPACED.test(char) || (UPPER.test(char) && LOWER.test(previous))
    }

    /** One fuzzy key: its folded text plus the offsets that start a word. */
    function prepareKey(value) {
      const stripped = stripText(value)
      const starts = []
      let index = 0
      for (const char of stripped) {
        if (isWordStart(stripped, index)) starts.push(index)
        index += char.length
      }
      return { folded: stripped.toLowerCase(), starts }
    }

    /** Whether every character of `term` occurs in `text` in order. */
    function inOrder(term, text) {
      let at = 0
      for (const char of term) {
        at = text.indexOf(char, at)
        if (at === -1) return false
        at += char.length
      }
      return true
    }

    /**
     * The tightest word-start subsequence of `key` that matches `term`.
     * @returns the alignment score in (0, 1], or undefined when no match starts at a word start.
     */
    function fuzzyNameScore(term, key) {
      if (!inOrder(term, key.folded)) return undefined
      let best
      for (const start of key.starts) {
        if (key.folded[start] !== term[0]) continue
        let matched = 0
        let last = start
        for (let index = start; index < key.folded.length && matched < term.length; index += 1) {
          if (key.folded[index] === term[matched]) {
            matched += 1
            last = index
          }
        }
        if (matched < term.length) continue
        const span = last - start + 1
        const score = Math.max(0, 1 - (span - term.length) / Math.max(span, term.length))
        if (best === undefined || score > best) best = score
      }
      return best
    }

    /** Tier bases: a fuzzy subsequence hit adds its alignment score in [0, 1]. */
    const FUZZY_PREFIX = 4
    const FUZZY_SUBSTRING = 3
    const FUZZY_SUBSEQUENCE = 2
    const SUBSTRING = 1

    /** The best score of one term over one model's keys, or undefined. */
    function termScore(term, fuzzy, substring) {
      let best
      const take = (score) => { if (best === undefined || score > best) best = score }
      for (const key of fuzzy) {
        const at = key.folded.indexOf(term)
        if (at === 0) take(FUZZY_PREFIX)
        else if (at > 0) take(FUZZY_SUBSTRING)
        else {
          const score = fuzzyNameScore(term, key)
          if (score !== undefined) take(FUZZY_SUBSEQUENCE + Math.min(score, 0.99))
        }
      }
      for (const text of substring) {
        if (text.includes(term)) take(SUBSTRING)
      }
      return best
    }

    /**
     * Rank one provider's models for a query, best first.
     * @param models - the provider's models in catalog order.
     * @param query - the user's search text.
     * @returns the matching models, ranked; the input order when the query is blank.
     */
    function rankModels(models, query) {
      const terms = query.trim().split(/\s+/u).map(foldText).filter((term) => term !== '')
      if (terms.length === 0) return models
      const ranked = []
      models.forEach((model, index) => {
        const fuzzy = []
        if (model.name) fuzzy.push(prepareKey(model.name))
        if (model.id && model.id !== model.name) fuzzy.push(prepareKey(model.id))
        const substring = model.description ? [foldText(model.description)] : []
        let score = 0
        let matchedAll = true
        for (const term of terms) {
          const hit = termScore(term, fuzzy, substring)
          if (hit === undefined) { matchedAll = false; break }
          score += hit
        }
        if (matchedAll) ranked.push({ model, score, index })
      })
      ranked.sort((left, right) => right.score - left.score || left.index - right.index)
      return ranked.map((entry) => entry.model)
    }
    function providerInitial(name) {
      return (name || '?').trim().slice(0, 1).toUpperCase()
    }

    function PickerCheckIcon() {
      return h(
        'svg',
        { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', {
          d: 'M3 8.5l3.2 3.2L13 4.8',
          stroke: 'currentColor',
          strokeWidth: 1.5,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
      )
    }
    function PickerSearchIcon() {
      return h(
        'svg',
        { width: 18, height: 18, viewBox: '0 0 18 18', fill: 'none', 'aria-hidden': true },
        h('circle', { cx: 8, cy: 8, r: 5, stroke: 'currentColor', strokeWidth: 1.4 }),
        h('path', { d: 'M11.6 11.6L15.5 15.5', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' }),
      )
    }

    /* ------------------------------------------------------------------
     * Model logos.
     *
     * Brand marks come from Iconify's `logos` and `simple-icons` sets
     * (https://icon-sets.iconify.design/logos/). Each entry keeps only the
     * path data plus the set's own viewBox, so a row can draw the mark inline
     * without a network request; `color` is the brand's own hue, and a null
     * colour paints with currentColor so the mark follows the theme.
     * ------------------------------------------------------------------ */
    const MODEL_LOGOS = {
      openai: { viewBox: '0 0 256 260', color: null, paths: ['M239.184 106.203a64.72 64.72 0 0 0-5.576-53.103C219.452 28.459 191 15.784 163.213 21.74A65.586 65.586 0 0 0 52.096 45.22a64.72 64.72 0 0 0-43.23 31.36c-14.31 24.602-11.061 55.634 8.033 76.74a64.67 64.67 0 0 0 5.525 53.102c14.174 24.65 42.644 37.324 70.446 31.36a64.72 64.72 0 0 0 48.754 21.744c28.481.025 53.714-18.361 62.414-45.481a64.77 64.77 0 0 0 43.229-31.36c14.137-24.558 10.875-55.423-8.083-76.483m-97.56 136.338a48.4 48.4 0 0 1-31.105-11.255l1.535-.87l51.67-29.825a8.6 8.6 0 0 0 4.247-7.367v-72.85l21.845 12.636c.218.111.37.32.409.563v60.367c-.056 26.818-21.783 48.545-48.601 48.601M37.158 197.93a48.35 48.35 0 0 1-5.781-32.589l1.534.921l51.722 29.826a8.34 8.34 0 0 0 8.441 0l63.181-36.425v25.221a.87.87 0 0 1-.358.665l-52.335 30.184c-23.257 13.398-52.97 5.431-66.404-17.803M23.549 85.38a48.5 48.5 0 0 1 25.58-21.333v61.39a8.29 8.29 0 0 0 4.195 7.316l62.874 36.272l-21.845 12.636a.82.82 0 0 1-.767 0L41.353 151.53c-23.211-13.454-31.171-43.144-17.804-66.405zm179.466 41.695l-63.08-36.63L161.73 77.86a.82.82 0 0 1 .768 0l52.233 30.184a48.6 48.6 0 0 1-7.316 87.635v-61.391a8.54 8.54 0 0 0-4.4-7.213m21.742-32.69l-1.535-.922l-51.619-30.081a8.39 8.39 0 0 0-8.492 0L99.98 99.808V74.587a.72.72 0 0 1 .307-.665l52.233-30.133a48.652 48.652 0 0 1 72.236 50.391zM88.061 139.097l-21.845-12.585a.87.87 0 0 1-.41-.614V65.685a48.652 48.652 0 0 1 79.757-37.346l-1.535.87l-51.67 29.825a8.6 8.6 0 0 0-4.246 7.367zm11.868-25.58L128.067 97.3l28.188 16.218v32.434l-28.086 16.218l-28.188-16.218z'] },
      claude: { viewBox: '0 0 24 24', color: '#D97757', paths: ['m4.714 15.956l4.718-2.648l.079-.23l-.08-.128h-.23l-.79-.048l-2.695-.073l-2.337-.097l-2.265-.122l-.57-.121l-.535-.704l.055-.353l.48-.321l.685.06l1.518.104l2.277.157l1.651.098l2.447.255h.389l.054-.158l-.133-.097l-.103-.098l-2.356-1.596l-2.55-1.688l-1.336-.972l-.722-.491L2 6.223l-.158-1.008l.656-.722l.88.06l.224.061l.893.686l1.906 1.476l2.49 1.833l.364.304l.146-.104l.018-.072l-.164-.274l-1.354-2.446l-1.445-2.49l-.644-1.032l-.17-.619a3 3 0 0 1-.103-.729L6.287.133L6.7 0l.995.134l.42.364l.619 1.415L9.735 4.14l1.555 3.03l.455.898l.243.832l.09.255h.159V9.01l.127-1.706l.237-2.095l.23-2.695l.08-.76l.376-.91l.747-.492l.583.28l.48.685l-.067.444l-.286 1.851l-.558 2.903l-.365 1.942h.213l.243-.242l.983-1.306l1.652-2.064l.728-.82l.85-.904l.547-.431h1.032l.759 1.129l-.34 1.166l-1.063 1.347l-.88 1.142l-1.263 1.7l-.79 1.36l.074.11l.188-.02l2.853-.606l1.542-.28l1.84-.315l.832.388l.09.395l-.327.807l-1.967.486l-2.307.462l-3.436.813l-.043.03l.049.061l1.548.146l.662.036h1.62l3.018.225l.79.522l.473.638l-.08.485l-1.213.62l-1.64-.389l-3.825-.91l-1.31-.329h-.183v.11l1.093 1.068l2.003 1.81l2.508 2.33l.127.578l-.321.455l-.34-.049l-2.204-1.657l-.85-.747l-1.925-1.62h-.127v.17l.443.649l2.343 3.521l.122 1.08l-.17.353l-.607.213l-.668-.122l-1.372-1.924l-1.415-2.168l-1.141-1.943l-.14.08l-.674 7.254l-.316.37l-.728.28l-.607-.461l-.322-.747l.322-1.476l.388-1.924l.316-1.53l.285-1.9l.17-.632l-.012-.042l-.14.018l-1.432 1.967l-2.18 2.945l-1.724 1.845l-.413.164l-.716-.37l.066-.662l.401-.589l2.386-3.036l1.439-1.882l.929-1.086l-.006-.158h-.055L4.138 18.56l-1.13.146l-.485-.456l.06-.746l.231-.243l1.907-1.312Z'] },
      anthropic: { viewBox: '0 0 24 24', color: '#D97757', paths: ['M17.304 3.541h-3.672l6.696 16.918H24Zm-10.608 0L0 20.459h3.744l1.37-3.553h7.005l1.369 3.553h3.744L10.536 3.541Zm-.371 10.223L8.616 7.82l2.291 5.945Z'] },
      gemini: { viewBox: '0 0 24 24', color: '#4285F4', paths: ['M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68q.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58a12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68q-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96q2.19.93 3.81 2.55t2.55 3.81'] },
      deepseek: { viewBox: '0 0 24 24', color: '#4D6BFE', paths: ['M23.748 4.651c-.254-.124-.364.113-.512.233c-.051.04-.094.09-.137.137c-.372.397-.806.657-1.373.626c-.829-.046-1.537.214-2.163.848c-.133-.782-.575-1.248-1.247-1.548c-.352-.155-.708-.311-.955-.65c-.172-.24-.219-.509-.305-.774c-.055-.16-.11-.323-.293-.35c-.2-.031-.278.136-.356.276c-.313.572-.434 1.202-.422 1.84c.027 1.436.633 2.58 1.838 3.393c.137.094.172.187.129.323c-.082.28-.18.553-.266.833c-.055.179-.137.218-.328.14a5.5 5.5 0 0 1-1.737-1.179c-.857-.828-1.631-1.743-2.597-2.46a12 12 0 0 0-.689-.47c-.985-.957.13-1.743.387-1.836c.27-.098.094-.433-.778-.428c-.872.003-1.67.295-2.687.685a3 3 0 0 1-.465.136a9.6 9.6 0 0 0-2.883-.101c-1.885.21-3.39 1.1-4.497 2.622C.082 8.776-.231 10.854.152 13.02c.403 2.284 1.568 4.175 3.36 5.653c1.857 1.533 3.997 2.284 6.438 2.14c1.482-.085 3.132-.284 4.994-1.86c.47.234.962.328 1.78.398c.629.058 1.235-.031 1.705-.129c.735-.155.684-.836.418-.961c-2.155-1.004-1.682-.595-2.112-.926c1.095-1.295 2.768-3.598 3.284-6.733c.05-.346.115-.834.108-1.114c-.004-.171.035-.238.23-.257a4.2 4.2 0 0 0 1.545-.475c1.397-.763 1.96-2.016 2.093-3.517c.02-.23-.004-.467-.247-.588M11.58 18.168c-2.088-1.642-3.101-2.183-3.52-2.16c-.39.024-.32.472-.234.763c.09.288.207.487.371.74c.114.167.192.416-.113.603c-.673.416-1.842-.14-1.897-.168c-1.361-.801-2.5-1.86-3.301-3.306c-.775-1.393-1.225-2.888-1.299-4.482c-.02-.385.094-.522.477-.592a4.7 4.7 0 0 1 1.53-.038c2.131.311 3.946 1.264 5.467 2.774c.868.86 1.525 1.887 2.202 2.89c.72 1.066 1.494 2.082 2.48 2.915c.348.291.626.513.892.677c-.802.09-2.14.109-3.055-.615zm1.001-6.44a.306.306 0 0 1 .415-.287a.3.3 0 0 1 .113.074a.3.3 0 0 1 .086.214c0 .17-.136.307-.308.307a.303.303 0 0 1-.306-.307m3.11 1.596c-.2.081-.4.151-.591.16a1.25 1.25 0 0 1-.798-.254c-.274-.23-.47-.358-.551-.758a1.7 1.7 0 0 1 .015-.588c.07-.327-.007-.537-.238-.727c-.188-.156-.426-.199-.689-.199a.6.6 0 0 1-.254-.078a.253.253 0 0 1-.114-.358a1 1 0 0 1 .192-.21c.356-.202.767-.136 1.146.016c.352.144.618.408 1.001.782c.392.451.462.576.685.915c.176.264.336.536.446.848c.066.194-.02.353-.25.45'] },
      minimax: { viewBox: '0 0 24 24', color: '#E5484D', paths: ['M11.43 3.92a.86.86 0 1 0-1.718 0v14.236a1.999 1.999 0 0 1-3.997 0V9.022a.86.86 0 1 0-1.718 0v3.87a1.999 1.999 0 0 1-3.997 0V11.49a.57.57 0 0 1 1.139 0v1.404a.86.86 0 0 0 1.719 0V9.022a1.999 1.999 0 0 1 3.997 0v9.134a.86.86 0 0 0 1.719 0V3.92a1.998 1.998 0 1 1 3.996 0v11.788a.57.57 0 1 1-1.139 0zm10.572 3.105a2 2 0 0 0-1.999 1.997v7.63a.86.86 0 0 1-1.718 0V3.923a1.999 1.999 0 0 0-3.997 0v16.16a.86.86 0 0 1-1.719 0V18.08a.57.57 0 1 0-1.138 0v2a1.998 1.998 0 0 0 3.996 0V3.92a.86.86 0 0 1 1.719 0v12.73a1.999 1.999 0 0 0 3.996 0V9.023a.86.86 0 1 1 1.72 0v6.686a.57.57 0 0 0 1.138 0V9.022a2 2 0 0 0-1.998-1.997'] },
      kimi: { viewBox: '0 0 24 24', color: null, paths: ['M21.765.351C22.998.351 24 1.353 24 2.586S22.998 4.82 21.765 4.82h-1.974c-.15 0-.26-.12-.26-.26V2.586A2.237 2.237 0 0 1 21.765.35M9.41 13.388l8.447-8.377c.16-.16.07-.471-.14-.471h-4.55s-.1.02-.14.06l-9.099 9.029c-.14.14-.35.02-.35-.21V4.81c0-.15-.1-.27-.221-.27H.22c-.12 0-.22.12-.22.27v18.57c0 .15.1.27.22.27h3.137c.12 0 .22-.12.22-.27v-3.79c0-.08.03-.16.08-.21l2.826-2.796c.07-.07.16-.08.241-.03l7.546 5.551a8.9 8.9 0 0 0 4.018 1.493c.12.01.23-.11.23-.27V19.76c0-.14-.08-.25-.19-.26a5.8 5.8 0 0 1-2.355-.942l-6.533-4.73c-.14-.09-.15-.32-.03-.441'] },
      moonshot: { viewBox: '0 0 24 24', color: null, paths: ['m1.053 16.91l9.538 2.55a21 20.981 0 0 0 .06 2.031l5.956 1.592a12 11.99 0 0 1-15.554-6.172m-1.02-5.79l11.352 3.035a21 20.981 0 0 0-.469 2.01l10.817 2.89a12 11.99 0 0 1-1.845 2.004L.658 15.918a12 11.99 0 0 1-.625-4.796m1.593-5.146L13.573 9.17a21 20.981 0 0 0-1.01 1.874l11.297 3.02a21 20.981 0 0 1-.67 2.362l-11.55-3.087L.125 10.26a12 11.99 0 0 1 1.499-4.285ZM6.067 1.58l11.285 3.016a21 20.981 0 0 0-1.688 1.719l7.824 2.091a21 20.981 0 0 1 .513 2.664L2.107 5.218a12 11.99 0 0 1 3.96-3.638M21.68 4.866L7.222 1.003A12 11.99 0 0 1 21.68 4.866'] },
      qwen: { viewBox: '0 0 24 24', color: '#615CED', paths: ['M23.919 14.545L20.817 9.17l1.47-2.544a.56.56 0 0 0 0-.566l-1.633-2.83a.57.57 0 0 0-.49-.283h-6.207L12.487.402a.57.57 0 0 0-.49-.284H8.732a.56.56 0 0 0-.49.284L5.139 5.775h-2.94a.56.56 0 0 0-.49.284L.077 8.887a.56.56 0 0 0 0 .567L3.18 14.83l-1.47 2.545a.56.56 0 0 0 0 .566l1.634 2.83a.57.57 0 0 0 .49.283h6.205l1.47 2.545a.57.57 0 0 0 .49.284h3.266a.57.57 0 0 0 .49-.284l3.104-5.375h2.94a.57.57 0 0 0 .49-.283l1.634-2.828a.55.55 0 0 0-.004-.568M8.733.686l1.634 2.828l-1.634 2.828H21.8L20.164 9.17H7.425L5.63 6.06Zm1.306 19.801l-6.205-.002l1.634-2.83h3.265L2.201 6.344h3.267q3.182 5.517 6.367 11.032zm10.124-5.66L18.53 12l-6.532 11.315l-1.634-2.83c2.129-3.673 4.25-7.351 6.373-11.028h3.592l3.102 5.374z'] },
      mistral: { viewBox: '0 0 24 24', color: '#FA520F', paths: ['M17.143 3.429v3.428h-3.429v3.429h-3.428V6.857H6.857V3.43H3.43v13.714H0v3.428h10.286v-3.428H6.857v-3.429h3.429v3.429h3.429v-3.429h3.428v3.429h-3.428v3.428H24v-3.428h-3.43V3.429z'] },
      grok: { viewBox: '0 0 256 246', color: null, paths: ['M63.83 56.843c27.469-27.48 67.635-34.865 101.712-21.87l2.314.917c7.645 2.844 14.309 6.89 19.507 10.651l-28.857 13.342c-26.869-11.286-57.649-3.609-76.435 15.2c-25.405 25.414-30.539 69.484-.764 97.96L0 245.764c4.296-5.923 9.457-11.573 14.75-17.178l5.815-6.13l2.608-2.774c15.53-16.655 28.81-33.77 20.496-56.709l-.766-1.98c-14.592-35.497-6.094-77.096 20.928-104.15m156.956-21.587L256 0l-10.128 14.069c-21.094 29.716-30.456 48.424-21.11 88.659l-.065-.065c7.23 30.728-.503 64.803-25.472 89.802c-31.478 31.538-81.852 38.558-123.336 10.17l28.923-13.407c26.476 10.41 55.442 5.839 76.26-15.003c20.818-20.844 25.493-51.2 15.03-76.462c-1.989-4.79-7.952-5.992-12.125-2.909L98.87 157.755L220.786 35.147z'] },
      meta: { viewBox: '0 0 256 171', color: '#0081FB', paths: ['M27.651 112.136c0 9.775 2.146 17.28 4.95 21.82c3.677 5.947 9.16 8.466 14.751 8.466c7.211 0 13.808-1.79 26.52-19.372c10.185-14.092 22.186-33.874 30.26-46.275l13.675-21.01c9.499-14.591 20.493-30.811 33.1-41.806C161.196 4.985 172.298 0 183.47 0c18.758 0 36.625 10.87 50.3 31.257C248.735 53.584 256 81.707 256 110.729c0 17.253-3.4 29.93-9.187 39.946c-5.591 9.686-16.488 19.363-34.818 19.363v-27.616c15.695 0 19.612-14.422 19.612-30.927c0-23.52-5.484-49.623-17.564-68.273c-8.574-13.23-19.684-21.313-31.907-21.313c-13.22 0-23.859 9.97-35.815 27.75c-6.356 9.445-12.882 20.956-20.208 33.944l-8.066 14.289c-16.203 28.728-20.307 35.271-28.408 46.07c-14.2 18.91-26.324 26.076-42.287 26.076c-18.935 0-30.91-8.2-38.325-20.556C2.973 139.413 0 126.202 0 111.148z', 'M21.802 33.206C34.48 13.666 52.774 0 73.757 0C85.91 0 97.99 3.597 110.605 13.897c13.798 11.261 28.505 29.805 46.853 60.368l6.58 10.967c15.881 26.459 24.917 40.07 30.205 46.49c6.802 8.243 11.565 10.7 17.752 10.7c15.695 0 19.612-14.422 19.612-30.927l24.393-.766c0 17.253-3.4 29.93-9.187 39.946c-5.591 9.686-16.488 19.363-34.818 19.363c-11.395 0-21.49-2.475-32.654-13.007c-8.582-8.083-18.615-22.443-26.334-35.352l-22.96-38.352C118.528 64.08 107.96 49.73 101.845 43.23c-6.578-6.988-15.036-15.428-28.532-15.428c-10.923 0-20.2 7.666-27.963 19.39z', 'M73.312 27.802c-10.923 0-20.2 7.666-27.963 19.39c-10.976 16.568-17.698 41.245-17.698 64.944c0 9.775 2.146 17.28 4.95 21.82L9.027 149.482C2.973 139.413 0 126.202 0 111.148C0 83.772 7.514 55.24 21.802 33.206C34.48 13.666 52.774 0 73.757 0z'] },
      llama: { viewBox: '0 0 24 24', color: '#0866FF', paths: ['M10.73.032c-1.333 0-2.032 1.016-2.032 2.285c0 2.223 2.127 4.953 4.318 4.953c1.301 0 2-.953 2-2.254c0-2.254-2.095-4.984-4.286-4.984m8.413 2.984c-1.968 0-3.397 2.73-3.397 4.825c0 1.556.794 3.016 2.254 3.016c2 0 3.365-2.762 3.365-4.794c0-1.523-.762-3.047-2.222-3.047M4.857 4.159c-1.968 0-3.778 1.016-3.778 2.54c0 1.65 2.16 2.793 4.254 2.793c1.873 0 3.778-.92 3.778-2.508c0-1.682-2.159-2.825-4.254-2.825m-.222 6.476C2.413 10.635 0 13.175 0 15.397c0 1.301.825 2.159 2.095 2.159c2.19 0 4.603-2.508 4.603-4.794c0-1.27-.761-2.127-2.063-2.127m16.667.698c-2.223 0-5.016 1.62-5.016 3.651c0 1.238 1.047 2.19 2.698 2.19c2.159 0 5.016-1.587 5.016-3.682c0-1.302-1.08-2.159-2.698-2.159M7.619 16c-1.524 0-2.38 1.746-2.38 3.429c0 2.063 1.269 4.54 3.047 4.54c1.524 0 2.38-1.81 2.38-3.461C10.667 18.57 9.46 16 7.62 16m6.571 1.016c-1.333 0-2.476.667-2.476 2.032c0 2.095 2.667 4.063 4.92 4.063c1.366 0 2.54-.73 2.54-2.063c0-2.032-2.698-4.032-4.984-4.032'] },
      cohere: { viewBox: '0 0 256 263', color: '#4E8B72', paths: ['M82.937 156.277c6.89 0 20.596-.389 39.541-8.385c22.077-9.32 66.001-26.238 97.685-43.615c22.16-12.154 31.874-28.23 31.874-49.877c0-30.044-23.754-54.4-53.056-54.4H76.209C34.119 0 0 34.984 0 78.138s31.946 78.139 82.937 78.139', 'M103.707 210.119c0-21.154 12.42-40.227 31.476-48.336l38.664-16.451C212.955 128.69 256 158.157 256 201.572c0 33.636-26.599 60.9-59.405 60.891l-41.86-.011c-28.184-.007-51.028-23.435-51.028-52.333', 'M43.932 166.556C19.669 166.556 0 186.723 0 211.6v5.835c0 24.877 19.669 45.043 43.932 45.043s43.932-20.166 43.932-45.043V211.6c0-24.877-19.669-45.044-43.932-45.044'] },
      perplexity: { viewBox: '0 0 24 24', color: '#20808D', paths: ['M22.398 7.09h-2.31V.068l-7.51 6.354V.158h-1.156v6.196L4.49 0v7.09H1.602v10.397H4.49V24l6.933-6.36v6.201h1.155v-6.047l6.932 6.181v-6.488h2.888zm-3.466-4.531v4.53h-5.355zm-13.286.067l4.869 4.464h-4.87zM2.758 16.332V8.245h7.847L4.49 14.36v1.972zm2.888 5.04v-6.534l5.776-5.776v7.011zm12.708.025l-5.776-5.15V9.061l5.776 5.776zm2.889-5.065H19.51V14.36l-6.115-6.115h7.848z'] },
      zhipu: { viewBox: '0 0 256 256', color: null, paths: ['M214.022 54.842L110.74 201.158H41.885L145.167 54.842zm-4.35 124.753v21.563h-86.068l12.124-17.213c1.85-2.684 4.997-4.35 8.329-4.35zM46.235 76.313V54.749l.443.012c6.641.08 85.625.08 85.625.08l-12.03 17.122c-1.852 2.684-4.998 4.35-8.33 4.35z'] },
      hunyuan: { viewBox: '0 0 24 24', color: '#0052D9', paths: ['M12 0a1 1 0 0 1 0 24a1 1 0 0 1 0-24m1.65 1.12c.533.097 1.023.233 1.41.404c6.086 2.686 7.398 9.217 1.603 14.341a3.782 3.782 0 0 1-6.126-1.75a3.66 3.66 0 0 1-.095-1.622c-1.934.6-3.295 2.305-3.524 4.45c-.204 1.912.324 4.044 2.056 5.634A11 11 0 1 0 13.65 1.12M2.748 6.21A11 11 0 0 0 8.9 22.55c-5.377-4.022-6.06-8.4-2.43-13.87a2.234 2.234 0 1 0-3.722-2.47m10.157-5.172c4.408 1.33 3.61 5.41 2.447 6.924c-.86 1.117-2.922 1.46-3.708 2.238a4.18 4.18 0 0 0-1.212 2.292A5.3 5.3 0 0 1 12 12.258a5.672 5.672 0 0 0 1.404-11.169a11 11 0 0 0-.5-.052'] },
      doubao: { viewBox: '0 0 24 24', color: '#4E6EF2', paths: ['M19.877 1.469L24 2.532v18.942l-4.123 1.056zM6.53 10.897l4.115 1.064v8.978L6.53 22.003zM0 2.572l4.115 1.064v16.736L0 21.428zm17.455 5.62V19.3l-4.122-1.065V9.257z'] },
      ernie: { viewBox: '0 0 24 24', color: '#2932E1', paths: ['M9.154 0C7.71 0 6.54 1.658 6.54 3.707c0 2.051 1.171 3.71 2.615 3.71c1.446 0 2.614-1.659 2.614-3.71C11.768 1.658 10.6 0 9.154 0m7.025.594C14.86.58 13.347 2.589 13.2 3.927c-.187 1.745.25 3.487 2.179 3.735c1.933.25 3.175-1.806 3.422-3.364c.252-1.555-.995-3.364-2.362-3.674a1.2 1.2 0 0 0-.261-.03zM3.582 5.535a3 3 0 0 0-.156.008c-2.118.19-2.428 3.24-2.428 3.24c-.287 1.41.686 4.425 3.297 3.864c2.617-.561 2.262-3.68 2.183-4.362c-.125-1.018-1.292-2.773-2.896-2.75m16.534 1.753c-2.308 0-2.617 2.119-2.617 3.616c0 1.43.121 3.425 2.988 3.362s2.553-3.238 2.553-3.988c0-.745-.62-2.99-2.924-2.99m-8.264 2.478c-1.424.014-2.708.925-3.323 1.947c-1.118 1.868-2.863 3.05-3.112 3.363c-.25.309-3.61 2.116-2.864 5.42c.746 3.301 3.365 3.237 3.365 3.237s1.93.19 4.171-.31c2.24-.495 4.17.123 4.17.123s5.233 1.748 6.665-1.616c1.43-3.364-.808-5.109-.808-5.109s-2.99-2.306-4.736-4.798c-1.072-1.665-2.348-2.268-3.528-2.257m-2.234 3.84l1.542.024v8.197H7.758c-1.47-.291-2.055-1.292-2.13-1.462c-.072-.173-.488-.976-.268-2.343c.635-2.049 2.447-2.196 2.447-2.196h1.81zm3.964 2.39v3.881c.096.413.612.488.612.488h1.614v-4.343h1.689v5.782h-3.915c-1.517-.39-1.59-1.465-1.59-1.465v-4.317zm-5.458 1.147c-.66.197-.978.708-1.05.928c-.076.22-.247.78-.1 1.269c.294 1.095 1.248 1.144 1.248 1.144h1.37v-3.34z'] },
      nvidia: { viewBox: '0 0 24 24', color: '#76B900', paths: ['M8.948 8.798v-1.43a7 7 0 0 1 .424-.018c3.922-.124 6.493 3.374 6.493 3.374s-2.774 3.851-5.75 3.851a3.7 3.7 0 0 1-1.158-.185v-4.346c1.528.185 1.837.857 2.747 2.385l2.04-1.714s-1.492-1.952-4-1.952a6 6 0 0 0-.796.035m0-4.735v2.138l.424-.027c5.45-.185 9.01 4.47 9.01 4.47s-4.08 4.964-8.33 4.964a6.5 6.5 0 0 1-1.095-.097v1.325c.3.035.61.062.91.062c3.957 0 6.82-2.023 9.593-4.408c.459.371 2.34 1.263 2.73 1.652c-2.633 2.208-8.772 3.984-12.253 3.984c-.335 0-.653-.018-.971-.053v1.864H24V4.063zm0 10.326v1.131c-3.657-.654-4.673-4.46-4.673-4.46s1.758-1.944 4.673-2.262v1.237H8.94c-1.528-.186-2.73 1.245-2.73 1.245s.68 2.412 2.739 3.11M2.456 10.9s2.164-3.197 6.5-3.533V6.201C4.153 6.59 0 10.653 0 10.653s2.35 6.802 8.948 7.42v-1.237c-4.84-.6-6.492-5.936-6.492-5.936'] },
      ollama: { viewBox: '0 0 24 24', color: null, paths: ['M16.361 10.26a.9.9 0 0 0-.558.47l-.072.148l.001.207c0 .193.004.217.059.353c.076.193.152.312.291.448c.24.238.51.3.872.205a.86.86 0 0 0 .517-.436a.75.75 0 0 0 .08-.498c-.064-.453-.33-.782-.724-.897a1.1 1.1 0 0 0-.466 0m-9.203.005c-.305.096-.533.32-.65.639a1.2 1.2 0 0 0-.06.52c.057.309.31.59.598.667c.362.095.632.033.872-.205c.14-.136.215-.255.291-.448c.055-.136.059-.16.059-.353l.001-.207l-.072-.148a.9.9 0 0 0-.565-.472a1 1 0 0 0-.474.007m4.184 2c-.131.071-.223.25-.195.383c.031.143.157.288.353.407c.105.063.112.072.117.136c.004.038-.01.146-.029.243c-.02.094-.036.194-.036.222c.002.074.07.195.143.253c.064.052.076.054.255.059c.164.005.198.001.264-.03c.169-.082.212-.234.15-.525c-.052-.243-.042-.28.087-.355c.137-.08.281-.219.324-.314a.365.365 0 0 0-.175-.48a.4.4 0 0 0-.181-.033c-.126 0-.207.03-.355.124l-.085.053l-.053-.032c-.219-.13-.259-.145-.391-.143a.4.4 0 0 0-.193.032m.39-2.195c-.373.036-.475.05-.654.086a4.5 4.5 0 0 0-.951.328c-.94.46-1.589 1.226-1.787 2.114c-.04.176-.045.234-.045.53c0 .294.005.357.043.524c.264 1.16 1.332 2.017 2.714 2.173c.3.033 1.596.033 1.896 0c1.11-.125 2.064-.727 2.493-1.571c.114-.226.169-.372.22-.602c.039-.167.044-.23.044-.523c0-.297-.005-.355-.045-.531c-.288-1.29-1.539-2.304-3.072-2.497a7 7 0 0 0-.855-.031zm.645.937a3.3 3.3 0 0 1 1.44.514c.223.148.537.458.671.662c.166.251.26.508.303.82c.02.143.01.251-.043.482c-.08.345-.332.705-.672.957a3 3 0 0 1-.689.348c-.382.122-.632.144-1.525.138c-.582-.006-.686-.01-.853-.042q-.856-.16-1.35-.68c-.264-.28-.385-.535-.45-.946c-.03-.192.025-.509.137-.776c.136-.326.488-.73.836-.963c.403-.269.934-.46 1.422-.512c.187-.02.586-.02.773-.002m-5.503-11a1.65 1.65 0 0 0-.683.298C5.617.74 5.173 1.666 4.985 2.819c-.07.436-.119 1.04-.119 1.503c0 .544.064 1.24.155 1.721c.02.107.031.202.023.208l-.187.152a5.3 5.3 0 0 0-.949 1.02a5.5 5.5 0 0 0-.94 2.339a6.6 6.6 0 0 0-.023 1.357c.091.78.325 1.438.727 2.04l.13.195l-.037.064c-.269.452-.498 1.105-.605 1.732c-.084.496-.095.629-.095 1.294c0 .67.009.803.088 1.266c.095.555.288 1.143.503 1.534c.071.128.243.393.264.407c.007.003-.014.067-.046.141a7.4 7.4 0 0 0-.548 1.873a5 5 0 0 0-.071.991c0 .56.031.832.148 1.279L3.42 24h1.478l-.05-.091c-.297-.552-.325-1.575-.068-2.597c.117-.472.25-.819.498-1.296l.148-.29v-.177c0-.165-.003-.184-.057-.293a.9.9 0 0 0-.194-.25a1.7 1.7 0 0 1-.385-.543c-.424-.92-.506-2.286-.208-3.451c.124-.486.329-.918.544-1.154a.8.8 0 0 0 .223-.531c0-.195-.07-.355-.224-.522a3.14 3.14 0 0 1-.817-1.729c-.14-.96.114-2.005.69-2.834c.563-.814 1.353-1.336 2.237-1.475c.199-.033.57-.028.776.01c.226.04.367.028.512-.041c.179-.085.268-.19.374-.431c.093-.215.165-.333.36-.576c.234-.29.46-.489.822-.729c.413-.27.884-.467 1.352-.561c.17-.035.25-.04.569-.04s.398.005.569.04a4.07 4.07 0 0 1 1.914.997c.117.109.398.457.488.602c.034.057.095.177.132.267c.105.241.195.346.374.43c.14.068.286.082.503.045c.343-.058.607-.053.943.016c1.144.23 2.14 1.173 2.581 2.437c.385 1.108.276 2.267-.296 3.153c-.097.15-.193.27-.333.419c-.301.322-.301.722-.001 1.053c.493.539.801 1.866.708 3.036c-.062.772-.26 1.463-.533 1.854a2 2 0 0 1-.224.258a.9.9 0 0 0-.194.25c-.054.109-.057.128-.057.293v.178l.148.29c.248.476.38.823.498 1.295c.253 1.008.231 2.01-.059 2.581a1 1 0 0 0-.044.098c0 .006.329.009.732.009h.73l.02-.074l.036-.134c.019-.076.057-.3.088-.516a9 9 0 0 0 0-1.258c-.11-.875-.295-1.57-.597-2.226c-.032-.074-.053-.138-.046-.141a1.4 1.4 0 0 0 .108-.152c.376-.569.607-1.284.724-2.228c.031-.26.031-1.378 0-1.628c-.083-.645-.182-1.082-.348-1.525a6 6 0 0 0-.329-.7l-.038-.064l.131-.194c.402-.604.636-1.262.727-2.04a6.6 6.6 0 0 0-.024-1.358a5.5 5.5 0 0 0-.939-2.339a5.3 5.3 0 0 0-.95-1.02l-.186-.152a.7.7 0 0 1 .023-.208c.208-1.087.201-2.443-.017-3.503c-.19-.924-.535-1.658-.98-2.082c-.354-.338-.716-.482-1.15-.455c-.996.059-1.8 1.205-2.116 3.01a7 7 0 0 0-.097.726c0 .036-.007.066-.015.066a1 1 0 0 1-.149-.078A4.86 4.86 0 0 0 12 3.03c-.832 0-1.687.243-2.456.698a1 1 0 0 1-.148.078c-.008 0-.015-.03-.015-.066a7 7 0 0 0-.097-.725C8.997 1.392 8.337.319 7.46.048a2 2 0 0 0-.585-.041Zm.293 1.402c.248.197.523.759.682 1.388c.03.113.06.244.069.292c.007.047.026.152.041.233c.067.365.098.76.102 1.24l.002.475l-.12.175l-.118.178h-.278c-.324 0-.646.041-.954.124l-.238.06c-.033.007-.038-.003-.057-.144a8.4 8.4 0 0 1 .016-2.323c.124-.788.413-1.501.696-1.711c.067-.05.079-.049.157.013m9.825-.012c.17.126.358.46.498.888c.28.854.36 2.028.212 3.145c-.019.14-.024.151-.057.144l-.238-.06a3.7 3.7 0 0 0-.954-.124h-.278l-.119-.178l-.119-.175l.002-.474c.004-.669.066-1.19.214-1.772c.157-.623.434-1.185.68-1.382c.078-.062.09-.063.159-.012'] },
      huggingface: { viewBox: '0 0 24 24', color: null, paths: ['M12.025 1.13c-5.77 0-10.449 4.647-10.449 10.378 0 1.112.178 2.181.503 3.185.064-.222.203-.444.416-.577a.96.96 0 0 1 .524-.15c.293 0 .584.124.84.284.278.173.48.408.71.694.226.282.458.611.684.951v-.014c.017-.324.106-.622.264-.874s.403-.487.762-.543c.3-.047.596.06.787.203s.31.313.4.467c.15.257.212.468.233.542.01.026.653 1.552 1.657 2.54.616.605 1.01 1.223 1.082 1.912.055.537-.096 1.059-.38 1.572.637.121 1.294.187 1.967.187.657 0 1.298-.063 1.921-.178-.287-.517-.44-1.041-.384-1.581.07-.69.465-1.307 1.081-1.913 1.004-.987 1.647-2.513 1.657-2.539.021-.074.083-.285.233-.542.09-.154.208-.323.4-.467a1.08 1.08 0 0 1 .787-.203c.359.056.604.29.762.543s.247.55.265.874v.015c.225-.34.457-.67.683-.952.23-.286.432-.52.71-.694.257-.16.547-.284.84-.285a.97.97 0 0 1 .524.151c.228.143.373.388.43.625l.006.04a10.3 10.3 0 0 0 .534-3.273c0-5.731-4.678-10.378-10.449-10.378M8.327 6.583a1.5 1.5 0 0 1 .713.174 1.487 1.487 0 0 1 .617 2.013c-.183.343-.762-.214-1.102-.094-.38.134-.532.914-.917.71a1.487 1.487 0 0 1 .69-2.803m7.486 0a1.487 1.487 0 0 1 .689 2.803c-.385.204-.536-.576-.916-.71-.34-.12-.92.437-1.103.094a1.487 1.487 0 0 1 .617-2.013 1.5 1.5 0 0 1 .713-.174m-10.68 1.55a.96.96 0 1 1 0 1.921.96.96 0 0 1 0-1.92m13.838 0a.96.96 0 1 1 0 1.92.96.96 0 0 1 0-1.92M8.489 11.458c.588.01 1.965 1.157 3.572 1.164 1.607-.007 2.984-1.155 3.572-1.164.196-.003.305.12.305.454 0 .886-.424 2.328-1.563 3.202-.22-.756-1.396-1.366-1.63-1.32q-.011.001-.02.006l-.044.026-.01.008-.03.024q-.018.017-.035.036l-.032.04a1 1 0 0 0-.058.09l-.014.025q-.049.088-.11.19a1 1 0 0 1-.083.116 1.2 1.2 0 0 1-.173.18q-.035.029-.075.058a1.3 1.3 0 0 1-.251-.243 1 1 0 0 1-.076-.107c-.124-.193-.177-.363-.337-.444-.034-.016-.104-.008-.2.022q-.094.03-.216.087-.06.028-.125.063l-.13.074q-.067.04-.136.086a3 3 0 0 0-.135.096 3 3 0 0 0-.26.219 2 2 0 0 0-.12.121 2 2 0 0 0-.106.128l-.002.002a2 2 0 0 0-.09.132l-.001.001a1.2 1.2 0 0 0-.105.212q-.013.036-.024.073c-1.139-.875-1.563-2.317-1.563-3.203 0-.334.109-.457.305-.454m.836 10.354c.824-1.19.766-2.082-.365-3.194-1.13-1.112-1.789-2.738-1.789-2.738s-.246-.945-.806-.858-.97 1.499.202 2.362c1.173.864-.233 1.45-.685.64-.45-.812-1.683-2.896-2.322-3.295s-1.089-.175-.938.647 2.822 2.813 2.562 3.244-1.176-.506-1.176-.506-2.866-2.567-3.49-1.898.473 1.23 2.037 2.16c1.564.932 1.686 1.178 1.464 1.53s-3.675-2.511-4-1.297c-.323 1.214 3.524 1.567 3.287 2.405-.238.839-2.71-1.587-3.216-.642-.506.946 3.49 2.056 3.522 2.064 1.29.33 4.568 1.028 5.713-.624m5.349 0c-.824-1.19-.766-2.082.365-3.194 1.13-1.112 1.789-2.738 1.789-2.738s.246-.945.806-.858.97 1.499-.202 2.362c-1.173.864.233 1.45.685.64.451-.812 1.683-2.896 2.322-3.295s1.089-.175.938.647-2.822 2.813-2.562 3.244 1.176-.506 1.176-.506 2.866-2.567 3.49-1.898-.473 1.23-2.037 2.16c-1.564.932-1.686 1.178-1.464 1.53s3.675-2.511 4-1.297c.323 1.214-3.524 1.567-3.287 2.405.238.839 2.71-1.587 3.216-.642.506.946-3.49 2.056-3.522 2.064-1.29.33-4.568 1.028-5.713-.624'] },
      trae: { viewBox: '0 0 24 24', color: null, paths: ['M24 20.5H3.5V17H0V3.5h24ZM3.5 17h17V7h-17Zm8.5-5-2.5 2.5L7 12l2.5-2.5Zm7 0-2.5 2.5L14 12l2.5-2.5z'] },
    }

    /**
     * Brand detection order: the first rule that matches the model name (or its
     * id, when the name is a routing label) decides the mark. Model vendors come
     * before the platform that resells them, so "DeepSeek V4.1 · Trae CN" shows
     * DeepSeek rather than Trae.
     */
    const MODEL_LOGO_RULES = [
      ['deepseek', /\bdeepseek\b|\bds\b/i],
      ['claude', /claude|anthropic/i],
      ['openai', /openai|chatgpt|\bgpt-|\bo[134][\s-]/i],
      ['gemini', /gemini|bard/i],
      ['minimax', /minimax|\babab\b/i],
      ['kimi', /\bkimi\b|moonshot/i],
      ['qwen', /qwen|tongyi|通义|千问/i],
      ['mistral', /mistral|codestral|devstral/i],
      ['grok', /\bgrok\b|\bxai\b/i],
      ['llama', /\bllama\b/i],
      ['cohere', /\bcohere\b|\bcommand[-\s]?r\b/i],
      ['perplexity', /perplexity|\bsonar\b/i],
      ['zhipu', /\bglm\b|zhipu|chatglm|智谱/i],
      ['hunyuan', /\bhy\d|hunyuan|混元/i],
      ['doubao', /doubao|豆包|bytedance|volcengine/i],
      ['ernie', /\bernie\b|wenxin|文心/i],
      ['nvidia', /nvidia|nemotron/i],
      ['ollama', /\bollama\b/i],
      ['huggingface', /hugging\s?face|\bhf\b/i],
      ['trae', /\btrae\b/i],
    ]

    /**
     * Pick the brand mark for one model.
     * @param {string} name - the display name the row shows.
     * @param {string} id - the provider-owned model id.
     * @returns {{viewBox: string, color: string | null, paths: string[]} | null} the mark, or null when nothing matches.
     */
    function matchModelLogo(name, id) {
      const haystack = `${name || ''} ${id || ''}`
      for (const [slug, pattern] of MODEL_LOGO_RULES) {
        if (!pattern.test(haystack)) continue
        const logo = MODEL_LOGOS[slug]
        if (logo !== undefined) return logo
      }
      return null
    }

    /** The mark drawn for a model no brand rule recognises. */
    function PlaceholderLogo() {
      return h(
        'svg',
        { viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('rect', {
          x: 2.2, y: 2.2, width: 11.6, height: 11.6, rx: 3.4,
          stroke: 'currentColor', strokeWidth: 1.2, opacity: 0.5,
        }),
        h('circle', { cx: 8, cy: 8, r: 2.1, fill: 'currentColor', opacity: 0.5 }),
      )
    }

    /**
     * One row's leading mark: the matched brand, or the neutral placeholder.
     * @param {{name: string, id: string}} model - the row's model.
     * @returns the mark element.
     */
    function ModelLogo({ model }) {
      const logo = matchModelLogo(model.name, model.id)
      if (logo === null) return h('span', { className: 'lmp-logo', 'data-generic': '' }, h(PlaceholderLogo))
      return h(
        'span',
        { className: 'lmp-logo', style: logo.color === null ? undefined : { color: logo.color } },
        h(
          'svg',
          { viewBox: logo.viewBox, fill: 'currentColor', 'aria-hidden': true },
          logo.paths.map((d, index) => h('path', { key: index, d })),
        ),
      )
    }

    /* The top effort level paints drifting particles inside the filled track.
     * Each seed is one dot: x/y are percentages of the track, opacity and the
     * animation timing make them read as a leftward flow rather than a static
     * pattern. Diameter follows x (see effortParticleSize): a particle shrinks
     * as it drifts left, so the flow reads as receding into the start of the
     * track. */
    const EFFORT_PARTICLES = [
      { x: 9, y: 34, opacity: 0.5, duration: 0.8, delay: 0 },
      { x: 15, y: 62, opacity: 0.35, duration: 0.95, delay: 0.2 },
      { x: 22, y: 24, opacity: 0.3, duration: 1.15, delay: 0.5 },
      { x: 30, y: 72, opacity: 0.45, duration: 0.85, delay: 0.1 },
      { x: 36, y: 42, opacity: 0.28, duration: 1.05, delay: 0.7 },
      { x: 43, y: 58, opacity: 0.4, duration: 0.75, delay: 0.35 },
      { x: 49, y: 30, opacity: 0.5, duration: 0.9, delay: 0.15 },
      { x: 55, y: 68, opacity: 0.26, duration: 1.2, delay: 0.65 },
      { x: 61, y: 46, opacity: 0.42, duration: 0.8, delay: 0.3 },
      { x: 67, y: 26, opacity: 0.3, duration: 1.05, delay: 0.8 },
      { x: 72, y: 64, opacity: 0.36, duration: 0.85, delay: 0.05 },
      { x: 78, y: 40, opacity: 0.28, duration: 1.1, delay: 0.45 },
      { x: 84, y: 70, opacity: 0.4, duration: 0.8, delay: 0.25 },
      { x: 89, y: 30, opacity: 0.26, duration: 1.0, delay: 0.6 },
      { x: 94, y: 56, opacity: 0.34, duration: 1.05, delay: 0.35 },
    ]

    /**
     * Diameter of one particle, shrinking toward the left of the track.
     * @param {number} x - the seed's horizontal position, in percent of the track.
     * @returns {number} diameter in px: 2.4px at the far left, 6.6px at the right.
     */
    const effortParticleSize = (x) => Math.round((2.4 + 4.2 * (x / 100)) * 100) / 100

    // Host tokens wherever the theme has one. The effort control's track uses
    // its own fixed palette (the design's green→teal→blue), declared as local
    // custom properties on .lmp-effort. Rendered as a <style> element inside the
    // portal so unmounting removes it.
    const MP_CSS = `
.lmp-trigger{anchor-name:var(--lmp-anchor)}
.lmp-pop{box-sizing:border-box;position:fixed;position-anchor:var(--lmp-anchor);right:anchor(right);bottom:calc(anchor(top) + 8px);left:auto;top:auto;margin:0;z-index:1100;display:flex;flex-direction:column;width:min(520px,calc(100vw - 24px));height:min(384px,calc(100dvh - 96px));overflow:hidden;border:0;border-radius:var(--dsw-radius-panel,16px);background:var(--dsw-alias-bg-layer-1);box-shadow:var(--dsw-elevation-prominent);color:var(--dsw-alias-label-primary);--dsh-scrollbar-thumb:var(--dsw-alias-scrollbar-bg-l2);--dsh-scrollbar-thumb-hover:var(--dsw-alias-scrollbar-hover-l2);transform-origin:100% 100%;animation:lmp-in .18s cubic-bezier(.16,1,.3,1) both}
.lmp-pop[data-leaving]{animation:lmp-out .14s cubic-bezier(.4,0,1,1) both;pointer-events:none}
@keyframes lmp-in{from{opacity:0;transform:translateY(6px) scale(.97)}to{opacity:1;transform:none}}
@keyframes lmp-out{from{opacity:1;transform:none}to{opacity:0;transform:translateY(4px) scale(.98)}}
.lmp-search{display:flex;align-items:center;gap:8px;padding:8px 12px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.lmp-search-icon{flex:none;display:flex;align-items:center;color:var(--dsw-alias-label-tertiary)}
.lmp-search-icon svg{width:15px;height:15px;display:block}
.lmp-search input{flex:1;min-width:0;border:none;outline:none;background:transparent;color:inherit;font-size:14px;line-height:20px}
.lmp-body{display:flex;flex:1 1 auto;min-height:0;overflow:hidden}
.lmp-rail{display:flex;flex-direction:column;gap:2px;padding:8px;overflow-y:auto}
.lmp-pnav{box-sizing:border-box;display:block;width:100%;padding:7px 10px;border:none;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:18px;text-align:left;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lmp-pnav:hover{background:var(--dsw-alias-bg-layer-2)}
.lmp-pnav[data-active]{background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-primary);font-weight:600}
.lmp-resizer{flex:0 0 5px;width:5px;cursor:col-resize;border-left:1px solid var(--dsw-alias-border-l1);background:transparent;touch-action:none}
.lmp-resizer:hover{background:var(--dsw-alias-bg-layer-2);border-left-color:var(--dsw-alias-border-l2)}
.lmp-list{flex:1;min-width:0;min-height:0;overflow-y:auto;padding:8px}
.lmp-group{padding:12px 12px 4px;font-size:11px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--dsw-alias-label-tertiary)}
.lmp-row{box-sizing:border-box;display:flex;align-items:center;gap:10px;width:100%;padding:8px 12px;border:none;border-radius:9px;background:transparent;color:inherit;font-size:14px;line-height:20px;text-align:left;cursor:pointer;transition:background .12s ease}
.lmp-row:hover{background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-2))}
.lmp-row:active{background:var(--dsw-alias-interactive-bg-hover-solid,var(--dsw-alias-bg-layer-2))}
.lmp-row[data-sel]{background:var(--dsw-alias-bg-module-platform)}
.lmp-row[data-sel]:hover{background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-2))}
.lmp-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lmp-logo{flex:0 0 16px;display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;margin-right:-3px;color:var(--dsw-alias-label-secondary);opacity:.92}
.lmp-logo svg{width:100%;height:100%;display:block}
.lmp-logo[data-generic]{color:var(--dsw-alias-label-tertiary)}
.lmp-check{flex:0 0 auto;display:flex;color:var(--dsw-alias-brand-primary)}
.lmp-status{padding:14px 12px;font-size:13px;color:var(--dsw-alias-label-tertiary)}
.lmp-error{margin:8px;padding:8px 10px;border-radius:8px;background:var(--dsw-alias-interactive-bg-hover-danger,rgba(0,0,0,.06));color:var(--dsw-alias-state-error-primary);font-size:12px;line-height:18px}
.lmp-effort{--lmp-green:#1c8b3c;--lmp-teal:#009a9f;--lmp-blue:#0087f6;--lmp-thumb:#fff;--lmp-track:rgb(237,240,244);display:flex;flex-direction:column;gap:8px;padding:10px 14px 12px;border-top:1px solid var(--dsw-alias-border-l1)}
body[data-ds-dark-theme] .lmp-effort{--lmp-track:rgb(53,54,56);--lmp-thumb:#fff}
.lmp-effort-head{display:flex;align-items:baseline;gap:8px;min-width:0}
.lmp-effort-label{flex:none;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}
.lmp-effort-value{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:15px;line-height:20px;font-weight:600;color:var(--dsw-alias-label-primary)}
.lmp-effort-bar{--lmp-inset:17px;position:relative;height:28px;border-radius:999px;background:var(--lmp-track);box-shadow:inset 0 0 0 .5px var(--dsw-alias-border-l1)}
body[data-ds-dark-theme] .lmp-effort-bar{background:var(--dsw-static-neutral-bluish-800)}
.lmp-effort-fill{position:absolute;top:0;bottom:0;left:0;border-radius:999px;background:var(--lmp-green);width:var(--lmp-fill-width,0);transition:width .12s ease}
.lmp-effort-bar[data-max] .lmp-effort-fill{width:100%;background:linear-gradient(90deg,var(--lmp-green) 0%,var(--lmp-teal) 52%,var(--lmp-blue) 100%)}
.lmp-effort-bar[data-dragging] .lmp-effort-fill,.lmp-effort-bar[data-dragging] .lmp-effort-thumb{transition:none}
.lmp-effort-glow{position:absolute;inset:1px;z-index:0;border-radius:999px;background:linear-gradient(90deg,var(--lmp-green) 0%,var(--lmp-teal) 52%,var(--lmp-blue) 100%);filter:blur(7px);opacity:0;pointer-events:none;transition:opacity .3s ease}
.lmp-effort-bar[data-max] .lmp-effort-glow{opacity:.42;animation:lmp-glow 5.2s ease-in-out infinite}
@keyframes lmp-glow{0%,100%{opacity:.26;transform:scale(1)}50%{opacity:.48;transform:scale(1.02)}}
.lmp-effort-dots{position:absolute;inset:0;pointer-events:none;z-index:2;transition:opacity .12s ease}
.lmp-effort-bar[data-max] .lmp-effort-dots{opacity:0}
.lmp-effort-dot{position:absolute;top:50%;width:4px;height:4px;border-radius:50%;transform:translate(-50%,-50%);background:var(--dsw-alias-label-tertiary);opacity:.5;transition:background .12s,opacity .12s}
.lmp-effort-dot[data-on]{background:#fff;opacity:.62}
.lmp-effort-thumb{position:absolute;top:50%;left:calc(var(--lmp-inset) + (100% - 2 * var(--lmp-inset)) * var(--lmp-frac,0));width:34px;height:34px;border-radius:50%;transform:translate(-50%,-50%);background:var(--lmp-thumb);box-shadow:0 1px 5px rgba(0,0,0,.18),0 0 0 .5px rgba(0,0,0,.05);pointer-events:none;z-index:3;transition:left .12s ease}
.lmp-effort-particles{position:absolute;inset:0;border-radius:999px;overflow:hidden;pointer-events:none;z-index:2}
.lmp-effort-particle{position:absolute;left:var(--lmp-x);top:var(--lmp-y);width:var(--lmp-size);height:var(--lmp-size);margin-left:calc(var(--lmp-size) / -2);margin-top:calc(var(--lmp-size) / -2);border-radius:50%;background:rgba(255,255,255,var(--lmp-opacity));animation:lmp-drift var(--lmp-duration) linear infinite;animation-delay:var(--lmp-delay)}
@keyframes lmp-drift{0%{transform:translateX(30px) scale(1);opacity:0}10%{opacity:1}78%{opacity:1}100%{transform:translateX(-52px) scale(.55);opacity:0}}
.lmp-effort-input{position:absolute;inset:0;width:100%;height:100%;margin:0;padding:0;-webkit-appearance:none;appearance:none;background:transparent;border:0;outline:none;opacity:0;cursor:pointer;z-index:5}
.lmp-effort-input:disabled{cursor:default}
.lmp-effort-input::-webkit-slider-runnable-track{height:28px;background:transparent;border:0}
.lmp-effort-input::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:34px;height:34px;border:0;border-radius:50%;background:transparent;box-shadow:none}
.lmp-effort-input::-moz-range-track{height:28px;background:transparent;border:0}
.lmp-effort-input::-moz-range-thumb{width:34px;height:34px;border:0;border-radius:50%;background:transparent}
@media (prefers-reduced-motion:reduce){.lmp-effort-fill,.lmp-effort-thumb{transition:none}.lmp-effort-particle{animation:none;opacity:.45}.lmp-effort-bar[data-max] .lmp-effort-glow{animation:none;opacity:.34}.lmp-pop,.lmp-pop[data-leaving]{animation-duration:1ms}}
    `

    // Trigger chip (kept inline: it must sit inside the composer's measured row).
    const mpTrigger = {
      display: 'flex', alignItems: 'center', gap: '4px', minWidth: 0, maxWidth: '360px', height: '28px',
      padding: '0 6px 0 8px', border: 'none', borderRadius: 'var(--dsw-radius-sm)', outline: 'none',
      background: 'transparent', color: 'var(--dsw-alias-label-secondary)', fontSize: '13px', lineHeight: '20px',
      fontWeight: 400, cursor: 'pointer',
    }
    const mpTriggerLabel = { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
    const mpTriggerEffort = {
      flexShrink: 1000, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
      color: 'var(--dsw-alias-label-caption)',
    }

    /**
     * The replacement model seat. The trigger shows the current model and
     * effort; the panel is a searchable two-pane overlay with an effort slider.
     */
    function ModelPicker({ locked, directory, load, select, t, useDocumentPortal }) {
      const Portal = useDocumentPortal()
      const state = React.useSyncExternalStore(
        (listener) => directory.subscribe(listener),
        () => directory.getSnapshot(),
      )
      const [open, setOpen] = React.useState(false)
      // Closing keeps the panel mounted for the exit animation; `leaving` is
      // the half-transparent state between the close request and unmount.
      const [leaving, setLeaving] = React.useState(false)
      const closeTimer = React.useRef(null)
      const [railSel, setRailSel] = React.useState('all')
      const [query, setQuery] = React.useState('')
      const [error, setError] = React.useState(null)
      const [railW, setRailW] = React.useState(readRailWidth)
      // Effort drags preview a fractional position so the thumb follows the
      // pointer freely; releasing snaps to the nearest level and sends one
      // selection (each select re-saves the default and refreshes the catalog).
      const [draftPos, setDraftPos] = React.useState(null)
      const [dragging, setDragging] = React.useState(false)
      const draftValue = React.useRef(null)
      const commitTimer = React.useRef(null)
      // One gesture settles once: pointerup and lostpointercapture both fire for
      // the same release, and a second commit would be a wasted Host round trip.
      const gestureSettled = React.useRef(true)
      const searchRef = React.useRef(null)
      const rootRef = React.useRef(null)
      const popRef = React.useRef(null)
      const anchorName = '--lmp-' + String(React.useId ? React.useId() : Math.random().toString(36).slice(2)).replace(/[^\w-]/g, '')

      const groups = React.useMemo(
        () => orderedGroups(state.groups || []).map((group) => ({
          ...group,
          displayName: group.id === 'deepseek-account' ? t('providerAccount') : group.name,
        })),
        [state.groups, t],
      )
      const current = state.current
      const pending = state.pending
      const busy = pending !== null || state.status === 'selecting'
      // Changing only the effort keeps the same provider/model, so the model
      // rows must stay usable instead of dimming for the round trip.
      const switchingModel = pending !== null && current !== null
        && (pending.provider !== current.provider || pending.model !== current.model)
      const rowsBusy = switchingModel
      const currentGroup = current === null ? undefined : groups.find((group) => group.id === current.provider)
      const currentModel = currentGroup && current !== null
        ? currentGroup.models.find((model) => model.id === current.model)
        : undefined
      const activeRail = railSel === 'all' || groups.some((group) => group.id === railSel) ? railSel : 'all'
      const searching = query.trim() !== ''
      const visibleGroups = React.useMemo(() => {
        if (searching) {
          return groups
            .map((group) => ({ ...group, models: rankModels(group.models, query) }))
            .filter((group) => group.models.length > 0)
        }
        if (activeRail === 'all') return groups
        return groups.filter((group) => group.id === activeRail)
      }, [groups, searching, query, activeRail])
      const totalModels = groups.reduce((count, group) => count + group.models.length, 0)
      const showHeadings = (searching || activeRail === 'all') && groups.length > 1
      // A catalog refresh keeps the last good groups; only the very first load
      // has nothing to show, so only then may the list paint a loading row.
      const initialLoading = state.status === 'loading' && groups.length === 0

      // Reasoning effort: fall back to the provider default / first level so a
      // model that advertises efforts always shows a name, never an empty pill.
      const reasoning = currentModel ? currentModel.reasoning : undefined
      const efforts = reasoning && reasoning.efforts ? reasoning.efforts : []
      let effortIndex = 0
      let effortName = ''
      if (efforts.length > 0) {
        const wanted = current && current.reasoningEffort !== undefined
          ? current.reasoningEffort
          : (reasoning && reasoning.defaultEffort !== undefined ? reasoning.defaultEffort : undefined)
        if (wanted === undefined) {
          effortIndex = 0
          effortName = t('providerDefault')
        } else {
          const found = efforts.findIndex((level) => level.id === wanted)
          effortIndex = found < 0 ? 0 : found
          effortName = efforts[effortIndex] ? (efforts[effortIndex].name || String(wanted)) : String(wanted)
        }
      } else if (state.retainedEffort) {
        effortName = state.retainedEffort
      }
      const effortMax = Math.max(0, efforts.length - 1)
      const shownPos = draftPos === null ? effortIndex : Math.max(0, Math.min(draftPos, effortMax))
      const nearestIndex = Math.max(0, Math.min(effortMax, Math.round(shownPos)))
      const shownLevel = efforts[nearestIndex]
      const shownName = draftPos !== null && shownLevel !== undefined
        ? (shownLevel.name || String(shownLevel.id))
        : effortName
      // The top level's gradient/particles appear only when the thumb actually
      // reaches the final stop. Dragging through the last interval keeps the
      // previous level's look, so the animation never switches under the hand.
      const isMaxLevel = efforts.length > 1 && shownPos >= effortMax - 0.001
      const effortFrac = effortMax > 0 ? shownPos / effortMax : (efforts.length > 0 ? 1 : 0)
      // At the leftmost level there is nothing to fill; a zero-width fill keeps
      // the track clean instead of leaking a green crescent past the thumb.
      const fillFrac = effortMax === 0 ? 1 : (shownPos <= 0 ? 0 : effortFrac)
      const fillWidth = fillFrac === 0
        ? '0px'
        : `calc(var(--lmp-inset) + (100% - 2 * var(--lmp-inset)) * ${fillFrac})`

      React.useEffect(() => {
        if (!open) return undefined
        load()
        const onKey = (event) => {
          if (event.key === 'Escape') { event.preventDefault(); setPanel(false) }
        }
        document.addEventListener('keydown', onKey)
        return () => document.removeEventListener('keydown', onKey)
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [open])

      React.useEffect(() => {
        if (!open) return undefined
        const timer = setTimeout(() => {
          if (searchRef.current !== null) searchRef.current.focus()
        }, 0)
        return () => clearTimeout(timer)
      }, [open])

      React.useEffect(() => {
        if (!open) return undefined
        const onPointerDown = (event) => {
          const target = event.target
          if (rootRef.current && rootRef.current.contains(target)) return
          if (popRef.current && popRef.current.contains(target)) return
          setPanel(false)
        }
        document.addEventListener('pointerdown', onPointerDown)
        return () => document.removeEventListener('pointerdown', onPointerDown)
      }, [open])

      // Another DSH window may change the same preference: follow its value.
      React.useEffect(() => {
        const onStorage = (event) => {
          if (event.key !== RAIL_WIDTH_KEY) return
          const next = Number(event.newValue)
          if (Number.isFinite(next)) setRailW(clampRailWidth(next))
        }
        window.addEventListener('storage', onStorage)
        return () => window.removeEventListener('storage', onStorage)
      }, [])

      React.useEffect(() => () => {
        if (commitTimer.current !== null) clearTimeout(commitTimer.current)
        if (closeTimer.current !== null) clearTimeout(closeTimer.current)
      }, [])

      /**
       * Open the panel, or start its exit animation. A pending exit is
       * cancelled when the panel is reopened mid-flight.
       * @param next - whether the panel should end up open.
       */
      const setPanel = (next) => {
        if (closeTimer.current !== null) {
          clearTimeout(closeTimer.current)
          closeTimer.current = null
        }
        if (next) {
          setLeaving(false)
          setOpen(true)
          return
        }
        if (!open) return
        setLeaving(true)
        closeTimer.current = setTimeout(() => {
          closeTimer.current = null
          setOpen(false)
          setLeaving(false)
        }, 140)
      }

      const fail = (reason) => {
        if (reason && reason.code === 'session/writer-held') { setError(t('inUse')); return }
        const message = reason && reason.message !== undefined ? reason.message : String(reason)
        setError(`${t('failed')}: ${message}`)
      }
      const submit = (selection) => {
        setError(null)
        return Promise.resolve(select(selection))
          .then((result) => { if (result !== undefined && result.ok === false) fail(result.error) })
          .catch(fail)
      }
      const chooseModel = (group, model) => {
        if (busy) return
        if (current !== null && current.provider === group.id && current.model === model.id) { setPanel(false); return }
        const effort = model.reasoning && model.reasoning.defaultEffort
        submit({ provider: group.id, model: model.id, ...(effort === undefined ? {} : { reasoningEffort: effort }) })
      }
      const chooseEffort = (effortId) => {
        if (busy || current === null) return
        submit({ provider: current.provider, model: current.model, ...(effortId === undefined ? {} : { reasoningEffort: effortId }) })
      }
      /** Follow the pointer with a fractional level position, without submitting. */
      const previewEffort = (position) => {
        if (current === null) return
        if (commitTimer.current !== null) {
          clearTimeout(commitTimer.current)
          commitTimer.current = null
        }
        gestureSettled.current = false
        const clamped = Math.max(0, Math.min(effortMax, position))
        draftValue.current = clamped
        setDraftPos(clamped)
      }
      /** Snap the thumb to the nearest level and send that one selection. */
      const snapEffort = () => {
        if (gestureSettled.current) return
        if (draftValue.current === null) return
        gestureSettled.current = true
        if (commitTimer.current !== null) {
          clearTimeout(commitTimer.current)
          commitTimer.current = null
        }
        const index = Math.max(0, Math.min(effortMax, Math.round(draftValue.current)))
        draftValue.current = index
        setDraftPos(index)
        commitEffort(index)
      }
      /** Drop an in-flight drag and return to the saved level. */
      const cancelEffort = () => {
        draftValue.current = null
        setDraftPos(null)
      }
      /** Send one effort level to the Host. */
      const commitEffort = (index) => {
        const level = index === null ? undefined : efforts[index]
        if (level === undefined || current === null) {
          draftValue.current = null
          setDraftPos(null)
          return
        }
        const activeEffort = current.reasoningEffort !== undefined
          ? current.reasoningEffort
          : (reasoning && reasoning.defaultEffort)
        if (level.id === activeEffort) {
          draftValue.current = null
          setDraftPos(null)
          return
        }
        if (busy) {
          // A previous selection is still settling; retry with the latest drag
          // value instead of dropping the gesture or snapping the thumb back.
          if (commitTimer.current === null) {
            commitTimer.current = setTimeout(() => {
              commitTimer.current = null
              commitEffort(draftValue.current)
            }, 160)
          }
          return
        }
        const selection = { provider: current.provider, model: current.model, reasoningEffort: level.id }
        Promise.resolve(submit(selection)).finally(() => {
          if (draftValue.current === index) {
            draftValue.current = null
            setDraftPos(null)
          }
        })
      }

      const startRailResize = (event) => {
        event.preventDefault()
        const startX = event.clientX
        const startW = railW
        let last = startW
        const move = (ev) => {
          const next = clampRailWidth(startW + ev.clientX - startX)
          last = next
          setRailW(next)
        }
        const up = () => {
          window.removeEventListener('pointermove', move)
          window.removeEventListener('pointerup', up)
          window.removeEventListener('pointercancel', up)
          writeRailWidth(last)
        }
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', up)
        window.addEventListener('pointercancel', up)
      }

      const triggerModel = currentModel
        ? currentModel.name
        : (state.status === 'loading' ? t('loading') : t('select'))
      const trigger = h(
        'button',
        {
          type: 'button',
          style: { ...mpTrigger, '--lmp-anchor': anchorName },
          className: 'lmp-trigger',
          disabled: locked,
          'aria-haspopup': 'dialog',
          'aria-expanded': open,
          title: effortName ? `${triggerModel} · ${effortName}` : triggerModel,
          // Clicking while the exit animation runs reopens instead of
          // restarting the close, so a fast second click is never a no-op.
          onClick: () => setPanel(leaving ? true : !open),
        },
        h('span', { style: mpTriggerLabel }, triggerModel),
        effortName ? h('span', { style: mpTriggerEffort }, `· ${effortName}`) : null,
        h('svg', { width: 12, height: 12, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true, style: { flex: '0 0 auto', color: 'var(--dsw-alias-label-caption)' } },
          h('path', { d: 'M4 6l4 4 4-4', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' })),
      )

      const rows = []
      for (const group of visibleGroups) {
        if (showHeadings) rows.push(h('div', { key: `g:${group.id}`, className: 'lmp-group' }, group.displayName))
        for (const model of group.models) {
          const selected = current !== null && current.provider === group.id && current.model === model.id
          rows.push(h(
            'button',
            {
              key: `${group.id}/${model.id}`,
              type: 'button',
              role: 'menuitemradio',
              'aria-checked': selected ? 'true' : 'false',
              disabled: rowsBusy,
              title: model.name,
              className: 'lmp-row',
              'data-sel': selected ? '' : undefined,
              onClick: () => chooseModel(group, model),
            },
            h(ModelLogo, { key: 'logo', model }),
            h('span', { className: 'lmp-name' }, model.name),
            selected ? h('span', { className: 'lmp-check' }, h(PickerCheckIcon)) : null,
          ))
        }
      }

      const body = h(
        'div',
        { className: 'lmp-body' },
        h(
          'div',
          { className: 'lmp-rail', role: 'tablist', 'aria-label': t('title'), style: { flex: `0 0 ${railW}px`, width: railW } },
          h('button', {
            type: 'button', role: 'tab', className: 'lmp-pnav', title: t('all'),
            'aria-selected': activeRail === 'all' ? 'true' : 'false',
            'data-active': activeRail === 'all' ? '' : undefined,
            onClick: () => { setRailSel('all'); setQuery('') },
          }, t('all')),
          groups.map((group) => h('button', {
            key: group.id, type: 'button', role: 'tab', className: 'lmp-pnav', title: group.displayName,
            'aria-selected': group.id === activeRail ? 'true' : 'false',
            'data-active': group.id === activeRail ? '' : undefined,
            onClick: () => { setRailSel(group.id); setQuery('') },
          }, group.displayName)),
        ),
        h('div', {
          className: 'lmp-resizer', role: 'separator', 'aria-orientation': 'vertical',
          'aria-label': t('resize'), title: t('resize'),
          onPointerDown: startRailResize,
        }),
        h(
          'div',
          { className: 'lmp-list' },
          initialLoading ? h('div', { className: 'lmp-status' }, t('loading')) : null,
          error === null ? null : h('div', { className: 'lmp-error', role: 'alert' }, error),
          totalModels === 0 && !initialLoading ? h('div', { className: 'lmp-status' }, t('empty')) : null,
          totalModels > 0 && visibleGroups.length === 0 ? h('div', { className: 'lmp-status' }, t('noResults')) : null,
          ...rows,
        ),
      )

      const footer = efforts.length > 0
        ? h(
          'div',
          { className: 'lmp-effort' },
          h(
            'div',
            { className: 'lmp-effort-head' },
            h('span', { className: 'lmp-effort-label' }, t('reasoning')),
            h('span', { className: 'lmp-effort-value' }, shownName || t('providerDefault')),
          ),
          h(
            'div',
            {
              className: 'lmp-effort-bar',
              'data-max': isMaxLevel ? '' : undefined,
              'data-dragging': dragging ? '' : undefined,
              style: { '--lmp-frac': String(effortFrac), '--lmp-fill-width': fillWidth },
            },
            h('div', { className: 'lmp-effort-glow', 'aria-hidden': 'true' }),
            h('div', { className: 'lmp-effort-fill' }),
            h(
              'div',
              { className: 'lmp-effort-dots', 'aria-hidden': 'true' },
              efforts.map((level, index) => h('span', {
                key: `dot:${level.id}`,
                className: 'lmp-effort-dot',
                'data-on': index <= nearestIndex ? '' : undefined,
                style: { left: `calc(var(--lmp-inset) + (100% - 2 * var(--lmp-inset)) * ${effortMax > 0 ? index / effortMax : 1})` },
              })),
            ),
            isMaxLevel
              ? h(
                'div',
                { className: 'lmp-effort-particles', 'aria-hidden': 'true' },
                EFFORT_PARTICLES.map((seed, index) => h('span', {
                  key: `particle:${index}`,
                  className: 'lmp-effort-particle',
                  style: {
                    '--lmp-x': `${seed.x}%`,
                    '--lmp-y': `${seed.y}%`,
                    '--lmp-size': `${effortParticleSize(seed.x)}px`,
                    '--lmp-opacity': String(seed.opacity),
                    '--lmp-duration': `${seed.duration}s`,
                    '--lmp-delay': `${seed.delay}s`,
                  },
                })),
              )
              : null,
            h('div', { className: 'lmp-effort-thumb' }),
            h('input', {
              className: 'lmp-effort-input',
              type: 'range', min: 0, max: effortMax, step: 0.01, value: shownPos,
              disabled: locked,
              'aria-label': t('reasoning'),
              'aria-valuetext': shownName || t('providerDefault'),
              onChange: (event) => previewEffort(Number(event.target.value)),
              // Pointer capture keeps the gesture on the track: the browser
              // maps every move to a fractional value (the 34px thumb gives the
              // same 17px inset the fill and dots use), so the knob tracks the
              // cursor exactly and a release outside the bar still settles.
              onPointerDown: (event) => {
                const target = event?.currentTarget
                if (target?.setPointerCapture !== undefined) target.setPointerCapture(event.pointerId)
                setDragging(true)
              },
              onPointerUp: () => {
                setDragging(false)
                snapEffort()
              },
              onLostPointerCapture: () => {
                setDragging(false)
                snapEffort()
              },
              onPointerCancel: () => {
                setDragging(false)
                cancelEffort()
              },
              onBlur: () => {
                if (draftValue.current !== null) {
                  setDragging(false)
                  snapEffort()
                }
              },
              onKeyDown: (event) => {
                const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown']
                if (!keys.includes(event.key)) return
                event.preventDefault()
                const base = draftValue.current === null ? effortIndex : Math.round(draftValue.current)
                let next = base
                if (event.key === 'ArrowLeft' || event.key === 'ArrowDown' || event.key === 'PageDown') next -= 1
                else if (event.key === 'ArrowRight' || event.key === 'ArrowUp' || event.key === 'PageUp') next += 1
                else if (event.key === 'Home') next = 0
                else if (event.key === 'End') next = effortMax
                draftValue.current = Math.max(0, Math.min(effortMax, next))
                gestureSettled.current = false
                setDraftPos(draftValue.current)
                commitEffort(draftValue.current)
                gestureSettled.current = true
              },
            }),
          ),
        )
        : null

      const popup = h(
        'div',
        {
          ref: popRef,
          className: 'lmp-pop',
          role: 'dialog',
          'aria-label': t('title'),
          'data-leaving': leaving ? '' : undefined,
          style: { '--lmp-anchor': anchorName },
        },
        h('style', { key: 'lmp-css' }, MP_CSS),
        h(
          'div',
          { className: 'lmp-search' },
          h('span', { className: 'lmp-search-icon', 'aria-hidden': 'true' }, h(PickerSearchIcon)),
          h('input', {
            ref: searchRef, type: 'text', placeholder: t('search'), value: query, 'aria-label': t('search'),
            onChange: (event) => setQuery(event.target.value),
          }),
        ),
        body,
        footer,
      )

      return h('div', { ref: rootRef, style: { position: 'relative', minWidth: 0 } }, trigger, open || leaving ? h(Portal, null, popup) : null)
    }

    /** Second plugin in the bundle: the model seat replacement. */
    const ModelPickerPlugin = {
      name: 'silicon-based-model-picker',
      inject: ['slots', 'locale', 'modelDirectories'],
      apply(pctx) {
        pctx.effect(
          () => pctx.locale.register(MODEL_NS, MODEL_DICTIONARIES),
          'silicon-based-model-picker: dictionaries',
        )
        pctx.slots.inject('conversation.input.model', () => pctx.slots.register({
          name: 'conversation.input.model',
          // Lower than the shipped selector's priority 0: a `single` slot
          // renders only its lowest-priority occupant, so ours replaces it
          // (the shipped one stays registered and returns if we unload).
          priority: -10,
          locale: MODEL_NS,
          inject: (sessionId) => {
            const directory = pctx.modelDirectories.directoryFor(sessionId)
            return {
              directory: directory.store,
              load: () => { Promise.resolve(directory.load()).catch(() => undefined) },
              select: (selection) => directory.select(selection),
            }
          },
        }, ModelPicker))
      },
    }

    return {
      inject: ['slots', 'locale', 'contextMenus', 'sessions'],
      apply(ctx) {
        ctx.effect(
          () => ctx.locale.register(NS, DICTIONARIES),
          'silicon-based: dictionaries',
        )
        const t = ctx.locale.bind(NS)
        const pending = createPendingStore()

        /** This window's Session list, or undefined while the Client still loads it. */
        const sessionState = () => {
          try {
            return ctx.get('sessions')?.list?.getSnapshot?.()
          } catch {
            return undefined
          }
        }

        /** Workspace registry snapshot; the delete flow needs it only to pick a successor. */
        const workspaceState = () => {
          try {
            return ctx.get('workspaces')?.list?.getSnapshot?.()
          } catch {
            return undefined
          }
        }

        /** Workspace owning one Session, when the registry knows it. */
        const workspaceOf = (workspaces, sessionId) =>
          workspaces?.items?.find(item => item.sessionIds.includes(sessionId))?.workspaceId

        /** Whether this window's main view shows the Session right now. */
        const shownHere = (row) => (row?.retainedBy?.mainView ?? 0) > 0

        /**
         * The Session to show after the deleted one: same Workspace first, then
         * a started Session over a blank draft, then the most recently used.
         * @param {string} sessionId - the Session about to disappear.
         * @returns {string | undefined} the next main-view Session, when one exists.
         */
        const successorOf = (sessionId) => {
          const sessions = sessionState()
          if (sessions === undefined) return undefined
          const workspaces = workspaceState()
          const archived = new Set(workspaces?.archivedSessionIds ?? [])
          const home = workspaceOf(workspaces, sessionId)
          const candidates = (sessions.ids ?? [])
            .filter(id => id !== sessionId && !archived.has(id))
            .map(id => ({ id, row: sessions.byId?.[id] }))
            // A subagent's own Session is not a conversation the main view should show.
            .filter(candidate => candidate.row !== undefined && candidate.row.origin !== 'subagent')
          if (candidates.length === 0) return undefined
          const rank = (candidate) => [
            workspaceOf(workspaces, candidate.id) === home ? 0 : 1,
            candidate.row.blank === true ? 1 : 0,
            -(candidate.row.updatedAt ?? 0),
          ]
          candidates.sort((left, right) => {
            const a = rank(left)
            const b = rank(right)
            for (let index = 0; index < a.length; index += 1) {
              if (a[index] !== b[index]) return a[index] - b[index]
            }
            return 0
          })
          return candidates[0].id
        }

        /**
         * Move the main view off the Session before its files disappear. DSH
         * keeps an opened Session live for the whole app run, so this is about
         * the interface, not about closing the Session; with no successor a
         * fresh Session in the same Workspace takes the view.
         * @param {string} sessionId - the Session about to disappear.
         */
        const leaveMainView = (sessionId) => {
          const workspace = ctx.get('uiWorkspace')
          if (workspace === undefined) return
          const successor = successorOf(sessionId)
          if (successor !== undefined) workspace.openSession(successor)
          else workspace.startSession()
        }

        /**
         * Remove one Session: refuse early on work in flight, switch away when
         * this window shows it, then post the removal to the Host.
         * @param {string} sessionId - the Session to delete.
         * @returns {Promise<object>} the Host's success payload.
         */
        const removeSession = async (sessionId) => {
          const row = sessionState()?.byId?.[sessionId]
          if (row?.running === true) throw new Error(t('errorRunning'))
          if (shownHere(row)) {
            try {
              leaveMainView(sessionId)
            } catch {
              // Deleting is what the user asked for; a failed switch must not block it.
            }
          }
          const response = await fetch(DELETE_ROUTE, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ sessionId }),
          })
          const payload = await response.json().catch(() => ({}))
          if (!response.ok || payload.ok !== true) {
            const refusal = REFUSALS[payload.code]
            throw new Error(refusal === undefined ? (payload.error || `HTTP ${response.status}`) : t(refusal))
          }
          return payload
        }

        // The bundle's second plugin: replace the composer model seat.
        ctx.plugin(ModelPickerPlugin)

        ctx.slots.inject('contextMenu.icon', () =>
          ctx.slots.register({ name: 'contextMenu.icon', key: `${NS}.trash` }, TrashIcon),
        )

        ctx.slots.inject('shell.overlay', () =>
          ctx.slots.register({ name: 'shell.overlay', id: `${NS}-delete-dialog`, order: 90 }, function DeleteOverlay() {
            const [request, setRequest] = React.useState(pending.get())
            React.useEffect(() => {
              setRequest(pending.get())
              return pending.subscribe(() => setRequest(pending.get()))
            }, [])
            if (request === null) return null
            return h(DeleteSessionDialog, {
              request,
              onSettle: pending.settle,
              onDelete: removeSession,
              // The Host removed files the Session list was built from, so ask
              // it for the list again; a failure here must not undo the delete.
              onDeleted: () => { void Promise.resolve(ctx.get('sessions')?.refresh?.()).catch(() => undefined) },
              t,
            })
          }),
        )

        ctx.effect(() => ctx.contextMenus.register({
          id: `${NS}.delete-session`,
          target: 'session',
          // The built-in Archive row uses order 600; this follows it.
          order: 700,
          observe: () => [ctx.locale],
          resolve: (target) => [{
            id: 'delete',
            label: t('action'),
            danger: true,
            separatorBefore: true,
            afterContent: true,
            icon: { key: `${NS}.trash` },
            failureLabel: t('failed'),
            run: () => {
              pending.request({ sessionId: target.sessionId, displayTitle: target.displayTitle })
            },
          }],
        }), 'silicon-based: delete session menu')

      },
    }
  },
})
