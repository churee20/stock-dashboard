export function roundTo2(value: number): number {
  return Math.round(value * 100) / 100
}

export function formatPercent(value: number, digits = 2): string {
  return `${Math.abs(value).toFixed(digits)}%`
}

// 금액 표시용. 소수점 이하는 절삭(반올림 아님)하고 천단위 구분자를 붙인다.
export function formatAmount(value: number): string {
  return Math.trunc(value).toLocaleString()
}

// 가격 표시용(Task 012). 서버·브라우저 로케일 차이로 하이드레이션 불일치가 나지 않도록 로케일을 고정한다.
// KRW는 원 단위 정수, USD는 소수 2자리(저장은 4자리지만 화면은 2자리).
export function formatPrice(value: number, currency: "KRW" | "USD"): string {
  if (currency === "KRW") {
    return `${Math.round(value).toLocaleString("ko-KR")}원`
  }
  const formatted = Math.abs(value).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  return `${value < 0 ? "-" : ""}$${formatted}`
}
