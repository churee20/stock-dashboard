# Task 012: 반도체 종목 이동평균 추세 신호 분석 도구 — 개발 계획

> **작성일**: 2026-12-08 (같은 날 기존 개발 환경 기준으로 개정)
> **근거 자료**: `01.요구사항/반도체 종목 이동평균 추세 신호 분석 도구 — 개발 요구사항.docx` (이하 "요구사항", 절 번호는 요구사항 문서 기준)
> **상태**: 계획 확정, shrimp task 등록 완료 (미착수) — 결정 사항은 12절 참고

---

## 1. Context

지정한 종목(국내 기본: TIGER 반도체TOP10, 삼성전자, SK하이닉스 / **미국 추가: QLD, USD, SOXL, SOXX, QQQM, SPYM** — 2026-12-08 사용자 요청으로 범위 확장)의 일별 종가로 MA5·MA20을 계산하고,
개별 매매 신호(5일선/20일선 돌파·이탈)와 추세추종 규칙의 매수·매도 시점을 차트로 보여주며,
추세 규칙의 과거 성과(누적 수익률, MDD, 승률 등)를 백테스트하는 도구를 만든다.
투자 판단 참고용이며 자동 매매는 하지 않는다.

요구사항 9절은 Python + Streamlit을 **권장**하지만 "같은 결과를 내면 다른 도구를 써도 된다"고 명시한다.
이 계획은 **기존 Investment Dashboard(Next.js) 앱에 신규 메뉴로 통합**하는 것을 전제로 한다.

## 2. 기존 개발 환경 (실측, 2026-12-08)

이 계획의 모든 설계는 아래 환경을 그대로 따른다. 새 라이브러리는 12절 결정 후에만 추가한다.

| 영역 | 현재 프로젝트 | 이번 작업에서의 사용 |
|---|---|---|
| 프레임워크 | Next.js 16.2.10 App Router, React 19.2, TypeScript 5 | 신규 라우트 `src/app/trend-signal/page.tsx` (서버 컴포넌트) |
| 렌더링 | `layout.tsx`가 `dynamic = "force-dynamic"` (매 요청 서버 조회) | 페이지도 매 요청 계산. `searchParams`는 Next 16 규약대로 `Promise`로 받음 |
| 스타일 | Tailwind CSS v4 (`globals.css`의 `@theme inline` + CSS 변수), `.dark` 변수 정의만 있음 | 신호 색을 CSS 변수로 추가 (라이트/다크 쌍) |
| UI | shadcn/ui `base-nova` 스타일 (**@base-ui/react 기반**, Radix 아님), lucide 아이콘 | `Card`, `Badge`, `Table`, `Tooltip` 재사용. 스위치가 필요하면 `npx shadcn add switch`(base-ui 판) |
| 차트 | recharts 3.9 + shadcn `ChartContainer`를 감싼 `DashboardChartContainer` (`components/charts/chart-container.tsx`), 색은 `var(--chart-N)` | `ComposedChart`를 `DashboardChartContainer` 안에 그림 |
| 날짜 | dayjs + utc/timezone 플러그인, `formatKst()` (`lib/format/datetime.ts`) | KST 날짜 변환·오늘 날짜 계산 유틸을 같은 파일에 추가 |
| 숫자 표시 | `formatAmount()`(절삭+천단위), `formatPercent()`, `TableRowProfitCell` | 가격·수익률 표시에 재사용 |
| 상태 관리 | Zustand는 의존성만 있고 **사용처 없음**. 화면 상태는 `*-view-container.tsx`의 `useState`/`useMemo` | 같은 방식 (클라이언트 컨테이너 1개 + `useState`) |
| DB 접근 | `createSupabaseServerClient()` (service_role, 서버 전용), 조회는 `lib/supabase/queries.ts`, 쓰기는 `lib/supabase/collect.ts` | 같은 두 파일에 함수 추가 |
| 1000행 제한 | `queries.ts`의 `selectAllRows()` (**비공개 함수, 필터 인자 없음**) | 필터 인자(종목 IN, 날짜 ≥)를 받도록 확장 |
| 타입 | DB Row(snake_case) → `lib/types/database.ts`, 앱 타입(camelCase) → `lib/types/<도메인>.ts`, 변환 → `lib/types/mappers.ts` | 같은 규칙으로 `StockDailyPriceRow` / `trend-signal.ts` / 매퍼 추가 |
| 외부 데이터 | `lib/google-sheets/client.ts`(조회) + `parser.ts`(정제) 분리 | `lib/market-data/yahoo-client.ts` + `yahoo-parser.ts`로 같은 구조 |
| 수집 | `/api/cron/collect` — Vercel Cron `0 7 * * 1-5`(UTC) = **평일 16:00 KST**, `CRON_SECRET` Bearer 인증, `?dryRun=true` 지원, 배당·종목 수집은 각자 try/catch로 실패 격리 | 같은 방식으로 시세 증분 수집 블록 추가 |
| 마이그레이션 | `supabase/migrations/YYYYMMDD000000_<설명>.sql`, 같은 파일에서 RLS 활성화, 적용은 사용자 승인 후 Supabase MCP `apply_migration` | `20261208000000_create_stock_daily_prices.sql` |
| 테스트 | **테스트 도구 없음** (`typecheck`, `lint`, `build` 스크립트만) | Vitest 도입 필요 (12절 결정 D5) |
| 컴포넌트 파일명 | kebab-case 파일 + PascalCase 컴포넌트 (예: `summary-card.tsx` → `SummaryCard`) | `trend-summary-card.tsx` → `TrendSummaryCard` 등 |
| 페이지 레이아웃 | `container mx-auto flex flex-col gap-4 px-4 py-8` + `h1.text-2xl font-semibold` | 동일 |
| 손익 색 | `--profit-positive`(빨강 계열) / `--profit-negative`(파랑 계열) — **한국식 상승=빨강** | **앱 관례를 따름 (D2 확정)**: 상승·매수 계열 = 빨강, 하락·매도 계열 = 파랑 |

## 3. 아키텍처 (레이어 구분)

전역 지침의 레이어드 구조(Controller → Service → Repository, DTO)를 이 프로젝트의 기존 관례에 맞춰 대응시킨다.

