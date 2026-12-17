import React from 'react'

const h = React.createElement

/** One trash glyph for the menu row; drawn here so no Client package is imported. */
export function TrashIcon() {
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
export function CloseIcon() {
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
