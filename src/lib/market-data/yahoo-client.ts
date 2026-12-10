import dayjs from "dayjs"
import utc from "dayjs/plugin/utc"
import { z } from "zod"

dayjs.extend(utc)

// 서버 사이드 전용: Yahoo Finance chart API(비공식) 조회.
// 응답 형식이 바뀌거나 차단될 수 있으므로 zod로 검증하고, 실패하면 원인이 드러나는 메시지로 throw한다.
// 로컬 개발 환경(회사 SSL 검사)에서는 NODE_OPTIONS=--use-system-ca로 실행해야 인증서 오류가 나지 않는다.

const YAHOO_CHART_URL = "https://query1.finance.yahoo.com/v8/finance/chart"
const REQUEST_TIMEOUT_MS = 10_000

const yahooChartResultSchema = z.object({
  meta: z.object({
    symbol: z.string(),
    currency: z.string().nullish(),
    exchangeTimezoneName: z.string(),
    regularMarketPrice: z.number().nullish(),
    regularMarketTime: z.number().nullish(),
  }),
  // 조회 기간에 거래일이 없으면 timestamp/close가 아예 빠진다
  timestamp: z.array(z.number()).optional(),
  indicators: z.object({
    quote: z.array(
      z.object({
        open: z.array(z.number().nullable()).optional(),
        high: z.array(z.number().nullable()).optional(),
        low: z.array(z.number().nullable()).optional(),
        close: z.array(z.number().nullable()).optional(),
        volume: z.array(z.number().nullable()).optional(),
      })
    ),
  }),
})

const yahooChartResponseSchema = z.object({
  chart: z.object({
    result: z.array(yahooChartResultSchema).nullable(),
    error: z
      .object({ code: z.string(), description: z.string() })
      .nullable()
      .optional(),
  }),
})

export type YahooChartResult = z.infer<typeof yahooChartResultSchema>

export interface YahooQuote {
  symbol: string
  price: number
  /** 현재가 시각 (unix seconds) */
  marketTime: number
  exchangeTimezoneName: string
  /** 당일 봉의 시가·고가·저가·거래량 (장중 캔들 유형용). 응답에 없으면 null */
  open: number | null
  high: number | null
  low: number | null
  volume: number | null
}

async function fetchYahooChart(
  symbol: string,
  query: Record<string, string>
): Promise<YahooChartResult> {
  const params = new URLSearchParams({ interval: "1d", ...query })
  const url = `${YAHOO_CHART_URL}/${encodeURIComponent(symbol)}?${params.toString()}`

  let response: Response
  try {
    response = await fetch(url, {
      cache: "no-store",
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
  } catch (error) {
    throw new Error(`Yahoo 시세 요청 실패(${symbol}): ${String(error)}`)
  }

  if (!response.ok) {
    throw new Error(`Yahoo 시세 응답 오류(${symbol}): HTTP ${response.status}`)
  }

  const parsed = yahooChartResponseSchema.safeParse(await response.json())
  if (!parsed.success) {
    const issues = parsed.error.issues
      .slice(0, 3)
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join(", ")
    throw new Error(`Yahoo 시세 응답 형식이 예상과 다릅니다(${symbol}): ${issues}`)
  }

  const { result, error } = parsed.data.chart
  if (error) {
    throw new Error(`Yahoo 시세 조회 오류(${symbol}): ${error.code} ${error.description}`)
  }
  if (!result || result.length === 0) {
    throw new Error(`Yahoo 시세 결과가 비어 있습니다(${symbol})`)
  }
  return result[0]
}

/**
 * fromDate~toDate(YYYY-MM-DD) 일봉을 조회한다.
 * 거래소 시간대에 따라 날짜 경계가 달라지므로 앞뒤로 하루씩 여유를 두고 받고,
 * 정확한 기간 자르기는 yahoo-parser에서 거래소 현지 날짜로 한다.
 */
export async function fetchYahooDailyCloses(
  symbol: string,
  fromDate: string,
  toDate: string
): Promise<YahooChartResult> {
  const period1 = dayjs.utc(fromDate).subtract(1, "day").unix()
  const period2 = dayjs.utc(toDate).add(2, "day").unix()
  return fetchYahooChart(symbol, {
    period1: String(period1),
    period2: String(period2),
  })
}

// 장중 가격 포함 옵션용 현재가 1건 (저장하지 않는다)
export async function fetchYahooQuote(symbol: string): Promise<YahooQuote> {
  const result = await fetchYahooChart(symbol, { range: "1d" })
  const { regularMarketPrice, regularMarketTime, exchangeTimezoneName } = result.meta
  if (regularMarketPrice == null || regularMarketTime == null) {
    throw new Error(`Yahoo 현재가가 없습니다(${symbol})`)
  }
  // range=1d 응답의 마지막 봉이 당일 봉이다 (날짜 확인은 appendIntradayPrice가 marketTime으로 한다)
  const quote = result.indicators.quote[0]
  const lastIndex = (result.timestamp?.length ?? 0) - 1
  const pick = (values: (number | null)[] | undefined) =>
    lastIndex >= 0 ? (values?.[lastIndex] ?? null) : null
  return {
    symbol,
    price: regularMarketPrice,
    marketTime: regularMarketTime,
    exchangeTimezoneName,
    open: pick(quote?.open),
    high: pick(quote?.high),
    low: pick(quote?.low),
    volume: pick(quote?.volume),
  }
}
