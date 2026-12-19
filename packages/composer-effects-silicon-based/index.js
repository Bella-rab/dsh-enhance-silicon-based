/**
 * Host half of [硅基]氛围 (composer-effects-silicon-based).
 *
 * This package's root Loader row is the identity that lets DSH load its own
 * ./client.js bundle. The atmosphere itself is browser UI, so this Host half
 * only owns the profile-backed options the settings page edits.
 *
 * @module composer-effects-silicon-based
 */

import z from '@deepseek-ai/schemastery'

// DSH projects volatile fields into the shared, profile-backed settings form.
// The default keeps the atmosphere usable when the settings plugin is off.
export const Config = z.object({
  holiday: z.boolean().default(true).volatile(),
})

export function apply() {
  // The client module owns the atmosphere UI.
}
