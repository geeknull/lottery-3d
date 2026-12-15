import { useEffect, useRef, useState, useMemo, useSyncExternalStore } from 'react'
import lotteryConfig, { isActivityStale } from '../core/lottery-config'
import STATUS from '../core/lottery-status'
import { ownsShowcaseLayout } from '../core/lottery-showcase'
import { restoreFactorySettings } from '../core/factory-reset'
import {
  configHash, loadUserConfig, parseRosterText, parseRosterEntries, parseRosterFileText, rosterTextHints, hasRosterIdentity,
  rosterEntriesToText, decodeTextFile, parseConfigJson, exportConfigFile, exportWinnersCsv, exportRejectedProgress,
  PERF_WARN_ROSTER,
} from '../core/config-store'
import type { PrizeConfig, UserLotteryConfig } from '../core/config-store'
import { toast, appConfirm } from './feedback'
import { compressImageToDataUrl } from '../core/image-utils'
import { collectConfigImageRefs, persistConfigImages, inlineConfigImages } from '../core/config-images'
import { isImageRef } from '../core/image-store'
import { formatCsvField } from '../core/csv'
import { configChangesProgress, currentResetConfirmMessage, describeProgressReset, makeConfigApplication, prepareConfig, shortResetReasons } from '../core/config-apply'
import { isSoundEnabled, setSoundEnabled, subscribeSound, resetSoundEngine } from '../core/lottery-sound'
import { isCountdownEnabled, setCountdownEnabled } from '../core/lottery-countdown'
import { hasCustomMusic, putMusic, clearMusic } from '../core/lottery-music-store'
import {
  getActiveMusicPreset,
  getMusicPreset,
  getMusicPreview,
  startMusicPreview,
  stopMusicPreview,
  isMusicPlaying,
  MUSIC_PRESETS,
  refreshMusicSource,
  setMusicPreset,
  subscribeMusic,
  toggleMusic,
  type MusicPresetId,
} from '../core/lottery-music'
import { musicName } from '../core/music-presets'
import { getActiveTheme } from '../core/lottery-theme'
import { getStageAppearance } from '../core/stage-appearance'
import { AVATAR_STYLES, DEFAULT_AVATAR_STYLE, AVATAR_HEAVY_WARN, generateAvatarFor } from '../core/avatar-styles'
import {
  collectDroppedFolderFiles,
  normalizeFolderFiles,
  parseEventFolder,
} from '../core/event-folder-import'
import type { FolderFileEntry, FolderImportBaseline, ParsedFolderPackage } from '../core/event-folder-import'
import { downloadEventFolderTemplate } from '../core/event-folder-template'
import LotteryFolderImportModal from './LotteryFolderImportModal'
import LotterySkillDialog from './LotterySkillDialog'
import { useOnEscape } from './useOnEscape'
import './lottery-config-panel.scss'

