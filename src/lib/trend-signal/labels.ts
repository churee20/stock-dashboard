import type {
  CandlePatternName,
  CandleType,
  MaArrangement,
  MarketCode,
  PatternGrade,
  PatternStatus,
  SignalKind,
  SignalReason,
  StrategyRuleKind,
  TradeSide,
} from "@/lib/types/trend-signal"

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

/** 매매 규칙 이름 */
export const RULE_LABELS: Record<StrategyRuleKind, string> = {
  ePlanCandle: "E안+캔들",
  trend: "추세 규칙",
}

/** 이평 배열 (차트·캔들 지침 2-2) */
export const ARRANGEMENT_LABELS: Record<MaArrangement, string> = {
  bullish: "정배열",
  bearish: "역배열",
  mixed: "혼조",
  unknown: "확인불가",
}

/** 캔들 패턴 (차트·캔들 지침 3-1) */
export const PATTERN_LABELS: Record<CandlePatternName, string> = {
  morningStar: "샛별",
  eveningStar: "석별",
  bullishEngulfing: "상승장악",
  bearishEngulfing: "하락장악",
  hammer: "망치",
  shootingStar: "유성",
}

export const PATTERN_STATUS_LABELS: Record<PatternStatus, string> = {
  confirmed: "확인",
  invalid: "무효",
  unconfirmed: "미확인",
  pending: "확인 대기",
}

export const GRADE_LABELS: Record<PatternGrade, string> = {
  strong: "강",
  medium: "중",
  weak: "약",
}

export const SIDE_LABELS: Record<TradeSide, string> = {
  buy: "매수",
  sell: "매도",
}

/** 신호 사유: 이평 / 20일선 이탈 / 캔들:패턴명 (지침 4장 표기) */
export function signalReasonLabel(reason: SignalReason): string {
  switch (reason.kind) {
    case "ma":
      return "이평"
    case "ma20Break":
      return "20일선 이탈"
    case "candle":
      return `캔들:${PATTERN_LABELS[reason.pattern]}`
  }
}

/**
 * 신호 라벨. 매매 규칙 신호(trendBuy/trendSell)는 규칙에 따라 이름이 다르다.
 * 추세 규칙 → "추세 매수", E안+캔들 → "매수(이평)"처럼 사유를 붙인다.
 */
export function signalLabel(kind: SignalKind, rule: StrategyRuleKind, reason?: SignalReason): string {
  if (rule === "ePlanCandle" && (kind === "trendBuy" || kind === "trendSell")) {
    const side = kind === "trendBuy" ? "매수" : "매도"
    return reason ? `${side}(${signalReasonLabel(reason)})` : side
  }
  return SIGNAL_LABELS[kind]
}
