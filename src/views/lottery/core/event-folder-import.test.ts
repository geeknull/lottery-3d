import { describe, it, expect, vi } from 'vitest'
import { buildEventFolderTemplateZip, getEventFolderTemplateFiles } from './event-folder-template'
import {
  applyFolderImport,
  buildFolderImportPreview,
  normalizeFolderFiles,
  parseEventFolder,
} from './event-folder-import'
import type { ApplyFolderImportDeps, FolderFileEntry, FolderImportBaseline } from './event-folder-import'
import { configHash } from './config-store'
import type { UserLotteryConfig } from './config-store'
import { DEFAULT_STAGE_APPEARANCE } from './stage-appearance'
import { SCENES } from '../stage/catalog'

function makeFile(name: string, content: string | Uint8Array, type = 'text/plain', relativePath?: string): File {
  const part: BlobPart = typeof content === 'string' ? content : new Uint8Array(content)
  const file = new File([part], name, { type })
  if (relativePath) {
    Object.defineProperty(file, 'webkitRelativePath', { value: relativePath, configurable: true })
  }
  return file
}

function makeBaseline(): FolderImportBaseline {
  const config = {
    version: 1 as const,
    headerTitle: '旧活动标题',
    prizes: [
      { name: '一等奖', count: 1, everyTimeGet: 1 },
      { name: '二等奖', count: 2, everyTimeGet: 2 },
    ],
    roster: [
      { name: '张伟', employeeId: 'E001', department: '研发部' },
      { name: '张伟', employeeId: 'E002', department: '市场部' },
      { name: '李娜', employeeId: 'E003', department: '设计部' },
      '王五',
    ],
    avatarStyle: 'letter-rich',
  }
  return {
    config,
    activeHash: configHash(config.headerTitle, config.prizes, config.roster),
    theme: 'cyan',
    appearance: { ...DEFAULT_STAGE_APPEARANCE },
    musicPreset: 'game-show',
    sound: true,
    countdown: true,
    hasCustomMusic: false,
    progress: { winners: 1, draws: 1 },
  }
}

function makeApplyDeps(overrides?: Partial<ApplyFolderImportDeps>): ApplyFolderImportDeps {
  return {
    readOnly: () => false,
    compressImage: vi.fn(async (file: File) => `data:image/jpeg;base64,COMPRESSED:${file.name}`),
    readAudioAsDataUrl: vi.fn(async (file: File) => `data:audio/mpeg;base64,AUDIO:${file.name}`),
    persistImages: vi.fn(async (cfg: UserLotteryConfig) => ({
      ...cfg,
      prizes: cfg.prizes.map((p, i) => (p.img?.startsWith('data:') ? { ...p, img: `idb:prize-${i}` } : p)),
      roster: cfg.roster.map((entry, i) => (
        typeof entry !== 'string' && entry.avatar?.startsWith('data:')
          ? { ...entry, avatar: `idb:avatar-${i}` }
          : entry
      )),
    })),
    saveConfig: vi.fn(() => true),
    saveMusic: vi.fn(async () => {}),
    clearCustomMusic: vi.fn(async () => {}),
    applyTheme: vi.fn(),
    applyCustomColors: vi.fn(),
    applyAppearance: vi.fn(),
    applyMusicPreset: vi.fn(),
    applySound: vi.fn(),
    applyCountdown: vi.fn(),
    clearProgress: vi.fn(),
    collectImages: vi.fn(async () => {}),
    reload: vi.fn(),
    ...overrides,
  }
}

