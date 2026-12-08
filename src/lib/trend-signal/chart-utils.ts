// 차트 배치 계산용 순수 함수 (React·recharts와 무관해 단위 테스트한다)

export interface IndexRange {
  startIndex: number
  endIndex: number
}

/**
 * 연속된 true 구간을 [시작, 끝] 인덱스 범위로 묶는다.
 * 상승 추세(trendUp) 배경을 날짜마다 칠하지 않고 구간 단위로 한 번에 칠하기 위함이다.
 */
export function mergeTrueRanges(flags: readonly boolean[]): IndexRange[] {
  const ranges: IndexRange[] = []
  let start: number | null = null

  flags.forEach((flag, index) => {
    if (flag && start === null) start = index
    if (!flag && start !== null) {
      ranges.push({ startIndex: start, endIndex: index - 1 })
      start = null
    }
  })
  if (start !== null) ranges.push({ startIndex: start, endIndex: flags.length - 1 })

  return ranges
}

/** 각 달의 첫 거래일 인덱스 (X축 월 눈금용) */
export function monthStartIndices(dates: readonly string[]): number[] {
  const indices: number[] = []
  dates.forEach((date, index) => {
    if (index === 0 || date.slice(0, 7) !== dates[index - 1].slice(0, 7)) indices.push(index)
  })
  return indices
}

/**
 * 순번 X축(0 ~ count−1)에서 인덱스의 픽셀 x (플롯 영역 왼쪽 기준).
 * 데이터가 1개면 가운데에 둔다.
 */
export function indexToPlotX(index: number, count: number, plotWidth: number): number {
  if (count <= 1) return plotWidth / 2
  return (index / (count - 1)) * plotWidth
}
