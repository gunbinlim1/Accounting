# CLAUDE.md — Payday 고객 포털 (작업 인수인계)

새 세션은 이 파일부터 읽으세요. 지금까지의 대화·결정·구조·남은 일을 정리한 것입니다. (마지막 정리: 2026-12-29 — 급여 실행 화면 정리·점검 묶기. 2026-12-28 — 모던 디자인·Help(ⓘ), 날짜 2026/12/26 형식, 타임시트를 급여 실행 표 안으로 옮기고 엑셀 올리기·중복 제거. 그 전: 일별 타임시트(포털 입력 + 엑셀 양식 올리기) → 급여 실행 자동 연동, 이어서 달력형·드롭다운 입력·강조로 개편(사용자 요청). 2026-11-26 입사·퇴사일 반영, PTO 입사 후 대기 기간. 2026-11-25 휴가(PTO) 관리 추가. 그 전: 급여 스케줄·회차 날짜 변경, 직원 W-2 PDF, 고객 채팅(AI), 신고서 PDF 보관함)

## 사용자·목적
- 사용자: 텍사스 CPA 회계법인 **Jae Jin Yang CPA PC** (담당 Gunbin Lim, gunbin.lim@yangdeancpa.com). **응답은 한국어.** 비개발자이므로 설명은 쉬운 말로, 할 일은 단계별로.
- 고객: 레스토랑뿐 아니라 서비스업·도소매업·생산·제조업 회사 전반.
- 목표: 고객사가 포털에서 계정을 만들고 회사 포털을 열어 직원(W-4·I-9)과 급여(근무·팁·Fringe)를 입력·제출 → 회계법인이 검토·처리·지급·세금 납부·분기/연말 신고(941, TWC C-3, 940, W-2) → 고객은 내역·세금 안내 확인, 직원은 명세서·W-2 열람.
- 기획서(Claude Docs): https://claude.ai/artifact/1iHDZw1zgqF1zqD5sWPC7z — 업종 무관하게 갱신됨(업종별 급여 구성 섹션, 기능 0~10, 보안, 결정 필요 사항). 열린 댓글: PEO 용도 확인. Supabase 전환·가입 구조 변경은 아직 기획서에 반영 안 됨.

## 운영 중인 것 (주소·계정)
| 항목 | 값 |
|---|---|
| 정식 사이트 | **Vercel `jae-jin-yang-cpa-pc/accounting` 프로젝트 Production** (`main` 푸시 → 자동 배포). 사용자 확인 결과 최신 배포 정상 표시됨. 정확한 도메인은 Vercel → Domains (예상 `accounting-jae-jin-yang-cpa-pc.vercel.app`) |
| 미리보기 | 브랜치마다 `accounting-git-<브랜치>-jae-jin-yang-cpa-pc.vercel.app` |
| 배포 확인 | 로그인 화면 왼쪽 아래 `production <커밋7자리>` 표시 (`vite.config.ts` define: VERCEL_ENV·VERCEL_GIT_COMMIT_SHA) |
| 저장소 | https://github.com/gunbinlim1/Accounting (공개). 작업 브랜치 `claude/beautiful-gates-bhnhov` (이전 `claude/serene-noether-jl1r8o`), **사용자 승인 흐름으로 `main`에 직접 푸시해 옴** (같은 커밋을 브랜치와 main 둘 다 푸시 → Vercel 배포 2건씩 생김) |
| GitHub Pages | `deploy.yml`은 수동 실행만. github.io에는 옛 데모가 남아 있음(사용자에게 Pages 끄기 권함) |
| Supabase | 프로젝트 `payday-portal`, ID **`mvnixlpissdrioivjqjy`**, us-east-1, **무료 플랜**, 조직 "Jae Jin Yang CPA PC". URL https://mvnixlpissdrioivjqjy.supabase.co. publishable 키는 `.env.production`(공개용 값) |
| Supabase 접근 | **Supabase 커넥터(MCP)** 로 SQL·마이그레이션·로그·advisor 가능 (`mcp__Supabase__*`, ToolSearch로 불러옴). 대시보드 설정(메일 템플릿·URL 설정)은 커넥터로 못 바꿈 → 사용자가 함 |
| 회계법인 직원 | **Gunbin Lim** (gunbin.lim@yangdeancpa.com) — 2026-11-11 `firm_staff` 등록, 직함 비어 있음. 아직 인증 앱(MFA) 등록·첫 로그인 전 |
| 고객사 | 2026-11-17 기준 1곳 (사용자 가입 시험으로 보임) |
| 채팅 AI | Edge Function `chat-ai` 배포됨(verify_jwt). **비밀값 `ANTHROPIC_API_KEY` 미설정** → 설정 전에는 "자동 답변 준비 중" 안내 후 바로 담당자 연결 |

