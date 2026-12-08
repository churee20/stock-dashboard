import { TrendSignalViewContainer } from "@/components/trend-signal/trend-signal-view-container"
import { getTrendSignalViewData } from "@/lib/trend-signal/service"

interface TrendSignalPageProps {
  searchParams: Promise<{ intraday?: string | string[] }>
}

export default async function TrendSignalPage({ searchParams }: TrendSignalPageProps) {
  const { intraday } = await searchParams
  // 장중 가격 포함은 ?intraday=1 일 때만 (기본은 확정 종가만)
  const data = await getTrendSignalViewData({ includeIntraday: intraday === "1" })

  return (
    <div className="container mx-auto flex flex-col gap-4 px-4 py-8">
      <h1 className="text-2xl font-semibold text-foreground">매수/매도 분석</h1>
      <TrendSignalViewContainer data={data} />
    </div>
  )
}
