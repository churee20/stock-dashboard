// "매수/매도 분석"(Task 012) 계산·화면에서 쓰는 애플리케이션 타입입니다(camelCase).
// DB Row 타입은 src/lib/types/database.ts, 변환은 src/lib/types/mappers.ts를 참고하세요.

export type MarketCode = "KR" | "US"

/** 시장별 시간대·정규장·통화 설정 */
export interface MarketConfig {
  /** IANA 시간대 (Yahoo meta.exchangeTimezoneName과 같아야 함) */
  timezone: string
  /** 정규장 시작 HH:mm (현지) */
  open: string
  /** 정규장 마감 HH:mm (현지). 장중 가격 옵션의 장중 판단에 쓴다 */
  close: string
  /**
   * 현지 오늘 종가를 확정으로 저장해도 되는 시각 HH:mm (현지).
   * 시세 제공 지연(국내 약 20분)과 종가 정정을 고려해 마감보다 여유를 둔다.
   * 증분 수집은 다음 날부터만 받으므로 미확정 값이 한 번 저장되면 고쳐지지 않기 때문이다.
   */
  confirmAfter: string
  currency: "KRW" | "USD"
  /** 저장·계산에 쓰는 가격 소수 자리 (KRW 0, USD 4) */
  priceDigits: number
}

/** 분석 대상 종목 설정 */
export interface TrendTickerConfig {
  /** 화면·DB에 쓰는 종목코드 (국내 6자리, 미국 심볼) */
  code: string
  /** Yahoo 심볼 (국내 '{코드}.KS', 미국 심볼 그대로) */
  symbol: string
  name: string
  /** 카카오톡 알림 등 좁은 곳에 쓰는 짧은 이름. 없으면 code를 쓴다 */
  shortName?: string
  kind: "ETF" | "주식"
  market: MarketCode
}

/** "매수/매도 분석" 전체 설정 */
export interface TrendSignalConfig extends TrendSignalParams {
  tickers: readonly TrendTickerConfig[]
  markets: Record<MarketCode, MarketConfig>
  /** 표시·백테스트 시작일 */
  startDate: string
  /** 시작일보다 앞서 받는 달력 일수 (워밍업: MA60·지지저항 계산용 약 130거래일) */
  warmupCalendarDays: number
  /** 화면 기본 매매 규칙 (012-13 사용자 결정: E안+캔들) */
  defaultRule: StrategyRuleKind
  notify: TrendNotifyConfig
}

/**
 * 카카오톡 알림 구성 (012-13d 사용자 결정: TIGER 상세 1통 + 미국 시장 요약 1통)
 * - detailTickers: 종목마다 지침 5장 형식(E안+캔들) 1통. name은 메시지 머리글 이름
 * - summaryMarkets: 시장마다 기존 요약 형식(추세 규칙) 1통
 */
export interface TrendNotifyConfig {
  detailTickers: ReadonlyArray<{ code: string; name: string }>
  summaryMarkets: readonly MarketCode[]
}

/** 일별 시세 1건. date는 거래소 현지 기준 YYYY-MM-DD */
export interface DailyPrice {
  date: string
  close: number
  /** 시가·고가·저가·거래량 (캔들 유형 계산용). Yahoo가 주지 않았거나 012-12 이전 데이터면 없음 */
  open?: number | null
  high?: number | null
  low?: number | null
  volume?: number | null
  /** 장중 가격을 오늘 값으로 붙인 잠정 행이면 true (저장하지 않는 값) */
  provisional?: boolean
}

/** 지표·전략 파라미터 (요구사항 4·6절) */
export interface TrendSignalParams {
  /** 단기 MA 기간 (기본 5) */
  shortMa: number
  /** 장기 MA 기간 (기본 20) */
  longMa: number
  /** 장기선 기울기 비교 기간(거래일, 기본 5) */
  slopeLookback: number
  /** 매도 여유폭 (0.03 = 3%) */
  sellBuffer: number
  /** 매수·매도 때마다 차감하는 수수료·세금 비율 */
  feeRate: number
}

/**
 * 날짜별 지표와 개별 신호.
 * 필드명은 요구사항 표기(MA5/MA20)를 따르지만 실제 기간은 TrendSignalParams의 shortMa/longMa다.
 */
export interface IndicatorPoint {
  date: string
  close: number
  provisional?: boolean
  /** 단기 이동평균. 데이터가 기간보다 적으면 null */
  ma5: number | null
  /** 장기 이동평균. 데이터가 기간보다 적으면 null */
  ma20: number | null
  /** 장기선이 slopeLookback 거래일 전보다 높으면 true */
  trendUp: boolean
  /** 5일선 돌파 (화면에는 buy5로 표시) */
  cross5up: boolean
  /** 5일선 매수 = 당일 cross5up (2026-12-11부터 당일 기준) */
  buy5: boolean
  /** 5일선 이탈 */
  break5: boolean
  /** 20일선 돌파 */
  up20: boolean
  /** 20일선 이탈 */
  break20: boolean
}

export type TradeSide = "buy" | "sell"
export type Position = 0 | 1

