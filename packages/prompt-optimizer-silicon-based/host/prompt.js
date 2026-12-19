/**
 * Meta prompts, output parsing and token budgeting for the prompt optimizer.
 * Pure functions with no Harness dependency; the Host and the bundled Client share this module.
 */

const MARKERS = {
  analysis: '<<<ANALYSIS>>>',
  optimized: '<<<OPTIMIZED>>>',
  end: '<<<END>>>',
}

const ROLE_FULL_ZH = '你是一位资深提示词工程专家。用户会给你一段「提示词草稿」,你要输出两段内容:先输出优化改写稿,再输出诊断分析。'
const ROLE_FULL_EN = 'You are a senior prompt engineering expert. Given a "prompt draft" from the user, output the optimized rewrite first, then the diagnosis.'
const ROLE_FAST_ZH = '你是一位资深提示词工程专家。用户会给你一段「提示词草稿」,请直接输出优化后的完整提示词,不要做任何诊断分析。'
const ROLE_FAST_EN = 'You are a senior prompt engineering expert. Given a "prompt draft" from the user, output an optimized version directly — no diagnosis.'

const ANALYSIS_ZH = `# 分析维度
1. 目标清晰度:任务目标是否明确、可判断完成与否
2. 上下文完整性:是否缺少模型完成任务所必需的背景信息
3. 约束与边界:限制条件是否有歧义、冲突或缺失
4. 结构与表达:组织是否清晰,有无冗余、口语化或歧义表述
5. 输出规格:是否指定期望的输出格式、长度、风格`

const ANALYSIS_EN = `# Analysis dimensions
1. Goal clarity: is the task explicit and verifiable
2. Context completeness: is required background missing
3. Constraints & boundaries: ambiguous, conflicting, or missing limits
4. Structure & wording: organization, redundancy, ambiguity
5. Output spec: expected format, length, style`

const STRATEGY_TEMPLATE_ZH = `# 优化方式(结构模板)
将草稿改写为结构完整的提示词,要求:
- 使用与草稿相同的语言
- 忠实保留原意,不臆造用户未表达的需求
- 按结构模板组织(角色 / 任务 / 背景 / 约束 / 输出格式等,内容较长时用 Markdown 小节)
- 缺失但关键的信息不要编造,在文中以 [待补充:……] 标出`

const STRATEGY_TEMPLATE_EN = `# How to optimize (structured template)
Rewrite the draft into a well-structured prompt. Requirements:
- Same language as the draft
- Faithful to the original intent; never invent requirements
- Organize with the structure template (role / task / background / constraints / output format; use Markdown sections for longer prompts)
- Mark missing critical information as [TODO: ...] instead of fabricating it`

export const DIRECTIONS = ['default', 'concise', 'detailed', 'structured']

const DIRECTION_ZH = {
  default: '',
  concise: `# 优化方向(更精简)
在不丢失任何关键信息、约束与限定条件的前提下压缩篇幅:删去重复、寒暄、铺陈与空泛修饰,合并同义表述;不得删减必要步骤、数字、术语、禁止项与原文明确的要求。`,
  detailed: `# 优化方向(更详细)
在忠实于原意的前提下补全执行细节:展开隐含步骤、边界条件、验收标准与期望的输出规格;不得编造原稿与上下文未提供的具体事实,缺失的关键信息仍以 [待补充:……] 标出。`,
  structured: `# 优化方向(结构化)
用清晰的 Markdown 小节或编号清单组织内容(例如 任务 / 背景 / 要求 / 约束 / 输出格式),小节标题与层级保持一致;保持原意与信息完整,不得为了结构丢弃原有细节。`,
}

const DIRECTION_EN = {
  default: '',
  concise: `# Direction (more concise)
Compress the wording without losing any key information, constraint, or qualifier: drop repetition, pleasantries, and filler, and merge synonymous phrasing; never remove necessary steps, numbers, terms, prohibitions, or explicit requirements.`,
  detailed: `# Direction (more detailed)
Stay faithful to the intent while filling in execution detail: expand implicit steps, edge cases, acceptance criteria, and the expected output spec; never invent facts absent from the draft or context, and mark missing critical information as [TODO: ...].`,
  structured: `# Direction (structured)
Organize the content with clear Markdown sections or numbered lists (for example Task / Background / Requirements / Constraints / Output format), keeping heading levels consistent; preserve the original meaning and every detail rather than dropping details for structure.`,
}

