import type { TrendSignalConfig } from "@/lib/types/trend-signal"

// 요구사항 2절·6절 기본값 + 미국 종목(2026-12-08 범위 확장).
// 종목 추가·삭제는 tickers 배열만 고친다(화면에서 편집하는 기능은 확장 단계).
export const trendSignalConfig: TrendSignalConfig = {
  tickers: [
    { code: "396500", symbol: "396500.KS", name: "TIGER 반도체TOP10", shortName: "TIGER반도체", kind: "ETF", market: "KR" },
    { code: "005930", symbol: "005930.KS", name: "삼성전자", shortName: "삼성전자", kind: "주식", market: "KR" },
    { code: "000660", symbol: "000660.KS", name: "SK하이닉스", shortName: "SK하이닉스", kind: "주식", market: "KR" },
    { code: "QLD", symbol: "QLD", name: "ProShares Ultra QQQ (나스닥100 2배)", kind: "ETF", market: "US" },
    { code: "USD", symbol: "USD", name: "ProShares Ultra Semiconductors (반도체 2배)", kind: "ETF", market: "US" },
    { code: "SOXL", symbol: "SOXL", name: "Direxion Daily Semiconductor Bull 3X", kind: "ETF", market: "US" },
    { code: "SOXX", symbol: "SOXX", name: "iShares Semiconductor ETF", kind: "ETF", market: "US" },
    { code: "QQQM", symbol: "QQQM", name: "Invesco NASDAQ 100 ETF", kind: "ETF", market: "US" },
    { code: "SPYM", symbol: "SPYM", name: "SPDR Portfolio S&P 500 ETF", kind: "ETF", market: "US" },
  ],
  markets: {
    // confirmAfter: cron(평일 16:00 KST)보다 앞서도록 국내 15:50, 미국 16:30 ET로 둔다
    KR: { timezone: "Asia/Seoul", open: "09:00", close: "15:30", confirmAfter: "15:50", currency: "KRW", priceDigits: 0 },
    US: { timezone: "America/New_York", open: "09:30", close: "16:00", confirmAfter: "16:30", currency: "USD", priceDigits: 4 },
  },
  startDate: "2026-01-01",
  // 워밍업 달력 일수. 지지·저항(120거래일 + 스윙 5일)과 MA60을 표시 첫날부터 계산하도록
  // 약 130거래일을 확보한다 (2026-12-10 70일 → 200일, 2025-06-16부터 시세 보충)
  warmupCalendarDays: 200,
  // 매수/매도 분석 화면 기본 규칙 (?rule=trend로 추세 규칙 전환)
  defaultRule: "ePlanCandle",
  // 카카오톡: TIGER 반도체TOP10 상세 1통(지침 5장, E안+캔들) + 미국 시장 요약 1통(기존 형식, 추세 규칙)
  notify: {
    detailTickers: [{ code: "396500", name: "TIGER반도체TOP10" }],
    summaryMarkets: ["US"],
  },
  shortMa: 5,
  longMa: 20,
  slopeLookback: 5,
  sellBuffer: 0, // 0.03 = 3%
  feeRate: 0, // 매수·매도 때마다 차감
}
