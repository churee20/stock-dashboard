export interface LabelLayoutOptions {
  /** 라벨 하나가 차지하는 가로 픽셀 폭 (라벨 사이 여백 포함) */
  labelWidth: number
  /** 쓸 수 있는 줄 수 (요구사항: 2줄) */
  maxRows: number
}

/**
 * 추세 신호 라벨("매수"/"매도")의 줄 배치를 정한다 (요구사항 8-2).
 * xs는 차트 위 라벨 중심의 픽셀 x좌표(오름차순)이고, 결과는 같은 순서의 줄 번호다.
 * - 첫 줄에서 앞 라벨과 간격이 labelWidth 이상이면 0
 * - 겹치면 다음 줄을 차례로 시도
 * - 모든 줄에서 겹치면 null (라벨 없이 세로 점선만 그림)
 */
export function layoutSignalLabels(
  xs: readonly number[],
  options: LabelLayoutOptions
): Array<number | null> {
  const { labelWidth, maxRows } = options
  // 줄마다 마지막으로 놓인 라벨의 x
  const lastXByRow: Array<number | null> = Array.from({ length: maxRows }, () => null)

  return xs.map((x) => {
    for (let row = 0; row < maxRows; row++) {
      const lastX = lastXByRow[row]
      if (lastX === null || x - lastX >= labelWidth) {
        lastXByRow[row] = x
        return row
      }
    }
    return null
  })
}
