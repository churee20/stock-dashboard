import type { ChartAnalysis, PatternEvent } from "@/lib/trend-signal/chart-analysis"
import type {
  IndicatorPoint,
  Position,
  SignalReason,
  StrategyDay,
  StrategyResult,
  StrategyRule,
  StrategySignal,
  StrategyTrade,
  TradeSide,
  TrendSignalParams,
} from "@/lib/types/trend-signal"

/**
 * 추세 규칙의 매수·매도 조건 (요구사항 6절).
 * - 매수: trendUp(t)이고 close(t) > MA5(t) > MA20(t)
 * - 매도: close(t) < MA20(t) × (1 − sellBuffer)
 */
export function trendRule(params: Pick<TrendSignalParams, "sellBuffer">): StrategyRule {
  return {
    shouldBuy: (point) =>
      point.trendUp &&
      point.ma5 !== null &&
      point.ma20 !== null &&
      point.close > point.ma5 &&
      point.ma5 > point.ma20,
    shouldSell: (point) =>
      point.ma20 !== null && point.close < point.ma20 * (1 - params.sellBuffer),
  }
}

/** E안+캔들 규칙 파라미터 (차트·캔들 지침 4장) */
export interface EPlanCandleOptions {
  /** 캔들 규칙 켬/끔. 끄면 순수 E안(C > MA5 & C > MA20 매수, C < MA20 매도) */
  candleRule: boolean
  /** 캔들 신호로 인정하는 최소 등급 점수 (기본 2 = '중') */
  candleMinScore: number
  /** 캔들 매도 확인 뒤 이평 매수를 막는 거래일 수 (확인일 포함, 기본 5) */
  candleBlockDays: number
}

export const DEFAULT_E_PLAN_CANDLE_OPTIONS: EPlanCandleOptions = {
  candleRule: true,
  candleMinScore: 2,
  candleBlockDays: 5,
}

/** 이평 매수 조건: C > MA5 그리고 C > MA20 */
function aboveShortAndLong(point: IndicatorPoint): boolean {
  return point.ma5 !== null && point.ma20 !== null && point.close > point.ma5 && point.close > point.ma20
}

/**
 * E안+캔들 규칙 (지침 4장). 참조 구현의 상태 머신과 같은 판정을 엔진 인터페이스로 옮겼다.
 * - 매수 ① 이평: C > MA5 그리고 C > MA20, 단 최근 candleBlockDays 거래일(오늘 포함)에 확인된 '중' 이상 캔들 매도가 없을 것
 * - 매수 ② 캔들: trendUp 그리고 C > MA20 그리고 오늘 확인된 '중' 이상 캔들 매수
 * - 매도 ① 20일선 이탈: C < MA20 / ② 캔들: 오늘 확인된 '중' 이상 캔들 매도
 * 같은 날 매수·매도 조건이 함께 참인 경우는 없다(캔들 매도가 확인된 날은 이평 매수가 막히고, 확인 패턴은 하루 1개).
 *
 * dates는 analysis를 계산한 시세의 날짜 목록(같은 순서)이다. 지표 점의 날짜로 인덱스를 찾는다.
 */
export function ePlanCandleRule(
  analysis: ChartAnalysis,
  dates: readonly string[],
  options: EPlanCandleOptions = DEFAULT_E_PLAN_CANDLE_OPTIONS
): StrategyRule & { isBuyBlocked: (point: IndicatorPoint) => boolean } {
  const indexByDate = new Map(dates.map((date, index) => [date, index]))
  const indexOf = (point: IndicatorPoint) => indexByDate.get(point.date) ?? -1

  const confirmedOn = (index: number, side: "buy" | "sell"): PatternEvent | null => {
    if (!options.candleRule || index < 0) return null
    const event = analysis.confirmedByIndex[index]
    return event && event.side === side && (event.score ?? 0) >= options.candleMinScore ? event : null
  }
  const blocked = (index: number) => {
    for (let j = Math.max(0, index - options.candleBlockDays + 1); j <= index; j++) {
      if (confirmedOn(j, "sell")) return true
    }
    return false
  }

  const maBuy = (point: IndicatorPoint) => aboveShortAndLong(point) && !blocked(indexOf(point))
  const candleBuy = (point: IndicatorPoint) =>
    point.trendUp && point.ma20 !== null && point.close > point.ma20 && confirmedOn(indexOf(point), "buy")
  const ma20Break = (point: IndicatorPoint) => point.ma20 !== null && point.close < point.ma20

  return {
    shouldBuy: (point) => maBuy(point) || !!candleBuy(point),
    shouldSell: (point) => ma20Break(point) || !!confirmedOn(indexOf(point), "sell"),
    buyReason: (point): SignalReason => {
      const event = candleBuy(point)
      return maBuy(point) || !event ? { kind: "ma" } : { kind: "candle", pattern: event.name }
    },
    sellReason: (point): SignalReason => {
      const event = confirmedOn(indexOf(point), "sell")
      return ma20Break(point) || !event ? { kind: "ma20Break" } : { kind: "candle", pattern: event.name }
    },
    /** 이평 매수 조건은 맞지만 캔들 매도 확인 때문에 매수를 보류한 날 */
    isBuyBlocked: (point) => aboveShortAndLong(point) && blocked(indexOf(point)),
  }
}

