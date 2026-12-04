import os from 'node:os'
import { defineConfig, devices } from '@playwright/test'

// 每个测试拥有独立 BrowserContext（localStorage / IndexedDB / BroadcastChannel 天然隔离），
// 开启全并行大幅缩短耗时。实测本机 14 核在 6–8 workers 达到拐点（10 workers 因 CSS3D 争抢 CPU 反而变慢），
// 本地取半核且上限 8，CI（2–4 vCPU 无头软件渲染）保守固定 2 避免抖动。
const defaultWorkers = process.env.CI ? 2 : Math.min(8, Math.max(2, Math.floor(os.cpus().length / 2)))

// E2E 测试：跑真实抽奖流程。dev 服务器由 Playwright 自动拉起。
export default defineConfig({
  testDir: './e2e',
  testIgnore: '**/production/**',
  fullyParallel: true,
  workers: defaultWorkers,
  retries: process.env.CI ? 1 : 0,
  // CI 上除 github 行内注解外，再出 HTML 报告（含失败重试的 trace），作为构建产物便于排查
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  timeout: 60_000,
  use: {
    baseURL: 'http://127.0.0.1:18180',
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: 'pnpm dev --host 127.0.0.1 --port 18180 --strictPort',
    url: 'http://127.0.0.1:18180',
    reuseExistingServer: false,
    timeout: 60_000,
  },
})
