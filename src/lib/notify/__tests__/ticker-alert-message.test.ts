import { describe, expect, it } from "vitest"

import { buildTickerAlertMessage, selectAlertPattern, TICKER_ALERT_MAX_LENGTH } from "@/lib/notify/ticker-alert-message"
import { buildNotificationMessages, sendTrendSignalNotification } from "@/lib/notify/trend-signal-notify"
import tigerPrices from "@/lib/trend-signal/__fixtures__/tiger-ohlcv-20261210.json"
import usPrices from "@/lib/trend-signal/__fixtures__/prices-us-20261207.json"
import { trendSignalConfig } from "@/lib/trend-signal/config"
import { buildTickerView, groupByMarket } from "@/lib/trend-signal/view-model"
import type { DailyPrice, StrategyRuleKind, TickerView, TrendSignalViewData } from "@/lib/types/trend-signal"

// 012-13d: TIGER 반도체TOP10 상세 1통(지침 5장, E안+캔들) + 미국 요약 1통(기존 형식, 추세 규칙)
const tiger = tigerPrices as DailyPrice[]
const us = usPrices as Record<string, DailyPrice[]>
const tigerConfig = trendSignalConfig.tickers.find((t) => t.code === "396500")!

/** 2026-12-10 16:30 KST (국내 확정 후 cron 시각대) */
const NOW = new Date("2026-12-10T07:30:00Z")

function viewData(rule: StrategyRuleKind, until?: string): TrendSignalViewData {
  const cut = (prices: DailyPrice[]) => prices.filter((price) => !until || price.date <= until)
  const tickers = trendSignalConfig.tickers
    .filter((ticker) => ticker.code === "396500" || ticker.market === "US")
    .map((ticker) =>
      buildTickerView(ticker, cut(ticker.code === "396500" ? tiger : us[ticker.code]), trendSignalConfig, rule)
    )
  return {
    startDate: trendSignalConfig.startDate,
    params: trendSignalConfig,
    rule,
    includeIntraday: false,
    markets: groupByMarket(tickers),
  }
}

describe("buildTickerAlertMessage (지침 5장)", () => {
  const view = buildTickerView(tigerConfig, tiger, trendSignalConfig, "ePlanCandle")
  const message = buildTickerAlertMessage(view, "TIGER반도체TOP10")

  it("12/10 확정 종가 기준 메시지", () => {
    expect(message).toBe(
      [
        "[TIGER반도체TOP10 12/10]",
        "⚪ 관망(현금) 구간·캔들매도 후 매수보류",
        "종가 26,510 / 5일선 26,352 / 20일선 25,699",
        "20일선 대비 +3.2%",
        "캔들 음봉·배열 혼조·거래량 0.8배",
        "지지 25,055(-5.5%) 저항 27,045(+2.0%) 손익비 0.3",
        "패턴: 12/04 하락장악(매도) 확인·중",
        "※ 데이터 지연 가능",
      ].join("\n")
    )
    expect(message.length).toBeLessThanOrEqual(TICKER_ALERT_MAX_LENGTH)
  })

  it("확인 패턴은 확인일이 최근 5거래일 안일 때만 (12/14 이후면 12/07 확인은 제외)", () => {
    const dates = view.points.map((point) => point.date)
    expect(selectAlertPattern(view.summary!, dates)?.date).toBe("2026-12-04")
    // 12/07 확인일이 6거래일 전이 되도록 날짜 2개를 더 붙인 것처럼 계산
    expect(selectAlertPattern(view.summary!, [...dates, "2026-12-11", "2026-12-14"])).toBeNull()
  })

  it("매수 신호일: 🟢 상태 줄, 손익비 1 미만이면 (주의)", () => {
    const summary = view.summary!
    const buy: TickerView = {
      ...view,
      summary: { ...summary, buyBlocked: false, trendState: { kind: "pendingBuy", signalDate: summary.date, reason: { kind: "ma" } } },
    }
    const text = buildTickerAlertMessage(buy, "TIGER반도체TOP10")
    expect(text).toContain("\n🟢 매수 신호 발생(이평)\n")
    expect(text).toContain("손익비 0.3(주의)")
  })

  it("지지·저항이 없으면 '없음'으로 쓰고 손익비를 생략, 돌파는 캔들 줄 끝에", () => {
    const summary = view.summary!
    const noLevels: TickerView = {
      ...view,
      summary: {
        ...summary,
        levels: { ...summary.levels, support1: null, rewardRisk: null, breakouts: [27045] },
      },
    }
    const text = buildTickerAlertMessage(noLevels, "TIGER반도체TOP10")
    expect(text).toContain("지지 없음 저항 27,045(+2.0%)\n")
    expect(text).not.toContain("손익비")
    expect(text).toContain("거래량 0.8배·저항돌파 27,045\n")
  })

  it("200자를 넘으면 ※ 줄부터 빼고, 캔들 줄은 남긴다", () => {
    const text = buildTickerAlertMessage(view, "아주긴종목이름".repeat(4))
    expect(text.length).toBeLessThanOrEqual(TICKER_ALERT_MAX_LENGTH)
    expect(text).not.toContain("※")
    expect(text).toContain("캔들 음봉")
  })
})

