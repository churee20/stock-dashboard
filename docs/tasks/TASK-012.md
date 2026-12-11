# Task 012: "매수/매도 분석" 메뉴 신규 개발 (반도체 종목 이동평균 추세 신호) ✅

> 상태: 012-1~012-8, 012-10 완료 (2026-12-08), 012-11 (12-09), 012-12 (12-10) 완료. 012-9(선택), 012-13(후속)은 사용자 요청 시 진행. 012-12까지 배포·운영 확인 완료

## 개요
- **목표**: 국내 3종목(TIGER 반도체TOP10 `396500`, 삼성전자 `005930`, SK하이닉스 `000660`)과 미국 6종목(`QLD`, `USD`, `SOXL`, `SOXX`, `QQQM`, `SPYM`)의 일별 종가로 MA5·MA20, 개별 신호(5일선 매수·이탈, 20일선 돌파·이탈), 추세추종 상태 머신, 백테스트(누적 수익률·MDD·승률·보유 비중, Buy&Hold 비교)를 계산해 신규 메뉴 "매수/매도 분석"에 보여준다. 투자 판단 참고용이며 자동 매매는 하지 않는다.
- **관련 기능**: 기존 cron 수집 파이프라인(`/api/cron/collect`, 평일 16:00 KST)에 시세 증분 수집 추가, 기존 `selectAllRows` 페이지네이션·`DashboardChartContainer`·`TableRowProfitCell` 재사용
- **의존성**: Task 011-1(RLS·service_role 구조, `selectAllRows`) 완료 상태 기준
- **참조 문서**: `01.요구사항/반도체 종목 이동평균 추세 신호 분석 도구 — 개발 요구사항.docx`, `docs/plans/PLAN-TASK-012-반도체추세신호.md`

---

## 확정된 결정 사항 (2026-12-08)
- 구현 방식: Python 독립 도구가 아니라 **기존 Next.js 앱에 메뉴 통합**, 계산은 TypeScript 순수 함수
- 메뉴명 **"매수/매도 분석"**, 라우트 `/trend-signal`, **"현재 실적" 바로 다음** 순서
- 색 규칙: **앱 관례 유지** — 상승·매수 = 빨강(`--profit-positive` 계열), 하락·매도 = 파랑(`--profit-negative` 계열). 요구사항의 초록/빨강 표기는 이 규칙으로 바꿔 적용
- 다크모드: **OS 설정(`prefers-color-scheme`) 연동**, 신규 의존성 없음, 헤더 토글 없음
- 시세 소스: Yahoo Finance chart API, 캐시는 Supabase `stock_daily_prices`(확정 종가만 저장, 장중 가격은 저장 안 함)
- 테스트: Vitest 도입 (권장안 적용)
- **미국 종목 추가 (2026-12-08 요청)**: QLD, USD, SOXL, SOXX, QQQM, SPYM — 요청한 `SOX`는 SOXL, `QQM`은 QQQM으로 확정, SOXX는 추가 요청. 거래소 현지 날짜(America/New_York), 달러 소수 4자리 저장, 마감 판단 16:00 ET
- 화면 구성: 국내/미국 시장 탭 (권장안 적용)
- 수정주가 기준: **Yahoo `close`(분할만 반영), 원 단위 정수** — 012-1에서 기준값 전 항목 일치 확인

---

## 구현 사항

### 012-1. 시세 데이터 소스 확인 및 기준값 fixture 확보 ✅
- [x] Yahoo chart API 로컬 호출 확인 — *회사 네트워크 SSL 검사로 curl·Node 기본 fetch는 실패, PowerShell과 `node --use-system-ca`는 성공*
- [x] 3종목 워밍업 포함 시세로 `close`/`adjclose` 두 방식 비교, **`close` 채택**(D3) — *12/8 MA5·MA20, 신호 횟수, 백테스트(수익률·MDD·상태·마지막 신호) 전 항목 일치. `adjclose`는 삼성전자 신호 횟수·수익률 등 불일치*
- [x] `src/lib/trend-signal/__fixtures__/prices-20261208.json` 저장 — *2025-09-01 ~ 2026-12-07 확정 종가 + 12/8 장중 가격, 종목별 309~310행(워밍업 80~81거래일)*
- [x] (추가) 미국 6종목 fixture `prices-us-20261207.json` 저장 — *2025-09-02 ~ 2026-12-07(ET), 종목별 319행. 분할(QLD·USD 2:1, SOXX 3:1) 소급 반영 확인. 기준값이 없어 계산 결과를 회귀 기준으로 계획 8.3에 기록*

