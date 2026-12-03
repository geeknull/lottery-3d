import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import LotteryErrorBoundary from './views/lottery/components/LotteryErrorBoundary'
import { initTheme } from './views/lottery/core/lottery-theme'
import { initStageAppearance } from './views/lottery/core/stage-appearance'
import { initPwaUpdate } from './views/lottery/core/pwa-update'
import { hydrateLotteryImages } from './views/lottery/core/config-images'
import './views/lottery/core/lottery-theme.scss'
import './app.scss'

// 首帧渲染前恢复持久化的主题与舞台外观，避免首屏闪烁
initTheme()
initStageAppearance()

// PWA：注册 service worker（断网可开），发现新版只提示、不自动刷新
void initPwaUpdate()

// 奖品图存在 IndexedDB（配置只存 idb: 引用），渲染前先解析成可显示的 dataURL，
// 避免组件首帧渲染到无效的 idb: src。无图用户立即返回，无感知。
await hydrateLotteryImages()

// 3D 核心 init()/animate() 已做幂等守卫、星空/各组件 effect 都能干净卸载，
// 可安全开启 StrictMode（开发态双调用 effect 帮助暴露副作用/清理缺陷）
createRoot(document.getElementById('app')!).render(
  <StrictMode>
    <LotteryErrorBoundary>
      <App />
    </LotteryErrorBoundary>
  </StrictMode>,
)