## 사용자가 해야 할 일 (진행 상태)
1. ✅ Supabase 인증 URL 설정(Site URL = Vercel 본 사이트, Redirect URLs `https://*-jae-jin-yang-cpa-pc.vercel.app/**`) — 02:30~02:31 설정 변경 기록 있음, 가입 메일 링크 정상 작동 확인.
2. ⬜ **메일 템플릿 변경** (Authentication → Email Templates, https://supabase.com/dashboard/project/mvnixlpissdrioivjqjy/auth/templates):
   - Confirm signup 링크 → `<a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next={{ .RedirectTo }}">이메일 인증하기 / Confirm your email</a>`
   - Reset password 링크 → 같은 형식, `type=recovery`
   - 이유: 회사 메일 보안 검사(Outlook 안전한 링크 등)가 링크를 미리 열어 가입 21초 만에 인증이 자동 처리된 사례 발생. 포털 `/auth/confirm`은 버튼을 눌러야 인증됨.
3. ⬜ `/firm/login`으로 로그인 → 인증 앱 QR 등록 → 회계법인 대기열 확인.
4. ⬜ 다른 이메일로 고객 "계정 만들기" 전체 흐름 시험 → 회계법인 대기열 "새로 가입한 고객사" 알림 확인 (Supabase 기록으로 같이 점검).
5. ⬜ **채팅 AI 켜기**: Anthropic API 키 발급 → Supabase → Edge Functions → Secrets에 `ANTHROPIC_API_KEY` 추가 (https://supabase.com/dashboard/project/mvnixlpissdrioivjqjy/functions/secrets). 선택 `FIRM_NAME`.
6. ⬜ (권장) Authentication → Leaked password protection 켜기 (advisor 경고).
7. ⬜ (권장) 실제 직원 정보 입력 전: Supabase 유료(Pro) 전환·백업 (**무료 플랜은 7일 동안 사용이 없으면 프로젝트가 자동 일시 중지됨 — 2026-12-28 실제로 INACTIVE 상태였고 Claude가 커넥터 `restore_project`로 다시 켬. 중지 중에는 포털 로그인·저장 불가**), SMTP를 회계법인 도메인 메일로, GitHub Pages 끄기, Vercel에 같은 저장소가 2개 프로젝트로 연결됐는지 확인.

## 제안해 두고 답 기다리는 것
- **회계법인 관리자 화면**: 가입 대기 중인 회계법인 직원 계정을 포털 안에서 승인·해제 (지금은 SQL 또는 Claude가 커넥터로만 등록 가능).
- **새 고객사 이메일 알림**: 지금은 회계법인 화면 알림만. 이메일은 Database Webhook/Edge Function + 메일 서비스(예: Resend) 키·받을 주소 필요.
- 고객 로그인 화면의 "직원이신가요? 급여명세서 보기 계정 만들기" 링크 유지 여부(사용자가 원하면 제거).

## 가입·로그인 구조 (사용자 결정)
- **회계법인이 고객을 초대하는 방식은 쓰지 않음.** 고객 로그인 화면엔 "새 회사 급여 포털 만들기" 버튼 없음.
- 고객사(대표 또는 직원): `/login` → **"계정 만들기"**(`/signup` = `Register variant="client"`, 이메일·비밀번호만, `user_metadata.intent='client'`, 4단계 안내) → 이메일 인증 → 로그인·인증 앱(TOTP) 등록 → 회사가 없으면 자동으로 **`/setup` 회사 포털 만들기**(`CompanySetup mode="client"`: 업종 → 급여 구성 → 회사 정보 → 확인, 로그인한 계정으로 `create_company`, SS-4·TWC 파일 업로드 보관) → 홈. **계정 먼저, 회사 포털은 그다음** (사용자 결정).
- `create_company`가 활동 기록 "고객 포털 생성"을 남기고 `companies.firm_seen_at`이 null → 회계법인 대기열 상단 **"새로 가입한 고객사"** → "확인함"(firm만 변경 가능, 트리거로 강제).
- **회계법인 전용 로그인 `/firm/login`** (firm_staff가 아니면 "회계법인 계정이 아니에요"), 직원 계정 만들기 `/firm/register`(intent firm) → 이메일 인증 → SQL로 `firm_staff` 등록. `/firm` 미로그인 시 `/firm/login`으로.
- `/register`(intent employee): 급여명세서 보는 고객사 직원용. 대표가 직원 정보에 넣은 이메일 + 전자 수령 동의 → 로그인 시 `claim_invites`로 본인 기록 연결.
- 로그인 흐름: 이메일+비밀번호 → 인증 앱 등록/코드(필수) → `claim_invites` → 역할 판단(firm_staff → 회계법인 / company_members → 고객 / employees.user_id → 직원 / 없음 → intent client면 `/setup`).
- 메일 링크 착지 `/auth/confirm` (버튼 → `verifyOtp`) → `next`가 `/firm/login`이면 그쪽, 아니면 `/login`.
- 회계법인 직원 등록 SQL:
  `insert into public.firm_staff (user_id, name, title) select id, '<이름>', '<직함>' from auth.users where email = '<이메일>' and email_confirmed_at is not null;`

## 데이터·보안 구조 (Supabase)
- 마이그레이션(모두 실제 프로젝트에 적용됨): `20261111000000_payroll_schema.sql`, `20261111010000_client_signup_notice.sql`, `20261116000000_client_chat.sql`, `20261116010000_client_chat_grants.sql`, `20261117000000_filed_returns.sql`, `20261117010000_pay_schedules.sql`, `20261125000000_pto.sql`, `20261126000000_employment_dates.sql`, `20261228000000_timesheet_daily.sql`. 새 DB 변경은 파일로 추가하고 `mcp__Supabase__apply_migration`으로 적용.
- 테이블: companies(+firm_seen_at), company_members, firm_staff, employees, employee_secrets(암호화), time_entries, pay_runs, pay_results, payments, tax_deposits, activity, audit_log, 비공개 버킷 `payroll-docs/<company_id>/…`.
- RLS: 회계법인 전체 / 고객 자기 회사 / 직원 본인 기록·급여 결과만(스냅샷·근무 입력은 못 봄). **모든 접근 MFA(aal2) 필수.** 고객 상태 변경(작성 중↔제출만)·제출 잠금·활동 기록 작성자·firm_seen_at은 트리거로 강제. 주요 변경은 audit_log.
- SSN·라우팅·계좌 전체 번호: `set_employee_secrets` RPC로 pgcrypto 암호화(키 = Vault `payroll_field_key`, 서버에서 생성, 값은 어디에도 출력 안 함 — **잃으면 복구 불가**). 읽기는 회계법인만 `get_employee_secrets`(열람 기록). 화면엔 뒤 4자리·`onFile`.
- **채팅**: `chat_messages`(sender client/firm/ai, 수정·삭제 불가, 작성자·시각 트리거 고정, ai는 service_role만) + `chat_threads`(handoff_at = 담당자 연결 중, 읽음 시각). RPC `chat_request_human`·`chat_return_to_ai`(firm만)·`chat_mark_read`. 회계법인이 답장하면 자동으로 담당자 모드(AI 멈춤). Realtime 발행에 두 테이블 추가. 고객사 직원(employee 역할)은 채팅 못 봄.
- **신고서 보관함** `filings`(form 941/C-3/940/W-2/W-3/8027/other, period 'YYYY-Qn' 또는 'YYYY', path는 `<company_id>/filings/…` 강제, employee_id 선택=직원별 W-2): 회계법인만 추가·삭제(트리거가 firm 확인·등록자 고정·고객 활동 기록 'filing' 남김), 고객 대표는 보기·내려받기. 저장소 insert/update 정책: `filings` 폴더는 firm만. 고객사 직원(employee)은 못 봄 — 직원 포털에서 본인 W-2 PDF 받기는 아직 없음(후보).
- **급여 스케줄** `pay_schedules`(회사별, 기본 1개 격주 2026-01-09 자동 생성 + 추가 가능; frequency weekly/biweekly/semimonthly/monthly, first_pay_date, overrides jsonb {원래 지급일: {payDate,start,end}} = 회차별 날짜 변경, is_default 고정·기본은 끌 수 없음). `employees.schedule_id`(null=기본, 같은 회사만 트리거). `pay_runs.period_start/end`. RPC `move_open_run(schedule, from, to)`: 제출 전(draft)만, 그 스케줄 직원 근무 입력을 새 지급일로 옮김. 회차(run)는 여전히 (company_id, pay_date) — **같은 날 지급하는 스케줄은 한 회차로 묶임**. 직원(employee)은 스케줄 읽기 가능, 본인 W-2(filings.employee_id=본인)만 보기·저장소 열기(`filings_read_employee`, `payroll_docs_read_own_w2`).
- **휴가(PTO)** `pto_policies`(회사별 규칙: accrual per_hour(per_hours시간당 amount)/per_period/annual(1월 1일·입사 첫해는 입사일)/none, max_balance, applies_to 급여 형태), `pto_adjustments`(잔액 조정 기록 — 수정·삭제 불가, 작성자 이름 트리거), `pto_requests`(직원은 본인 것 '대기'로만 신청·대기 중 취소만, 고객사·회계법인은 등록(바로 승인)·승인·거절·승인 후 취소; 결정자·시각 트리거). `time_entries.time_off` jsonb {정책ID: 시간}. 직원은 규칙 읽기·본인 조정·본인 신청만. 잔액은 DB에 저장 안 하고 앱이 처리된 회차+조정으로 계산.
- **일별 타임시트** `time_entries.daily` jsonb {YYYY-MM-DD: {in, breakStart, breakEnd, breakMinutes, out ('HH:MM' 24시간), cashTips, cardTips, note}} (breakMinutes = 드롭다운으로 고른 휴게 길이, 시작·끝 시각이 있으면 그쪽 우선) — 기존 근무 입력 행에 같이 저장되므로 권한·제출 잠금 규칙 그대로. 정규·OT·팁은 앱이 계산해 같은 행에 넣음.
- **입사·퇴사일** `employees.termination_date`(마지막 근무일, 입사일 이후만 — check). 퇴사 처리 = `termination_date` + `active=false`, 복직 = 둘 다 해제. `pto_policies.waiting_days`(0~730, 입사 후 적립 안 하는 기간).
- **AI 답변** `supabase/functions/chat-ai/index.ts`: 고객 토큰으로 권한 확인 → handoff 아니고 마지막이 고객 메시지일 때만 → claude-opus-5-5(effort low, JSON 스키마 {reply, handoff, handoff_reason}, server-side fallback "default") → service_role로 ai 메시지 저장, handoff면 담당자 연결. 회사당 시간당 30건 제한. AI에는 회사명·업종·일정·회차 상태·대화만 보냄(SSN·계좌·급여액 없음). 회사 `pay_schedules`(+overrides)를 읽어 스케줄별 다음 3회차를 AI에 알려 줌(날짜 규칙은 `src/lib/schedule.ts`와 같게 유지, v2 배포됨). 함수 수정 시 `deploy_edge_function`으로 재배포(파일 내용 그대로).
- Supabase security advisor 경고는 의도된 설계 (SECURITY DEFINER RPC 7개 — 채팅 3개 포함 — 는 함수 안에서 권한 확인, employee_secrets 정책 없음 = 직접 접근 차단). 단 Leaked password protection 꺼짐 경고는 사용자가 켜야 함.
- (이전 기록) Supabase security advisor 경고 5건은 의도된 설계(employee_secrets 정책 없음 = 직접 접근 차단, SECURITY DEFINER RPC 4개는 함수 안에서 권한 확인).
- 앱 데이터 흐름: `src/portal.tsx`(인증 상태·불러오기·저장 대기열) → 화면은 `updateCompany(id, fn)`으로 CompanyData를 고침 → `src/lib/db/plan.ts`가 바뀐 부분을 순서 있는 DB 쓰기 목록으로(제출 시 근무 입력 먼저, 취소 시 상태 먼저) → `src/lib/db/api.ts` 실행(근무 입력은 0.6초 모아서). 실패하면 DB 기준으로 다시 불러옴. 행↔객체 변환 `src/lib/db/mappers.ts`. 설정 없으면 `SetupNeeded` 화면.
- 데모 데이터·브라우저 저장은 제거됨(사용자 결정). 테스트용 가상 직원만 `src/test/`.

## 핵심 업무 결정
- **신고 방식: 회계법인 = Reporting Agent(Form 8655)**, 고객 EIN으로 941·940, 텍사스 C-3는 TWC 대리인 권한, 세금은 고객 계좌 인출. PEO는 공동고용이 아닌 납부·직접입금 대행 채널로만 쓴다고 가정(사용자 확인 대기).
- **업종별 포털**: `Company.industry`(restaurant·service·retail·manufacturing), `Company.tipsEnabled`. `src/config/industries.ts`(직무 템플릿, `rolesFor`, `receivesTips`, `defaultTimeFor`). 도소매·제조는 팁 불가, 레스토랑 팁 기본 켬, 서비스업 선택. 팁 꺼지면 팁 직무·팁 칸 숨김. '기타' 직무 + 직함(`jobTitle`, 표시 `jobLabel`). 회사 정보에서 업종 변경 가능(팁 직원 있으면 팁 끄기 막음).
- **직원 이름 성·이름 분리**: `lastName`·`firstName`·`middleInitial?` (`src/lib/names.ts`: `fullName`, `sortName`, `compareByName`, `splitName`). CSV는 Last/First/MI.
- **회사 서류 자동 입력**: SS-4(EIN 기재 사본)·CP 575·147C → EIN·법인명·상호·주소, TWC Liability Letter → 계정번호·세율 (`src/lib/companyDocs.ts`, pdfjs-dist + pdf-lib). 스캔본은 2단계 AI.
- **IRS 예치 주기 기본값 반주별(semiweekly)**.
- **직접입금**: 라우팅 9자리(ABA 체크섬)·계좌 전체 + 확인 입력 필수 (`src/lib/bank.ts`). 새 직원은 SSN 9자리 필수(W-2용).
- **I-9 사본 업로드 필수**: 기본 운전면허증(List B)+사회보장카드(List C), 다른 서류 제시 시 바꿔서 그 사본 — 특정 서류 강요는 차별(document abuse) 소지라 화면 안내 유지(법률 검토 권함).
- 텍사스(주 소득세 없음), FICA, FUTA 0.6%/$7,000, TWC 기본 2.7%/$9,000. 연방 원천징수 2026 Pub 15-T 연간 퍼센트 방식(표준공제 16,100/32,200/24,150, Rev. Proc. 2025-32).
- 레스토랑 팁: 현금시급 $2.13, 팁 크레딧 최대 $5.12, 팁 OT = $7.25×1.5−크레딧, $7.25 미달 자동 보전, 현금 팁 과세·입금 제외, 미징수 FICA는 W-2 12 A/B, 45B 추정.
- Fringe 규칙표 `src/config/fringeBenefits.ts`(13개) — **한도·코드는 운영 전 2026 Pub 15-B와 대조 필요.**
- 서류 문제는 급여 승인을 막지 않음(critical = 최저 시급 미달·연봉 $0 등 계산 오류만).
- 회차별 시급 변경(`TimeEntry.rate`), 제출 시 스냅샷 고정, 마감 지급일 2영업일 전 오후 3시, 격주 금요일(기준일 2026-01-09).
- 디자인: Gusto는 흐름만 참고(이름·로고·색 금지), 직원 목록은 리스트, 급여 실행은 표 입력 + 검토·제출 2단계.
- **디자인 방향 (2026-12-28 사용자 요청: "텍스트가 많아 잡스럽다, 모던하고 깔끔하게, 기능은 모두 유지")**: 화면 설명·긴 안내문은 화면에 늘어놓지 말고 `src/components/Help.tsx`(ⓘ 버튼 → 눌러서 보는 말풍선)에 넣기. 페이지 제목 옆 `<h1>제목 <Help>설명</Help></h1>`. 색·글꼴·카드·버튼은 `index.css` 맨 아래 '모던 리프레시' 블록(중립 회색 바탕 #f6f7f9, 강조 #4255f0, 보조 버튼은 테두리 없는 회색 면, 표 머리글 작은 대문자, 사이드바 활성은 회색 면 + 파란 아이콘). 달력 칸처럼 반복되는 라벨은 숨기고 드롭다운 빈 글자(출근/퇴근)로 안내. 새 화면도 이 원칙을 따를 것.
- **날짜 표시 2026/12/26 형식 (사용자 결정)**: `formatDate`(`src/lib/format.ts`)가 일(day)이 있는 표시는 모두 `YYYY/MM/DD`(+요일 '(토)'/'Sat', +시각)로 통일, 일이 없는 표시(예: 2026년 12월)는 언어 방식. ISO 문자열은 `formatIso`. 새 화면도 이 함수 사용.
- **중복 없애기 (사용자 결정)**: 홈은 히어로 '급여 입력 시작' 하나로 급여 실행에 들어가고 거기서 타임시트 입력. 홈 타일에서 '급여 입금 합계'(아래 '$1은 어디로' 차트와 중복)·자동 점검의 '급여 실행으로' 링크 제거.
- **급여 실행 화면 정리 (2026-12-29 사용자 요청)**: 머리글은 제목+상태 한 줄 + 메타 한 줄(주기 배지·급여 기간·지급·마감(남은 시간)), '모두 적용' 칩들은 '일괄 입력 ▾' 메뉴(지난번과 동일·직무 기본값·모두 비우기)로, '승인된 휴가 반영'만 툴바에 남김. Fringe 열 없앰 → 줄을 펼쳐 상세에서 추가, 금액 있으면 총급여 아래 태그. 시급 칸 아래 설명(OT 시급·연봉)은 마우스 올리면 보이게(title). 타임시트 값은 '타임시트' 글자 대신 시계 아이콘. 자동 점검은 같은 종류(I-9 미완료·W-4 없음·I-9 사본·팁 신고 없음)가 2명 이상이면 한 줄로 묶고 이름은 작게(`Check.group`·`who`, `CheckList`).
- **타임시트 테두리·요일별 팁 (2026-12-29 사용자 요청)**: 펼친 타임시트 전체·평일 채우기 줄·달력·칸·주 합계·드롭다운, 그리고 펼친 줄 아래 세금·입금액 줄·Fringe 칸에 옅은 실선 테두리(`--ts-line`). **레스토랑 고객(팁 사용)은 시급 직원 모두**(주방 포함) 요일별 팁 칸(현금·카드, 칸 안 '팁' 묶음) 표시 + 주 합계에 그 주 팁. 급여 실행 표의 팁 칸도 레스토랑이면 모든 시급 직원 입력 가능. 팁은 급여 계산에서 급여 형태와 상관없이 과세·총급여에 들어감.
- **타임시트 → 급여 반영 표시 (2026-12-29 사용자 요청)**: 타임시트로 계산된 정규·OT·팁은 급여 실행 표에서 초록 체크 배지(`.ts-synced`, 값이 바뀌면 반짝임), 펼친 달력 맨 위에 '급여에 반영됨 | 정규 ○h | 초과근무 ○h | 팁 $○' 줄(`.ts-applied`).
- **급여 실행 표 가독성 (2026-12-29 사용자 요청)**: 이 화면에서 제출 마감 표시 없앰. 회차가 2개 이상이면 위 회차 카드에 주기·지급일이 있으므로 메타 줄은 급여 기간만. 표 머리글은 크고 또렷하게(회색 띠, 일반 글씨), 숫자 칸은 가운데 정렬(총급여만 오른쪽), 칸 사이 옅은 세로선·줄 테두리·표 전체 테두리(`--run-line`). **직원 이름은 `EmpName`(`src/components/EmpName.tsx`)으로 '성(굵게), 이름' 표시** — 급여 실행·검토 표·직원 목록·회계법인 타임시트 칩, 머리글 '직원 (성, 이름)'. 정렬은 성 기준(`compareByName`).
- **시간 단위는 'hr' (2026-12-29 사용자 결정)**: 포털 전체에서 근무·휴가 시간은 `75 hr`, `7.5 hr`, 시급은 `/hr`로 표시(예전 `h`·`시간` 대신). 급여 실행 시간 입력칸 안에 `hr` 단위, 합계 줄도 `hr`. 예외: 남은 시간 표시(`runStatus.timeLeft` '8일 15시간 남음')·휴게 드롭다운 '30분'.
- **모든 화면 한국어·영어** (`usePrefs().t(ko, en)`, 첫 방문은 브라우저 언어, 데이터 문구는 ko/en 쌍).

## 코드 구조
- React 19 + TypeScript + Vite + react-router 7, lucide-react, vitest, oxlint, @supabase/supabase-js, pdfjs-dist, pdf-lib, read-excel-file.
- **스케줄 로직** `src/lib/paySchedules.ts`(openPeriod·periodsAfter·periodsBefore·openRuns·scheduleOf·frequencyInfo·validateOverride, 테스트 있음). `src/lib/companyData.ts` `normalizeCompany`: 직원별 `payFrequency`(저장 안 하는 파생값)·`timeDates`(직원→지금 회차 지급일)·`open` 채움 — 불러올 때와 `updateCompany`마다 실행. CompanyData: `schedules`, `open: Record<지급일, CurrentRun>`(예전 `current` 대체), `timeDates`. plan.ts는 회차별로 근무 입력·상태 저장. 스케줄 저장·날짜 변경은 plan이 아니라 `applyAndReload`(API 호출 후 다시 불러오기).
- store: `payDate`=선택된 열린 회차(기본 가장 빠른 것, `selectRun`, `CompanyProvider initialRun`), `openRuns`, `openRun`, `runEmployees`(이 회차 스케줄 직원만 — 급여 실행 표·계산은 이걸 씀), `period`, `frequency`, `changeRunDates`, `saveSchedule`, `removeSchedule`, `openStatus`. `companySchedule` 상수는 이제 계산에 안 씀(직원 `payFrequency`).
- UI: `FrequencyBadge`(주기별 색 — 매주 보라·격주 파랑·월 2회 청록·매월 주황 + 아이콘), `RunSwitcher`(열린 회차 2개 이상일 때 홈·급여 실행·회계법인 검토 위), `RunDatesEditor`(홈 히어로 "이번 회차 급여 기간·지급일 변경", draft일 때만), `/schedules`(=`pages/Schedules.tsx`, 회계법인은 `/firm/c/:id/schedules` 탭): 주기 설명표, 스케줄 카드(이번+다음 2회차), 추가·수정·삭제, 직원 배정. 직원 폼에 스케줄 선택(2개 이상일 때), 직원 목록 배지. 회계법인 대기열은 **열린 회차마다 한 줄**(`?run=` 로 바로 열림). 직원 포털 W-2 탭 맨 위 "발행된 W-2 (PDF)".
- **입사·퇴사일 규칙** `src/lib/employment.ts`(테스트 있음): `payableIn(e, 기간 시작, 끝)` = 기간에 하루라도 재직 + (재직 표시 또는 퇴사일 있음) → 급여 실행 대상(store `runEmployees`, 회계법인 대기열). 기간 중 입사 = "첫 급여" 태그, 기간 중 퇴사 = "마지막 급여" 태그, 입사 전·퇴사 후 회차에서는 빠짐. `employmentStatus`(upcoming·active·leaving·former) — 직원 목록 재직/퇴사 구분·개수는 `active` 대신 이걸 씀. 직원 목록 "퇴사 처리…"(날짜 입력)·"복직", 직원 폼에 퇴사일 칸. `computeResults`는 더 이상 active로 거르지 않음(호출 쪽이 고름), 점검은 결과가 있는 직원만. 퇴사한 직원도 직원 포털 로그인 가능(resolveSession이 active 조건 안 씀 — 명세서·W-2).
- **타임시트** `src/lib/timesheet.ts`(테스트 있음): 회계법인 엑셀 양식(`Biweekly Timesheet Template.xlsx`, 사용자가 올린 build_timesheet.py로 만듦)과 같은 규칙 — 하루 = (퇴근−출근) mod 24h − 휴게(시작·끝 둘 다 있을 때만), 소수 둘째 자리; **OT는 급여 기간 첫날부터 7일씩 끊어 주 40시간 초과**(`cfg.overtimeThreshold`); 팁은 하루라도 적었을 때만 급여 칸을 덮어씀(`tipsEntered`). `timesheetPatch` → `setTime`. 엑셀 가져오기 `parseTimesheetTemplate`: 시트 'Emp NN'(A5='Employee', B5 이름, 1주차 13~16·18·19행, 2주차 23~26·28·29행, 요일 칸 B~H), Summary H2 = 기간 마지막 날(포털과 다르면 경고), Example 시트 건너뜀, 날짜는 포털 회차 첫날부터 순서대로, 'Tips Received' = 현금 팁, `matchEmployee`(성·이름 순서·쉼표 무시). **화면 (2026-12-28 사용자 결정으로 재구성)**: 고객은 **급여 실행 표에서 직원 줄을 펼쳐 타임시트 입력**(이름 아래 '타임시트 입력/타임시트 N일' 버튼 또는 ▾ → 상세 줄 맨 위 `src/components/TimesheetPanel.tsx`: 평일 한 번에 채우기 + 달력(한 줄 = 한 주 = OT 계산 주, 열은 기간 첫날 요일부터, 오른쪽 주 합계; 칸마다 출근·퇴근 `TimeSelect` 15분 간격(오전 5시부터, 새벽은 맨 아래)·휴게 `BreakSelect`·팁·메모·앞날 복사·지우기; 라벨은 숨기고 드롭다운 빈 글자로 안내; 칸 날짜는 MM/DD)). 툴바에 '타임시트 N/M명' 표시. **별도 '일별 타임시트' 메뉴·홈 안내 카드·엑셀 올리기·급여 실행 '엑셀·CSV 가져오기'는 없앰** (`/timesheet` → `/run`으로 이동, `ImportDialog`·`TimesheetCallout` 삭제; `parseTimesheetTemplate`은 lib에 남아 있음 — 다시 켤 때 재사용). 월급(연봉) 직원은 타임시트 없음. 회계법인은 `/firm/c/:id/timesheet` 탭(`pages/Timesheet.tsx`, 직원 칩에 이름 한 번만 + 패널 facts·summary). 직원이 많을 때 이름 중복 줄이기: 급여 실행 표 아바타 숨김, 패널엔 이름 안 넣음. 급여 실행 표 안에 맞추려고 칸 폭·여백 줄임. 타임시트 쓰는 직원은 정규·OT(팁)이 읽기 전용 '타임시트' 표시. '지난번과 동일'·직무 기본값·비우기는 타임시트 직원 건너뜀.
- **PTO 계산** `src/lib/pto.ts`(`ptoLedger` 잔액·내역(최대 잔액 넘으면 적립 멈춤, 연봉은 표준 근무시간으로 적립, `ptoEligibleFrom` = 입사일+대기 기간 이전 지급 회차는 적립 안 함·매년 지급은 대기 끝난 날 첫 지급, 퇴사일 이후 시작한 회차·지급 없음), `approvedHoursInPeriod`(승인 휴가 중 급여 기간에 걸친 평일 비율), `defaultRequestHours` 평일×8, 테스트 있음). 급여 계산(`payroll.ts`): PTO 시간 = `timeOffPay`(시급 직원 시급, 팁 직원 $7.25(팁 크레딧 없음), 연봉 추가 지급 없음) → 총급여·고용주 비용에 포함, 초과근무·최저임금 보전과 무관. 명세서에 "유급 휴가 (PTO)" 줄, CSV에 PTO hrs/pay.
- **PTO 화면** `/pto`(`pages/Pto.tsx`, 회계법인은 `/firm/c/:id/pto` 탭, 사이드바 "휴가 (PTO)"): 규칙 없으면 시작 화면(프리셋 4개: 일한 만큼·매년·급여마다·기록만), 승인 대기 목록(잔액 부족 경고), 직원별 잔액(누르면 내역 + 잔액 조정), 예정된 휴가(취소), 휴가 규칙(문장형 입력), 휴가 등록. 급여 실행 표에 "휴가(PTO) 시간" 열(잔액 표시·초과 시 빨강·"승인 Nh 넣기") + "승인된 휴가 반영" 버튼. 홈에 승인 대기 알림. 직원 포털 "휴가" 탭(잔액 카드·신청·내 신청 내역/취소).
- 홈(`Dashboard`) **이번 회차** 히어로: **날짜 카드 하나(`.date-card`)** — 위 칸 급여 기간(조금 작게, 시작→끝 + 기간 진행 막대 + 'N일 · 격주 · N일째'), 아래 칸 지급일(더 크게, 옅은 초록 배경, D-day 칩). 사용자 요청: 크기만 키우지 말고 한눈에 들어오되 과하지 않고 깔끔하게. 그 아래 진행 단계. 다음 회차 카드의 지급일도 굵은 초록. **다음 급여 일정** `src/components/PayrollSchedule.tsx`: 스케줄마다 이번 회차 **다음 회차** 한 줄(주기 색 배지·급여 기간·처리 마감·지급일) + "급여 스케줄 관리·추가" 버튼. 처리 안 된 지난 회차(기본 스케줄은 회사 가입일부터, 추가 스케줄은 만든 날부터)는 빨간 알림 한 줄 + "문의하기"(채팅).
- 급여 내역(`History`) 표에 "급여 기간" 열, CSV에 Period start/end. 급여명세서(`PayStub` `payDate` prop) 맨 위에 급여 기간·지급일.
- 세금·신고(`Taxes`) "제출한 신고서 PDF" 탭 = `src/components/FiledReturns.tsx`(연도별·분기/연간 목록, PDF 받기 = 60초 서명 링크; 회계법인은 올리기 폼·삭제). 분기 탭·W-2 탭에는 해당 기간 신고서 바로 받기 줄(`compact`). 데이터 `src/lib/filings.ts`.
- 채팅 UI `src/components/chat/`: `ChatDock`(고객 화면 오른쪽 아래 버튼·창, `openChat()` 이벤트), `ChatPanel`(공용 대화 화면), `useChat`(불러오기·Realtime 구독 + 20초 폴링·보내기·AI 요청), `FirmChatInbox`(회계법인 대기열 상단 "고객 채팅"). 회계법인 `/firm/c/:id/chat` 탭. 데이터 `src/lib/chat.ts`.
- 페이지: 공개 `/login` `/signup`(고객 계정) `/register`(직원 계정) `/firm/login` `/firm/register` `/auth/confirm` · 로그인 후 `/setup`(회사 포털 만들기) · 고객 `/` `/run`(타임시트 포함; `/timesheet`는 `/run`으로) `/employees` `/employees/new|:id` `/history` `/taxes` `/company` `/simulator` · 회계법인 `/firm`(대기열·새 고객사 알림) `/firm/settings` `/firm/c/:id`(+`/taxes` `/history`, "고객사 삭제" 버튼) · 직원 `/me`.
- `src/store.tsx`: `CompanyProvider`/`useStore()` (제출/취소/검토/수정요청/처리/납부/위임 서명). `src/lib`: payroll·federalWithholding·taxes·payments·checks·compliance·docExtract·companyDocs·bank·names·ytd·compute·csv.
- `vercel.json`: SPA rewrites + 보안 헤더. `.env.production`: Supabase URL·publishable 키. `docs/SUPABASE.md`: 설정 가이드(사용자용, 한국어).

## 작업 방법
- 확인: `npm run lint && npm test && npm run build` (단위 테스트 95개). DB 권한 시험: `scripts/test-db.sh`(로컬 PostgreSQL + `supabase/tests/supabase_shim.sql` + `rls_test.sql`, 채팅 포함 67개, CI `database` 잡에서도 실행).
- 로컬 PostgreSQL: `/usr/lib/postgresql/16/bin`, 데이터 `/var/lib/postgresql/paydaytest` (postgres 사용자로 `pg_ctl ... -o '-p 54329 -k <dir>' start`, 컨테이너 재시작 시 다시 켜야 함). `PGHOST=/var/lib/postgresql/paydaytest PGPORT=54329 PGUSER=postgres scripts/test-db.sh`.
- 실제 Supabase에서 권한 시험: `rls_test.sql` 내용을 `begin;`으로 감싸고 마지막에 `raise exception`으로 롤백해 `execute_sql`로 실행(남는 데이터 없음 확인).
- 로그인 후 화면 확인(가짜 백엔드): 스크래치패드에 Playwright 스크립트로 (응답은 항상 배열 — maybeSingle이 배열 길이로 판단, 언어는 localStorage `pref-lang`) `127.0.0.1:59999/**`를 route 가로채기 → localStorage `sb-127-auth-token`에 aal2 JWT(서명 불필요) 세션 + `/auth/v1/user`, `/rest/v1/<table>`, `/functions/v1/chat-ai` 응답 흉내. 직접 URL 진입 시 회계법인은 `/firm`으로 가므로 화면 안에서 클릭해 이동.
- 화면 확인: 가짜 설정으로 빌드(`VITE_SUPABASE_URL=http://127.0.0.1:59999 VITE_SUPABASE_ANON_KEY=dummy npx vite build --mode test`, `BASE_PATH=/Accounting/`) 후 `npx vite preview --port 4173` + Playwright. 실제 로그인 흐름은 이 환경에서 시험 불가.
- **이 셸 환경에서 막힌 것**: `*.supabase.co`, `vercel.app`/`vercel.com`, `github.io`, `irs.gov` 접속, GitHub Actions 변수 API, 외부 바이너리 다운로드(PostgREST 등). → Vercel 배포 결과는 `gh api repos/gunbinlim1/Accounting/commits/<sha>/statuses`, CI는 `gh run list -R gunbinlim1/Accounting`, Supabase는 커넥터(SQL·`query_logs`)로 확인.
- Claude in Chrome: 사용자가 Edge에 설치함. 이 클라우드 세션에서는 연결 불가 → 대시보드 작업은 단계별 안내 + 확장 프로그램에 붙여 넣을 문장 제공.
- 복잡한 셸 heredoc은 안전 검사에 막힐 수 있음 → 스크래치패드에 파이썬 패치 스크립트를 쓰고 실행.
- 커밋 메시지·코드에 모델 이름 넣지 않기. 푸시 후 브랜치와 main 모두 원격과 맞추기(Stop hook이 미푸시 커밋을 검사함).

## 사용자 결정 대기 (오래된 것)
1. PEO 계약이 고객 EIN 기준 납부·직접입금 대행을 지원하는지(기획서 댓글).
2. 실제 급여 처리 프로그램 → CSV 내보내기 형식(`src/lib/csv.ts`)을 거기에 맞춤.
3. AI 문서 인식 서비스, 수표 인쇄 방식, 고객별 급여 주기 허용 여부, 업종별 기본 시급 검토.

## 다음 후보 작업
- 타임시트: 포털 직원 정보로 채운 엑셀 양식 내려받기(write-excel-file 등 필요), 직원 본인 출퇴근 기록(직원 포털·키오스크), 주 시작 요일 설정(지금은 기간 첫날), 월 2회·매월 급여의 경계 주 OT, 팁 최저임금 보전을 주 단위로, POS 연동.
- PTO: 신청·승인 이메일 알림, 이월 한도(연말 리셋), 해고 시 잔액 지급 처리, 휴가 달력 보기. 신고서 등록 시 고객 이메일 알림. 스케줄: 고객사 가입(/setup) 단계에서 첫 스케줄 고르기, 스케줄 바꾼 직원의 이미 입력한 근무시간 옮기기(지금은 새 회차 기본값으로 다시 시작).
- 채팅: 새 메시지 이메일/푸시 알림, 파일 첨부, AI 답변 품질 점검(실제 대화 표본으로), 지난 회차(off-cycle) 처리 기능.
- 회계법인 관리자 화면(직원 승인), 새 고객사 이메일 알림, SMTP·초대/안내 메일.
- 기획서에 Supabase 전환·가입 구조·회계법인 로그인 반영.
- ACH 직접입금 파일, 전자신고(941/940/C-3/W-2), 940·W-3 서식, Fringe 규칙표 편집 화면, 다른 주 템플릿, POS 연동.
- 업종별 추가 항목: 제조업 교대 수당·생산 보너스, 서비스·도소매 커미션.
