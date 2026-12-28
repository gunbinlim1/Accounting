/**
 * 일별 타임시트 → 급여 실행 시간 계산.
 *
 * 회계법인 엑셀 양식(Biweekly Timesheet Template)과 같은 규칙:
 * - 하루 근무 = (퇴근 − 출근) − (휴게 끝 − 휴게 시작), 자정을 넘기면 다음 날로 봄, 소수 둘째 자리 반올림
 * - 휴게는 시작·끝이 둘 다 있을 때 그 사이를, 없으면 고른 휴게 길이(breakMinutes)를 뺌 (무급 휴게)
 * - 초과근무는 주(週) 단위: 급여 기간 첫날부터 7일씩 끊어 주 40시간 넘는 부분 (FLSA)
 */
import { payrollConfig as cfg } from '../config/payrollConfig'
import type { DayPunch, TimeEntry } from '../types'
import { addDaysIso } from './employment'

const round2 = (n: number) => Math.round(n * 100) / 100

/** 'HH:MM' → 자정부터 분. 잘못된 값은 null */
export function clockMinutes(v: string | undefined): number | null {
  if (!v) return null
  const m = /^(\d{1,2}):(\d{2})$/.exec(v.trim())
  if (!m) return null
  const h = Number(m[1]), min = Number(m[2])
  if (h > 23 || min > 59) return null
  return h * 60 + min
}

const span = (from: number, to: number) => (to - from + 1440) % 1440

/** 무급 휴게(분): 시작·끝 시각이 둘 다 있으면 그 사이, 아니면 고른 길이 */
export function breakOf(p: DayPunch | undefined): number {
  const bs = clockMinutes(p?.breakStart), be = clockMinutes(p?.breakEnd)
  if (bs !== null && be !== null) return span(bs, be)
  return bs === null && be === null ? Math.max(0, p?.breakMinutes ?? 0) : 0
}

/** 하루 근무 시간 (출근·퇴근 둘 다 있어야 계산) */
export function dayHours(p: DayPunch | undefined): number {
  const a = clockMinutes(p?.in), b = clockMinutes(p?.out)
  if (a === null || b === null) return 0
  return Math.max(0, round2((span(a, b) - breakOf(p)) / 60))
}

