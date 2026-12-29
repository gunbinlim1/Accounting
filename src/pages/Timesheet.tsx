import { CalendarDays } from 'lucide-react'
import EmpName from '../components/EmpName'
import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import Help from '../components/Help'
import RunSwitcher from '../components/RunSwitcher'
import { StatusBadge } from '../components/RunStatus'
import TimesheetPanel from '../components/TimesheetPanel'
import { formatIso } from '../lib/format'
import { compareByName } from '../lib/names'
import { summarizeTimesheet, timesheetProgress, usesTimesheet } from '../lib/timesheet'
import { usePrefs } from '../prefs'
import { useStore } from '../store'

/**
 * 회계법인용 타임시트 보기 (고객은 급여 실행 표에서 직원 줄을 펼쳐 입력).
 * 직원이 많아도 깔끔하도록 이름은 위 칩에서 한 번만 보여 줌.
 */
export default function Timesheet() {
  const { t } = usePrefs()
  const { runEmployees, time, period, locked, status } = useStore()
  const [params, setParams] = useSearchParams()
  const hourly = useMemo(() => runEmployees.filter((e) => e.payType !== 'salary').sort(compareByName), [runEmployees])
  const selected = hourly.find((e) => e.id === params.get('emp')) ?? hourly[0]
  const progress = timesheetProgress(hourly, time, period.start, period.end)

  return (
    <div className="page">
      <header className="page-head">
        <h1>
          {t('타임시트', 'Timesheet')} <StatusBadge status={status} />
          <Help>{t('고객이 급여 실행 화면에서 직원 줄을 펼쳐 날마다 입력한 근무 기록이에요. 초과근무는 주마다 40 hr을 넘는 시간이에요.', 'Daily time the client entered from the payroll screen. Overtime is hours over 40 in a week.')}</Help>
        </h1>
        <RunSwitcher />
        <div className="run-meta">
          <span><CalendarDays size={15} aria-hidden /> <strong>{formatIso(period.start)} – {formatIso(period.end)}</strong></span>
          <span>{t(`${progress.total}명 중 ${progress.started}명 입력`, `${progress.started} of ${progress.total} entered`)}</span>
        </div>
      </header>

      {hourly.length === 0 ? (
        <section className="card empty"><p>{t('이 회차에는 시급·팁 직원이 없어요.', 'No hourly or tipped employees in this run.')}</p></section>
      ) : (
        <>
          <nav className="ts-chips" aria-label={t('직원 고르기', 'Choose employee')}>
            {hourly.map((e) => {
              const s = summarizeTimesheet(time[e.id]?.daily, period.start, period.end)
              const state = s.problems.length ? 'warn' : usesTimesheet(time[e.id], period.start, period.end) ? 'ok' : ''
              return (
                <button key={e.id} type="button" className={`ts-chip-btn ${state}${e.id === selected?.id ? ' on' : ''}`} aria-current={e.id === selected?.id}
                  onClick={() => setParams((p) => { p.set('emp', e.id); return p }, { replace: true })}>
                  <i aria-hidden /><EmpName e={e} />{s.hours > 0 && <small>{s.hours} hr</small>}
                </button>
              )
            })}
          </nav>
          {selected && <section className="card"><TimesheetPanel key={selected.id} e={selected} disabled={locked} facts summary /></section>}
        </>
      )}
    </div>
  )
}