| 레이어 | 이 프로젝트의 대응 | 이번 작업 파일 |
|---|---|---|
| Controller | App Router 페이지·Route Handler | `app/trend-signal/page.tsx`, `app/api/cron/collect/route.ts`(수정) |
| Service | `lib/<도메인>/` 의 조합 함수 | `lib/trend-signal/service.ts`(화면 데이터 조립), `lib/trend-signal/collect-prices.ts`(증분 수집) |
| Domain (순수 함수) | — | `lib/trend-signal/indicators.ts`, `strategy.ts`, `backtest.ts`, `label-layout.ts` |
| Repository | `lib/supabase/queries.ts`, `collect.ts` | `getStockDailyPrices()`, `getLatestTradeDates()`, `upsertStockDailyPrices()` |
| 외부 소스 | `lib/google-sheets/*` | `lib/market-data/yahoo-client.ts`, `yahoo-parser.ts` |
| DTO / 타입 | `lib/types/database.ts`, `lib/types/<도메인>.ts`, `mappers.ts` | `StockDailyPriceRow`, `lib/types/trend-signal.ts`, 매퍼 2개 |

```
[Yahoo Finance chart API]
        │  ① cron(평일 16:00 KST) — 종목별 마지막 저장일 다음 날부터만 요청
        ▼
lib/market-data/yahoo-client.ts → yahoo-parser.ts   (조회 / KST 변환·빈 종가 제거)
        │
lib/trend-signal/collect-prices.ts                  (증분 범위 계산, 오늘 미확정 행 제외)
        │  upsert (ticker, trade_date)
        ▼
lib/supabase/collect.ts: upsertStockDailyPrices()
        ▼
Supabase: stock_daily_prices                         (확정 종가 캐시)
        │
lib/supabase/queries.ts: getStockDailyPrices()       (selectAllRows 페이지네이션)
        │  + 옵션: 장중 현재가 1건 즉석 조회(저장 안 함)
        ▼
lib/trend-signal/service.ts
   ├─ indicators.ts  MA, trendUp, 개별 신호
   ├─ strategy.ts    추세 규칙 상태 머신 (+ 비교 규칙 엔진)
   └─ backtest.ts    성과 지표 + Buy&Hold
        │  TrendSignalViewData (직렬화 가능한 DTO)
        ▼
app/trend-signal/page.tsx  (서버 컴포넌트)
        ▼
components/trend-signal/trend-signal-view-container.tsx ("use client")
   ├─ trend-summary-card.tsx / trend-signal-chart.tsx
   ├─ signal-history-table.tsx / trend-rule-description.tsx
```

- 계산 로직은 **DB·네트워크·dayjs 현재 시각에 의존하지 않는 순수 함수**로 만든다. 기준값 테스트를 고정 데이터(fixture)로 돌리기 위함이다.
- 계산은 서버(service)에서 끝내고, 클라이언트에는 결과 DTO만 넘긴다 (Server → Client props는 직렬화 가능한 평문 객체만).

## 4. 데이터 설계

### 4.1 테이블 `stock_daily_prices` (신규)

마이그레이션: `supabase/migrations/20261208000000_create_stock_daily_prices.sql`

```sql
-- Task 012: "매수/매도 분석" 메뉴. 종목별 확정 일별 종가 캐시.
-- 장중 잠정 가격은 저장하지 않는다(확정 종가만).
create table public.stock_daily_prices (
  id uuid primary key default gen_random_uuid(),
  ticker text not null,            -- 종목코드 (국내 6자리 '005930', 미국 심볼 'QLD')
  market text not null check (market in ('KR', 'US')),
  trade_date date not null,        -- 거래소 현지 기준 거래일 (KR: Asia/Seoul, US: America/New_York)
  close numeric not null,          -- 수정 종가(분할 반영). KR은 원 단위 정수, US는 달러 소수 4자리
  source text not null default 'yahoo',
  collected_at timestamptz not null,
  unique (ticker, trade_date)      -- upsert 기준. 이 유니크 인덱스가 (ticker, 기간) 조회도 커버
);

-- 기존 테이블과 동일하게 anon/authenticated 접근 차단, 서버는 service_role로 우회
alter table public.stock_daily_prices enable row level security;
```

- `close` 타입은 기존 테이블 관례(`numeric`)를 따른다. 국내는 원 단위 정수, 미국은 달러 소수 4자리로 반올림해 저장한다 (D3, D10).
- 국내 코드(숫자 6자리)와 미국 심볼(영문)은 겹치지 않으므로 유니크 키는 `(ticker, trade_date)`를 유지한다.
- 적용은 기존처럼 **사용자 승인 후** Supabase MCP `apply_migration`으로 한다.
- **012-12 추가 (2026-12-10)**: `20261210000000_add_ohlcv_to_stock_daily_prices.sql`로 `open`·`high`·`low`(numeric, > 0)와 `volume`(bigint, ≥ 0) 컬럼을 nullable로 추가했다. 캔들 유형 계산용이다. Yahoo `indicators.quote`의 open/high/low/volume을 종가와 같은 소수 자리로 저장하고, 값이 없으면 null이다. 기존 2,532행은 같은 기간을 Yahoo에서 다시 받아 채웠다(종가 차이 0건).

### 4.2 타입·매퍼

- `lib/types/database.ts`: `StockDailyPriceRow { id, ticker, trade_date, close, source, collected_at }`
- `lib/types/trend-signal.ts` (앱 타입·DTO):
  - `DailyPrice { date: string; close: number; provisional?: boolean }`
  - `IndicatorPoint`, `SignalFlags`, `TrendTrade`, `BacktestResult`, `TickerAnalysis`, `TrendSignalViewData`
- `lib/types/mappers.ts`: `mapStockDailyPriceRowToDailyPrice()`, `mapDailyPriceToStockDailyPriceInsert()`

### 4.3 Repository 함수

