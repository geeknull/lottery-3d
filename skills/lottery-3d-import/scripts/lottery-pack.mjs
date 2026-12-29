#!/usr/bin/env node
// lottery-3d 活动文件夹生成、清洗、飞书直连与校验 CLI（纯 Node.js 18.20+，零第三方依赖）。
// 子命令：
//   init     <outDir>  生成标准活动文件夹模板（--preset minimal|standard|full）
//   build    --out <dir> [options]  清洗表格/图片/音频并增量或全量组装活动文件夹
//   feishu   --out <dir> [options]  经本机 lark-cli 从飞书群/多维表格/电子表格直拉生成活动文件夹
//   validate <dir>     按 lottery-3d 规范全面校验活动文件夹并输出预检报告

import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, extname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { inflateRawSync } from 'node:zlib'

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif'])
const AUDIO_EXTS = new Set(['.mp3', '.wav', '.ogg', '.m4a', '.aac', '.flac'])
const IGNORED_NAMES = new Set(['.ds_store', 'thumbs.db', 'desktop.ini', '__macosx'])
const REMOTE_OR_REF_RX = /^(https?:\/\/|data:image\/|idb:)/i

const VALID_THEMES = new Set(['paper', 'slate', 'crimson', 'obsidian', 'cyan', 'festive', 'violet', 'emerald', 'classic', 'amber', 'synthwave', 'matrix'])
const VALID_AVATAR_STYLES = new Set(['letter-rich', 'fun-emoji', 'letter', 'bottts'])
const VALID_MUSIC_PRESETS = new Set(['auto', 'game-show', 'neon-party', 'neo-chinese', 'gala', 'film'])
const VALID_SCENES = new Set([
  'corona', 'evolution', 'mobius', 'lantern', 'landscape', 'corridor', 'newspaper',
  'fireworks', 'double-helix', 'departures', 'neon-street', 'capsule', 'original',
])
// 已下架的舞台。旧文件夹照常通过校验，导入时由浏览器换成相近舞台；新建时不能再选。
const RETIRED_SCENES = new Set(['photo-wall', 'golden-fan'])
const isKnownScene = id => VALID_SCENES.has(id) || RETIRED_SCENES.has(id)
const VALID_LAYOUTS = new Set(['sphere', 'helix', 'grid', 'table'])
const VALID_PRIZE_DOCKS = new Set(['bottom', 'left', 'top'])
const VALID_ACTION_DOCKS = new Set(['bottom', 'with-prizes'])
const VALID_TITLE_ALIGNS = new Set(['left', 'center', 'hidden'])
const VALID_STARS_MODES = new Set(['auto', 'on', 'off'])
const HEX_COLOR_RX = /^#[0-9a-f]{6}$/i

// 覆盖飞书、钉钉、企业微信、WPS 与通用 HR 花名册表头别名
export const ROSTER_ALIASES = {
  // 姓名
  姓名: 'name',
  名字: 'name',
  员工姓名: 'name',
  成员姓名: 'name',
  成员名称: 'name',
  成员: 'name',
  人员: 'name',
  用户名: 'name',
  真实姓名: 'name',
  昵称: 'name',
  参与者: 'name',
  中奖人: 'name',
  name: 'name',
  full_name: 'name',
  fullname: 'name',
  user_name: 'name',
  username: 'name',
  member_name: 'name',
  localized_name: 'name',
  display_name: 'name',
  // 工号
  工号: 'employeeId',
  编号: 'employeeId',
  员工工号: 'employeeId',
  员工编号: 'employeeId',
  成员编号: 'employeeId',
  企业工号: 'employeeId',
  学号: 'employeeId',
  账号: 'employeeId',
  成员账号: 'employeeId',
  employee_id: 'employeeId',
  employeeid: 'employeeId',
  employee_no: 'employeeId',
  employeeno: 'employeeId',
  emp_id: 'employeeId',
  empid: 'employeeId',
  staff_id: 'employeeId',
  job_number: 'employeeId',
  jobnumber: 'employeeId',
  userid: 'employeeId',
  user_id: 'employeeId',
  id: 'employeeId',
  // 部门
  部门: 'department',
  所属部门: 'department',
  主部门: 'department',
  部门名称: 'department',
  部门路径: 'department',
  所在部门: 'department',
  一级部门: 'department',
  组织: 'department',
  团队: 'department',
  department: 'department',
  dept: 'department',
  dept_name: 'department',
  department_name: 'department',
  main_department: 'department',
  team: 'department',
  org: 'department',
  // 头像
  头像: 'avatar',
  头像链接: 'avatar',
  头像地址: 'avatar',
  照片: 'avatar',
  个人照片: 'avatar',
  avatar: 'avatar',
  avatar_url: 'avatar',
  avatar_240: 'avatar',
  avatar_middle: 'avatar',
  avatar_big: 'avatar',
  photo: 'avatar',
  image: 'avatar',
}

const PRIZE_ALIASES = {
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
  奖品图片: 'img',
  img: 'img',
  image: 'img',
  picture: 'img',
  photo: 'img',
}

// 默认自动剥离的敏感字段关键词，避免将员工隐私写进抽奖名单
const SENSITIVE_COL_RX = /(手机|电话|tel|phone|mobile|邮箱|邮件|email|mail|身份证|证件|id_card|idcard|护照|银行卡|工资|薪资|salary|住址|地址|address|微信|wechat|qq号|生日|birthday|出生)/i

function normalizeHeaderKey(raw) {
  return String(raw ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_')
}

function stripBom(text) {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
}

export function decodeBuffer(buf) {
  const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return stripBom(new TextDecoder('utf-16le').decode(bytes))
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return stripBom(new TextDecoder('utf-16be').decode(bytes))
  }
  try {
    return stripBom(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    return stripBom(new TextDecoder('gb18030').decode(bytes))
  }
}

export function parseCsvTable(rawText) {
  const text = stripBom(rawText)
  const rows = []
  const len = text.length
  let i = 0
  const isDelim = ch => ch === ',' || ch === '\t' || ch === '，'

  while (i < len) {
    const cells = []
    while (true) {
      if (i < len && text[i] === '"') {
        i++
        let val = ''
        while (i < len) {
          if (text[i] === '"') {
            if (text[i + 1] === '"') {
              val += '"'
              i += 2
            } else {
              i++
              break
            }
          } else {
            val += text[i++]
          }
        }
        const tailStart = i
        while (i < len && !isDelim(text[i]) && text[i] !== '\r' && text[i] !== '\n') i++
        const tail = text.slice(tailStart, i)
        if (tail.trim()) val += tail
        cells.push(val)
      } else {
        const start = i
        while (i < len && !isDelim(text[i]) && text[i] !== '\r' && text[i] !== '\n') i++
        cells.push(text.slice(start, i))
      }

      if (i < len && isDelim(text[i])) {
        i++
        if (i === len || text[i] === '\r' || text[i] === '\n') {
          cells.push('')
          break
        }
        continue
      }
      break
    }

    if (i < len && text[i] === '\r' && text[i + 1] === '\n') i += 2
    else if (i < len && (text[i] === '\r' || text[i] === '\n')) i += 1

    if (cells.some(c => c.trim().length > 0)) {
      rows.push(cells)
    }
  }
  return rows
}

export function formatCsvCell(value) {
  const s = String(value ?? '')
  return /[,\t，"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

// 零依赖解析 .xlsx 首表（Node 原生 node:zlib inflateRawSync）
function decodeXmlEntities(raw) {
  return raw
    .replace(/_x000D_/gi, '')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, '\'')
    .replace(/&amp;/g, '&')
}

function parseXmlAttrs(attrText) {
  const attrs = {}
  for (const m of attrText.matchAll(/([\w:.-]+)\s*=\s*"([^"]*)"/g)) {
    attrs[m[1]] = decodeXmlEntities(m[2])
  }
  return attrs
}

// 属性段按最短匹配，避免把自闭合的斜杠吞入属性，误读下一格或下一段的内容。
function extractXmlTextRuns(xml) {
  const parts = []
  for (const m of xml.matchAll(/<(?:[\w-]+:)?t\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:[\w-]+:)?t>)/g)) {
    parts.push(decodeXmlEntities(m[2] ?? ''))
  }
  return parts.join('')
}

function columnLettersToIndex(ref) {
  const m = ref.match(/^([A-Za-z]+)/)
  if (!m) return -1
  let idx = 0
  const letters = m[1].toUpperCase()
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64)
  }
  return idx - 1
}

