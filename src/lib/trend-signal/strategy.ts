import type {
  IndicatorPoint,
  Position,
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
      signals.push({ date: point.date, side: "buy", pendingNextDay: isLastDay })
    } else if (position === 1 && sellCondition) {
      reserved = "sell"
      signals.push({ date: point.date, side: "sell", pendingNextDay: isLastDay })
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
