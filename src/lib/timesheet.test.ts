import { describe, expect, it } from 'vitest'
import type { DayPunch } from '../types'
import {
  clockMinutes, clockOptions, dayHours, timesheetProgress, dayProblem, excelClock, matchEmployee, parseTimesheetTemplate, periodDays, summarizeTimesheet, timesheetPatch, usesTimesheet,
} from './timesheet'

// 엑셀 양식의 예시 직원 (Jane Doe) — 기간 2026-12-27(일) ~ 2027-01-09(토)
const START = '2026-12-27', END = '2027-01-09'
const lunch: DayPunch = { in: '10:00', breakStart: '14:00', breakEnd: '14:30', out: '19:30' }
const jane: Record<string, DayPunch> = {
  '2026-12-28': { ...lunch, cashTips: 70 },
  '2026-12-29': { ...lunch, cashTips: 65 },
  '2026-12-30': { ...lunch, cashTips: 60 },
  '2026-12-31': { ...lunch, cashTips: 75 },
  '2027-01-01': { in: '16:00', out: '01:00', cashTips: 150, note: 'Closing' },
  '2027-01-04': { in: '11:00', out: '19:00', cashTips: 30 },
  '2027-01-05': { in: '11:00', out: '19:00', cashTips: 25 },
  '2027-01-07': { in: '11:00', out: '19:00', cashTips: 20 },
  '2027-01-08': { in: '11:00', out: '19:00', cashTips: 25 },
}

