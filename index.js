/**
 * Better DSH — bundle root plugin.
 *
 * This row uses the bare package name, which is the only kind of row that loads
 * the package's `exports["./client"]` client module (a subpath row never does).
 * It carries the UI and is otherwise empty: the feature's host half is the
 * sibling subpath row `dsh-enhance-silicon-based/plugins/delete-session`.
 *
 * @module dsh-enhance-silicon-based
 */

export function apply() {
  // No behavior of its own; it exists to load the client module.
}
