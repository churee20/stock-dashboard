import type {
  DailyPrice,
  IndicatorPoint,
  TrendSignalParams,
} from "@/lib/types/trend-signal"

type IndicatorParams = Pick<TrendSignalParams, "shortMa" | "longMa" | "slopeLookback">

// t를 포함한 최근 period거래일 종가의 단순평균. 누적합으로 O(n)에 계산한다.
export function simpleMovingAverage(
  closes: readonly number[],
  period: number
): Array<number | null> {
  if (!Number.isInteger(period) || period < 1) {
    throw new Error(`이동평균 기간은 1 이상의 정수여야 합니다: ${period}`)
  }

  const result: Array<number | null> = []
  let windowSum = 0
  closes.forEach((close, index) => {
    windowSum += close
    if (index >= period) windowSum -= closes[index - period]
    result.push(index + 1 >= period ? windowSum / period : null)
  })
  return result
}

// 아래에서 위로 돌파: 전날 종가 ≤ 전날 선, 오늘 종가 > 오늘 선. 선이 하나라도 없으면 신호 없음
function crossedUp(
  prevClose: number,
  prevLine: number | null,
  close: number,
  line: number | null
): boolean {
  if (prevLine === null || line === null) return false
  return prevClose <= prevLine && close > line
}

// 위에서 이탈: 전날 종가 ≥ 전날 선, 오늘 종가 < 오늘 선
function crossedDown(
  prevClose: number,
  prevLine: number | null,
  close: number,
  line: number | null
): boolean {
  if (prevLine === null || line === null) return false
  return prevClose >= prevLine && close < line
}

/**
 * MA·상승 추세·개별 신호를 계산한다 (요구사항 4·5절).
 * 입력은 날짜 오름차순이며 워밍업 구간을 포함해야 한다.
 * 모든 신호는 당일 종가로 판단한다(5일선 매수 = 당일 5일선 돌파, 2026-12-11 사용자 결정).
 * 표시 기간 첫날의 신호는 워밍업 마지막 날 값에 의존하므로, 반드시 전 구간을 계산한 뒤 sliceDisplayRange로 자른다.
 */
export function computeIndicators(
  prices: readonly DailyPrice[],
  params: IndicatorParams
): IndicatorPoint[] {
  for (let i = 1; i < prices.length; i++) {
    if (prices[i].date <= prices[i - 1].date) {
      throw new Error(
        `시세는 날짜 오름차순이고 중복이 없어야 합니다: ${prices[i - 1].date} → ${prices[i].date}`
      )
    }
  }

  const closes = prices.map((price) => price.close)
  const shortMa = simpleMovingAverage(closes, params.shortMa)
  const longMa = simpleMovingAverage(closes, params.longMa)

  const points: IndicatorPoint[] = []
  prices.forEach((price, index) => {
    const ma5 = shortMa[index]
    const ma20 = longMa[index]
    const past = index >= params.slopeLookback ? longMa[index - params.slopeLookback] : null
    const prev = index > 0 ? points[index - 1] : undefined
    const cross5up = prev ? crossedUp(prev.close, prev.ma5, price.close, ma5) : false

    points.push({
      date: price.date,
      close: price.close,
      ...(price.provisional ? { provisional: true } : {}),
      ma5,
      ma20,
      trendUp: ma20 !== null && past !== null && ma20 > past,
      cross5up,
      buy5: cross5up,
      break5: prev ? crossedDown(prev.close, prev.ma5, price.close, ma5) : false,
      up20: prev ? crossedUp(prev.close, prev.ma20, price.close, ma20) : false,
      break20: prev ? crossedDown(prev.close, prev.ma20, price.close, ma20) : false,
    })
  })

  return points
}

/**
 * 계산이 끝난 지표에서 표시 기간(startDate 이후)만 남긴다.
 * baseClose는 시작일 직전 거래일(워밍업 마지막 날) 종가로, Buy&Hold 비교 기준에 쓴다.
 */
export function sliceDisplayRange(
  points: readonly IndicatorPoint[],
  startDate: string
): { display: IndicatorPoint[]; baseClose: number | null } {
  const startIndex = points.findIndex((point) => point.date >= startDate)
  if (startIndex === -1) return { display: [], baseClose: null }

  return {
    display: points.slice(startIndex),
    baseClose: startIndex > 0 ? points[startIndex - 1].close : null,
  }
}
