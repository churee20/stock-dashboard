import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

// 순수 함수 단위 테스트 전용 설정(React 컴포넌트 테스트는 범위 밖이라 node 환경만 사용)
export default defineConfig({
  resolve: {
    // tsconfig의 "@/*" 경로 별칭과 동일하게 맞춘다.
    // Windows 한글 경로에서도 깨지지 않도록 URL.pathname 대신 fileURLToPath를 사용한다.
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
})
