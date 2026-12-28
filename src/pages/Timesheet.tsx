import {
  AlertTriangle, ArrowRight, CalendarDays, CheckCircle2, ClipboardCopy, Clock, Eraser, FileSpreadsheet, Lock, Pencil, Upload, Wand2, X,
} from 'lucide-react'
import Help from '../components/Help'
import { useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import FrequencyBadge from '../components/FrequencyBadge'
import RunSwitcher from '../components/RunSwitcher'
import { StatusBadge } from '../components/RunStatus'
import { payrollConfig as cfg } from '../config/payrollConfig'
import { receivesTips } from '../config/industries'
import { addDaysIso } from '../lib/employment'
import { formatCurrency, formatDate, initials } from '../lib/format'
import { jobLabel } from '../lib/labels'
import { compareByName, fullName } from '../lib/names'
import { baseRateForEntry, tipCreditRate, tippedOvertimeRate } from '../lib/payroll'
import { parseISODate, toISODate } from '../lib/schedule'
import {
  BREAK_CHOICES, clockOptions, dayHasEntry, dayHours, dayProblem, formatClock, matchEmployee, parseTimesheetTemplate, summarizeTimesheet,
  timesheetPatch, timesheetProgress, usesTimesheet, type TemplateImport,
} from '../lib/timesheet'
import { usePortal } from '../portal'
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
  m === 0 ? t('휴게 없음', 'No break') : m < 60 ? t(`${m}분`, `${m} min`) : m % 60 ? t(`${Math.floor(m / 60)}시간 ${m % 60}분`, `${Math.floor(m / 60)}h ${m % 60}m`) : t(`${m / 60}시간`, `${m / 60} hr`)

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
export default function Timesheet() {
  const { t, locale } = usePrefs()
  const { session } = usePortal()
  const store = useStore()
  const { runEmployees, time, setTime, period, locked, status, company, openRun, payDate } = store
  const [params, setParams] = useSearchParams()
  const [importing, setImporting] = useState<TemplateImport | null>(null)
  const [importError, setImportError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const isFirm = session?.role === 'firm'

  // 연봉 직원은 타임시트가 필요 없음 — 시급·팁 직원만
  const hourly = useMemo(() => runEmployees.filter((e) => e.payType !== 'salary').sort(compareByName), [runEmployees])
  const selected = hourly.find((e) => e.id === params.get('emp')) ?? hourly[0]
  const pick = (id: string) => setParams((p) => { p.set('emp', id); return p }, { replace: true })
  const progress = timesheetProgress(hourly, time, period.start, period.end)

  const md = (iso: string) => formatDate(parseISODate(iso), locale, { month: 'short', day: 'numeric' })

  const onFile = async (file: File) => {
    setImportError('')
    if (!/\.xlsx$/i.test(file.name)) return setImportError(t('엑셀(.xlsx) 타임시트 양식을 올려 주세요.', 'Upload the Excel (.xlsx) timesheet template.'))
    try {
      const { default: readXlsxFile } = await import('read-excel-file/browser')
      const parsed = parseTimesheetTemplate(await readXlsxFile(file) as never)
      if (!parsed.sheets.length) return setImportError(t('직원 이름과 근무 기록이 있는 시트를 찾지 못했어요. 회계법인 타임시트 양식(Emp 01, Emp 02 …)인지 확인해 주세요.', 'No employee sheets with names and punches were found. Is this the firm’s timesheet template (Emp 01, Emp 02 …)?'))
      setImporting(parsed)
    } catch {
      setImportError(t('파일을 읽지 못했어요. 엑셀에서 다시 저장한 뒤 올려 주세요.', 'Could not read the file. Re-save it in Excel and try again.'))
    }
  }

  return (
    <div className="page timesheet-page">
      <header className="ts-hero card">
        <div className="ts-hero-main">
          <span className="ts-hero-icon"><Clock size={26} aria-hidden /></span>
          <div>
            <p className="eyebrow">{company.dba}</p>
            <h1>{t('타임시트', 'Timesheet')} <StatusBadge status={status} /> <Help>{t('달력에서 날마다 출근·퇴근·휴게를 고르기만 하면 근무 시간과 초과근무(주 40시간 초과)가 계산되어 급여 실행에 자동으로 들어가요.', 'Pick in, out and break times on the calendar — hours and overtime (over 40 a week) are calculated and go straight into payroll.')}</Help></h1>
            <div className="run-meta">
              <span><CalendarDays size={15} aria-hidden /> {t('급여 기간', 'Pay period')} <strong>{md(period.start)} – {md(period.end)}</strong></span>
              <span>{t('지급일', 'Pay date')} <strong>{formatDate(parseISODate(payDate), locale)}</strong></span>
              <span className="run-freqs">{openRun.schedules.map(({ schedule: sc }) => <FrequencyBadge key={sc.id} frequency={sc.frequency} name={sc.name || undefined} size="sm" />)}</span>
            </div>
            <RunSwitcher />
          </div>
        </div>
        {hourly.length > 0 && (
          <div className="ts-hero-side">
            <div className={`ts-progress${progress.started === progress.total ? ' done' : ''}`}>
              <span className="ts-progress-num"><strong>{progress.started}</strong> / {progress.total}{t('명', '')}</span>
              <span className="ts-progress-label">{progress.started === progress.total ? t('모두 입력했어요', 'All entered') : t('입력 완료', 'entered')}</span>
              <span className="ts-progress-bar" aria-hidden><i style={{ width: `${progress.total ? (progress.started / progress.total) * 100 : 0}%` }} /></span>
              {progress.problems > 0 && <span className="ts-progress-warn"><AlertTriangle size={13} aria-hidden /> {t(`${progress.problems}명 확인 필요`, `${progress.problems} need attention`)}</span>}
            </div>
            <div className="ts-hero-actions">
              {!locked && (
                <>
                  <input ref={fileRef} type="file" accept=".xlsx" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void onFile(f) }} />
                  <button className="btn sm" onClick={() => fileRef.current?.click()}><Upload size={15} aria-hidden /> {t('엑셀 올리기', 'Upload Excel')}</button>
                </>
              )}
              {!isFirm && <Link className="btn sm primary" to="/run">{t('급여 실행으로', 'Go to payroll')} <ArrowRight size={15} aria-hidden /></Link>}
            </div>
          </div>
        )}
      </header>

      {importError && <div className="banner warn"><AlertTriangle size={18} aria-hidden /> {importError}</div>}
      {locked && (
        <div className="banner"><Lock size={18} aria-hidden /> {t('이 회차는 제출되어 잠겨 있어요. 타임시트는 볼 수만 있어요.', 'This run is submitted and locked — the timesheet is read-only.')}</div>
      )}

      {hourly.length === 0 ? (
        <section className="card empty">
          <Clock size={28} aria-hidden />
          <p>{t('이 회차에는 시급·팁 직원이 없어요. 월급(연봉) 직원은 타임시트 없이 정해진 급여가 나가요.', 'No hourly or tipped employees in this run. Salaried employees don’t need a timesheet.')}</p>
        </section>
      ) : (
        <>
          <nav className="ts-people-strip" aria-label={t('직원 고르기', 'Choose employee')}>
            {hourly.map((e) => {
              const s = summarizeTimesheet(time[e.id]?.daily, period.start, period.end)
              const using = usesTimesheet(time[e.id], period.start, period.end)
              const on = e.id === selected?.id
              return (
                <button key={e.id} type="button" className={`ts-person-card${on ? ' on' : ''}`} onClick={() => pick(e.id)} aria-current={on}>
                  <span className="avatar sm">{initials(fullName(e))}</span>
                  <span className="ts-person">
                    <strong>{fullName(e)}</strong>
                    <small>{jobLabel(e, t)}</small>
                  </span>
                  <span className={`ts-person-state${s.problems.length ? ' warn' : using ? ' ok' : ''}`}>
                    {s.problems.length ? <><AlertTriangle size={13} aria-hidden /> {t('확인', 'Check')}</>
                      : using ? <><CheckCircle2 size={13} aria-hidden /> {s.hours}h{s.overtime > 0 ? ` · OT ${s.overtime}` : ''}</>
                        : t('미입력', 'Not started')}
                  </span>
                </button>
              )
            })}
          </nav>

          {selected && <EmployeeSheet key={selected.id} e={selected} disabled={locked} isFirm={isFirm} />}
        </>
      )}

      {importing && (
        <ImportReview
          data={importing}
          employees={hourly}
          t={t}
          md={md}
          onClose={() => setImporting(null)}
          onApply={(rows) => {
            for (const { id, days } of rows) {
              const daily: Record<string, DayPunch> = {}
              for (const [off, p] of Object.entries(days)) {
                const iso = addDaysIso(period.start, Number(off))
                if (iso <= period.end) daily[iso] = p
              }
              setTime(id, timesheetPatch(daily, period.start, period.end))
            }
            setImporting(null)
            if (rows[0]) pick(rows[0].id)
          }}
        />
      )}
    </div>
  )
}

