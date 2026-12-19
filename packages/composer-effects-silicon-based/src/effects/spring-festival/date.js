// Lunar New Year's Day (正月初一) in Gregorian month-day, 2020–2060.
// Intl's Chinese calendar disagrees with the official calendar in some years
// (2027 and 2030, for example), so the dates are kept as a table.
const LUNAR_NEW_YEAR = [
  '01-25', '02-12', '02-01', '01-22', '02-10', '01-29', '02-17', '02-06',
  '01-26', '02-13', '02-03', '01-23', '02-11', '01-31', '02-19', '02-08',
  '01-28', '02-15', '02-04', '01-24', '02-12', '02-01', '01-22', '02-10',
  '01-30', '02-17', '02-06', '01-26', '02-14', '02-02', '01-23', '02-11',
  '02-01', '02-19', '02-08', '01-28', '02-15', '02-04', '01-24', '02-12',
  '02-02',
]
const FIRST_YEAR = 2020
const DAY = 86400000

// From Chinese New Year's Eve (除夕) through the Lantern Festival (正月十五).
export function matchesSpringFestival(date) {
  const year = date.getFullYear()
  const newYear = LUNAR_NEW_YEAR[year - FIRST_YEAR]
  if (!newYear) return false
  const [month, day] = newYear.split('-').map(Number)
  const first = Date.UTC(year, month - 1, day)
  const today = Date.UTC(year, date.getMonth(), date.getDate())
  return today >= first - DAY && today <= first + 14 * DAY
}