`lib/supabase/queries.ts`
- `selectAllRows()`에 선택 인자 `filters`를 추가한다 (예: `{ in?: [column, values]; gte?: [column, value] }`). 기존 호출부는 인자를 안 넘기므로 동작이 그대로다. `any` 없이 타입을 고정한다.
- `getStockDailyPrices(tickers: string[], fromDate: string): Promise<Map<string, DailyPrice[]>>` — `(ticker, trade_date)` 오름차순
- `getLatestTradeDates(tickers: string[]): Promise<Map<string, string>>` — 종목별 `max(trade_date)`. 종목 수가 적어 종목별 `order desc limit 1` 3회로 충분

`lib/supabase/collect.ts`
- `upsertStockDailyPrices(rows): Promise<{ upserted: number }>` — `onConflict: "ticker,trade_date"`, 기존 upsert 함수와 같은 형태. 행이 0건이면 호출하지 않는다.

### 4.4 설정 `lib/trend-signal/config.ts`

> 수집에 종목 목록이 필요해 012-4 대신 012-3에서 만들었다. 시장 시계는 `lib/trend-signal/market-clock.ts`(`getMarketClock`, `getLastConfirmableDate`)로 분리해 012-6 장중 옵션에서도 재사용한다.

`src/config/` 폴더는 이 프로젝트에 없으므로 도메인 폴더 안에 둔다.

```ts
// 요구사항 2절·6절 기본값. 종목 추가·삭제는 이 배열만 고친다(화면 편집은 확장 단계).
export const trendSignalConfig = {
  // symbol = Yahoo 심볼. 국내는 '{코드}.KS', 미국은 심볼 그대로
  tickers: [
    { code: "396500", symbol: "396500.KS", name: "TIGER 반도체TOP10", kind: "ETF", market: "KR" },
    { code: "005930", symbol: "005930.KS", name: "삼성전자", kind: "주식", market: "KR" },
    { code: "000660", symbol: "000660.KS", name: "SK하이닉스", kind: "주식", market: "KR" },
    { code: "QLD", symbol: "QLD", name: "ProShares Ultra QQQ (나스닥100 2배)", kind: "ETF", market: "US" },
    { code: "USD", symbol: "USD", name: "ProShares Ultra Semiconductors (반도체 2배)", kind: "ETF", market: "US" },
    { code: "SOXL", symbol: "SOXL", name: "Direxion Daily Semiconductor Bull 3X", kind: "ETF", market: "US" },
    { code: "SOXX", symbol: "SOXX", name: "iShares Semiconductor ETF", kind: "ETF", market: "US" },
    { code: "QQQM", symbol: "QQQM", name: "Invesco NASDAQ 100 ETF", kind: "ETF", market: "US" },
    { code: "SPYM", symbol: "SPYM", name: "SPDR Portfolio S&P 500 ETF", kind: "ETF", market: "US" },
  ],
  // 시장별 시간대·정규장·통화 (확정 종가 판단, 장중 옵션, 가격 표시에 사용)
  markets: {
    // confirmAfter: 현지 오늘 종가를 확정으로 저장하는 시각 (시세 지연·정정 대비 여유, cron 16:00 KST보다 앞섬)
    KR: { timezone: "Asia/Seoul", open: "09:00", close: "15:30", confirmAfter: "15:50", currency: "KRW", priceDigits: 0 },
    US: { timezone: "America/New_York", open: "09:30", close: "16:00", confirmAfter: "16:30", currency: "USD", priceDigits: 4 },
  },
  startDate: "2026-01-01",
  warmupTradingDays: 40,
  warmupCalendarDays: 70, // 40거래일 확보용 달력 여유분(주말·휴장)
  shortMa: 5,
  longMa: 20,
  slopeLookback: 5,
  sellBuffer: 0, // 0.03 = 3%
  feeRate: 0, // 매수·매도 때마다 차감
} as const satisfies TrendSignalConfig
```

- 순수 함수는 이 상수를 직접 import하지 않고 **파라미터로 받는다** (테스트에서 값을 바꿔 넣기 위함). 기본값 주입은 service에서 한다.

### 4.5 수집 규칙 (요구사항 3절)

`lib/market-data/yahoo-client.ts`
- `fetchYahooDailyCloses(symbol, fromDate, toDate)` — `https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?period1=..&period2=..&interval=1d` 를 `fetch`로 호출 (`cache: "no-store"`, 타임아웃 `AbortSignal.timeout(10_000)`)
- `fetchYahooQuote(ticker)` — 장중 옵션용 현재가 1건
- 응답 형식이 비공식이므로 **zod 스키마로 검증**하고, 실패하면 의미 있는 에러 메시지로 throw (google-sheets client와 같은 에러 처리 방식)

`lib/market-data/yahoo-parser.ts`
- 타임스탬프 → **거래소 현지 날짜** `YYYY-MM-DD` (dayjs tz, 시장별 timezone. 응답 `meta.exchangeTimezoneName`과 config가 다르면 에러)
- 반올림: KR 정수, US 소수 4자리
- 종가가 `null`인 행 제거, 휴장일은 "데이터 없는 날"로 둠 (휴장일 달력 불필요)
- 수정주가 필드 선택(`close` / `adjclose`)은 D3 결정을 따른다

`lib/trend-signal/collect-prices.ts` — `collectTrendPrices({ now, dryRun })`
- 최초 수집: 저장 데이터가 없는 종목은 `startDate − warmupCalendarDays` 부터
- 증분 수집: 종목별 `max(trade_date)` 다음 날부터 **해당 시장의 현지 오늘**까지만 요청
- **현지 오늘 행은 그 시장의 확정 시각(`confirmAfter`) 이후일 때만 저장** — KR 15:50 KST, US 16:30 ET(서머타임 자동 반영). 마감 직후는 Yahoo 시세 지연(국내 약 20분)으로 값이 바뀔 수 있고, 증분 수집은 다음 날부터만 받아 한 번 저장된 미확정 값이 고쳐지지 않기 때문 (012-3 구현 중 추가). cron(평일 16:00 KST)은 KR 당일 종가와 US 전 거래일 종가를 받는다. 금요일 US 종가는 월요일 cron에서 증분으로 수집된다
- 휴장일이 시장마다 다르지만 "데이터 없는 날"로 처리하므로 별도 달력 불필요
- 종목별로 `Promise.allSettled` 격리 → 한 종목 실패가 다른 종목에 영향 없음
- 반환: `{ perTicker: { ticker, requestedFrom, fetched, upserted, error? }[] }`

