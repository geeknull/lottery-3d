// 活动文件夹增量导入核心逻辑：
// - 放什么就覆盖什么，没放的保持浏览器现有配置不变；
// - 支持 event.json、prizes.csv/.xlsx、roster.csv/.xlsx/.txt、prizes/、avatars/、bgm.*；
// - .xlsx 通过动态 import('./xlsx-reader') 按需懒加载，不增加首屏主包体积；
// - 纯逻辑与浏览器副作用解耦，支持完整单元测试。

import { AVATAR_STYLES, DEFAULT_AVATAR_STYLE } from './avatar-styles'
import { configHash, decodeTextFile, isPrizePresentation, normalizeRoster, parseRosterEntries, PERF_WARN_ROSTER } from './config-store'
import type { PrizeConfig, RosterEntry, UserLotteryConfig } from './config-store'
import { collectConfigImageRefs, persistConfigImages } from './config-images'
import { progressResetReasons } from './config-apply'
import type { ProgressResetReason } from './config-apply'
import { parseCsvTable } from './csv'
import { gcImages } from './image-store'
import { compressImageToDataUrl } from './image-utils'
import { clearMusic, putMusic } from './lottery-music-store'
import { isMusicPresetId, MUSIC_PRESETS, setMusicPreset } from './lottery-music'
import type { MusicPresetId } from './lottery-music'
import { setCountdownEnabled } from './lottery-countdown'
import { setSoundEnabled } from './lottery-sound'
import { applyCustomColors, applyTheme, THEMES } from './lottery-theme'
import type { ThemeId } from './lottery-theme'
import { normalizeHexColor } from './custom-colors'
import type { CustomColorSlot, CustomColorsPatch } from './custom-colors'
import { updateStageAppearance } from './stage-appearance'
import type { ActionDock, BackdropStarsMode, IdleLayout, PrizeDock, StageAppearance, TitleAlign } from './stage-appearance'
import { createIdAllocator } from './lottery-config-users'
import { isSceneId, SCENES, type SceneId } from '../stage/catalog'

export interface FolderFileEntry {
  path: string // 规范化后的相对路径（`/` 分隔，已剥离统一顶层文件夹名）
  file: File
}

export type FolderImportModuleId =
  | 'title'
  | 'prizes'
  | 'prizeImages'
  | 'roster'
  | 'avatars'
  | 'avatarStyle'
  | 'appearance'
  | 'audio'

export interface FolderImportBaseline {
  config: UserLotteryConfig
  activeHash: string
  theme: ThemeId
  appearance: StageAppearance
  musicPreset: MusicPresetId
  sound: boolean
  countdown: boolean
  hasCustomMusic: boolean
  progress: { winners: number; draws: number }
}

interface ParsedPrizeRow {
  prize: PrizeConfig
  imageRef?: string // 表格中显式填写的本地图片路径/文件名
}

interface ParsedRosterRow {
  entry: RosterEntry
  avatarRef?: string // 表格中显式填写的本地头像路径/文件名
}

interface ParsedEventMeta {
  headerTitle?: string
  prizes?: ParsedPrizeRow[]
  roster?: ParsedRosterRow[]
  avatarStyle?: string
  avatarAutoDowngrade?: boolean
  theme?: ThemeId
  customColors?: CustomColorsPatch
  appearance?: Partial<StageAppearance>
  musicPreset?: MusicPresetId
  sound?: boolean
  countdown?: boolean
  musicFile?: string
  clearCustomMusic?: boolean
}

export interface ParsedFolderPackage {
  folderName: string
  fileCount: number
  eventMeta: ParsedEventMeta | null
  prizesSource: string | null
  prizes: ParsedPrizeRow[] | null
  rosterSource: string | null
  roster: ParsedRosterRow[] | null
  prizeImageFiles: Map<string, File> // key 为相对路径，如 prizes/一等奖.png
  avatarImageFiles: Map<string, File> // key 为相对路径，如 avatars/E001.jpg
  allFiles: Map<string, File> // 全部非忽略文件，供显式相对路径查找
  musicSource: string | null
  musicFile: File | null
  parseErrors: string[]
  parseWarnings: string[]
  ignoredFiles: string[]
  detectedModules: FolderImportModuleId[]
}

export interface FolderImportModuleSummary {
  id: FolderImportModuleId
  label: string
  detected: boolean
  enabled: boolean
  summary: string
  details: string[]
}

export interface FolderImportPreview {
  folderName: string
  fileCount: number
  modules: FolderImportModuleSummary[]
  nextConfig: UserLotteryConfig
  configChanged: boolean
  pendingPrizeImages: Map<number, File>
  pendingAvatarImages: Map<number, File>
  nextTheme?: ThemeId
  nextCustomColors?: CustomColorsPatch
  nextAppearance?: Partial<StageAppearance>
  nextMusicPreset?: MusicPresetId
  nextSound?: boolean
  nextCountdown?: boolean
  nextMusicFile?: File
  clearCustomMusic: boolean
  resetsProgress: boolean
  resetReasons: ProgressResetReason[]
  errors: string[]
  warnings: string[]
  hasAnyChange: boolean
}

const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif'])
const AUDIO_EXTS = new Set(['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac'])
const IGNORED_BASENAMES = new Set(['.ds_store', 'thumbs.db', 'desktop.ini'])
const REMOTE_OR_REF_PATTERN = /^(https?:\/\/|data:image\/|idb:)/i
const LAYOUT_SET = new Set<IdleLayout>(['sphere', 'helix', 'grid', 'table'])
const PRIZE_DOCK_SET = new Set<PrizeDock>(['bottom', 'left', 'top'])
const ACTION_DOCK_SET = new Set<ActionDock>(['bottom', 'with-prizes'])
const TITLE_ALIGN_SET = new Set<TitleAlign>(['center', 'left', 'hidden'])
const STARS_MODE_SET = new Set<BackdropStarsMode>(['auto', 'on', 'off'])
const THEME_IDS = new Set<string>(THEMES.map(t => t.id))
const AVATAR_STYLE_IDS = new Set<string>(AVATAR_STYLES.map(s => s.id))

const KNOWN_EVENT_KEYS = new Set([
  'version',
  'headerTitle',
  'prizes',
  'roster',
  'avatarStyle',
  'avatarAutoDowngrade',
  'theme',
  'customColors',
  'appearance',
  'musicPreset',
  'sound',
  'countdown',
  'musicFile',
  'clearCustomMusic',
])

const PRIZE_COLUMN_ALIASES: Record<string, 'name' | 'count' | 'everyTimeGet' | 'presentation' | 'img'> = {
  名称: 'name',
  奖项: 'name',
  奖项名称: 'name',
  奖品: 'name',
  奖品名称: 'name',
  name: 'name',
  prize: 'name',
  prize_name: 'name',
  title: 'name',
  总数: 'count',
  数量: 'count',
  名额: 'count',
  总名额: 'count',
  份数: 'count',
  count: 'count',
  total: 'count',
  quantity: 'count',
  每轮抽取: 'everyTimeGet',
  每轮: 'everyTimeGet',
  每次抽取: 'everyTimeGet',
  单轮人数: 'everyTimeGet',
  每次: 'everyTimeGet',
  every_time_get: 'everyTimeGet',
  everytimeget: 'everyTimeGet',
  per_round: 'everyTimeGet',
  perround: 'everyTimeGet',
  揭晓节奏: 'presentation',
  节奏: 'presentation',
  presentation: 'presentation',
  奖品图: 'img',
  图片: 'img',
  img: 'img',
  image: 'img',
  picture: 'img',
  photo: 'img',
}

