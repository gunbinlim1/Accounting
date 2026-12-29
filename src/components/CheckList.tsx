import { CircleCheck, Info, OctagonAlert, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Check, Severity } from '../lib/checks'
import { usePrefs } from '../prefs'

const icon: Record<Severity, ReactNode> = {
  critical: <OctagonAlert size={18} aria-hidden />,
  warning: <TriangleAlert size={18} aria-hidden />,
  info: <Info size={18} aria-hidden />,
}

export default function CheckList({ checks, limit }: { checks: Check[]; limit?: number }) {
  const { t, lang } = usePrefs()
  const label: Record<Severity, string> = {
    critical: t('확인 필요', 'Action needed'),
    warning: t('주의', 'Review'),
    info: t('참고', 'FYI'),
  }

  if (checks.length === 0) {
    return (
      <div className="check ok">
        <CircleCheck size={18} aria-hidden />
        <span className="check-tag">{t('통과', 'All clear')}</span>
        <span>{t('특이사항이 없습니다. 승인해도 좋아요!', 'Nothing unusual found. Good to approve!')}</span>
      </div>
    )
  }

  // 같은 종류(예: I-9 미완료)가 2명 이상이면 한 줄로 묶고 이름은 작게 나열
  type Row = { key: string; severity: Severity; text: string; names?: string[] }
  const rows: Row[] = []
  const byGroup = new Map<string, Row>()
  for (const c of checks) {
    const same = c.group ? checks.filter((x) => x.group?.ko === c.group!.ko) : []
    if (c.group && same.length > 1) {
      const existing = byGroup.get(c.group.ko)
      if (existing) { existing.names!.push(c.who ?? ''); continue }
      const row: Row = { key: `g-${c.id}`, severity: c.severity, text: lang === 'ko' ? c.group.ko : c.group.en, names: [c.who ?? ''] }
      byGroup.set(c.group.ko, row)
      rows.push(row)
    } else rows.push({ key: c.id, severity: c.severity, text: lang === 'ko' ? c.ko : c.en })
  }
  const shown = limit ? rows.slice(0, limit) : rows
  return (
    <ul className="checks">
      {shown.map((c) => (
        <li key={c.key} className={`check ${c.severity}`}>
          {icon[c.severity]}
          <span className="check-tag">{label[c.severity]}</span>
          <span className="check-text">
            {c.text}
            {c.names && <> <b className="check-count">{t(`${c.names.length}명`, `${c.names.length}`)}</b><small className="check-names">{c.names.slice(0, 6).join(', ')}{c.names.length > 6 ? t(` 외 ${c.names.length - 6}명`, ` +${c.names.length - 6} more`) : ''}</small></>}
          </span>
        </li>
      ))}
      {limit && rows.length > limit && (
        <li className="muted small">{t(`외 ${rows.length - limit}건`, `+${rows.length - limit} more`)}</li>
      )}
    </ul>
  )
}