### 4.6 cron 통합 (`app/api/cron/collect/route.ts`)

- 기존 배당·종목 수집과 같은 패턴으로 **독립 try/catch 블록** 추가. 시세 수집 실패는 `trendPriceError`로 응답에만 남기고 계좌·배당·종목 수집과 알림에는 영향을 주지 않는다.
- 현재 구조는 계좌 시트 조회가 실패하면 바깥 catch로 500을 반환하므로, 시세 수집은 **시트 조회보다 먼저 독립 실행**하거나 바깥 try 밖으로 빼서 시트 장애와 무관하게 돌게 한다. (구현 시 시트 조회 앞에 배치 권장)
- `?dryRun=true`: 종목별 요청 범위와 받은 행 수·첫/끝 행만 응답, upsert 안 함
- 응답에 `trendPrices` 결과 추가. 카카오 알림 메시지에 신호를 붙이는 것은 확장 단계(11절)

## 5. 계산 로직 설계 (순수 함수)

### 5.1 `indicators.ts` (요구사항 4·5절)

입력: `DailyPrice[]` (오름차순, 워밍업 포함), 파라미터 `{ shortMa, longMa, slopeLookback }`
출력: 날짜별 `{ date, close, ma5, ma20, trendUp, cross5up, buy5, break5, up20, break20 }`

- `MA(n)(t)`: t를 포함한 최근 n거래일 종가의 단순평균. 데이터가 n개 미만이면 `null`
- `trendUp(t)`: `MA20(t) > MA20(t − slopeLookback)`. 둘 중 하나라도 `null`이면 `false`
- 신호는 t와 t−1의 해당 MA가 모두 있을 때만 만든다.
  - `cross5up(t)`: `close(t−1) ≤ MA5(t−1) && close(t) > MA5(t)`
  - `buy5(t)`: `cross5up(t)` (돌파 당일. 2026-12-11 변경: 신호는 당일 기준으로 판단. 이전 정의는 `cross5up(t−1)` = 돌파 다음 거래일)
  - `break5(t)`: `close(t−1) ≥ MA5(t−1) && close(t) < MA5(t)`
  - `up20(t)`: `close(t−1) ≤ MA20(t−1) && close(t) > MA20(t)`
  - `break20(t)`: `close(t−1) ≥ MA20(t−1) && close(t) < MA20(t)`
- 워밍업 제거는 **계산이 끝난 뒤** `startDate` 이후로 자른다 (`sliceDisplayRange()`).
  - ⚠️ 표시 첫날의 돌파·이탈 신호는 워밍업 마지막 날 값에 의존하므로 자르기 전에 전 구간에서 계산한다.
- MA는 부동소수 그대로 비교하고, 표시할 때만 반올림한다.

### 5.2 `strategy.ts` — 추세 규칙 상태 머신 (요구사항 6절)

신호 판단과 체결을 분리한 공용 엔진: `runSignalStrategy(points, { shouldBuy, shouldSell }, { feeRate })`

- 상태: `pos ∈ {0(관망), 1(보유)}`, 표시 기간 첫날에는 관망
- 표시 기간의 각 거래일 t마다 순서대로 처리:
  1. **전날 예약 실행**: 매수 예약이고 관망이면 → 보유, `entry = close(t) × (1 + fee)`. 매도 예약이고 보유이면 → 관망, `realized *= close(t) × (1 − fee) / entry`. 예약은 실행 여부와 관계없이 지운다.
  2. **조건 판단** (오늘 종가)
     - 추세 매수: `trendUp(t) && close(t) > MA5(t) && MA5(t) > MA20(t)`
     - 추세 매도: `close(t) < MA20(t) × (1 − sellBuffer)`
     - 같은 날 둘 다 참이면 매수 우선
  3. **신호 기록·예약**: 관망 중 매수 조건 → `trendBuy(t)` + 다음 날 매수 예약. 보유 중 매도 조건 → `trendSell(t)` + 다음 날 매도 예약
  4. **평가금액**: `equity(t) = realized × (pos=1 ? close(t)/entry : 1)`
- 마지막 거래일 신호는 `pendingNextDay: true` ("다음 거래일 매매 예정")
- 기간 끝 보유 중이면 마지막 종가로 평가 (equity 공식이 처리)
- 추세 규칙 = `trendRule(params)`이 위 엔진에 매수·매도 조건 함수를 넣은 것. 비교 규칙(012-9)도 같은 엔진에 조건만 바꿔 넣는다.
- ✅ 해석 확정 (012-1 실측): 첫 거래일에는 전날 예약이 없다 (워밍업 마지막 날 신호는 예약하지 않음). 이 해석으로 3종목 백테스트 기준값이 모두 일치했다.

### 5.3 `backtest.ts` (요구사항 7절)

| 지표 | 계산 |
|---|---|
| 누적 수익률 | `equity(마지막 날) − 1` |
| 매매 횟수 | 청산된 거래 수 + (보유 중이면 1) |
| 승률 | 수익 거래 / 전체 거래 (보유 중 거래는 마지막 종가 평가로 포함) |
| MDD | `min(equity(t) / max(equity(≤t)) − 1)` |
| 보유 비중 | 보유 거래일 / 전체 거래일 |
| 비교 기준 (Buy&Hold) | 시작일 **직전** 종가(워밍업 마지막 날)에 사서 끝까지 보유한 수익률과 MDD |

### 5.4 `label-layout.ts` — 추세 신호 라벨 배치

`layoutSignalLabels(signals: { x: number }[], { labelWidth, maxRows: 2 })` → 각 신호에 `row: 0 | 1 | null`(null = 점선만)
- 같은 줄에서 앞 라벨과 x 간격이 `labelWidth`보다 좁으면 2번째 줄, 2줄 모두 겹치면 `null`
- x는 차트 실제 픽셀 폭으로 계산해야 하므로, 차트 컴포넌트에서 컨테이너 폭(ResizeObserver)을 받아 호출

## 6. 화면 설계 (요구사항 8절)

### 6.0 라우트·메뉴·데이터 흐름