describe("buildNotificationMessages", () => {
  it("TIGER 상세 1통 → 미국 요약 1통", () => {
    const messages = buildNotificationMessages(viewData("ePlanCandle"), viewData("trend"), NOW)
    expect(messages).toHaveLength(2)
    expect(messages[0]).toMatch(/^\[TIGER반도체TOP10 12\/10\]/)
    expect(messages[1]).toMatch(/^📈 매수\/매도 분석 · 미국 12\/07/)
    expect(messages[1]).not.toContain("TIGER")
  })

  it("휴장일(국내 오늘 데이터 없음)은 TIGER를 보내지 않는다", () => {
    const holiday = new Date("2026-12-11T07:30:00Z")
    const messages = buildNotificationMessages(viewData("ePlanCandle"), viewData("trend"), holiday)
    expect(messages).toHaveLength(1)
    expect(messages[0]).toContain("미국")
  })

  it("계산 실패면 조회 실패 안내", () => {
    const data = viewData("ePlanCandle")
    const broken: TrendSignalViewData = {
      ...data,
      markets: data.markets.map((market) => ({
        ...market,
        tickers: market.tickers.map((ticker) => (ticker.code === "396500" ? { ...ticker, summary: null } : ticker)),
      })),
    }
    expect(buildNotificationMessages(broken, viewData("trend"), NOW)[0]).toBe(
      "[TIGER반도체TOP10] 오늘 데이터 조회 실패 — 직접 확인 필요"
    )
  })
})

describe("sendTrendSignalNotification", () => {
  const deps = (sent: string[], fail = false) => ({
    getViewData: async (_now: Date, rule: StrategyRuleKind) => viewData(rule),
    sendKakao: async (message: string) => {
      sent.push(message)
      if (fail && sent.length === 1) throw new Error("network")
      return { success: true }
    },
  })

  it("dryRun은 보내지 않고 메시지만 돌려준다", async () => {
    const sent: string[] = []
    const result = await sendTrendSignalNotification(NOW, { dryRun: true, deps: deps(sent) })
    expect(sent).toEqual([])
    expect(result.messages).toHaveLength(2)
    expect(result.results).toEqual([])
  })

  it("TIGER → 미국 순서로 보내고, 한 건 실패해도 다음 건은 보낸다", async () => {
    const sent: string[] = []
    const result = await sendTrendSignalNotification(NOW, { deps: deps(sent, true) })
    expect(sent).toHaveLength(2)
    expect(sent[0]).toContain("TIGER반도체TOP10")
    expect(result.results).toEqual([{ success: false, error: "Error: network" }, { success: true }])
  })

  it("데이터 조회 실패는 예외 없이 error로 돌려주고, TIGER 조회 실패 안내를 보낸다", async () => {
    const sent: string[] = []
    const result = await sendTrendSignalNotification(NOW, {
      deps: {
        getViewData: async () => {
          throw new Error("db down")
        },
        sendKakao: async (message) => (sent.push(message), { success: true }),
      },
    })
    expect(result.error).toBe("Error: db down")
    expect(sent).toEqual(["[TIGER반도체TOP10] 오늘 데이터 조회 실패 — 직접 확인 필요"])
  })
})
