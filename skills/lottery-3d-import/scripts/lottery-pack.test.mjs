import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { deflateRawSync } from 'node:zlib'
import { ROSTER_COLUMN_ALIASES } from '../../../src/views/lottery/core/config-store.ts'
import { DEFAULT_MUSIC_PRESET, MUSIC_PRESETS } from '../../../src/views/lottery/core/music-presets'
import { SCENES } from '../../../src/views/lottery/stage/catalog'
import {
  buildEventFolder,
  extractPrizesFromInput,
  extractRosterFromInput,
  initEventFolder,
  parseXlsxBuffer,
  ROSTER_ALIASES,
  validateEventFolder,
} from './lottery-pack.mjs'

let workDir = ''

beforeEach(() => {
  workDir = mkdtempSync(join(tmpdir(), 'lottery-pack-test-'))
})

afterEach(() => {
  if (workDir) rmSync(workDir, { recursive: true, force: true })
})

function buildSampleXlsxBuf() {
  return buildXlsxBuf([
    {
      name: 'xl/workbook.xml',
      content: '<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>',
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      content: '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
    },
    {
      name: 'xl/sharedStrings.xml',
      content: '<sst><si><t>员工工号</t></si><si><t>员工姓名</t></si><si><t>主部门</t></si><si><t>手机号</t></si><si><t>张伟</t></si><si><t>产品,平台部</t></si></sst>',
    },
    {
      name: 'xl/worksheets/sheet1.xml',
      content: `<worksheet><sheetData>
        <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c></row>
        <row r="2"><c r="A2" t="inlineStr"><is><t>D001</t></is></c><c r="B2" t="s"><v>4</v></c><c r="C2" t="s"><v>5</v></c><c r="D2"><v>13800138000</v></c></row>
        <row r="3"><c r="A3" t="inlineStr"><is><t>D002</t></is></c><c r="B3" t="inlineStr"><is><t>李娜</t></is></c><c r="C3" t="inlineStr"><is><t>市场部</t></is></c><c r="D3"><v>13900139000</v></c></row>
      </sheetData></worksheet>`,
    },
  ])
}