- **시장 탭**: 기존 shadcn `Tabs`(투자 수익 화면과 같은 패턴)로 "국내"(3종목) / "미국"(6종목)을 나눈다. 각 탭 안은 요약 카드 → 차트 → 신호 표 순서, 설명 영역은 탭 아래 공통 (D11)

- 경로 `/trend-signal`, 메뉴명 **"매수/매도 분석"** — `components/navigation/main-nav.tsx`의 `navItems`에서 **"현재 실적" 바로 다음**("투자 수익" 앞)에 추가 (D7 확정)
- 페이지 제목(`h1`)도 "매수/매도 분석"
- `page.tsx`(서버): `searchParams`(Promise)에서 `intraday` 읽기 → `getTrendSignalViewData({ includeIntraday, now })` 호출 → `TrendSignalViewContainer`에 DTO 전달
- 데이터가 하나도 없으면(수집 전) 안내 문구 표시. 종목 일부만 실패하면 해당 카드에만 오류 표시
- 레이아웃은 기존 페이지와 동일: `container mx-auto flex flex-col gap-4 px-4 py-8` + `h1`

> ✅ 012-4 구현: 화면 데이터 조립은 `lib/trend-signal/view-model.ts`(순수 함수, `buildTickerView`·`groupByMarket`·`deriveTrendState`)로 분리하고 `service.ts`는 DB 조회만 담당. 표시 라벨은 `lib/trend-signal/labels.ts`(클라이언트 공용).

### 6.1 요약 카드 `TrendSummaryCard` (`trend-summary-card.tsx`)
- 그리드: `grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3` (미국 6종목 대응)
- 가격 표시: `formatPrice(value, currency)` 신설 (`lib/format/round.ts`) — KRW `26,075원`, USD `$70.08`(표시는 소수 2자리)
- 최근 종가와 전일 대비 등락률 (상승 빨강 `text-profit-positive`, 하락 파랑 `text-profit-negative` — D2)
- MA5·MA20 값과 "종가가 위/아래" `Badge`
- 최근 개별 신호와 날짜
- 추세 규칙 상태: `보유 중 (매수 YYYY-MM-DD)` / `관망 (매도 YYYY-MM-DD)` / 오늘 신호면 `다음 거래일 매수·매도`
- 추세 규칙 누적 수익률 + Buy&Hold 수익률 (`TableRowProfitCell` 재사용 또는 같은 규칙)
- **캔들 유형 (012-12)**: 마지막 거래일의 캔들 유형(도지/장대양봉/장대음봉/양봉/음봉/판정제외). 장중 잠정 행은 Yahoo 당일 봉의 시가·고가·저가로 계산

### 6.2 종목별 차트 `TrendSignalChart` (`trend-signal-chart.tsx`, 종목당 1개 세로 나열)

> ✅ 012-5 구현: X축은 거래일 순번(numeric)과 월 첫 거래일 눈금. 마커(▲▼●)는 Scatter가 별도 data를 쓰면 툴팁 인덱스가 어긋나므로 차트 행에 `markerUp20/markerBreak20/markerBuy5`(종가 또는 null) 필드로 넣어 모든 시리즈가 한 data를 공유. 배치 계산은 `lib/trend-signal/chart-utils.ts`.

`DashboardChartContainer` + recharts `ComposedChart`:
- 선: 종가(실선), MA5(`strokeDasharray` 점선), MA20(실선). 색은 `ChartConfig`에 `var(--chart-N)` 지정
- 배경: trendUp 연속 구간을 `ReferenceArea`로 연하게 칠함 — 색은 `--trend-up-area`(상승 계열 빨강의 저채도·저투명도) (연속 구간 병합 유틸 `mergeTrendRanges()`는 순수 함수)
- 마커: `Scatter` + 커스텀 `shape` (색 규칙 D2: 상승·매수 = 빨강, 하락·매도 = 파랑)
  - 20일선 돌파 ▲ `--signal-buy`(빨강, 종가 아래), 20일선 이탈 ▼ `--signal-sell`(파랑, 종가 위)
  - 5일선 매수 ● MA5 색(종가 아래, 같은 날 20일선 돌파가 있으면 그 밑으로 오프셋)
- 추세 신호: `ReferenceLine` 세로 점선 + 상단 "매수"(빨강)/"매도"(파랑) 라벨, 줄 배치는 `layoutSignalLabels()`
- 툴팁: 기존 `ChartTooltip` + 커스텀 content (날짜, 종가, MA5, MA20, 추세 상태, 보유 여부, 캔들 유형(012-12), 그날의 신호)
- Y축: 종목별 자동 범위(`domain={["auto","auto"]}`) + 천 단위 콤마, `width={80}`(기존 Y축 잘림 수정 관례)
- **가로 스크롤 없이 컨테이너 폭에 맞춤** (기존 차트는 `data.length × 80px` 가로 스크롤 방식이지만, 이 차트는 약 230거래일이라 스크롤하면 추세가 안 보임). X축 눈금은 월 단위로 줄임. 높이: 모바일 `h-64`, 데스크톱 `h-80`

### 6.3 신호 발생 내역 표 `SignalHistoryTable` (`signal-history-table.tsx`)
- shadcn `Table`, `w-full overflow-x-auto` 래퍼 (기존 테이블 패턴)
- 컬럼: 날짜, 종목, 신호, 판단(012-11), 캔들(012-12), 종가, MA5, MA20 — 최신순
- 같은 날·같은 종목의 신호 여러 개는 `" · "`로 이어 붙임
- 표시 신호: 5일선 매수, 5일선 이탈, 20일선 돌파, 20일선 이탈, 추세 매수, 추세 매도 (`cross5up`은 표시 안 함)
- 종목 필터가 필요하면 기존 `*-multi-select` 패턴 재사용 (선택 사항)

### 6.4 설명 영역 `TrendRuleDescription` (`trend-rule-description.tsx`)
- 규칙 정의(지표·신호·상태 머신 요약), 현재 파라미터 값(config에서 받아 표시)
- 장중 가격 포함 여부
- "투자 판단 참고용이며 투자 권유가 아닙니다" 문구

