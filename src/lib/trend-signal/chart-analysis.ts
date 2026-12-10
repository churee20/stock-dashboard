import { CANDLE_PARAMS, averageBody, classifyCandles, toValidOhlc } from "@/lib/trend-signal/candles"
import { simpleMovingAverage } from "@/lib/trend-signal/indicators"
import { computeLevels, type PriceLevels, type PriceZone } from "@/lib/trend-signal/levels"
import type { CandleType, DailyPrice, TradeSide } from "@/lib/types/trend-signal"

// 차트 분석 (차트·캔들 지침 2-2, 2-3, 2-4, 3장).
// 지침 7장 참조 구현 analyze()를 그대로 옮겼다. 판단이 애매한 부분(등급 기준일, 묶기, 손절 등)은 참조 구현을 따른다.
// 모든 배열은 입력 시세와 같은 길이·같은 순서(오래된 순)이며, 워밍업을 포함한 전 구간으로 계산해야 한다.

/** 지침 7장 P 중 지표·패턴·등급 파라미터 */
export const CHART_PARAMS = {
  shortMa: 5,
  longMa: 20,
  trendMa: 60,
  /** MA20 기울기 비교 기간 */
  slopeLookback: 5,
  /** 망치·유성: 긴 꼬리 ≥ shadow × body */
  shadowRatio: 2,
  /** 망치·유성: 반대 꼬리 ≤ tail × range */
  tailRatio: 0.1,
  /** 망치·유성: body ≤ bodyMax × range */
  bodyMaxRatio: 0.35,
  /** 샛별·석별: 가운데 캔들 body ≤ small × 첫 캔들 body */
  smallBodyRatio: 0.3,
  /** 사전 추세 비교 기간 */
  patternLookback: 5,
  /** 거래량 확인: vr ≥ volConfirm */
  volConfirm: 1.2,
  /** VMA 기간 */
  volumeMa: 20,
  /** 등급 위치 항목: 지지·저항선 ±near 이내 */
  nearRatio: 0.02,
} as const

/** 이평 배열 */
export type MaArrangement = "bullish" | "bearish" | "mixed" | "unknown"

export type CandlePatternName =
  | "morningStar"
  | "eveningStar"
  | "bullishEngulfing"
  | "bearishEngulfing"
  | "hammer"
  | "shootingStar"

/** 확인 / 무효 / 미확인 / 확인 대기(마지막 거래일 패턴) */
export type PatternStatus = "confirmed" | "invalid" | "unconfirmed" | "pending"

/** 강(3점) / 중(2점) / 약(0~1점) */
export type PatternGrade = "strong" | "medium" | "weak"

export interface PatternMatch {
  side: TradeSide
  name: CandlePatternName
  /** 캔들 수 (3·2·1) */
  size: 1 | 2 | 3
}

export interface PatternEvent extends PatternMatch {
  /** 패턴일(마지막 캔들) */
  date: string
  index: number
  /** 확인 판정일(다음 거래일). 확인 대기면 null */
  confirmDate: string | null
  confirmIndex: number | null
  status: PatternStatus
  /** 패턴 구간 최저가·최고가 */
  low: number
  high: number
  /** 확인된 패턴만: 등급 점수(0~3)와 등급 */
  score?: number
  grade?: PatternGrade
}

/** 날짜별 지표 계열 */
export interface ChartSeries {
  ma5: Array<number | null>
  ma20: Array<number | null>
  ma60: Array<number | null>
  candles: CandleType[]
  arrangement: MaArrangement[]
  trendUp: boolean[]
  trendDown: boolean[]
  /** 거래량 비율 V(t) / VMA20(t−1). 계산할 수 없으면 null */
  volumeRatio: Array<number | null>
}

export interface ChartAnalysis {
  series: ChartSeries
  /** 패턴 판정 결과 (패턴일 순). 마지막 거래일 패턴은 status = pending */
  patterns: PatternEvent[]
  /** 확인일 인덱스 → 그날 확인된 패턴 (등급 포함) */
  confirmedByIndex: Array<PatternEvent | null>
}

interface CandleGeometry {
  valid: boolean[]
  body: number[]
  range: number[]
  upper: number[]
  lower: number[]
  avgBody: Array<number | null>
}

