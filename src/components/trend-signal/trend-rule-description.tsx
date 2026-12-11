import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import type { StrategyRuleKind, TrendSignalParams } from "@/lib/types/trend-signal"

interface TrendRuleDescriptionProps {
  /** 화면에 적용 중인 매매 규칙 */
  rule: StrategyRuleKind
  startDate: string
  params: TrendSignalParams
  includeIntraday: boolean
}

const toPercent = (ratio: number) => `${(ratio * 100).toFixed(1).replace(/\.0$/, "")}%`

function RuleHeading({ title, active }: { title: string; active: boolean }) {
  return (
    <h3 className="flex items-center gap-2 font-medium">
      {title}
      {active && <Badge>적용 중</Badge>}
    </h3>
  )
}

// 설명 영역 (요구사항 8-4): 규칙 정의, 파라미터, 장중 가격 포함 여부, 투자 권유 아님
export function TrendRuleDescription({ rule, startDate, params, includeIntraday }: TrendRuleDescriptionProps) {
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
          <h3 className="font-medium">차트 분석 (매매 규칙과 관계없이 표시)</h3>
          <ul className="list-disc pl-5 text-muted-foreground">
            <li>캔들: 도지 → 장대양봉/장대음봉(몸통이 직전 10거래일 평균의 1.5배 이상이고 고저폭의 60% 이상) → 양봉/음봉 순으로 판정</li>
            <li>이평 배열: 정배열 MA5 &gt; MA20 &gt; MA60 그리고 MA20 상승 / 역배열은 반대 / 그 외 혼조</li>
            <li>거래량: 오늘 거래량 ÷ 어제까지 20거래일 평균. 1.2배 이상이면 거래량 확인</li>
            <li>
              지지·저항: 최근 120거래일의 스윙 고점·저점(앞뒤 5거래일 중 최고·최저)을 1.5% 안에서 묶은 가격대.
              종가 아래 가장 가까운 것이 S1, 위가 R1. 손절 기준 S1 × 0.98, 손익비 (R1 − 종가) ÷ (종가 − 손절)
            </li>
            <li>
              캔들 패턴: 샛별·석별·상승장악·하락장악·망치·유성. 다음 거래일 종가로 확인/무효를 정하고, 위치·거래량·추세 맥락
              점수로 강·중·약 등급을 매김 (차트의 ◆, 채움 = 확인)
            </li>
          </ul>
        </section>

        <section className="flex flex-col gap-1">
          <RuleHeading title="E안+캔들 규칙" active={rule === "ePlanCandle"} />
          <ul className="list-disc pl-5 text-muted-foreground">
            <li>
              매수: ① 이평 — 종가 &gt; MA{shortMa} 그리고 종가 &gt; MA{longMa} (최근 5거래일 안에 확인된 &apos;중&apos;
              이상 캔들 매도가 있으면 보류) ② 캔들 — 상승 추세이고 종가 &gt; MA{longMa}이며 오늘 &apos;중&apos; 이상
              캔들 매수 확인
            </li>
            <li>매도: ① 20일선 이탈 — 종가 &lt; MA{longMa} ② 캔들 — 오늘 &apos;중&apos; 이상 캔들 매도 확인</li>
            <li>신호 매매 시점·백테스트 가정은 추세 규칙과 같음</li>
          </ul>
        </section>

        <section className="flex flex-col gap-1">
          <RuleHeading title="추세 규칙" active={rule === "trend"} />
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