### 012-2. Vitest 도입 및 지표·전략·백테스트 순수 함수 ✅
- [x] Vitest 도입, `test` 스크립트 추가 — *Vitest 5는 `@types/node@20`과 peer 충돌이라 4.1.12 사용, `vite-tsconfig-paths` 대신 `vitest.config.mts`의 alias로 `@/` 처리*
- [x] `lib/types/trend-signal.ts` 타입·DTO
- [x] `indicators.ts`, `strategy.ts`(공용 신호 엔진 `runSignalStrategy` + `trendRule`), `backtest.ts`(지표 + `analyzeTrend` 종합 함수), `label-layout.ts`
- [x] 기준값·경계값·라벨 배치 단위 테스트 통과 — *국내 3종목 MA·신호 횟수·백테스트 전 항목 일치*
- [x] 미국 6종목 회귀 테스트 통과 — *총 37개 테스트 통과, typecheck/lint 통과*

### 012-3. 시세 테이블·증분 수집·cron 통합 ✅
- [x] `20261208000000_create_stock_daily_prices.sql` 작성(`market` 컬럼 포함) → 사용자 승인 후 적용(RLS 포함) — *2026-12-08 운영 Supabase에 적용*
- [x] `StockDailyPriceRow` 타입·매퍼, `selectAllRows` 필터 인자 확장, 조회(`getStockDailyPrices`, `getLatestTradeDates`)·upsert(`upsertStockDailyPrices`) 함수
- [x] `lib/market-data/yahoo-client.ts`·`yahoo-parser.ts`(zod 검증, 시장별 현지 날짜 변환, null 종가 제거, KR 정수/US 소수 4자리) — *실제 Yahoo 응답 9종목이 fixture와 전부 일치*
- [x] `lib/trend-signal/collect-prices.ts` 증분 수집(종목별 실패 격리) + `market-clock.ts` — *계획의 "마감 이후" 대신 확정 시각 `confirmAfter`(KR 15:50 KST, US 16:30 ET)를 둠: 마감 직후는 시세 지연으로 값이 바뀔 수 있고 증분 수집이라 한 번 저장되면 고쳐지지 않기 때문*
- [x] `config.ts` 생성 — *수집에 종목 목록이 필요해 012-4에서 앞당김*
- [x] `/api/cron/collect`에 독립 블록으로 통합(시트 조회보다 먼저 실행, 모든 응답에 `trendPrices`/`trendPriceError` 포함), dry-run 지원
- [x] 검증 — *라우트 dry-run 200 응답·9종목 범위 확인 → 사용자 승인 후 시세 수집 함수만 직접 실행(계좌 수집·알림 미발송)해 2,523행 저장 → 재실행 시 전 종목 요청 없음(증분) → 페이지네이션 조회 후 재계산 결과가 기준값과 일치. 단위 테스트 57개, typecheck/lint 통과*