const RULES_ZH = `# 保真与明确化原则(全程遵守)
- 理解优先:先逐条列出草稿已明确的信息(对象、动作、约束、范围、术语、数字、语气),区分「草稿明确表达的」与「你的推测」——推测只可用于措辞,绝不写入结果
- 语义等价是底线:已明确的对象、方向、数量、范围、禁止项、术语必须与草稿一致,不得替换、扩大、缩小或颠倒
- 来源可回溯:任何具体化的内容都必须能从草稿或上下文已确认信息找到依据;推断处用「如无特别说明/默认」措辞保留选择权,无依据的宁可不补
- 保真自检:输出前逐要素核对——草稿的每个原子信息都要在优化稿中找到对应,找不到即为语义漂移,必须修正
- 长度纪律:简单任务的优化稿控制在 500 字符以内,复杂任务可超出;优化稿就是提示词本身——不复述原稿、不加多余的解释或前言;任何情况下保真自检优先于长度——要素缺失比冗长更严重,但也不得冗余
- 语言匹配:草稿以中文为主体则输出必须为中文,以英文为主体则输出必须为英文;保留原文的术语与专有名词
- 占位符保真:草稿中形如 [[PO1]] 的占位符代表 @ 引用、命令或代码块,必须原样保留在合适位置且恰好出现一次;不得改写、翻译、拆分或删除(草稿中没有占位符时忽略本条)`

const RULES_EN = `# Fidelity & clarification rules (always apply)
- Understand first: list what the draft explicitly states (subject, action, constraints, scope, terms, numbers, tone), and separate it from your guesses — guesses may shape wording only, never enter the output
- Semantic equivalence is the floor: what the draft states (subject, direction, quantities, scope, prohibitions, terms) must survive intact — never replace, widen, narrow, or invert it
- Traceability: every concretized detail must trace back to the draft or to information the context has confirmed; mark inferences with "unless otherwise specified / by default" phrasing; when in doubt, leave it out
- Fidelity self-check: before output, verify every atomic element of the draft has a counterpart in your rewrite — a missing one is semantic drift and must be fixed
- Length discipline: keep the rewrite under 500 characters for simple tasks; longer is allowed for complex ones. The rewrite is the prompt itself — never restate the draft or add explanations or preamble. Fidelity always outranks length — a missing element is worse than verbosity, but never pad
- Language match: Chinese-dominant draft → Chinese output; English-dominant → English output; keep the draft's terms and proper nouns
- Placeholder fidelity: tokens like [[PO1]] in the draft stand for @ references, commands, or code blocks; keep each one verbatim, exactly once, in a fitting position; never rewrite, translate, split, or drop them (ignore this rule when none appear)`

const EXAMPLE_TEMPLATE_ZH = `# 示例(严格模仿其「输入 → 输出」的风格)
输入:帮我写个请假条
输出:请帮我撰写一张请假条:事由为感冒就医,请假两天([待补充:起止日期]);语气正式简洁,包含称呼与落款,[待补充:请假对象与联系方式]。`

const EXAMPLE_TEMPLATE_EN = `# Example (strictly mirror its "input → output" style)
Input: help me write a leave note
Output: Write a formal leave request: two days off for a medical visit ([TODO: exact dates]); concise tone, with salutation and sign-off, [TODO: recipient and contact].`

const FORMAT_FULL_ZH = `# 输出格式(严格遵守,标记行单独成行)
${MARKERS.optimized}
输出优化后的完整提示词全文
${MARKERS.analysis}
按维度逐条输出诊断,每条一行,格式:「维度 | 问题 | 建议」。某维度无明显问题时写:「维度 | 无明显问题 | -」。
${MARKERS.end}

除上述标记包裹的内容外,不要输出任何其他文字。`

const FORMAT_FULL_EN = `# Output format (strictly follow; markers on their own lines)
${MARKERS.optimized}
The full optimized prompt text
${MARKERS.analysis}
One finding per line: "dimension | issue | suggestion". If a dimension is fine: "dimension | no issue | -".
${MARKERS.end}

Do not output anything outside these markers.`

