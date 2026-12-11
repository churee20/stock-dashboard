import { sendKakaoMemo } from "@/lib/notify/kakao"
import { buildTickerAlertMessage, dataFailureMessage } from "@/lib/notify/ticker-alert-message"
import { buildMarketMessage } from "@/lib/notify/trend-signal-message"
import type { NotifyResult } from "@/lib/notify/types"
import { trendSignalConfig } from "@/lib/trend-signal/config"
import { getMarketClock } from "@/lib/trend-signal/market-clock"
import { getTrendSignalViewData } from "@/lib/trend-signal/service"
import type { StrategyRuleKind, TickerView, TrendSignalConfig, TrendSignalViewData } from "@/lib/types/trend-signal"

export interface TrendSignalNotifyDeps {
  getViewData: (now: Date, rule: StrategyRuleKind) => Promise<TrendSignalViewData>
  sendKakao: (message: string) => Promise<NotifyResult>
}

export interface TrendSignalNotifyResult {
  /** 보낸(또는 dryRun이면 보낼) 메시지 */
  messages: string[]
  /** 메시지별 전송 결과 (dryRun이면 빈 배열) */
  results: NotifyResult[]
  /** 데이터 조회·메시지 생성 단계 오류 */
  error?: string
}

const defaultDeps: TrendSignalNotifyDeps = {
  // 알림은 확정 종가 기준 (장중 옵션 없음)
  getViewData: (now, rule) => getTrendSignalViewData({ now, rule }),
  sendKakao: sendKakaoMemo,
}

function findTicker(data: TrendSignalViewData, code: string): TickerView | undefined {
  return data.markets.flatMap((market) => market.tickers).find((ticker) => ticker.code === code)
}

/**
 * 상세 알림 1건 (지침 5장). 보낼 것이 없으면 null.
 * - 계산 실패(summary 없음) → 조회 실패 안내
 * - 최신 데이터 날짜 ≠ 시장 현지 오늘: 같은 시장의 다른 종목은 오늘 데이터가 있으면 이 종목만 실패 → 조회 실패 안내,
 *   시장 전체에 오늘 데이터가 없으면 휴장일 → 보내지 않음
 */
function detailMessage(
  data: TrendSignalViewData,
  detail: TrendSignalConfig["notify"]["detailTickers"][number],
  now: Date,
  config: TrendSignalConfig
): string | null {
  const ticker = findTicker(data, detail.code)
  if (!ticker) return dataFailureMessage(detail.name)
  if (!ticker.summary) return dataFailureMessage(detail.name)

  const today = getMarketClock(now, config.markets[ticker.market]).localDate
  if (ticker.summary.date !== today) {
    const market = data.markets.find((m) => m.market === ticker.market)
    const marketHasToday = market?.tickers.some((t) => t.summary?.date === today) ?? false
    return marketHasToday ? dataFailureMessage(detail.name) : null
  }
  return buildTickerAlertMessage(ticker, detail.name)
}

/**
 * 보낼 메시지 목록: 상세 종목(E안+캔들 기준) → 요약 시장(기존 형식·추세 규칙) 순.
 */
export function buildNotificationMessages(
  detailData: TrendSignalViewData,
  summaryData: TrendSignalViewData,
  now: Date,
  config: TrendSignalConfig = trendSignalConfig
): string[] {
  const details = config.notify.detailTickers
    .map((detail) => detailMessage(detailData, detail, now, config))
    .filter((message): message is string => message !== null)
  const summaries = summaryData.markets
    .filter((market) => config.notify.summaryMarkets.includes(market.market) && market.tickers.length > 0)
    .map(buildMarketMessage)
  return [...details, ...summaries]
}

/**
 * 매수/매도 분석 요약을 카카오톡 "나에게 보내기"로 전송한다 (Task 012-10, 012-13d).
 * 화면과 같은 계산 결과를 쓰고, 메시지를 순서대로 보낸다.
 * 어떤 단계가 실패해도 예외를 던지지 않고 결과 객체로 돌려준다 (기존 수집·알림에 영향 없음).
 */
export async function sendTrendSignalNotification(
  now: Date,
  options: { dryRun?: boolean; deps?: TrendSignalNotifyDeps; config?: TrendSignalConfig } = {}
): Promise<TrendSignalNotifyResult> {
  const { dryRun = false, deps = defaultDeps, config = trendSignalConfig } = options

  let messages: string[]
  try {
    const [detailData, summaryData] = await Promise.all([
      deps.getViewData(now, "ePlanCandle"),
      deps.getViewData(now, "trend"),
    ])
    messages = buildNotificationMessages(detailData, summaryData, now, config)
  } catch (error) {
    console.error("[trend-signal-notify] 메시지 생성 실패:", error)
    // 상세 종목은 조회 실패를 알린다 (지침 5장)
    return {
      ...(await sendMessages(
        config.notify.detailTickers.map((detail) => dataFailureMessage(detail.name)),
        dryRun,
        deps
      )),
      error: String(error),
    }
  }

  return sendMessages(messages, dryRun, deps)
}

// 카카오톡에서 정해진 순서로 보이도록 순차 전송. 한 건이 실패해도 다음 건은 보낸다
async function sendMessages(
  messages: string[],
  dryRun: boolean,
  deps: TrendSignalNotifyDeps
): Promise<TrendSignalNotifyResult> {
  if (dryRun) return { messages, results: [] }
  const results: NotifyResult[] = []
  for (const message of messages) {
    try {
      results.push(await deps.sendKakao(message))
    } catch (error) {
      results.push({ success: false, error: String(error) })
    }
  }
  return { messages, results }
}