### 012-4. 페이지·메뉴·요약 카드·신호 표·설명 ✅
- [x] `config.ts`(012-3에서 생성), `service.ts`(DB 조회) + `view-model.ts`(계산 결과 → 화면 DTO, 순수 함수) — *화면 데이터 조립을 순수 함수로 분리해 fixture로 테스트*
- [x] `main-nav.tsx`에 "매수/매도 분석"을 "현재 실적" 다음에 추가
- [x] `app/trend-signal/page.tsx` + `trend-signal-view-container.tsx`(국내/미국 탭, 탭별 기준일 표시)
- [x] `formatPrice(value, currency)` 통화별 가격 표시 — *서버·브라우저 로케일 차이로 인한 하이드레이션 불일치를 막기 위해 ko-KR/en-US 고정*
- [x] `trend-summary-card.tsx`, `signal-history-table.tsx`, `trend-rule-description.tsx`, `signal-label-list.tsx`(신호 색: 매수·돌파 빨강 / 매도·이탈 파랑) — *라벨 상수는 `labels.ts`로 분리해 클라이언트 번들에 계산 코드가 들어가지 않게 함*
- [x] 검증 — *view-model 테스트 추가(총 68개), typecheck/lint/build 통과. 브라우저에서 메뉴 순서, 국내 3·미국 6 카드, 신호 표, 통화 표시, 콘솔 오류 없음 확인. 차트 영역은 012-5. 400px 폭 확인은 창 크기 조절이 적용되지 않아 012-7로 넘김*

### 012-5. 종목별 추세 신호 차트 ✅
- [x] 신호 색 CSS 변수(`--signal-buy`, `--signal-sell`, `--trend-up-area`) 라이트/다크 정의 — *매수/매도 색은 `--profit-positive/negative`를 참조*
- [x] 종가·MA5·MA20 선, trendUp 배경, ▲▼● 마커, 추세 매수/매도 세로 점선·라벨(겹침 처리), 툴팁 — *X축은 거래일 순번(주말 공백 없음)과 월 눈금. 라벨은 실제 폭(ResizeObserver)으로 2줄까지 배치하고 넘치면 점선만 표시. 배치 계산은 `chart-utils.ts` 순수 함수(`mergeTrueRanges`, `monthStartIndices`, `indexToPlotX`)로 분리해 테스트(총 72개)*
- [x] 검증 — *국내 3·미국 6 차트 표시와 툴팁 값 확인. 마커를 Scatter마다 별도 data로 주면 툴팁이 엉뚱한 날짜를 가리켜, 마커 값을 공용 data 필드로 옮겨 해결. test/lint/typecheck/build 통과*

### 012-6. 장중 가격 포함 옵션 ✅
- [x] shadcn `switch` 추가, `?intraday=1`로 서버 재계산 — *shadcn CLI가 `cn`이라는 엉뚱한 npm 패키지를 설치·import해서 제거하고 `@/lib/utils`로 수정*
- [x] 잠정 표시, 시장별 장중 판단(KR/US) 후 비활성, 조회 실패 시 폴백 — *`intraday.ts`의 `appendIntradayPrice`(순수 함수: 현재가 시각의 현지 날짜가 오늘일 때만 붙임 → 공휴일 휴장 자동 제외). service는 `now`·deps 주입으로 테스트(총 79개). 시장별 상태는 `MarketView.intraday`(available/applied/failedTickers)*
- [x] 검증 — *장외 시간(16:50 KST)에 브라우저로 스위치 비활성·안내·설명 "제외" 확인. 켠 상태는 장중 시간이 아니라 테스트로 확인(삼성전자 12/8 장중 183,800원 → MA5 190,920 / MA20 190,465 기준값 일치). 실제 장중 브라우저 확인은 012-8에서*

### 012-7. 다크모드(OS 연동) 및 400px 반응형 ✅
- [x] `layout.tsx` 인라인 스크립트로 `.dark` 적용 + `suppressHydrationWarning` — *`<head>` 인라인 스크립트(첫 페인트 전), OS 설정 변경 즉시 반영. `color-scheme`도 테마에 맞춤(스크롤바·폼 컨트롤). 가짜 matchMedia로 다크→라이트→다크 전환 확인, 하이드레이션 경고 없음*
- [x] 신규 화면·기존 6개 화면 다크 대비 점검, 400px 폭 점검 — *7개 화면 모두 다크에서 판독 가능, 색 조정 불필요. 400px(iframe)에서 카드 1열·페이지 가로 넘침 없음·차트 라벨 2줄/점선 처리·신호 표는 표 영역 안에서 가로 스크롤. 참고: 현재 실적 도넛 차트 조각 테두리가 다크에서도 흰색(기존 화면, 기능 영향 없음)*

