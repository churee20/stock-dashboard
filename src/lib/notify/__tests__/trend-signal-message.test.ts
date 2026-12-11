import { describe, expect, it } from "vitest"

import { buildMarketMessage, buildTrendSignalMessages, TREND_MESSAGE_MAX_LENGTH } from "@/lib/notify/trend-signal-message"
import krPrices from "@/lib/trend-signal/__fixtures__/prices-20261208.json"
import usPrices from "@/lib/trend-signal/__fixtures__/prices-us-20261207.json"
import { trendSignalConfig } from "@/lib/trend-signal/config"
import { buildTickerView, groupByMarket } from "@/lib/trend-signal/view-model"
import type { DailyPrice, TickerView, TrendSignalViewData } from "@/lib/types/trend-signal"

const fixtures: Record<string, DailyPrice[]> = { ...krPrices, ...usPrices }

function viewData(until?: string): TrendSignalViewData {
  const tickers = trendSignalConfig.tickers.map((ticker) =>
    buildTickerView(
      ticker,
      fixtures[ticker.code].filter((price) => !until || price.date <= until),
      trendSignalConfig,
      "trend"
    )
  )
  return {
    startDate: trendSignalConfig.startDate,
    params: trendSignalConfig,
    rule: "trend",
    includeIntraday: false,
    markets: groupByMarket(tickers),
  }
}

// 시장 요약 형식 (012-13d부터 미국 시장 요약에 사용, 추세 규칙 기준)
describe("buildTrendSignalMessages", () => {
  const messages = buildTrendSignalMessages(viewData())

  it("시장별 1건(국내, 미국), 모두 200자 이내", () => {
    expect(messages).toHaveLength(2)
    for (const message of messages) expect(message.length).toBeLessThanOrEqual(TREND_MESSAGE_MAX_LENGTH)
    expect(messages[0]).toMatch(/^📈 매수\/매도 분석 · 국내 12\/08/)
    expect(messages[1]).toMatch(/^📈 매수\/매도 분석 · 미국 12\/07/)
  })

  it("국내는 2줄 형식: 짧은 이름·가격·등락률, 추세 상태", () => {
    const [kr] = messages
    expect(kr).toContain("삼성전자 183,800원")
    expect(kr).toContain("TIGER반도체 26,075원")
    expect(kr).toContain("\n 관망")
  })

  it("미국 6종목도 모든 종목이 들어간다", () => {
    for (const code of ["QLD", "USD", "SOXL", "SOXX", "QQQM", "SPYM"]) expect(messages[1]).toContain(code)
  })

  it("기준일에 난 개별 신호만 표시한다 (12/4 삼성전자: 5일선 이탈·20일선 이탈)", () => {
    const [kr] = buildTrendSignalMessages(viewData("2026-12-04"))
    expect(kr).toMatch(/삼성전자[^\n]*\n[^\n]*5일선 이탈·20일선 이탈/)
  })

  it("추세 매수/매도 신호가 난 날은 이모지로 강조", () => {
    // 삼성전자 마지막 추세 매도 신호일 2026-10-08
    const [kr] = buildTrendSignalMessages(viewData("2026-10-08"))
    expect(kr).toMatch(/삼성전자[^\n]*\n 🔵매도 신호/)
  })

  it("길면 압축하고, 그래도 넘치면 말줄임으로 자른다", () => {
    const base = viewData().markets[1]
    const many: TickerView[] = Array.from({ length: 20 }, (_, index) => ({
      ...base.tickers[0],
      shortName: `종목${index}`,
    }))
    const message = buildMarketMessage({ ...base, tickers: many })
    expect(message.length).toBe(TREND_MESSAGE_MAX_LENGTH)
    expect(message.endsWith("…")).toBe(true)
  })

  it("계산 실패 종목은 안내 문구로 표시", () => {
    const base = viewData().markets[0]
    const broken: TickerView = { ...base.tickers[0], summary: null, message: "계산 중 오류가 발생했습니다." }
    expect(buildMarketMessage({ ...base, tickers: [broken] })).toContain("TIGER반도체 계산 중 오류가 발생했습니다.")
  })
})
