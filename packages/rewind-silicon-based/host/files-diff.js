// A bounded line diff. Keep unchanged prefixes/suffixes out of the LCS matrix,
// and degrade an oversized changed region to one replacement hunk.
const lines = text => text.match(/[^\n]*\n|[^\n]+$/g) ?? []
const windowSize = 3

function count(bytes) {
  let n = bytes.length && bytes.at(-1) !== 10 ? 1 : 0
  for (const byte of bytes) if (byte === 10) n++
  return n
}

export function fileDiff(before, after, limit) {
  if (before.equals(after)) return { added: 0, removed: 0, diff: '', truncated: false }
  // A small file can contain millions of blank lines. Bound the number of JS
  // strings as well as the byte size and work spent comparing them.
  const addedLines = count(after)
  const removedLines = count(before)
  if (addedLines + removedLines > 200_000) {
    return { added: addedLines, removed: removedLines, diff: '…', truncated: true }
  }
  const old = lines(before.toString('utf8'))
  const next = lines(after.toString('utf8'))
  let start = 0
  while (start < old.length && old[start] === next[start]) start++
  let end = old.length
  let last = next.length
  while (end > start && last > start && old[end - 1] === next[last - 1]) { end--; last-- }
  const width = last - start + 1
  const cells = (end - start + 1) * width
  const table = cells <= 1_000_000 ? new Uint32Array(cells) : null
  const at = (i, j) => (i - start) * width + j - start
  if (table && width > 1) {
    for (let i = end - 1; i >= start; i--) {
      for (let j = last - 1; j >= start; j--) {
        const k = at(i, j)
        table[k] = old[i] === next[j] ? table[k + width + 1] + 1 : Math.max(table[k + width], table[k + 1])
      }
    }
  }
  let diff = ''
  let added = 0
  let removed = 0
  let truncated = false
  const emit = (prefix, line) => {
    if (truncated) return
    const text = prefix + line + (line.endsWith('\n') ? '' : '\n\\ No newline at end of file\n')
    truncated = diff.length + text.length > limit
    diff += text.slice(0, limit - diff.length)
  }
  const offset = Math.max(0, start - windowSize)
  const tail = Math.min(windowSize, old.length - end)
  emit('', `@@ -${old.length ? offset + 1 : 0},${end + tail - offset} +${next.length ? offset + 1 : 0},${last + tail - offset} @@\n`)
  for (let n = offset; n < start; n++) emit(' ', old[n])
  for (let i = start, j = start; i < end || j < last;) {
    const k = at(i, j)
    if (table && i < end && j < last && old[i] === next[j]) {
      emit(' ', old[i++])
      j++
    } else if (i < end && (j === last || !table || table[k + width] >= table[k + 1])) {
      emit('-', old[i++])
      removed++
    } else {
      emit('+', next[j++])
      added++
    }
  }
  for (let n = 0; n < tail; n++) emit(' ', old[end + n])
  return { added, removed, diff: truncated && limit ? `${diff}\n…` : diff, truncated }
}