const ROSTER_COLUMN_ALIASES: Record<string, 'name' | 'employeeId' | 'department' | 'avatar'> = {
  姓名: 'name',
  名字: 'name',
  员工姓名: 'name',
  成员姓名: 'name',
  用户名: 'name',
  真实姓名: 'name',
  name: 'name',
  full_name: 'name',
  fullname: 'name',
  username: 'name',
  工号: 'employeeId',
  编号: 'employeeId',
  员工工号: 'employeeId',
  员工编号: 'employeeId',
  成员编号: 'employeeId',
  学号: 'employeeId',
  employee_id: 'employeeId',
  employeeid: 'employeeId',
  emp_id: 'employeeId',
  empid: 'employeeId',
  staff_id: 'employeeId',
  job_number: 'employeeId',
  id: 'employeeId',
  部门: 'department',
  所属部门: 'department',
  部门名称: 'department',
  组织: 'department',
  团队: 'department',
  department: 'department',
  dept: 'department',
  team: 'department',
  org: 'department',
  头像: 'avatar',
  头像链接: 'avatar',
  照片: 'avatar',
  avatar: 'avatar',
  avatar_url: 'avatar',
  photo: 'avatar',
  image: 'avatar',
}

function getExt(path: string): string {
  const dot = path.lastIndexOf('.')
  if (dot <= path.lastIndexOf('/')) return ''
  return path.slice(dot + 1).toLowerCase()
}

function getBaseName(path: string): string {
  const slash = path.lastIndexOf('/')
  return slash === -1 ? path : path.slice(slash + 1)
}

function stripExt(fileName: string): string {
  const dot = fileName.lastIndexOf('.')
  return dot > 0 ? fileName.slice(0, dot) : fileName
}

function normalizePath(raw: string): string {
  return raw.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+/g, '/')
}

function shouldIgnorePath(path: string): boolean {
  const segments = path.split('/').filter(Boolean)
  if (segments.length === 0) return true
  for (const seg of segments) {
    const lower = seg.toLowerCase()
    if (seg.startsWith('.') || lower === '__macosx' || IGNORED_BASENAMES.has(lower)) {
      return true
    }
  }
  return false
}

// 规范化 <input webkitdirectory> 或多文件选择的结果：去除统一顶层目录前缀并过滤系统垃圾文件。
export function normalizeFolderFiles(files: FileList | readonly File[]): { folderName: string; entries: FolderFileEntry[] } {
  const rawList: { rawPath: string; file: File }[] = []
  for (const file of Array.from(files)) {
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath
    const rawPath = normalizePath(rel && rel.length > 0 ? rel : file.name)
    if (!shouldIgnorePath(rawPath)) {
      rawList.push({ rawPath, file })
    }
  }
  return stripCommonRoot(rawList)
}

function stripCommonRoot(rawList: { rawPath: string; file: File }[]): { folderName: string; entries: FolderFileEntry[] } {
  if (rawList.length === 0) {
    return { folderName: '活动文件夹', entries: [] }
  }
  const firstSlash = rawList[0].rawPath.indexOf('/')
  if (firstSlash > 0) {
    const root = rawList[0].rawPath.slice(0, firstSlash)
    const prefix = `${root}/`
    if (rawList.every(item => item.rawPath.startsWith(prefix))) {
      return {
        folderName: root,
        entries: rawList.map(item => ({ path: item.rawPath.slice(prefix.length), file: item.file })),
      }
    }
  }
  return {
    folderName: '所选文件',
    entries: rawList.map(item => ({ path: item.rawPath, file: item.file })),
  }
}

interface WebkitFileEntry {
  isFile: boolean
  isDirectory: boolean
  name: string
  file(success: (file: File) => void, error?: (err: unknown) => void): void
  createReader(): {
    readEntries(success: (entries: WebkitFileEntry[]) => void, error?: (err: unknown) => void): void
  }
}

async function readAllDirectoryEntries(dir: WebkitFileEntry): Promise<WebkitFileEntry[]> {
  const reader = dir.createReader()
  const all: WebkitFileEntry[] = []
  while (true) {
    const batch = await new Promise<WebkitFileEntry[]>((resolve, reject) => {
      reader.readEntries(resolve, reject)
    })
    if (batch.length === 0) break
    all.push(...batch)
  }
  return all
}

async function walkWebkitEntry(entry: WebkitFileEntry, prefix: string, out: { rawPath: string; file: File }[]): Promise<void> {
  const currentPath = prefix ? `${prefix}/${entry.name}` : entry.name
  if (shouldIgnorePath(currentPath)) return
  if (entry.isFile) {
    const file = await new Promise<File>((resolve, reject) => entry.file(resolve, reject))
    out.push({ rawPath: normalizePath(currentPath), file })
  } else if (entry.isDirectory) {
    const children = await readAllDirectoryEntries(entry)
    for (const child of children) {
      await walkWebkitEntry(child, currentPath, out)
    }
  }
}

// 解析拖拽进来的文件夹或文件列表（兼容 Chromium / Firefox / Safari 的 webkitGetAsEntry）。
export async function collectDroppedFolderFiles(dataTransfer: DataTransfer): Promise<{ folderName: string; entries: FolderFileEntry[] }> {
  const items = Array.from(dataTransfer.items ?? [])
  const webkitEntries: WebkitFileEntry[] = []
  for (const item of items) {
    const getter = (item as DataTransferItem & { webkitGetAsEntry?: () => WebkitFileEntry | null }).webkitGetAsEntry
    if (typeof getter === 'function') {
      const entry = getter.call(item)
      if (entry) webkitEntries.push(entry)
    }
  }
  if (webkitEntries.length > 0) {
    const rawList: { rawPath: string; file: File }[] = []
    for (const entry of webkitEntries) {
      await walkWebkitEntry(entry, '', rawList)
    }
    return stripCommonRoot(rawList)
  }
  return normalizeFolderFiles(dataTransfer.files)
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function normalizeHeaderKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/[\s-]+/g, '_')
}

async function readFileRows(file: File, path: string): Promise<string[][]> {
  const ext = getExt(path)
  if (ext === 'xls') {
    throw new Error(`${path} 是旧版 .xls 格式，请另存为 .xlsx 或 .csv 后再导入`)
  }
  const buffer = await file.arrayBuffer()
  if (ext === 'xlsx') {
    const { parseXlsxToRows } = await import('./xlsx-reader')
    return parseXlsxToRows(buffer)
  }
  const text = decodeTextFile(buffer)
  return parseCsvTable(text)
}

function parsePresentationValue(raw: string, rowLabel: string, errors: string[]): 'standard' | 'ceremonial' | undefined {
  const trimmed = raw.trim().toLowerCase()
  if (!trimmed) return undefined
  if (trimmed === '简洁' || trimmed === 'standard') return 'standard'
  if (trimmed === '隆重' || trimmed === 'ceremonial') return 'ceremonial'
  errors.push(`${rowLabel} 的揭晓节奏「${raw.trim()}」无效（仅支持 简洁 / 隆重 或 standard / ceremonial）`)
  return undefined
}

function parsePrizesRows(rows: string[][], source: string, errors: string[]): ParsedPrizeRow[] {
  if (rows.length === 0) {
    errors.push(`${source} 内容为空`)
    return []
  }
  const headerCells = rows[0].map(normalizeHeaderKey)
  const columns = headerCells.map(cell => PRIZE_COLUMN_ALIASES[cell] ?? null)
  const nameIdx = columns.indexOf('name')
  const countIdx = columns.indexOf('count')
  if (nameIdx === -1 || countIdx === -1) {
    errors.push(`${source} 缺少必需表头「名称」或「总数」（支持中文或 name/count）`)
    return []
  }
  const everyIdx = columns.indexOf('everyTimeGet')
  const presIdx = columns.indexOf('presentation')
  const imgIdx = columns.indexOf('img')

  const result: ParsedPrizeRow[] = []
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i]
    const rowLabel = `${source} 第 ${i + 1} 行`
    const name = (row[nameIdx] ?? '').trim()
    const countRaw = (row[countIdx] ?? '').trim()
    if (!name && !countRaw) continue
    if (!name) {
      errors.push(`${rowLabel} 奖项名称为空`)
      continue
    }
    const count = Number(countRaw)
    if (!countRaw || !Number.isFinite(count) || count < 1) {
      errors.push(`${rowLabel}「${name}」的总数（${countRaw || '空'}）无效，需为大于等于 1 的数字`)
      continue
    }
    const everyRaw = everyIdx >= 0 ? (row[everyIdx] ?? '').trim() : ''
    const everyTimeGet = everyRaw ? Number(everyRaw) : 1
    if (!Number.isFinite(everyTimeGet) || everyTimeGet < 1) {
      errors.push(`${rowLabel}「${name}」的每轮抽取数（${everyRaw}）无效，需为大于等于 1 的数字`)
      continue
    }
    const presentation = presIdx >= 0 ? parsePresentationValue(row[presIdx] ?? '', rowLabel, errors) : undefined
    const imgRaw = imgIdx >= 0 ? (row[imgIdx] ?? '').trim() : ''
    const prize: PrizeConfig = {
      name,
      count,
      everyTimeGet,
      ...(presentation ? { presentation } : {}),
    }
    let imageRef: string | undefined
    if (imgRaw) {
      if (REMOTE_OR_REF_PATTERN.test(imgRaw)) {
        prize.img = imgRaw
      } else {
        imageRef = normalizePath(imgRaw)
      }
    }
    result.push({ prize, imageRef })
  }

  if (result.length === 0 && errors.length === 0) {
    errors.push(`${source} 没有解析出任何有效奖项`)
  }
  return result
}

