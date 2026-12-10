import type { CandleType, DailyPrice } from "@/lib/types/trend-signal"

// 캔들 유형 분류 (차트·캔들 지침 2-1). 지침 7장 참조 구현의 typ()와 같은 결과를 낸다.

/** 캔들 판정 파라미터 (지침 7장 P: avgBody, doji, longMul, longRange) */
export const CANDLE_PARAMS = {
  /** 평균 몸통 기간 (직전 N거래일, 당일 제외) */
  avgBodyPeriod: 10,
  /** 도지: body ≤ doji × range */
  dojiRatio: 0.1,
  /** 장대: body ≥ longMul × avgBody */
  longBodyMultiple: 1.5,
  /** 장대: body ≥ longRange × range */
  longRangeRatio: 0.6,
} as const

export interface Ohlc {
  open: number
  high: number
  low: number
  close: number
}

/** OHLC가 모두 있고 L ≤ min(O,C) ≤ max(O,C) ≤ H 인지 */
export function toValidOhlc(price: DailyPrice): Ohlc | null {
  const { open, high, low, close } = price
  if (open == null || high == null || low == null) return null
  if (low > Math.min(open, close) || Math.max(open, close) > high) return null
  return { open, high, low, close }
}

/**
 * 날짜순(오래된 순) 시세의 날짜별 캔들 유형. 결과 길이는 입력과 같다.
 * 평균 몸통은 직전 10거래일 몸통 평균이며, 그 10일 중 하루라도 시가가 없으면 계산하지 않는다
 * (참조 구현에서 NaN이 되어 장대 판정을 하지 않는 것과 같다). 평균 몸통이 없거나 0이면 장대는 판정하지 않는다.
 */
export function classifyCandles(
  prices: readonly DailyPrice[],
  params: typeof CANDLE_PARAMS = CANDLE_PARAMS
): CandleType[] {
  const bodies = prices.map((price) => (price.open == null ? null : Math.abs(price.close - price.open)))

  return prices.map((price, index) => {
    const ohlc = toValidOhlc(price)
    if (!ohlc) return "excluded"
    const range = ohlc.high - ohlc.low
    if (range <= 0) return "excluded"

    const body = Math.abs(ohlc.close - ohlc.open)
    if (body <= params.dojiRatio * range) return "doji"

    const avgBody = averageBody(bodies, index, params.avgBodyPeriod)
    if (avgBody && body >= params.longBodyMultiple * avgBody && body >= params.longRangeRatio * range) {
      return ohlc.close > ohlc.open ? "longBull" : "longBear"
    }
    return ohlc.close >= ohlc.open ? "bull" : "bear"
  })
}

export function averageBody(bodies: readonly (number | null)[], index: number, period: number): number | null {
  if (index < period) return null
  const window = bodies.slice(index - period, index)
  if (window.some((body) => body === null)) return null
  return (window as number[]).reduce((sum, body) => sum + body, 0) / period
}

/** 날짜 → 캔들 유형 */
export function candleTypesByDate(prices: readonly DailyPrice[]): Map<string, CandleType> {
  const types = classifyCandles(prices)
  return new Map(prices.map((price, index) => [price.date, types[index]]))
}