/** 한 직원의 기간 타임시트 (달력) */
function EmployeeSheet({ e, disabled, isFirm }: { e: Employee; disabled: boolean; isFirm: boolean }) {
  const { t, lang, locale } = usePrefs()
  const { time, setTime, results, period, company } = useStore()
  const [today] = useState(() => toISODate(new Date()))
  const [fill, setFill] = useState<{ in?: string; out?: string; breakMinutes: number }>({ in: '09:00', out: '17:00', breakMinutes: 30 })
  const md = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`
  const longDate = (iso: string) => formatDate(parseISODate(iso), locale, { month: 'short', day: 'numeric', year: 'numeric' })
  const entry = time[e.id]
  const daily = entry?.daily ?? {}
  const s = summarizeTimesheet(daily, period.start, period.end)
  const showTips = receivesTips(e.role, company.tipsEnabled) || s.tipsEntered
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
      <div className="card ts-emp">
        <span className="avatar">{initials(fullName(e))}</span>
        <div className="ts-emp-name">
          <h2>{fullName(e)}</h2>
          <p className="muted">{jobLabel(e, t)} · {tipped ? t('팁 직원', 'Tipped') : t('시급', 'Hourly')}</p>
        </div>
        <dl className="ts-facts">
          <div><dt>{tipped ? t('현금 시급', 'Cash wage') : t('시급', 'Hourly rate')}</dt><dd>{formatCurrency(rate)}{entry?.rate !== undefined && <small className="tag info">{t('이번 회차', 'This run')}</small>}</dd></div>
          <div><dt>{t('초과근무 시급', 'OT rate')}</dt><dd>{formatCurrency(otRate)}</dd></div>
          {tipped && <div><dt>{t('팁 크레딧', 'Tip credit')}</dt><dd>{formatCurrency(tipCreditRate(rate))}/h</dd></div>}
          <div><dt>{t('입사일', 'Start date')}</dt><dd>{longDate(e.hireDate)}{e.terminationDate && <span className="warn-text">· {t(`퇴사 ${longDate(e.terminationDate)}`, `left ${longDate(e.terminationDate)}`)}</span>}</dd></div>
        </dl>
        {!isFirm && <Link className="btn sm ghost" to={`/employees/${e.id}`}><Pencil size={14} aria-hidden /> {t('직원 정보', 'Profile')}</Link>}
      </div>

      {!disabled && emptyWeekdays.length > 0 && (
        <div className="card ts-quickfill">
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

      <div className="card ts-calendar">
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
                    {h > 0 ? <span className="ts-chip">{h}h</span> : problem ? <span className="ts-chip warn" title={problemText(problem, t)}><AlertTriangle size={12} aria-hidden /></span> : null}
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
                      {showTips && (['cashTips', 'cardTips'] as const).map((k) => (
                        <label key={k} className="ts-field ts-tip"><span>{k === 'cashTips' ? t('현금 팁', 'Cash tips') : t('카드 팁', 'Card tips')}</span>
                          <span className="ts-money">
                            <span aria-hidden>$</span>
                            <input type="number" inputMode="decimal" min={0} step="0.01" disabled={lock} placeholder={k === 'cashTips' ? t('현금 팁', 'Cash') : t('카드 팁', 'Card')} value={p?.[k] ?? ''}
                              aria-label={`${md(iso)} ${k === 'cashTips' ? t('현금 팁', 'cash tips') : t('카드 팁', 'card tips')}`}
                              onChange={(ev) => setDay(iso, { [k]: ev.target.value === '' ? undefined : Math.max(0, Number(ev.target.value) || 0) })} />
                          </span>
                        </label>
                      ))}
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
              <strong>{w.hours}h</strong>
              <span className="small">{t(`정규 ${w.regular}`, `${w.regular} reg`)}</span>
              {w.overtime > 0 && <span className="ts-ot">{t(`초과 ${w.overtime}h`, `${w.overtime}h OT`)}</span>}
            </div>
          </div>
        ))}
      </div>

      <div className="card ts-summary">
        <h3>{t('이번 기간 합계', 'Period totals')} <span className="ts-sync"><CheckCircle2 size={13} aria-hidden /> {t('급여 실행에 자동 반영', 'Synced to payroll')}</span>
          <Help>
            {weekly
              ? t('달력 한 줄이 한 주예요. 초과근무는 주마다 40시간을 넘는 시간이고, 휴게 시간은 무급으로 빠져요.', 'Each calendar row is one workweek. Overtime is hours over 40 in a week; breaks are unpaid.')
              : t('월 2회·매월 급여는 주(週)가 급여 기간 경계에서 나뉠 수 있어요. 기간 첫날부터 7일씩 계산했고, 경계에 걸친 주의 초과근무는 회계법인이 확인해요.', 'With semimonthly or monthly pay, workweeks can straddle periods. We count 7-day weeks from the period start; your CPA reviews overtime in split weeks.')}
            {showTips && !s.tipsEntered && <> {t('날마다 팁을 적지 않으면 급여 실행 화면에 넣은 팁 합계를 그대로 써요.', 'Without daily tips, the tip totals on the payroll screen are used.')}</>}
          </Help>
        </h3>
        <dl className="ts-sum-grid">
          <div><dt>{t('총 근무', 'Total hours')}</dt><dd>{s.hours}h</dd></div>
          <div><dt>{t('정규', 'Regular')}</dt><dd>{s.regular}h</dd></div>
          <div className={s.overtime > 0 ? 'hot' : ''}><dt>{t('초과근무', 'Overtime')}</dt><dd>{s.overtime}h</dd></div>
          {ptoHours > 0 && <div><dt>{t('휴가(PTO)', 'PTO')}</dt><dd>{ptoHours}h</dd></div>}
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
    </section>
  )
}

/** 엑셀 양식 가져오기 확인: 시트별 이름 → 포털 직원 연결 */
function ImportReview({ data, employees, t, md, onClose, onApply }: {
  data: TemplateImport; employees: Employee[]; t: T; md: (iso: string) => string
  onClose: () => void; onApply: (rows: { id: string; days: Record<number, DayPunch> }[]) => void
}) {
  const { period } = useStore()
  const [map, setMap] = useState<Record<string, string>>(() =>
    Object.fromEntries(data.sheets.map((s) => [s.sheet, matchEmployee(s.name, employees)?.id ?? ''])))
  const length = Math.round((parseISODate(period.end).getTime() - parseISODate(period.start).getTime()) / 86_400_000) + 1
  const mismatch = data.periodEnd && data.periodEnd !== period.end
  const chosen = Object.values(map).filter(Boolean)
  const dup = chosen.some((id, i) => chosen.indexOf(id) !== i)
  const rows = data.sheets.filter((s) => map[s.sheet]).map((s) => ({ id: map[s.sheet], days: s.days }))
  const hoursOf = (days: Record<number, DayPunch>) => Math.round(Object.entries(days).filter(([o]) => Number(o) < length).reduce((a, [, p]) => a + dayHours(p), 0) * 100) / 100
  const beyond = data.sheets.some((s) => map[s.sheet] && Object.keys(s.days).some((o) => Number(o) >= length))

  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="modal ts-import" role="dialog" aria-modal="true" aria-labelledby="ts-import-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <h2 id="ts-import-title"><FileSpreadsheet size={20} aria-hidden /> {t('엑셀 타임시트 가져오기', 'Import Excel timesheet')}</h2>
          <button className="icon-only" onClick={onClose} aria-label={t('닫기', 'Close')}><X size={18} /></button>
        </div>
        <p className="muted small">{t(`양식의 날짜 칸은 이 회차 급여 기간(${md(period.start)} – ${md(period.end)}) 첫날부터 순서대로 넣어요. 연결한 직원의 이번 기간 타임시트는 파일 내용으로 바뀌어요. 양식의 "Tips Received"는 현금 팁으로 들어가요.`, `Day columns are placed from the first day of this pay period (${md(period.start)} – ${md(period.end)}). Each matched employee’s timesheet for this period is replaced. "Tips Received" goes to cash tips.`)}</p>
        {mismatch && (
          <div className="banner warn"><AlertTriangle size={16} aria-hidden /> {t(`파일의 급여 기간 마지막 날(${md(data.periodEnd!)})이 포털(${md(period.end)})과 달라요. 맞는 회차인지 확인해 주세요.`, `The file’s period end (${md(data.periodEnd!)}) differs from this run (${md(period.end)}). Check you picked the right run.`)}</div>
        )}
        {beyond && <div className="banner warn"><AlertTriangle size={16} aria-hidden /> {t(`이 회차 기간은 ${length}일이라 그 뒤 날짜 기록은 빠져요.`, `This period is ${length} days; later days in the file are skipped.`)}</div>}
        <table className="run-table">
          <thead>
            <tr><th>{t('시트', 'Sheet')}</th><th>{t('파일 속 이름', 'Name in file')}</th><th>{t('포털 직원', 'Portal employee')}</th><th className="num">{t('근무', 'Hours')}</th></tr>
          </thead>
          <tbody>
            {data.sheets.map((s) => (
              <tr key={s.sheet}>
                <td>{s.sheet}</td>
                <td><strong>{s.name}</strong>{s.position && <small className="muted"> · {s.position}</small>}</td>
                <td>
                  <select value={map[s.sheet]} onChange={(e) => setMap((m) => ({ ...m, [s.sheet]: e.target.value }))} aria-label={`${s.name} → ${t('포털 직원', 'portal employee')}`}>
                    <option value="">{t('— 가져오지 않음 —', '— Skip —')}</option>
                    {employees.map((e) => <option key={e.id} value={e.id}>{fullName(e)}</option>)}
                  </select>
                  {!map[s.sheet] && <small className="warn-text"> {t('직원을 골라 주세요', 'Pick an employee')}</small>}
                </td>
                <td className="num">{hoursOf(s.days)}h</td>
              </tr>
            ))}
          </tbody>
        </table>
        {dup && <p className="warn-text small">{t('한 직원에게 시트 두 개를 연결할 수 없어요.', 'Each employee can be matched to only one sheet.')}</p>}
        <div className="row gap ts-import-actions">
          <button className="btn" onClick={onClose}>{t('취소', 'Cancel')}</button>
          <button className="btn primary" disabled={!rows.length || dup} onClick={() => onApply(rows)}>
            {t(`${rows.length}명 가져오기`, `Import ${rows.length}`)}
          </button>
        </div>
      </div>
    </div>
  )
}
