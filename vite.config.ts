import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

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
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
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
    exclude: ['node_modules', 'dist', 'e2e/**'] // e2e 用 @playwright/test 单独跑
  }
})