function computeGeometry(prices: readonly DailyPrice[]): CandleGeometry {
  const valid = prices.map((price) => toValidOhlc(price) !== null)
  const bodies = prices.map((price) => (price.open == null ? null : Math.abs(price.close - price.open)))
  return {
    valid,
    body: bodies.map((body) => body ?? 0),
    range: prices.map((price) => (price.high ?? 0) - (price.low ?? 0)),
    upper: prices.map((price) => (price.high ?? 0) - Math.max(price.open ?? 0, price.close)),
    lower: prices.map((price) => Math.min(price.open ?? 0, price.close) - (price.low ?? 0)),
    avgBody: prices.map((_, index) => averageBody(bodies, index, CANDLE_PARAMS.avgBodyPeriod)),
  }
}

/** VMA(t): t를 포함한 최근 period거래일 거래량 평균, 거래량이 없거나 0인 날은 뺀다 */
export function volumeAverage(prices: readonly DailyPrice[], index: number, period: number): number | null {
  const volumes = prices
    .slice(Math.max(0, index - period + 1), index + 1)
    .map((price) => price.volume ?? 0)
    .filter((volume) => volume > 0)
  return volumes.length > 0 ? volumes.reduce((sum, volume) => sum + volume, 0) / volumes.length : null
}

export function computeChartSeries(
  prices: readonly DailyPrice[],
  params: typeof CHART_PARAMS = CHART_PARAMS
): ChartSeries {
  const closes = prices.map((price) => price.close)
  const ma5 = simpleMovingAverage(closes, params.shortMa)
  const ma20 = simpleMovingAverage(closes, params.longMa)
  const ma60 = simpleMovingAverage(closes, params.trendMa)

  const slope = (index: number, direction: 1 | -1): boolean => {
    if (index < params.slopeLookback) return false
    const now = ma20[index]
    const past = ma20[index - params.slopeLookback]
    if (now === null || past === null) return false
    return direction === 1 ? now > past : now < past
  }
  const trendUp = prices.map((_, index) => slope(index, 1))
  const trendDown = prices.map((_, index) => slope(index, -1))

  const arrangement = prices.map((_, index): MaArrangement => {
    const short = ma5[index]
    const long = ma20[index]
    const trend = ma60[index]
    if (short === null || long === null || trend === null) return "unknown"
    if (short > long && long > trend && trendUp[index]) return "bullish"
    if (short < long && long < trend && trendDown[index]) return "bearish"
    return "mixed"
  })

  const volumeRatio = prices.map((price, index) => {
    const average = index > 0 ? volumeAverage(prices, index - 1, params.volumeMa) : null
    return average ? (price.volume ?? 0) / average : null
  })

  return { ma5, ma20, ma60, candles: classifyCandles(prices), arrangement, trendUp, trendDown, volumeRatio }
}

/**
 * t일에 끝나는 패턴 1개. 3캔들 → 2캔들 → 1캔들, 같은 개수 안에서는 매수 → 매도 순으로 처음 맞는 것만 돌려준다.
 */
