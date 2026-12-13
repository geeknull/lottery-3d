import { useState } from 'react'
import { detectEnv, checkCapabilities } from '../core/capability-check'
import './lottery-compat-notice.scss'

const DISMISS_KEY = '___lottery_compat_dismissed___'

// 启动时若检测到当前环境有功能受限（file:// / 内网 HTTP / 老浏览器），温和提示一次。
// 存储异常会影响正式进度，每次启动都要提醒，即使用户以前关过其他兼容提示。
export default function LotteryCompatNotice() {
  const [env] = useState(detectEnv)
  const issues = checkCapabilities(env)
  const [dismissed, setDismissed] = useState(() => {
    try {
      return env.localStorage && localStorage.getItem(DISMISS_KEY) === '1'
    } catch {
      return false
    }
  })

  if (issues.length === 0 || dismissed) {
    return null
  }

  function handleDismiss() {
    try {
      if (env.localStorage) localStorage.setItem(DISMISS_KEY, '1')
    } catch {
      /* 隐私模式忽略 */
    }
    setDismissed(true)
  }

  return (
    <div className="lottery-compat-notice">
      <div className="compat-card">
        <h3>⚠ 浏览器兼容性提示</h3>
        <p className="compat-intro">
          {env.localStorage ? '当前环境有以下限制，请在活动前确认。' : <strong>当前浏览器无法保存进度，请先处理存储问题再正式抽奖。</strong>}
        </p>
        <ul className="compat-issues">
          {issues.map(i => (
            <li key={i.feature}>
              <span className="compat-feature">{i.feature}</span>
              {i.detail}
            </li>
          ))}
        </ul>
        <button className="compat-dismiss" onClick={handleDismiss}>知道了，继续使用</button>
      </div>
    </div>
  )
}
