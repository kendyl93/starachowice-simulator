import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { include: ['src/**/*.test.ts', 'relay/test/**/*.test.ts'], setupFiles: ['vitest.setup.ts'] },
})
