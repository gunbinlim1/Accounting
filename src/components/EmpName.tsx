import type { Employee } from '../types'

/** 직원 이름을 '성(Last), 이름(First) 가운데 이니셜' 으로 — 성은 굵게, 이름은 보통 굵기 (사용자 요청: 성·이름 구분) */
export default function EmpName({ e }: { e: Pick<Employee, 'firstName' | 'lastName' | 'middleInitial'> }) {
  return (
    <span className="emp-name">
      <span className="emp-last">{e.lastName}</span>
      <span className="emp-comma">,</span>{' '}
      <span className="emp-first">{e.firstName}{e.middleInitial ? ` ${e.middleInitial}.` : ''}</span>
    </span>
  )
}