async function parseRosterFile(file: File, source: string, errors: string[], warnings: string[]): Promise<ParsedRosterRow[]> {
  const ext = getExt(source)
  if (ext === 'xls') {
    errors.push(`${source} 是旧版 .xls 格式，请另存为 .xlsx 或 .csv 后再导入`)
    return []
  }

  let rows: string[][]
  let decodedText: string | null = null
  if (ext === 'xlsx') {
    try {
      rows = await readFileRows(file, source)
    } catch (err) {
      errors.push(err instanceof Error ? err.message : `读取 ${source} 失败`)
      return []
    }
  } else {
    decodedText = decodeTextFile(await file.arrayBuffer())
    if (decodedText.includes('\ufffd')) {
      warnings.push(`${source} 存在无法识别的乱码字符，建议另存为 UTF-8 后复核名单`)
    }
    rows = parseCsvTable(decodedText)
  }

  if (rows.length === 0) {
    errors.push(`${source} 没有解析出任何参与者`)
    return []
  }

  // 检测灵活表头（支持姓名列位于任意列，以及常见飞书/钉钉/企微导出列名）
  const headerKeys = rows[0].map(normalizeHeaderKey)
  const columns = headerKeys.map(key => ROSTER_COLUMN_ALIASES[key] ?? null)
  const nameIdx = columns.indexOf('name')
  const hasKnownExtra = columns.some((col, idx) => idx !== nameIdx && col !== null)
  const singleNameHeader = rows[0].length === 1 && nameIdx === 0 && rows.length > 1

  if (nameIdx !== -1 && (hasKnownExtra || singleNameHeader)) {
    const empIdx = columns.indexOf('employeeId')
    const deptIdx = columns.indexOf('department')
    const avatarIdx = columns.indexOf('avatar')
    const result: ParsedRosterRow[] = []

    for (let i = 1; i < rows.length; i++) {
      const row = rows[i]
      const name = (row[nameIdx] ?? '').trim()
      if (!name) continue
      const entry: RosterEntry = { name }
      const employeeId = empIdx >= 0 ? (row[empIdx] ?? '').trim() : ''
      const department = deptIdx >= 0 ? (row[deptIdx] ?? '').trim() : ''
      const avatarRaw = avatarIdx >= 0 ? (row[avatarIdx] ?? '').trim() : ''
      if (employeeId) entry.employeeId = employeeId
      if (department) entry.department = department
      let avatarRef: string | undefined
      if (avatarRaw) {
        if (REMOTE_OR_REF_PATTERN.test(avatarRaw)) {
          entry.avatar = avatarRaw
        } else {
          avatarRef = normalizePath(avatarRaw)
        }
      }
      result.push({ entry, avatarRef })
    }
    if (result.length === 0) {
      errors.push(`${source} 表头下方没有有效名单行`)
    }
    return result
  }

  // 无表头纯文本/旧格式：文本文件复用 parseRosterEntries，.xlsx 取首列姓名（第二列若为头像链接或本地路径也识别）
  if (decodedText !== null) {
    const entries = parseRosterEntries(decodedText)
    if (entries.length === 0) {
      errors.push(`${source} 没有解析出任何有效姓名`)
    }
    return entries.map(entry => ({ entry }))
  }

  const fallbackEntries: ParsedRosterRow[] = []
  for (const row of rows) {
    const name = (row[0] ?? '').trim()
    if (!name) continue
    const second = (row[1] ?? '').trim()
    const entry: RosterEntry = { name }
    if (second && REMOTE_OR_REF_PATTERN.test(second)) {
      entry.avatar = second
    }
    fallbackEntries.push({ entry })
  }
  if (fallbackEntries.length === 0) {
    errors.push(`${source} 没有解析出任何有效姓名`)
  }
  return fallbackEntries
}

