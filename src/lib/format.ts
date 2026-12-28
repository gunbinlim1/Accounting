const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const usdWhole = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })

export const formatCurrency = (value: number): string => usd.format(value)

export const formatCurrencyWhole = (value: number): string => usdWhole.format(value)

export const formatPercent = (value: number, digits = 1): string => `${(value * 100).toFixed(digits)}%`

export const formatSigned = (value: number): string =>
  `${value > 0 ? '+' : value < 0 ? '−' : ''}${usd.format(Math.abs(value))}`

/**
 * 날짜 표시: 날짜(일)가 들어가는 표시는 모두 '2026/12/26' 형식으로 통일 (사용자 결정).
 * 요일을 요청하면 '2026/12/26 (토)' / '2026/12/26 Sat', 시각을 요청하면 뒤에 붙임.
 * 일이 없는 표시(예: '2026년 12월', 'December')는 그 언어 방식 그대로.
 */
export const formatDate = (d: Date, locale: string, opts?: Intl.DateTimeFormatOptions): string => {
  const o = opts ?? { month: 'long', day: 'numeric', weekday: 'short' }
  if (!o.day) return d.toLocaleDateString(locale, o)
  const ymd = `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`
  const ko = locale.startsWith('ko')
  const wd = o.weekday ? d.toLocaleDateString(locale, { weekday: 'short' }) : ''
  const time = o.hour ? d.toLocaleTimeString(locale, { hour: 'numeric', ...(o.minute ? { minute: '2-digit' } : {}) }) : ''
  return [ymd, wd && (ko ? `(${wd})` : wd), time].filter(Boolean).join(' ')
}

/** 'YYYY-MM-DD' → '2026/12/26' */
export const formatIso = (iso: string): string => iso.slice(0, 10).replaceAll('-', '/')

export const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('')
