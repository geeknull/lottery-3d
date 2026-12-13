import { describe, it, expect, vi } from 'vitest'
import { parseRosterText, parseRosterEntries, decodeTextFile, normalizeRoster, parseConfigJson, configHash, escapeCsvCell, buildWinnersCsv, saveUserConfig, loadUserConfig, clearUserConfig } from './config-store'
import type { UserLotteryConfig } from './config-store'
import type { Card, Prize } from './lottery-types'

const validConfig: UserLotteryConfig = {
  version: 1,
  headerTitle: '测试抽奖',
  prizes: [{ name: '一等奖', count: 2, everyTimeGet: 1 }],
  roster: ['张三', '李四', '王五'],
}

describe('parseRosterText', () => {
  it('按行拆分名字并去掉空行', () => {
    expect(parseRosterText('张三\n李四\n\n王五\n')).toEqual(['张三', '李四', '王五'])
  })

  it('支持 Windows 换行符', () => {
    expect(parseRosterText('张三\r\n李四')).toEqual(['张三', '李四'])
  })

  it('一行含逗号/制表符/中文逗号时只取第一列', () => {
    expect(parseRosterText('张三,研发部\n李四\t市场部\n王五，行政部')).toEqual(['张三', '李四', '王五'])
  })

  it('去掉名字两端空白', () => {
    expect(parseRosterText('  张三  \n李四')).toEqual(['张三', '李四'])
  })
})

describe('parseRosterEntries', () => {
  it('第二列是 http/data 链接时识别为头像', () => {
    const entries = parseRosterEntries('张三,https://example.com/a.png\n李四,data:image/png;base64,xx\n王五')
    expect(entries).toEqual([
      { name: '张三', avatar: 'https://example.com/a.png' },
      { name: '李四', avatar: 'data:image/png;base64,xx' },
      { name: '王五' },
    ])
  })

  it('第二列不是链接时按 Excel 多列粘贴处理（忽略）', () => {
    const entries = parseRosterEntries('张三,研发部\n李四\t市场部')
    expect(entries).toEqual([{ name: '张三' }, { name: '李四' }])
  })

  it('空行过滤、名字去空白', () => {
    expect(parseRosterEntries(' 张三 \n\n李四,https://a.com/b.jpg ')).toEqual([
      { name: '张三' },
      { name: '李四', avatar: 'https://a.com/b.jpg' },
    ])
  })
})

describe('normalizeRoster', () => {
  it('字符串与对象混合的名单统一成对象形态', () => {
    expect(normalizeRoster(['张三', { name: '李四', avatar: 'https://a.com/b.png' }])).toEqual([
      { name: '张三' },
      { name: '李四', avatar: 'https://a.com/b.png' },
    ])
  })
})