function parseEventJson(rawText: string, errors: string[], warnings: string[]): ParsedEventMeta | null {
  let data: unknown
  try {
    data = JSON.parse(rawText)
  } catch {
    errors.push('event.json 不是合法的 JSON 格式，请检查逗号与引号')
    return null
  }
  if (!isPlainObject(data)) {
    errors.push('event.json 顶层必须是一个 JSON 对象')
    return null
  }

  const meta: ParsedEventMeta = {}
  for (const key of Object.keys(data)) {
    if (!KNOWN_EVENT_KEYS.has(key)) {
      warnings.push(`event.json 包含未识别字段「${key}」，已忽略`)
    }
  }

  if ('headerTitle' in data) {
    if (typeof data.headerTitle !== 'string' || !data.headerTitle.trim()) {
      errors.push('event.json 的 headerTitle 必须是非空字符串')
    } else {
      meta.headerTitle = data.headerTitle.trim()
    }
  }

  if ('prizes' in data) {
    if (!Array.isArray(data.prizes) || data.prizes.length === 0) {
      errors.push('event.json 的 prizes 必须是非空数组')
    } else {
      const parsed: ParsedPrizeRow[] = []
      data.prizes.forEach((item, idx) => {
        if (!isPlainObject(item)) {
          errors.push(`event.json 的 prizes[${idx}] 必须是对象`)
          return
        }
        const name = typeof item.name === 'string' ? item.name.trim() : ''
        const count = typeof item.count === 'number' ? item.count : Number.NaN
        const everyTimeGet = typeof item.everyTimeGet === 'number' ? item.everyTimeGet : 1
        if (!name || !Number.isFinite(count) || count < 1 || !Number.isFinite(everyTimeGet) || everyTimeGet < 1) {
          errors.push(`event.json 的 prizes[${idx}] 缺少有效名称、总数或每轮抽取数`)
          return
        }
        if (item.presentation !== undefined && !isPrizePresentation(item.presentation)) {
          errors.push(`event.json 的 prizes[${idx}].presentation 仅支持 standard 或 ceremonial`)
          return
        }
        if (item.img !== undefined && typeof item.img !== 'string') {
          errors.push(`event.json 的 prizes[${idx}].img 必须是字符串`)
          return
        }
        const prize: PrizeConfig = {
          name,
          count,
          everyTimeGet,
          ...(item.presentation ? { presentation: item.presentation } : {}),
        }
        let imageRef: string | undefined
        if (typeof item.img === 'string' && item.img.trim()) {
          const imgTrim = item.img.trim()
          if (REMOTE_OR_REF_PATTERN.test(imgTrim)) prize.img = imgTrim
          else imageRef = normalizePath(imgTrim)
        }
        parsed.push({ prize, imageRef })
      })
      if (parsed.length > 0) meta.prizes = parsed
    }
  }

  if ('roster' in data) {
    if (!Array.isArray(data.roster) || data.roster.length === 0) {
      errors.push('event.json 的 roster 必须是非空数组')
    } else {
      const parsed: ParsedRosterRow[] = []
      data.roster.forEach((item, idx) => {
        if (typeof item === 'string') {
          const name = item.trim()
          if (name) parsed.push({ entry: { name } })
          else errors.push(`event.json 的 roster[${idx}] 不能为空字符串`)
          return
        }
        if (!isPlainObject(item) || typeof item.name !== 'string' || !item.name.trim()) {
          errors.push(`event.json 的 roster[${idx}] 缺少有效姓名`)
          return
        }
        const entry: RosterEntry = { name: item.name.trim() }
        if (item.employeeId !== undefined) {
          if (typeof item.employeeId !== 'string') errors.push(`event.json 的 roster[${idx}].employeeId 必须是字符串`)
          else if (item.employeeId.trim()) entry.employeeId = item.employeeId.trim()
        }
        if (item.department !== undefined) {
          if (typeof item.department !== 'string') errors.push(`event.json 的 roster[${idx}].department 必须是字符串`)
          else if (item.department.trim()) entry.department = item.department.trim()
        }
        let avatarRef: string | undefined
        if (item.avatar !== undefined) {
          if (typeof item.avatar !== 'string') {
            errors.push(`event.json 的 roster[${idx}].avatar 必须是字符串`)
          } else if (item.avatar.trim()) {
            const avatarTrim = item.avatar.trim()
            if (REMOTE_OR_REF_PATTERN.test(avatarTrim)) entry.avatar = avatarTrim
            else avatarRef = normalizePath(avatarTrim)
          }
        }
        parsed.push({ entry, avatarRef })
      })
      if (parsed.length > 0) meta.roster = parsed
    }
  }

  if ('avatarStyle' in data) {
    if (typeof data.avatarStyle !== 'string' || !AVATAR_STYLE_IDS.has(data.avatarStyle)) {
      errors.push(`event.json 的 avatarStyle 无效（可选：${[...AVATAR_STYLE_IDS].join(' / ')}）`)
    } else {
      meta.avatarStyle = data.avatarStyle
    }
  }

  if ('avatarAutoDowngrade' in data) {
    if (typeof data.avatarAutoDowngrade !== 'boolean') {
      errors.push('event.json 的 avatarAutoDowngrade 必须是布尔值')
    } else {
      meta.avatarAutoDowngrade = data.avatarAutoDowngrade
    }
  }

  if ('theme' in data) {
    if (typeof data.theme !== 'string' || !THEME_IDS.has(data.theme)) {
      errors.push(`event.json 的 theme 无效（可选：${[...THEME_IDS].join(' / ')}）`)
    } else {
      meta.theme = data.theme as ThemeId
    }
  }

  if ('customColors' in data) {
    if (data.customColors === null) {
      meta.customColors = { stageBg: null, accent: null, winnerBg: null }
    } else if (!isPlainObject(data.customColors)) {
      errors.push('event.json 的 customColors 必须是对象或 null')
    } else {
      const patch: CustomColorsPatch = {}
      const raw = data.customColors
      for (const slot of ['stageBg', 'accent', 'winnerBg'] as CustomColorSlot[]) {
        if (!(slot in raw)) continue
        const val = raw[slot]
        if (val === null || val === '') {
          patch[slot] = null
        } else if (typeof val === 'string') {
          const normalized = normalizeHexColor(val)
          if (!normalized) errors.push(`event.json 的 customColors.${slot} 必须是 #RRGGBB 十六进制颜色或 null`)
          else patch[slot] = normalized
        } else {
          errors.push(`event.json 的 customColors.${slot} 必须是 #RRGGBB 十六进制颜色或 null`)
        }
      }
      if (Object.keys(patch).length > 0) meta.customColors = patch
    }
  }

  if ('appearance' in data) {
    if (!isPlainObject(data.appearance)) {
      errors.push('event.json 的 appearance 必须是对象')
    } else {
      const app: Partial<StageAppearance> = {}
      const raw = data.appearance
      if ('sceneId' in raw) {
        if (isSceneId(raw.sceneId)) app.sceneId = raw.sceneId
        else errors.push(`event.json 的 appearance.sceneId 无效（可选：${SCENES.map(s => s.id).join(' / ')}）`)
      }
      if ('sceneByPrize' in raw) {
        if (!isPlainObject(raw.sceneByPrize)) {
          errors.push('event.json 的 appearance.sceneByPrize 必须是奖项 ID 到场景 ID 的对象')
        } else {
          const entries: [string, SceneId][] = []
          for (const [prizeId, sceneId] of Object.entries(raw.sceneByPrize)) {
            if (!prizeId.trim()) errors.push('event.json 的 appearance.sceneByPrize 不允许空奖项 ID')
            else if (!isSceneId(sceneId)) errors.push(`event.json 的 appearance.sceneByPrize「${prizeId}」场景无效`)
            else entries.push([prizeId, sceneId])
          }
          app.sceneByPrize = Object.fromEntries(entries)
        }
      }
      if ('idleLayout' in raw) {
        if (typeof raw.idleLayout === 'string' && LAYOUT_SET.has(raw.idleLayout as IdleLayout)) app.idleLayout = raw.idleLayout as IdleLayout
        else errors.push('event.json 的 appearance.idleLayout 无效（可选：sphere / helix / grid / table）')
      }
      if ('autoShowcase' in raw) {
        if (typeof raw.autoShowcase === 'boolean') app.autoShowcase = raw.autoShowcase
        else errors.push('event.json 的 appearance.autoShowcase 必须是布尔值')
      }
      if ('prizeDock' in raw) {
        if (typeof raw.prizeDock === 'string' && PRIZE_DOCK_SET.has(raw.prizeDock as PrizeDock)) app.prizeDock = raw.prizeDock as PrizeDock
        else errors.push('event.json 的 appearance.prizeDock 无效（可选：bottom / left / top）')
      }
      if ('actionDock' in raw) {
        if (typeof raw.actionDock === 'string' && ACTION_DOCK_SET.has(raw.actionDock as ActionDock)) app.actionDock = raw.actionDock as ActionDock
        else errors.push('event.json 的 appearance.actionDock 无效（可选：bottom / with-prizes）')
      }
      if ('titleAlign' in raw) {
        if (typeof raw.titleAlign === 'string' && TITLE_ALIGN_SET.has(raw.titleAlign as TitleAlign)) app.titleAlign = raw.titleAlign as TitleAlign
        else errors.push('event.json 的 appearance.titleAlign 无效（可选：left / center / hidden）')
      }
      if ('focusMode' in raw) {
        if (typeof raw.focusMode === 'boolean') app.focusMode = raw.focusMode
        else errors.push('event.json 的 appearance.focusMode 必须是布尔值')
      }
      if ('idleSway' in raw) {
        if (typeof raw.idleSway === 'boolean') app.idleSway = raw.idleSway
        else errors.push('event.json 的 appearance.idleSway 必须是布尔值')
      }
      if ('backdropStars' in raw) {
        if (typeof raw.backdropStars === 'string' && STARS_MODE_SET.has(raw.backdropStars as BackdropStarsMode)) {
          app.backdropStars = raw.backdropStars as BackdropStarsMode
        } else {
          errors.push('event.json 的 appearance.backdropStars 无效（可选：auto / on / off）')
        }
      }
      if (Object.keys(app).length > 0) meta.appearance = app
    }
  }

  if ('musicPreset' in data) {
    if (typeof data.musicPreset !== 'string' || !isMusicPresetId(data.musicPreset)) {
      errors.push(`event.json 的 musicPreset 无效（可选：${MUSIC_PRESETS.map(p => p.id).join(' / ')}）`)
    } else {
      meta.musicPreset = data.musicPreset
    }
  }

  if ('sound' in data) {
    if (typeof data.sound !== 'boolean') errors.push('event.json 的 sound 必须是布尔值')
    else meta.sound = data.sound
  }

  if ('countdown' in data) {
    if (typeof data.countdown !== 'boolean') errors.push('event.json 的 countdown 必须是布尔值')
    else meta.countdown = data.countdown
  }

  if ('musicFile' in data) {
    if (typeof data.musicFile !== 'string' || !data.musicFile.trim()) errors.push('event.json 的 musicFile 必须是非空路径字符串')
    else meta.musicFile = normalizePath(data.musicFile.trim())
  }

  if ('clearCustomMusic' in data) {
    if (typeof data.clearCustomMusic !== 'boolean') errors.push('event.json 的 clearCustomMusic 必须是布尔值')
    else meta.clearCustomMusic = data.clearCustomMusic
  }

  return meta
}

