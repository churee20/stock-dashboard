import { sendKakaoMemo } from "@/lib/notify/kakao"
import { buildTrendSignalMessages } from "@/lib/notify/trend-signal-message"
import type { NotifyResult } from "@/lib/notify/types"
import { getTrendSignalViewData } from "@/lib/trend-signal/service"
import type { TrendSignalViewData } from "@/lib/types/trend-signal"

export interface TrendSignalNotifyDeps {
  getViewData: (now: Date) => Promise<TrendSignalViewData>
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
  // 카카오톡 새 형식(E안+캔들, 012-13d) 전까지는 기존 추세 규칙 기준으로 보낸다
  getViewData: (now) => getTrendSignalViewData({ now, rule: "trend" }),
  sendKakao: sendKakaoMemo,
}

/**
 * 매수/매도 분석 요약을 카카오톡 "나에게 보내기"로 전송한다 (Task 012-10).
 * 화면과 같은 계산 결과를 쓰고, 시장별 메시지를 순서대로 보낸다.
 * 어떤 단계가 실패해도 예외를 던지지 않고 결과 객체로 돌려준다 (기존 수집·알림에 영향 없음).
 */
export async function sendTrendSignalNotification(
  now: Date,
  options: { dryRun?: boolean; deps?: TrendSignalNotifyDeps } = {}
): Promise<TrendSignalNotifyResult> {
  const { dryRun = false, deps = defaultDeps } = options

  let messages: string[]
  try {
    messages = buildTrendSignalMessages(await deps.getViewData(now))
  } catch (error) {
    console.error("[trend-signal-notify] 메시지 생성 실패:", error)
    return { messages: [], results: [], error: String(error) }
  }

  if (dryRun) return { messages, results: [] }

  // 카카오톡에서 국내 → 미국 순서로 보이도록 순차 전송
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
