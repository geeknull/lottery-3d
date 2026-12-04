import { useMemo, useRef } from 'react'
import {
  buildAgentInstallPrompt,
  resolveSkillLinks,
  SKILL_ZIP_FILENAME,
} from '../core/skill-distribution'
import { toast } from './feedback'
import { useOnEscape } from './useOnEscape'
import './lottery-skill-dialog.scss'

interface Props {
  onClose: () => void
}

export default function LotterySkillDialog({ onClose }: Props) {
  useOnEscape(onClose)
  const promptRef = useRef<HTMLTextAreaElement>(null)

  const links = useMemo(
    () => resolveSkillLinks(window.location.href, import.meta.env.BASE_URL),
    [],
  )
  const installPrompt = useMemo(() => buildAgentInstallPrompt(links), [links])

  async function copyText(text: string, okMsg: string, selectPromptOnFail = false) {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable')
      await navigator.clipboard.writeText(text)
      toast(okMsg)
    } catch {
      if (selectPromptOnFail && promptRef.current) {
        promptRef.current.focus()
        promptRef.current.select()
      }
      toast('当前环境不支持一键复制，请手动选中复制', 5000)
    }
  }

  return (
    <div
      className="skill-dialog-backdrop"
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="skill-dialog-shell" role="dialog" aria-modal="true" aria-label="数据导入 Skill">
        <header className="skill-dialog-header">
          <div>
            <h3>数据导入 Skill（lottery-3d-import）</h3>
            <p className="skill-dialog-sub">
              让 WorkBuddy、Claude Code、Codex、Cursor 等 AI 助手帮你清洗 Excel / 飞书 / 钉钉 / 企业微信名单并自动生成活动文件夹（自动剥离手机号等敏感列）。
            </p>
          </div>
          <button type="button" className="skill-dialog-close" aria-label="关闭 Skill 弹窗" onClick={onClose}>
            ✖
          </button>
        </header>

        <div className="skill-dialog-body">
          <section className="skill-card">
            <div className="skill-card-head">
              <h4>方式一：直接下载 Skill 压缩包（WorkBuddy 图形界面推荐）</h4>
              <span className="skill-tag">零命令行</span>
            </div>
            <p className="skill-card-desc">
              下载后打开 WorkBuddy 左侧「技能 → 导入本地技能包」，直接上传该 <code>.zip</code> 并启用即可，无需查找本地目录。
            </p>
            <div className="skill-card-actions">
              <a
                className="skill-primary-link"
                href={links.downloadHref}
                download={SKILL_ZIP_FILENAME}
                onClick={() => toast('开始下载 Skill 压缩包，可在 WorkBuddy 中直接导入')}
              >
                下载 Skill 压缩包（.zip）
              </a>
              <button
                type="button"
                onClick={() => void copyText(links.shareZipUrl, 'Skill 压缩包下载链接已复制')}
              >
                复制下载链接
              </button>
            </div>
            <p className="skill-url-hint">{links.shareZipUrl}</p>
          </section>

          <section className="skill-card">
            <div className="skill-card-head">
              <h4>方式二：发给 AI 一句话，自动下载、安装并运行</h4>
              <span className="skill-tag">WorkBuddy / Claude Code / Codex</span>
            </div>
            <p className="skill-card-desc">
              复制下方提示词直接发给支持联网与终端的 AI 助手，它会自动拉取压缩包、跨平台装到对应目录并开始帮你整理数据：
            </p>
            <textarea
              ref={promptRef}
              className="skill-prompt-box"
              readOnly
              value={installPrompt}
              aria-label="AI 自动安装提示词"
              onFocus={e => e.currentTarget.select()}
            />
            <div className="skill-card-actions">
              <button
                type="button"
                className="skill-primary-btn"
                onClick={() => void copyText(installPrompt, '自动安装提示词已复制，直接粘贴发给 AI 即可', true)}
              >
                复制自动安装 Prompt
              </button>
              <button
                type="button"
                onClick={() => void copyText(links.shareInstallDocUrl, '安装指引链接已复制')}
              >
                复制指引链接
              </button>
            </div>
          </section>

          <section className="skill-card is-compact">
            <div className="skill-card-head">
              <h4>开发者命令行安装（skills.sh）</h4>
            </div>
            <div className="skill-cmd-row">
              <code>{links.npxCommand}</code>
              <button
                type="button"
                onClick={() => void copyText(links.npxCommand, '安装命令已复制')}
              >
                复制命令
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