### 6.5 공통 요구
- **약 400px 폭**: 카드 1열, 차트 높이 축소, 라벨 겹침 처리, 표 가로 스크롤
- **다크모드 (D4 확정: OS 설정 연동, 신규 의존성 없음)**: `globals.css`에 `.dark` 변수와 `@custom-variant dark (&:is(.dark *))`는 이미 있으므로 `.dark` 클래스 체계를 유지한다.
  - ✅ 012-7 구현: `layout.tsx` `<head>` 인라인 스크립트 + `<html suppressHydrationWarning>`, `globals.css`에 `color-scheme` 추가. 신호 색·배경 다크 값은 012-5 값 그대로 사용(대비 문제 없음)
  - `layout.tsx`의 `<head>`에 짧은 인라인 스크립트: `matchMedia("(prefers-color-scheme: dark)")` 결과로 `<html>`에 `.dark`를 붙이고, `change` 이벤트로 OS 설정 변경을 따라감 (첫 페인트 전 실행 → 깜빡임 방지)
  - `<html>`에 `suppressHydrationWarning` 추가 (서버 렌더 결과와 클래스가 달라지므로)
  - 클래스 방식을 유지하는 이유: shadcn `chart.tsx`의 `THEMES = { dark: ".dark" }`와 기존 `dark:` 유틸리티가 그대로 동작
  - 헤더 토글은 만들지 않음. 전 화면에 적용되므로 기존 6개 화면도 다크에서 점검
  - 신호 색은 CSS 변수(`--signal-buy`, `--signal-sell`, `--trend-up-area`)로 `:root`/`.dark` 쌍을 정의하고 대비 확인. `--signal-buy/sell`은 `--profit-positive/negative`와 같은 색상 계열
- **장중 가격 포함 옵션**: 화면 상단 토글 → URL `?intraday=1`로 서버 재조회(`router.replace`). 켜면 Yahoo 현재가 1건을 오늘 행으로 붙여 계산(`provisional: true`, 저장 안 함). 오늘 행과 그로 인한 신호·카드에 "잠정" 배지. **시장별로 판단**: 현재 탭 시장의 정규장 시간(KR 09:00~15:30 KST, US 09:30~16:00 ET = 한국 시간 밤)이 아니면 토글 비활성. 현재가 조회 실패 시 확정 데이터만으로 계산하고 안내 표시
  - ✅ 012-6 구현: 스위치는 탭마다 기준일 옆에 두고 URL은 공통. 잠정 행 병합은 `lib/trend-signal/intraday.ts`(`appendIntradayPrice`), 시장 상태는 `MarketView.intraday`. Yahoo 현재가 타임아웃 10초(클라이언트), 종목별 병렬 조회(`Promise.allSettled`)

## 7. 대안: Python 독립 도구 (참고)

요구사항 권장 구성(Python + Streamlit, `config.yaml`, CSV 캐시)으로 갈 경우의 장단점:
- 장점: pykrx로 KRX 공식 수정주가 사용, Plotly로 마커·배경 칠하기가 쉬움
- 단점: 기존 웹 서비스·cron·알림과 분리, 로컬에서 따로 실행 (Windows 스케줄러)

→ 이 계획은 Next.js 통합을 기준으로 한다 (D1에서 최종 확정). 4~5절 지표·전략 설계는 언어와 무관하게 동일하다.

## 8. 검증 계획 (요구사항 10절)

### 8.1 테스트 환경 (D5 승인 후)
- ✅ (012-2 완료) devDependency `vitest@^4.1.12` — Vitest 5는 `@types/node` 22 이상을 요구해 기존 `@types/node@^20`과 충돌하므로 4.x 사용. `vite-tsconfig-paths`는 쓰지 않고 `resolve.alias`로 `@/` 지정(한글 경로 대응 `fileURLToPath`)
- `vitest.config.mts` (node 환경, `src/**/*.test.ts`. `.ts`로 두면 Vite가 CommonJS 경고를 내서 `.mts`), `package.json`에 `"test": "vitest run"`
- 테스트 대상은 순수 함수만 (React 컴포넌트 테스트는 이번 범위 밖)
- 테스트 파일: `src/lib/trend-signal/__tests__/*.test.ts`, fixture: `src/lib/trend-signal/__fixtures__/prices-20261208.json`(국내 기준값), `prices-us-20261207.json`(미국 회귀용)

### 8.2 기준값 fixture
- ✅ (012-1 완료) 2025-09-01 ~ 2026-12-07 확정 종가(Yahoo `close`) + 12/8 장중 가격을 `prices-20261208.json`에 고정 저장. 워밍업 80~81거래일 포함 (수집 스크립트는 scratchpad에서만 사용, 리포지토리에 보관 안 함 — Task 011 관례)
- ⚠️ 2026-12-05는 토요일이므로 12/7(월) 종가가 반드시 포함돼야 기준값과 맞는다
- 12/8 값은 요구사항 표의 **장중 가격을 그대로** 마지막 행으로 넣는다 (TIGER 26,075 / 삼성전자 183,800 / SK하이닉스 1,236,000)
- ✅ 미국 6종목 fixture `prices-us-20261207.json`: 2025-09-02 ~ 2026-12-07(ET) 확정 종가, 종목별 319행(워밍업 85거래일), 소수 4자리. 요구사항에 기준값이 없으므로 **012-1 시점 계산 결과를 회귀 기준**으로 쓴다 (아래 표)
- 분할 확인: QLD·USD 2025-11-20 2:1, SOXX 2026-11-05 3:1 — Yahoo `close`가 분할을 소급 반영해 연속됨을 확인 (SOXX 분할일 −12.1%는 SOXL −38.7%·USD −23.0%와 같은 날 실제 하락)

### 8.3 단위 테스트

