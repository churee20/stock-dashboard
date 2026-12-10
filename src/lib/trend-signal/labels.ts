import type { CandleType, MarketCode, SignalKind } from "@/lib/types/trend-signal"

// 화면 표시용 라벨. 클라이언트 컴포넌트에서도 쓰므로 계산 코드와 분리해 둔다.
export const SIGNAL_LABELS: Record<SignalKind, string> = {
  buy5: "5일선 매수",
  break5: "5일선 이탈",
  up20: "20일선 돌파",
  break20: "20일선 이탈",
  trendBuy: "추세 매수",
  trendSell: "추세 매도",
}

/** 캔들 유형 라벨 (차트·캔들 지침 2-1) */
export const CANDLE_LABELS: Record<CandleType, string> = {
  doji: "도지",
  longBull: "장대양봉",
  longBear: "장대음봉",
  bull: "양봉",
  bear: "음봉",
  excluded: "판정제외",
}

export const MARKET_LABELS: Record<MarketCode, string> = {
  KR: "국내",
  US: "미국",
}
