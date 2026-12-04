import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test as base, expect } from '@playwright/test'
import { build, preview } from 'vite'

type Release = 'first' | 'second' | 'breaking'
interface ProductionSite {
  url: string
  deploy: (release: Release) => Promise<void>
}

const RELEASE_NOTES: Record<Release, { version: string; build: string; breaking: boolean; notes: string[] }> = {
  first: { version: '1', build: 'first01', breaking: false, notes: [] },
  second: { version: '2', build: 'second2', breaking: false, notes: ['feat: 常规界面与体验优化'] },
  breaking: { version: '3', build: 'break03', breaking: true, notes: ['feat!: 不兼容数据结构升级'] },
}

export const test = base.extend<object, { productionSite: ProductionSite }>({
  productionSite: [async ({ browserName }, runTests) => {
    expect(browserName).toBe('chromium')
    const root = fileURLToPath(new URL('../../', import.meta.url))
    const temporary = await mkdtemp(join(tmpdir(), 'lottery-pwa-e2e-'))
    const live = join(temporary, 'live')
    let server: Awaited<ReturnType<typeof preview>> | undefined
    try {
      // 三份产物都走仓库真实 Vite/PWA 配置；HTML 标记使预缓存版本发生真实变化。
      // 不改源码、不覆盖 dist，也不 mock registerSW/onNeedRefresh；三份独立目录并行构建节省启动时间。
      await Promise.all((['first', 'second', 'breaking'] as const).map(async release => {
        const outDir = join(temporary, release)
        await build({
          root,
          configFile: join(root, 'vite.config.ts'),
          logLevel: 'warn',
          build: { outDir, emptyOutDir: true },
          plugins: [{
            name: 'pwa-e2e-release',
            transformIndexHtml: () => [{
              tag: 'meta',
              attrs: { name: 'pwa-e2e-release', content: release },
              injectTo: 'head',
            }],
          }],
        })
        await writeFile(join(outDir, 'release-notes.json'), JSON.stringify(RELEASE_NOTES[release], null, 2) + '\n')
      }))
      const [swFirst, swSecond, swBreaking] = await Promise.all([
        readFile(join(temporary, 'first/sw.js'), 'utf8'),
        readFile(join(temporary, 'second/sw.js'), 'utf8'),
        readFile(join(temporary, 'breaking/sw.js'), 'utf8'),
      ])
      expect(swFirst).not.toEqual(swSecond)
      expect(swFirst).not.toEqual(swBreaking)

      const deploy = async (release: Release) => {
        // 先落资源（含 release-notes.json）、最后发布 sw.js，模拟同一 origin 上的新部署。
        await cp(join(temporary, release), live, {
          recursive: true,
          filter: source => basename(source) !== 'sw.js',
        })
        await cp(join(temporary, release, 'sw.js'), join(live, 'sw.js'))
      }
      await deploy('first')
      server = await preview({
        configFile: false,
        root,
        base: '/lottery-3d/',
        build: { outDir: live },
        preview: { host: '127.0.0.1', port: 18181, strictPort: true },
      })
      await runTests({ url: 'http://127.0.0.1:18181/lottery-3d/', deploy })
    } finally {
      if (server) {
        server.httpServer.closeAllConnections()
        await new Promise<void>((resolve, reject) => {
          server!.httpServer.close(error => error ? reject(error) : resolve())
        })
      }
      await rm(temporary, { recursive: true, force: true })
    }
  }, { scope: 'worker', timeout: 120_000 }],
})

export { expect }
