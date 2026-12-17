import React from 'react'
import { MODEL_LOGOS } from './logos.js'

const h = React.createElement

/**
 * Brand detection order: the first rule that matches the model name (or its
 * id, when the name is a routing label) decides the mark. Model vendors come
 * before the platform that resells them, so "DeepSeek V4.1 · Trae CN" shows
 * DeepSeek rather than Trae. The supplied 商汤小浣熊 mark is the exception and
 * leads: its models are listed as "MiniMax-M4 · 商汤小浣熊" (id raccoon/…).
 */
const MODEL_LOGO_RULES = [
  // 商汤小浣熊 models carry the platform suffix in their name (e.g.
  // "MiniMax-M4 · 商汤小浣熊"); prefer the raccoon mark the user supplied.
  ['xiaohuanxiong', /小浣熊|xiaohuanxiong|\braccoon\b/i],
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
export function PlaceholderLogo() {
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
export function ModelLogo({ model }) {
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