/** 시각 고르기 목록: 15분 간격 + 목록에 없는 기존 값 */
export function clockOptions(current?: string, step = 15): string[] {
  const out: string[] = []
  for (let m = 0; m < 1440; m += step) out.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`)
  if (current && clockMinutes(current) !== null && !out.includes(current)) out.push(current)
  return out.sort()
}

/** 휴게 길이 고르기 목록(분) */
export const BREAK_CHOICES = [0, 15, 30, 45, 60, 90, 120] as const

/** 시급·팁 직원 중 이번 기간 타임시트를 입력한 사람 수 (연봉 직원은 타임시트가 필요 없음) */
export function timesheetProgress(
  employees: { id: string; payType: string }[], time: Record<string, TimeEntry | undefined>, start: string, end: string,
): { total: number; started: number; problems: number } {
  const hourly = employees.filter((e) => e.payType !== 'salary')
  let started = 0, problems = 0
  for (const e of hourly) {
    if (usesTimesheet(time[e.id], start, end)) started++
    if (summarizeTimesheet(time[e.id]?.daily, start, end).problems.length) problems++
  }
  return { total: hourly.length, started, problems }
}

/** 입력이 덜 된 날: 출근·퇴근 중 하나만, 휴게 시작·끝 중 하나만, 휴게가 근무보다 김 */
export function dayProblem(p: DayPunch | undefined): 'missing_out' | 'missing_in' | 'break_incomplete' | 'break_too_long' | null {
  if (!p) return null
  const a = clockMinutes(p.in), b = clockMinutes(p.out)
  const bs = clockMinutes(p.breakStart), be = clockMinutes(p.breakEnd)
  if (a !== null && b === null) return 'missing_out'
  if (a === null && b !== null) return 'missing_in'
  if ((bs === null) !== (be === null)) return 'break_incomplete'
  if (a !== null && b !== null && breakOf(p) >= span(a, b) && breakOf(p) > 0) return 'break_too_long'
  return null
}

export const dayHasEntry = (p: DayPunch | undefined) =>
  !!p && !!(p.in || p.out || p.breakStart || p.breakEnd || (p.breakMinutes ?? 0) > 0 || (p.cashTips ?? 0) > 0 || (p.cardTips ?? 0) > 0 || p.note?.trim())

/** 급여 기간의 날짜 목록 */
export function periodDays(start: string, end: string): string[] {
  const out: string[] = []
  for (let d = start; d <= end && out.length < 62; d = addDaysIso(d, 1)) out.push(d)
  return out
}

export interface TimesheetWeek {
  days: string[]
  hours: number
  regular: number
  overtime: number
}

export interface TimesheetSummary {
  weeks: TimesheetWeek[]
  hours: number
  regular: number
  overtime: number
  cashTips: number
  cardTips: number
  /** 하루라도 팁을 적었는지 (안 적었으면 급여 실행 표의 팁을 그대로 둠) */
  tipsEntered: boolean
  /** 입력이 덜 된 날짜 */
  problems: string[]
  /** 기록이 있는 날 수 */
  daysWorked: number
}

export function summarizeTimesheet(daily: Record<string, DayPunch> | undefined, start: string, end: string): TimesheetSummary {
  const days = periodDays(start, end)
  const weeks: TimesheetWeek[] = []
  let cashTips = 0, cardTips = 0, tipsEntered = false, daysWorked = 0
  const problems: string[] = []
  for (let i = 0; i < days.length; i += 7) {
    const wd = days.slice(i, i + 7)
    const hours = round2(wd.reduce((a, d) => a + dayHours(daily?.[d]), 0))
    const regular = Math.min(cfg.overtimeThreshold, hours)
    weeks.push({ days: wd, hours, regular: round2(regular), overtime: round2(hours - regular) })
  }
  for (const d of days) {
    const p = daily?.[d]
    if (!p) continue
    if (dayHours(p) > 0) daysWorked++
    if (dayProblem(p)) problems.push(d)
    if (p.cashTips !== undefined || p.cardTips !== undefined) tipsEntered = true
    cashTips += p.cashTips ?? 0
    cardTips += p.cardTips ?? 0
  }
  const sum = (k: 'hours' | 'regular' | 'overtime') => round2(weeks.reduce((a, w) => a + w[k], 0))
  return { weeks, hours: sum('hours'), regular: sum('regular'), overtime: sum('overtime'), cashTips: round2(cashTips), cardTips: round2(cardTips), tipsEntered, problems, daysWorked }
}

/** 타임시트를 쓰는 중인지 (기간 안에 기록이 하루라도 있음) */
export const usesTimesheet = (t: TimeEntry | undefined, start: string, end: string) =>
  !!t?.daily && Object.entries(t.daily).some(([d, p]) => d >= start && d <= end && dayHasEntry(p))

/** 타임시트 변경 → 급여 실행 칸에 넣을 값 (팁은 타임시트에 적었을 때만 덮어씀) */
export function timesheetPatch(daily: Record<string, DayPunch>, start: string, end: string): Partial<TimeEntry> {
  const clean = Object.fromEntries(Object.entries(daily).filter(([d, p]) => d >= start && d <= end && dayHasEntry(p)))
  const s = summarizeTimesheet(clean, start, end)
  return {
    daily: clean,
    regular: s.regular,
    overtime: s.overtime,
    ...(s.tipsEntered ? { cashTips: s.cashTips, cardTips: s.cardTips } : {}),
  }
}

/** 'HH:MM' → '오전 9:30' / '9:30 AM' */
export function formatClock(v: string | undefined, lang: 'ko' | 'en'): string {
  const m = clockMinutes(v)
  if (m === null) return ''
  const h = Math.floor(m / 60), min = String(m % 60).padStart(2, '0')
  const h12 = h % 12 === 0 ? 12 : h % 12
  return lang === 'ko' ? `${h < 12 ? '오전' : '오후'} ${h12}:${min}` : `${h12}:${min} ${h < 12 ? 'AM' : 'PM'}`
}

// ───────── 엑셀 양식(Biweekly Timesheet Template) 가져오기

type Cell = string | number | boolean | Date | null | undefined

/** 엑셀 시각 칸 → 'HH:MM' (시각 서식 Date, 하루 비율 숫자, '9:30 PM' 같은 글자 모두) */
export function excelClock(v: Cell): string | undefined {
  let mins: number | null = null
  if (v instanceof Date) mins = v.getUTCHours() * 60 + v.getUTCMinutes() + Math.round(v.getUTCSeconds() / 60)
  else if (typeof v === 'number' && Number.isFinite(v)) mins = Math.round((((v % 1) + 1) % 1) * 1440)
  else if (typeof v === 'string') {
    const m = /^\s*(\d{1,2})(?::(\d{2}))?(?::\d{2})?\s*([AaPp])?\.?[Mm]?\.?\s*$/.exec(v)
    if (m) {
      let h = Number(m[1])
      const min = Number(m[2] ?? 0)
      const ap = m[3]?.toLowerCase()
      if (ap === 'p' && h < 12) h += 12
      if (ap === 'a' && h === 12) h = 0
      if (h <= 23 && min <= 59) mins = h * 60 + min
    }
  }
  if (mins === null) return undefined
  mins %= 1440
  return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`
}