describe('parseConfigJson', () => {
  it('合法配置解析成功', () => {
    expect(parseConfigJson(JSON.stringify(validConfig))).toEqual(validConfig)
  })

  it('非法 JSON 返回 null', () => {
    expect(parseConfigJson('{not json')).toBeNull()
  })

  it('缺字段返回 null', () => {
    const { roster: _roster, ...rest } = validConfig
    expect(parseConfigJson(JSON.stringify(rest))).toBeNull()
  })

  it('空名单返回 null', () => {
    expect(parseConfigJson(JSON.stringify({ ...validConfig, roster: [] }))).toBeNull()
  })

  it('空奖项列表返回 null', () => {
    expect(parseConfigJson(JSON.stringify({ ...validConfig, prizes: [] }))).toBeNull()
  })

  it('奖项数量小于 1 返回 null', () => {
    const bad = { ...validConfig, prizes: [{ name: '一等奖', count: 0, everyTimeGet: 1 }] }
    expect(parseConfigJson(JSON.stringify(bad))).toBeNull()
  })

  it('版本号不对返回 null', () => {
    expect(parseConfigJson(JSON.stringify({ ...validConfig, version: 2 }))).toBeNull()
  })

  it('名单条目可以是带头像的对象，混合形态也合法', () => {
    const mixed = {
      ...validConfig,
      roster: ['张三', { name: '李四', avatar: 'https://example.com/a.png' }],
    }
    expect(parseConfigJson(JSON.stringify(mixed))).not.toBeNull()
    const badEntry = { ...validConfig, roster: [{ avatar: 'https://a.com/b.png' }] } // 缺 name
    expect(parseConfigJson(JSON.stringify(badEntry))).toBeNull()
  })

  it('名单对象可带工号、部门字符串，其他类型拒绝', () => {
    const ok = { ...validConfig, roster: [{ name: '张伟', employeeId: 'A001', department: '研发部' }, '李四'] }
    expect(parseConfigJson(JSON.stringify(ok))).toEqual(ok)
    expect(parseConfigJson(JSON.stringify({ ...validConfig, roster: [{ name: '张伟', employeeId: 1 }] }))).toBeNull()
    expect(parseConfigJson(JSON.stringify({ ...validConfig, roster: [{ name: '张伟', department: ['研发部'] }] }))).toBeNull()
  })

  it('奖项可带可选的奖品图（img），非字符串则拒绝', () => {
    const withImg = {
      ...validConfig,
      prizes: [{ name: '一等奖', count: 2, everyTimeGet: 1, img: 'data:image/jpeg;base64,xxx' }],
    }
    expect(parseConfigJson(JSON.stringify(withImg))?.prizes[0].img).toBe('data:image/jpeg;base64,xxx')
    const badImg = {
      ...validConfig,
      prizes: [{ name: '一等奖', count: 2, everyTimeGet: 1, img: 123 }],
    }
    expect(parseConfigJson(JSON.stringify(badImg))).toBeNull()
  })

  it.each(['standard', 'ceremonial'])('接受显式揭晓节奏 %s，旧配置缺省字段仍合法', presentation => {
    const cfg = { ...validConfig, prizes: [{ ...validConfig.prizes[0], presentation }] }
    expect(parseConfigJson(JSON.stringify(cfg))?.prizes[0].presentation).toBe(presentation)
    expect(parseConfigJson(JSON.stringify(validConfig))).toEqual(validConfig)
  })

  it.each(['unknown', '', null, 1])('拒绝非法揭晓节奏 %s', presentation => {
    expect(parseConfigJson(JSON.stringify({ ...validConfig, prizes: [{ ...validConfig.prizes[0], presentation }] }))).toBeNull()
  })

  it('接受可选的 avatarStyle / avatarAutoDowngrade', () => {
    const cfg = { ...validConfig, avatarStyle: 'bottts', avatarAutoDowngrade: true }
    const parsed = parseConfigJson(JSON.stringify(cfg))
    expect(parsed?.avatarStyle).toBe('bottts')
    expect(parsed?.avatarAutoDowngrade).toBe(true)
  })

  it('avatarStyle 非字符串 / avatarAutoDowngrade 非布尔则拒绝', () => {
    expect(parseConfigJson(JSON.stringify({ ...validConfig, avatarStyle: 123 }))).toBeNull()
    expect(parseConfigJson(JSON.stringify({ ...validConfig, avatarAutoDowngrade: 'yes' }))).toBeNull()
  })
})

describe('saveUserConfig', () => {
  it('写入成功返回 true', () => {
    expect(saveUserConfig(validConfig)).toBe(true)
  })

  it('localStorage 写入抛错（配额超限/隐私模式）时返回 false 而非抛出', () => {
    const orig = Storage.prototype.setItem
    Storage.prototype.setItem = () => { throw new DOMException('exceeded', 'QuotaExceededError') }
    try {
      expect(saveUserConfig(validConfig)).toBe(false)
    } finally {
      Storage.prototype.setItem = orig
    }
  })
})