export function parseXlsxBuffer(buf) {
  const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)
  if (bytes.length >= 4 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) {
    throw new Error('不支持旧版 .xls 二进制格式，请在 Excel 或 WPS 中另存为 .xlsx 或 .csv 后重试')
  }
  if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    throw new Error('文件不是有效的 .xlsx 表格')
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const minPos = Math.max(0, bytes.length - 65557)
  let eocd = -1
  for (let p = bytes.length - 22; p >= minPos; p--) {
    if (view.getUint32(p, true) !== 0x06054b50) continue
    const cdSize = view.getUint32(p + 12, true)
    const cdOffset = view.getUint32(p + 16, true)
    if (cdOffset + cdSize <= p) {
      eocd = p
      break
    }
  }
  if (eocd === -1) throw new Error('无效的 .xlsx 文件（ZIP 目录缺失）')

  const totalEntries = view.getUint16(eocd + 10, true)
  const cdSize = view.getUint32(eocd + 12, true)
  const cdOffset = view.getUint32(eocd + 16, true)
  const entries = new Map()
  let pos = cdOffset
  const end = Math.min(bytes.length, cdOffset + cdSize)
  for (let i = 0; i < totalEntries && pos + 46 <= end; i++) {
    if (view.getUint32(pos, true) !== 0x02014b50) break
    const method = view.getUint16(pos + 10, true)
    const compressedSize = view.getUint32(pos + 20, true)
    const nameLen = view.getUint16(pos + 28, true)
    const extraLen = view.getUint16(pos + 30, true)
    const commentLen = view.getUint16(pos + 32, true)
    const localHeaderOffset = view.getUint32(pos + 42, true)
    const name = Buffer.from(bytes.subarray(pos + 46, pos + 46 + nameLen)).toString('utf8').replace(/\\/g, '/')
    entries.set(name, { method, compressedSize, localHeaderOffset })
    pos += 46 + nameLen + extraLen + commentLen
  }

  if (entries.has('EncryptedPackage') || entries.has('EncryptionInfo')) {
    throw new Error('不支持加密的 .xlsx 文件，请取消密码保护或另存为 .csv 后重试')
  }

  const readEntry = name => {
    const e = entries.get(name)
    if (!e) return null
    const p = e.localHeaderOffset
    if (p + 30 > bytes.length || view.getUint32(p, true) !== 0x04034b50) {
      throw new Error(`解析 .xlsx 失败：条目 ${name} 损坏`)
    }
    const nameLen = view.getUint16(p + 26, true)
    const extraLen = view.getUint16(p + 28, true)
    const dataStart = p + 30 + nameLen + extraLen
    const slice = bytes.subarray(dataStart, dataStart + e.compressedSize)
    if (e.method === 0) return Buffer.from(slice).toString('utf8')
    if (e.method === 8) return inflateRawSync(slice).toString('utf8')
    throw new Error(`不支持的 .xlsx 压缩方式（method=${e.method}）`)
  }

  const workbookXml = readEntry('xl/workbook.xml')
  const relsXml = readEntry('xl/_rels/workbook.xml.rels')
  const sharedStringsXml = readEntry('xl/sharedStrings.xml')

  let sheetPath = null
  if (workbookXml && relsXml) {
    const sm = workbookXml.match(/<(?:[\w-]+:)?sheet\s+([^>]*?)\/?>/)
    if (sm) {
      const attrs = parseXmlAttrs(sm[1])
      const rid = attrs['r:id'] ?? attrs.id
      if (rid) {
        for (const rm of relsXml.matchAll(/<(?:[\w-]+:)?Relationship\s+([^>]*?)\/?>/g)) {
          const ra = parseXmlAttrs(rm[1])
          if (ra.Id === rid && ra.Target) {
            const t = ra.Target.replace(/\\/g, '/')
            const cand = t.startsWith('/') ? t.slice(1) : t.startsWith('xl/') ? t : `xl/${t.replace(/^\.\//, '')}`
            if (entries.has(cand)) {
              sheetPath = cand
              break
            }
          }
        }
      }
    }
  }
  if (!sheetPath) {
    sheetPath = entries.has('xl/worksheets/sheet1.xml')
      ? 'xl/worksheets/sheet1.xml'
      : [...entries.keys()].find(k => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
  }
  if (!sheetPath) throw new Error('解析 .xlsx 失败：未找到有效工作表')

  const sheetXml = readEntry(sheetPath)
  const sharedStrings = []
  if (sharedStringsXml) {
    for (const m of sharedStringsXml.matchAll(/<(?:[\w-]+:)?si(?:\s[^>]*)?>([\s\S]*?)<\/(?:[\w-]+:)?si>/g)) {
      sharedStrings.push(extractXmlTextRuns(m[1]))
    }
  }

  const rows = []
  for (const rm of sheetXml.matchAll(/<(?:[\w-]+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:[\w-]+:)?row>)/g)) {
    const cells = []
    let nextCol = 0
    for (const cm of (rm[2] ?? '').matchAll(/<(?:[\w-]+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:[\w-]+:)?c>)/g)) {
      const attrs = parseXmlAttrs(cm[1] ?? '')
      const body = cm[2] ?? ''
      const refCol = attrs.r ? columnLettersToIndex(attrs.r) : -1
      const col = refCol >= 0 ? refCol : nextCol
      nextCol = col + 1

      let val = ''
      if (attrs.t === 'inlineStr') {
        val = extractXmlTextRuns(body)
      } else {
        const vm = body.match(/<(?:[\w-]+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:[\w-]+:)?v>/)
        const rawV = vm ? decodeXmlEntities(vm[1]) : ''
        if (attrs.t === 's') {
          const idx = Number.parseInt(rawV, 10)
          val = Number.isInteger(idx) && idx >= 0 && idx < sharedStrings.length ? sharedStrings[idx] : ''
        } else if (attrs.t === 'b') {
          val = rawV === '1' ? 'TRUE' : 'FALSE'
        } else {
          val = rawV
        }
      }
      while (cells.length < col) cells.push('')
      cells[col] = val
    }
    while (cells.length > 0 && cells[cells.length - 1] === '') cells.pop()
    if (cells.some(c => c.trim().length > 0)) rows.push(cells)
  }
  return rows
}

// 去除 lark-cli sheets +csv-get 默认的 `[row=N] ` 行号前缀
function stripLarkRowPrefix(csvText) {
  return csvText
    .split(/\r?\n/)
    .map(line => line.replace(/^\[row=\d+\]\s?/, ''))
    .join('\n')
}

// 将飞书多维表格单元格值（文本段数组 / 人员对象数组 / 附件数组 / 原始标量）展平为干净字符串
function flattenFeishuCellValue(val) {
  if (val === null || val === undefined) return ''
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') return String(val).trim()
  if (Array.isArray(val)) {
    const parts = val.map(item => flattenFeishuCellValue(item)).filter(Boolean)
    return parts.join(' / ')
  }
  if (typeof val === 'object') {
    if (typeof val.text === 'string') return val.text.trim()
    if (typeof val.name === 'string') return val.name.trim()
    if (typeof val.en_name === 'string') return val.en_name.trim()
    if (typeof val.url === 'string') return val.url.trim()
    if (typeof val.tmp_url === 'string') return val.tmp_url.trim()
    if (typeof val.avatar_240 === 'string') return val.avatar_240.trim()
    if (typeof val.avatar_middle === 'string') return val.avatar_middle.trim()
    if (typeof val.avatar_url === 'string') return val.avatar_url.trim()
    if (Array.isArray(val.value)) return flattenFeishuCellValue(val.value)
  }
  return ''
}

function extractRecordsFromJsonObject(data) {
  // 1. lark-cli sheets +csv-get --output-path 输出结构
  const sheetCsv = data?.csv ?? data?.annotated_csv ?? data?.data?.csv ?? data?.data?.annotated_csv
  if (typeof sheetCsv === 'string') {
    return { kind: 'csv', text: stripLarkRowPrefix(sheetCsv) }
  }
  // 2. lottery-3d 配置文件 JSON
  if (data && data.version === 1 && Array.isArray(data.roster)) {
    return {
      kind: 'objects',
      records: data.roster.map(item => (typeof item === 'string' ? { 姓名: item } : {
        姓名: item.name,
        工号: item.employeeId ?? '',
        部门: item.department ?? '',
        头像: item.avatar ?? '',
      })),
    }
  }
  // 3. lark-cli im +chat-members-list / contact +search-user / contact users batch / base +record-list
  const list =
    (Array.isArray(data) && data) ||
    data?.data?.users ||
    data?.users ||
    data?.data?.items ||
    data?.items ||
    data?.data?.records ||
    data?.records ||
    null

  if (Array.isArray(list)) {
    const records = list.map(item => {
      if (typeof item === 'string') return { 姓名: item }
      if (item && typeof item === 'object' && item.fields && typeof item.fields === 'object') {
        const flat = {}
        for (const [k, v] of Object.entries(item.fields)) {
          flat[k] = flattenFeishuCellValue(v)
        }
        return flat
      }
      if (item && typeof item === 'object') {
        const flat = {}
        for (const [k, v] of Object.entries(item)) {
          if (k === 'avatar' && v && typeof v === 'object') {
            flat.avatar = v.avatar_240 || v.avatar_640 || v.avatar_middle || v.avatar_big || v.avatar_72 || ''
          } else {
            flat[k] = flattenFeishuCellValue(v)
          }
        }
        return flat
      }
      return {}
    })
    return { kind: 'objects', records }
  }
  throw new Error('无法识别的 JSON 数据结构（期望数组、飞书 CLI 输出或抽奖配置 JSON）')
}

function loadTabularFile(filePath) {
  const ext = extname(filePath).toLowerCase()
  const buf = readFileSync(filePath)
  if (ext === '.xlsx') {
    return { kind: 'rows', rows: parseXlsxBuffer(buf) }
  }
  if (ext === '.xls') {
    throw new Error(`${filePath} 是旧版 .xls 格式，请在 Excel / WPS 中另存为 .xlsx 或 .csv`)
  }
  const text = decodeBuffer(buf)
  if (ext === '.ndjson' || ext === '.jsonl') {
    const records = []
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim()
      if (!trimmed) continue
      const parsed = JSON.parse(trimmed)
      const fields = parsed?.fields && typeof parsed.fields === 'object' ? parsed.fields : parsed
      const flat = {}
      for (const [k, v] of Object.entries(fields)) {
        flat[k] = flattenFeishuCellValue(v)
      }
      records.push(flat)
    }
    return { kind: 'objects', records }
  }
  if (ext === '.json') {
    const parsed = JSON.parse(text)
    const extracted = extractRecordsFromJsonObject(parsed)
    if (extracted.kind === 'csv') {
      return { kind: 'rows', rows: parseCsvTable(extracted.text) }
    }
    return extracted
  }
  const cleaned = stripLarkRowPrefix(text)
  return { kind: 'rows', rows: parseCsvTable(cleaned), rawText: cleaned }
}

