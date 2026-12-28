-- 일별 타임시트: 회차별 직원 근무 입력에 날마다의 출퇴근·휴게·팁 기록을 함께 저장
-- {"2027-01-04": {"in": "10:00", "breakStart": "14:00", "breakEnd": "14:30", "out": "19:30", "cashTips": 70, "note": "..."}}
-- 정규·OT 시간과 팁은 앱이 이 기록으로 계산해 같은 행의 regular·overtime·cash_tips·card_tips에 넣음.
-- 기존 권한·잠금 규칙(제출 후 고객 수정 불가, 직원은 못 봄)이 그대로 적용됨.
alter table public.time_entries
  add column daily jsonb not null default '{}'::jsonb
  check (jsonb_typeof(daily) = 'object' and pg_column_size(daily) < 65536);

comment on column public.time_entries.daily is '일별 타임시트 {YYYY-MM-DD: {in, breakStart, breakEnd, out, cashTips, cardTips, note}}';
