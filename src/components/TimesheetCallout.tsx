import { ArrowRight, Clock } from 'lucide-react'
import { Link } from 'react-router-dom'
import { timesheetProgress } from '../lib/timesheet'
import { usePrefs } from '../prefs'
import { useStore } from '../store'

/** 홈·급여 실행 위에 보이는 타임시트 안내 (시급·팁 직원이 있고 회차가 작성 중일 때만) */
export default function TimesheetCallout() {
  const { t } = usePrefs()
  const { runEmployees, time, period, locked } = useStore()
  const p = timesheetProgress(runEmployees, time, period.start, period.end)
  if (!p.total || locked) return null
  const done = p.started === p.total
  return (
    <Link to="/timesheet" className={`ts-callout${done ? ' done' : ''}`}>
      <span className="ts-callout-icon"><Clock size={22} aria-hidden /></span>
      <span className="ts-callout-body">
        <strong>{done ? t('타임시트 입력 완료', 'Timesheets are in') : t('타임시트로 근무시간 입력', 'Enter hours on the timesheet')}</strong>
        <span className="ts-callout-meter">
          <span className="ts-progress-bar" aria-hidden><i style={{ width: `${(p.started / p.total) * 100}%` }} /></span>
          {t(`${p.total}명 중 ${p.started}명 입력`, `${p.started} of ${p.total} entered`)}
          {p.problems > 0 && <span className="warn-text">· {t(`${p.problems}명 확인 필요`, `${p.problems} to check`)}</span>}
        </span>
      </span>
      <span className="btn primary">{done ? t('타임시트 보기', 'Open timesheet') : t('타임시트 입력', 'Fill timesheet')} <ArrowRight size={16} aria-hidden /></span>
    </Link>
  )
}