/** 매매 규칙 종류: 추세 규칙(요구사항 6절) / E안+캔들 규칙(차트·캔들 지침 4장) */
export type StrategyRuleKind = "trend" | "ePlanCandle"

/** 캔들 패턴 이름 (차트·캔들 지침 3-1) */
export type CandlePatternName =
  | "morningStar"
  | "eveningStar"
  | "bullishEngulfing"
  | "bearishEngulfing"
  | "hammer"
  | "shootingStar"

/** 이평 배열: 정배열 / 역배열 / 혼조 / 확인불가(MA60 계산 불가) */
export type MaArrangement = "bullish" | "bearish" | "mixed" | "unknown"

/** 패턴 판정: 확인 / 무효 / 미확인 / 확인 대기(마지막 거래일 패턴) */
export type PatternStatus = "confirmed" | "invalid" | "unconfirmed" | "pending"

/** 패턴 등급: 강(3점) / 중(2점) / 약(0~1점) */
export type PatternGrade = "strong" | "medium" | "weak"

/** 지지·저항 가격대 1개. strength는 묶인 스윙 수 */
export interface PriceZone {
  price: number
  strength: number
}

/**
 * 전략 신호 사유 (E안+캔들 규칙)
 * - ma: 이평 매수 (C > MA5 그리고 C > MA20)
 * - candle: 확인된 캔들 패턴 ('중' 이상)
 * - ma20Break: 20일선 이탈
 */
export type SignalReason =
  | { kind: "ma" }
  | { kind: "ma20Break" }
  | { kind: "candle"; pattern: CandlePatternName }

/** 매수·매도 조건 함수. 비교 규칙(5일선/20일선/골든크로스)도 같은 인터페이스로 엔진에 넣는다 */
export interface StrategyRule {
  shouldBuy: (point: IndicatorPoint) => boolean
  shouldSell: (point: IndicatorPoint) => boolean
  /** 신호 사유 (규칙이 사유를 구분할 때만) */
  buyReason?: (point: IndicatorPoint) => SignalReason
  sellReason?: (point: IndicatorPoint) => SignalReason
}

/** 전략 신호 (종가로 판단한 날짜 기준, 체결은 다음 거래일) */
export interface StrategySignal {
  date: string
  side: TradeSide
  /** 마지막 거래일에 난 신호라 "다음 거래일 매매 예정"인 경우 true */
  pendingNextDay: boolean
  /** 신호 사유 (E안+캔들 규칙) */
  reason?: SignalReason
}

export interface StrategyDay {
  date: string
  close: number
  /** 그날 종가 시점의 보유 여부 */
  position: Position
  /** 평가금액 (시작 1 기준) */
  equity: number
}

export interface StrategyTrade {
  entryDate: string
  /** 수수료 반영 진입가 */
  entryPrice: number
  exitDate: string | null
  exitPrice: number | null
  /** 거래 수익률. 보유 중이면 마지막 종가 평가 기준 */
  returnRate: number
  /** 기간 끝까지 보유 중인 거래 */
  open: boolean
}

export interface StrategyResult {
  days: StrategyDay[]
  signals: StrategySignal[]
  trades: StrategyTrade[]
  finalPosition: Position
}

export interface DrawdownMetrics {
  /** 누적 수익률 (0.573 = +57.3%) */
  totalReturn: number
  /** 최대 낙폭 (-0.311 = -31.1%) */
  maxDrawdown: number
}

export interface BacktestMetrics extends DrawdownMetrics {
  /** 청산된 거래 수 + 보유 중이면 1 */
  tradeCount: number
  /** 수익 거래 / 전체 거래. 거래가 없으면 null */
  winRate: number | null
  /** 보유 거래일 / 전체 거래일 */
  exposure: number
}

export interface BacktestResult {
  strategy: BacktestMetrics
  /** 시작일 직전 종가에 사서 끝까지 보유. 직전 종가가 없으면 null */
  buyAndHold: DrawdownMetrics | null
}

/** 한 종목의 계산 결과 묶음 (표시 기간만 포함) */
export interface TrendAnalysis {
  points: IndicatorPoint[]
  strategy: StrategyResult
  backtest: BacktestResult
}

// ---------------------------------------------------------------------------
// 화면 DTO (서버에서 계산 → 클라이언트 컴포넌트로 전달, 직렬화 가능한 평문 객체만)
// ---------------------------------------------------------------------------

/**
 * 캔들 유형 (차트·캔들 지침 2-1). 판정 순서: 도지 → 장대양봉/장대음봉 → 양봉/음봉.
 * OHLC가 없거나 맞지 않거나 고가=저가인 날은 excluded(판정제외)
 */
export type CandleType = "doji" | "longBull" | "longBear" | "bull" | "bear" | "excluded"

/** 화면에 표시하는 신호 종류 (cross5up은 5일선 매수 계산용이라 제외) */
export type SignalKind = "buy5" | "break5" | "up20" | "break20" | "trendBuy" | "trendSell"