function objectsToRows(records) {
  if (records.length === 0) return []
  const keys = []
  const seen = new Set()
  for (const rec of records) {
    for (const k of Object.keys(rec)) {
      if (!seen.has(k)) {
        seen.add(k)
        keys.push(k)
      }
    }
  }
  const rows = [keys]
  for (const rec of records) {
    rows.push(keys.map(k => String(rec[k] ?? '')))
  }
  return rows
}

function resolveColumnIndex(headers, explicitCol, aliasMap, targetField) {
  if (explicitCol) {
    const target = normalizeHeaderKey(explicitCol)
    const idx = headers.findIndex(h => normalizeHeaderKey(h) === target)
    if (idx !== -1) return idx
  }
  return headers.findIndex(h => aliasMap[normalizeHeaderKey(h)] === targetField)
}

export function extractRosterFromInput(filePath, options = {}) {
  const loaded = loadTabularFile(filePath)
  const rows = loaded.kind === 'objects' ? objectsToRows(loaded.records) : loaded.rows
  if (rows.length === 0) {
    throw new Error(`${filePath} 没有读取到任何有效行`)
  }

  const headerRow = rows[0]
  const nameIdx = resolveColumnIndex(headerRow, options.nameCol, ROSTER_ALIASES, 'name')
  const idIdx = resolveColumnIndex(headerRow, options.idCol, ROSTER_ALIASES, 'employeeId')
  const deptIdx = resolveColumnIndex(headerRow, options.deptCol, ROSTER_ALIASES, 'department')
  const avatarIdx = resolveColumnIndex(headerRow, options.avatarCol, ROSTER_ALIASES, 'avatar')

  const filledHeaderCells = headerRow.filter(cell => String(cell ?? '').trim()).length
  const hasKnownHeader = nameIdx !== -1 && (filledHeaderCells >= 2 || rows[0].length === 1)
  const strippedSensitiveCols = []
  const ignoredCols = []
  const entries = []

  if (hasKnownHeader) {
    headerRow.forEach((rawHeader, i) => {
      if (i === nameIdx || i === idIdx || i === deptIdx || i === avatarIdx) return
      const label = String(rawHeader ?? '').trim()
      if (!label) return
      if (SENSITIVE_COL_RX.test(label)) strippedSensitiveCols.push(label)
      else ignoredCols.push(label)
    })

    for (let r = 1; r < rows.length; r++) {
      const row = rows[r]
      const name = String(row[nameIdx] ?? '').trim()
      if (!name) continue
      const entry = { name }
      const employeeId = idIdx >= 0 ? String(row[idIdx] ?? '').trim() : ''
      const department = deptIdx >= 0 ? String(row[deptIdx] ?? '').trim() : ''
      const avatar = avatarIdx >= 0 ? String(row[avatarIdx] ?? '').trim() : ''
      if (employeeId) entry.employeeId = employeeId
      if (department) entry.department = department
      if (avatar) entry.avatar = avatar
      entries.push(entry)
    }
  } else {
    // 无表头纯文本模式（兼容每行一个姓名或「姓名,头像链接」或聊天接龙行「1. 张三」）
    for (const row of rows) {
      const rawName = String(row[0] ?? '').trim()
      const name = options.stripListPrefix ? rawName.replace(/^\d+[.、)）\s]+/, '').trim() : rawName
      if (!name) continue
      const entry = { name }
      const second = String(row[1] ?? '').trim()
      if (second && (REMOTE_OR_REF_RX.test(second) || IMAGE_EXTS.has(extname(second).toLowerCase()))) {
        entry.avatar = second
      }
      entries.push(entry)
    }
  }

  let dedupedCount = 0
  let finalEntries = entries
  if (options.dedupe) {
    const seen = new Set()
    finalEntries = []
    for (const entry of entries) {
      const key = entry.employeeId
        ? `id:${entry.employeeId}`
        : `name:${entry.name}|dept:${entry.department ?? ''}`
      if (seen.has(key)) {
        dedupedCount++
        continue
      }
      seen.add(key)
      finalEntries.push(entry)
    }
  }

  return {
    entries: finalEntries,
    hasHeader: hasKnownHeader,
    strippedSensitiveCols,
    ignoredCols,
    dedupedCount,
  }
}

export function extractPrizesFromInput(filePath) {
  const loaded = loadTabularFile(filePath)
  const rows = loaded.kind === 'objects' ? objectsToRows(loaded.records) : loaded.rows
  if (rows.length < 2) {
    throw new Error(`${filePath} 至少需要表头和一条奖项记录`)
  }
  const header = rows[0]
  const nameIdx = resolveColumnIndex(header, null, PRIZE_ALIASES, 'name')
  const countIdx = resolveColumnIndex(header, null, PRIZE_ALIASES, 'count')
  const everyIdx = resolveColumnIndex(header, null, PRIZE_ALIASES, 'everyTimeGet')
  const presIdx = resolveColumnIndex(header, null, PRIZE_ALIASES, 'presentation')
  const imgIdx = resolveColumnIndex(header, null, PRIZE_ALIASES, 'img')

  if (nameIdx === -1 || countIdx === -1) {
    throw new Error(`${filePath} 缺少必需列「名称」或「总数」`)
  }

  const prizes = []
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i]
    const name = String(row[nameIdx] ?? '').trim()
    const countRaw = String(row[countIdx] ?? '').trim()
    if (!name && !countRaw) continue
    if (!name) throw new Error(`${filePath} 第 ${i + 1} 行奖项名称为空`)
    const count = Number(countRaw)
    if (!countRaw || !Number.isFinite(count) || count < 1) {
      throw new Error(`${filePath} 第 ${i + 1} 行「${name}」的总数无效：${countRaw}`)
    }
    const everyRaw = everyIdx >= 0 ? String(row[everyIdx] ?? '').trim() : ''
    const everyTimeGet = everyRaw ? Number(everyRaw) : 1
    if (!Number.isFinite(everyTimeGet) || everyTimeGet < 1) {
      throw new Error(`${filePath} 第 ${i + 1} 行「${name}」的每轮抽取数无效：${everyRaw}`)
    }
    const presRaw = presIdx >= 0 ? String(row[presIdx] ?? '').trim().toLowerCase() : ''
    let presentation = 'standard'
    if (presRaw === '隆重' || presRaw === 'ceremonial') presentation = 'ceremonial'
    else if (presRaw && presRaw !== '简洁' && presRaw !== 'standard') {
      throw new Error(`${filePath} 第 ${i + 1} 行「${name}」的揭晓节奏无效：${presRaw}`)
    }
    const img = imgIdx >= 0 ? String(row[imgIdx] ?? '').trim() : ''
    prizes.push({ name, count, everyTimeGet, presentation, ...(img ? { img } : {}) })
  }

  if (prizes.length === 0) throw new Error(`${filePath} 未解析出任何有效奖项`)
  return prizes
}

function writeRosterCsv(outFile, entries) {
  const hasIdentity = entries.some(e => e.employeeId || e.department)
  const hasAvatar = entries.some(e => e.avatar)
  const headers = hasIdentity
    ? (hasAvatar ? ['姓名', '工号', '部门', '头像'] : ['姓名', '工号', '部门'])
    : (hasAvatar ? ['姓名', '头像'] : ['姓名'])
  const lines = [headers.join(',')]
  for (const e of entries) {
    const cells = hasIdentity
      ? (hasAvatar ? [e.name, e.employeeId ?? '', e.department ?? '', e.avatar ?? ''] : [e.name, e.employeeId ?? '', e.department ?? ''])
      : (hasAvatar ? [e.name, e.avatar ?? ''] : [e.name])
    lines.push(cells.map(formatCsvCell).join(','))
  }
  writeFileSync(outFile, `\uFEFF${lines.join('\n')}\n`, 'utf8')
}

function writePrizesCsv(outFile, prizes) {
  const lines = ['名称,总数,每轮抽取,揭晓节奏,奖品图']
  for (const p of prizes) {
    const presText = p.presentation === 'ceremonial' ? '隆重' : '简洁'
    lines.push([p.name, p.count, p.everyTimeGet, presText, p.img ?? ''].map(formatCsvCell).join(','))
  }
  writeFileSync(outFile, `\uFEFF${lines.join('\n')}\n`, 'utf8')
}

function listImagesInDir(dir) {
  if (!dir || !existsSync(dir)) return []
  const files = []
  for (const name of readdirSync(dir)) {
    if (name.startsWith('.') || IGNORED_NAMES.has(name.toLowerCase())) continue
    const full = join(dir, name)
    if (!statSync(full).isFile()) continue
    const ext = extname(name).toLowerCase()
    if (IMAGE_EXTS.has(ext)) {
      files.push({ name, stem: basename(name, ext).trim(), ext, full })
    }
  }
  return files
}

function safeFileBase(str) {
  return str.replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 64) || 'avatar'
}

function guessExtFromContentType(contentType, url) {
  const ct = String(contentType ?? '').toLowerCase()
  if (ct.includes('png')) return '.png'
  if (ct.includes('webp')) return '.webp'
  if (ct.includes('gif')) return '.gif'
  if (ct.includes('avif')) return '.avif'
  if (ct.includes('jpeg') || ct.includes('jpg')) return '.jpg'
  const urlExt = extname(url.split('?')[0]).toLowerCase()
  return IMAGE_EXTS.has(urlExt) ? urlExt : '.png'
}

