import type { MarketCode, SignalKind } from "@/lib/types/trend-signal"

// 화면 표시용 라벨. 클라이언트 컴포넌트에서도 쓰므로 계산 코드와 분리해 둔다.
export const SIGNAL_LABELS: Record<SignalKind, string> = {
  buy5: "5일선 매수",
  break5: "5일선 이탈",
  up20: "20일선 돌파",
  break20: "20일선 이탈",
  trendBuy: "추세 매수",
  trendSell: "추세 매도",
}

export const MARKET_LABELS: Record<MarketCode, string> = {
  KR: "국내",
  US: "미국",
}