### 012-8. 통합 검증 및 문서 갱신 ✅
- [x] cron dry-run → 실수집(승인 후) → 재실행 증분 확인, 기존 수집·알림 영향 없음 확인 — *dry-run(12-08 16:5x KST): 9종목 모두 요청 범위 없음(KR 12-08, US 12-07까지 저장 완료), 시트 조회 응답은 그대로, DB 2,523행·수집 시각 변화 없음(저장 안 함). 실수집은 012-3에서 승인받아 수행했고 이번엔 새로 받을 행이 없어 생략. 시세 수집은 시트 처리 전 별도 try/catch라 실패해도 기존 수집·알림 경로에 영향 없음(코드 확인)*
- [x] claude-in-chrome 화면 검증 — *메뉴 순서, 카드 3·차트 3·신호 표·설명, 콘솔 오류 없음. 툴팁·장중 스위치·400px·다크는 012-5~012-7에서 확인*
- [x] typecheck / lint / test / build 통과 — *테스트 79개*
- [x] `ROADMAP.md`, `TASK-012.md` 갱신
- 운영 확인(2026-12-09 사용자 확인): Vercel cron에서 Yahoo 시세 수집 정상, 카카오톡 매수/매도 알림 수신 정상, 국내 장중에 장중 스위치 켠 화면의 잠정 표시 정상

### 012-9. (선택) 비교 규칙 백테스트 표시
- [ ] 5일선·20일선 돌파/이탈, 골든/데드크로스 규칙 + 비교 표

### 012-10. 매수/매도 분석 카카오톡 알림 (2026-12-08 추가 요청) ✅
- [x] 메시지 생성 순수 함수 `lib/notify/trend-signal-message.ts`: 시장별 1건(국내·미국), 카카오 텍스트 200자 이내. 종목별 종가·등락률·추세 상태, 당일 신호, 추세 매수/매도 강조 — *길이 초과 시 2줄 → 1줄(짧은 신호명) → 가격 생략 → 신호 생략 → 말줄임 순으로 압축. 종목 짧은 이름은 설정 `shortName`(미국은 심볼)*
- [x] 전송 서비스 `lib/notify/trend-signal-notify.ts`: 화면과 같은 계산(`getTrendSignalViewData`) → `sendKakaoMemo` 순차 전송, 실패는 결과로만 반환
- [x] cron 통합: 평일 16:00 KST 수집 후 기존 실적 알림 다음에 전송(시트 수집 실패해도 전송), dryRun은 미전송·메시지 미리보기 응답(`trendNotification`)
- [x] 단위 테스트, dry-run 미리보기 확인 — *테스트 89개. 로컬 dry-run에서 실제 DB 기준 국내 101자·미국 155자 메시지 확인, 전송 없음. 사용자 승인 후 12-08 17:3x KST 실제 카카오 전송 2건 성공(국내 101자·미국 155자)*

### 012-11. 조회 조건·매매 판단 열 추가 (2026-12-09 추가 요청) ✅
- [x] 조회 조건: 종목명 선택(전체/종목) + 연월 ~ 연월(`YearMonthRangeSelect` 재사용). 차트와 신호 발생 내역에 적용, 요약 카드는 항상 최신 상태 유지 — *지표는 전체 기간으로 계산한 값을 그대로 두고 표시 범위만 줄임. 기본 범위는 데이터 첫 달 ~ 마지막 달, 시작이 끝보다 늦으면 바꿔서 해석*
- [x] 신호 발생 내역 "신호" 다음에 "판단" 열: 추세 매수 → 매수(빨강), 추세 매도 → 매도(파랑), 그 외 5일선·20일선 신호만 → 관망
- [x] 순수 함수 `lib/trend-signal/filter.ts` + 단위 테스트(총 96개), typecheck·lint 통과, 로컬 화면 확인(삼성전자 2026/10~12 필터, 10-08 매도 행, 콘솔 오류 없음)

