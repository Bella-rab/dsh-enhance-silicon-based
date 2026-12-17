import { effects } from './effects/registry.js'

function optionLabels(language) {
  return Object.fromEntries(effects.map(({ id, label }) => [`option.${id}`, label[language]]))
}

export const dictionaries = {
  en: {
    title: 'Atmosphere',
    holiday: 'Holiday atmosphere',
    description: 'Choose a background effect for the composer.',
    reduced: 'Reduce Motion is on. All effects are paused.',
    label: 'Ambient effects',
    ...optionLabels('en'),
  },
  zh: {
    title: '氛围',
    holiday: '节日氛围',
    description: '选择输入框周围的效果。',
    reduced: '系统已开启「减少动态效果」，所有氛围动效已暂停。',
    label: '环境氛围',
    ...optionLabels('zh'),
  },
}