async function downloadRemoteAvatars(entries, avatarsOutDir) {
  const targets = entries
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry }) => typeof entry.avatar === 'string' && /^https?:\/\//i.test(entry.avatar))

  if (targets.length === 0) return { downloaded: 0, failed: [] }
  mkdirSync(avatarsOutDir, { recursive: true })

  const nameCounts = new Map()
  for (const e of entries) nameCounts.set(e.name, (nameCounts.get(e.name) ?? 0) + 1)

  const usedNames = new Set()
  let downloaded = 0
  const failed = []
  let cursor = 0

  await Promise.all(Array.from({ length: Math.min(6, targets.length) }, async () => {
    while (cursor < targets.length) {
      const { entry, index } = targets[cursor++]
      const url = entry.avatar
      try {
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), 12_000)
        const res = await fetch(url, { signal: controller.signal })
        clearTimeout(timer)
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const arrBuf = await res.arrayBuffer()
        const ext = guessExtFromContentType(res.headers.get('content-type'), url)
        const preferredBase = safeFileBase(
          entry.employeeId || ((nameCounts.get(entry.name) ?? 0) > 1 ? `${entry.name}_${index + 1}` : entry.name),
        )
        let fileName = `${preferredBase}${ext}`
        let suffix = 2
        while (usedNames.has(fileName.toLowerCase())) {
          fileName = `${preferredBase}_${suffix++}${ext}`
        }
        usedNames.add(fileName.toLowerCase())
        writeFileSync(join(avatarsOutDir, fileName), Buffer.from(arrBuf))
        entry.avatar = `avatars/${fileName}`
        downloaded++
      } catch (err) {
        failed.push({ name: entry.name, reason: err instanceof Error ? err.message : String(err) })
      }
    }
  }))

  return { downloaded, failed }
}

function matchAndCopyAvatars(entries, avatarsSrcDir, avatarsOutDir) {
  const srcImages = listImagesInDir(avatarsSrcDir)
  if (srcImages.length === 0) return { matched: 0, unmatched: [], skippedAmbiguous: [] }
  mkdirSync(avatarsOutDir, { recursive: true })

  const byExact = new Map()
  const byLower = new Map()
  const byFileName = new Map()
  for (const img of srcImages) {
    if (!byExact.has(img.stem)) byExact.set(img.stem, img)
    const lk = img.stem.toLowerCase()
    const bucket = byLower.get(lk)
    if (bucket) bucket.push(img)
    else byLower.set(lk, [img])
    byFileName.set(img.name.toLowerCase(), img)
  }

  const lookupStem = key => {
    const k = String(key ?? '').trim()
    if (!k) return null
    if (byExact.has(k)) return byExact.get(k)
    const b = byLower.get(k.toLowerCase())
    return b && b.length === 1 ? b[0] : null
  }

  const nameCounts = new Map()
  for (const e of entries) nameCounts.set(e.name, (nameCounts.get(e.name) ?? 0) + 1)

  const usedSrc = new Set()
  const skippedAmbiguous = new Set()
  let matched = 0

  for (const entry of entries) {
    let chosen = null
    if (entry.avatar && !REMOTE_OR_REF_RX.test(entry.avatar)) {
      chosen = byFileName.get(basename(entry.avatar).toLowerCase()) ?? null
    }
    if (!chosen && entry.employeeId) {
      chosen = lookupStem(entry.employeeId)
    }
    if (!chosen) {
      const byName = lookupStem(entry.name)
      if (byName) {
        if ((nameCounts.get(entry.name) ?? 0) > 1) {
          skippedAmbiguous.add(entry.name)
        } else {
          chosen = byName
        }
      }
    }
    if (chosen) {
      copyFileSync(chosen.full, join(avatarsOutDir, chosen.name))
      entry.avatar = `avatars/${chosen.name}`
      usedSrc.add(chosen.name)
      matched++
    }
  }

  const unmatched = srcImages.filter(img => !usedSrc.has(img.name)).map(img => img.name)
  return { matched, unmatched, skippedAmbiguous: [...skippedAmbiguous] }
}

function matchAndCopyPrizeImages(prizes, prizesSrcDir, prizesOutDir) {
  const srcImages = listImagesInDir(prizesSrcDir)
  if (srcImages.length === 0) return { matched: 0, unmatched: [] }
  mkdirSync(prizesOutDir, { recursive: true })

  const byStem = new Map(srcImages.map(img => [img.stem.toLowerCase(), img]))
  const byFile = new Map(srcImages.map(img => [img.name.toLowerCase(), img]))
  const used = new Set()
  let matched = 0

  for (const prize of prizes) {
    let chosen = null
    if (prize.img && !REMOTE_OR_REF_RX.test(prize.img)) {
      chosen = byFile.get(basename(prize.img).toLowerCase()) ?? null
    }
    if (!chosen) {
      chosen = byStem.get(prize.name.trim().toLowerCase()) ?? null
    }
    if (chosen) {
      copyFileSync(chosen.full, join(prizesOutDir, chosen.name))
      prize.img = chosen.name
      used.add(chosen.name)
      matched++
    }
  }
  const unmatched = srcImages.filter(img => !used.has(img.name)).map(img => img.name)
  return { matched, unmatched }
}

export function initEventFolder(outDir, { preset = 'standard', title = '2026 年度盛典抽奖', overwrite = false } = {}) {
  const targetDir = resolve(outDir)
  if (existsSync(targetDir) && !overwrite && readdirSync(targetDir).some(n => !n.startsWith('.'))) {
    throw new Error(`目标目录非空：${targetDir}（如需覆盖请追加 --overwrite）`)
  }
  mkdirSync(targetDir, { recursive: true })

  const readme = [
    'lottery-3d 活动文件夹',
    '=====================',
    '',
    '原则：放什么就覆盖什么，没放的保持浏览器现有设置不变。',
    '- event.json  可选，标题/主题/舞台外观/内置曲风/头像风格/音效倒计时',
    '- prizes.csv  可选，奖项表（名称,总数,每轮抽取,揭晓节奏,奖品图）',
    '- roster.csv  可选，名单（姓名,工号,部门,头像），严守原始行序不排序',
    '- prizes/     可选，奖品图片（按奖项名命名，如 特等奖.png）',
    '- avatars/    可选，员工头像（优先按工号命名，无重名时可按姓名命名）',
    '- bgm.mp3     可选，自定义背景音乐（支持 mp3/wav/ogg/m4a/aac/flac）',
    '',
    '使用方法：打开 lottery-3d -> 右上角「配置」-> 将整个文件夹拖入「活动文件夹批量导入」。',
    '',
  ].join('\n')
  writeFileSync(join(targetDir, 'README.txt'), readme, 'utf8')

  const sampleRoster = [
    { name: '张伟', employeeId: 'E001', department: '研发部,平台组' },
    { name: '张伟', employeeId: 'E002', department: '市场部' },
    { name: '李娜', employeeId: 'E003', department: '产品部' },
    { name: '王芳', employeeId: 'E004', department: '设计部' },
    { name: '刘洋', employeeId: 'E005', department: '运营部' },
    { name: '陈敏', employeeId: 'E006', department: '人事行政部' },
  ]
  writeRosterCsv(join(targetDir, 'roster.csv'), sampleRoster)

  const createdFiles = ['README.txt', 'roster.csv']
  if (preset === 'standard' || preset === 'full') {
    const samplePrizes = [
      { name: '特等奖', count: 1, everyTimeGet: 1, presentation: 'ceremonial' },
      { name: '一等奖', count: 2, everyTimeGet: 1, presentation: 'standard' },
      { name: '二等奖', count: 3, everyTimeGet: 3, presentation: 'standard' },
    ]
    writePrizesCsv(join(targetDir, 'prizes.csv'), samplePrizes)
    mkdirSync(join(targetDir, 'prizes'), { recursive: true })
    mkdirSync(join(targetDir, 'avatars'), { recursive: true })
    createdFiles.push('prizes.csv', 'prizes/', 'avatars/')

    const eventMeta = preset === 'full'
      ? {
          headerTitle: title,
          theme: 'festive',
          musicPreset: 'auto',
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
        }
      : {
          headerTitle: title,
          theme: 'cyan',
          avatarStyle: 'letter-rich',
        }
    writeFileSync(join(targetDir, 'event.json'), `${JSON.stringify(eventMeta, null, 2)}\n`, 'utf8')
    createdFiles.push('event.json')
  }

  return { outDir: targetDir, preset, createdFiles }
}

function prizeSceneError(overrides) {
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) return '必须是奖项 ID 到场景 ID 的对象'
  for (const [prizeId, sceneId] of Object.entries(overrides)) {
    if (!prizeId.trim()) return '不允许空奖项 ID'
    if (!isKnownScene(sceneId)) return `「${prizeId}」的场景无效`
  }
}

// 独立运行的脚本没有浏览器现有奖项表，只校验同包奖项。重名规则与 createIdAllocator 一致。
function checkPrizeSceneIds(prizes, overrides, errors) {
  if (!overrides || prizeSceneError(overrides)) return
  const ids = new Set()
  const next = new Map()
  for (const prize of prizes) {
    const name = String(prize.name).trim()
    let id = name, suffix = next.get(name) ?? 2
    while (ids.has(id)) id = `${name}-${suffix++}`
    next.set(name, suffix)
    ids.add(id)
  }
  for (const key of Object.keys(overrides)) {
    if (!ids.has(key)) errors.push(`appearance.sceneByPrize 中的奖项「${key}」不存在`)
  }
}

