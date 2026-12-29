import { AlertTriangle, CheckCircle2, ClipboardCopy, Eraser, Wand2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import Help from './Help'
import { payrollConfig as cfg } from '../config/payrollConfig'
import { receivesTips } from '../config/industries'
import { formatCurrency, formatDate } from '../lib/format'
import { baseRateForEntry, tipCreditRate, tippedOvertimeRate } from '../lib/payroll'
import { parseISODate, toISODate } from '../lib/schedule'
import {
  BREAK_CHOICES, clockOptions, dayHasEntry, dayHours, dayProblem, formatClock, summarizeTimesheet, timesheetPatch,
} from '../lib/timesheet'
import { usePrefs } from '../prefs'
import { useStore } from '../store'
import type { DayPunch, Employee } from '../types'

type T = (ko: string, en: string) => string
type Lang = 'ko' | 'en'

const problemText = (p: ReturnType<typeof dayProblem>, t: T) =>
  p === 'missing_out' ? t('퇴근 시각이 없어요', 'Missing time out')
    : p === 'missing_in' ? t('출근 시각이 없어요', 'Missing time in')
      : p === 'break_incomplete' ? t('휴게 시작·끝을 둘 다 넣어 주세요', 'Enter both break start and end')
        : p === 'break_too_long' ? t('휴게 시간이 근무보다 길어요', 'Break is longer than the shift')
          : ''

const breakLabel = (m: number, t: T) =>
  m === 0 ? t('휴게 없음', 'No break') : m < 60 ? t(`${m}분`, `${m} min`) : m % 60 ? t(`${Math.floor(m / 60)} hr ${m % 60}분`, `${Math.floor(m / 60)} hr ${m % 60}m`) : t(`${m / 60} hr`, `${m / 60} hr`)

/** 시각 고르기 — 15분 간격, 오전 5시부터 시작해 새벽 시간은 맨 아래 (마감 근무 퇴근용) */
function TimeSelect({ value, onChange, disabled, label, lang, placeholder }: {
  value?: string; onChange: (v: string | undefined) => void; disabled?: boolean; label: string; lang: Lang; placeholder: string
}) {
  const opts = useMemo(() => {
    const all = clockOptions(value)
    return [...all.filter((v) => v >= '05:00'), ...all.filter((v) => v < '05:00')]
  }, [value])
  return (
    <select className={`ts-select${value ? ' set' : ''}`} value={value ?? ''} disabled={disabled} aria-label={label} onChange={(e) => onChange(e.target.value || undefined)}>
      <option value="">{placeholder}</option>
      {opts.map((v) => <option key={v} value={v}>{formatClock(v, lang)}</option>)}
    </select>
  )
}

/** 휴게 길이 고르기 (엑셀에서 가져온 시작·끝 시각이 있으면 그 시각을 그대로 보여 줌) */
function BreakSelect({ p, onChange, disabled, label, t, lang }: {
  p?: DayPunch; onChange: (patch: Partial<DayPunch>) => void; disabled?: boolean; label: string; t: T; lang: Lang
}) {
  const custom = !!(p?.breakStart && p?.breakEnd)
  const value = custom ? 'custom' : String(p?.breakMinutes ?? 0)
  const choices: number[] = [...BREAK_CHOICES]
  if (!custom && p?.breakMinutes && !choices.includes(p.breakMinutes)) choices.push(p.breakMinutes)
  return (
    <select className={`ts-select${value !== '0' ? ' set' : ''}`} value={value} disabled={disabled} aria-label={label}
      onChange={(e) => e.target.value !== 'custom' && onChange({ breakMinutes: Number(e.target.value) || undefined, breakStart: undefined, breakEnd: undefined })}>
      {custom && <option value="custom">{formatClock(p!.breakStart, lang)}–{formatClock(p!.breakEnd, lang)}</option>}
      {choices.sort((a, b) => a - b).map((m) => <option key={m} value={m}>{breakLabel(m, t)}</option>)}
    </select>
  )
}

/** 일별 타임시트 — 달력에서 날마다 출근·퇴근·휴게를 고르면 급여 실행의 정규·OT 시간과 팁이 자동으로 채워짐 */

/**
 * 한 직원의 기간 타임시트 (달력). 급여 실행 표의 직원 줄을 펼치면 보이고, 회계법인 타임시트 탭에서도 씀.
 * 이름은 바깥(표 줄·직원 목록)에 이미 있으므로 여기서는 다시 보여 주지 않음.
 */
export default function TimesheetPanel({ e, disabled, facts = false, summary = false }: { e: Employee; disabled: boolean; facts?: boolean; summary?: boolean }) {
  const { t, lang, locale } = usePrefs()
  const { time, setTime, results, period, company } = useStore()
  const [today] = useState(() => toISODate(new Date()))
  const [fill, setFill] = useState<{ in?: string; out?: string; breakMinutes: number }>({ in: '09:00', out: '17:00', breakMinutes: 30 })
  const md = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`
  const longDate = (iso: string) => formatDate(parseISODate(iso), locale, { month: 'short', day: 'numeric', year: 'numeric' })
  const entry = time[e.id]
  const daily = entry?.daily ?? {}
  const s = summarizeTimesheet(daily, period.start, period.end)
  // 레스토랑(팁 사용) 고객은 시급 직원 모두 요일별 팁 칸을 보여 줌 (주방 팁 풀 등) — 사용자 요청
  const showTips = (company.industry === 'restaurant' && company.tipsEnabled) || receivesTips(e.role, company.tipsEnabled) || s.tipsEntered
  const freq = e.payFrequency ?? 'biweekly'
  const rate = entry?.rate ?? baseRateForEntry(e, freq)
  const tipped = e.payType === 'tipped'
  const otRate = tipped ? tippedOvertimeRate(rate) : rate * cfg.overtimeMultiplier
  const result = results.find((r) => r.employeeId === e.id)
  const ptoHours = Object.values(entry?.timeOff ?? {}).reduce((a, h) => a + h, 0)
  const weekly = freq === 'weekly' || freq === 'biweekly'
  const weekdays = s.weeks[0]?.days.map((d) => formatDate(parseISODate(d), locale, { weekday: 'short' })) ?? []

  const outside = (iso: string) => iso < e.hireDate ? t('입사 전', 'Before start') : e.terminationDate && iso > e.terminationDate ? t('퇴사 후', 'After last day') : ''
  const write = (next: Record<string, DayPunch>) => setTime(e.id, timesheetPatch(next, period.start, period.end))
  const setDay = (iso: string, patch: Partial<DayPunch>) => {
    const day: DayPunch = { ...daily[iso], ...patch }
    for (const k of Object.keys(day) as (keyof DayPunch)[]) if (day[k] === undefined || day[k] === '') delete day[k]
    write({ ...daily, [iso]: day })
  }
  const clearDay = (iso: string) => {
    const next = { ...daily }
    delete next[iso]
    write(next)
  }
  const copyFromPrevious = (iso: string) => {
    const prev = Object.keys(daily).filter((d) => d < iso && dayHours(daily[d]) > 0).sort().pop()
    if (!prev) return
    const { in: a, breakStart, breakEnd, breakMinutes, out } = daily[prev]
    setDay(iso, { in: a, breakStart, breakEnd, breakMinutes, out })
  }
  /** 비어 있는 평일(월~금)에 같은 시간 채우기 */
  const emptyWeekdays = s.weeks.flatMap((w) => w.days).filter((d) => {
    const dow = parseISODate(d).getDay()
    return dow > 0 && dow < 6 && !outside(d) && !daily[d]?.in && !daily[d]?.out
  })
  const fillWeekdays = () => {
    if (!fill.in || !fill.out) return
    const next = { ...daily }
    for (const d of emptyWeekdays) next[d] = { ...next[d], in: fill.in, out: fill.out, ...(fill.breakMinutes ? { breakMinutes: fill.breakMinutes } : {}) }
    write(next)
  }

  return (
    <section className="ts-sheet">
      {!summary && (s.hours > 0 || s.tipsEntered) && (
        <div className="ts-applied" key={`${s.regular}-${s.overtime}-${entry?.cashTips}-${entry?.cardTips}`}>
          <CheckCircle2 size={16} aria-hidden />
          <span>{t('급여에 반영됨', 'In payroll')}</span>
          <b>{t(`정규 ${s.regular} hr`, `Regular ${s.regular} hr`)}</b>
          <b className={s.overtime > 0 ? 'ot' : ''}>{t(`초과근무 ${s.overtime} hr`, `OT ${s.overtime} hr`)}</b>
          {s.tipsEntered && <b>{t('팁', 'Tips')} {formatCurrency((entry?.cashTips ?? 0) + (entry?.cardTips ?? 0))}</b>}
        </div>
      )}
      {facts && (
      <div className="ts-emp">
        <dl className="ts-facts">
          <div><dt>{tipped ? t('현금 시급', 'Cash wage') : t('시급', 'Hourly rate')}</dt><dd>{formatCurrency(rate)}{entry?.rate !== undefined && <small className="tag info">{t('이번 회차', 'This run')}</small>}</dd></div>
          <div><dt>{t('초과근무 시급', 'OT rate')}</dt><dd>{formatCurrency(otRate)}</dd></div>
          {tipped && <div><dt>{t('팁 크레딧', 'Tip credit')}</dt><dd>{formatCurrency(tipCreditRate(rate))}/hr</dd></div>}
          <div><dt>{t('입사일', 'Start date')}</dt><dd>{longDate(e.hireDate)}{e.terminationDate && <span className="warn-text">· {t(`퇴사 ${longDate(e.terminationDate)}`, `left ${longDate(e.terminationDate)}`)}</span>}</dd></div>
        </dl>
      </div>
      )}

      {!disabled && emptyWeekdays.length > 0 && (
        <div className="ts-quickfill">
          <span className="ts-qf-title"><Wand2 size={16} aria-hidden /> {t('평일 한 번에 채우기', 'Fill weekdays at once')}</span>
          <label>{t('출근', 'In')} <TimeSelect value={fill.in} lang={lang} placeholder="—" label={t('출근', 'Time in')} onChange={(v) => setFill((f) => ({ ...f, in: v }))} /></label>
          <label>{t('퇴근', 'Out')} <TimeSelect value={fill.out} lang={lang} placeholder="—" label={t('퇴근', 'Time out')} onChange={(v) => setFill((f) => ({ ...f, out: v }))} /></label>
          <label>{t('휴게', 'Break')}
            <select className="ts-select set" value={fill.breakMinutes} aria-label={t('휴게', 'Break')} onChange={(ev) => setFill((f) => ({ ...f, breakMinutes: Number(ev.target.value) }))}>
              {BREAK_CHOICES.map((m) => <option key={m} value={m}>{breakLabel(m, t)}</option>)}
            </select>
          </label>
          <button className="btn sm primary" disabled={!fill.in || !fill.out} onClick={fillWeekdays}>
            {t(`빈 평일 ${emptyWeekdays.length}일에 넣기`, `Fill ${emptyWeekdays.length} empty weekdays`)}
          </button>
        </div>
      )}

      <div className="ts-calendar">
        <div className="ts-cal-row ts-cal-head" aria-hidden>
          {weekdays.map((w, i) => <span key={i}>{w}</span>)}
          <span>{t('주 합계', 'Week')}</span>
        </div>
        {s.weeks.map((w, wi) => (
          <div key={w.days[0]} className="ts-cal-row">
            {w.days.map((iso) => {
              const p = daily[iso]
              const off = outside(iso)
              const problem = dayProblem(p)
              const h = dayHours(p)
              const dow = parseISODate(iso).getDay()
              const lock = disabled || (!!off && !dayHasEntry(p))
              const cls = ['ts-cell', dow === 0 || dow === 6 ? 'weekend' : '', h > 0 ? 'worked' : '', problem ? 'problem' : '', off ? 'off' : '', iso === today ? 'today' : ''].filter(Boolean).join(' ')
              return (
                <div key={iso} className={cls}>
                  <div className="ts-cell-head">
                    <span className="ts-date"><small>{formatDate(parseISODate(iso), locale, { weekday: 'short' })}</small> {md(iso)}</span>
                    {h > 0 ? <span className="ts-chip">{h} hr</span> : problem ? <span className="ts-chip warn" title={problemText(problem, t)}><AlertTriangle size={12} aria-hidden /></span> : null}
                  </div>
                  {lock && !dayHasEntry(p) ? (
                    <div className="ts-cell-empty">{off || '—'}</div>
                  ) : (
                    <>
                      <label className="ts-field"><span>{t('출근', 'In')}</span>
                        <TimeSelect value={p?.in} disabled={lock} lang={lang} placeholder={t('출근', 'In')} label={`${md(iso)} ${t('출근', 'time in')}`} onChange={(v) => setDay(iso, { in: v })} />
                      </label>
                      <label className="ts-field"><span>{t('퇴근', 'Out')}</span>
                        <TimeSelect value={p?.out} disabled={lock} lang={lang} placeholder={t('퇴근', 'Out')} label={`${md(iso)} ${t('퇴근', 'time out')}`} onChange={(v) => setDay(iso, { out: v })} />
                      </label>
                      <label className="ts-field"><span>{t('휴게', 'Break')}</span>
                        <BreakSelect p={p} disabled={lock} t={t} lang={lang} label={`${md(iso)} ${t('휴게', 'break')}`} onChange={(patch) => setDay(iso, patch)} />
                      </label>
                      {showTips && (
                        <div className="ts-tips">
                          <span className="ts-tips-label">{t('팁', 'Tips')}</span>
                          {(['cashTips', 'cardTips'] as const).map((k) => (
                            <label key={k} className="ts-money" title={k === 'cashTips' ? t('현금 팁', 'Cash tips') : t('카드 팁', 'Card tips')}>
                              <span aria-hidden>$</span>
                              <input type="number" inputMode="decimal" min={0} step="0.01" disabled={lock} placeholder={k === 'cashTips' ? t('현금', 'Cash') : t('카드', 'Card')} value={p?.[k] ?? ''}
                                aria-label={`${md(iso)} ${k === 'cashTips' ? t('현금 팁', 'cash tips') : t('카드 팁', 'card tips')}`}
                                onChange={(ev) => setDay(iso, { [k]: ev.target.value === '' ? undefined : Math.max(0, Number(ev.target.value) || 0) })} />
                            </label>
                          ))}
                        </div>
                      )}
                      <input className="ts-note" type="text" maxLength={200} disabled={lock} value={p?.note ?? ''} placeholder={t('메모', 'Note')} aria-label={`${md(iso)} ${t('메모', 'note')}`} onChange={(ev) => setDay(iso, { note: ev.target.value || undefined })} />
                      {problem && <small className="ts-cell-problem">{problemText(problem, t)}</small>}
                      {!lock && (
                        <div className="ts-cell-tools">
                          <button type="button" title={t('앞 근무일과 같게', 'Same as previous shift')} aria-label={t('앞 근무일과 같게', 'Same as previous shift')} onClick={() => copyFromPrevious(iso)}><ClipboardCopy size={14} aria-hidden /></button>
                          {dayHasEntry(p) && <button type="button" title={t('이 날 지우기', 'Clear day')} aria-label={t('이 날 지우기', 'Clear day')} onClick={() => clearDay(iso)}><Eraser size={13} aria-hidden /></button>}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )
            })}
            {Array.from({ length: 7 - w.days.length }, (_, i) => <div key={`pad${i}`} className="ts-cell pad" aria-hidden />)}
            <div className={`ts-week-sum${w.overtime > 0 ? ' hot' : ''}`}>
              <span className="muted small">{t(`${wi + 1}주차`, `Week ${wi + 1}`)}</span>
              <strong>{w.hours} hr</strong>
              <span className="small">{t(`정규 ${w.regular} hr`, `${w.regular} hr reg`)}</span>
              {w.overtime > 0 && <span className="ts-ot">{t(`초과 ${w.overtime} hr`, `${w.overtime} hr OT`)}</span>}
              {showTips && <span className="ts-week-tips">{t('팁', 'Tips')} {formatCurrency(w.days.reduce((x, d) => x + (daily[d]?.cashTips ?? 0) + (daily[d]?.cardTips ?? 0), 0))}</span>}
            </div>
          </div>
        ))}
      </div>

      {summary && (
      <div className="card ts-summary">
        <h3>{t('이번 기간 합계', 'Period totals')} <span className="ts-sync"><CheckCircle2 size={13} aria-hidden /> {t('급여 실행에 자동 반영', 'Synced to payroll')}</span>
          <Help>
            {weekly
              ? t('달력 한 줄이 한 주예요. 초과근무는 주마다 40 hr을 넘는 시간이고, 휴게 시간은 무급으로 빠져요.', 'Each calendar row is one workweek. Overtime is hours over 40 in a week; breaks are unpaid.')
              : t('월 2회·매월 급여는 주(週)가 급여 기간 경계에서 나뉠 수 있어요. 기간 첫날부터 7일씩 계산했고, 경계에 걸친 주의 초과근무는 회계법인이 확인해요.', 'With semimonthly or monthly pay, workweeks can straddle periods. We count 7-day weeks from the period start; your CPA reviews overtime in split weeks.')}
            {showTips && !s.tipsEntered && <> {t('날마다 팁을 적지 않으면 급여 실행 화면에 넣은 팁 합계를 그대로 써요.', 'Without daily tips, the tip totals on the payroll screen are used.')}</>}
          </Help>
        </h3>
        <dl className="ts-sum-grid">
          <div><dt>{t('총 근무', 'Total hours')}</dt><dd>{s.hours} hr</dd></div>
          <div><dt>{t('정규', 'Regular')}</dt><dd>{s.regular} hr</dd></div>
          <div className={s.overtime > 0 ? 'hot' : ''}><dt>{t('초과근무', 'Overtime')}</dt><dd>{s.overtime} hr</dd></div>
          {ptoHours > 0 && <div><dt>{t('휴가(PTO)', 'PTO')}</dt><dd>{ptoHours} hr</dd></div>}
          {showTips && <div><dt>{t('팁 (현금 / 카드)', 'Tips (cash / card)')}</dt><dd>{formatCurrency(entry?.cashTips ?? 0)} / {formatCurrency(entry?.cardTips ?? 0)}</dd></div>}
          {result && <div className="gross"><dt>{t('예상 총급여', 'Est. gross pay')}</dt><dd>{formatCurrency(result.grossPay)}</dd></div>}
        </dl>
        {result && result.tipMakeUp > 0 && (
          <p className="small warn-text"><AlertTriangle size={14} aria-hidden /> {t(`팁이 팁 크레딧보다 적어 최저임금 보전 ${formatCurrency(result.tipMakeUp)}이 더해졌어요.`, `Tips were below the tip credit — ${formatCurrency(result.tipMakeUp)} minimum-wage make-up added.`)}</p>
        )}
        {s.problems.length > 0 && (
          <ul className="ts-problems">
            {s.problems.map((d) => <li key={d}><AlertTriangle size={14} aria-hidden /> {md(d)} — {problemText(dayProblem(daily[d]), t)}</li>)}
          </ul>
        )}
      </div>
      )}
      {!summary && s.problems.length > 0 && (
        <ul className="ts-problems">
          {s.problems.map((d) => <li key={d}><AlertTriangle size={14} aria-hidden /> {md(d)} — {problemText(dayProblem(daily[d]), t)}</li>)}
        </ul>
      )}
    </section>
  )
}