function findRootFile(files: Map<string, File>, candidates: string[]): { path: string; file: File } | null {
  const lowerMap = new Map<string, { path: string; file: File }>()
  for (const [path, file] of files) {
    if (!path.includes('/')) {
      lowerMap.set(path.toLowerCase(), { path, file })
    }
  }
  for (const name of candidates) {
    const hit = lowerMap.get(name.toLowerCase())
    if (hit) return hit
  }
  return null
}

function findFileByRef(ref: string, preferredDir: string, dirFiles: Map<string, File>, allFiles: Map<string, File>): { path: string; file: File } | null {
  const clean = normalizePath(ref).replace(/^\.\//, '')
  const direct = allFiles.get(clean)
  if (direct) return { path: clean, file: direct }
  const withPrefix = `${preferredDir}/${clean}`
  const prefixed = dirFiles.get(withPrefix) ?? allFiles.get(withPrefix)
  if (prefixed) return { path: withPrefix, file: prefixed }

  const lowerClean = clean.toLowerCase()
  const lowerPrefixed = withPrefix.toLowerCase()
  for (const [path, file] of dirFiles) {
    if (path.toLowerCase() === lowerClean || path.toLowerCase() === lowerPrefixed || getBaseName(path).toLowerCase() === lowerClean) {
      return { path, file }
    }
  }
  for (const [path, file] of allFiles) {
    if (path.toLowerCase() === lowerClean) {
      return { path, file }
    }
  }
  return null
}

// 解析活动文件夹中实际放入的所有文件，生成可反复勾选重算的中间包（此时尚不压缩图片，保证秒出预览）。
export async function parseEventFolder(
  entries: readonly FolderFileEntry[],
  folderName = '活动文件夹',
): Promise<ParsedFolderPackage> {
  const parseErrors: string[] = []
  const parseWarnings: string[] = []
  const ignoredFiles: string[] = []
  const allFiles = new Map<string, File>()
  const prizeImageFiles = new Map<string, File>()
  const avatarImageFiles = new Map<string, File>()
  const musicDirFiles: { path: string; file: File }[] = []

  for (const { path: rawPath, file } of entries) {
    const path = normalizePath(rawPath)
    if (shouldIgnorePath(path)) continue
    allFiles.set(path, file)
    const lower = path.toLowerCase()
    const ext = getExt(path)
    if (lower.startsWith('prizes/') && IMAGE_EXTS.has(ext)) {
      prizeImageFiles.set(path, file)
    } else if (lower.startsWith('avatars/') && IMAGE_EXTS.has(ext)) {
      avatarImageFiles.set(path, file)
    } else if (lower.startsWith('music/') && AUDIO_EXTS.has(ext)) {
      musicDirFiles.push({ path, file })
    }
  }

  const recognizedPaths = new Set<string>([
    ...prizeImageFiles.keys(),
    ...avatarImageFiles.keys(),
  ])

  // 1. 解析 event.json（如存在）
  let eventMeta: ParsedEventMeta | null = null
  const eventFile = findRootFile(allFiles, ['event.json'])
  if (eventFile) {
    recognizedPaths.add(eventFile.path)
    const text = decodeTextFile(await eventFile.file.arrayBuffer())
    eventMeta = parseEventJson(text, parseErrors, parseWarnings)
  }

  // 2. 解析奖项：prizes.csv / prizes.xlsx 优先于 event.json.prizes
  let prizesSource: string | null = null
  let prizes: ParsedPrizeRow[] | null = null
  const prizesFile = findRootFile(allFiles, ['prizes.csv', 'prizes.xlsx', 'prizes.xls'])
  if (prizesFile) {
    recognizedPaths.add(prizesFile.path)
    prizesSource = prizesFile.path
    try {
      const rows = await readFileRows(prizesFile.file, prizesFile.path)
      prizes = parsePrizesRows(rows, prizesFile.path, parseErrors)
    } catch (err) {
      parseErrors.push(err instanceof Error ? err.message : `读取 ${prizesFile.path} 失败`)
    }
    if (eventMeta?.prizes) {
      parseWarnings.push(`目录同时包含 ${prizesFile.path} 与 event.json.prizes，已优先采用 ${prizesFile.path}`)
    }
  } else if (eventMeta?.prizes) {
    prizesSource = 'event.json'
    prizes = eventMeta.prizes
  }

  // 3. 解析名单：roster.csv / roster.xlsx / roster.txt 优先于 event.json.roster
  let rosterSource: string | null = null
  let roster: ParsedRosterRow[] | null = null
  const rosterFile = findRootFile(allFiles, ['roster.csv', 'roster.xlsx', 'roster.txt', 'roster.xls'])
  if (rosterFile) {
    recognizedPaths.add(rosterFile.path)
    rosterSource = rosterFile.path
    roster = await parseRosterFile(rosterFile.file, rosterFile.path, parseErrors, parseWarnings)
    if (eventMeta?.roster) {
      parseWarnings.push(`目录同时包含 ${rosterFile.path} 与 event.json.roster，已优先采用 ${rosterFile.path}`)
    }
  } else if (eventMeta?.roster) {
    rosterSource = 'event.json'
    roster = eventMeta.roster
  }

  // 4. 解析自定义背景音乐
  let musicSource: string | null = null
  let musicFile: File | null = null
  if (eventMeta?.musicFile) {
    const found = findFileByRef(eventMeta.musicFile, 'music', allFiles, allFiles)
    if (found) {
      musicSource = found.path
      musicFile = found.file
      recognizedPaths.add(found.path)
    } else {
      parseErrors.push(`event.json 指定的音乐文件不存在：${eventMeta.musicFile}`)
    }
  } else {
    const bgmCandidates = [...AUDIO_EXTS].map(ext => `bgm.${ext}`)
    const rootBgm = findRootFile(allFiles, bgmCandidates)
    if (rootBgm) {
      musicSource = rootBgm.path
      musicFile = rootBgm.file
      recognizedPaths.add(rootBgm.path)
    } else if (musicDirFiles.length > 0) {
      musicDirFiles.sort((a, b) => a.path.localeCompare(b.path))
      musicSource = musicDirFiles[0].path
      musicFile = musicDirFiles[0].file
      recognizedPaths.add(musicDirFiles[0].path)
      if (musicDirFiles.length > 1) {
        parseWarnings.push(`music/ 下有 ${musicDirFiles.length} 个音频文件，已默认选用 ${musicDirFiles[0].path}（可在 event.json 中用 musicFile 指定）`)
      }
    }
  }

  // 记录模板说明文本及未识别文件（说明文件静默跳过，其余仅作提示）
  for (const path of allFiles.keys()) {
    if (recognizedPaths.has(path)) continue
    const baseLower = getBaseName(path).toLowerCase()
    if (baseLower === 'readme.txt' || baseLower === 'readme.md' || baseLower === '说明.txt') continue
    ignoredFiles.push(path)
  }

  // 判定检测到的模块
  const detectedModules: FolderImportModuleId[] = []
  if (eventMeta?.headerTitle !== undefined) detectedModules.push('title')
  if (prizes !== null) detectedModules.push('prizes')
  if (prizeImageFiles.size > 0 || Boolean(prizes?.some(p => p.imageRef))) detectedModules.push('prizeImages')
  if (roster !== null) detectedModules.push('roster')
  if (avatarImageFiles.size > 0 || Boolean(roster?.some(r => r.avatarRef))) detectedModules.push('avatars')
  if (eventMeta?.avatarStyle !== undefined || eventMeta?.avatarAutoDowngrade !== undefined) detectedModules.push('avatarStyle')
  if (eventMeta?.theme !== undefined || eventMeta?.customColors !== undefined || eventMeta?.appearance !== undefined) detectedModules.push('appearance')
  if (
    musicFile !== null ||
    eventMeta?.clearCustomMusic === true ||
    eventMeta?.musicPreset !== undefined ||
    eventMeta?.sound !== undefined ||
    eventMeta?.countdown !== undefined
  ) {
    detectedModules.push('audio')
  }

  return {
    folderName,
    fileCount: allFiles.size,
    eventMeta,
    prizesSource,
    prizes,
    rosterSource,
    roster,
    prizeImageFiles,
    avatarImageFiles,
    allFiles,
    musicSource,
    musicFile,
    parseErrors,
    parseWarnings,
    ignoredFiles,
    detectedModules,
  }
}

function buildStemIndex(files: Map<string, File>): { exact: Map<string, { path: string; file: File }>; lower: Map<string, { path: string; file: File }[]> } {
  const exact = new Map<string, { path: string; file: File }>()
  const lower = new Map<string, { path: string; file: File }[]>()
  for (const [path, file] of files) {
    const stem = stripExt(getBaseName(path)).trim()
    if (!stem) continue
    if (!exact.has(stem)) exact.set(stem, { path, file })
    const key = stem.toLowerCase()
    const bucket = lower.get(key)
    if (bucket) bucket.push({ path, file })
    else lower.set(key, [{ path, file }])
  }
  return { exact, lower }
}

function lookupStem(index: ReturnType<typeof buildStemIndex>, key: string): { path: string; file: File } | null {
  const trimmed = key.trim()
  if (!trimmed) return null
  const exactHit = index.exact.get(trimmed)
  if (exactHit) return exactHit
  const bucket = index.lower.get(trimmed.toLowerCase())
  if (bucket && bucket.length === 1) return bucket[0]
  return null
}

// 按勾选的模块计算最终合并配置、图片配对详情、校验错误与进度重置影响。
export function buildFolderImportPreview(
  pkg: ParsedFolderPackage,
  baseline: FolderImportBaseline,
  enabledModules?: ReadonlySet<FolderImportModuleId>,
): FolderImportPreview {
  const enabled = enabledModules ?? new Set(pkg.detectedModules)
  const isEnabled = (id: FolderImportModuleId) => pkg.detectedModules.includes(id) && enabled.has(id)

  const errors: string[] = [...pkg.parseErrors]
  const warnings: string[] = [...pkg.parseWarnings]

  if (pkg.ignoredFiles.length > 0) {
    const sample = pkg.ignoredFiles.slice(0, 4).join('、')
    const suffix = pkg.ignoredFiles.length > 4 ? ` 等 ${pkg.ignoredFiles.length} 个文件` : ''
    warnings.push(`目录内有未识别的文件已忽略：${sample}${suffix}`)
  }

  // 1. 活动标题
  const useTitle = isEnabled('title') && pkg.eventMeta?.headerTitle !== undefined
  const headerTitle = useTitle ? pkg.eventMeta!.headerTitle! : baseline.config.headerTitle

  // 2. 奖项规则
  const usePrizes = isEnabled('prizes') && pkg.prizes !== null
  const prizes: PrizeConfig[] = usePrizes
    ? pkg.prizes!.map(item => ({ ...item.prize }))
    : baseline.config.prizes.map(p => ({ ...p }))

  // 3. 奖品图匹配（即使没放 prizes.csv，也能增量匹配现有奖项）
  const usePrizeImages = isEnabled('prizeImages')
  const pendingPrizeImages = new Map<number, File>()
  const usedPrizeImagePaths = new Set<string>()
  const missingPrizeRefs: string[] = []
  if (usePrizeImages) {
    const stemIndex = buildStemIndex(pkg.prizeImageFiles)
    prizes.forEach((prize, index) => {
      const explicitRef = usePrizes ? pkg.prizes![index]?.imageRef : undefined
      if (explicitRef) {
        const found = findFileByRef(explicitRef, 'prizes', pkg.prizeImageFiles, pkg.allFiles)
        if (found) {
          pendingPrizeImages.set(index, found.file)
          usedPrizeImagePaths.add(found.path)
        } else {
          missingPrizeRefs.push(`${prize.name} → ${explicitRef}`)
        }
        return
      }
      const matched = lookupStem(stemIndex, prize.name)
      if (matched) {
        pendingPrizeImages.set(index, matched.file)
        usedPrizeImagePaths.add(matched.path)
      }
    })
  }
  const unmatchedPrizeImages = usePrizeImages
    ? [...pkg.prizeImageFiles.keys()].filter(path => !usedPrizeImagePaths.has(path))
    : []
  if (missingPrizeRefs.length > 0) {
    warnings.push(`以下奖项引用的图片未找到：${missingPrizeRefs.slice(0, 5).join('、')}${missingPrizeRefs.length > 5 ? ` 等 ${missingPrizeRefs.length} 项` : ''}`)
  }
  if (unmatchedPrizeImages.length > 0) {
    warnings.push(`prizes/ 中有 ${unmatchedPrizeImages.length} 张图片未匹配到奖项名：${unmatchedPrizeImages.slice(0, 4).map(getBaseName).join('、')}`)
  }

  // 4. 名单
  const useRoster = isEnabled('roster') && pkg.roster !== null
  const normalizedRoster: RosterEntry[] = useRoster
    ? pkg.roster!.map(item => ({ ...item.entry }))
    : normalizeRoster(baseline.config.roster).map(entry => ({ ...entry }))

  // 5. 员工头像匹配（优先显式路径 → 工号 → 唯一姓名；重名无工号绝不乱配）
  const useAvatars = isEnabled('avatars')
  const pendingAvatarImages = new Map<number, File>()
  const usedAvatarPaths = new Set<string>()
  const missingAvatarRefs: string[] = []
  const ambiguousAvatarNames = new Set<string>()
  if (useAvatars) {
    const nameCounts = new Map<string, number>()
    for (const entry of normalizedRoster) {
      nameCounts.set(entry.name, (nameCounts.get(entry.name) ?? 0) + 1)
    }
    const stemIndex = buildStemIndex(pkg.avatarImageFiles)
    normalizedRoster.forEach((entry, index) => {
      const explicitRef = useRoster ? pkg.roster![index]?.avatarRef : undefined
      if (explicitRef) {
        const found = findFileByRef(explicitRef, 'avatars', pkg.avatarImageFiles, pkg.allFiles)
        if (found) {
          pendingAvatarImages.set(index, found.file)
          usedAvatarPaths.add(found.path)
        } else {
          missingAvatarRefs.push(`${entry.name} → ${explicitRef}`)
        }
        return
      }
      if (entry.employeeId) {
        const byId = lookupStem(stemIndex, entry.employeeId)
        if (byId) {
          pendingAvatarImages.set(index, byId.file)
          usedAvatarPaths.add(byId.path)
          return
        }
      }
      const byName = lookupStem(stemIndex, entry.name)
      if (byName) {
        if ((nameCounts.get(entry.name) ?? 0) > 1) {
          ambiguousAvatarNames.add(entry.name)
        } else {
          pendingAvatarImages.set(index, byName.file)
          usedAvatarPaths.add(byName.path)
        }
      }
    })
  }
  const unmatchedAvatars = useAvatars
    ? [...pkg.avatarImageFiles.keys()].filter(path => !usedAvatarPaths.has(path))
    : []
  if (ambiguousAvatarNames.size > 0) {
    warnings.push(`重名参与者「${[...ambiguousAvatarNames].slice(0, 4).join('、')}」已跳过按姓名匹配头像，请改用「工号.jpg」命名或在名单头像列显式指定`)
  }
  if (missingAvatarRefs.length > 0) {
    warnings.push(`以下名单行指定的头像文件未找到：${missingAvatarRefs.slice(0, 4).join('、')}${missingAvatarRefs.length > 4 ? ` 等 ${missingAvatarRefs.length} 项` : ''}`)
  }
  if (unmatchedAvatars.length > 0) {
    warnings.push(`avatars/ 中有 ${unmatchedAvatars.length} 张图片未匹配到当前名单：${unmatchedAvatars.slice(0, 4).map(getBaseName).join('、')}`)
  }

  // 名单质量提醒（重复工号、重名、大名单）
  if (useRoster) {
    const empCounts = new Map<string, number>()
    const nameSet = new Set<string>()
    let dupNameCount = 0
    for (const entry of normalizedRoster) {
      if (entry.employeeId) empCounts.set(entry.employeeId, (empCounts.get(entry.employeeId) ?? 0) + 1)
      if (nameSet.has(entry.name)) dupNameCount++
      else nameSet.add(entry.name)
    }
    const dupIds = [...empCounts].filter(([, count]) => count > 1)
    if (dupIds.length > 0) {
      warnings.push(`名单中存在重复工号：${dupIds.slice(0, 4).map(([id, c]) => `${id}（${c} 处）`).join('、')}`)
    }
    const hasIdentity = normalizedRoster.some(e => Boolean(e.employeeId || e.department))
    if (dupNameCount > 0 && !hasIdentity) {
      warnings.push(`名单包含 ${dupNameCount} 处重名且未提供工号，建议补充工号列以便揭晓与导出时区分`)
    }
    if (normalizedRoster.length > PERF_WARN_ROSTER) {
      warnings.push(`名单共 ${normalizedRoster.length} 人（超过 ${PERF_WARN_ROSTER} 人），建议会前在现场设备通过独立彩排确认流畅度`)
    }
  }

  // 6. 头像风格
  const useAvatarStyle = isEnabled('avatarStyle')
  const avatarStyle = (useAvatarStyle && pkg.eventMeta?.avatarStyle !== undefined)
    ? pkg.eventMeta.avatarStyle
    : (baseline.config.avatarStyle ?? DEFAULT_AVATAR_STYLE)
  const avatarAutoDowngrade = (useAvatarStyle && pkg.eventMeta?.avatarAutoDowngrade !== undefined)
    ? pkg.eventMeta.avatarAutoDowngrade
    : (baseline.config.avatarAutoDowngrade ?? false)

  // 7. 主题与舞台外观
  const useAppearance = isEnabled('appearance')
  const nextTheme = useAppearance ? pkg.eventMeta?.theme : undefined
  const nextCustomColors = useAppearance ? pkg.eventMeta?.customColors : undefined
  const nextAppearance = useAppearance ? pkg.eventMeta?.appearance : undefined
  const { sceneId, sceneByPrize, ...otherAppearance } = nextAppearance ?? {}
  const sceneName = (id?: SceneId) => SCENES.find(scene => scene.id === id)?.name
  const sceneDetails: string[] = []
  if (sceneByPrize) {
    // 在预览阶段按最终勾选的奖项表生成 ID。与正式抽奖复用同一套重名、后缀碰撞规则。
    const allocateId = createIdAllocator()
    const prizeIds = new Set(prizes.map(prize => allocateId(prize.name)))
    for (const [prizeId, id] of Object.entries(sceneByPrize)) {
      if (!prizeIds.has(prizeId)) errors.push(`appearance.sceneByPrize 中的奖项「${prizeId}」不存在`)
      sceneDetails.push(`${prizeId} → ${sceneName(id)}`)
    }
  }

  // 8. 音频与倒计时
  const useAudio = isEnabled('audio')
  const nextMusicFile = useAudio ? (pkg.musicFile ?? undefined) : undefined
  const clearCustomMusic = useAudio && !nextMusicFile && pkg.eventMeta?.clearCustomMusic === true
  const nextMusicPreset = useAudio ? pkg.eventMeta?.musicPreset : undefined
  const nextSound = useAudio ? pkg.eventMeta?.sound : undefined
  const nextCountdown = useAudio ? pkg.eventMeta?.countdown : undefined

  // 合并后最终业务校验
  if (!headerTitle.trim()) errors.push('活动标题不能为空')
  if (prizes.length === 0) errors.push('至少需要一个奖项')
  if (normalizedRoster.length === 0) errors.push('抽奖名单不能为空')
  const totalPrizeCount = prizes.reduce((sum, p) => sum + p.count, 0)
  if (normalizedRoster.length > 0 && totalPrizeCount > normalizedRoster.length) {
    errors.push(`奖品总数（${totalPrizeCount}）超过了名单人数（${normalizedRoster.length}），请调整奖项数量或补充名单`)
  }

  const nextConfig: UserLotteryConfig = {
    version: 1,
    headerTitle: headerTitle.trim(),
    prizes,
    roster: normalizedRoster.map(entry => (entry.avatar || entry.employeeId || entry.department ? entry : entry.name)),
    avatarStyle,
    ...(avatarAutoDowngrade ? { avatarAutoDowngrade: true } : {}),
  }

  const nextHash = configHash(nextConfig.headerTitle, nextConfig.prizes, nextConfig.roster)
  const resetsProgress = nextHash !== baseline.activeHash
  const resetReasons = resetsProgress
    ? progressResetReasons(
        { headerTitle: nextConfig.headerTitle, prizes: nextConfig.prizes, roster: nextConfig.roster },
        { headerTitle: baseline.config.headerTitle, prizes: baseline.config.prizes, roster: baseline.config.roster },
      )
    : []

  const configChanged = useTitle || usePrizes || pendingPrizeImages.size > 0 || useRoster || pendingAvatarImages.size > 0 || useAvatarStyle
  const hasAnyChange = configChanged || nextTheme !== undefined || nextCustomColors !== undefined || nextAppearance !== undefined || nextMusicFile !== undefined || clearCustomMusic || nextMusicPreset !== undefined || nextSound !== undefined || nextCountdown !== undefined

  const modules: FolderImportModuleSummary[] = [
    {
      id: 'title',
      label: '活动标题',
      detected: pkg.detectedModules.includes('title'),
      enabled: useTitle,
      summary: useTitle ? `更新为「${headerTitle}」` : '未包含，保持当前标题',
      details: [],
    },
    {
      id: 'prizes',
      label: '奖项规则',
      detected: pkg.detectedModules.includes('prizes'),
      enabled: usePrizes,
      summary: usePrizes
        ? `来自 ${pkg.prizesSource}：${prizes.length} 个奖项，共 ${totalPrizeCount} 份`
        : '未包含，保持当前奖项',
      details: usePrizes ? prizes.slice(0, 5).map(p => `${p.name}（${p.count} 份，每轮 ${p.everyTimeGet} 人）`) : [],
    },
    {
      id: 'prizeImages',
      label: '奖品图片',
      detected: pkg.detectedModules.includes('prizeImages'),
      enabled: usePrizeImages,
      summary: usePrizeImages
        ? `匹配 ${pendingPrizeImages.size} / ${prizes.length} 个奖项（离线存入图片库）`
        : '未包含，保持当前奖品图',
      details: usePrizeImages && unmatchedPrizeImages.length > 0 ? [`未匹配 ${unmatchedPrizeImages.length} 张`] : [],
    },
    {
      id: 'roster',
      label: '抽奖名单',
      detected: pkg.detectedModules.includes('roster'),
      enabled: useRoster,
      summary: useRoster
        ? `来自 ${pkg.rosterSource}：${normalizedRoster.length} 人${normalizedRoster.some(e => e.employeeId || e.department) ? '（含身份列）' : ''}`
        : '未包含，保持当前名单',
      details: [],
    },
    {
      id: 'avatars',
      label: '员工头像',
      detected: pkg.detectedModules.includes('avatars'),
      enabled: useAvatars,
      summary: useAvatars
        ? `匹配 ${pendingAvatarImages.size} / ${normalizedRoster.length} 位参与者（离线存入图片库）`
        : '未包含，保持当前头像',
      details: useAvatars && ambiguousAvatarNames.size > 0 ? [`重名跳过 ${ambiguousAvatarNames.size} 个姓名`] : [],
    },
    {
      id: 'avatarStyle',
      label: '默认头像风格',
      detected: pkg.detectedModules.includes('avatarStyle'),
      enabled: useAvatarStyle,
      summary: useAvatarStyle
        ? `${AVATAR_STYLES.find(s => s.id === avatarStyle)?.label ?? avatarStyle}${avatarAutoDowngrade ? ' · 大名单自动降级' : ''}`
        : '未包含，保持当前风格',
      details: [],
    },
    {
      id: 'appearance',
      label: '主题与舞台外观',
      detected: pkg.detectedModules.includes('appearance'),
      enabled: useAppearance,
      summary: useAppearance
        ? [
            nextTheme ? `主题：${THEMES.find(t => t.id === nextTheme)?.name ?? nextTheme}` : null,
            nextCustomColors ? `自定义颜色 ${Object.keys(nextCustomColors).length} 项` : null,
            sceneId ? `默认舞台：${sceneName(sceneId)}` : null,
            sceneByPrize ? (sceneDetails.length ? `替换 ${sceneDetails.length} 项奖项舞台设置` : '清空奖项舞台设置') : null,
            Object.keys(otherAppearance).length ? `外观 ${Object.keys(otherAppearance).length} 项` : null,
          ].filter(Boolean).join('；')
        : '未包含，保持当前外观',
      details: sceneDetails,
    },
    {
      id: 'audio',
      label: '音乐、音效与倒计时',
      detected: pkg.detectedModules.includes('audio'),
      enabled: useAudio,
      summary: useAudio
        ? [
            nextMusicFile ? `自定义音乐：${pkg.musicSource}` : null,
            clearCustomMusic ? '清除自定义音乐' : null,
            nextMusicPreset ? `内置曲风：${MUSIC_PRESETS.find(p => p.id === nextMusicPreset)?.name ?? nextMusicPreset}` : null,
            nextSound !== undefined ? `音效：${nextSound ? '开' : '关'}` : null,
            nextCountdown !== undefined ? `倒计时：${nextCountdown ? '开' : '关'}` : null,
          ].filter(Boolean).join('；')
        : '未包含，保持当前设置',
      details: [],
    },
  ]

  return {
    folderName: pkg.folderName,
    fileCount: pkg.fileCount,
    modules,
    nextConfig,
    configChanged,
    pendingPrizeImages,
    pendingAvatarImages,
    nextTheme,
    nextCustomColors,
    nextAppearance,
    nextMusicPreset,
    nextSound,
    nextCountdown,
    nextMusicFile,
    clearCustomMusic,
    resetsProgress,
    resetReasons,
    errors,
    warnings,
    hasAnyChange,
  }
}

export interface ApplyFolderImportDeps {
  readOnly(): boolean
  compressImage(file: File): Promise<string>
  readAudioAsDataUrl(file: File): Promise<string>
  persistImages(config: UserLotteryConfig): Promise<UserLotteryConfig>
  saveConfig(config: UserLotteryConfig): boolean
  saveMusic(dataUrl: string): Promise<void>
  clearCustomMusic(): Promise<void>
  applyTheme(theme: ThemeId): void
  applyCustomColors(patch: CustomColorsPatch): void
  applyAppearance(patch: Partial<StageAppearance>): void
  applyMusicPreset(preset: MusicPresetId): void
  applySound(on: boolean): void
  applyCountdown(on: boolean): void
  clearProgress(): void
  collectImages(refs: string[]): Promise<void>
  reload(): void
  onProgress?: (stage: string, done: number, total: number) => void
}

function defaultReadAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = Array.from<R>({ length: items.length })
  let cursor = 0
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++
      results[idx] = await worker(items[idx], idx)
    }
  }))
  return results
}

