import type { DailyPrice } from "@/lib/types/trend-signal"

// 지지·저항 가격대 (차트·캔들 지침 2-4). 지침 7장 참조 구현의 levels()와 같은 결과를 낸다.

/** 지지·저항 파라미터 (지침 7장 P: pivot, srLook, merge) */
export const LEVEL_PARAMS = {
  /** 스윙 판정 반경: i−k ~ i+k 구간의 최고가·최저가 */
  pivotRadius: 5,
  /** 탐색 범위 (거래일) */
  lookback: 120,
  /** 묶기 기준: 그룹 첫 원소 대비 이 비율 이내면 같은 그룹 */
  mergeRatio: 0.015,
  /** 종가 위·아래로 각각 남기는 가격대 수 */
  maxZones: 3,
} as const

/** 가격대 1개. strength는 묶인 스윙 수 */
export interface PriceZone {
  price: number
  strength: number
}

export interface PriceLevels {
  /** 종가 아래, 가까운 순 (S1이 첫 번째) */
  supports: PriceZone[]
  /** 종가 위, 가까운 순 (R1이 첫 번째) */
  resistances: PriceZone[]
}

// 고가·저가가 없는 날은 종가로 대신한다 (OHLCV가 모두 저장된 데이터에서는 쓰이지 않음)
const highOf = (price: DailyPrice) => price.high ?? price.close
const lowOf = (price: DailyPrice) => price.low ?? price.close

/**
 * t 시점의 스윙 가격 목록. i ≤ t−k인 것만 써서 미래 데이터를 쓰지 않는다.
 * 탐색 범위: i ∈ [max(k, t−lookback+1), t−k]
 */
export function findSwingPrices(
  prices: readonly DailyPrice[],
  t: number,
  params: typeof LEVEL_PARAMS = LEVEL_PARAMS
): number[] {
  const k = params.pivotRadius
  const swings: number[] = []
  for (let i = Math.max(k, t - params.lookback + 1); i <= t - k; i++) {
    const window = prices.slice(i - k, i + k + 1)
    if (highOf(prices[i]) === Math.max(...window.map(highOf))) swings.push(highOf(prices[i]))
    if (lowOf(prices[i]) === Math.min(...window.map(lowOf))) swings.push(lowOf(prices[i]))
  }
  return swings
}

/** 스윙 가격을 오름차순으로 묶는다. 대표 가격은 평균, 강도는 원소 수 */
export function clusterSwingPrices(
  swings: readonly number[],
  mergeRatio: number = LEVEL_PARAMS.mergeRatio
): PriceZone[] {
  const sorted = [...swings].sort((a, b) => a - b)
  const groups: number[][] = []
  let group: number[] = []
  for (const price of sorted) {
    if (group.length > 0 && (price - group[0]) / group[0] > mergeRatio) {
      groups.push(group)
      group = []
    }
    group.push(price)
  }
  if (group.length > 0) groups.push(group)

  return groups.map((items) => ({
    price: items.reduce((sum, value) => sum + value, 0) / items.length,
    strength: items.length,
  }))
}

/** 가격대를 기준가(보통 t 종가) 아래 지지·위 저항으로 나눈다 */
export function splitZones(
  zones: readonly PriceZone[],
  reference: number,
  maxZones: number = LEVEL_PARAMS.maxZones
): PriceLevels {
  return {
    supports: zones
      .filter((zone) => zone.price < reference)
      .sort((a, b) => b.price - a.price)
      .slice(0, maxZones),
    resistances: zones
      .filter((zone) => zone.price > reference)
      .sort((a, b) => a.price - b.price)
      .slice(0, maxZones),
  }
}

/** t 시점의 지지·저항 (기준가 생략 시 t 종가) */
export function computeLevels(
  prices: readonly DailyPrice[],
  t: number,
  reference: number = prices[t].close,
  params: typeof LEVEL_PARAMS = LEVEL_PARAMS
): PriceLevels {
  const zones = clusterSwingPrices(findSwingPrices(prices, t, params), params.mergeRatio)
  return splitZones(zones, reference, params.maxZones)
}