---

### 012-12. OHLCV 수집과 캔들 유형 표시 (2026-12-10, 차트·캔들 지침 반영 요청) ✅
> 근거: `01.요구사항/TIGER반도체TOP10_차트캔들_지침_반영요청.md` 2-1. 범위는 사용자 선택으로 요청 3개(문서 수정, 요약 카드·신호 내역에 캔들 유형)만
- [x] 마이그레이션 `20261210000000_add_ohlcv_to_stock_daily_prices.sql` (open/high/low numeric, volume bigint, nullable) — *사용자 승인 후 12-10 운영 적용*
- [x] Yahoo 파서가 시가·고가·저가(시장 소수 자리)·거래량(정수) 저장, 없거나 0 이하면 null. 매퍼·Row 타입 반영
- [x] 기존 9종목 전체 기간 재수집 — *dry-run에서 종가 차이 0건 확인 후 저장된 날짜만 upsert. 2,532행 모두 OHLCV 채움*
- [x] `lib/trend-signal/candles.ts` `classifyCandles()`: 지침 2-1(참조 구현 `typ()`)과 같은 순서 — 판정제외 → 도지(body ≤ 0.1·range) → 장대양봉/장대음봉(body ≥ 1.5·직전 10일 평균 몸통 그리고 ≥ 0.6·range) → 양봉/음봉. 평균 몸통은 워밍업 포함 전체 시세로 계산
- [x] 요약 카드 "캔들" 줄, 신호 발생 내역 "판단" 다음 "캔들" 열, 차트 툴팁 캔들 줄 (`candle-label.tsx`, 색: 양봉 계열 빨강·음봉 계열 파랑·도지 보조색, 장대는 굵게)
- [x] 장중 잠정 행: `fetchYahooQuote`가 당일 봉 시가·고가·저가·거래량을 함께 받아 캔들 유형 계산
- [x] 테스트 104개(캔들 유형 6, OHLCV 파싱·장중 각 1 추가), typecheck·lint 통과. 로컬 화면 확인 — *12/09 TIGER 음봉(O 26,060 C 25,895), 12/04 3종목 장대음봉, 11/30 장대양봉, 12/10 14:08 장중 잠정 행 캔들 표시, 콘솔 오류 없음*
- [x] 운영 확인(사용자 확인): 배포 후 국내 탭 12/10 캔들 유형 정상 표시, 카카오톡 알림 정상 수신