function detectPattern(
  prices: readonly DailyPrice[],
  geometry: CandleGeometry,
  t: number,
  params: typeof CHART_PARAMS
): PatternMatch | null {
  const { valid, body, range, upper, lower, avgBody } = geometry
  const close = (i: number) => prices[i].close
  const open = (i: number) => prices[i].open ?? 0
  const bull = (i: number) => close(i) > open(i)
  const bear = (i: number) => close(i) < open(i)
  const long = (i: number) => {
    const average = avgBody[i]
    return (
      !!average &&
      body[i] >= CANDLE_PARAMS.longBodyMultiple * average &&
      body[i] >= CANDLE_PARAMS.longRangeRatio * range[i]
    )
  }
  // 사전 추세: C(i0−1)을 C(i0−1−lookback)과 비교
  const priorTrend = (firstIndex: number, want: "down" | "up") => {
    const a = firstIndex - 1
    const b = a - params.patternLookback
    if (b < 0) return false
    return want === "down" ? close(a) < close(b) : close(a) > close(b)
  }
  // 패턴에 포함된 날이 모두 판정 가능한지
  const judgeable = (extra: number) => {
    for (let j = t - extra; j <= t; j++) {
      if (j < 0 || !valid[j] || range[j] <= 0) return false
    }
    return true
  }

  if (t >= 2 && judgeable(2)) {
    const first = t - 2
    const mid = (open(first) + close(first)) / 2
    const smallMiddle = body[t - 1] <= params.smallBodyRatio * body[first]
    if (priorTrend(first, "down") && bear(first) && long(first) && smallMiddle && bull(t) && close(t) > mid) {
      return { side: "buy", name: "morningStar", size: 3 }
    }
    if (priorTrend(first, "up") && bull(first) && long(first) && smallMiddle && bear(t) && close(t) < mid) {
      return { side: "sell", name: "eveningStar", size: 3 }
    }
  }

  if (t >= 1 && judgeable(1)) {
    const prev = t - 1
    if (
      priorTrend(prev, "down") &&
      bear(prev) &&
      bull(t) &&
      open(t) <= close(prev) &&
      close(t) >= open(prev) &&
      body[t] > body[prev]
    ) {
      return { side: "buy", name: "bullishEngulfing", size: 2 }
    }
    if (
      priorTrend(prev, "up") &&
      bull(prev) &&
      bear(t) &&
      open(t) >= close(prev) &&
      close(t) <= open(prev) &&
      body[t] > body[prev]
    ) {
      return { side: "sell", name: "bearishEngulfing", size: 2 }
    }
  }

  if (judgeable(0)) {
    const smallBody = body[t] <= params.bodyMaxRatio * range[t]
    if (
      priorTrend(t, "down") &&
      lower[t] >= params.shadowRatio * body[t] &&
      upper[t] <= params.tailRatio * range[t] &&
      smallBody
    ) {
      return { side: "buy", name: "hammer", size: 1 }
    }
    if (
      priorTrend(t, "up") &&
      upper[t] >= params.shadowRatio * body[t] &&
      lower[t] <= params.tailRatio * range[t] &&
      smallBody
    ) {
      return { side: "sell", name: "shootingStar", size: 1 }
    }
  }

  return null
}

function patternRange(prices: readonly DailyPrice[], t: number, size: number) {
  const segment = prices.slice(t - size + 1, t + 1)
  return {
    low: Math.min(...segment.map((price) => price.low ?? price.close)),
    high: Math.max(...segment.map((price) => price.high ?? price.close)),
  }
}

export function gradeFromScore(score: number): PatternGrade {
  if (score >= 3) return "strong"
  if (score === 2) return "medium"
  return "weak"
}

/**
 * 확인된 패턴의 등급 (지침 3-3). 지지·저항은 패턴일 t 기준, 추세 맥락은 확인일 q 기준.
 */
function scorePattern(
  prices: readonly DailyPrice[],
  series: ChartSeries,
  match: PatternMatch,
  t: number,
  q: number,
  range: { low: number; high: number },
  params: typeof CHART_PARAMS
): number {
  const close = (i: number) => prices[i].close
  const { ma5, ma20, ma60, arrangement, volumeRatio } = series
  const levels = computeLevels(prices, t)
  const near = (price: number, lines: readonly number[]) =>
    lines.some((line) => Math.abs(price / line - 1) <= params.nearRatio)
  const movingLines = [ma20[t], ma60[t]].filter((line): line is number => line !== null)
  // 참조 구현에서 null과의 비교는 0과의 비교가 된다
  const num = (value: number | null) => value ?? 0

  let score = 0
  if (match.side === "buy") {
    const supports = [
      ...levels.supports.map((zone) => zone.price),
      ...movingLines.filter((line) => close(t) > line),
    ]
    if (near(range.low, supports)) score++
  } else {
    const resistances = [
      ...levels.resistances.map((zone) => zone.price),
      ...movingLines.filter((line) => close(t) < line),
    ]
    if (near(range.high, resistances)) score++
  }

  if ((volumeRatio[t] ?? 0) >= params.volConfirm || (volumeRatio[q] ?? 0) >= params.volConfirm) score++

  if (match.side === "buy") {
    if (
      (arrangement[q] === "bullish" && close(q) > num(ma20[q])) ||
      (close(q) > num(ma5[q]) && close(t) <= num(ma5[t]))
    ) {
      score++
    }
  } else if (
    (arrangement[q] === "bearish" && close(q) < num(ma20[q])) ||
    (close(q) < num(ma5[q]) && close(t) >= num(ma5[t]))
  ) {
    score++
  }

  return score
}

