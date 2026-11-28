// 从 scripts/icons/ 的两个 SVG 生成 public/ 下全部图标。改了图标源文件后手动运行：
//   node scripts/gen-icons.mjs
// 文件名保持固定；index.html 和 manifest 里的引用由 vite.config.ts 在构建时自动加 ?v=<内容 hash>，不用手动改。
// - ticket-large.svg：倾斜奖券，用于 48px 及以上（PWA 192/512、apple-touch、favicon.ico 的 48px）
// - ticket-small.svg：横放粗线条版，用于标签栏 16/32px（favicon.ico 的 16/32px、favicon.svg）
// apple-touch 和 maskable 需要铺满方形（iOS、Android 自己加圆角或裁形状），所以把圆角底换成直角；
// maskable 还要把图案缩进中间 80% 的安全区。渲染用仓库已有的 Playwright Chromium，不新增依赖。
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const root = fileURLToPath(new URL('../', import.meta.url))
const large = readFileSync(`${root}scripts/icons/ticket-large.svg`, 'utf8')
const small = readFileSync(`${root}scripts/icons/ticket-small.svg`, 'utf8')

// 圆角底改直角；scale < 1 时把 #art 以中心缩放
function fullBleed(svg, scale = 1) {
  let out = svg.replace(/(<rect id="bg"[^>]*?) rx="\d+"/, '$1')
  if (scale !== 1) {
    const offset = 256 * (1 - scale)
    out = out.replace('<g id="art">', `<g id="art" transform="translate(${offset} ${offset}) scale(${scale})">`)
  }
  if (out === svg) throw new Error('没有找到 #bg 或 #art，检查 SVG 结构')
  return out
}

const browser = await chromium.launch()
const page = await browser.newPage()
async function png(svg, size) {
  await page.setViewportSize({ width: size, height: size })
  const src = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
  await page.setContent(`<body style="margin:0;background:transparent"><img width="${size}" height="${size}" src="${src}"></body>`)
  await page.locator('img').evaluate(img => img.decode())
  return page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } })
}

// ICO 容器直接存 PNG（Vista 起所有浏览器都支持）
function ico(images) {
  const header = Buffer.alloc(6 + 16 * images.length)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(images.length, 4)
  let offset = header.length
  images.forEach(({ size, data }, i) => {
    const entry = 6 + 16 * i
    header.writeUInt8(size >= 256 ? 0 : size, entry)
    header.writeUInt8(size >= 256 ? 0 : size, entry + 1)
    header.writeUInt16LE(1, entry + 4)
    header.writeUInt16LE(32, entry + 6)
    header.writeUInt32LE(data.length, entry + 8)
    header.writeUInt32LE(offset, entry + 12)
    offset += data.length
  })
  return Buffer.concat([header, ...images.map(image => image.data)])
}

try {
  const outputs = {
    'pwa-192.png': await png(large, 192),
    'pwa-512.png': await png(large, 512),
    'pwa-maskable-512.png': await png(fullBleed(large, 0.8), 512),
    'apple-touch-icon.png': await png(fullBleed(large), 180),
    'favicon.ico': ico([
      { size: 16, data: await png(small, 16) },
      { size: 32, data: await png(small, 32) },
      { size: 48, data: await png(large, 48) },
    ]),
  }
  for (const [name, data] of Object.entries(outputs)) {
    writeFileSync(`${root}public/${name}`, data)
    console.log(`public/${name}  ${data.length} bytes`)
  }
  copyFileSync(`${root}scripts/icons/ticket-small.svg`, `${root}public/favicon.svg`)
  console.log('public/favicon.svg  (copied from scripts/icons/ticket-small.svg)')
} finally {
  await browser.close()
}
