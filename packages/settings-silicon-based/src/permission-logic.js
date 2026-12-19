// The auto-review experiment still asks for explicit risk acceptance when it
// is chosen from the permission menu. The optional preference skips only that
// gate, and only for `auto`; Full access keeps its confirmation every time.

export const FULL_ACCESS_PRESET = 'danger-full-access'
export const AUTO_REVIEW_PRESET = 'auto'

export function needsPermissionConfirmation(preset, skipAutoReviewConfirmation) {
  return preset === FULL_ACCESS_PRESET
    || (preset === AUTO_REVIEW_PRESET && !skipAutoReviewConfirmation)
}

/**
 * Advance a slash `/permission` popup that is waiting on the Auto review risk
 * gate. Returns whether a confirmation step was advanced.
 */
export function advanceAutoReviewConfirmation(popup) {
  const state = popup.state.getSnapshot()
  if (!state.open || state.confirming?.id !== AUTO_REVIEW_PRESET) return false
  if (!state.acknowledged) popup.acknowledge(true)
  const next = popup.state.getSnapshot()
  if (!next.open || next.confirming?.id !== AUTO_REVIEW_PRESET || !next.acknowledged) return false
  void popup.confirm()
  return true
}