### 012-13. 차트·캔들 지침 나머지 (2026-12-10 착수, 단계별 진행·단계마다 커밋)
> 사용자 결정: 매수/매도 분석 화면은 **E안+캔들 기본**, 추세 규칙으로 전환 가능. 카카오톡은 지침 5장 새 형식(E안+캔들 기준)으로 변경
- [x] 012-13a 지표·패턴·지지저항 계산: MA60·이평 배열·VMA20·vr(2-2, 2-3), 패턴 6종·확인·등급(3장), 지지·저항·손절·손익비(2-4), 합성 테스트(8-1) — *`chart-analysis.ts`, `levels.ts`, 테스트 16개 추가(전체 120개), typecheck·lint 통과*
- [x] 012-13b E안+캔들 매매 규칙(`rule` 선택, 기존 추세 규칙 유지)(4장), 실데이터 확인값(8-2)·회귀(8-3) — *`ePlanCandleRule`·`analyzeEPlanCandle`, 신호 사유·매수 보류. fixture `tiger-ohlcv-20261210.json`(DB 확정 종가)로 8-2 일치(12/10은 확정 종가라 vr 0.84·손익비 0.27). 임시 교차검증으로 184개 날짜 모두 참조 구현과 일치. 테스트 128개 통과*
- [x] 012-13c 화면: E안+캔들 기본·추세 규칙 전환, 배열·vr·지지저항·패턴 표시. 워밍업 120거래일 확보(과거 시세 보충은 사용자 승인 후) — *2026-12-11 완료. 규칙은 URL(`?rule=trend`, 기본 `config.defaultRule = ePlanCandle`)로 서버에서 다시 계산. 요약 카드에 배열·거래량·MA60·S1/R1(거리)·손절·손익비(매수 신호 시 1 미만 "주의")·돌파/이탈·최근 10거래일 패턴·규칙 상태(사유)·매수 보류 표시. 차트에 MA60·패턴 ◆(채움=확인)·S1/R1 가로선, 툴팁에 배열·vr·패턴. 신호 내역은 E안이면 "매수(이평)"·"매도(캔들:하락장악)". 규칙 설명에 차트 분석·E안+캔들 절 추가. 카카오톡은 13d 전까지 추세 규칙 유지. 테스트 7개 추가(전체 135개), 브라우저에서 두 규칙 전환·추세 규칙 기준값(TIGER +57.34%) 확인*
  - [x] 워밍업 확대: `warmupCalendarDays` 70 → 200, 9종목 2025-06-16 ~ 2025-10-22 시세 보충(*12-10 사용자 승인. dry-run에서 겹치는 7일 종가 차이 0·OHLCV 누락 0 확인 후 KR 86~87행·US 90행 저장, 기존 행 변경 없음*)
- [x] 012-13d 카카오톡 요약 새 형식(5장), 200자·캔들 유형 필수 — *2026-12-11 완료. 사용자 결정: TIGER 반도체TOP10 상세 1통(지침 5장 형식, E안+캔들) + 미국 시장 요약 1통(기존 형식·추세 규칙), 삼성전자·SK하이닉스는 알림 제외. `config.notify`(detailTickers·summaryMarkets)로 구성. 200자 초과 시 ※ 줄 → 20일선 대비 줄 순으로 생략(캔들 줄 유지). 국내 오늘 데이터가 없으면(휴장일) TIGER 미발송, 계산·조회 실패면 "오늘 데이터 조회 실패 — 직접 확인 필요" 발송. 테스트 143개 통과*

## 수락 기준

1. [x] 요구사항 10절 기준값(12/8 MA, 신호 횟수, 추세 백테스트 결과)이 단위 테스트로 모두 일치
2. [x] 워밍업 구간이 화면과 백테스트에 나타나지 않음
3. [x] cron 재실행 시 마지막 저장일 이후만 수집, dry-run은 저장하지 않음
4. [x] 시세 수집 실패가 기존 계좌·배당·종목 수집과 알림에 영향 없음 (별도 try/catch, 코드 확인)
5. [x] 장중 실행 시 기본은 오늘 값 제외, 옵션을 켜면 잠정 표시 (단위 테스트 + 12-09 운영 장중 화면 확인)
6. [x] "현재 실적" 다음에 "매수/매도 분석" 메뉴가 노출되고, 국내(3)/미국(6) 탭으로 9종목이 표시되며, 화면 4개 영역(요약 카드, 차트, 신호 표, 설명)이 요구사항 8절대로 표시
7. [x] 색 규칙이 앱 관례(상승·매수 빨강, 하락·매도 파랑)를 따름
8. [x] 400px 폭과 OS 다크모드에서 읽힘
9. [x] `any` 타입 없음, typecheck / lint / test / build 통과

---

## 관련 파일