/** 차트 분석 전체: 지표 계열, 패턴 판정·확인·등급 */
export function analyzeChart(
  prices: readonly DailyPrice[],
  params: typeof CHART_PARAMS = CHART_PARAMS
): ChartAnalysis {
  const series = computeChartSeries(prices, params)
  const geometry = computeGeometry(prices)
  const patterns: PatternEvent[] = []
  const confirmedByIndex: Array<PatternEvent | null> = prices.map(() => null)
  const last = prices.length - 1

  for (let t = 0; t <= last; t++) {
    const match = detectPattern(prices, geometry, t, params)
    if (!match) continue
    const range = patternRange(prices, t, match.size)

    if (t === last) {
      patterns.push({ ...match, ...range, date: prices[t].date, index: t, confirmDate: null, confirmIndex: null, status: "pending" })
      continue
    }

    const q = t + 1
    const next = prices[q].close
    const open = prices[t].open ?? 0
    let status: PatternStatus = "unconfirmed"
    if (match.side === "buy") {
      if (next > Math.max(open, prices[t].close)) status = "confirmed"
      else if (next < range.low) status = "invalid"
    } else if (next < Math.min(open, prices[t].close)) status = "confirmed"
    else if (next > range.high) status = "invalid"

    const event: PatternEvent = {
      ...match,
      ...range,
      date: prices[t].date,
      index: t,
      confirmDate: prices[q].date,
      confirmIndex: q,
      status,
    }
    if (status === "confirmed") {
      const score = scorePattern(prices, series, match, t, q, range, params)
      event.score = score
      event.grade = gradeFromScore(score)
      confirmedByIndex[q] = event
    }
    patterns.push(event)
  }

  return { series, patterns, confirmedByIndex }
}

/** 오늘 기준 지지·저항 요약 (지침 2-4 5~7) */
export interface LevelSummary extends PriceLevels {
  support1: number | null
  resistance1: number | null
  /** 손절 기준. 지지가 없으면 null */
  stop: number | null
  /** 손익비 (R1 − C) / (C − 손절). 계산할 수 없으면 null */
  rewardRisk: number | null
  /** 어제 저항 중 오늘 돌파한 가격대 (거래량 확인 포함) */
  breakouts: PriceZone[]
  /** 어제 지지 중 오늘 이탈한 가격대 */
  breakdowns: PriceZone[]
  buyZone: [number, number] | null
  sellZone: [number, number] | null
}

/** 손절 비교 대상이 되는 최근 매수 패턴 기간(거래일) */
const STOP_PATTERN_DAYS = 5
const BREAKOUT_RATIO = 0.01
const STOP_RATIO = 0.98
const ZONE_RATIO = 0.02

export function summarizeLevels(
  prices: readonly DailyPrice[],
  analysis: ChartAnalysis,
  t: number = prices.length - 1,
  params: typeof CHART_PARAMS = CHART_PARAMS
): LevelSummary {
  const close = prices[t].close
  const today = computeLevels(prices, t)
  const yesterday = t > 0 ? computeLevels(prices, t - 1) : { supports: [], resistances: [] }
  const volumeOk = (analysis.series.volumeRatio[t] ?? 0) >= params.volConfirm

  const support1 = today.supports[0]?.price ?? null
  const resistance1 = today.resistances[0]?.price ?? null

  // 최근 5거래일 안의 무효가 아닌 매수 패턴 중 마지막 것. 참조 구현처럼 확인된 패턴만 최저가를 가진다
  const recentBuy = analysis.patterns
    .filter((event) => event.side === "buy" && event.status !== "invalid" && event.index >= t - STOP_PATTERN_DAYS && event.index <= t)
    .at(-1)
  let stop = support1 !== null ? support1 * STOP_RATIO : null
  if (stop !== null && recentBuy?.status === "confirmed") stop = Math.min(stop, recentBuy.low)

  const rewardRisk =
    support1 !== null && resistance1 !== null && stop !== null && close > stop
      ? (resistance1 - close) / (close - stop)
      : null

  return {
    ...today,
    support1,
    resistance1,
    stop,
    rewardRisk,
    breakouts: yesterday.resistances.filter((zone) => close > zone.price * (1 + BREAKOUT_RATIO) && volumeOk),
    breakdowns: yesterday.supports.filter((zone) => close < zone.price * (1 - BREAKOUT_RATIO)),
    buyZone: support1 !== null ? [support1, support1 * (1 + ZONE_RATIO)] : null,
    sellZone: resistance1 !== null ? [resistance1 * (1 - ZONE_RATIO), resistance1] : null,
  }
}