export function validateEventFolder(dirPath) {
  const root = resolve(dirPath)
  const errors = []
  const warnings = []
  const summary = {
    dir: root,
    detected: [],
    rosterCount: 0,
    duplicateNames: 0,
    duplicateEmployeeIds: [],
    prizeCount: 0,
    totalPrizeSlots: 0,
    prizeImagesMatched: 0,
    avatarImagesMatched: 0,
    totalBytes: 0,
  }

  if (!existsSync(root) || !statSync(root).isDirectory()) {
    errors.push(`目录不存在或不是文件夹：${root}`)
    return { ok: false, errors, warnings, summary }
  }

  // 递归统计总大小
  const calcSize = dir => {
    let total = 0
    for (const name of readdirSync(dir)) {
      if (name.startsWith('.') || IGNORED_NAMES.has(name.toLowerCase())) continue
      const full = join(dir, name)
      const st = statSync(full)
      total += st.isDirectory() ? calcSize(full) : st.size
    }
    return total
  }
  summary.totalBytes = calcSize(root)

  // 1. event.json
  let eventMeta = null
  const eventPath = join(root, 'event.json')
  if (existsSync(eventPath)) {
    summary.detected.push('event.json')
    try {
      const parsed = JSON.parse(decodeBuffer(readFileSync(eventPath)))
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        errors.push('event.json 顶层必须是 JSON 对象')
      } else {
        eventMeta = parsed
        if ('headerTitle' in parsed && (typeof parsed.headerTitle !== 'string' || !parsed.headerTitle.trim())) {
          errors.push('event.json 的 headerTitle 必须是非空字符串')
        }
        if ('theme' in parsed && !VALID_THEMES.has(parsed.theme)) {
          errors.push(`event.json 的 theme 无效（可选：${[...VALID_THEMES].join(' / ')}）`)
        }
        if ('customColors' in parsed && parsed.customColors !== null) {
          if (!parsed.customColors || typeof parsed.customColors !== 'object' || Array.isArray(parsed.customColors)) {
            errors.push('event.json 的 customColors 必须是对象或 null')
          } else {
            for (const slot of ['stageBg', 'accent', 'winnerBg']) {
              if (!(slot in parsed.customColors)) continue
              const val = parsed.customColors[slot]
              if (val !== null && val !== '' && (typeof val !== 'string' || !HEX_COLOR_RX.test(val.trim()))) {
                errors.push(`event.json 的 customColors.${slot} 必须是 #RRGGBB 十六进制颜色或 null`)
              }
            }
          }
        }
        if ('avatarStyle' in parsed && !VALID_AVATAR_STYLES.has(parsed.avatarStyle)) {
          errors.push(`event.json 的 avatarStyle 无效（可选：${[...VALID_AVATAR_STYLES].join(' / ')}）`)
        }
        if ('musicPreset' in parsed && !VALID_MUSIC_PRESETS.has(parsed.musicPreset)) {
          errors.push(`event.json 的 musicPreset 无效（可选：${[...VALID_MUSIC_PRESETS].join(' / ')}）`)
        }
        if ('appearance' in parsed) {
          if (!parsed.appearance || typeof parsed.appearance !== 'object' || Array.isArray(parsed.appearance)) {
            errors.push('event.json 的 appearance 必须是对象')
          } else {
            const a = parsed.appearance
            if ('sceneId' in a && !isKnownScene(a.sceneId)) errors.push('appearance.sceneId 无效')
            if ('sceneByPrize' in a) {
              const reason = prizeSceneError(a.sceneByPrize)
              if (reason) errors.push(`appearance.sceneByPrize ${reason}`)
            }
            if ('idleLayout' in a && !VALID_LAYOUTS.has(a.idleLayout)) errors.push('appearance.idleLayout 无效')
            if ('prizeDock' in a && !VALID_PRIZE_DOCKS.has(a.prizeDock)) errors.push('appearance.prizeDock 无效')
            if ('actionDock' in a && !VALID_ACTION_DOCKS.has(a.actionDock)) errors.push('appearance.actionDock 无效')
            if ('titleAlign' in a && !VALID_TITLE_ALIGNS.has(a.titleAlign)) errors.push('appearance.titleAlign 无效')
            if ('backdropStars' in a && !VALID_STARS_MODES.has(a.backdropStars)) errors.push('appearance.backdropStars 无效')
          }
        }
      }
    } catch (err) {
      errors.push(`event.json 解析失败：${err instanceof Error ? err.message : String(err)}`)
    }
  }

  // 2. prizes
  let prizes = null
  const prizesFile = ['prizes.csv', 'prizes.xlsx'].map(n => join(root, n)).find(existsSync)
  if (prizesFile) {
    summary.detected.push(basename(prizesFile))
    try {
      prizes = extractPrizesFromInput(prizesFile)
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err))
    }
  } else if (Array.isArray(eventMeta?.prizes)) {
    prizes = eventMeta.prizes
  }
  if (prizes) {
    checkPrizeSceneIds(prizes, eventMeta?.appearance?.sceneByPrize, errors)
    summary.prizeCount = prizes.length
    summary.totalPrizeSlots = prizes.reduce((s, p) => s + Number(p.count || 0), 0)
  }

  // 3. roster
  let roster = null
  const rosterFile = ['roster.csv', 'roster.xlsx', 'roster.txt'].map(n => join(root, n)).find(existsSync)
  if (rosterFile) {
    summary.detected.push(basename(rosterFile))
    try {
      const extracted = extractRosterFromInput(rosterFile)
      roster = extracted.entries
      if (extracted.strippedSensitiveCols.length > 0) {
        warnings.push(`${basename(rosterFile)} 含敏感列（${extracted.strippedSensitiveCols.join('、')}），建议用 build 命令清洗剥离`)
      }
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err))
    }
  } else if (Array.isArray(eventMeta?.roster)) {
    roster = eventMeta.roster.map(item => (typeof item === 'string' ? { name: item } : item))
  }

  if (roster) {
    summary.rosterCount = roster.length
    if (roster.length === 0) errors.push('抽奖名单不能为空')
    const seenNames = new Set()
    const empCounts = new Map()
    for (const e of roster) {
      if (seenNames.has(e.name)) summary.duplicateNames++
      else seenNames.add(e.name)
      if (e.employeeId) empCounts.set(e.employeeId, (empCounts.get(e.employeeId) ?? 0) + 1)
    }
    summary.duplicateEmployeeIds = [...empCounts].filter(([, c]) => c > 1).map(([id, count]) => ({ id, count }))
    if (summary.duplicateEmployeeIds.length > 0) {
      warnings.push(`存在重复工号：${summary.duplicateEmployeeIds.map(d => `${d.id}(${d.count})`).join('、')}`)
    }
    if (summary.duplicateNames > 0 && !roster.some(e => e.employeeId)) {
      warnings.push(`存在 ${summary.duplicateNames} 处重名且未填写工号，建议补充工号以区分同名参与者`)
    }
    if (roster.length > 1000) {
      warnings.push(`名单共 ${roster.length} 人（超过 1000 人），建议在现场设备用独立彩排提前验收流畅度`)
    }
    const remoteAvatars = roster.filter(e => typeof e.avatar === 'string' && /^https?:\/\//i.test(e.avatar)).length
    if (remoteAvatars > 0) {
      warnings.push(`有 ${remoteAvatars} 条外链头像（http/https），现场断网可能裂图；建议用 --download-avatars 下载到 avatars/`)
    }
  }

  if (prizes && roster && summary.totalPrizeSlots > roster.length) {
    errors.push(`奖品总数（${summary.totalPrizeSlots}）超过名单人数（${roster.length}）`)
  }

  // 4. prizes/ & avatars/
  const prizeImages = listImagesInDir(join(root, 'prizes'))
  if (prizeImages.length > 0) {
    summary.detected.push(`prizes/ (${prizeImages.length} 张)`)
    if (prizes) {
      const stemSet = new Set(prizeImages.map(i => i.stem.toLowerCase()))
      const fileSet = new Set(prizeImages.map(i => i.name.toLowerCase()))
      summary.prizeImagesMatched = prizes.filter(p => (
        (p.img && fileSet.has(basename(p.img).toLowerCase())) || stemSet.has(p.name.trim().toLowerCase())
      )).length
    }
  }

  const avatarImages = listImagesInDir(join(root, 'avatars'))
  if (avatarImages.length > 0) {
    summary.detected.push(`avatars/ (${avatarImages.length} 张)`)
    if (roster) {
      const nameCounts = new Map()
      for (const e of roster) nameCounts.set(e.name, (nameCounts.get(e.name) ?? 0) + 1)
      const stemSet = new Set(avatarImages.map(i => i.stem.toLowerCase()))
      const fileSet = new Set(avatarImages.map(i => i.name.toLowerCase()))
      const ambiguous = new Set()
      let matched = 0
      for (const e of roster) {
        if (e.avatar && !REMOTE_OR_REF_RX.test(e.avatar)) {
          if (fileSet.has(basename(e.avatar).toLowerCase())) matched++
          else warnings.push(`头像引用文件不存在：${e.name} -> ${e.avatar}`)
        } else if (e.employeeId && stemSet.has(e.employeeId.toLowerCase())) {
          matched++
        } else if (stemSet.has(e.name.toLowerCase())) {
          if ((nameCounts.get(e.name) ?? 0) > 1) ambiguous.add(e.name)
          else matched++
        }
      }
      summary.avatarImagesMatched = matched
      if (ambiguous.size > 0) {
        warnings.push(`重名参与者「${[...ambiguous].join('、')}」不能按姓名匹配头像，请改用工号命名`)
      }
    }
  }

  // 5. bgm
  const rootBgm = readdirSync(root).find(n => /^bgm\./i.test(n) && AUDIO_EXTS.has(extname(n).toLowerCase()))
  if (rootBgm) summary.detected.push(rootBgm)

  if (summary.detected.length === 0) {
    errors.push('目录内未发现任何可导入文件（event.json / prizes.csv / roster.csv / prizes/ / avatars/ / bgm.*）')
  }

  return { ok: errors.length === 0, errors, warnings, summary }
}

