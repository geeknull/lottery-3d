import { describe, it, expect } from 'vitest'
import { parseXlsxToRows } from './xlsx-reader'

async function deflateRaw(raw: Uint8Array): Promise<Uint8Array> {
  const stream = new CompressionStream('deflate-raw')
  const writer = stream.writable.getWriter()
  const copy = new Uint8Array(raw.byteLength)
  copy.set(raw)
  const doneWrite = writer.write(copy).then(() => writer.close())
  const reader = stream.readable.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    if (value) {
      chunks.push(value)
      total += value.byteLength
    }
  }
  await doneWrite
  const out = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.byteLength
  }
  return out
}

// 构造最小合法 ZIP 缓冲区（支持 stored=0 与 deflate=8，用于生成真实 .xlsx 测试夹具）
async function buildZip(entries: { name: string; content: string; compress?: boolean }[]): Promise<ArrayBuffer> {
  const encoder = new TextEncoder()
  const localParts: Uint8Array[] = []
  const centralParts: Uint8Array[] = []
  let offset = 0

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name)
    const rawBytes = encoder.encode(entry.content)
    const method = entry.compress ? 8 : 0
    const body = entry.compress ? await deflateRaw(rawBytes) : rawBytes

    const local = new Uint8Array(30 + nameBytes.length + body.length)
    const lv = new DataView(local.buffer)
    lv.setUint32(0, 0x04034b50, true)
    lv.setUint16(4, 20, true)
    lv.setUint16(8, method, true)
    lv.setUint32(18, body.length, true)
    lv.setUint32(22, rawBytes.length, true)
    lv.setUint16(26, nameBytes.length, true)
    local.set(nameBytes, 30)
    local.set(body, 30 + nameBytes.length)
    localParts.push(local)

    const central = new Uint8Array(46 + nameBytes.length)
    const cv = new DataView(central.buffer)
    cv.setUint32(0, 0x02014b50, true)
    cv.setUint16(4, 20, true)
    cv.setUint16(6, 20, true)
    cv.setUint16(10, method, true)
    cv.setUint32(20, body.length, true)
    cv.setUint32(24, rawBytes.length, true)
    cv.setUint16(28, nameBytes.length, true)
    cv.setUint32(42, offset, true)
    central.set(nameBytes, 46)
    centralParts.push(central)

    offset += local.length
  }

  const cdOffset = offset
  const cdSize = centralParts.reduce((s, p) => s + p.length, 0)
  const eocd = new Uint8Array(22)
  const ev = new DataView(eocd.buffer)
  ev.setUint32(0, 0x06054b50, true)
  ev.setUint16(8, entries.length, true)
  ev.setUint16(10, entries.length, true)
  ev.setUint32(12, cdSize, true)
  ev.setUint32(16, cdOffset, true)

  const total = cdOffset + cdSize + eocd.length
  const out = new Uint8Array(total)
  let pos = 0
  for (const p of [...localParts, ...centralParts, eocd]) {
    out.set(p, pos)
    pos += p.length
  }
  return out.buffer
}

async function makeSampleXlsx(compress: boolean): Promise<ArrayBuffer> {
  return buildZip([
    {
      name: 'xl/workbook.xml',
      compress,
      content: `<?xml version="1.0" encoding="UTF-8"?>
        <workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"
          xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
          <sheets><sheet name="名单" sheetId="1" r:id="rId2"/></sheets>
        </workbook>`,
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      compress,
      content: `<?xml version="1.0" encoding="UTF-8"?>
        <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
          <Relationship Id="rId2" Target="worksheets/sheet2.xml"/>
        </Relationships>`,
    },
    {
      name: 'xl/sharedStrings.xml',
      compress,
      content: `<?xml version="1.0" encoding="UTF-8"?>
        <sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
          <si><t>姓名</t></si>
          <si><t>工号</t></si>
          <si><t>部门</t></si>
          <si><r><t>张</t></r><r><t>伟</t></r></si>
          <si><t>研发&amp;平台部</t></si>
        </sst>`,
    },
    {
      name: 'xl/worksheets/sheet2.xml',
      compress,
      content: `<?xml version="1.0" encoding="UTF-8"?>
        <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
          <sheetData>
            <row r="1">
              <c r="A1" t="s"><v>0</v></c>
              <c r="B1" t="s"><v>1</v></c>
              <c r="C1" t="s"><v>2</v></c>
            </row>
            <row r="2">
              <c r="A2" t="s"><v>3</v></c>
              <c r="B2"><v>10086</v></c>
              <c r="C2" t="s"><v>4</v></c>
            </row>
            <row r="3">
              <c r="A3" t="inlineStr"><is><t>李娜</t></is></c>
              <c r="C3" t="inlineStr"><is><t>市场部</t></is></c>
            </row>
          </sheetData>
        </worksheet>`,
    },
  ])
}

async function makeSelfClosingXlsx(compress: boolean): Promise<ArrayBuffer> {
  return buildZip([
    {
      name: 'xl/sharedStrings.xml',
      compress,
      content: `<sst>
        <si><t>姓名</t></si><si><t>工号</t></si><si><t>部门</t></si><si><t>研发部</t></si>
        <si><r><t xml:space="preserve"/></r><r><t>赵六</t></r></si>
      </sst>`,
    },
    {
      name: 'xl/worksheets/sheet1.xml',
      compress,
      content: `<worksheet><sheetData>
        <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>
        <row r="2"><c r="A2" t="inlineStr"><is><t>张三</t></is></c><c r="B2" s="1"/><c r="C2" t="s"><v>3</v></c></row>
        <row r="3" spans="1:3"/>
        <row r="4"><c r="A4" t="s"><v>4</v></c><c r="B4" s="1"/><c r="C4" t="inlineStr"><is><t>市场部</t></is></c></row>
        <row r="5"><x:c r="A5" t="inlineStr"><x:is><x:t>王五</x:t></x:is></x:c><x:c r="B5" s="2"/><x:c r="C5"><x:v>42</x:v></x:c></row>
      </sheetData></worksheet>`,
    },
  ])
}

describe('parseXlsxToRows', () => {
  it.each([false, true])('带格式的自闭合空单元格不吞掉同行下一格（compress=%s）', async compress => {
    const rows = await parseXlsxToRows(await makeSelfClosingXlsx(compress))
    expect(rows).toEqual([
      ['姓名', '工号', '部门'],
      ['张三', '', '研发部'],
      ['赵六', '', '市场部'],
      ['王五', '', '42'],
    ])
  })

  it.each([false, true])('解析含共享字符串、富文本、数值、inlineStr 与跳列的 .xlsx（compress=%s）', async compress => {
    const rows = await parseXlsxToRows(await makeSampleXlsx(compress))
    expect(rows).toEqual([
      ['姓名', '工号', '部门'],
      ['张伟', '10086', '研发&平台部'],
      ['李娜', '', '市场部'],
    ])
  })

  it('拒绝旧版 .xls 二进制格式并给出明确提示', async () => {
    const buf = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1]).buffer
    await expect(parseXlsxToRows(buf)).rejects.toThrow('.xls')
  })

  it('拒绝加密的 .xlsx 文件', async () => {
    const encrypted = await buildZip([{ name: 'EncryptedPackage', content: 'secret' }])
    await expect(parseXlsxToRows(encrypted)).rejects.toThrow('加密')
  })

  it('拒绝非 ZIP 文件', async () => {
    const plain = new TextEncoder().encode('姓名,工号\n张三,1').buffer as ArrayBuffer
    await expect(parseXlsxToRows(plain)).rejects.toThrow('有效的 .xlsx')
  })
})