describe('timesheet', () => {
  it('reads clock times', () => {
    expect(clockMinutes('09:30')).toBe(570)
    expect(clockMinutes('7:05')).toBe(425)
    expect(clockMinutes('24:00')).toBeNull()
    expect(clockMinutes('')).toBeNull()
  })

  it('computes a day like the Excel template', () => {
    expect(dayHours(lunch)).toBe(9)
    expect(dayHours({ in: '16:00', out: '01:00' })).toBe(9) // 자정 넘김
    expect(dayHours({ in: '22:00', breakStart: '23:50', breakEnd: '00:20', out: '06:00' })).toBe(7.5)
    expect(dayHours({ in: '09:00', out: '17:20' })).toBe(8.33)
    expect(dayHours({ in: '09:00' })).toBe(0)
    expect(dayHours({ in: '09:00', breakStart: '12:00', out: '17:00' })).toBe(8) // 휴게 끝 없으면 안 뺌
    expect(dayHours({ in: '09:00', out: '17:30', breakMinutes: 30 })).toBe(8) // 휴게 길이로 고른 경우
    expect(dayHours({ in: '09:00', out: '17:30', breakMinutes: 30, breakStart: '12:00', breakEnd: '13:00' })).toBe(7.5) // 시각이 있으면 시각 우선
    expect(dayProblem({ in: '09:00', out: '09:30', breakMinutes: 60 })).toBe('break_too_long')
  })

  it('flags incomplete days', () => {
    expect(dayProblem({ in: '09:00' })).toBe('missing_out')
    expect(dayProblem({ out: '17:00' })).toBe('missing_in')
    expect(dayProblem({ in: '09:00', out: '17:00', breakStart: '12:00' })).toBe('break_incomplete')
    expect(dayProblem({ in: '09:00', out: '10:00', breakStart: '12:00', breakEnd: '15:00' })).toBe('break_too_long')
    expect(dayProblem(lunch)).toBeNull()
  })

  it('splits overtime per workweek — Jane Doe example: 45h + 32h → 72 regular, 5 OT', () => {
    const s = summarizeTimesheet(jane, START, END)
    expect(s.weeks.map((w) => w.hours)).toEqual([45, 32])
    expect(s.weeks.map((w) => w.overtime)).toEqual([5, 0])
    expect(s.hours).toBe(77)
    expect(s.regular).toBe(72)
    expect(s.overtime).toBe(5)
    expect(s.cashTips).toBe(520)
    expect(s.tipsEntered).toBe(true)
    expect(s.daysWorked).toBe(9)
    expect(s.problems).toEqual([])
  })

  it('does not average two weeks (50h + 30h still has 10 OT)', () => {
    const d: Record<string, DayPunch> = {}
    periodDays(START, '2027-01-01').slice(1).forEach((day) => { d[day] = { in: '08:00', out: '18:00' } }) // 5일 × 10h
    periodDays('2027-01-03', END).slice(1, 4).forEach((day) => { d[day] = { in: '08:00', out: '18:00' } }) // 3일 × 10h
    const s = summarizeTimesheet(d, START, END)
    expect([s.regular, s.overtime]).toEqual([70, 10])
  })

  it('handles partial weeks in semimonthly periods', () => {
    const days = periodDays('2027-01-01', '2027-01-15')
    expect(days).toHaveLength(15)
    expect(summarizeTimesheet({}, '2027-01-01', '2027-01-15').weeks.map((w) => w.days.length)).toEqual([7, 7, 1])
  })

  it('builds the payroll patch; keeps run tips when no daily tips', () => {
    const p = timesheetPatch({ ...jane, '2027-02-01': lunch }, START, END)
    expect(p.regular).toBe(72)
    expect(p.overtime).toBe(5)
    expect(p.cashTips).toBe(520)
    expect(Object.keys(p.daily!)).not.toContain('2027-02-01')
    const noTips = timesheetPatch({ '2026-12-28': lunch }, START, END)
    expect(noTips.regular).toBe(9)
    expect('cashTips' in noTips).toBe(false)
    expect(usesTimesheet({ regular: 0, overtime: 0, cashTips: 0, cardTips: 0, daily: { '2026-12-28': lunch } }, START, END)).toBe(true)
    expect(usesTimesheet({ regular: 8, overtime: 0, cashTips: 0, cardTips: 0 }, START, END)).toBe(false)
  })

  it('lists clock choices and counts progress', () => {
    const opts = clockOptions()
    expect(opts).toHaveLength(96)
    expect(opts[0]).toBe('00:00')
    expect(opts).toContain('13:45')
    expect(clockOptions('10:07')).toContain('10:07')
    const people = [{ id: 'a', payType: 'hourly' }, { id: 'b', payType: 'tipped' }, { id: 'c', payType: 'salary' }]
    const p = timesheetProgress(people, { a: { regular: 0, overtime: 0, cashTips: 0, cardTips: 0, daily: { '2026-12-28': { in: '09:00' } } } }, START, END)
    expect(p).toEqual({ total: 2, started: 1, problems: 1 })
  })

  it('reads Excel time cells', () => {
    expect(excelClock(new Date('1899-12-30T10:00:00.000Z'))).toBe('10:00')
    expect(excelClock(0.5625)).toBe('13:30')
    expect(excelClock('9:30 PM')).toBe('21:30')
    expect(excelClock('12:15 am')).toBe('00:15')
    expect(excelClock('7:45')).toBe('07:45')
    expect(excelClock('closed')).toBeUndefined()
  })

  it('parses the timesheet template and matches employees', () => {
    const t = (h: number, m = 0) => new Date(Date.UTC(1899, 11, 30, h, m))
    const blank = () => Array.from({ length: 35 }, () => Array<unknown>(9).fill(null))
    const emp = blank()
    emp[4][0] = 'Employee'; emp[4][1] = 'Doe, Jane'; emp[5][1] = 'Server'
    emp[12][2] = t(10); emp[13][2] = t(14); emp[14][2] = t(14, 30); emp[15][2] = t(19, 30); emp[17][2] = 70
    emp[22][1] = t(11); emp[25][1] = t(19); emp[28][1] = 'Short day'
    const empty = blank(); empty[4][0] = 'Employee'
    const example = blank(); example[4][0] = 'Employee'; example[4][1] = 'Jane Doe (EXAMPLE)'; example[12][2] = t(9)
    const summary = blank(); summary[1][7] = new Date('2027-01-09T00:00:00.000Z')
    const r = parseTimesheetTemplate([
      { sheet: 'Summary', data: summary as never },
      { sheet: 'Emp 01', data: emp as never },
      { sheet: 'Emp 02', data: empty as never },
      { sheet: 'Example', data: example as never },
    ])
    expect(r.periodEnd).toBe('2027-01-09')
    expect(r.sheets).toHaveLength(1)
    expect(r.sheets[0].days[1]).toEqual({ ...lunch, cashTips: 70 })
    expect(r.sheets[0].days[7]).toEqual({ in: '11:00', out: '19:00', note: 'Short day' })
    const people = [{ id: 'a', firstName: 'Jane', lastName: 'Doe' }, { id: 'b', firstName: 'John', lastName: 'Doe' }]
    expect(matchEmployee('Doe, Jane', people)?.id).toBe('a')
    expect(matchEmployee('JANE A. DOE', people)?.id).toBe('a')
    expect(matchEmployee('Jane Smith', people)).toBeUndefined()
  })
})
