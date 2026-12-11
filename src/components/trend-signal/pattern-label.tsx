import { GRADE_LABELS, PATTERN_LABELS, PATTERN_STATUS_LABELS, SIDE_LABELS } from "@/lib/trend-signal/labels"
import type { PatternView } from "@/lib/types/trend-signal"
import { cn } from "@/lib/utils"

interface PatternLabelProps {
  pattern: PatternView
  /** 패턴일(MM/DD)을 앞에 붙일지 */
  showDate?: boolean
  className?: string
}

/** "12/04 하락장악(매도) 확인·중" 형식. 앱 색 규칙(D2): 매수 패턴 = 빨강, 매도 패턴 = 파랑, 무효 = 보조색 */
export function PatternLabel({ pattern, showDate = false, className }: PatternLabelProps) {
  const color =
    pattern.status === "invalid"
      ? "text-muted-foreground line-through"
      : pattern.side === "buy"
        ? "text-profit-positive"
        : "text-profit-negative"
  const status = PATTERN_STATUS_LABELS[pattern.status] + (pattern.grade ? `·${GRADE_LABELS[pattern.grade]}` : "")

  return (
    <span className={cn("whitespace-nowrap", className)}>
      {showDate && (
        <span className="mr-1 tabular-nums text-muted-foreground">{pattern.date.slice(5).replace("-", "/")}</span>
      )}
      <span className={cn("font-medium", color)}>
        {PATTERN_LABELS[pattern.name]}({SIDE_LABELS[pattern.side]})
      </span>
      <span className="ml-1 text-muted-foreground">{status}</span>
    </span>
  )
}