function buildXlsxBuf(files) {
  const localParts = []
  const centralParts = []
  let offset = 0
  for (const f of files) {
    const nameBuf = Buffer.from(f.name, 'utf8')
    const rawBuf = Buffer.from(f.content, 'utf8')
    const body = deflateRawSync(rawBuf)
    const local = Buffer.alloc(30 + nameBuf.length + body.length)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(8, 8)
    local.writeUInt32LE(body.length, 18)
    local.writeUInt32LE(rawBuf.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    nameBuf.copy(local, 30)
    body.copy(local, 30 + nameBuf.length)
    localParts.push(local)

    const central = Buffer.alloc(46 + nameBuf.length)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(8, 10)
    central.writeUInt32LE(body.length, 20)
    central.writeUInt32LE(rawBuf.length, 24)
    central.writeUInt16LE(nameBuf.length, 28)
    central.writeUInt32LE(offset, 42)
    nameBuf.copy(central, 46)
    centralParts.push(central)
    offset += local.length
  }
  const cdSize = centralParts.reduce((s, b) => s + b.length, 0)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(files.length, 8)
  eocd.writeUInt16LE(files.length, 10)
  eocd.writeUInt32LE(cdSize, 12)
  eocd.writeUInt32LE(offset, 16)
  return Buffer.concat([...localParts, ...centralParts, eocd])
}

describe('lottery-pack CLI 核心能力', () => {
  it('首行有姓名列和其他未识别列时按表头解析：序号不再变成姓名，手机号按敏感列剥离', () => {
    const csvPath = join(workDir, 'seq.csv')
    writeFileSync(csvPath, '序号,姓名,手机号\n1,张三,13800000000\n2,李四,13900000000\n')
    const extracted = extractRosterFromInput(csvPath)
    expect(extracted.hasHeader).toBe(true)
    expect(extracted.entries).toEqual([{ name: '张三' }, { name: '李四' }])
    expect(extracted.strippedSensitiveCols).toEqual(['手机号'])
    expect(extracted.ignoredCols).toEqual(['序号'])
  })

  it('浏览器端认识的名单列名，技能脚本都按相同含义识别', () => {
    const mismatched = Object.entries(ROSTER_COLUMN_ALIASES)
      .filter(([key, column]) => ROSTER_ALIASES[key] !== column)
      .map(([key]) => key)
    expect(mismatched).toEqual([])
  })

  it('parseXlsxBuffer 解析带格式的自闭合空单元格时保留相邻列', () => {
    const buf = buildXlsxBuf([
      {
        name: 'xl/sharedStrings.xml',
        content: `<sst>
          <si><t>姓名</t></si><si><t>工号</t></si><si><t>部门</t></si><si><t>研发部</t></si>
          <si><r><t xml:space="preserve"/></r><r><t>赵六</t></r></si>
        </sst>`,
      },
      {
        name: 'xl/worksheets/sheet1.xml',
        content: `<worksheet><sheetData>
          <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>
          <row r="2"><c r="A2" t="inlineStr"><is><t>张三</t></is></c><c r="B2" s="1"/><c r="C2" t="s"><v>3</v></c></row>
          <row r="3" spans="1:3"/>
          <row r="4"><c r="A4" t="s"><v>4</v></c><c r="B4" s="1"/><c r="C4" t="inlineStr"><is><t>市场部</t></is></c></row>
          <row r="5"><x:c r="A5" t="inlineStr"><x:is><x:t>王五</x:t></x:is></x:c><x:c r="B5" s="2"/><x:c r="C5"><x:v>42</x:v></x:c></row>
        </sheetData></worksheet>`,
      },
    ])
    expect(parseXlsxBuffer(buf)).toEqual([
      ['姓名', '工号', '部门'],
      ['张三', '', '研发部'],
      ['赵六', '', '市场部'],
      ['王五', '', '42'],
    ])
  })

  it.each(SCENES)('生成和校验均允许将$name设为默认舞台或单个奖项的舞台', async ({ id }) => {
    writeFileSync(join(workDir, 'prizes.csv'), '名称,总数\n特等奖,1')
    const sceneByPrize = { 特等奖: id }
    const result = await buildEventFolder({ out: workDir, scene: id, sceneByPrize })
    expect(result.validation.errors).toEqual([])
    const { appearance } = JSON.parse(readFileSync(join(workDir, 'event.json'), 'utf8'))
    expect(appearance).toEqual({ sceneId: id, sceneByPrize })
  })

  it('命令行可同时写入舞台、奖项舞台和经典舞台形态，增量更新仅覆盖显式提供的字段', async () => {
    const script = join(import.meta.dirname, 'lottery-pack.mjs')
    execFileSync(process.execPath, [
      script, 'build', '--out', workDir, '--scene', 'original', '--layout', 'helix',
      '--scene-by-prize', '{"特等奖":"fireworks"}',
    ])
    const readAppearance = () => JSON.parse(readFileSync(join(workDir, 'event.json'), 'utf8')).appearance
    expect(readAppearance()).toEqual({ sceneId: 'original', idleLayout: 'helix', sceneByPrize: { 特等奖: 'fireworks' } })
    await buildEventFolder({ out: workDir, merge: true, scene: 'double-helix' })
    expect(readAppearance()).toEqual({ sceneId: 'double-helix', idleLayout: 'helix', sceneByPrize: { 特等奖: 'fireworks' } })
    await buildEventFolder({ out: workDir, merge: true, sceneByPrize: {} })
    expect(readAppearance()).toEqual({ sceneId: 'double-helix', idleLayout: 'helix', sceneByPrize: {} })
  })

  it('按奖项表中重名、后缀冲突的顺序验证舞台设置', async () => {
    writeFileSync(join(workDir, 'prizes.csv'), '名称,总数\n幸运奖,1\n幸运奖-2,1\n幸运奖,1')
    const valid = await buildEventFolder({ out: workDir, sceneByPrize: { '幸运奖-3': 'capsule' } })
    expect(valid.validation.errors).toEqual([])
    const bad = await buildEventFolder({ out: workDir, sceneByPrize: { '幸运奖-4': 'newspaper' } })
    expect(bad.validation.errors.join()).toContain('幸运奖-4')
  })

  it('旧文件夹里已下架的舞台仍通过校验，新建时不能再选', async () => {
    writeFileSync(join(workDir, 'event.json'), JSON.stringify({ appearance: { sceneId: 'golden-fan', sceneByPrize: { 特等奖: 'photo-wall' } } }))
    expect(validateEventFolder(workDir).errors).toEqual([])
    await expect(buildEventFolder({ out: workDir, scene: 'golden-fan' })).rejects.toThrow('--scene')
  })

  it('生成前和独立校验时都能拦截未知舞台或不合法的奖项映射', async () => {
    await expect(buildEventFolder({ out: workDir, scene: 'invalid' })).rejects.toThrow('--scene')
    await expect(buildEventFolder({ out: workDir, sceneByPrize: [] })).rejects.toThrow('--scene-by-prize')
    const appearance = { sceneId: 'invalid', sceneByPrize: { 特等奖: 'invalid' } }
    writeFileSync(join(workDir, 'event.json'), JSON.stringify({ appearance }))
    const validation = validateEventFolder(workDir)
    expect(validation.errors.join()).toContain('appearance.sceneId')
    expect(validation.errors.join()).toContain('appearance.sceneByPrize')
  })

  it.each(MUSIC_PRESETS)('生成和校验支持浏览器中的「$name」选项', async ({ id }) => {
    const result = await buildEventFolder({ out: workDir, musicPreset: id })
    expect(result.validation.errors).toEqual([])
    expect(JSON.parse(readFileSync(join(workDir, 'event.json'), 'utf8'))).toEqual({ musicPreset: id })
  })

  it('命令行列出全部配乐，增量换场保留固定曲目，指定 auto 才恢复跟随舞台', () => {
    const script = join(import.meta.dirname, 'lottery-pack.mjs')
    const help = execFileSync(process.execPath, [script, '--help'], { encoding: 'utf8' })
    expect(help).toContain(MUSIC_PRESETS.map(p => p.id).join(' | '))
    const build = (...args) => {
      execFileSync(process.execPath, [script, 'build', '--out', workDir, '--merge', ...args])
      return JSON.parse(readFileSync(join(workDir, 'event.json'), 'utf8'))
    }
    build('--music-preset', 'neon-party')
    expect(build('--scene', 'mobius').musicPreset).toBe('neon-party')
    expect(build('--music-preset', 'auto')).toEqual({ appearance: { sceneId: 'mobius' }, musicPreset: 'auto' })
  })

  it('生成和独立校验都拦截未知曲风', async () => {
    await expect(buildEventFolder({ out: workDir, musicPreset: 'unknown' })).rejects.toThrow('--music-preset')
    writeFileSync(join(workDir, 'event.json'), JSON.stringify({ musicPreset: 'unknown' }))
    expect(validateEventFolder(workDir).errors.join()).toContain('musicPreset')
  })

  it('init 创建的完整模板采用默认配乐并通过 validate 校验', () => {
    const outDir = join(workDir, 'tpl')
    const initRes = initEventFolder(outDir, { preset: 'full', title: '测试模板' })
    expect(initRes.createdFiles).toContain('event.json')
    expect(initRes.createdFiles).toContain('roster.csv')
    expect(initRes.createdFiles).toContain('prizes.csv')
    expect(JSON.parse(readFileSync(join(outDir, 'event.json'), 'utf8')).musicPreset).toBe(DEFAULT_MUSIC_PRESET)

    const val = validateEventFolder(outDir)
    expect(val.ok).toBe(true)
    expect(val.errors).toEqual([])
    expect(val.summary.rosterCount).toBe(6)
    expect(val.summary.prizeCount).toBe(3)
  })

  it('解析钉钉/飞书样式 .xlsx 花名册，自动识别任意列序并剥离手机号敏感列', () => {
    const xlsxPath = join(workDir, 'dingtalk.xlsx')
    writeFileSync(xlsxPath, buildSampleXlsxBuf())
    expect(parseXlsxBuffer(readFileSync(xlsxPath))).toHaveLength(3)

    const extracted = extractRosterFromInput(xlsxPath)
    expect(extracted.strippedSensitiveCols).toEqual(['手机号'])
    expect(extracted.entries).toEqual([
      { name: '张伟', employeeId: 'D001', department: '产品,平台部' },
      { name: '李娜', employeeId: 'D002', department: '市场部' },
    ])
  })

  it('原生识别飞书 Base NDJSON 与 Sheets +csv-get JSON（含 [row=N] 前缀）', () => {
    const ndjsonPath = join(workDir, 'base.ndjson')
    writeFileSync(ndjsonPath, [
      JSON.stringify({ record_id: 'rec1', fields: { 姓名: [{ text: '陈一' }], 工号: 'F01', 部门: '工程部', 邮箱: 'a@b.com' } }),
      JSON.stringify({ record_id: 'rec2', fields: { 姓名: [{ text: '陈二' }], 工号: 'F02', 部门: '设计部', 邮箱: 'c@d.com' } }),
    ].join('\n'))
    const fromBase = extractRosterFromInput(ndjsonPath)
    expect(fromBase.strippedSensitiveCols).toEqual(['邮箱'])
    expect(fromBase.entries).toEqual([
      { name: '陈一', employeeId: 'F01', department: '工程部' },
      { name: '陈二', employeeId: 'F02', department: '设计部' },
    ])

    const sheetJsonPath = join(workDir, 'sheet.json')
    writeFileSync(sheetJsonPath, JSON.stringify({
      ok: true,
      data: {
        annotated_csv: '[row=1] 名称,总数,每轮抽取,揭晓节奏\n[row=2] 特等奖,1,1,隆重\n[row=3] 幸运奖,5,5,简洁',
      },
    }))
    const prizes = extractPrizesFromInput(sheetJsonPath)
    expect(prizes).toEqual([
      { name: '特等奖', count: 1, everyTimeGet: 1, presentation: 'ceremonial' },
      { name: '幸运奖', count: 5, everyTimeGet: 5, presentation: 'standard' },
    ])
  })

  it('build 组装完整目录：敏感列脱敏、头像工号优先防重名错配、增量 --merge 保留已有字段', async () => {
    const rawDir = join(workDir, 'raw')
    const avatarsSrc = join(rawDir, 'photos')
    const prizesSrc = join(rawDir, 'prize-pics')
    mkdirSync(avatarsSrc, { recursive: true })
    mkdirSync(prizesSrc, { recursive: true })

    writeFileSync(join(rawDir, 'roster.csv'), '姓名,工号,部门,手机号\n张伟,E001,研发部,13800001111\n张伟,E002,市场部,13800002222\n李娜,E003,设计部,13800003333\n')
    writeFileSync(join(rawDir, 'prizes.csv'), '名称,总数,每轮抽取\n大奖,1,1\n二等奖,2,2\n')
    writeFileSync(join(avatarsSrc, 'E001.jpg'), 'jpg1')
    writeFileSync(join(avatarsSrc, '张伟.jpg'), 'ambiguous')
    writeFileSync(join(avatarsSrc, '李娜.png'), 'png3')
    writeFileSync(join(prizesSrc, '大奖.png'), 'prize-img')

    const outDir = join(workDir, 'pack')
    const { report, validation } = await buildEventFolder({
      out: outDir,
      roster: join(rawDir, 'roster.csv'),
      prizes: join(rawDir, 'prizes.csv'),
      avatarsDir: avatarsSrc,
      prizesDir: prizesSrc,
      title: '测试活动',
      theme: 'festive',
    })

    expect(validation.ok).toBe(true)
    expect(report.strippedSensitiveCols).toEqual(['手机号'])
    expect(report.avatarsMatched).toBe(2)
    expect(report.avatarsAmbiguous).toEqual(['张伟'])
    expect(report.prizesImagesMatched).toBe(1)

    const rosterCsv = readFileSync(join(outDir, 'roster.csv'), 'utf8')
    expect(rosterCsv).not.toContain('13800001111')
    expect(rosterCsv).toContain('avatars/E001.jpg')
    expect(rosterCsv).toContain('avatars/李娜.png')

    // 增量更新只改 musicPreset，保留已有 headerTitle 与 theme
    await buildEventFolder({ out: outDir, merge: true, musicPreset: 'neo-chinese' })
    const eventJson = JSON.parse(readFileSync(join(outDir, 'event.json'), 'utf8'))
    expect(eventJson).toEqual({
      headerTitle: '测试活动',
      theme: 'festive',
      musicPreset: 'neo-chinese',
    })
  })

  it('校验拦截奖品总数大于名单人数', async () => {
    const outDir = join(workDir, 'bad')
    mkdirSync(outDir, { recursive: true })
    writeFileSync(join(outDir, 'roster.csv'), '姓名\n甲\n乙\n')
    writeFileSync(join(outDir, 'prizes.csv'), '名称,总数\n大奖,5\n')
    const val = validateEventFolder(outDir)
    expect(val.ok).toBe(false)
    expect(val.errors.some(e => e.includes('超过名单人数'))).toBe(true)
  })
})
