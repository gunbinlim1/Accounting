import {
  AlertTriangle, ArrowRight, CalendarDays, ClipboardCopy, Clock, Eraser, FileSpreadsheet, Info, Lock, Pencil, Search, Upload, X,
} from 'lucide-react'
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
import { parseISODate } from '../lib/schedule'
import {
  dayHasEntry, dayHours, dayProblem, matchEmployee, parseTimesheetTemplate, summarizeTimesheet, timesheetPatch, usesTimesheet, type TemplateImport,
} from '../lib/timesheet'
import { usePortal } from '../portal'
import { usePrefs } from '../prefs'
import { useStore } from '../store'
import type { DayPunch, Employee } from '../types'

type T = (ko: string, en: string) => string
const TIME_FIELDS = ['in', 'breakStart', 'breakEnd', 'out'] as const

const problemText = (p: ReturnType<typeof dayProblem>, t: T) =>
  p === 'missing_out' ? t('퇴근 시각이 없어요', 'Missing time out')
    : p === 'missing_in' ? t('출근 시각이 없어요', 'Missing time in')
      : p === 'break_incomplete' ? t('휴게 시작·끝을 둘 다 넣어 주세요', 'Enter both break start and end')
        : p === 'break_too_long' ? t('휴게 시간이 근무보다 길어요', 'Break is longer than the shift')
          : ''

