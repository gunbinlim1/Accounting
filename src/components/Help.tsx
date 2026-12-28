import { Info } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { usePrefs } from '../prefs'

/** 설명 글을 화면에 늘어놓지 않고 ⓘ 버튼 안에 넣어 두는 작은 도움말 */
export default function Help({ children, label }: { children: ReactNode; label?: string }) {
  const { t } = usePrefs()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc) }
  }, [open])
  return (
    <span className="help" ref={ref}>
      <button type="button" className={`help-btn${open ? ' on' : ''}`} aria-expanded={open} aria-label={label ?? t('설명 보기', 'More info')} onClick={() => setOpen((o) => !o)}>
        <Info size={15} aria-hidden />
      </button>
      {open && <span role="tooltip" className="help-pop">{children}</span>}
    </span>
  )
}