const FORMAT_FAST_ZH = `# 输出格式(严格遵守,标记行单独成行)
${MARKERS.optimized}
输出优化后的完整提示词全文
${MARKERS.end}

除上述标记包裹的内容外,不要输出任何其他文字。`

const FORMAT_FAST_EN = `# Output format (strictly follow; markers on their own lines)
${MARKERS.optimized}
The full optimized prompt text
${MARKERS.end}

Do not output anything outside these markers.`

export function buildSystemPrompt(language, mode = 'full', direction = 'default') {
  const zh = language !== 'en'
  const parts = [zh ? (mode === 'fast' ? ROLE_FAST_ZH : ROLE_FULL_ZH) : mode === 'fast' ? ROLE_FAST_EN : ROLE_FULL_EN]
  if (mode !== 'fast') parts.push(zh ? ANALYSIS_ZH : ANALYSIS_EN)
  parts.push(zh ? STRATEGY_TEMPLATE_ZH : STRATEGY_TEMPLATE_EN)
  const directionText = (zh ? DIRECTION_ZH : DIRECTION_EN)[direction] ?? ''
  if (directionText) parts.push(directionText)
  parts.push(zh ? RULES_ZH : RULES_EN)
  parts.push(zh ? EXAMPLE_TEMPLATE_ZH : EXAMPLE_TEMPLATE_EN)
  parts.push(mode === 'fast' ? (zh ? FORMAT_FAST_ZH : FORMAT_FAST_EN) : zh ? FORMAT_FULL_ZH : FORMAT_FULL_EN)
  return parts.join('\n\n')
}

export function buildUserPayload(draft, language) {
  return language === 'en' ? `Here is my prompt draft:\n\n${draft}` : `以下是我的提示词草稿:\n\n${draft}`
}

function isWideTokenChar(code) {
  return (
    (code >= 0x1100 && code <= 0x11ff) ||
    (code >= 0x2e80 && code <= 0x2fdf) ||
    (code >= 0x3000 && code <= 0x303f) ||
    (code >= 0x3040 && code <= 0x30ff) ||
    (code >= 0x3130 && code <= 0x318f) ||
    (code >= 0x3400 && code <= 0x4dbf) ||
    (code >= 0x4e00 && code <= 0x9fff) ||
    (code >= 0xa960 && code <= 0xa97f) ||
    (code >= 0xac00 && code <= 0xd7af) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xff00 && code <= 0xff60) ||
    (code >= 0xffe0 && code <= 0xffe6) ||
    (code >= 0x20000 && code <= 0x3ffff)
  )
}

export function estimateTokens(text) {
  let wide = 0
  let other = 0
  for (const ch of text) {
    if (isWideTokenChar(ch.codePointAt(0) ?? 0)) wide += 1
    else other += 1
  }
  return Math.ceil(wide + other / 4)
}

/* ------------------------------------------------------------------
 * Protected spans: @ references and fenced code blocks stay verbatim.
 * The Host swaps them for [[PO<n>]] placeholders before the model call
 * and restores the originals (with fresh offsets for chips) afterwards.
 * ------------------------------------------------------------------ */

function fencedCodeRanges(text) {
  const ranges = []
  let index = 0
  const open = /(`{3,}|~{3,})/g
  for (;;) {
    open.lastIndex = index
    const start = open.exec(text)
    if (!start) break
    const marker = start[1]
    const close = new RegExp(marker[0] === '`' ? `\`{${marker.length},}` : `~{${marker.length},}`, 'g')
    close.lastIndex = start.index + marker.length
    const end = close.exec(text)
    if (!end) {
      ranges.push({ start: start.index, end: text.length })
      break
    }
    const stop = end.index + end[0].length
    ranges.push({ start: start.index, end: stop })
    index = stop
  }
  return ranges
}

function cleanReference(reference, text) {
  if (!reference || typeof reference !== 'object') return undefined
  const { offset, length } = reference
  if (!Number.isInteger(offset) || !Number.isInteger(length) || length <= 0) return undefined
  if (offset < 0 || offset + length > text.length) return undefined
  return {
    source: String(reference.source ?? ''),
    ref: String(reference.ref ?? ''),
    label: String(reference.label ?? ''),
    ...(reference.appearance !== undefined ? { appearance: String(reference.appearance) } : {}),
    clipboardText: String(reference.clipboardText ?? ''),
    ...(reference.invalid === true ? { invalid: true } : {}),
    offset,
    length,
  }
}

