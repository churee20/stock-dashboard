import { formatPrice } from "@/lib/format/round"
import { SIGNAL_LABELS } from "@/lib/trend-signal/labels"
import type {
  MarketView,
  SignalKind,
  TickerView,
  TrendSignalViewData,
  TrendStateKind,
} from "@/lib/types/trend-signal"

// 카카오 "나에게 보내기" 텍스트 템플릿 최대 길이 (기존 실적 알림과 같은 기준)
export const TREND_MESSAGE_MAX_LENGTH = 200

// 추세 상태: 매수/매도 신호가 난 날(다음 거래일 매매 예정)은 이모지로 강조
const STATE_LABELS: Record<TrendStateKind, string> = {
  holding: "보유",
  watching: "관망",
  pendingBuy: "🔴매수 신호",
  pendingSell: "🔵매도 신호",
}

// 압축 단계에서 쓰는 짧은 신호 이름
const SHORT_SIGNAL_LABELS: Record<SignalKind, string> = {
  buy5: "5선매수",
  break5: "5선이탈",
  up20: "20선돌파",
  break20: "20선이탈",
  trendBuy: "추세매수",
  trendSell: "추세매도",
}

/** 메시지 압축 단계: 길이를 넘으면 다음 단계로 줄인다 */
type Detail = "full" | "compact" | "noPrice" | "stateOnly"
const DETAIL_STEPS: readonly Detail[] = ["full", "compact", "noPrice", "stateOnly"]

function formatChange(rate: number | null): string {
  if (rate === null) return ""
  const percent = (rate * 100).toFixed(1)
  return rate > 0 ? `+${percent}%` : `${percent}%`
}

/** 기준일(카드의 마지막 날)에 난 개별 신호. 추세 매수/매도는 상태 라벨로 표시하므로 제외 */
function todaySignals(ticker: TickerView): SignalKind[] {
  const { summary } = ticker
  if (!summary?.latestSignal || summary.latestSignal.date !== summary.date) return []
  return summary.latestSignal.signals.filter((kind) => kind !== "trendBuy" && kind !== "trendSell")
}

function tickerLines(ticker: TickerView, detail: Detail): string {
  const { summary } = ticker
  if (!summary) return `${ticker.shortName} ${ticker.message ?? "데이터 없음"}`

  const change = formatChange(summary.changeRate)
  const price = formatPrice(summary.close, ticker.currency)
  const state = STATE_LABELS[summary.trendState.kind]
  const signals = todaySignals(ticker)

  if (detail === "full") {
    const signalText = signals.map((kind) => SIGNAL_LABELS[kind]).join("·")
    return [`${ticker.shortName} ${price} ${change}`.trim(), ` ${state}${signalText ? ` | ${signalText}` : ""}`].join(
      "\n"
    )
  }

  const shortSignals = detail === "stateOnly" ? "" : signals.map((kind) => SHORT_SIGNAL_LABELS[kind]).join("·")
  const head = detail === "compact" ? `${ticker.shortName} ${price} ${change}` : `${ticker.shortName} ${change}`
  return [head.trim(), state, shortSignals].filter(Boolean).join(" ")
}

function marketHeader(market: MarketView): string {
  // 2026-12-08 → 12/08
  const date = market.lastDate ? market.lastDate.slice(5).replace("-", "/") : "-"
  return `📈 매수/매도 분석 · ${market.label} ${date}`
}

/**
 * 시장 하나의 카카오톡 메시지 (200자 이내).
 * 길면 2줄 → 1줄 → 가격 생략 → 신호 생략 순으로 줄이고, 그래도 넘치면 말줄임으로 자른다.
 */
export function buildMarketMessage(market: MarketView): string {
  const header = marketHeader(market)

  for (const detail of DETAIL_STEPS) {
    const message = [header, ...market.tickers.map((ticker) => tickerLines(ticker, detail))].join("\n")
    if (message.length <= TREND_MESSAGE_MAX_LENGTH) return message
  }

  const last = [header, ...market.tickers.map((ticker) => tickerLines(ticker, "stateOnly"))].join("\n")
  return `${last.slice(0, TREND_MESSAGE_MAX_LENGTH - 1)}…`
}

/** 시장별 메시지 목록 (국내, 미국 순서 = 설정 순서). 종목이 없는 시장은 보내지 않는다 */
export function buildTrendSignalMessages(data: TrendSignalViewData): string[] {
  return data.markets.filter((market) => market.tickers.length > 0).map(buildMarketMessage)
}