interface OpenTrade {
  entryDate: string
  entryPrice: number
}

/**
 * "종가로 신호 판단 → 다음 거래일 종가에 체결" 공용 엔진.
 * 표시 기간의 지표만 넣는다. 첫날은 관망으로 시작하고, 워밍업 마지막 날의 신호는 예약하지 않는다(012-1 기준값으로 확정한 해석).
 *
 * 매일 t에 대해:
 * 1. 전날 예약 실행 (매수 예약 + 관망 → 보유 / 매도 예약 + 보유 → 관망), 예약은 실행 여부와 관계없이 지움
 * 2. 오늘 종가로 조건 판단, 같은 날 둘 다 참이면 매수 우선
 * 3. 관망 중 매수 조건 → 매수 신호·다음 날 매수 예약 / 보유 중 매도 조건 → 매도 신호·다음 날 매도 예약
 * 4. 평가금액 = 확정 누적수익 × (보유 중이면 close / 진입가, 아니면 1)
 */
export function runSignalStrategy(
  points: readonly IndicatorPoint[],
  rule: StrategyRule,
  options: Pick<TrendSignalParams, "feeRate">
): StrategyResult {
  const { feeRate } = options
  const days: StrategyDay[] = []
  const signals: StrategySignal[] = []
  const trades: StrategyTrade[] = []

  let position: Position = 0
  let realized = 1
  let openTrade: OpenTrade | null = null
  let reserved: TradeSide | null = null

  for (let index = 0; index < points.length; index++) {
    const point = points[index]

    // 1. 전날 예약 실행
    if (reserved === "buy" && position === 0) {
      position = 1
      openTrade = { entryDate: point.date, entryPrice: point.close * (1 + feeRate) }
    } else if (reserved === "sell" && position === 1 && openTrade) {
      const exitValue = point.close * (1 - feeRate)
      const returnRate = exitValue / openTrade.entryPrice - 1
      realized *= 1 + returnRate
      trades.push({
        entryDate: openTrade.entryDate,
        entryPrice: openTrade.entryPrice,
        exitDate: point.date,
        exitPrice: exitValue,
        returnRate,
        open: false,
      })
      position = 0
      openTrade = null
    }
    reserved = null

    // 2. 조건 판단 (매수 우선)
    const buyCondition = rule.shouldBuy(point)
    const sellCondition = !buyCondition && rule.shouldSell(point)

    // 3. 신호 기록·예약
    const isLastDay = index === points.length - 1
    if (position === 0 && buyCondition) {
      reserved = "buy"
      const reason = rule.buyReason?.(point)
      signals.push({ date: point.date, side: "buy", pendingNextDay: isLastDay, ...(reason ? { reason } : {}) })
    } else if (position === 1 && sellCondition) {
      reserved = "sell"
      const reason = rule.sellReason?.(point)
      signals.push({ date: point.date, side: "sell", pendingNextDay: isLastDay, ...(reason ? { reason } : {}) })
    }

    // 4. 평가금액
    const equity = openTrade ? realized * (point.close / openTrade.entryPrice) : realized
    days.push({ date: point.date, close: point.close, position, equity })
  }

  // 기간 끝까지 보유 중이면 마지막 종가로 평가한 미청산 거래로 남긴다
  const lastDay = days[days.length - 1]
  const finalTrade: OpenTrade | null = openTrade
  if (finalTrade && lastDay) {
    trades.push({
      entryDate: finalTrade.entryDate,
      entryPrice: finalTrade.entryPrice,
      exitDate: null,
      exitPrice: null,
      returnRate: lastDay.close / finalTrade.entryPrice - 1,
      open: true,
    })
  }

  return { days, signals, trades, finalPosition: position }
}
