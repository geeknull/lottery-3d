// 通用 RFC 4180 CSV / TSV / 全角逗号表格解析器。
// 支持双引号包裹的含逗号/换行单元格与翻倍引号转义（""），同时记录每格原始起点与是否带引号，
// 以便名单表头模式兼容历史末列未加引号的 data:image/...;base64,... 写法。

export interface CsvCell {
  value: string
  quoted: boolean
  start: number
}

export interface CsvRecord {
  cells: CsvCell[]
  start: number
  end: number
}

function isDelimiter(ch: string): boolean {
  return ch === ',' || ch === '\t' || ch === '，'
}

export function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
}

// 将整段 CSV 文本解析为结构化记录（保留原行顺序，不自动过滤空行）。
export function parseCsvRecords(rawText: string): CsvRecord[] {
  const text = stripBom(rawText)
  const records: CsvRecord[] = []
  const len = text.length
  let i = 0

  while (i < len) {
    const rowStart = i
    const cells: CsvCell[] = []

    while (true) {
      const cellStart = i
      if (i < len && text[i] === '"') {
        i++ // 跳过开引号
        let value = ''
        while (i < len) {
          if (text[i] === '"') {
            if (text[i + 1] === '"') {
              value += '"'
              i += 2
            } else {
              i++ // 跳过闭引号
              break
            }
          } else {
            value += text[i++]
          }
        }
        // 闭引号后至分隔符/行尾间若还有残余空白跳过；非空白容错拼接
        const afterQuoteStart = i
        while (i < len && !isDelimiter(text[i]) && text[i] !== '\r' && text[i] !== '\n') {
          i++
        }
        const trailing = text.slice(afterQuoteStart, i)
        if (trailing.trim().length > 0) {
          value += trailing
        }
        cells.push({ value, quoted: true, start: cellStart })
      } else {
        while (i < len && !isDelimiter(text[i]) && text[i] !== '\r' && text[i] !== '\n') {
          i++
        }
        cells.push({ value: text.slice(cellStart, i), quoted: false, start: cellStart })
      }

      if (i < len && isDelimiter(text[i])) {
        i++
        if (i === len || text[i] === '\r' || text[i] === '\n') {
          // 末尾分隔符后的空单元格，如「张三,,」
          cells.push({ value: '', quoted: false, start: i })
          break
        }
        continue
      }
      break
    }

    const rowEnd = i
    if (i < len && text[i] === '\r' && text[i + 1] === '\n') {
      i += 2
    } else if (i < len && (text[i] === '\r' || text[i] === '\n')) {
      i += 1
    }

    records.push({ cells, start: rowStart, end: rowEnd })
  }

  return records
}

// 简化版：直接返回非空二维字符串矩阵（供 prizes.csv 等标准表格解析）。
export function parseCsvTable(rawText: string): string[][] {
  return parseCsvRecords(rawText)
    .map(record => record.cells.map(cell => cell.value))
    .filter(row => row.some(cell => cell.trim().length > 0))
}

// 按 RFC 4180 格式化普通单元格：仅在含分隔符、引号或换行时包裹双引号，普通文本原样返回。
export function formatCsvField(value: string): string {
  if (/[,\t，"\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`
  }
  return value
}