### 생성
- `supabase/migrations/20261208000000_create_stock_daily_prices.sql`
- `src/lib/types/trend-signal.ts`
- `src/lib/market-data/yahoo-client.ts`, `yahoo-parser.ts`
- `src/lib/trend-signal/config.ts`, `indicators.ts`, `strategy.ts`, `backtest.ts`, `label-layout.ts`, `market-clock.ts`, `collect-prices.ts`, `service.ts`, `view-model.ts`, `labels.ts`, `chart-utils.ts`, `intraday.ts`
- `src/lib/trend-signal/__fixtures__/prices-20261208.json`, `prices-us-20261207.json`, `__tests__/*.test.ts`
- `src/app/trend-signal/page.tsx`
- `src/components/trend-signal/trend-signal-view-container.tsx`, `trend-summary-card.tsx`, `trend-signal-chart.tsx`, `signal-history-table.tsx`, `trend-rule-description.tsx`, `signal-label-list.tsx`
- `src/components/ui/switch.tsx`
- `src/lib/notify/trend-signal-message.ts`, `trend-signal-notify.ts`, `__tests__/trend-signal-message.test.ts`
- `src/lib/trend-signal/filter.ts`, `src/components/trend-signal/trend-signal-filter-bar.tsx` (012-11)
- `supabase/migrations/20261210000000_add_ohlcv_to_stock_daily_prices.sql`, `src/lib/trend-signal/candles.ts`, `__tests__/candles.test.ts`, `src/components/trend-signal/candle-label.tsx` (012-12)
- `vitest.config.mts`

### 수정
- `src/lib/types/database.ts`, `src/lib/types/mappers.ts`
- `src/lib/supabase/queries.ts`, `src/lib/supabase/collect.ts`
- `src/app/api/cron/collect/route.ts`
- `src/components/navigation/main-nav.tsx`
- `src/app/layout.tsx`, `src/app/globals.css`
- `src/lib/format/round.ts` (`formatPrice`)
- `package.json` (vitest, test 스크립트)

### 참조
- `src/components/charts/chart-container.tsx`, `src/components/tables/table-row-profit-cell.tsx`
- `src/app/investment-return/page.tsx` (페이지 레이아웃 관례)
- `supabase/migrations/20260819000000_create_stock_holding_snapshots.sql` (마이그레이션 관례)

---

## 구현 단계
1. 012-1 → (012-2, 012-3 병행 가능) → 012-4 → (012-5, 012-6) → 012-7 → 012-8
2. 012-9는 기본 기능 완료 후 사용자 확인을 받고 진행

## 주의사항
- 마이그레이션 적용과 실제 수집 실행은 반드시 사용자 승인 후 진행
- Yahoo chart API는 비공식 API. 로컬 개발 서버는 회사 SSL 검사 때문에 `NODE_OPTIONS=--use-system-ca`로 실행해야 Yahoo를 호출할 수 있음 (012-1 확인)
- 기준값 기간에는 2026-12-07(월)이 포함됨 (12/5는 토요일)
- 수정주가 두 방식이 모두 기준값과 맞지 않으면 진행을 멈추고 다른 소스 검토 여부를 사용자에게 확인
- 다크모드는 전 화면에 적용되므로 기존 화면 색 대비도 함께 점검
- fixture 수집 스크립트는 리포지토리에 보관하지 않음

## 변경 이력
- 2026-12-11 개별 신호를 당일 기준으로 변경 (사용자 결정): 5일선 매수를 돌파 다음 거래일 → 돌파 당일로 표시. 계기는 12/11 TIGER 반도체TOP10에서 12/10 돌파(26,510 > 26,352) 때문에 12/11(종가 24,410 < 5일선 25,906)에 5일선 매수와 이탈이 함께 나온 것. 이제 12/10에 5일선 매수, 12/11에 5일선·20일선 이탈만 표시. 신호 횟수 기준값은 그대로(날짜만 하루 앞당겨짐). 매매 규칙의 판단은 원래 당일 종가 기준이고, 백테스트 체결은 지침 6장대로 다음 거래일 종가 유지(사용자 확인)

## 다음 단계
- 012-13: 차트·캔들 지침 나머지(패턴·지지저항·E안+캔들·카카오 형식), 사용자 요청 시
- 확장 후보(요구사항 11절): 화면에서 종목 추가·삭제, 파라미터 비교, 신호 발생 시 카카오톡 알림, 포트폴리오 성과