/** 차트·툴팁용 날짜별 데이터 (012-5에서 사용) */
export interface TrendChartPoint {
  date: string
  close: number
  ma5: number | null
  ma20: number | null
  trendUp: boolean
  position: Position
  provisional?: boolean
  signals: SignalKind[]
  /** 매매 규칙 신호(trendBuy/trendSell)의 사유 (E안+캔들 규칙일 때) */
  reason?: SignalReason
  candle: CandleType
  ma60: number | null
  arrangement: MaArrangement
  /** 거래량 비율 vr = V(t) / VMA20(t−1). 거래량이 없으면 null */
  volumeRatio: number | null
  /** 이날을 패턴일(마지막 캔들)로 하는 캔들 패턴 */
  pattern?: PatternView
}

/** 캔들 패턴 1건 (화면 표시용) */
export interface PatternView {
  /** 패턴일 (마지막 캔들 날) */
  date: string
  side: TradeSide
  name: CandlePatternName
  status: PatternStatus
  /** 확인일 (다음 거래일). 확인 대기면 null */
  confirmDate: string | null
  /** 확인된 패턴만 등급이 있다 */
  grade?: PatternGrade
}

/** 마지막 거래일 기준 지지·저항 요약 (차트·캔들 지침 2-4) */
export interface LevelView {
  /** 종가 아래 가까운 순 최대 3개 */
  supports: PriceZone[]
  /** 종가 위 가까운 순 최대 3개 */
  resistances: PriceZone[]
  support1: number | null
  resistance1: number | null
  /** 손절 기준 */
  stop: number | null
  /** 손익비 (R1 − C) / (C − 손절) */
  rewardRisk: number | null
  /** 오늘 돌파한 어제의 저항 가격 */
  breakouts: number[]
  /** 오늘 이탈한 어제의 지지 가격 */
  breakdowns: number[]
}

/** 신호 발생 내역 1건 (같은 날·같은 종목의 신호는 한 행으로 묶음) */
export interface SignalEvent {
  date: string
  ticker: string
  tickerName: string
  currency: MarketConfig["currency"]
  signals: SignalKind[]
  /** 매매 규칙 신호의 사유 (E안+캔들 규칙일 때) */
  reason?: SignalReason
  /** 신호일의 캔들 유형 */
  candle: CandleType
  close: number
  ma5: number | null
  ma20: number | null
  provisional?: boolean
}

export type TrendStateKind = "holding" | "watching" | "pendingBuy" | "pendingSell"

export interface TrendState {
  kind: TrendStateKind
  /** 상태의 근거가 된 추세 신호 날짜 (보유 중이면 매수 신호일, 관망이면 매도 신호일). 신호가 없으면 null */
  signalDate: string | null
  /** 그 신호의 사유 (E안+캔들 규칙일 때) */
  reason?: SignalReason
}

export interface TickerSummary {
  date: string
  close: number
  /** 전 거래일 대비 등락률 (0.012 = +1.2%). 전 거래일이 없으면 null */
  changeRate: number | null
  ma5: number | null
  ma20: number | null
  provisional?: boolean
  /** 마지막 거래일의 캔들 유형 */
  candle: CandleType
  ma60: number | null
  arrangement: MaArrangement
  volumeRatio: number | null
  levels: LevelView
  /** 최근 10거래일 안의 패턴 (최신순) */
  recentPatterns: PatternView[]
  /** 가장 최근 개별 신호(5일선·20일선) */
  latestSignal: { date: string; signals: SignalKind[] } | null
  /** 선택한 매매 규칙의 상태 */
  trendState: TrendState
  /** E안+캔들: 관망 중 이평 매수 조건은 맞지만 캔들 매도 확인 때문에 매수를 보류 */
  buyBlocked: boolean
  backtest: BacktestResult
}

export interface TickerView {
  code: string
  name: string
  /** 짧은 이름 (설정의 shortName, 없으면 code) */
  shortName: string
  kind: TrendTickerConfig["kind"]
  market: MarketCode
  currency: MarketConfig["currency"]
  /** 계산 결과. 데이터가 없거나 오류면 null */
  summary: TickerSummary | null
  /** summary가 null인 이유 */
  message?: string
  points: TrendChartPoint[]
  /** 최신순 */
  events: SignalEvent[]
}

export interface MarketView {
  market: MarketCode
  label: string
  /** 시장 내 종목들의 마지막 거래일 */
  lastDate: string | null
  tickers: TickerView[]
  intraday: MarketIntradayStatus
}

/** 시장별 장중 가격 옵션 상태 */
export interface MarketIntradayStatus {
  /** 지금 정규장 중이라 옵션을 켤 수 있는지 (아니면 스위치 비활성) */
  available: boolean
  /** 잠정 행이 하나 이상 계산에 반영됐는지 */
  applied: boolean
  /** 현재가 조회에 실패해 확정 종가만으로 계산한 종목명 */
  failedTickers: string[]
}

export interface TrendSignalViewData {
  startDate: string
  params: TrendSignalParams
  /** 화면에 적용한 매매 규칙 (?rule=trend면 추세 규칙, 기본 E안+캔들) */
  rule: StrategyRuleKind
  /** 사용자가 장중 가격 포함을 켰는지 (?intraday=1) */
  includeIntraday: boolean
  markets: MarketView[]
}