export async function buildEventFolder(opts) {
  if (!opts.out) throw new Error('缺少必需参数 --out <目录>')
  const outDir = resolve(opts.out)
  mkdirSync(outDir, { recursive: true })

  const report = {
    outDir,
    merge: Boolean(opts.merge),
    written: [],
    strippedSensitiveCols: [],
    dedupedCount: 0,
    avatarsMatched: 0,
    avatarsDownloaded: 0,
    avatarsDownloadFailed: [],
    avatarsUnmatched: [],
    avatarsAmbiguous: [],
    prizesImagesMatched: 0,
    prizesImagesUnmatched: [],
  }

  // 1. 增量或全量更新 event.json
  const metaPatch = {}
  if (opts.title) metaPatch.headerTitle = opts.title
  if (opts.theme) {
    if (!VALID_THEMES.has(opts.theme)) throw new Error(`无效 --theme：${opts.theme}`)
    metaPatch.theme = opts.theme
  }
  if (opts.musicPreset !== undefined) {
    if (!VALID_MUSIC_PRESETS.has(opts.musicPreset)) throw new Error(`无效 --music-preset：${opts.musicPreset}（可选：${[...VALID_MUSIC_PRESETS].join(' / ')}）`)
    metaPatch.musicPreset = opts.musicPreset
  }
  if (opts.avatarStyle) {
    if (!VALID_AVATAR_STYLES.has(opts.avatarStyle)) throw new Error(`无效 --avatar-style：${opts.avatarStyle}`)
    metaPatch.avatarStyle = opts.avatarStyle
  }
  if (opts.avatarAutoDowngrade !== undefined) metaPatch.avatarAutoDowngrade = opts.avatarAutoDowngrade
  if (opts.sound !== undefined) metaPatch.sound = opts.sound
  if (opts.countdown !== undefined) metaPatch.countdown = opts.countdown
  if (opts.clearCustomMusic) metaPatch.clearCustomMusic = true
  const appearance = {}
  if (opts.scene !== undefined) {
    if (!VALID_SCENES.has(opts.scene)) throw new Error(`无效 --scene：${opts.scene}`)
    appearance.sceneId = opts.scene
  }
  if (opts.sceneByPrize !== undefined) {
    const reason = prizeSceneError(opts.sceneByPrize)
    if (reason) throw new Error(`--scene-by-prize ${reason}`)
    appearance.sceneByPrize = opts.sceneByPrize
  }
  if (opts.layout) {
    if (!VALID_LAYOUTS.has(opts.layout)) throw new Error(`无效 --layout：${opts.layout}`)
    appearance.idleLayout = opts.layout
  }
  if (Object.keys(appearance).length) metaPatch.appearance = appearance

  if (Object.keys(metaPatch).length > 0) {
    const eventPath = join(outDir, 'event.json')
    let existing = {}
    if (opts.merge && existsSync(eventPath)) {
      existing = JSON.parse(decodeBuffer(readFileSync(eventPath)))
    }
    const merged = {
      ...existing,
      ...metaPatch,
      ...(metaPatch.appearance ? { appearance: { ...existing.appearance, ...metaPatch.appearance } } : {}),
    }
    writeFileSync(eventPath, `${JSON.stringify(merged, null, 2)}\n`, 'utf8')
    report.written.push('event.json')
  }

  // 2. 处理奖项表 + 奖品图
  let prizes = null
  if (opts.prizes) {
    prizes = extractPrizesFromInput(resolve(opts.prizes))
  }
  if (opts.prizesDir) {
    if (prizes) {
      const m = matchAndCopyPrizeImages(prizes, resolve(opts.prizesDir), join(outDir, 'prizes'))
      report.prizesImagesMatched = m.matched
      report.prizesImagesUnmatched = m.unmatched
      if (m.matched > 0) report.written.push(`prizes/ (${m.matched} 张)`)
    } else {
      const imgs = listImagesInDir(resolve(opts.prizesDir))
      if (imgs.length > 0) {
        mkdirSync(join(outDir, 'prizes'), { recursive: true })
        for (const img of imgs) copyFileSync(img.full, join(outDir, 'prizes', img.name))
        report.prizesImagesMatched = imgs.length
        report.written.push(`prizes/ (${imgs.length} 张)`)
      }
    }
  }
  if (prizes) {
    writePrizesCsv(join(outDir, 'prizes.csv'), prizes)
    report.written.push(`prizes.csv (${prizes.length} 个奖项)`)
  }

  // 3. 处理名单 + 本地头像配对 / 外链头像下载
  let entries = null
  if (opts.roster) {
    const res = extractRosterFromInput(resolve(opts.roster), {
      nameCol: opts.nameCol,
      idCol: opts.idCol,
      deptCol: opts.deptCol,
      avatarCol: opts.avatarCol,
      dedupe: opts.dedupe,
      stripListPrefix: opts.stripListPrefix,
    })
    entries = res.entries
    report.strippedSensitiveCols = res.strippedSensitiveCols
    report.dedupedCount = res.dedupedCount
  }

  if (opts.avatarsDir) {
    if (entries) {
      const m = matchAndCopyAvatars(entries, resolve(opts.avatarsDir), join(outDir, 'avatars'))
      report.avatarsMatched = m.matched
      report.avatarsUnmatched = m.unmatched
      report.avatarsAmbiguous = m.skippedAmbiguous
      if (m.matched > 0) report.written.push(`avatars/ (${m.matched} 张)`)
    } else {
      const imgs = listImagesInDir(resolve(opts.avatarsDir))
      if (imgs.length > 0) {
        mkdirSync(join(outDir, 'avatars'), { recursive: true })
        for (const img of imgs) copyFileSync(img.full, join(outDir, 'avatars', img.name))
        report.avatarsMatched = imgs.length
        report.written.push(`avatars/ (${imgs.length} 张)`)
      }
    }
  }

  if (entries && opts.downloadAvatars) {
    const dl = await downloadRemoteAvatars(entries, join(outDir, 'avatars'))
    report.avatarsDownloaded = dl.downloaded
    report.avatarsDownloadFailed = dl.failed
    if (dl.downloaded > 0) report.written.push(`avatars/ (已下载 ${dl.downloaded} 张离线头像)`)
  }

  if (entries) {
    writeRosterCsv(join(outDir, 'roster.csv'), entries)
    report.written.push(`roster.csv (${entries.length} 人)`)
  }

  // 4. 背景音乐
  if (opts.bgm) {
    const src = resolve(opts.bgm)
    const ext = extname(src).toLowerCase()
    if (!AUDIO_EXTS.has(ext)) throw new Error(`不支持的音频格式：${ext}（支持 ${[...AUDIO_EXTS].join(' / ')}）`)
    copyFileSync(src, join(outDir, `bgm${ext}`))
    report.written.push(`bgm${ext}`)
  }

  const validation = validateEventFolder(outDir)
  return { report, validation }
}

// ---------------------------------------------------------------------------
// 飞书直连：封装 lark-cli 拉取群成员 / 多维表格 Base / 电子表格 Sheets
// ---------------------------------------------------------------------------
function runLarkCli(args) {
  const res = spawnSync('lark-cli', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  if (res.error) {
    if (res.error.code === 'ENOENT') {
      throw new Error('未检测到 lark-cli，请先安装配置飞书 CLI 或使用飞书导出表配合 build 命令')
    }
    throw res.error
  }
  const stdout = (res.stdout || '').trim()
  let parsed = null
  if (stdout) {
    try { parsed = JSON.parse(stdout) } catch { /* 非 JSON 输出 */ }
  }
  if (res.status !== 0 || parsed?.ok === false) {
    const msg = parsed?.error?.message || res.stderr?.trim() || stdout || `lark-cli 退出码 ${res.status}`
    throw new Error(`lark-cli ${args.slice(0, 2).join(' ')} 失败：${msg}`)
  }
  return parsed ?? stdout
}

function chunkArray(arr, size) {
  const out = []
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size))
  return out
}

