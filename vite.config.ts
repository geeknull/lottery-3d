import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { configDefaults, defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import {
  buildSkillDistributionAssets,
  SKILL_INSTALL_DOC_FILENAME,
  SKILL_ZIP_FILENAME,
} from './scripts/pack-skill.mjs'

// public/ 下的图标文件名固定（Vite 不给它们加 hash）。引用时带上 ?v=<内容 hash>：
// 图标一改就是新网址，浏览器 HTTP 缓存、favicon 缓存和 CDN 都会当成新文件。
// Service Worker 查离线缓存时忽略 v 参数（见下方 ignoreURLParametersMatching），断网仍能读到。
const ICON_VERSION_PARAM = 'v'
function versioned(file: string) {
  const hash = createHash('sha256').update(readFileSync(new URL(`./public/${file}`, import.meta.url))).digest('hex').slice(0, 8)
  return `${file}?${ICON_VERSION_PARAM}=${hash}`
}
const HTML_ICONS = ['favicon.ico', 'favicon.svg', 'apple-touch-icon.png']

export default defineConfig({
  base: './', // 线上构建出来是相对路径在demo页才好展示
  plugins: [
    react(),
    {
      name: 'versioned-icons',
      transformIndexHtml: html => HTML_ICONS.reduce(
        (out, file) => out.replaceAll(`href="./${file}"`, `href="./${versioned(file)}"`),
        html,
      ),
    },
    // 构建时与开发服务器自动提供 lottery-3d-import 技能包直链与 Agent 自动安装说明，
    // 不向 Git 仓库提交二进制 .zip，且不进入下方 Workbox globPatterns 预缓存列表。
    {
      name: 'skill-distribution-assets',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const urlPath = (req.url ?? '').split('?')[0]
          if (urlPath.endsWith(`/${SKILL_ZIP_FILENAME}`)) {
            const { zip } = buildSkillDistributionAssets()
            res.setHeader('Content-Type', 'application/zip')
            res.setHeader('Content-Disposition', `attachment; filename="${SKILL_ZIP_FILENAME}"`)
            res.setHeader('Cache-Control', 'no-store')
            res.end(zip)
            return
          }
          if (urlPath.endsWith(`/${SKILL_INSTALL_DOC_FILENAME}`)) {
            const { installMd } = buildSkillDistributionAssets()
            res.setHeader('Content-Type', 'text/markdown; charset=utf-8')
            res.setHeader('Cache-Control', 'no-store')
            res.end(installMd)
            return
          }
          next()
        })
      },
      generateBundle() {
        const { zip, installMd } = buildSkillDistributionAssets()
        this.emitFile({ type: 'asset', fileName: SKILL_ZIP_FILENAME, source: zip })
        this.emitFile({ type: 'asset', fileName: SKILL_INSTALL_DOC_FILENAME, source: installMd })
      },
    },
    // PWA：年会现场断网也能打开（资源全量预缓存）。
    // 用 prompt 而非 autoUpdate：由 pwa-update.ts 按 release-notes.json 的 breaking 标志分流——
    // 普通更新静默激活不强刷当前页（下次刷新/重开生效），破坏性更新留在 waiting 等用户确认。
    VitePWA({
      registerType: 'prompt',
      manifest: {
        name: 'lottery-3d 抽奖',
        short_name: '3D抽奖',
        description: '基于 three.js CSS3DRenderer 的 3D 抽奖程序，纯前端实现',
        theme_color: '#021620',
        background_color: '#000000',
        display: 'standalone',
        // 图标由 scripts/gen-icons.mjs 从 scripts/icons/*.svg 生成。maskable 单独一张：
        // 满版底色、图案在中间 80% 安全区，Android 裁成圆形或圆角方形都不会切到图案。
        // 地址带 ?v=<内容 hash>，图标一改 manifest 里的地址就变，已安装的 PWA 才有机会换图标。
        icons: [
          { src: versioned('pwa-192.png'), sizes: '192x192', type: 'image/png' },
          { src: versioned('pwa-512.png'), sizes: '512x512', type: 'image/png' },
          { src: versioned('pwa-maskable-512.png'), sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      // 图标已经由 globPatterns 预缓存；不再按 manifest 里带参数的地址重复加一遍
      includeManifestIcons: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2,mp3}'],
        // 默认只忽略 utm_* 和 fbclid；加上 v，带版本参数的图标请求也能命中离线缓存
        ignoreURLParametersMatching: [/^utm_/, /^fbclid$/, new RegExp(`^${ICON_VERSION_PARAM}$`)],
      },
    }),
  ],
  resolve: {
    alias: {
      '@': new URL('./src', import.meta.url).pathname
    }
  },
  server: {
    port: 8080,
    host: true
  },
  test: {
    environment: 'jsdom', // 业务逻辑里有 localStorage / document 访问
    setupFiles: ['fake-indexeddb/auto'], // jsdom 无 IndexedDB，图片仓测试需要
    // 保留任意层级依赖和 Git 目录的默认排除，跳过其他工作副本及独立运行的浏览器测试。
    exclude: [...configDefaults.exclude, 'dist/**', 'e2e/**', '.claude/**', 'test-results/**', 'playwright-report/**', 'blob-report/**', '.playwright/**', '.playwright-mcp/**']
  }
})