describe('escapeCsvCell', () => {
  it('普通值原样返回', () => {
    expect(escapeCsvCell('张三')).toBe('张三')
  })

  it('= + - @ 开头的值前置单引号，阻断电子表格公式注入', () => {
    expect(escapeCsvCell('=1+1')).toBe("'=1+1")
    expect(escapeCsvCell('+8613800138000')).toBe("'+8613800138000")
    expect(escapeCsvCell('-1')).toBe("'-1")
    expect(escapeCsvCell('@somebody')).toBe("'@somebody")
  })

  it('含逗号/引号/换行时用双引号包裹并翻倍内部引号', () => {
    expect(escapeCsvCell('张三,组长')).toBe('"张三,组长"')
    expect(escapeCsvCell('a"b')).toBe('"a""b"')
    expect(escapeCsvCell('多\n行')).toBe('"多\n行"')
  })

  it('公式注入与分隔符同时存在时两种防护叠加', () => {
    expect(escapeCsvCell('=cmd(),x')).toBe('"\'=cmd(),x"')
  })
})

describe('buildWinnersCsv', () => {
  const makeCard = (name: string): Card => ({ name, id: name, avatar: '', index: 0, row: 1, col: 1 })
  const makePrize = (name: string, winners: string[]): Prize => ({
    count: winners.length, countRemain: 0, everyTimeGet: 1, name, id: name, round: 1,
    cardListWin: winners.map(makeCard),
  })

  it('输出带 BOM 的表头 + 每个中奖人一行', () => {
    const csv = buildWinnersCsv([makePrize('一等奖', ['张三', '李四'])])
    expect(csv).toBe('﻿奖项,姓名\n一等奖,张三\n一等奖,李四')
  })

  it('名单没有身份信息时传入名单也与以前相同', () => {
    const roster = [makeCard('张三'), makeCard('李四')]
    expect(buildWinnersCsv([makePrize('一等奖', ['张三', '李四'])], roster)).toBe('﻿奖项,姓名\n一等奖,张三\n一等奖,李四')
  })

  it('名单有工号或部门时追加两列，缺的留空，新单元格也转义', () => {
    const zw = { ...makeCard('张伟'), employeeId: '=1+1', department: '研发部,一组' }
    const ln = { ...makeCard('李娜'), department: '市场部' }
    const prize: Prize = { ...makePrize('一等奖', []), cardListWin: [zw, ln] }
    expect(buildWinnersCsv([prize], [zw, ln, makeCard('王五')])).toBe(
      '﻿奖项,姓名,工号,部门\n一等奖,张伟,\'=1+1,"研发部,一组"\n一等奖,李娜,,市场部',
    )
    expect(buildWinnersCsv([prize], [{ ...makeCard('x'), employeeId: '+A01' }]).split('\n')[0]).toBe('﻿奖项,姓名,工号,部门')
  })

  it('对奖项名与姓名逐格转义，防注入与撑格', () => {
    const csv = buildWinnersCsv([makePrize('=坑', ['张三,组长'])])
    expect(csv).toBe('﻿奖项,姓名\n\'=坑,"张三,组长"')
  })
})

describe('configHash', () => {
  it('相同配置指纹一致', () => {
    const a = configHash('标题', validConfig.prizes, validConfig.roster)
    const b = configHash('标题', validConfig.prizes, validConfig.roster)
    expect(a).toBe(b)
  })

  it('名单变化时指纹变化', () => {
    const a = configHash('标题', validConfig.prizes, ['张三'])
    const b = configHash('标题', validConfig.prizes, ['李四'])
    expect(a).not.toBe(b)
  })

  it('奖项变化时指纹变化', () => {
    const a = configHash('标题', [{ name: '一等奖', count: 1, everyTimeGet: 1 }], validConfig.roster)
    const b = configHash('标题', [{ name: '一等奖', count: 2, everyTimeGet: 1 }], validConfig.roster)
    expect(a).not.toBe(b)
  })

  it('头像变化不影响指纹（换头像不重置抽奖进度）', () => {
    const a = configHash('标题', validConfig.prizes, ['张三', '李四'])
    const b = configHash('标题', validConfig.prizes, [{ name: '张三', avatar: 'https://a.com/x.png' }, '李四'])
    expect(a).toBe(b)
  })

  it('奖品图变化不影响指纹（换图不重置抽奖进度）', () => {
    const a = configHash('标题', [{ name: '一等奖', count: 1, everyTimeGet: 1 }], validConfig.roster)
    const b = configHash('标题', [{ name: '一等奖', count: 1, everyTimeGet: 1, img: 'data:image/jpeg;base64,xxx' }], validConfig.roster)
    expect(a).toBe(b)
  })

  it('缺省、简洁与隆重节奏的指纹完全一致', () => {
    const base = configHash('标题', validConfig.prizes, validConfig.roster)
    for (const presentation of ['standard', 'ceremonial'] as const) {
      expect(configHash('标题', validConfig.prizes.map(prize => ({ ...prize, presentation })), validConfig.roster)).toBe(base)
    }
  })
})