| 테스트 | 기대값 |
|---|---|
| 12/8 MA5·MA20 | TIGER 27,057 / 25,850, 삼성전자 190,920 / 190,465, SK하이닉스 1,270,200 / 1,184,450 (원 단위 반올림 비교) |
| 신호 횟수 (5일선 매수 / 20일선 돌파 / 20일선 이탈) | TIGER 31/11/11, 삼성전자 28/13/14, SK하이닉스 31/14/14 (2026-12-11 당일 기준 변경 후에도 횟수 같음, 날짜만 하루 앞당겨짐) |
| 추세 백테스트 (수수료 0, buffer 0) | TIGER +57.3% / MDD −31.1% / 관망 / 매도 2026-10-12, 삼성전자 +64.6% / −27.9% / 관망 / 매도 2026-10-08, SK하이닉스 +200.5% / −27.2% / 관망 / 매도 2026-10-06 (소수 1자리 반올림 비교) |
| 경계값 | MA 계산 불가 구간 신호 없음, 매수·매도 동시 성립 시 매수 우선, 마지막 날 신호 = 다음 거래일 예정, 워밍업 구간이 결과에 없음 |
| 미국 회귀 (2026-12-07 기준, 신호 5일선매수/20돌파/20이탈, 추세수익/MDD, 상태·마지막 신호) | QLD 29/18/18, +9.2%/−20.4%, 관망·매도 10-14 · USD 30/13/13, −1.8%/−36.4%, 관망·매도 10-12 · SOXL 27/14/14, +95.0%/−53.5%, 관망·매도 10-09 · SOXX 31/13/13, +38.3%/−21.7%, 관망·매도 10-12 · QQQM 29/17/17, +3.9%/−11.0%, 관망·매도 10-14 · SPYM 32/19/19, −0.0%/−6.7%, 관망·매도 10-14 |
| 수집 | Yahoo 응답 파싱(시장별 현지 날짜 변환, null 종가 제거, 반올림), 증분 범위 계산, 시장별 마감 전 오늘 행 제외(KR 15:30 KST, US 16:00 ET·서머타임 경계 포함) |
| 라벨 배치 | 겹침 → 2줄 → 점선만 단계 전환 |

### 8.4 통합 검증
- `?dryRun=true`로 cron 호출 → 요청 범위 확인 → 실제 실행으로 `stock_daily_prices` 적재 → 재실행 시 증분만 요청되는지 확인
- 기존 응답(계좌·배당·종목 수집, 알림)이 그대로인지 확인
- claude-in-chrome으로 `/trend-signal` 확인: 400px 폭, 다크모드, 툴팁, 장중 토글
- `npm run typecheck` / `lint` / `test` / `build` 통과

## 9. 위험 요소

| # | 위험 | 대응 |
|---|---|---|
| R1 | ~~수정주가 정의 차이~~ — **해소**: `close` 채택 (D3) | — |
| R2 | Yahoo chart API는 비공식이라 차단·형식 변경 가능. **사전 호출 무응답의 원인은 회사 네트워크의 SSL 검사(자체 서명 인증서)** — Git Bash curl·Node 기본 fetch는 `SELF_SIGNED_CERT_IN_CHAIN`로 실패, PowerShell과 `node --use-system-ca`는 성공 (012-1 확인) | 로컬 개발 서버는 `NODE_OPTIONS=--use-system-ca`로 실행(Node 24, Windows 인증서 저장소 사용). Vercel은 해당 없음, 012-8에서 확인. zod 검증 + `PriceSource` 인터페이스로 소스 교체 대비 |
| R3 | 기준값 백테스트가 상태 머신 해석(첫날 예약, 수수료 시점)에 민감 | 5.2절 해석으로 먼저 구현, 불일치 시 해석 조정 |
| R4 | 다크모드 전역 도입 시 기존 6개 화면 차트·손익 색 대비에 영향 | D4 결정, 별도 하위 작업으로 분리하고 기존 화면도 함께 점검 |
| R5 | recharts 마커·라벨 겹침 처리 공수 | 라벨 배치를 순수 함수로 분리해 테스트로 고정 |
| R6 | 장중 옵션 사용 시 페이지 요청마다 Yahoo 호출 → 응답 지연·실패 | 기본은 꺼짐, 타임아웃 10초, 실패 시 확정 데이터로 폴백 |
| R7 | cron 함수 실행 시간 증가 (시트 3종 + 알림 + 시세 3종) | 종목별 병렬 호출, 최초 백필 외에는 하루 1행씩이라 영향 작음 |

## 10. 작업 분해 (구현 순서)

| # | 하위 작업 | 산출물 | 의존 |
|---|---|---|---|
| 012-1 | 데이터 소스 확인 및 fixture 확보 (R1·R2 해소, D3 확정) | fixture JSON, 수정주가 방식 결정 | — |
| 012-2 | Vitest 도입 + `lib/types/trend-signal.ts` + indicators/strategy/backtest/label-layout 순수 함수 + 기준값 테스트 통과 | `lib/trend-signal/*`, 테스트 | 012-1 |
| 012-3 | 마이그레이션(사용자 승인 후 적용) + Row 타입·매퍼 + `selectAllRows` 필터 확장 + Repository 함수 + Yahoo client/parser + `collect-prices.ts` + cron 통합 | 마이그레이션, `lib/market-data/*`, `queries.ts`·`collect.ts`·`route.ts` 수정 | 012-1 |
| 012-4 | `config.ts` + `service.ts` + `/trend-signal` 페이지 + 메뉴 + 요약 카드·신호 표·설명 영역 | 페이지, 컴포넌트 | 012-2, 012-3 |
| 012-5 | 종목별 차트 (배경, 마커, 추세 라벨 겹침, 툴팁) + 신호 색 CSS 변수 | `trend-signal-chart.tsx` | 012-4 |
| 012-6 | 장중 가격 포함 옵션 (`?intraday=1`, 잠정 표시) | 토글, `fetchYahooQuote` | 012-4 |
| 012-7 | 다크모드 (OS 설정 연동 인라인 스크립트) + 400px 반응형 점검 + 기존 화면 다크 점검 | `layout.tsx` 수정 | 012-5 |
| 012-8 | 통합 검증 (dry-run, 브라우저, build) + 문서 갱신 (ROADMAP, TASK-012) | 검증 기록 | 전체 |
| 012-9 (선택) | 비교 규칙 백테스트 (5일선, 20일선, 골든/데드크로스) 표시 | 조건 함수 3종 + 비교 표 | 012-2 |
| 012-10 ✅ | 매수/매도 분석 카카오톡 알림 (12-08 추가 요청): cron 수집 후 국내·미국 요약 2건 전송 | `lib/notify/trend-signal-message.ts`, `trend-signal-notify.ts`, `route.ts` 수정 | 012-8 |
| 012-11 ✅ | 조회 조건(종목명, 연월 ~ 연월)과 신호 내역 판단 열(매수/관망/매도) (12-09 추가 요청) | `lib/trend-signal/filter.ts`, `trend-signal-filter-bar.tsx` | 012-4 |
| 012-12 ✅ | OHLCV 수집과 캔들 유형 표시 (12-10, 차트·캔들 지침 2-1): 요약 카드·신호 내역·차트 툴팁 | 마이그레이션, `lib/trend-signal/candles.ts`, `candle-label.tsx` | 012-3 |
| 012-13 (후속) | 차트·캔들 지침 나머지: MA60·배열·거래량, 캔들 패턴 6종·확인·등급, 지지·저항, E안+캔들 규칙, 카카오 형식 | `indicators`, `candles`, `levels`, `strategy` | 012-12 |

