import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import type { TrendSignalParams } from "@/lib/types/trend-signal"

interface TrendRuleDescriptionProps {
  startDate: string
  params: TrendSignalParams
  includeIntraday: boolean
}

const toPercent = (ratio: number) => `${(ratio * 100).toFixed(1).replace(/\.0$/, "")}%`

// 설명 영역 (요구사항 8-4): 규칙 정의, 파라미터, 장중 가격 포함 여부, 투자 권유 아님
export function TrendRuleDescription({ startDate, params, includeIntraday }: TrendRuleDescriptionProps) {
  const { shortMa, longMa, slopeLookback, sellBuffer, feeRate } = params

  return (
    <Card>
      <CardHeader>
        <CardTitle>규칙 설명</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm leading-relaxed">
        <section className="flex flex-col gap-1">
          <h3 className="font-medium">지표</h3>
          <ul className="list-disc pl-5 text-muted-foreground">
            <li>
              MA{shortMa}·MA{longMa}: 오늘을 포함한 최근 {shortMa}·{longMa}거래일 종가의 단순평균
            </li>
            <li>
              상승 추세: MA{longMa}가 {slopeLookback}거래일 전보다 높음 (차트의 연한 배경)
            </li>
          </ul>
        </section>

        <section className="flex flex-col gap-1">
          <h3 className="font-medium">개별 신호 (종가 기준)</h3>
          <ul className="list-disc pl-5 text-muted-foreground">
            <li>5일선 매수: 종가가 MA{shortMa}를 아래에서 위로 돌파한 다음 거래일</li>
            <li>5일선 이탈: 종가가 MA{shortMa} 위에서 아래로 내려감</li>
            <li>20일선 돌파 / 이탈: 종가가 MA{longMa}를 위로 돌파 / 아래로 이탈</li>
          </ul>
        </section>

        <section className="flex flex-col gap-1">
          <h3 className="font-medium">추세 규칙</h3>
          <ul className="list-disc pl-5 text-muted-foreground">
            <li>
              매수: 상승 추세이고 종가 &gt; MA{shortMa} &gt; MA{longMa}
            </li>
            <li>
              매도: 종가 &lt; MA{longMa} × (1 − {toPercent(sellBuffer)})
            </li>
            <li>신호는 그날 종가로 판단하고 다음 거래일 종가에 매매한다고 가정 (같은 날 두 조건이면 매수 우선)</li>
            <li>
              백테스트: {startDate}부터, 수수료·세금 {toPercent(feeRate)}. &quot;그냥 보유&quot;는 시작일 직전 종가에 사서 끝까지 보유한 경우
            </li>
          </ul>
        </section>

        <section className="flex flex-col gap-1">
          <h3 className="font-medium">데이터</h3>
          <ul className="list-disc pl-5 text-muted-foreground">
            <li>Yahoo Finance 수정 종가(액면분할 반영). 국내는 한국 날짜, 미국은 미국 동부 날짜 기준</li>
            <li>
              장중 가격 포함: {includeIntraday ? "포함 (오늘 값은 잠정)" : "제외 (확정 종가만 사용)"}
            </li>
          </ul>
        </section>

        <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
          이 화면은 투자 판단을 돕기 위한 참고 자료이며 투자 권유가 아닙니다. 과거 백테스트 결과는 미래 수익을 보장하지 않습니다.
        </p>
      </CardContent>
    </Card>
  )
}
