import { useMemo, useState } from 'react'
import {
  applyFolderImport,
  buildFolderImportPreview,
  createBrowserFolderImportDeps,
} from '../core/event-folder-import'
import type {
  FolderImportBaseline,
  FolderImportModuleId,
  ParsedFolderPackage,
} from '../core/event-folder-import'
import { saveCurrentConfig, shortResetReasons } from '../core/config-apply'
import lotteryConfig, { isActivityStale } from '../core/lottery-config'
import { isRehearsal } from '../core/rehearsal'
import { useOnEscape } from './useOnEscape'
import './lottery-folder-import-modal.scss'

interface Props {
  pkg: ParsedFolderPackage
  baseline: FolderImportBaseline
  onClose: () => void
  onAppliedWithoutReload: (summary: string) => void
}

export default function LotteryFolderImportModal({ pkg, baseline, onClose, onAppliedWithoutReload }: Props) {
  const [enabledModules, setEnabledModules] = useState<Set<FolderImportModuleId>>(
    () => new Set(pkg.detectedModules),
  )
  const [applying, setApplying] = useState(false)
  const [progressText, setProgressText] = useState('')
  const [applyError, setApplyError] = useState<string | null>(null)

  useOnEscape(() => {
    if (!applying) onClose()
  })

  const preview = useMemo(
    () => buildFolderImportPreview(pkg, baseline, enabledModules),
    [pkg, baseline, enabledModules],
  )

  function toggleModule(id: FolderImportModuleId) {
    if (applying) return
    setApplyError(null)
    setEnabledModules(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function handleConfirm() {
    if (applying || preview.errors.length > 0 || !preview.hasAnyChange || isActivityStale()) return
    setApplying(true)
    setApplyError(null)
    setProgressText('正在准备导入…')
    try {
      const deps = createBrowserFolderImportDeps({
        readOnly: isRehearsal,
        saveConfig: saveCurrentConfig,
        clearProgress: () => lotteryConfig.clearLocalStorage(),
        onProgress: (stage, done, total) => {
          setProgressText(total > 1 ? `${stage}（${done} / ${total}）…` : `${stage}…`)
        },
      })
      const result = await applyFolderImport(preview, deps)
      if (!result.reloaded) {
        const updatedLabels = preview.modules.filter(m => m.enabled).map(m => m.label).join('、')
        onAppliedWithoutReload(`已导入：${updatedLabels || '偏好设置'}（未清空抽奖进度）`)
      }
    } catch (err) {
      setApplyError(err instanceof Error ? err.message : '导入失败，请稍后重试')
      setApplying(false)
      setProgressText('')
    }
  }

  const canConfirm = !applying && preview.errors.length === 0 && preview.hasAnyChange
  const detectedList = preview.modules.filter(m => m.detected)
  const untouchedList = preview.modules.filter(m => !m.detected)

  return (
    <div
      className="folder-import-backdrop"
      onClick={e => { if (e.target === e.currentTarget && !applying) onClose() }}
    >
      <div className="folder-import-dialog" role="dialog" aria-modal="true" aria-label="活动文件夹导入预览">
        <header className="folder-import-header">
          <div>
            <h3>活动文件夹导入预览</h3>
            <p className="folder-import-meta">
              文件夹：{preview.folderName}（共识别 {preview.fileCount} 个文件）· 放什么覆什么，一次性写入浏览器后与原文件夹断开关联，不会自动持续同步
            </p>
          </div>
          <button type="button" className="folder-import-close" aria-label="关闭预览" disabled={applying} onClick={onClose}>
            ✖
          </button>
        </header>

        <div className="folder-import-body">
          {preview.errors.length > 0 && (
            <div className="folder-import-alert is-error" role="alert">
              <strong>无法导入，请先修正以下问题：</strong>
              <ul>
                {preview.errors.map((err, i) => <li key={i}>{err}</li>)}
              </ul>
            </div>
          )}

          {applyError && (
            <div className="folder-import-alert is-error" role="alert">
              <strong>{applyError}</strong>
            </div>
          )}

          {detectedList.length === 0 ? (
            <div className="folder-import-empty">
              未在所选目录中检测到可导入文件（支持 event.json、prizes.csv/.xlsx、roster.csv/.xlsx/.txt、prizes/、avatars/、bgm.*）。
            </div>
          ) : (
            <section className="folder-import-section">
              <h4>本次将覆盖的项目（可取消勾选跳过）</h4>
              <div className="folder-import-module-list">
                {detectedList.map(mod => (
                  <label key={mod.id} className={'folder-import-module' + (mod.enabled ? ' is-active' : ' is-skipped')}>
                    <input
                      type="checkbox"
                      checked={mod.enabled}
                      disabled={applying}
                      onChange={() => toggleModule(mod.id)}
                    />
                    <div className="module-content">
                      <div className="module-head">
                        <span className="module-label">{mod.label}</span>
                        <span className={'module-badge' + (mod.enabled ? ' is-update' : '')}>
                          {mod.enabled ? '将覆盖' : '已跳过'}
                        </span>
                      </div>
                      <p className="module-summary">{mod.summary}</p>
                      {mod.details.length > 0 && (
                        <p className="module-details">{mod.details.join(' · ')}</p>
                      )}
                    </div>
                  </label>
                ))}
              </div>
            </section>
          )}

          {untouchedList.length > 0 && (
            <section className="folder-import-section">
              <h4>未包含（保持浏览器现有设置）</h4>
              <div className="folder-import-kept-tags">
                {untouchedList.map(mod => (
                  <span key={mod.id} className="kept-tag">{mod.label}</span>
                ))}
              </div>
            </section>
          )}

          {preview.warnings.length > 0 && (
            <div className="folder-import-alert is-warn">
              <strong>提醒事项：</strong>
              <ul>
                {preview.warnings.map((warn, i) => <li key={i}>{warn}</li>)}
              </ul>
            </div>
          )}
        </div>

        <footer className="folder-import-footer">
          <p className={'folder-import-impact' + (preview.resetsProgress ? ' is-reset' : '')}>
            {preview.resetsProgress
              ? (baseline.progress.draws > 0
                  ? `会清空当前已抽出的 ${baseline.progress.winners} 位中奖者与 ${baseline.progress.draws} 条抽奖流水并刷新页面（改动了：${shortResetReasons(preview.resetReasons)}）。`
                  : `会重新生成随机种子并刷新页面（改动了：${shortResetReasons(preview.resetReasons)}）。`)
              : (preview.configChanged
                  ? '本次导入不改动配置指纹，应用后保留已抽进度并刷新舞台。'
                  : '仅更新外观或音频偏好，即时生效且不清空已抽进度。')}
          </p>
          <div className="folder-import-actions">
            {applying && progressText && <span className="folder-import-progress">{progressText}</span>}
            <button type="button" disabled={applying} onClick={onClose}>取消</button>
            <button
              type="button"
              className={'folder-import-confirm' + (preview.resetsProgress ? ' is-danger' : '')}
              disabled={!canConfirm}
              onClick={handleConfirm}
            >
              {applying
                ? '正在导入…'
                : preview.resetsProgress
                  ? '确认覆盖并重置进度'
                  : '确认导入并应用'}
            </button>
          </div>
        </footer>
      </div>
    </div>
  )
}