/** 일별 타임시트 — 출퇴근·휴게·팁을 날마다 넣으면 급여 실행의 정규·OT 시간과 팁이 자동으로 채워짐 */
export default function Timesheet() {
  const { t, locale } = usePrefs()
  const { session } = usePortal()
  const store = useStore()
  const { runEmployees, time, setTime, period, locked, status, company, openRun, payDate } = store
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState('')
  const [importing, setImporting] = useState<TemplateImport | null>(null)
  const [importError, setImportError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const isFirm = session?.role === 'firm'
  const tipsOn = company.tipsEnabled

  const hourly = useMemo(() => runEmployees.filter((e) => e.payType !== 'salary').sort(compareByName), [runEmployees])
  const salaried = runEmployees.filter((e) => e.payType === 'salary')
  const shown = hourly.filter((e) => !query.trim() || `${fullName(e)} ${jobLabel(e, t)}`.toLowerCase().includes(query.trim().toLowerCase()))
  const selected = hourly.find((e) => e.id === params.get('emp')) ?? hourly[0]
  const pick = (id: string) => setParams((p) => { p.set('emp', id); return p }, { replace: true })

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
      <header className="page-head row between wrap">
        <div>
          <p className="eyebrow">{company.dba}</p>
          <h1>{t('타임시트', 'Timesheet')} <StatusBadge status={status} /></h1>
          <p className="lead">{t('날마다 출근·휴게·퇴근 시각을 넣으면 근무 시간과 초과근무(주 40시간 초과)가 자동 계산되어 급여 실행에 바로 들어가요.', 'Enter daily in/out and break times — hours and overtime (over 40 a week) are calculated and flow straight into payroll.')}</p>
          <RunSwitcher />
          <div className="run-meta">
            <span><CalendarDays size={15} aria-hidden /> {t('급여 기간', 'Pay period')} <strong>{md(period.start)} – {md(period.end)}</strong></span>
            <span>{t('지급일', 'Pay date')} <strong>{formatDate(parseISODate(payDate), locale)}</strong></span>
            <span className="run-freqs">{openRun.schedules.map(({ schedule: sc }) => <FrequencyBadge key={sc.id} frequency={sc.frequency} name={sc.name || undefined} size="sm" />)}</span>
          </div>
        </div>
        <div className="row gap wrap">
          {!locked && (
            <>
              <input ref={fileRef} type="file" accept=".xlsx" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void onFile(f) }} />
              <button className="btn" onClick={() => fileRef.current?.click()}><Upload size={16} aria-hidden /> {t('엑셀 타임시트 올리기', 'Upload Excel timesheet')}</button>
            </>
          )}
          {!isFirm && <Link className="btn primary" to="/run">{t('급여 실행으로', 'Go to payroll')} <ArrowRight size={16} aria-hidden /></Link>}
        </div>
      </header>

      {importError && <div className="banner warn"><AlertTriangle size={18} aria-hidden /> {importError}</div>}
      {locked && (
        <div className="banner"><Lock size={18} aria-hidden /> {t('이 회차는 제출되어 잠겨 있어요. 타임시트는 볼 수만 있어요.', 'This run is submitted and locked — the timesheet is read-only.')}</div>
      )}

      {hourly.length === 0 ? (
        <section className="card empty">
          <Clock size={28} aria-hidden />
          <p>{t('이 회차에는 시급·팁 직원이 없어요. 연봉 직원은 타임시트 없이 정해진 급여가 나가요.', 'No hourly or tipped employees in this run. Salaried employees are paid without a timesheet.')}</p>
        </section>
      ) : (
        <div className="ts-layout">
          <aside className="card ts-people" aria-label={t('직원', 'Employees')}>
            {hourly.length > 6 && (
              <div className="search compact">
                <Search size={15} aria-hidden />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('직원 검색', 'Search')} />
              </div>
            )}
            <ul>
              {shown.map((e) => {
                const s = summarizeTimesheet(time[e.id]?.daily, period.start, period.end)
                const using = usesTimesheet(time[e.id], period.start, period.end)
                return (
                  <li key={e.id}>
                    <button type="button" className={e.id === selected?.id ? 'on' : ''} onClick={() => pick(e.id)} aria-current={e.id === selected?.id}>
                      <span className="avatar sm">{initials(fullName(e))}</span>
                      <span className="ts-person">
                        <strong>{fullName(e)}</strong>
                        <small className="muted">{jobLabel(e, t)}</small>
                      </span>
                      <span className="ts-person-hours">
                        {using ? <strong>{s.hours}h</strong> : <small className="muted">{t('미입력', 'Not started')}</small>}
                        {s.problems.length > 0 && <AlertTriangle size={14} className="warn-text" aria-label={t('확인 필요', 'Needs attention')} />}
                        {s.overtime > 0 && <small className="ts-ot">OT {s.overtime}</small>}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
            {salaried.length > 0 && (
              <p className="muted small ts-salaried">{t(`연봉 직원 ${salaried.length}명은 타임시트 없이 정해진 급여가 나가요.`, `${salaried.length} salaried ${salaried.length === 1 ? 'employee is' : 'employees are'} paid without a timesheet.`)}</p>
            )}
          </aside>

          {selected && (
            <EmployeeSheet
              key={selected.id}
              e={selected}
              t={t}
              locale={locale}
              tipsOn={tipsOn}
              disabled={locked}
              isFirm={isFirm}
            />
          )}
        </div>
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

/** 한 직원의 기간 타임시트 */
function EmployeeSheet({ e, t, locale, tipsOn, disabled, isFirm }: { e: Employee; t: T; locale: string; tipsOn: boolean; disabled: boolean; isFirm: boolean }) {
  const { time, setTime, results, period } = useStore()
  const md = (iso: string) => formatDate(parseISODate(iso), locale, { month: 'short', day: 'numeric' })
  const entry = time[e.id]
  const daily = entry?.daily ?? {}
  const s = summarizeTimesheet(daily, period.start, period.end)
  const showTips = receivesTips(e.role, tipsOn) || s.tipsEntered
  const freq = e.payFrequency ?? 'biweekly'
  const rate = entry?.rate ?? baseRateForEntry(e, freq)
  const tipped = e.payType === 'tipped'
  const otRate = tipped ? tippedOvertimeRate(rate) : rate * cfg.overtimeMultiplier
  const result = results.find((r) => r.employeeId === e.id)
  const ptoHours = Object.values(entry?.timeOff ?? {}).reduce((a, h) => a + h, 0)
  const weekly = freq === 'weekly' || freq === 'biweekly'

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
    const { in: a, breakStart, breakEnd, out } = daily[prev]
    setDay(iso, { in: a, breakStart, breakEnd, out })
  }
  const outside = (iso: string) => iso < e.hireDate ? t('입사 전', 'Before start') : e.terminationDate && iso > e.terminationDate ? t('퇴사 후', 'After last day') : ''

  return (
    <section className="ts-sheet">
      <div className="card ts-emp">
        <div className="ts-emp-main">
          <span className="avatar">{initials(fullName(e))}</span>
          <div>
            <h2>{fullName(e)}</h2>
            <p className="muted">{jobLabel(e, t)} · {tipped ? t('팁 직원', 'Tipped') : t('시급', 'Hourly')}</p>
          </div>
          {!isFirm && <Link className="btn sm ghost" to={`/employees/${e.id}`}><Pencil size={14} aria-hidden /> {t('직원 정보', 'Profile')}</Link>}
        </div>
        <dl className="ts-facts">
          <div><dt>{tipped ? t('현금 시급', 'Cash wage') : t('시급', 'Hourly rate')}</dt><dd>{formatCurrency(rate)}{entry?.rate !== undefined && <small className="tag info">{t('이번 회차', 'This run')}</small>}</dd></div>
          <div><dt>{t('초과근무 시급', 'OT rate')}</dt><dd>{formatCurrency(otRate)}</dd></div>
          {tipped && <div><dt>{t('팁 크레딧', 'Tip credit')}</dt><dd>{formatCurrency(tipCreditRate(rate))}/h</dd></div>}
          <div><dt>{t('입사일', 'Start date')}</dt><dd>{md(e.hireDate)}{e.terminationDate && <> · <span className="warn-text">{t(`퇴사 ${md(e.terminationDate)}`, `Left ${md(e.terminationDate)}`)}</span></>}</dd></div>
        </dl>
      </div>

      {s.weeks.map((w, wi) => (
        <div key={w.days[0]} className="card table-card ts-week">
          <div className="ts-week-head">
            <h3>{t(`${wi + 1}주차`, `Week ${wi + 1}`)} <span className="muted">{md(w.days[0])} – {md(w.days[w.days.length - 1])}</span></h3>
            <span className="ts-week-total">
              {w.hours}h
              {w.overtime > 0 && <span className="ts-ot">{t(`초과 ${w.overtime}h`, `${w.overtime}h OT`)}</span>}
            </span>
          </div>
          <div className="table-scroll">
            <table className="ts-table">
              <thead>
                <tr>
                  <th>{t('날짜', 'Day')}</th>
                  <th>{t('출근', 'Time in')}</th>
                  <th>{t('휴게 시작', 'Break start')}</th>
                  <th>{t('휴게 끝', 'Break end')}</th>
                  <th>{t('퇴근', 'Time out')}</th>
                  <th className="num">{t('근무', 'Hours')}</th>
                  {showTips && <th className="num">{t('현금 팁', 'Cash tips')}</th>}
                  {showTips && <th className="num">{t('카드 팁', 'Card tips')}</th>}
                  <th>{t('메모', 'Notes')}</th>
                  <th aria-label={t('도구', 'Tools')} />
                </tr>
              </thead>
              <tbody>
                {w.days.map((iso) => {
                  const p = daily[iso]
                  const off = outside(iso)
                  const problem = dayProblem(p)
                  const h = dayHours(p)
                  const dow = parseISODate(iso).getDay()
                  const lock = disabled || (!!off && !dayHasEntry(p))
                  return (
                    <tr key={iso} className={`${dow === 0 || dow === 6 ? 'weekend' : ''}${off ? ' off' : ''}${problem ? ' problem' : ''}`}>
                      <td className="ts-day" data-label={t('날짜', 'Day')}>
                        <strong>{formatDate(parseISODate(iso), locale, { weekday: 'short' })}</strong>
                        <span className="muted">{md(iso)}</span>
                        {off && <span className="tag neutral">{off}</span>}
                      </td>
                      {TIME_FIELDS.map((f) => (
                        <td key={f} className="ts-time" data-label={{ in: t('출근', 'In'), breakStart: t('휴게 시작', 'Break start'), breakEnd: t('휴게 끝', 'Break end'), out: t('퇴근', 'Out') }[f]}>
                          <input
                            type="time" value={p?.[f] ?? ''} disabled={lock}
                            aria-label={`${md(iso)} ${{ in: t('출근', 'time in'), breakStart: t('휴게 시작', 'break start'), breakEnd: t('휴게 끝', 'break end'), out: t('퇴근', 'time out') }[f]}`}
                            onChange={(ev) => setDay(iso, { [f]: ev.target.value || undefined })}
                          />
                        </td>
                      ))}
                      <td className="num ts-hours" data-label={t('근무', 'Hours')}>
                        {h > 0 ? <strong>{h}</strong> : <span className="cell-empty">—</span>}
                        {problem && <span className="warn-text ts-flag" title={problemText(problem, t)} role="img" aria-label={problemText(problem, t)}><AlertTriangle size={14} aria-hidden /></span>}
                      </td>
                      {showTips && (['cashTips', 'cardTips'] as const).map((k) => (
                        <td key={k} className="num" data-label={k === 'cashTips' ? t('현금 팁', 'Cash tips') : t('카드 팁', 'Card tips')}>
                          <span className="cell-input money">
                            <span aria-hidden>$</span>
                            <input
                              type="number" inputMode="decimal" min={0} step="0.01" disabled={lock} placeholder="0"
                              value={p?.[k] ?? ''} aria-label={`${md(iso)} ${k === 'cashTips' ? t('현금 팁', 'cash tips') : t('카드 팁', 'card tips')}`}
                              onChange={(ev) => setDay(iso, { [k]: ev.target.value === '' ? undefined : Math.max(0, Number(ev.target.value) || 0) })}
                            />
                          </span>
                        </td>
                      ))}
                      <td className="ts-note" data-label={t('메모', 'Notes')}>
                        <input type="text" maxLength={200} disabled={lock} value={p?.note ?? ''} placeholder={t('예: 마감', 'e.g. Closing')} aria-label={`${md(iso)} ${t('메모', 'note')}`} onChange={(ev) => setDay(iso, { note: ev.target.value || undefined })} />
                      </td>
                      <td className="ts-tools">
                        {!lock && (
                          <>
                            <button type="button" className="icon-only" title={t('앞 근무일과 같은 시간', 'Same as previous shift')} aria-label={t('앞 근무일과 같은 시간', 'Same as previous shift')} onClick={() => copyFromPrevious(iso)}><ClipboardCopy size={15} /></button>
                            {dayHasEntry(p) && <button type="button" className="icon-only" title={t('이 날 지우기', 'Clear day')} aria-label={t('이 날 지우기', 'Clear day')} onClick={() => clearDay(iso)}><Eraser size={15} /></button>}
                          </>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={5}>{t('주 합계', 'Week total')} <span className="muted small">· {t(`정규 ${w.regular}h`, `${w.regular}h regular`)}{w.overtime > 0 && t(` · 초과 ${w.overtime}h`, ` · ${w.overtime}h OT`)}</span></td>
                  <td className="num">{w.hours}</td>
                  {showTips && <td className="num">{formatCurrency(w.days.reduce((a, d) => a + (daily[d]?.cashTips ?? 0), 0))}</td>}
                  {showTips && <td className="num">{formatCurrency(w.days.reduce((a, d) => a + (daily[d]?.cardTips ?? 0), 0))}</td>}
                  <td colSpan={2} />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      ))}

      <div className="card ts-summary">
        <h3>{t('이번 기간 합계 → 급여 실행에 반영됨', 'Period totals → sent to payroll')}</h3>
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
        <p className="muted small">
          <Info size={13} aria-hidden />{' '}
          {weekly
            ? t('초과근무는 급여 기간 첫날부터 7일씩 끊어 주 40시간을 넘는 시간이에요. 휴게는 시작·끝을 모두 넣었을 때만 무급으로 빠져요.', 'Overtime is hours over 40 in each 7-day week starting on the first day of the pay period. Breaks are deducted only when both start and end are entered.')
            : t('월 2회·매월 급여는 주(週)가 급여 기간 경계에서 나뉠 수 있어요. 기간 첫날부터 7일씩 계산했고, 경계에 걸친 주의 초과근무는 회계법인이 확인해요.', 'With semimonthly or monthly pay, workweeks can straddle periods. We count 7-day weeks from the period start; your CPA reviews overtime in split weeks.')}
        </p>
        {!s.tipsEntered && showTips && (
          <p className="muted small"><Info size={13} aria-hidden /> {t('날마다 팁을 적지 않으면 급여 실행 화면에 넣은 팁 합계를 그대로 써요.', 'If you don’t enter daily tips, the tip totals on the payroll screen are used as-is.')}</p>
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