async function runFeishuImport(opts) {
  if (!opts.out) throw new Error('缺少必需参数 --out <目录>')
  const outDir = resolve(opts.out)
  mkdirSync(outDir, { recursive: true })

  // 先核对 lark-cli 可用性
  const auth = runLarkCli(['auth', 'status'])
  const botReady = Boolean(auth?.identities?.bot?.available)
  let entries = []
  let sourceDesc = ''
  const feishuHints = []

  if (opts.chatId || opts.chatQuery) {
    let chatId = opts.chatId
    if (!chatId) {
      const searchRes = runLarkCli(['im', '+chat-search', '--query', opts.chatQuery, '--json', '--as', 'user'])
      const chats = searchRes?.data?.chats ?? searchRes?.data?.items ?? []
      if (chats.length === 0) throw new Error(`未找到匹配「${opts.chatQuery}」的飞书群聊`)
      if (chats.length > 1) {
        const list = chats.slice(0, 8).map(c => `${c.name} (${c.chat_id})`).join('\n  ')
        throw new Error(`匹配到多个群聊，请用 --chat-id 精确指定：\n  ${list}`)
      }
      chatId = chats[0].chat_id
    }
    sourceDesc = `飞书群 ${chatId}`
    const membersRes = runLarkCli([
      'im', '+chat-members-list',
      '--chat-id', chatId,
      '--member-types', 'user',
      '--page-all',
      '--json',
      '--as', 'user',
    ])
    const rawUsers = membersRes?.data?.users ?? []
    if (rawUsers.length === 0) throw new Error(`群 ${chatId} 未拉取到任何真人成员`)
    if (Array.isArray(membersRes?.data?.truncations) && membersRes.data.truncations.length > 0) {
      feishuHints.push('该群受企业安全策略限制返回了截断名单，完整全员名单请改从飞书多维表格或花名册导出')
    }

    const openIds = rawUsers.map(u => u.member_id || u.open_id).filter(Boolean)
    const deptByOpenId = new Map()
    const profileByOpenId = new Map()

    // 1) 批量用 user 身份查部门与 localized_name（每批 <= 100）
    for (const batch of chunkArray(openIds, 100)) {
      try {
        const res = runLarkCli(['contact', '+search-user', '--user-ids', batch.join(','), '--json', '--as', 'user'])
        for (const u of res?.data?.users ?? []) {
          if (u.open_id) {
            deptByOpenId.set(u.open_id, {
              name: u.localized_name || '',
              department: u.department || '',
            })
          }
        }
      } catch {
        // 无 search-user 权限时保留群成员基础姓名
      }
    }

    // 2) 批量拉高清 avatar_240 + 中文真名 + employee_no（优先 --as user 覆盖用户可见全员，缺 scope 时退回 --as bot）
    if (!opts.skipAvatars) {
      const fetchBatchWith = identity => {
        let missingScope = false
        for (const batch of chunkArray(openIds, 50)) {
          try {
            const res = runLarkCli([
              'api', 'GET', '/open-apis/contact/v3/users/batch',
              '--params', JSON.stringify({ user_id_type: 'open_id', user_ids: batch }),
              '--as', identity,
            ])
            for (const u of res?.data?.items ?? []) {
              if (u.open_id && !profileByOpenId.has(u.open_id)) {
                profileByOpenId.set(u.open_id, {
                  name: u.name || u.en_name || '',
                  employeeId: u.employee_no || '',
                  avatar: u.avatar?.avatar_240 || u.avatar?.avatar_640 || u.avatar?.avatar_72 || '',
                })
              }
            }
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err)
            if (msg.includes('contact:contact.base:readonly') || msg.includes('scope')) missingScope = true
            break
          }
        }
        return { missingScope }
      }

      const userBatch = fetchBatchWith('user')
      if (profileByOpenId.size < openIds.length && botReady) {
        fetchBatchWith('bot')
      }
      if (profileByOpenId.size < openIds.length) {
        const scopeHint = userBatch.missingScope
          ? '；如需拉取全员飞书头像，可先运行 `lark-cli auth login --scope contact:contact.base:readonly` 后重试'
          : ''
        feishuHints.push(`已获取 ${profileByOpenId.size} / ${openIds.length} 位成员头像（其余成员将自动使用内置生成头像）${scopeHint}`)
      }
    }

    entries = rawUsers
      .map(u => {
        const oid = u.member_id || u.open_id
        const prof = profileByOpenId.get(oid)
        const deptInfo = deptByOpenId.get(oid)
        const name = (prof?.name || u.name || deptInfo?.name || '').trim()
        if (!name) return null
        const entry = { name }
        if (prof?.employeeId) entry.employeeId = prof.employeeId
        if (deptInfo?.department) entry.department = deptInfo.department
        if (prof?.avatar) entry.avatar = prof.avatar
        return entry
      })
      .filter(Boolean)
  } else if (opts.baseUrl || opts.baseToken) {
    let baseToken = opts.baseToken
    let tableId = opts.table
    if (opts.baseUrl) {
      const resolved = runLarkCli(['base', '+url-resolve', '--url', opts.baseUrl, '--as', 'user'])
      baseToken = baseToken || resolved?.data?.base_token || resolved?.data?.app_token || resolved?.base_token
      tableId = tableId || resolved?.data?.table_id || resolved?.table_id
    }
    if (!baseToken) throw new Error('未能解析出飞书多维表格 base_token')
    if (!tableId) {
      const tables = runLarkCli(['base', '+table-list', '--base-token', baseToken, '--as', 'user'])
      const list = tables?.data?.tables ?? tables?.data?.items ?? []
      if (list.length === 0) throw new Error('该多维表格中没有任何数据表')
      tableId = list[0].table_id || list[0].id
    }
    sourceDesc = `飞书多维表格 ${baseToken}/${tableId}`
    const tmpNdjson = join(outDir, '.tmp-feishu-base.ndjson')
    try {
      runLarkCli([
        'base', '+record-list',
        '--base-token', baseToken,
        '--table-id', tableId,
        '--format', 'ndjson',
        '--output', tmpNdjson,
        '--overwrite',
        '--as', 'user',
      ])
      const extracted = extractRosterFromInput(tmpNdjson, {
        nameCol: opts.nameCol,
        idCol: opts.idCol,
        deptCol: opts.deptCol,
        avatarCol: opts.avatarCol,
        dedupe: opts.dedupe,
      })
      entries = extracted.entries
    } finally {
      rmSync(tmpNdjson, { force: true })
      rmSync(tmpNdjson.replace(/\.ndjson$/, '.manifest.json'), { force: true })
    }
  } else if (opts.sheetUrl || opts.spreadsheetToken) {
    const locArgs = opts.sheetUrl
      ? ['--url', opts.sheetUrl]
      : ['--spreadsheet-token', opts.spreadsheetToken]
    let sheetId = opts.sheetId
    const sheetName = opts.sheetName
    if (!sheetId && !sheetName) {
      const info = runLarkCli(['sheets', '+workbook-info', ...locArgs, '--json', '--as', 'user'])
      const visible = (info?.data?.sheets ?? []).filter(s => !s.is_hidden && (!s.resource_type || s.resource_type === 'sheet'))
      if (visible.length === 0) throw new Error('电子表格中未找到可见子表')
      if (visible.length > 1) {
        const names = visible.map(s => `${s.title} (${s.sheet_id})`).join('、')
        throw new Error(`工作簿有多个可见子表，请用 --sheet-name 或 --sheet-id 指定：${names}`)
      }
      sheetId = visible[0].sheet_id
    }
    sourceDesc = `飞书电子表格 ${opts.sheetUrl || opts.spreadsheetToken}`
    const sheetArgs = sheetName ? ['--sheet-name', sheetName] : ['--sheet-id', sheetId]
    const tmpJson = join(outDir, '.tmp-feishu-sheet.json')
    try {
      runLarkCli([
        'sheets', '+csv-get',
        ...locArgs,
        ...sheetArgs,
        '--include-row-prefix=false',
        '--output-path', tmpJson,
        '--as', 'user',
      ])
      const extracted = extractRosterFromInput(tmpJson, {
        nameCol: opts.nameCol,
        idCol: opts.idCol,
        deptCol: opts.deptCol,
        avatarCol: opts.avatarCol,
        dedupe: opts.dedupe,
      })
      entries = extracted.entries
    } finally {
      rmSync(tmpJson, { force: true })
    }
  } else {
    throw new Error('feishu 子命令需要指定数据源：--chat-id / --chat-query / --base-url / --base-token / --sheet-url / --spreadsheet-token')
  }

  let avatarsDownloaded = 0
  let avatarsDownloadFailed = []
  if (opts.downloadAvatars) {
    const dl = await downloadRemoteAvatars(entries, join(outDir, 'avatars'))
    avatarsDownloaded = dl.downloaded
    avatarsDownloadFailed = dl.failed
  }

  writeRosterCsv(join(outDir, 'roster.csv'), entries)

  // 可选顺带写入活动元信息与奖项/音乐
  if (opts.title || opts.theme || opts.scene !== undefined || opts.sceneByPrize !== undefined || opts.layout ||
      opts.musicPreset !== undefined || opts.clearCustomMusic || opts.avatarStyle || opts.prizes || opts.prizesDir || opts.bgm) {
    await buildEventFolder({ ...opts, roster: undefined, merge: true })
  }

  const validation = validateEventFolder(outDir)
  return {
    source: sourceDesc,
    outDir,
    rosterCount: entries.length,
    avatarsDownloaded,
    avatarsDownloadFailed,
    hints: feishuHints,
    validation,
  }
}

// ---------------------------------------------------------------------------
// CLI 参数解析与入口
// ---------------------------------------------------------------------------
function parseArgs(argv) {
  const positionals = []
  const flags = {}
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]
    if (!token.startsWith('--')) {
      positionals.push(token)
      continue
    }
    const eq = token.indexOf('=')
    if (eq !== -1) {
      flags[token.slice(2, eq)] = token.slice(eq + 1)
      continue
    }
    const key = token.slice(2)
    const next = argv[i + 1]
    if (next !== undefined && !next.startsWith('--')) {
      flags[key] = next
      i++
    } else {
      flags[key] = true
    }
  }
  return { positionals, flags }
}