const money = (v: Cell): number | undefined => {
  if (typeof v === 'number' && Number.isFinite(v)) return round2(Math.max(0, v))
  if (typeof v === 'string' && v.trim()) {
    const n = Number(v.replace(/[$,\s]/g, ''))
    return Number.isFinite(n) ? round2(Math.max(0, n)) : undefined
  }
  return undefined
}

const isoOf = (v: Cell): string | undefined => {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10)
  return undefined
}

export interface TemplateSheet {
  sheet: string
  name: string
  position?: string
  /** 기간 첫날부터 며칠째(0~13) → 기록 */
  days: Record<number, DayPunch>
}

export interface TemplateImport {
  /** 양식 Summary 시트의 급여 기간 마지막 날 (H2) */
  periodEnd?: string
  sheets: TemplateSheet[]
}

/**
 * 양식 직원 시트 구조: B5 이름, B6 직무, 1주차 11행(날짜 12, 출근 13, 휴게 시작 14, 휴게 끝 15, 퇴근 16, 팁 18, 메모 19),
 * 2주차 21행(같은 순서 22~29), 요일 칸 B~H. 이름이 비었거나 기록이 없는 시트, 'Example' 시트는 건너뜀.
 */
export function parseTimesheetTemplate(sheets: { sheet: string; data: Cell[][] }[]): TemplateImport {
  const at = (data: Cell[][], row: number, col: number) => data[row - 1]?.[col]
  const summary = sheets.find((s) => s.sheet.trim().toLowerCase() === 'summary')
  const periodEnd = summary ? isoOf(at(summary.data, 2, 7)) : undefined
  const out: TemplateSheet[] = []
  for (const { sheet, data } of sheets) {
    if (/^(summary|example)$/i.test(sheet.trim())) continue
    if (String(at(data, 5, 0) ?? '').trim().toLowerCase() !== 'employee') continue
    const name = String(at(data, 5, 1) ?? '').trim()
    if (!name) continue
    const days: Record<number, DayPunch> = {}
    for (const [wk, r0] of [[0, 11], [1, 21]] as const) {
      for (let j = 0; j < 7; j++) {
        const col = j + 1
        const p: DayPunch = {}
        const tin = excelClock(at(data, r0 + 2, col)), bs = excelClock(at(data, r0 + 3, col))
        const be = excelClock(at(data, r0 + 4, col)), tout = excelClock(at(data, r0 + 5, col))
        const tips = money(at(data, r0 + 7, col))
        const note = at(data, r0 + 8, col)
        if (tin) p.in = tin
        if (bs) p.breakStart = bs
        if (be) p.breakEnd = be
        if (tout) p.out = tout
        if (tips !== undefined) p.cashTips = tips
        if (note !== null && note !== undefined && String(note).trim()) p.note = String(note).trim().slice(0, 200)
        if (dayHasEntry(p)) days[wk * 7 + j] = p
      }
    }
    const position = String(at(data, 6, 1) ?? '').trim() || undefined
    out.push({ sheet, name, position, days })
  }
  return { periodEnd, sheets: out }
}

const norm = (s: string) => s.toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9가-힣 ]/g, ' ').split(/\s+/).filter(Boolean)

/** 양식에 적힌 이름 → 포털 직원 (성·이름 순서, 쉼표, 가운데 이니셜 무시) */
export function matchEmployee<E extends { id: string; firstName: string; lastName: string }>(name: string, employees: E[]): E | undefined {
  const words = norm(name)
  if (!words.length) return undefined
  const key = (ws: string[]) => [...ws].filter((w) => w.length > 1).sort().join(' ')
  const k = key(words)
  return employees.find((e) => key([...norm(e.firstName), ...norm(e.lastName)]) === k)
}