- shrimp-task-manager에 등록할 때는 `split_tasks`를 append 모드로 사용하고, 등록 직후 `docs/tasks/TASK-012.md`를 생성한다. 하위 작업 완료마다 `ROADMAP.md`와 `TASK-012.md`를 갱신한다.

### 확장 후보 (요구사항 11절, 기본 기능 완료 후)
- 화면에서 종목 추가·삭제 → 설정을 DB 테이블(`trend_signal_tickers`)로 이전
- 60일선 필터, sell_buffer 3% 등 파라미터 비교 화면
- ~~추세 신호 발생 시 카카오톡 알림~~ → 012-10으로 진행 (매일 요약 전송)
- 여러 종목에 나눠 투자했을 때의 포트폴리오 성과

## 11. 수락 기준

- [x] 요구사항 10절 기준값(12/8 MA, 신호 횟수, 백테스트 결과)이 단위 테스트로 모두 일치
- [x] 워밍업 구간이 화면과 백테스트에 나타나지 않음
- [x] cron 재실행 시 마지막 저장일 이후만 수집 (증분 캐시), dry-run은 저장하지 않음
- [x] 시세 수집 실패가 기존 계좌·배당·종목 수집과 알림에 영향 없음
- [x] 장중 실행 시 기본은 오늘 값 제외, 옵션을 켜면 잠정 표시
- [x] 화면 4개 영역(요약 카드, 차트, 신호 표, 설명)이 요구사항 8절대로 표시
- [x] 400px 폭과 다크모드에서 읽힘
- [x] `any` 타입 없음, 신규 컴포넌트는 기존 파일명·레이아웃 관례를 따름
- [x] typecheck / lint / test / build 통과

> ✅ 012-8(2026-12-08) 전 항목 확인. 장중 켠 상태는 단위 테스트로 확인했고, 실제 장중 화면과 Vercel→Yahoo 접속은 배포 후 확인 필요.

## 12. 결정 사항 (2026-12-08 확정)

| # | 결정할 내용 | 확정 |
|---|---|---|
| D1 | 구현 방식 | 기존 Next.js 앱에 메뉴 통합 |
| D2 | 상승/하락 색 규칙 | **앱 관례 (상승·매수 = 빨강, 하락·매도 = 파랑)**. 요구사항의 초록/빨강 표기는 이 규칙으로 바꿔 적용 (등락률, 20일선 돌파/이탈 마커, 추세 매수/매도 라벨, trendUp 배경 모두) |
| D3 | 수정주가 기준과 저장 형식 | **Yahoo `close`(분할만 반영) 채택, 원 단위 정수** (012-1 실측: 12/8 MA·신호 횟수·백테스트 전 항목 일치. `adjclose`는 삼성전자 신호 횟수 14/15, 수익률 +67.7% 등으로 불일치). DB 컬럼은 `numeric` 유지 |
| D4 | 다크모드 방식 | **OS 설정(`prefers-color-scheme`) 연동, 신규 의존성 없음**, 헤더 토글 없음 |
| D5 | 테스트 도구 | Vitest 4.1.x devDependency 추가 (`@types/node@20` 호환, 경로 별칭은 config의 alias로 처리) |
| D6 | 장중 옵션 토글 UI | shadcn `switch`(base-ui) 추가 (권장안) |
| D7 | 메뉴 위치·이름 | **"매수/매도 분석", "현재 실적" 바로 다음**. 라우트는 `/trend-signal` |
| D8 | 비교 규칙(012-9) | 엔진은 012-2에서 공용으로 만들고, 화면 표시는 선택 작업(012-9)으로 등록 |
| D9 | 장중 데이터 정책 | 현지 오늘 행은 시장 마감(KR 15:30 KST, US 16:00 ET) 이후 확정 종가만 저장, 장중 가격은 저장 안 함 |
| D10 | 미국 종목 추가 (2026-12-08) | **QLD, USD, SOXL, SOXX, QQQM, SPYM** 6종목 추가 (요청의 `SOX`→SOXL, `QQM`→QQQM으로 확정, SOXX는 추가 요청). 가격은 Yahoo `close`, 거래소 현지 날짜, 소수 4자리 저장. 기준값은 없고 012-1 계산 결과를 회귀 기준으로 사용 |
| D11 | 화면 구성 (9종목) | 국내/미국 시장 탭 (기존 `Tabs` 패턴) — 사용자 이의 시 변경 |
| D13 | 차트·캔들 지침 반영 범위 (2026-12-10) | 사용자 선택으로 **캔들 유형 표시(지침 2-1)와 OHLCV 수집만** 012-12로 진행. 패턴·지지저항·E안+캔들·카카오 형식은 012-13 후속 과제. 판단 열은 기존 추세 규칙 그대로. OHLCV 컬럼 추가와 전체 재수집은 사용자 승인(12-10) |
| D12 | 카카오톡 알림 (012-10) | 평일 cron(16:00 KST) 후 **매일** 국내·미국 요약 2건 전송(카카오 텍스트 200자 제한). 신호가 있는 날만 보내는 방식은 이의 시 변경. 국내는 당일 확정 종가, 미국은 전날(미국 날짜) 종가 기준 |
