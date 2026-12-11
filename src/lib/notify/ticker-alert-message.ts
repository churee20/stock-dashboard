import {
  ARRANGEMENT_LABELS,
  CANDLE_LABELS,
  GRADE_LABELS,
  PATTERN_LABELS,
  PATTERN_STATUS_LABELS,
  SIDE_LABELS,
  signalReasonLabel,
} from "@/lib/trend-signal/labels"
import type { PatternView, TickerSummary, TickerView } from "@/lib/types/trend-signal"

// 종목 1개의 카카오톡 상세 요약 (차트·캔들 지침 5장, E안+캔들 규칙 기준)

/** 카카오 "나에게 보내기" 텍스트 최대 길이 */
export const TICKER_ALERT_MAX_LENGTH = 200

/** "패턴:" 줄에 넣는 확인 패턴의 기간 (확인일이 오늘 포함 최근 5거래일 안) */
const PATTERN_ALERT_DAYS = 5

/** 2026-12-10 → 12/10 */
const monthDay = (date: string) => date.slice(5).replace("-", "/")

/** 가격: 원화는 정수, 달러는 소수 2자리. 천 단위 쉼표 */
function formatNumber(value: number, currency: TickerView["currency"]): string {
  return currency === "KRW"
    ? Math.round(value).toLocaleString("ko-KR")
    : value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/** 종가 대비 % (소수 1자리, 부호 포함) */
function percentFrom(price: number, base: number): string {
  const rate = (price / base - 1) * 100
  return `${rate >= 0 ? "+" : ""}${rate.toFixed(1)}%`
}

/** 상태 줄: 오늘 신호가 났으면 신호와 사유, 아니면 보유 유지 / 관망. 매수 보류면 덧붙인다 */
function stateLine(summary: TickerSummary): string {
  const { trendState } = summary
  const reason = trendState.reason ? `(${signalReasonLabel(trendState.reason)})` : ""
  switch (trendState.kind) {
    case "pendingBuy":
      return `🟢 매수 신호 발생${reason}`
    case "pendingSell":
      return `🔴 매도 신호 발생${reason}`
    case "holding":
      return "⚪ 보유 유지 구간"
    case "watching":
      return `⚪ 관망(현금) 구간${summary.buyBlocked ? "·캔들매도 후 매수보류" : ""}`
  }
}

/** 캔들 줄: 오늘 캔들 유형(필수)·이평 배열·거래량 비율, 저항 돌파·지지 이탈 */
function candleLine(summary: TickerSummary, currency: TickerView["currency"]): string {
  const volume = summary.volumeRatio === null ? "-" : `${summary.volumeRatio.toFixed(1)}배`
  const parts = [
    `캔들 ${CANDLE_LABELS[summary.candle]}`,
    `배열 ${ARRANGEMENT_LABELS[summary.arrangement]}`,
    `거래량 ${volume}`,
    ...summary.levels.breakouts.map((price) => `저항돌파 ${formatNumber(price, currency)}`),
    ...summary.levels.breakdowns.map((price) => `지지이탈 ${formatNumber(price, currency)}`),
  ]
  return parts.join("·")
}

/** 지지·저항 줄: S1·R1과 종가 대비 거리, 손익비. 하나라도 없으면 손익비 생략 */
function levelLine(summary: TickerSummary, currency: TickerView["currency"]): string {
  const { support1, resistance1, rewardRisk } = summary.levels
  const zone = (label: string, price: number | null) =>
    price === null ? `${label} 없음` : `${label} ${formatNumber(price, currency)}(${percentFrom(price, summary.close)})`
  const parts = [zone("지지", support1), zone("저항", resistance1)]
  if (support1 !== null && resistance1 !== null && rewardRisk !== null) {
    const caution = rewardRisk < 1 && summary.trendState.kind === "pendingBuy" ? "(주의)" : ""
    parts.push(`손익비 ${rewardRisk.toFixed(1)}${caution}`)
  }
  return parts.join(" ")
}

/**
 * "패턴:" 줄에 넣을 패턴: 확인일이 최근 5거래일 안인 '중' 이상 확인 패턴, 또는 오늘 나온 확인 대기 패턴.
 * 여럿이면 가장 최근 패턴 하나. dates는 표시 기간 거래일(오름차순)이다.
 */
export function selectAlertPattern(summary: TickerSummary, dates: readonly string[]): PatternView | null {
  const lastIndex = dates.length - 1
  const ageOf = (date: string | null) => (date === null ? Infinity : lastIndex - dates.lastIndexOf(date))
  return (
    summary.recentPatterns.find(
      (pattern) =>
        (pattern.status === "pending" && pattern.date === summary.date) ||
        (pattern.status === "confirmed" &&
          (pattern.grade === "strong" || pattern.grade === "medium") &&
          ageOf(pattern.confirmDate) < PATTERN_ALERT_DAYS)
    ) ?? null
  )
}

function patternLine(pattern: PatternView | null): string {
  if (!pattern) return "패턴: 특이 패턴 없음"
  const status = PATTERN_STATUS_LABELS[pattern.status] + (pattern.grade ? `·${GRADE_LABELS[pattern.grade]}` : "")
  return `패턴: ${monthDay(pattern.date)} ${PATTERN_LABELS[pattern.name]}(${SIDE_LABELS[pattern.side]}) ${status}`
}

/**
 * 종목 상세 요약 (지침 5장 형식, 200자 이내).
 * 200자를 넘으면 ※ 줄 → "20일선 대비" 줄 순으로 빼고, 그래도 넘치면 말줄임으로 자른다. 캔들 줄은 빼지 않는다.
 */
export function buildTickerAlertMessage(ticker: TickerView, name: string = ticker.shortName): string {
  const { summary, currency } = ticker
  if (!summary) return dataFailureMessage(name)

  const price = (value: number | null) => (value === null ? "-" : formatNumber(value, currency))
  const header = `[${name} ${monthDay(summary.date)}]`
  const priceLine = `종가 ${price(summary.close)} / 5일선 ${price(summary.ma5)} / 20일선 ${price(summary.ma20)}`
  const ma20Line = summary.ma20 === null ? null : `20일선 대비 ${percentFrom(summary.close, summary.ma20)}`
  const pattern = selectAlertPattern(
    summary,
    ticker.points.map((point) => point.date)
  )
  const note = "※ 데이터 지연 가능"

  const build = (lines: Array<string | null>) => lines.filter((line): line is string => line !== null).join("\n")
  const core = [header, stateLine(summary), priceLine]
  const tail = [candleLine(summary, currency), levelLine(summary, currency), patternLine(pattern)]
  const steps = [
    build([...core, ma20Line, ...tail, note]),
    build([...core, ma20Line, ...tail]),
    build([...core, ...tail]),
  ]
  const fit = steps.find((message) => message.length <= TICKER_ALERT_MAX_LENGTH)
  return fit ?? `${steps[steps.length - 1].slice(0, TICKER_ALERT_MAX_LENGTH - 1)}…`
}

/** 데이터 조회·계산 실패 안내 (지침 5장) */
export function dataFailureMessage(name: string): string {
  return `[${name}] 오늘 데이터 조회 실패 — 직접 확인 필요`
}
