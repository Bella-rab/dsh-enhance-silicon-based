/**
 * Host half of the model picker — the bundle's second plugin.
 *
 * This row exists so the feature shows up as its own component in the Plugin
 * Manager (its title/description come from ./locale/*.json). The picker is
 * pure browser UI, so the Host half has no behavior of its own; the UI ships
 * in the bundle root's client module because a subpath Loader row never loads
 * a client module (a package has exactly one `exports["./client"]`).
 *
 * @module dsh-enhance-silicon-based/plugins/model-picker
 */

export function apply() {
  // No behavior of its own; the client module owns the picker UI.
}
