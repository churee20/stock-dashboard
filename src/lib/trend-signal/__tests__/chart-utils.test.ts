import { describe, expect, it } from "vitest"

import { indexToPlotX, mergeTrueRanges, monthStartIndices } from "@/lib/trend-signal/chart-utils"

describe("mergeTrueRanges", () => {
  it("연속된 true 구간을 묶는다", () => {
    expect(mergeTrueRanges([false, true, true, false, true])).toEqual([
      { startIndex: 1, endIndex: 2 },
      { startIndex: 4, endIndex: 4 },
    ])
  })

  it("전부 true / 전부 false / 빈 배열", () => {
    expect(mergeTrueRanges([true, true])).toEqual([{ startIndex: 0, endIndex: 1 }])
    expect(mergeTrueRanges([false, false])).toEqual([])
    expect(mergeTrueRanges([])).toEqual([])
  })
})

describe("monthStartIndices", () => {
  it("각 달의 첫 거래일 인덱스", () => {
    expect(monthStartIndices(["2026-01-02", "2026-01-05", "2026-02-02", "2026-02-03", "2026-03-03"])).toEqual([0, 2, 4])
  })
})

describe("indexToPlotX", () => {
  it("순번을 플롯 폭에 고르게 배치", () => {
    expect(indexToPlotX(0, 11, 500)).toBe(0)
    expect(indexToPlotX(5, 11, 500)).toBe(250)
    expect(indexToPlotX(10, 11, 500)).toBe(500)
    expect(indexToPlotX(0, 1, 500)).toBe(250)
  })
})