describe('decodeTextFile', () => {
  const bytes = (...values: number[]) => new Uint8Array(values).buffer

  it('解码 UTF-8', () => {
    expect(decodeTextFile(new TextEncoder().encode('张三\n李四').buffer as ArrayBuffer)).toBe('张三\n李四')
  })

  it('去掉 UTF-8 BOM', () => {
    expect(decodeTextFile(bytes(0xef, 0xbb, 0xbf, 0xe5, 0xbc, 0xa0))).toBe('张')
  })

  it('UTF-8 解码失败时按 GBK 解码', () => {
    expect(decodeTextFile(bytes(0xd5, 0xc5, 0xc8, 0xfd, 0x0a, 0xc0, 0xee, 0xcb, 0xc4))).toBe('张三\n李四')
  })

  it('按 BOM 解码 UTF-16', () => {
    expect(decodeTextFile(bytes(0xff, 0xfe, 0x20, 0x5f))).toBe('张')
    expect(decodeTextFile(bytes(0xfe, 0xff, 0x5f, 0x20))).toBe('张')
  })

  it('空文件返回空字符串', () => {
    expect(decodeTextFile(bytes())).toBe('')
  })
})

describe('configHash：工号', () => {
  const prizes = [{ name: '一等奖', count: 1, everyTimeGet: 1 }]
  // 基线 4f3b0a9 上 configHash('标题', prizes, ['张伟', '张伟', '李娜']) 的结果
  const BASELINE = '70800e3c'

  it('没有工号时与基线固定值相同', () => {
    expect(configHash('标题', prizes, ['张伟', '张伟', '李娜'])).toBe(BASELINE)
    expect(configHash('标题', prizes, [{ name: '张伟', department: '研发部' }, { name: '张伟', employeeId: '' }, '李娜'])).toBe(BASELINE)
  })

  it('有工号时指纹变化，改部门不变', () => {
    const a = configHash('标题', prizes, [{ name: '张伟', employeeId: 'A001', department: '研发部' }, { name: '张伟', employeeId: 'A002' }, '李娜'])
    const b = configHash('标题', prizes, [{ name: '张伟', employeeId: 'A001', department: '市场部' }, { name: '张伟', employeeId: 'A002' }, '李娜'])
    expect(a).not.toBe(BASELINE)
    expect(a).toBe(b)
  })

  it('互换两个同名者的工号会改变指纹', () => {
    const a = configHash('标题', prizes, [{ name: '张伟', employeeId: 'A001' }, { name: '张伟', employeeId: 'A002' }, '李娜'])
    const b = configHash('标题', prizes, [{ name: '张伟', employeeId: 'A002' }, { name: '张伟', employeeId: 'A001' }, '李娜'])
    expect(a).not.toBe(b)
  })
})

it('存储被禁止时可使用默认配置，清除不抛错且保存明确返回失败', () => {
  const denied = () => { throw new DOMException('denied', 'SecurityError') }
  try {
    for (const method of ['getItem', 'setItem', 'removeItem'] as const) {
      vi.spyOn(Storage.prototype, method).mockImplementation(denied)
    }
    expect(loadUserConfig()).toBeNull()
    expect(() => clearUserConfig()).not.toThrow()
    expect(saveUserConfig(validConfig)).toBe(false)
  } finally {
    vi.restoreAllMocks()
  }
})
