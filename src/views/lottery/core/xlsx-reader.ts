// 零第三方依赖、按需懒加载的 .xlsx（OOXML）首表读取器。
// 仅在导入的文件夹或文件包含 .xlsx 时通过动态 import() 加载，不增加首屏主包体积。
// 依赖浏览器/Node 原生 DecompressionStream('deflate-raw')（Chrome 103+ / Firefox 113+ / Safari 16.4+ / Node 22+）。

interface ZipEntry {
  name: string
  method: number
  compressedSize: number
  localHeaderOffset: number
}

const EOCD_SIG = 0x06054b50
const CD_SIG = 0x02014b50
const LFH_SIG = 0x04034b50
const utf8Decoder = new TextDecoder('utf-8')

function isOle2LegacyXls(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0
}

function isZipMagic(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05)
}

function parseZipDirectory(bytes: Uint8Array): Map<string, ZipEntry> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const minPos = Math.max(0, bytes.length - 65557)
  let eocdPos = -1
  for (let pos = bytes.length - 22; pos >= minPos; pos--) {
    if (view.getUint32(pos, true) !== EOCD_SIG) continue
    const cdSize = view.getUint32(pos + 12, true)
    const cdOffset = view.getUint32(pos + 16, true)
    if (cdOffset + cdSize <= pos) {
      eocdPos = pos
      break
    }
  }
  if (eocdPos === -1) {
    throw new Error('文件不是有效的 .xlsx 表格（ZIP 目录缺失）')
  }

  const totalEntries = view.getUint16(eocdPos + 10, true)
  const cdSize = view.getUint32(eocdPos + 12, true)
  const cdOffset = view.getUint32(eocdPos + 16, true)
  const entries = new Map<string, ZipEntry>()

  let pos = cdOffset
  const end = Math.min(bytes.length, cdOffset + cdSize)
  for (let count = 0; count < totalEntries && pos + 46 <= end; count++) {
    if (view.getUint32(pos, true) !== CD_SIG) break
    const method = view.getUint16(pos + 10, true)
    const compressedSize = view.getUint32(pos + 20, true)
    const nameLen = view.getUint16(pos + 28, true)
    const extraLen = view.getUint16(pos + 30, true)
    const commentLen = view.getUint16(pos + 32, true)
    const localHeaderOffset = view.getUint32(pos + 42, true)
    const name = utf8Decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLen)).replace(/\\/g, '/')
    entries.set(name, { name, method, compressedSize, localHeaderOffset })
    pos += 46 + nameLen + extraLen + commentLen
  }

  return entries
}

async function inflateRaw(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream !== 'function') {
    throw new Error('当前浏览器不支持直接解析 .xlsx，请另存为 .csv 后导入')
  }
  const stream = new DecompressionStream('deflate-raw')
  const writer = stream.writable.getWriter()
  // 创建独立视图，确保传入 ArrayBufferView 符合严格类型约束
  const copy = new Uint8Array(compressed.byteLength)
  copy.set(compressed)
  const writePromise = writer.write(copy).then(() => writer.close())
  const reader = stream.readable.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      if (value) {
        chunks.push(value)
        total += value.byteLength
      }
    }
    await writePromise
  } catch (cause) {
    throw new Error('解析 .xlsx 压缩数据失败，请检查文件是否损坏或另存为 .csv 后导入', { cause })
  }
  const out = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.byteLength
  }
  return out
}

async function readZipEntryText(bytes: Uint8Array, entries: Map<string, ZipEntry>, name: string): Promise<string | null> {
  const entry = entries.get(name)
  if (!entry) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const pos = entry.localHeaderOffset
  if (pos + 30 > bytes.length || view.getUint32(pos, true) !== LFH_SIG) {
    throw new Error(`解析 .xlsx 失败：条目 ${name} 损坏`)
  }
  const nameLen = view.getUint16(pos + 26, true)
  const extraLen = view.getUint16(pos + 28, true)
  const dataStart = pos + 30 + nameLen + extraLen
  const dataEnd = dataStart + entry.compressedSize
  if (dataEnd > bytes.length) {
    throw new Error(`解析 .xlsx 失败：条目 ${name} 越界`)
  }
  const payload = bytes.subarray(dataStart, dataEnd)
  if (entry.method === 0) {
    return utf8Decoder.decode(payload)
  }
  if (entry.method === 8) {
    return utf8Decoder.decode(await inflateRaw(payload))
  }
  throw new Error(`不支持的 .xlsx 压缩方式（method=${entry.method}），请另存为 .csv 后导入`)
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/_x000D_/gi, '')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, '\'')
    .replace(/&amp;/g, '&')
}

function parseAttributes(attrText: string): Record<string, string> {
  const attrs: Record<string, string> = {}
  for (const match of attrText.matchAll(/([\w:.-]+)\s*=\s*"([^"]*)"/g)) {
    attrs[match[1]] = decodeXmlEntities(match[2])
  }
  return attrs
}

// 属性段按最短匹配，避免把自闭合的斜杠吞入属性，误读下一格或下一段的内容。
function extractTextRuns(xml: string): string {
  const parts: string[] = []
  for (const match of xml.matchAll(/<(?:[\w-]+:)?t\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:[\w-]+:)?t>)/g)) {
    parts.push(decodeXmlEntities(match[2] ?? ''))
  }
  return parts.join('')
}

