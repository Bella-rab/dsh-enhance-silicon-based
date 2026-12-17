import { effects } from './effects/registry.js'

function optionLabels(language) {
  return Object.fromEntries(effects.map(({ id, label }) => [`option.${id}`, label[language]]))
}

export const dictionaries = {
  en: {
    title: 'Seasonal & holiday atmosphere',
    description: 'Decorate the message box with snow and frost, starlight, bubbles, or rain. Effects pause when Reduce Motion is on.',
    label: 'Seasonal & holiday atmosphere',
    ...optionLabels('en'),
  },
  zh: {
    title: '季节&节日氛围',
    description: '为输入框添加落雪与冰霜、星光、气泡或雨滴。系统开启「减少动态效果」时自动暂停。',
    label: '季节&节日氛围',
    ...optionLabels('zh'),
  },
}