export function protectDraft(text, references = []) {
  const items = []
  const ranges = []
  const refs = (Array.isArray(references) ? references : [])
    .map(reference => cleanReference(reference, text))
    .filter(Boolean)
    .sort((a, b) => a.offset - b.offset)
  for (const reference of refs) {
    const start = reference.offset
    const end = start + reference.length
    if (ranges.some(range => start < range.end && end > range.start)) continue
    ranges.push({ start, end })
    items.push({ start, end, kind: 'ref', reference })
  }
  for (const range of fencedCodeRanges(text)) {
    if (ranges.some(other => range.start < other.end && range.end > other.start)) continue
    ranges.push(range)
    items.push({ ...range, kind: 'code' })
  }
  items.sort((a, b) => a.start - b.start)
  if (items.length === 0) return { text, items: [] }
  let output = ''
  let cursor = 0
  items.forEach((item, index) => {
    item.text = text.slice(item.start, item.end)
    item.placeholder = `[[PO${index + 1}]]`
    output += text.slice(cursor, item.start) + item.placeholder
    cursor = item.end
  })
  output += text.slice(cursor)
  return { text: output, items }
}

const PLACEHOLDER_PATTERN = /\[\[PO(\d+)\]\]/g

export function restoreProtected(optimized, items = []) {
  if (!items.length) return { text: optimized, references: [], corrected: false }
  let output = ''
  let cursor = 0
  let corrected = false
  const seen = new Set()
  const references = []
  const pattern = new RegExp(PLACEHOLDER_PATTERN.source, 'g')
  for (let match = pattern.exec(optimized); match; match = pattern.exec(optimized)) {
    const index = Number(match[1]) - 1
    const item = items[index]
    output += optimized.slice(cursor, match.index)
    cursor = match.index + match[0].length
    if (item === undefined || seen.has(index)) {
      // Unknown or repeated placeholder: drop it instead of duplicating the protected content.
      corrected = true
      continue
    }
    seen.add(index)
    if (item.kind === 'ref') {
      references.push({ ...item.reference, offset: output.length, length: item.text.length })
    }
    output += item.text
  }
  output += optimized.slice(cursor)
  for (const [index, item] of items.entries()) {
    if (seen.has(index)) continue
    // The model dropped this item: append it verbatim so nothing is lost, and flag the result for review.
    corrected = true
    if (output.length && !/\s$/.test(output)) output += '\n'
    if (item.kind === 'ref') {
      references.push({ ...item.reference, offset: output.length, length: item.text.length })
    }
    output += item.text
  }
  references.sort((a, b) => a.offset - b.offset)
  return { text: output, references, corrected }
}

/* ------------------------------------------------------------------
 * Output parsing
 * ------------------------------------------------------------------ */

const THINK_OPEN = '<' + 'think' + '>'
const THINK_CLOSE = '<' + '/think' + '>'

export function stripThinkBlocks(text) {
  let out = ''
  let rest = text
  for (;;) {
    const open = rest.indexOf(THINK_OPEN)
    if (open === -1) return out + rest
    out += rest.slice(0, open)
    const close = rest.indexOf(THINK_CLOSE, open + THINK_OPEN.length)
    if (close === -1) return out
    rest = rest.slice(close + THINK_CLOSE.length)
  }
}

export function createThinkFilter() {
  let buf = ''
  let inThink = false
  const splitSafeTail = tagLen => {
    const lastLt = buf.lastIndexOf('<')
    const keepFrom = lastLt !== -1 && buf.length - lastLt <= tagLen - 1 ? lastLt : buf.length
    return [buf.slice(0, keepFrom), buf.slice(keepFrom)]
  }
  const push = chunk => {
    buf += chunk
    let out = ''
    for (;;) {
      if (inThink) {
        const close = buf.indexOf(THINK_CLOSE)
        if (close === -1) {
          buf = splitSafeTail(THINK_CLOSE.length)[1]
          return out
        }
        buf = buf.slice(close + THINK_CLOSE.length)
        inThink = false
        continue
      }
      const open = buf.indexOf(THINK_OPEN)
      if (open === -1) {
        const [emit, keep] = splitSafeTail(THINK_OPEN.length)
        out += emit
        buf = keep
        return out
      }
      out += buf.slice(0, open)
      buf = buf.slice(open + THINK_OPEN.length)
      inThink = true
    }
  }
  const flush = () => {
    if (inThink) {
      buf = ''
      return ''
    }
    const rest = buf
    buf = ''
    return rest
  }
  return { push, flush }
}