function parseSharedStrings(xml: string): string[] {
  const result: string[] = []
  for (const match of xml.matchAll(/<(?:[\w-]+:)?si(?:\s[^>]*)?>([\s\S]*?)<\/(?:[\w-]+:)?si>/g)) {
    result.push(extractTextRuns(match[1]))
  }
  return result
}

function resolveFirstSheetPath(workbookXml: string | null, relsXml: string | null, entries: Map<string, ZipEntry>): string {
  if (workbookXml && relsXml) {
    const sheetMatch = workbookXml.match(/<(?:[\w-]+:)?sheet\s+([^>]*?)\/?>/)
    if (sheetMatch) {
      const attrs = parseAttributes(sheetMatch[1])
      const rid = attrs['r:id'] ?? attrs.id
      if (rid) {
        for (const relMatch of relsXml.matchAll(/<(?:[\w-]+:)?Relationship\s+([^>]*?)\/?>/g)) {
          const relAttrs = parseAttributes(relMatch[1])
          if (relAttrs.Id === rid && relAttrs.Target) {
            const target = relAttrs.Target.replace(/\\/g, '/')
            const resolved = target.startsWith('/')
              ? target.slice(1)
              : target.startsWith('xl/') ? target : `xl/${target.replace(/^\.\//, '')}`
            if (entries.has(resolved)) return resolved
          }
        }
      }
    }
  }
  if (entries.has('xl/worksheets/sheet1.xml')) return 'xl/worksheets/sheet1.xml'
  const fallback = [...entries.keys()].find(k => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
  if (fallback) return fallback
  throw new Error('解析 .xlsx 失败：未找到有效工作表')
}

function columnLettersToIndex(ref: string): number {
  const match = ref.match(/^([A-Za-z]+)/)
  if (!match) return -1
  let index = 0
  const letters = match[1].toUpperCase()
  for (let i = 0; i < letters.length; i++) {
    index = index * 26 + (letters.charCodeAt(i) - 64)
  }
  return index - 1
}

function parseWorksheetRows(xml: string, sharedStrings: string[]): string[][] {
  const rows: string[][] = []
  for (const rowMatch of xml.matchAll(/<(?:[\w-]+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:[\w-]+:)?row>)/g)) {
    const rowBody = rowMatch[2] ?? ''
    const cells: string[] = []
    let nextCol = 0

    for (const cellMatch of rowBody.matchAll(/<(?:[\w-]+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:[\w-]+:)?c>)/g)) {
      const attrs = parseAttributes(cellMatch[1] ?? '')
      const body = cellMatch[2] ?? ''
      const refCol = attrs.r ? columnLettersToIndex(attrs.r) : -1
      const col = refCol >= 0 ? refCol : nextCol
      nextCol = col + 1

      let value: string
      const type = attrs.t
      if (type === 'inlineStr') {
        value = extractTextRuns(body)
      } else {
        const vMatch = body.match(/<(?:[\w-]+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:[\w-]+:)?v>/)
        const rawV = vMatch ? decodeXmlEntities(vMatch[1]) : ''
        if (type === 's') {
          const idx = Number.parseInt(rawV, 10)
          value = Number.isInteger(idx) && idx >= 0 && idx < sharedStrings.length ? sharedStrings[idx] : ''
        } else if (type === 'b') {
          value = rawV === '1' ? 'TRUE' : 'FALSE'
        } else {
          value = rawV
        }
      }

      while (cells.length < col) cells.push('')
      cells[col] = value
    }

    while (cells.length > 0 && cells[cells.length - 1] === '') {
      cells.pop()
    }
    if (cells.some(cell => cell.trim().length > 0)) {
      rows.push(cells)
    }
  }
  return rows
}

// 解析 .xlsx 首个工作表为二维字符串数组（保持原始行序，空行跳过）。
export async function parseXlsxToRows(buffer: ArrayBuffer): Promise<string[][]> {
  const bytes = new Uint8Array(buffer)
  if (isOle2LegacyXls(bytes)) {
    throw new Error('不支持旧版 .xls 二进制格式，请在 Excel 或 WPS 中另存为 .xlsx 或 .csv 后导入')
  }
  if (!isZipMagic(bytes)) {
    throw new Error('文件不是有效的 .xlsx 表格，请确认扩展名与格式')
  }

  const entries = parseZipDirectory(bytes)
  if (entries.has('EncryptedPackage') || entries.has('EncryptionInfo')) {
    throw new Error('不支持加密的 .xlsx 文件，请先取消密码保护或另存为 .csv 后导入')
  }

  const [workbookXml, relsXml, sharedStringsXml] = await Promise.all([
    readZipEntryText(bytes, entries, 'xl/workbook.xml'),
    readZipEntryText(bytes, entries, 'xl/_rels/workbook.xml.rels'),
    readZipEntryText(bytes, entries, 'xl/sharedStrings.xml'),
  ])

  const sheetPath = resolveFirstSheetPath(workbookXml, relsXml, entries)
  const sheetXml = await readZipEntryText(bytes, entries, sheetPath)
  if (!sheetXml) {
    throw new Error('解析 .xlsx 失败：工作表内容为空')
  }

  const sharedStrings = sharedStringsXml ? parseSharedStrings(sharedStringsXml) : []
  return parseWorksheetRows(sheetXml, sharedStrings)
}
