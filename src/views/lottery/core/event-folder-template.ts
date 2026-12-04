// 零依赖生成「活动文件夹」标准模板压缩包（ZIP Stored + UTF-8 文件名标志 + 标准 CRC32）。
// 解压后即为一个可直接填写、拖入浏览器导入的活动文件夹。

export interface TemplateFile {
  path: string
  content: string
}

const TEMPLATE_ROOT = 'lottery-3d-活动模板'

const README_CONTENT = `lottery-3d 活动文件夹模板
=========================

使用原则：放什么就覆盖什么，没放的保持当前设置不变。
本文件夹内所有文件与子目录均为可选，可以只保留你要更新的部分。

目录说明：
- event.json   可选，活动标题、主题配色、舞台外观、内置曲风、头像风格、音效/倒计时等（字段级合并）
- prizes.csv   可选，奖项表（也支持 prizes.xlsx，按需解析）
- roster.csv   可选，抽奖名单（也支持 roster.xlsx / roster.txt，严守行序不排序）
- prizes/      可选，奖品图目录（按奖项名命名如「特等奖.png」，或在 prizes.csv 中指定文件名）
- avatars/     可选，员工头像目录（优先按「工号.jpg」匹配，无重名时也可按「姓名.jpg」匹配）
- bgm.mp3      可选，自定义背景音乐（支持 mp3 / wav / ogg / m4a / aac / flac）

导入步骤：
1. 按需修改本目录内的文件（不需要改动的文件可直接删除）。
2. 在 lottery-3d 页面右上角点「配置」，将本文件夹拖入顶部「活动文件夹批量导入」区域，或点「选择活动文件夹」。
3. 在弹出的变更预览中核对将更新与保留的项目，确认后即可生效。
`

const EVENT_JSON_CONTENT = JSON.stringify({
  headerTitle: '2026 年度盛典抽奖',
  theme: 'festive',
  musicPreset: 'neo-chinese',
  sound: true,
  countdown: true,
  avatarStyle: 'letter-rich',
  avatarAutoDowngrade: true,
  appearance: {
    idleLayout: 'sphere',
    autoShowcase: true,
    prizeDock: 'bottom',
    actionDock: 'bottom',
    titleAlign: 'center',
    focusMode: true,
    idleSway: true,
  },
}, null, 2) + '\n'

const PRIZES_CSV_CONTENT = '\uFEFF' + [
  '名称,总数,每轮抽取,揭晓节奏,奖品图',
  '特等奖,1,1,隆重,',
  '一等奖,2,1,隆重,',
  '二等奖,5,5,简洁,',
  '三等奖,10,5,简洁,',
].join('\n') + '\n'

const ROSTER_CSV_CONTENT = '\uFEFF' + [
  '姓名,工号,部门,头像',
  '张伟,E001,"研发部,平台组",',
  '张伟,E002,市场部,',
  '李娜,E003,产品部,',
  '王芳,E004,设计部,',
  '刘洋,E005,运营部,',
  '陈敏,E006,人事行政部,',
  '杨帆,E007,财务部,',
  '赵磊,E008,研发部,',
  '黄雪,E009,市场部,',
  '周杰,E010,客户成功部,',
  '吴婷,E011,产品部,',
  '徐强,E012,研发部,',
  '孙丽,E013,设计部,',
  '胡军,E014,运营部,',
  '朱琳,E015,研发部,',
  '高翔,E016,市场部,',
  '林静,E017,人事行政部,',
  '何明,E018,研发部,',
].join('\n') + '\n'

export function getEventFolderTemplateFiles(): TemplateFile[] {
  return [
    { path: `${TEMPLATE_ROOT}/README.txt`, content: README_CONTENT },
    { path: `${TEMPLATE_ROOT}/event.json`, content: EVENT_JSON_CONTENT },
    { path: `${TEMPLATE_ROOT}/prizes.csv`, content: PRIZES_CSV_CONTENT },
    { path: `${TEMPLATE_ROOT}/roster.csv`, content: ROSTER_CSV_CONTENT },
    {
      path: `${TEMPLATE_ROOT}/prizes/说明.txt`,
      content: '把奖品图片放进此目录，按奖项名命名（如 特等奖.png），或在 prizes.csv 的「奖品图」列填写文件名。\n',
    },
    {
      path: `${TEMPLATE_ROOT}/avatars/说明.txt`,
      content: '把员工头像放进此目录，优先按工号命名（如 E001.jpg）；无重名时也可按姓名命名（如 李娜.png）。\n',
    },
  ]
}

// 预计算 IEEE 802.3 CRC32 查表
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
    }
    table[i] = c >>> 0
  }
  return table
})()

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < bytes.length; i++) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}

// 构建无压缩（Stored）标准 ZIP，带 UTF-8 标志位（0x0800）确保中文文件名在各平台不乱码。
export function buildStoredZip(files: readonly TemplateFile[]): Uint8Array {
  const encoder = new TextEncoder()
  const localParts: Uint8Array[] = []
  const centralParts: Uint8Array[] = []
  let offset = 0

  for (const file of files) {
    const nameBytes = encoder.encode(file.path)
    const dataBytes = encoder.encode(file.content)
    const crc = crc32(dataBytes)
    const utf8Flag = 0x0800

    const local = new Uint8Array(30 + nameBytes.length + dataBytes.length)
    const lv = new DataView(local.buffer)
    lv.setUint32(0, 0x04034b50, true)
    lv.setUint16(4, 20, true) // version needed
    lv.setUint16(6, utf8Flag, true)
    lv.setUint16(8, 0, true) // method: store
    lv.setUint32(14, crc, true)
    lv.setUint32(18, dataBytes.length, true)
    lv.setUint32(22, dataBytes.length, true)
    lv.setUint16(26, nameBytes.length, true)
    local.set(nameBytes, 30)
    local.set(dataBytes, 30 + nameBytes.length)
    localParts.push(local)

    const central = new Uint8Array(46 + nameBytes.length)
    const cv = new DataView(central.buffer)
    cv.setUint32(0, 0x02014b50, true)
    cv.setUint16(4, 20, true)
    cv.setUint16(6, 20, true)
    cv.setUint16(8, utf8Flag, true)
    cv.setUint16(10, 0, true)
    cv.setUint32(16, crc, true)
    cv.setUint32(20, dataBytes.length, true)
    cv.setUint32(24, dataBytes.length, true)
    cv.setUint16(28, nameBytes.length, true)
    cv.setUint32(42, offset, true)
    central.set(nameBytes, 46)
    centralParts.push(central)

    offset += local.length
  }

  const cdOffset = offset
  const cdSize = centralParts.reduce((sum, part) => sum + part.length, 0)
  const eocd = new Uint8Array(22)
  const ev = new DataView(eocd.buffer)
  ev.setUint32(0, 0x06054b50, true)
  ev.setUint16(8, files.length, true)
  ev.setUint16(10, files.length, true)
  ev.setUint32(12, cdSize, true)
  ev.setUint32(16, cdOffset, true)

  const out = new Uint8Array(cdOffset + cdSize + eocd.length)
  let pos = 0
  for (const part of [...localParts, ...centralParts, eocd]) {
    out.set(part, pos)
    pos += part.length
  }
  return out
}

export function buildEventFolderTemplateZip(): Uint8Array {
  return buildStoredZip(getEventFolderTemplateFiles())
}

export function downloadEventFolderTemplate(): void {
  const bytes = buildEventFolderTemplateZip()
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  const blob = new Blob([copy], { type: 'application/zip' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${TEMPLATE_ROOT}.zip`
  a.click()
  URL.revokeObjectURL(url)
}
