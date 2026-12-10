import { describe, expect, it } from "vitest"

import { classifyCandles } from "@/lib/trend-signal/candles"
import type { DailyPrice } from "@/lib/types/trend-signal"

// 몸통 4짜리 양봉 10개 (평균 몸통 4) 뒤에 판정할 캔들을 붙인다
function withHistory(target: Omit<DailyPrice, "date">): DailyPrice[] {
  const history: DailyPrice[] = Array.from({ length: 10 }, (_, index) => ({
    date: `2026-01-${String(index + 1).padStart(2, "0")}`,
    open: 100,
    high: 106,
    low: 99,
    close: 104,
  }))
  return [...history, { date: "2026-01-20", ...target }]
}

function lastType(target: Omit<DailyPrice, "date">) {
  const types = classifyCandles(withHistory(target))
  return types[types.length - 1]
}

describe("classifyCandles (지침 2-1)", () => {
  it("도지: body ≤ 0.1 × range", () => {
    expect(lastType({ open: 100, high: 105, low: 95, close: 100.5 })).toBe("doji")
  })

  it("장대양봉·장대음봉: body ≥ 1.5 × avgBody 그리고 ≥ 0.6 × range", () => {
    expect(lastType({ open: 100, high: 107, low: 99.5, close: 106.5 })).toBe("longBull")
    expect(lastType({ open: 106.5, high: 107, low: 99.5, close: 100 })).toBe("longBear")
  })

  it("몸통이 커도 range 대비 0.6 미만이면 일반 양봉", () => {
    // body 6 ≥ 1.5×4 이지만 range 12 × 0.6 = 7.2 > 6
    expect(lastType({ open: 100, high: 110, low: 98, close: 106 })).toBe("bull")
  })

  it("양봉·음봉 (C = O는 도지로 먼저 걸리므로 C ≥ O 양봉 규칙은 도지 다음)", () => {
    expect(lastType({ open: 100, high: 104, low: 99, close: 103 })).toBe("bull")
    expect(lastType({ open: 103, high: 104, low: 99, close: 100 })).toBe("bear")
  })

  it("OHLC가 없거나 맞지 않거나 range = 0이면 판정제외", () => {
    expect(lastType({ close: 100 })).toBe("excluded")
    expect(lastType({ open: 100, high: 101, low: 99, close: 102 })).toBe("excluded")
    expect(lastType({ open: 100, high: 100, low: 100, close: 100 })).toBe("excluded")
  })

  it("평균 몸통을 계산할 수 없으면(10일 미만, 시가 누락) 장대가 아니라 양봉·음봉", () => {
    const short = classifyCandles([{ date: "2026-01-01", open: 100, high: 120, low: 99, close: 119 }])
    expect(short).toEqual(["bull"])

    const missing = withHistory({ open: 100, high: 107, low: 99.5, close: 106.5 })
    missing[3] = { ...missing[3], open: null }
    expect(classifyCandles(missing)[10]).toBe("bull")
  })
})