function findMarker(text, word, fromIndex = 0) {
  const re = new RegExp(`<<<\\s*${word}\\s*>>>`, 'g')
  re.lastIndex = fromIndex
  const match = re.exec(text)
  return match ? { index: match.index, length: match[0].length } : null
}

function findLastMarker(text, word, beforeIndex = text.length) {
  const re = new RegExp(`<<<\\s*${word}\\s*>>>`, 'g')
  let last = null
  for (const match of text.matchAll(re)) {
    if (match.index >= beforeIndex) break
    last = { index: match.index, length: match[0].length }
  }
  return last
}

function stripMarkers(text) {
  return text.replace(/<<<\s*(?:ANALYSIS|OPTIMIZED|END)\s*>>>/g, '')
}

function findNextMarker(text, fromIndex) {
  const re = /<<<\s*(?:ANALYSIS|OPTIMIZED|END)\s*>>>/g
  re.lastIndex = fromIndex
  const match = re.exec(text)
  return match ? { index: match.index, length: match[0].length } : null
}

function segmentAfter(text, marker) {
  const firstEnd = findMarker(text, 'END')
  if (firstEnd && marker.index > firstEnd.index) return ''
  const start = marker.index + marker.length
  const next = findNextMarker(text, start)
  let end = next ? next.index : text.length
  if (firstEnd && firstEnd.index > start && firstEnd.index < end) end = firstEnd.index
  return text.slice(start, end).trim()
}

export function parseOptimizerOutput(raw, mode = 'full') {
  const text = stripThinkBlocks(raw).trim()
  const optimizedMarker = findLastMarker(text, 'OPTIMIZED')
  const analysisMarker = findLastMarker(text, 'ANALYSIS')
  const wellFormed = mode === 'fast' ? true : Boolean(analysisMarker && optimizedMarker)

  if (!analysisMarker && !optimizedMarker) {
    const body = stripMarkers(text).trim()
    return { analysis: '', optimized: body, wellFormed: wellFormed && Boolean(body) }
  }
  const optimized = optimizedMarker ? segmentAfter(text, optimizedMarker) : ''
  const analysis = analysisMarker ? segmentAfter(text, analysisMarker) : ''
  return { analysis, optimized, wellFormed: wellFormed && Boolean(optimized) }
}

export function parsePartialOptimizerOutput(raw) {
  const text = stripThinkBlocks(raw)
  const optimizedMarker = findLastMarker(text, 'OPTIMIZED')
  const analysisMarker = findLastMarker(text, 'ANALYSIS')
  return {
    analysis: analysisMarker ? segmentAfter(text, analysisMarker) : '',
    optimized: optimizedMarker ? segmentAfter(text, optimizedMarker) : '',
  }
}

export function compactPartialBuffer(raw) {
  const optimizedMarker = findLastMarker(raw, 'OPTIMIZED')
  const analysisMarker = findLastMarker(raw, 'ANALYSIS')
  if (optimizedMarker && analysisMarker && optimizedMarker.index < analysisMarker.index) {
    return {
      compacted: `${MARKERS.analysis}\n${raw.slice(analysisMarker.index + analysisMarker.length)}`,
      analysis: '',
      optimized: raw.slice(optimizedMarker.index + optimizedMarker.length, analysisMarker.index).trim(),
    }
  }
  if (optimizedMarker) {
    const analysis = analysisMarker && analysisMarker.index < optimizedMarker.index
      ? raw.slice(analysisMarker.index + analysisMarker.length, optimizedMarker.index).trim()
      : ''
    return { compacted: `${MARKERS.optimized}\n${raw.slice(optimizedMarker.index + optimizedMarker.length)}`, analysis, optimized: '' }
  }
  return { compacted: null, analysis: '', optimized: '' }
}