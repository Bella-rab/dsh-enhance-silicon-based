import { readFileSync } from 'node:fs'

// Git may check text files out with CRLF on Windows. Normalize every embedded
// CSS/SVG asset to LF so the build output does not depend on the platform.
export function normalizeTextAsset(source) {
  return source.replace(/\r\n?/g, '\n')
}

/** esbuild plugin that loads CSS as text and SVG as a data URL with LF line endings. */
export const textAssets = {
  name: 'normalize-text-assets',
  setup(builder) {
    builder.onLoad({ filter: /\.(?:css|svg)$/ }, ({ path }) => ({
      contents: normalizeTextAsset(readFileSync(path, 'utf8')),
      loader: path.endsWith('.svg') ? 'dataurl' : 'text',
      watchFiles: [path],
    }))
  },
}
