import { settingsLocales } from './settings.js'

export const dictionaries = {
  zh: {
    ...settingsLocales.zh,
    pan: '拖动平移', panPreview: '拖动平移，单击放大', reset: '复位',
    zoomWheelMac: '⌘ + 滚轮缩放，聚焦后按 0 复位', zoomWheel: 'Ctrl + 滚轮缩放，聚焦后按 0 复位',
    saving: '正在生成 PNG…', started: '已发起下载',
    diagram: '图表', source: '源码', copy: '复制源码', copied: '已复制', copyError: '复制失败，可切换至源码手动复制',
    loading: '正在绘制图表…', invalid: '无法绘制图表，请检查 Mermaid 语法。', detail: '错误详情',
    limit: '图表过大，请拆分后再试。', timeout: '绘制超时，请简化图表。', unavailable: '无法加载图表，已保留源码。',
    preview: '图表预览', zoomIn: '放大', zoomOut: '缩小', fit: '适应窗口', fitWidth: '适应宽度', actualSize: '实际大小', close: '关闭',
    downloadSvg: '下载 SVG', downloadPng: '下载 PNG', downloadError: '下载失败',
  },
  en: {
    ...settingsLocales.en,
    pan: 'Drag to pan', panPreview: 'Drag to pan, click to enlarge', reset: 'Reset',
    zoomWheelMac: '⌘ + scroll to zoom, 0 to reset when focused', zoomWheel: 'Ctrl + scroll to zoom, 0 to reset when focused',
    saving: 'Preparing PNG…', started: 'Download requested',
    diagram: 'Diagram', source: 'Source', copy: 'Copy source', copied: 'Copied', copyError: 'Copy failed. Select the text in Source to copy it.',
    loading: 'Drawing diagram…', invalid: 'Could not draw this diagram. Check the Mermaid syntax.', detail: 'Error details',
    limit: 'This diagram is too large. Split it into smaller diagrams.', timeout: 'Rendering timed out. Simplify the diagram.',
    unavailable: 'Unable to load the diagram. Showing the source.',
    preview: 'Diagram preview', zoomIn: 'Zoom in', zoomOut: 'Zoom out', fit: 'Fit to window', fitWidth: 'Fit to width', actualSize: 'Actual size', close: 'Close',
    downloadSvg: 'Download SVG', downloadPng: 'Download PNG', downloadError: 'Download failed',
  },
}