function parseBoolFlag(val) {
  if (val === undefined) return undefined
  if (val === true || val === 'true' || val === '1' || val === 'on') return true
  if (val === false || val === 'false' || val === '0' || val === 'off') return false
  throw new Error(`布尔参数值无效：${val}`)
}

function parsePrizeSceneFlag(value) {
  if (value === undefined) return undefined
  try {
    return JSON.parse(value)
  } catch {
    throw new Error('--scene-by-prize 需要 JSON 对象，如 \'{"特等奖":"fireworks"}\'')
  }
}

function printHelp() {
  console.log(`lottery-pack - lottery-3d 活动文件夹生成、清洗、飞书直连与校验工具（Node.js 18.20+ 零依赖）

用法：
  node lottery-pack.mjs init <outDir> [--preset minimal|standard|full] [--title <标题>] [--overwrite]
  node lottery-pack.mjs build --out <outDir> [选项]
  node lottery-pack.mjs feishu --out <outDir> [数据源] [选项]
  node lottery-pack.mjs validate <dir> [--json]

build 常用选项：
  --out <dir>                 目标活动文件夹（必填）
  --merge                     增量模式：仅覆盖本次指定的文件/字段，保留目录内已有其他文件
  --roster <file>             输入名单（.csv/.tsv/.txt/.xlsx/.ndjson/.json）
  --prizes <file>             输入奖项表（.csv/.xlsx/.ndjson/.json）
  --avatars-dir <dir>         本地头像目录（自动按工号/唯一姓名匹配并复制到 avatars/）
  --prizes-dir <dir>          本地奖品图目录（按奖项名匹配并复制到 prizes/）
  --download-avatars          将名单中的 http(s) 头像链接下载到 avatars/ 实现离线展示
  --bgm <file>                背景音乐文件（mp3/wav/ogg/m4a/aac/flac）
  --title <text>              活动标题
  --theme <id>                主题配色（paper | slate | crimson | obsidian | cyan | festive | violet | emerald | classic | amber | synthwave | matrix）
  --scene <id>                默认舞台（${[...VALID_SCENES].join(' | ')}）
  --scene-by-prize <json>     按奖项替换舞台设置，如 '{"特等奖":"fireworks"}'，用 '{}' 清空
  --layout <id>               经典和星光名片默认形态（sphere | helix | grid | table）
  --music-preset <id>         内置配乐（${[...VALID_MUSIC_PRESETS].join(' | ')}）
                              auto 跟随舞台，其他 ID 固定曲目，增量导入时省略保留原选择
  --clear-custom-music        未提供新音频文件时清除已上传的音乐，恢复内置配乐
  --avatar-style <id>         默认生成头像风格（letter-rich | fun-emoji | letter | bottts）
  --dedupe                    按工号（或姓名+部门）保序去重
  --strip-list-prefix         清理无表头接龙文本前的序号（如 "1. 张三"）
  --name-col / --id-col / --dept-col / --avatar-col  显式指定输入表列名
  --json                      以 JSON 格式输出结果报告

feishu 数据源（任选其一）：
  --chat-id <oc_xxx> | --chat-query <群名>     拉取飞书群成员（自动排除机器人并补全部门与高清头像）
  --base-url <url>   | --base-token <token>    拉取飞书多维表格（可选 --table <id或表名>）
  --sheet-url <url>  | --spreadsheet-token <t> 拉取飞书电子表格（可选 --sheet-name / --sheet-id）`)
}

async function main() {
  const { positionals, flags } = parseArgs(process.argv.slice(2))
  const cmd = positionals[0]
  if (!cmd || cmd === 'help' || flags.help) {
    printHelp()
    return
  }

  const asJson = Boolean(flags.json)

  if (cmd === 'init') {
    const outDir = positionals[1] || flags.out
    if (!outDir) throw new Error('用法：lottery-pack.mjs init <outDir>')
    const result = initEventFolder(outDir, {
      preset: typeof flags.preset === 'string' ? flags.preset : 'standard',
      title: typeof flags.title === 'string' ? flags.title : '2026 年度盛典抽奖',
      overwrite: Boolean(flags.overwrite),
    })
    if (asJson) console.log(JSON.stringify(result, null, 2))
    else {
      console.log(`已创建活动文件夹模板：${result.outDir}`)
      console.log(`包含文件：${result.createdFiles.join('、')}`)
    }
    return
  }

  if (cmd === 'validate') {
    const dir = positionals[1] || flags.dir || '.'
    const res = validateEventFolder(dir)
    if (asJson) {
      console.log(JSON.stringify(res, null, 2))
    } else {
      console.log(`目录：${res.summary.dir}`)
      console.log(`检测到：${res.summary.detected.join('、') || '无'}`)
      if (res.summary.rosterCount > 0) {
        console.log(`名单：${res.summary.rosterCount} 人（重名 ${res.summary.duplicateNames} 处，已配对头像 ${res.summary.avatarImagesMatched} 张）`)
      }
      if (res.summary.prizeCount > 0) {
        console.log(`奖项：${res.summary.prizeCount} 个，共 ${res.summary.totalPrizeSlots} 份（已配对奖品图 ${res.summary.prizeImagesMatched} 张）`)
      }
      console.log(`目录体积：约 ${(res.summary.totalBytes / 1024).toFixed(1)} KB`)
      if (res.warnings.length > 0) {
        console.log('\n提醒：')
        for (const w of res.warnings) console.log(`  - ${w}`)
      }
      if (res.errors.length > 0) {
        console.log('\n错误（需修正后再导入）：')
        for (const e of res.errors) console.log(`  - ${e}`)
      } else {
        console.log('\n校验通过，可直接将该文件夹拖入 lottery-3d「配置 -> 活动文件夹批量导入」。')
      }
    }
    if (!res.ok) process.exitCode = 1
    return
  }

  const sharedOpts = {
    out: flags.out || positionals[1],
    merge: Boolean(flags.merge),
    roster: flags.roster,
    prizes: flags.prizes,
    avatarsDir: flags['avatars-dir'],
    prizesDir: flags['prizes-dir'],
    bgm: flags.bgm,
    title: flags.title,
    theme: flags.theme,
    scene: flags.scene,
    sceneByPrize: parsePrizeSceneFlag(flags['scene-by-prize']),
    layout: flags.layout,
    musicPreset: flags['music-preset'],
    avatarStyle: flags['avatar-style'],
    avatarAutoDowngrade: parseBoolFlag(flags['avatar-auto-downgrade']),
    sound: parseBoolFlag(flags.sound),
    countdown: parseBoolFlag(flags.countdown),
    clearCustomMusic: Boolean(flags['clear-custom-music']),
    downloadAvatars: Boolean(flags['download-avatars']),
    dedupe: Boolean(flags.dedupe),
    stripListPrefix: Boolean(flags['strip-list-prefix']),
    nameCol: flags['name-col'],
    idCol: flags['id-col'],
    deptCol: flags['dept-col'],
    avatarCol: flags['avatar-col'],
  }

  if (cmd === 'build') {
    const result = await buildEventFolder(sharedOpts)
    if (asJson) console.log(JSON.stringify(result, null, 2))
    else {
      console.log(`已生成活动文件夹：${result.report.outDir}`)
      console.log(`写入内容：${result.report.written.join('、') || '无变更'}`)
      if (result.report.strippedSensitiveCols.length > 0) {
        console.log(`已自动剥离敏感列：${result.report.strippedSensitiveCols.join('、')}`)
      }
      if (result.report.dedupedCount > 0) {
        console.log(`已保序去重：${result.report.dedupedCount} 条`)
      }
      if (result.report.avatarsAmbiguous.length > 0) {
        console.log(`重名跳过按姓名匹配头像：${result.report.avatarsAmbiguous.join('、')}（请改用工号命名）`)
      }
      if (result.validation.warnings.length > 0) {
        console.log('提醒：')
        for (const w of result.validation.warnings) console.log(`  - ${w}`)
      }
      if (!result.validation.ok) {
        console.log('校验未通过：')
        for (const e of result.validation.errors) console.log(`  - ${e}`)
        process.exitCode = 1
      }
    }
    return
  }

  if (cmd === 'feishu') {
    const result = await runFeishuImport({
      ...sharedOpts,
      chatId: flags['chat-id'],
      chatQuery: flags['chat-query'],
      baseUrl: flags['base-url'],
      baseToken: flags['base-token'],
      table: flags.table,
      sheetUrl: flags['sheet-url'],
      spreadsheetToken: flags['spreadsheet-token'],
      sheetId: flags['sheet-id'],
      sheetName: flags['sheet-name'],
      skipAvatars: Boolean(flags['skip-avatars']),
    })
    if (asJson) console.log(JSON.stringify(result, null, 2))
    else {
      console.log(`已从 ${result.source} 拉取 ${result.rosterCount} 人写入：${result.outDir}`)
      if (result.avatarsDownloaded > 0) {
        console.log(`已离线下载头像：${result.avatarsDownloaded} 张`)
      }
      if (result.avatarsDownloadFailed.length > 0) {
        console.log(`头像下载失败 ${result.avatarsDownloadFailed.length} 张，将自动退回内置生成头像`)
      }
      if (result.hints.length > 0) {
        for (const h of result.hints) console.log(`提示：${h}`)
      }
      if (!result.validation.ok) {
        for (const e of result.validation.errors) console.error(`错误：${e}`)
        process.exitCode = 1
      }
    }
    return
  }

  throw new Error(`未知子命令：${cmd}（可选：init | build | feishu | validate）`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(err => {
    console.error(err instanceof Error ? err.message : String(err))
    process.exit(1)
  })
}