describe('event-folder-template', () => {
  it('生成的模板压缩包结构有效，且模板文件能直接零错误通过文件夹导入解析', async () => {
    const zip = buildEventFolderTemplateZip()
    expect(zip[0]).toBe(0x50)
    expect(zip[1]).toBe(0x4b)
    expect(zip[2]).toBe(0x03)
    expect(zip[3]).toBe(0x04)

    const templateFiles = getEventFolderTemplateFiles()
    const entries: FolderFileEntry[] = templateFiles.map(item => ({
      path: item.path.replace(/^lottery-3d-活动模板\//, ''),
      file: makeFile(item.path.split('/').pop()!, item.content),
    }))
    const pkg = await parseEventFolder(entries, 'lottery-3d-活动模板')
    const preview = buildFolderImportPreview(pkg, makeBaseline())
    expect(preview.errors).toEqual([])
    expect(preview.nextConfig.headerTitle).toBe('2026 年度盛典抽奖')
    expect(preview.nextConfig.prizes).toHaveLength(4)
    expect(preview.nextConfig.roster).toHaveLength(18)
  })
})

describe('normalizeFolderFiles', () => {
  it('剥离统一顶层目录前缀并过滤系统隐藏文件', () => {
    const files = [
      makeFile('.DS_Store', '', 'application/octet-stream', 'annual-2026/.DS_Store'),
      makeFile('roster.csv', '姓名\n张三', 'text/csv', 'annual-2026/roster.csv'),
      makeFile('E001.jpg', 'img', 'image/jpeg', 'annual-2026/avatars/E001.jpg'),
      makeFile('Thumbs.db', '', 'application/octet-stream', 'annual-2026/avatars/Thumbs.db'),
    ]
    const result = normalizeFolderFiles(files)
    expect(result.folderName).toBe('annual-2026')
    expect(result.entries.map(e => e.path)).toEqual(['roster.csv', 'avatars/E001.jpg'])
  })
})

describe('活动文件夹增量覆盖策略（放什么覆什么，没放就不动）', () => {
  it.each(SCENES)('仅切换默认舞台到 $name，不替换奖项舞台、不清进度、不刷新', async ({ id, name }) => {
    const appearance = { sceneId: id }
    const file = makeFile('event.json', JSON.stringify({ appearance }))
    const pkg = await parseEventFolder([{ path: file.name, file }])
    const preview = buildFolderImportPreview(pkg, makeBaseline())
    expect(preview.errors).toEqual([])
    expect(preview.modules.find(m => m.id === 'appearance')?.summary).toContain(name)
    expect(preview.resetsProgress).toBe(false)
    const deps = makeApplyDeps()
    await applyFolderImport(preview, deps)
    expect(deps.applyAppearance).toHaveBeenCalledWith(appearance, 'live')
    expect(deps.saveConfig).not.toHaveBeenCalled()
    expect(deps.clearProgress).not.toHaveBeenCalled()
    expect(deps.reload).not.toHaveBeenCalled()
  })

  it('旧活动文件夹里已下架的舞台照常导入，并换成相近舞台', async () => {
    const appearance = { sceneId: 'golden-fan', sceneByPrize: { 幸运奖: 'photo-wall' } }
    const pkg = await parseEventFolder([
      { path: 'event.json', file: makeFile('event.json', JSON.stringify({ appearance })) },
      { path: 'prizes.csv', file: makeFile('prizes.csv', '名称,总数\n幸运奖,1') },
    ])
    const preview = buildFolderImportPreview(pkg, makeBaseline())
    expect(preview.errors).toEqual([])
    expect(preview.nextAppearance).toEqual({ sceneId: 'mobius', sceneByPrize: { 幸运奖: 'evolution' } })
  })

  it('按合并后的奖项 ID 预览独立舞台，重名后缀冲突时与正式抽奖一致', async () => {
    const appearance = { sceneId: 'original', sceneByPrize: { '幸运奖-3': 'capsule' } }
    const pkg = await parseEventFolder([
      { path: 'event.json', file: makeFile('event.json', JSON.stringify({ appearance })) },
      { path: 'prizes.csv', file: makeFile('prizes.csv', '名称,总数\n幸运奖,1\n幸运奖-2,1\n幸运奖,1') },
    ])
    const baseline = makeBaseline()
    const preview = buildFolderImportPreview(pkg, baseline)
    expect(preview.errors).toEqual([])
    expect(preview.nextAppearance).toEqual(appearance)
    const deps = makeApplyDeps()
    await applyFolderImport(preview, deps)
    expect(deps.applyAppearance).toHaveBeenCalledWith(appearance, 'reload')
    expect(deps.reload).toHaveBeenCalledOnce()
    expect(preview.modules.find(m => m.id === 'appearance')?.details).toEqual(['幸运奖-3 → 幸运扭蛋'])
    const withoutPrizes = buildFolderImportPreview(pkg, baseline, new Set(['appearance']))
    expect(withoutPrizes.errors.join()).toContain('幸运奖-3')
    const withoutAppearance = buildFolderImportPreview(pkg, baseline, new Set(['prizes']))
    expect(withoutAppearance.errors).toEqual([])
    expect(withoutAppearance.nextAppearance).toBeUndefined()
  })

  it('显式空对象仅清空奖项舞台设置', async () => {
    const baseline = makeBaseline()
    baseline.appearance.sceneByPrize = { 一等奖: 'landscape' }
    const file = makeFile('event.json', '{"appearance":{"sceneByPrize":{}}}')
    const pkg = await parseEventFolder([{ path: file.name, file }])
    const preview = buildFolderImportPreview(pkg, baseline)
    expect(preview.nextAppearance).toEqual({ sceneByPrize: {} })
    expect(preview.resetsProgress).toBe(false)
  })

  it.each([
    { sceneId: '不存在' },
    { sceneByPrize: [] },
    { sceneByPrize: null },
    { sceneByPrize: { ' ': 'original' } },
    { sceneByPrize: { 一等奖: 'missing' } },
  ])('拒绝无效舞台设置 %j', async appearance => {
    const file = makeFile('event.json', JSON.stringify({ appearance }))
    const pkg = await parseEventFolder([{ path: file.name, file }])
    expect(pkg.parseErrors.join()).toContain('appearance.scene')
  })

  it('只放 avatars/ 时仅更新现有匹配人员的头像，不改动配置指纹且不清空进度', async () => {
    const entries: FolderFileEntry[] = [
      { path: 'avatars/E001.jpg', file: makeFile('E001.jpg', 'a', 'image/jpeg') },
      { path: 'avatars/李娜.png', file: makeFile('李娜.png', 'b', 'image/png') },
      // 重名「张伟」按姓名放图必须跳过防错配
      { path: 'avatars/张伟.jpg', file: makeFile('张伟.jpg', 'c', 'image/jpeg') },
    ]
    const baseline = makeBaseline()
    const pkg = await parseEventFolder(entries, '仅头像包')
    const preview = buildFolderImportPreview(pkg, baseline)

    expect(preview.errors).toEqual([])
    expect(preview.resetsProgress).toBe(false)
    expect(preview.pendingAvatarImages.size).toBe(2)
    expect(preview.pendingAvatarImages.get(0)?.name).toBe('E001.jpg')
    expect(preview.pendingAvatarImages.get(2)?.name).toBe('李娜.png')
    expect(preview.warnings.some(w => w.includes('重名参与者') && w.includes('张伟'))).toBe(true)

    const deps = makeApplyDeps()
    const res = await applyFolderImport(preview, deps)
    expect(res.reloaded).toBe(true)
    expect(deps.clearProgress).not.toHaveBeenCalled()
    expect(deps.saveConfig).toHaveBeenCalledTimes(1)
    expect(deps.collectImages).toHaveBeenCalledWith(['idb:avatar-0', 'idb:avatar-2'])
  })

  it('只放 prizes/ 时按当前奖项名匹配替换奖品图，不清空进度', async () => {
    const entries: FolderFileEntry[] = [
      { path: 'prizes/一等奖.png', file: makeFile('一等奖.png', 'img', 'image/png') },
      { path: 'prizes/不存在的奖项.png', file: makeFile('不存在的奖项.png', 'img', 'image/png') },
    ]
    const pkg = await parseEventFolder(entries, '仅奖品图')
    const preview = buildFolderImportPreview(pkg, makeBaseline())

    expect(preview.errors).toEqual([])
    expect(preview.resetsProgress).toBe(false)
    expect(preview.pendingPrizeImages.size).toBe(1)
    expect(preview.pendingPrizeImages.get(0)?.name).toBe('一等奖.png')
    expect(preview.warnings.some(w => w.includes('不存在的奖项.png'))).toBe(true)
  })

  it('只放外观与音乐偏好（event.json + bgm.mp3）时保留名单和奖项，不清空进度且无需强刷', async () => {
    const entries: FolderFileEntry[] = [
      {
        path: 'event.json',
        file: makeFile('event.json', JSON.stringify({
          theme: 'festive',
          customColors: { stageBg: '#0b192c', accent: '#ea580c', winnerBg: '#991b1b' },
          musicPreset: 'neo-chinese',
          sound: false,
          countdown: false,
          appearance: { idleLayout: 'helix', titleAlign: 'center', backdropStars: 'off' },
        })),
      },
      { path: 'bgm.mp3', file: makeFile('bgm.mp3', 'audio-bytes', 'audio/mpeg') },
    ]
    const pkg = await parseEventFolder(entries, '外观与音乐')
    const preview = buildFolderImportPreview(pkg, makeBaseline())

    expect(preview.errors).toEqual([])
    expect(preview.configChanged).toBe(false)
    expect(preview.resetsProgress).toBe(false)

    const deps = makeApplyDeps()
    const res = await applyFolderImport(preview, deps)
    expect(res.reloaded).toBe(false)
    expect(deps.saveConfig).not.toHaveBeenCalled()
    expect(deps.clearProgress).not.toHaveBeenCalled()
    expect(deps.saveMusic).toHaveBeenCalledWith('data:audio/mpeg;base64,AUDIO:bgm.mp3')
    expect(deps.applyTheme).toHaveBeenCalledWith('festive')
    expect(deps.applyCustomColors).toHaveBeenCalledWith({ stageBg: '#0b192c', accent: '#ea580c', winnerBg: '#991b1b' })
    expect(deps.applyAppearance).toHaveBeenCalledWith({ idleLayout: 'helix', titleAlign: 'center', backdropStars: 'off' }, 'live')
    expect(deps.applyMusicPreset).toHaveBeenCalledWith('neo-chinese')
    expect(deps.applySound).toHaveBeenCalledWith(false)
    expect(deps.applyCountdown).toHaveBeenCalledWith(false)
  })

  it('同时放名单和头像时支持在预览中取消勾选名单，立即重算为保留进度', async () => {
    const entries: FolderFileEntry[] = [
      { path: 'roster.csv', file: makeFile('roster.csv', '工号,姓名,部门\nE009,新成员,"研发部,一组"\nE010,新成员2,产品部\nE011,新成员3,设计部') },
      { path: 'avatars/E001.jpg', file: makeFile('E001.jpg', 'old-e001', 'image/jpeg') },
    ]
    const baseline = makeBaseline()
    const pkg = await parseEventFolder(entries, '混合更新')

    const fullPreview = buildFolderImportPreview(pkg, baseline)
    expect(fullPreview.resetsProgress).toBe(true)
    expect(fullPreview.resetReasons).toContain('names')

    // 取消勾选 roster，仅保留 avatars
    const avatarsOnlyPreview = buildFolderImportPreview(pkg, baseline, new Set(['avatars']))
    expect(avatarsOnlyPreview.resetsProgress).toBe(false)
    expect(avatarsOnlyPreview.pendingAvatarImages.get(0)?.name).toBe('E001.jpg')
  })

  it('完整活动目录（prizes.csv + roster.csv 含引号与任意列序）合并后校验与重置逻辑正确', async () => {
    const entries: FolderFileEntry[] = [
      { path: 'event.json', file: makeFile('event.json', JSON.stringify({ headerTitle: '飞书测试年会' })) },
      { path: 'prizes.csv', file: makeFile('prizes.csv', '奖项名称,名额,每轮,揭晓节奏,奖品图\n大奖,1,1,隆重,grand.png\n幸运奖,2,2,简洁,') },
      { path: 'prizes/grand.png', file: makeFile('grand.png', 'png', 'image/png') },
      {
        path: 'roster.csv',
        file: makeFile('roster.csv', '工号,员工姓名,所属部门,头像\nF01,陈一,"产品,核心组",f01.jpg\nF02,陈二,技术部,\nF03,陈三,设计部,'),
      },
      { path: 'avatars/f01.jpg', file: makeFile('f01.jpg', 'jpg', 'image/jpeg') },
    ]
    const pkg = await parseEventFolder(entries, '飞书测试年会')
    const preview = buildFolderImportPreview(pkg, makeBaseline())

    expect(preview.errors).toEqual([])
    expect(preview.resetsProgress).toBe(true)
    expect(preview.nextConfig.headerTitle).toBe('飞书测试年会')
    expect(preview.nextConfig.prizes).toEqual([
      { name: '大奖', count: 1, everyTimeGet: 1, presentation: 'ceremonial' },
      { name: '幸运奖', count: 2, everyTimeGet: 2, presentation: 'standard' },
    ])
    expect(preview.nextConfig.roster).toEqual([
      { name: '陈一', employeeId: 'F01', department: '产品,核心组' },
      { name: '陈二', employeeId: 'F02', department: '技术部' },
      { name: '陈三', employeeId: 'F03', department: '设计部' },
    ])
    expect(preview.pendingPrizeImages.get(0)?.name).toBe('grand.png')
    expect(preview.pendingAvatarImages.get(0)?.name).toBe('f01.jpg')

    const deps = makeApplyDeps()
    await applyFolderImport(preview, deps)
    expect(deps.clearProgress).toHaveBeenCalledTimes(1)
    expect(deps.reload).toHaveBeenCalledTimes(1)
  })

  it('拦截奖品总数超过名单人数、彩排只读、以及图片落盘失败绝不清进度', async () => {
    const badEntries: FolderFileEntry[] = [
      { path: 'prizes.csv', file: makeFile('prizes.csv', '名称,总数\n大奖,10') },
    ]
    const badPreview = buildFolderImportPreview(await parseEventFolder(badEntries), makeBaseline())
    expect(badPreview.errors.some(e => e.includes('超过了名单人数'))).toBe(true)

    const okEntries: FolderFileEntry[] = [
      { path: 'event.json', file: makeFile('event.json', JSON.stringify({ headerTitle: '新标题' })) },
    ]
    const okPreview = buildFolderImportPreview(await parseEventFolder(okEntries), makeBaseline())

    // 彩排模式拒绝写入
    const rehearsalDeps = makeApplyDeps({ readOnly: () => true })
    await expect(applyFolderImport(okPreview, rehearsalDeps)).rejects.toThrow('独立彩排')
    expect(rehearsalDeps.saveConfig).not.toHaveBeenCalled()

    // 图片持久化失败时绝不清空旧进度
    const failingDeps = makeApplyDeps({
      persistImages: vi.fn(async () => { throw new Error('quota') }),
    })
    await expect(applyFolderImport(okPreview, failingDeps)).rejects.toThrow('离线图片库失败')
    expect(failingDeps.clearProgress).not.toHaveBeenCalled()
    expect(failingDeps.reload).not.toHaveBeenCalled()
  })
})

describe('活动文件夹名单表头识别', () => {
  it('名单首行有姓名列但没有工号部门列时按表头解析，序号和手机号被忽略', async () => {
    const pkg = await parseEventFolder([
      { path: 'roster.csv', file: makeFile('roster.csv', '序号,姓名,手机号\n1,张三,13800000000\n2,李四,13900000000') },
    ], '序号表')
    expect(pkg.parseErrors).toEqual([])
    expect(pkg.roster?.map(row => row.entry)).toEqual([{ name: '张三' }, { name: '李四' }])
  })

  it('名单首行只有姓名和手机号时，表头“姓名”不会变成参与者', async () => {
    const pkg = await parseEventFolder([
      { path: 'roster.csv', file: makeFile('roster.csv', '姓名,手机号\n张三,1\n李四,2') },
    ], '手机号表')
    expect(pkg.roster?.map(row => row.entry)).toEqual([{ name: '张三' }, { name: '李四' }])
  })

  it('没有姓名类列名的名单仍按旧格式解析', async () => {
    const pkg = await parseEventFolder([
      { path: 'roster.csv', file: makeFile('roster.csv', '张三,研发部\n李四') },
    ], '旧格式')
    expect(pkg.roster?.map(row => row.entry)).toEqual([{ name: '张三' }, { name: '李四' }])
  })
})