export async function applyFolderImport(
  preview: FolderImportPreview,
  deps: ApplyFolderImportDeps,
): Promise<{ reloaded: boolean }> {
  if (deps.readOnly()) {
    throw new Error('导入失败：独立彩排模式不可修改正式配置，请返回正式舞台操作')
  }
  if (preview.errors.length > 0) {
    throw new Error(`导入失败：${preview.errors[0]}`)
  }
  if (!preview.hasAnyChange) {
    return { reloaded: false }
  }

  // 1. 压缩待写入的奖品图与员工头像（有界并发，避免一次解码几百张大图卡顿）
  const prizeTasks = [...preview.pendingPrizeImages.entries()]
  const avatarTasks = [...preview.pendingAvatarImages.entries()]
  const totalImages = prizeTasks.length + avatarTasks.length
  let completedImages = 0

  const prizes = preview.nextConfig.prizes.map(p => ({ ...p }))
  const roster = preview.nextConfig.roster.map(entry => (typeof entry === 'string' ? entry : { ...entry }))

  if (totalImages > 0) {
    deps.onProgress?.('正在压缩图片', 0, totalImages)
    try {
      await mapWithConcurrency(prizeTasks, 6, async ([prizeIndex, file]) => {
        const dataUrl = await deps.compressImage(file)
        prizes[prizeIndex] = { ...prizes[prizeIndex], img: dataUrl }
        completedImages++
        deps.onProgress?.('正在压缩图片', completedImages, totalImages)
      })
      await mapWithConcurrency(avatarTasks, 6, async ([rosterIndex, file]) => {
        const dataUrl = await deps.compressImage(file)
        const current = roster[rosterIndex]
        roster[rosterIndex] = typeof current === 'string'
          ? { name: current, avatar: dataUrl }
          : { ...current, avatar: dataUrl }
        completedImages++
        deps.onProgress?.('正在压缩图片', completedImages, totalImages)
      })
    } catch (cause) {
      throw new Error('导入失败：部分图片读取或压缩失败，请检查图片格式后重试', { cause })
    }
  }

  // 2. 先落盘自定义音频（如有），避免部分状态写入后失败
  if (preview.nextMusicFile) {
    deps.onProgress?.('正在保存背景音乐', 0, 1)
    try {
      const dataUrl = await deps.readAudioAsDataUrl(preview.nextMusicFile)
      await deps.saveMusic(dataUrl)
    } catch (cause) {
      throw new Error('导入失败：背景音乐保存失败，文件可能过大或本地存储已满', { cause })
    }
  } else if (preview.clearCustomMusic) {
    await deps.clearCustomMusic().catch(() => {})
  }

  // 3. 如有核心配置变更：先持久化图片到 IndexedDB，再写配置 JSON，再按需清空旧进度与 GC
  if (preview.configChanged) {
    const draftConfig: UserLotteryConfig = { ...preview.nextConfig, prizes, roster }
    let persisted: UserLotteryConfig
    deps.onProgress?.('正在写入离线图片库', 0, 1)
    try {
      persisted = await deps.persistImages(draftConfig)
    } catch (cause) {
      throw new Error('导入失败：图片写入离线图片库失败，请检查浏览器存储空间后重试', { cause })
    }
    if (!deps.saveConfig(persisted)) {
      throw new Error('导入失败：本地存储空间可能已满，请精简配置后重试')
    }
    if (preview.resetsProgress) {
      deps.clearProgress()
    }
    await deps.collectImages(collectConfigImageRefs(persisted)).catch(() => {})
  }

  // 4. 应用外围偏好（主题、自定义颜色、外观、内置曲风、音效、倒计时）
  if (preview.nextTheme !== undefined) deps.applyTheme(preview.nextTheme)
  if (preview.nextCustomColors !== undefined) deps.applyCustomColors(preview.nextCustomColors)
  if (preview.nextAppearance !== undefined) deps.applyAppearance(preview.nextAppearance)
  if (preview.nextMusicPreset !== undefined) deps.applyMusicPreset(preview.nextMusicPreset)
  if (preview.nextSound !== undefined) deps.applySound(preview.nextSound)
  if (preview.nextCountdown !== undefined) deps.applyCountdown(preview.nextCountdown)

  if (preview.configChanged) {
    deps.reload()
    return { reloaded: true }
  }
  return { reloaded: false }
}

export function createBrowserFolderImportDeps(
  hooks: {
    readOnly: () => boolean
    saveConfig: (cfg: UserLotteryConfig) => boolean
    clearProgress: () => void
    onProgress?: (stage: string, done: number, total: number) => void
  },
): ApplyFolderImportDeps {
  return {
    readOnly: hooks.readOnly,
    compressImage: file => compressImageToDataUrl(file, 256),
    readAudioAsDataUrl: defaultReadAsDataUrl,
    persistImages: persistConfigImages,
    saveConfig: hooks.saveConfig,
    saveMusic: putMusic,
    clearCustomMusic: clearMusic,
    applyTheme,
    applyCustomColors,
    applyAppearance: updateStageAppearance,
    applyMusicPreset: setMusicPreset,
    applySound: setSoundEnabled,
    applyCountdown: setCountdownEnabled,
    clearProgress: hooks.clearProgress,
    collectImages: gcImages,
    reload: () => location.reload(),
    onProgress: hooks.onProgress,
  }
}
