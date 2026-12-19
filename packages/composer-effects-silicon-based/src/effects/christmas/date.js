// Christmas Eve and Christmas Day, by local calendar date.
export function matchesChristmas(date) {
  return date.getMonth() === 11 && (date.getDate() === 24 || date.getDate() === 25)
}