interface Props {
  onClose: () => void
  controlConnected?: boolean
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

export default function LotteryConfigPanel({ onClose, controlConnected = false }: Props) {
  const controlConnectedRef = useRef(controlConnected)
  useEffect(() => { controlConnectedRef.current = controlConnected }, [controlConnected])
  const [folderImportPkg, setFolderImportPkg] = useState<ParsedFolderPackage | null>(null)
  const [showSkillDialog, setShowSkillDialog] = useState(false)
  const [folderDragging, setFolderDragging] = useState(false)
  const [folderParsing, setFolderParsing] = useState(false)
  const [factoryStatus, setFactoryStatus] = useState<'pending' | string[] | null>(null)
  const [writingMedia, setWritingMedia] = useState(false)
  // 初始值取当前生效的配置（用户配置或内置默认）
  const [title, setTitle] = useState(lotteryConfig.headerTitle)
  const [prizes, setPrizes] = useState<PrizeConfig[]>(() =>
    lotteryConfig.prizeList.map(p => ({ name: p.name, count: p.count, everyTimeGet: p.everyTimeGet, img: p.img || undefined, presentation: p.presentation ?? 'standard' }))
  )
  // 名单文本优先取用户配置原文（保留「名字,头像」行），默认配置则只有名字
  const [rosterText, setRosterText] = useState(() => {
    const userConfig = loadUserConfig()
    return userConfig
      ? rosterEntriesToText(userConfig.roster)
      : lotteryConfig.cardList.map(c => c.name).join('\n')
  })
  const soundOn = useSyncExternalStore(subscribeSound, isSoundEnabled)
  const [countdownOn, setCountdownOn] = useState(isCountdownEnabled)
  const [customMusic, setCustomMusic] = useState(hasCustomMusic)
  const musicPreset = useSyncExternalStore(subscribeMusic, getMusicPreset)
  const activeScore = useSyncExternalStore(subscribeMusic, getActiveMusicPreset)
  const preview = useSyncExternalStore(subscribeMusic, getMusicPreview)
  useEffect(() => stopMusicPreview, [])
  const musicPlaying = useSyncExternalStore(subscribeMusic, isMusicPlaying)
  const [saving, setSaving] = useState(false)
  const resetDisabled = saving || folderParsing || writingMedia
  useOnEscape(() => {
    if (!folderImportPkg && !showSkillDialog && !factoryStatus && !resetDisabled) onClose()
  })
  const [avatarStyle, setAvatarStyle] = useState(() => loadUserConfig()?.avatarStyle ?? DEFAULT_AVATAR_STYLE)
  const [avatarAutoDowngrade, setAvatarAutoDowngrade] = useState(() => loadUserConfig()?.avatarAutoDowngrade ?? false)
  const rosterFileRef = useRef<HTMLInputElement>(null)
  const configFileRef = useRef<HTMLInputElement>(null)
  const musicFileRef = useRef<HTMLInputElement>(null)
  const folderInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const input = folderInputRef.current
    if (input) {
      input.webkitdirectory = true
    }
  }, [])
  // 确认框写清会清空什么、是哪些改动导致的（例如修改工号）
  const applyConfig = useMemo(() => makeConfigApplication(config =>
    appConfirm(currentResetConfirmMessage(config), { confirmText: '保存并应用' }),
  ), [])
  const rejectedProgress = lotteryConfig.getRejectedProgress()

  const rosterNames = parseRosterText(rosterText)
  const rosterEntries = parseRosterEntries(rosterText)
  const dupCount = rosterNames.length - new Set(rosterNames).size
  const rosterHints = rosterTextHints(rosterText)
  const rosterWithIdentity = hasRosterIdentity(rosterEntries)
  const draftFingerprint: UserLotteryConfig = { version: 1, headerTitle: title.trim(), prizes: prizes.map(prize => ({ ...prize, name: prize.name.trim() })), roster: rosterEntries }
  // 是否清空进度以配置指纹为准，原因列表只用来说明是哪些改动
  const changesProgress = configChangesProgress(draftFingerprint)
  const resetReasons = describeProgressReset(draftFingerprint)
  const totalPrizeCount = prizes.reduce((sum, p) => sum + (p.count || 0), 0)
  const sampleName = rosterNames[0] || '示'
  const avatarPreviews = useMemo(
    () => AVATAR_STYLES.map(s => ({ id: s.id, label: s.label, uri: generateAvatarFor(sampleName, s.id) })),
    [sampleName],
  )
  const currentAvatarStyle = AVATAR_STYLES.find(s => s.id === avatarStyle)

  function updatePrize(index: number, patch: Partial<PrizeConfig>) {
    setPrizes(prev => prev.map((p, i) => (i === index ? { ...p, ...patch } : p)))
  }

  async function handlePrizeImage(index: number, e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const dataUrl = await compressImageToDataUrl(file)
      updatePrize(index, { img: dataUrl })
    } catch {
      toast('图片读取失败，请换一张试试')
    }
  }

  function buildConfig(): UserLotteryConfig | null {
    const result = prepareConfig({ title, prizes, rosterText, avatarStyle, avatarAutoDowngrade })
    if (result.error) toast(result.error)
    return result.config ?? null
  }

  async function handleSave() {
    if (saving) return
    const cfg = buildConfig()
    if (!cfg) return
    setSaving(true)
    try {
      await applyConfig(cfg)
    } catch (error) {
      toast(error instanceof Error && error.message.startsWith('配置保存失败')
        ? error.message : '配置保存失败：请检查浏览器存储空间后重试', 8000)
    } finally {
      setSaving(false)
    }
  }

  async function handleExportConfig() {
    const cfg = buildConfig()
    if (!cfg) return
    setWritingMedia(true)
    try {
      await exportConfig(cfg)
    } catch {
      toast('配置导出失败，请检查图片和浏览器存储权限后重试')
    } finally {
      setWritingMedia(false)
    }
  }

  async function exportConfig(cfg: UserLotteryConfig) {
    const persisted = await persistConfigImages(cfg) // 统一成 idb 引用形态
    const hasImg = collectConfigImageRefs(persisted).length > 0
    if (!hasImg) {
      exportConfigFile(persisted)
      return
    }
    const inline = await appConfirm(
      '配置含奖品图或自定义头像，是否把图片一起打包进文件？\n打包后文件较大、但可直接发给他人使用；选「仅引用」文件小，换设备导入会缺图。',
      { confirmText: '打包图片', cancelText: '仅引用' },
    )
    exportConfigFile(inline ? await inlineConfigImages(persisted) : persisted)
  }

  async function handleMusicFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setWritingMedia(true)
    try {
      await putMusic(await readFileAsDataUrl(file))
      setCustomMusic(true)
      await refreshMusicSource()
      toast('背景音乐已更新，点右上角音乐按钮播放')
    } catch {
      toast('音乐保存失败：文件可能过大或本地存储已满')
    } finally {
      setWritingMedia(false)
    }
  }

  async function handleClearMusic() {
    setWritingMedia(true)
    try {
      await clearMusic()
      setCustomMusic(false)
      await refreshMusicSource()
      toast('已恢复内置音乐')
    } catch {
      toast('音乐清除失败，请检查浏览器存储权限后重试')
    } finally {
      setWritingMedia(false)
    }
  }

  function handleSelectMusicPreset(preset: MusicPresetId) {
    if (musicPreset === preset) return
    setMusicPreset(preset)
  }

  function previewMusic() {
    if (preview) return stopMusicPreview()
    if (!STATUS.isWait() && !ownsShowcaseLayout()) return toast('请等本轮演出结束后再试听')
    resetSoundEngine()
    if (!startMusicPreview()) toast('暂时无法播放，请检查音频设备')
  }

  async function handleRosterFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const lowerName = file.name.toLowerCase()
    if (lowerName.endsWith('.xlsx')) {
      try {
        const { parseXlsxToRows } = await import('../core/xlsx-reader')
        const rows = await parseXlsxToRows(await file.arrayBuffer())
        const text = rows.map(row => row.map(formatCsvField).join(',')).join('\n')
        const entries = parseRosterFileText(text)
        if (entries.length === 0) {
          toast('表格里没有解析出任何名字')
          return
        }
        setRosterText(rosterEntriesToText(entries))
      } catch (err) {
        toast(err instanceof Error ? err.message : 'Excel 文件解析失败，请另存为 .csv 后重试', 8000)
      }
      return
    }
    const text = decodeTextFile(await file.arrayBuffer())
    const entries = parseRosterFileText(text)
    if (entries.length === 0) {
      toast('文件里没有解析出任何名字')
      return
    }
    setRosterText(rosterEntriesToText(entries))
    if (text.includes('\ufffd')) toast('部分字符无法识别，请检查名单，或把文件另存为 UTF-8 后重新导入', 8000)
  }

  function buildCurrentBaseline(): FolderImportBaseline {
    const stored = loadUserConfig()
    const currentConfig: UserLotteryConfig = stored ?? {
      version: 1,
      headerTitle: lotteryConfig.headerTitle,
      prizes: lotteryConfig.prizeList.map(p => ({
        name: p.name,
        count: p.count,
        everyTimeGet: p.everyTimeGet,
        ...(p.img ? { img: p.img } : {}),
        ...(p.presentation ? { presentation: p.presentation } : {}),
      })),
      roster: lotteryConfig.cardList.map(c => (
        c.employeeId || c.department
          ? { name: c.name, ...(c.employeeId ? { employeeId: c.employeeId } : {}), ...(c.department ? { department: c.department } : {}) }
          : c.name
      )),
      avatarStyle: DEFAULT_AVATAR_STYLE,
    }
    return {
      config: currentConfig,
      activeHash: configHash(lotteryConfig.headerTitle, lotteryConfig.prizeList, lotteryConfig.cardList),
      theme: getActiveTheme(),
      appearance: getStageAppearance(),
      musicPreset,
      sound: isSoundEnabled(),
      countdown: isCountdownEnabled(),
      hasCustomMusic: hasCustomMusic(),
      progress: {
        winners: lotteryConfig.cardListWinAll.length,
        draws: lotteryConfig.drawLog.length,
      },
    }
  }

  async function openFolderPreview(folderName: string, entries: FolderFileEntry[]) {
    if (entries.length === 0) {
      toast('所选文件夹内没有可读取的文件')
      return
    }
    setFolderParsing(true)
    try {
      const pkg = await parseEventFolder(entries, folderName)
      setFolderImportPkg(pkg)
    } catch (err) {
      toast(err instanceof Error ? err.message : '读取活动文件夹失败', 8000)
    } finally {
      setFolderParsing(false)
    }
  }

  async function handleFolderInput(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files
    if (!files || files.length === 0) return
    const { folderName, entries } = normalizeFolderFiles(files)
    e.target.value = ''
    await openFolderPreview(folderName, entries)
  }

  async function handleFolderDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setFolderDragging(false)
    try {
      const { folderName, entries } = await collectDroppedFolderFiles(e.dataTransfer)
      await openFolderPreview(folderName, entries)
    } catch (err) {
      toast(err instanceof Error ? err.message : '读取拖入文件夹失败，请改用「选择活动文件夹」按钮', 8000)
    }
  }

  function handleFolderAppliedWithoutReload(summary: string) {
    setFolderImportPkg(null)
    setCountdownOn(isCountdownEnabled())
    setCustomMusic(hasCustomMusic())
    void refreshMusicSource()
    toast(summary, 5000)
  }

  async function handleConfigFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const cfg = parseConfigJson(await file.text())
    if (!cfg) {
      toast('配置文件格式不正确')
      return
    }
    setTitle(cfg.headerTitle)
    setPrizes(cfg.prizes)
    setRosterText(rosterEntriesToText(cfg.roster))
    setAvatarStyle(cfg.avatarStyle ?? DEFAULT_AVATAR_STYLE)
    setAvatarAutoDowngrade(cfg.avatarAutoDowngrade ?? false)
    toast('配置已载入面板，请检查后点「保存并应用」生效')
  }

  function canReset() {
    if (controlConnectedRef.current) {
      toast('请先退出双屏控制，再重置')
      return false
    }
    if (!STATUS.isWait() && !ownsShowcaseLayout()) {
      toast('请等待当前抽奖或舞台切换结束后再重置')
      return false
    }
    return !isActivityStale()
  }

  async function handleResetProgress() {
    if (!canReset()) return
    const confirmed = await appConfirm(
      `重置抽奖进度？\n本场已有 ${lotteryConfig.cardListWinAll.length} 人中奖。重置会清空中奖记录和抽奖历史。\n已保存的活动配置、舞台外观和音乐会保留。`,
      { confirmText: '重置进度', destructive: true, warning: '此操作无法撤销。已发布的公证卡将失效，未保存的修改会丢失。' },
    )
    if (!confirmed || !canReset()) return
    if (!lotteryConfig.clearLocalStorage()) {
      toast('未能清空抽奖进度，请检查浏览器存储权限后重试', 7000)
      return
    }
    location.reload()
  }

  async function handleFactoryReset() {
    if (!canReset()) return
    const proceed = await appConfirm(
      '恢复出厂设置？\n将清空当前浏览器在本站保存的活动配置、名单、中奖记录、旧进度备份、图片、音乐和全部偏好。',
      { confirmText: '继续', warning: '请先导出需要保留的配置、中奖名单和验证文件。' },
    )
    if (!proceed || !canReset()) return
    const confirmed = await appConfirm(
      `确认清空「${lotteryConfig.headerTitle}」的全部本地数据？\n清空后将重新载入内置示例和恒星日冕场景。`,
      { confirmText: '确认清空', destructive: true, warning: '此操作无法撤销。已下载的文件和离线程序会保留。' },
    )
    if (!confirmed || !canReset()) return
    setFactoryStatus('pending')
    const result = await restoreFactorySettings()
    if (result.status === 'blocked') {
      setFactoryStatus(null)
      toast('未能清空抽奖进度，已停止恢复出厂设置。请检查浏览器存储权限后重试', 7000)
      return
    }
    if (result.status === 'partial') {
      setFactoryStatus(result.failed)
      return
    }
    location.reload()
  }

  const sampleAvatarUri = useMemo(
    () => generateAvatarFor(sampleName, avatarStyle),
    [sampleName, avatarStyle],
  )
  const sampleEntry = rosterEntries[0]
  const sampleMeta = typeof sampleEntry === 'object' && sampleEntry
    ? (sampleEntry.employeeId ?? sampleEntry.department ?? '')
    : ''

  if (factoryStatus) {
    return (
      <div className="lottery-config-panel">
        <div className="confirm-dialog" role="alertdialog" aria-modal="true" aria-label="恢复出厂设置">
          {factoryStatus === 'pending' ? <p role="status">正在清除本地数据…</p> : (
            <>
              <p className="confirm-message">抽奖进度已清空，部分数据未能清除。</p>
              <p className="confirm-warning">请检查浏览器存储权限，刷新后再试。未清除的项目包括{factoryStatus.join('、')}。</p>
              <div className="confirm-btns">
                <button type="button" className="primary" onClick={() => location.reload()}>刷新页面</button>
              </div>
            </>
          )}
        </div>
      </div>
    )
  }

  return (
    <>
      <div className="lottery-config-panel" onClick={e => { if (!resetDisabled && e.target === e.currentTarget) onClose() }}>
      <div className="config-shell" role="dialog" aria-modal="true" aria-label="抽奖配置">
        <header className="config-header">
          <div>
            <h2 className="panel-title">活动配置</h2>
            <p className="field-hint config-subtitle">标题、名单与奖项规则需保存后生效（改动会重置进度）；图片、头像风格与揭晓节奏不清空进度。</p>
          </div>
          <button type="button" className="close-btn" aria-label="关闭" disabled={resetDisabled} onClick={onClose}>✖</button>
        </header>

        <div className="config-layout">
          <div className="config-main">
            <section className="folder-import-card-section">
              <h3>活动文件夹批量导入</h3>
              <p className="field-hint">
                准备一个本地文件夹，<strong>放什么就覆盖什么，没放的保持现状</strong>。支持 <code>event.json</code>、<code>prizes.csv/.xlsx</code>、<code>roster.csv/.xlsx/.txt</code>、<code>prizes/</code>、<code>avatars/</code> 与 <code>bgm.*</code>，导入前会列出完整变更预览。
              </p>
              <div
                className={'folder-dropzone' + (folderDragging ? ' is-dragging' : '')}
                onDragOver={e => { e.preventDefault(); setFolderDragging(true) }}
                onDragLeave={e => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFolderDragging(false)
                }}
                onDrop={e => void handleFolderDrop(e)}
              >
                <div className="folder-dropzone-text">
                  <strong>{folderParsing ? '正在解析文件夹…' : '拖入活动文件夹到此处，或点击下方按钮选择'}</strong>
                  <span>一次性写入浏览器本地存储（含离线头像与奖品图），完成后与原文件夹断开关联；后续修改原文件夹不会自动同步，删除原文件夹也不影响已导入数据，如需更新重新拖入即可。</span>
                </div>
                <div className="folder-dropzone-actions">
                  <button
                    type="button"
                    className="folder-pick-btn"
                    disabled={folderParsing}
                    onClick={() => folderInputRef.current?.click()}
                  >
                    {folderParsing ? '解析中…' : '选择活动文件夹'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      downloadEventFolderTemplate()
                      toast('已下载活动文件夹模板，解压后按需修改并拖入导入')
                    }}
                  >
                    下载文件夹模板
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSkillDialog(true)}
                  >
                    获取导入 Skill
                  </button>
                  <input ref={folderInputRef} type="file" multiple hidden onChange={handleFolderInput} />
                </div>
              </div>
            </section>

            <section>
              <h3>活动标题</h3>
              <input className="title-input" value={title} onChange={e => setTitle(e.target.value)} />
            </section>

            <section>
              <h3>抽奖音效与蓄力</h3>
              <p className="field-hint">音效和背景音乐可分别静音。关闭倒计时会跳过开抽前的蓄势和倒数。开关立即生效。</p>
              <div className="toggle-row">
                <label className="sound-toggle">
                  <input
                    type="checkbox"
                    checked={soundOn}
                    onChange={e => setSoundEnabled(e.target.checked)}
                  />
                  <span>音效{soundOn ? '已开启' : '已关闭'}</span>
                </label>
                <label className="sound-toggle">
                  <input
                    type="checkbox"
                    checked={countdownOn}
                    onChange={e => { setCountdownEnabled(e.target.checked); setCountdownOn(e.target.checked) }}
                  />
                  <span>倒计时{countdownOn ? '已开启' : '已关闭'}</span>
                </label>
              </div>
            </section>

            <section>
              <h3>背景音乐</h3>
              <p className="field-hint">
                选择「跟随舞台」自动配乐，或固定一首。试听一轮涵盖暖场到中奖，不会抽取名单。
              </p>
              <div className="music-presets" role="group" aria-label="内置动态曲风">
                {MUSIC_PRESETS.map(p => (
                  <button
                    key={p.id}
                    type="button"
                    data-preset={p.id}
                    className={'music-preset-option' + (musicPreset === p.id ? ' selected' : '')}
                    aria-pressed={musicPreset === p.id}
                    onClick={() => handleSelectMusicPreset(p.id)}
                  >
                    <span className="music-preset-name">{p.name}</span>
                    <span className="music-preset-desc">{p.desc}</span>
                  </button>
                ))}
              </div>
              <div className="inline-controls">
                <button type="button" onClick={previewMusic} aria-pressed={!!preview}>
                  {preview ? '停止试听' : '试听一轮'}
                </button>
                <button type="button" disabled={!!preview} onClick={() => void toggleMusic()}>
                  {musicPlaying ? '暂停音乐' : customMusic ? '播放上传的音乐' : '播放暖场'}
                </button>
                <button type="button" disabled={writingMedia} onClick={() => musicFileRef.current?.click()}>上传背景音乐</button>
                <input ref={musicFileRef} type="file" accept="audio/*" hidden onChange={handleMusicFile} />
                {customMusic
                  ? <button type="button" disabled={writingMedia} onClick={handleClearMusic}>恢复内置音乐</button>
                  : null}
                {preview
                  ? <span className="inline-status" role="status">{musicName(activeScore)} · {preview}</span>
                  : !customMusic && <span className="inline-status">当前曲目　{musicName(activeScore)}</span>}
              </div>
              {customMusic && (
                <p className="field-hint music-custom-note">
                  现在优先播放你上传的音乐。点「恢复内置音乐」即可切回上方曲风。
                </p>
              )}
            </section>

            <section>
              <h3>头像风格</h3>
              <p className="field-hint">没自带头像时的默认生成款。点选即换，保存后生效（不影响已抽进度）。</p>
              <div className="avatar-styles">
                {avatarPreviews.map(p => (
                  <button
                    key={p.id}
                    type="button"
                    className={'avatar-style-option' + (avatarStyle === p.id ? ' selected' : '')}
                    aria-pressed={avatarStyle === p.id}
                    onClick={() => setAvatarStyle(p.id)}
                  >
                    <img src={p.uri} alt="" />
                    <span>{p.label}</span>
                  </button>
                ))}
              </div>
              {currentAvatarStyle?.heavy && rosterNames.length > AVATAR_HEAVY_WARN && (
                <p className="perf-warning">
                  {avatarAutoDowngrade
                    ? `当前 ${rosterNames.length} 人较多，抽奖时会自动改用轻量首字头像（这里仍显示你选的风格）。`
                    : `当前 ${rosterNames.length} 人用「${currentAvatarStyle.label}」头像可能卡顿，建议换轻量风格，或打开下方自动降级。`}
                </p>
              )}
              <label className="sound-toggle">
                <input
                  type="checkbox"
                  checked={avatarAutoDowngrade}
                  onChange={e => setAvatarAutoDowngrade(e.target.checked)}
                />
                <span>大名单自动用轻量头像</span>
              </label>
            </section>

            <section>
              <h3>奖项（{prizes.length} 个，共 {totalPrizeCount} 份）</h3>
              <p className="field-hint">
                「总数」是该奖项的获奖名额；「每轮抽取」是点一次「停！」开出的人数。奖品总数不能超过名单人数。
                「简洁」适合连续开奖，「隆重」会延长揭晓停顿与飞出过程并强化聚光；只影响演出，不改变抽奖结果，保存后生效。
              </p>
              <div className="prize-table-wrap">
                <table className="prize-table">
                  <thead>
                    <tr><th>名称</th><th>总数</th><th>每轮抽取</th><th>揭晓节奏</th><th>奖品图</th><th></th></tr>
                  </thead>
                  <tbody>
                    {prizes.map((p, i) => (
                      <tr key={i}>
                        <td><input value={p.name} onChange={e => updatePrize(i, { name: e.target.value })} /></td>
                        <td><input type="number" min={1} value={p.count} onChange={e => updatePrize(i, { count: Number(e.target.value) })} /></td>
                        <td><input type="number" min={1} value={p.everyTimeGet} onChange={e => updatePrize(i, { everyTimeGet: Number(e.target.value) })} /></td>
                        <td><select
                          className="prize-presentation-select"
                          aria-label={`第${i + 1}个奖项的揭晓节奏`}
                          value={p.presentation ?? 'standard'}
                          onChange={e => updatePrize(i, { presentation: e.target.value === 'ceremonial' ? 'ceremonial' : 'standard' })}
                        >
                          <option value="standard">简洁</option>
                          <option value="ceremonial">隆重</option>
                        </select></td>
                        <td className="prize-img-cell">
                          {p.img && !isImageRef(p.img) && <img className="prize-img-thumb" src={p.img} alt="奖品图" />}
                          <label className="prize-img-upload">
                            {p.img ? '换图' : '传图'}
                            <input type="file" accept="image/*" hidden onChange={e => handlePrizeImage(i, e)} />
                          </label>
                          {p.img && <button type="button" onClick={() => updatePrize(i, { img: undefined })}>去掉</button>}
                        </td>
                        <td><button type="button" onClick={() => setPrizes(prev => prev.filter((_, j) => j !== i))}>删除</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <button type="button" onClick={() => setPrizes(prev => [...prev, { name: `奖项${prev.length + 1}`, count: 1, everyTimeGet: 1 }])}>
                + 添加奖项
              </button>
            </section>

            <section>
              <h3>
                抽奖名单（{rosterNames.length} 人{dupCount > 0 ? `，含重名 ${dupCount} 处，会自动区分` : ''}）
              </h3>
              <p className="field-hint">
                每行一个人：「名字」或「名字,头像链接」（http(s) 或 data:image 链接才识别为头像，没有头像时按名字自动生成）。
                可直接从 Excel 整列复制后粘贴（第二列不是链接时只取名字）。文件导入支持 .txt / .csv / .xlsx（自动识别 UTF-8、UTF-16 或 GBK 编码）。
              </p>
              <p className="field-hint roster-identity-hint">
                要带工号、部门：首行写表头，如「姓名,工号,部门」（也认 名字、编号、头像，英文 name、employee_id、department、avatar），列顺序随意，头像列放最后。
                工号用来区分同名的人，修改工号会重置进度；部门只用于展示和导出。支持带双引号的 CSV 单元格（如含逗号的部门名）。
              </p>
              {dupCount > 0 && (
                <p className="field-hint roster-duplicate-hint">
                  {rosterWithIdentity
                    ? '重名的人在卡片上显示工号；控制窗、中奖名单和喜报里会附上工号（没有工号时附部门）。'
                    : '名单里有重名：首行加上「姓名,工号」表头并填写工号，揭晓和导出时就能分清是谁。'}
                </p>
              )}
              {rosterHints.duplicateEmployeeIds.map(({ id, count }) => (
                <p className="perf-warning roster-warning" key={id}>工号 {id} 重复 {count} 处，请核对（不影响保存）</p>
              ))}
              {rosterHints.ignoredColumns && (
                <p className="perf-warning roster-warning">检测到多列内容但没有表头，附加列被忽略；首行加上「姓名,部门」可启用</p>
              )}
              {rosterNames.length > PERF_WARN_ROSTER && (
                <p className="perf-warning">
                  ⚠ 名单 {rosterNames.length} 人较多，3D 旋转抽奖在部分设备上可能不流畅，建议精简到 {PERF_WARN_ROSTER} 人以内或分批抽奖。
                </p>
              )}
              <textarea
                value={rosterText}
                onChange={e => setRosterText(e.target.value)}
                placeholder={'张三\n李四\n王五'}
              />
              <div>
                <button type="button" onClick={() => rosterFileRef.current?.click()}>从文件导入名单（.txt / .csv / .xlsx）</button>
                <input ref={rosterFileRef} type="file" accept=".txt,.csv,.xlsx" hidden onChange={handleRosterFile} />
              </div>
            </section>
            <section className="factory-reset" aria-label="危险操作">
              <div>
                <h3>危险操作</h3>
                <p>清空本站的活动、抽奖记录、图片、音乐和偏好。仅需重抽时，请用「重置抽奖进度」。</p>
              </div>
              <button type="button" disabled={resetDisabled} onClick={handleFactoryReset}>恢复出厂设置</button>
            </section>
          </div>

          <aside className="config-preview-aside" aria-label="中奖卡实时预览">
            <div className="preview-stage-card">
              <div className="preview-honor-card">
                <img className="preview-avatar" src={sampleAvatarUri} alt="" />
                <div className="preview-name">{sampleName}</div>
                {sampleMeta && <div className="preview-meta">{sampleMeta}</div>}
              </div>
              <p className="preview-caption">中奖荣誉卡实时预览</p>
              <p className="preview-sub">切换头像风格或修改名单即刻刷新，右侧效果与大屏揭晓一致。</p>
            </div>
          </aside>
        </div>

        <footer className="panel-actions">
          <p className="apply-impact">{changesProgress
            ? `本次保存将清空中奖进度和随机流水${resetReasons.length ? `（改动了：${shortResetReasons(resetReasons)}）` : ''}，应用前会再次确认。`
            : '当前名单与奖项规则未变，保存后保留中奖进度。'}</p>
          <div className="panel-action-row">
            <button type="button" className="primary" disabled={saving} onClick={handleSave}>{saving ? '保存中…' : '保存并应用'}</button>
            <button type="button" disabled={writingMedia} onClick={handleExportConfig}>导出配置 JSON</button>
            <button type="button" onClick={() => configFileRef.current?.click()}>导入配置 JSON</button>
            <input ref={configFileRef} type="file" accept=".json" hidden onChange={handleConfigFile} />
            <button type="button" onClick={() => exportWinnersCsv(lotteryConfig.prizeList, lotteryConfig.cardList)}>导出中奖名单 CSV</button>
            {rejectedProgress && <button type="button" onClick={() => exportRejectedProgress(rejectedProgress)}>导出未恢复的旧进度</button>}
            <button type="button" className="danger" disabled={resetDisabled} onClick={handleResetProgress}>重置抽奖进度</button>
          </div>
        </footer>
      </div>
    </div>
      {folderImportPkg && (
        <LotteryFolderImportModal
          pkg={folderImportPkg}
          baseline={buildCurrentBaseline()}
          onClose={() => setFolderImportPkg(null)}
          onAppliedWithoutReload={handleFolderAppliedWithoutReload}
        />
      )}
      {showSkillDialog && (
        <LotterySkillDialog onClose={() => setShowSkillDialog(false)} />
      )}
    </>
  )
}
