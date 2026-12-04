#!/usr/bin/env node
// 将 skills/lottery-3d-import/ 打包为兼容 WorkBuddy / OpenClaw 的本地导入 .zip 技能包（零第三方依赖）。
// 关键约束：ZIP 根目录必须直接包含 SKILL.md（严禁外层双层同名文件夹嵌套），并自动排除测试文件与系统垃圾文件。

import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, posix, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { deflateRawSync } from 'node:zlib'

const IGNORED_NAMES = new Set(['.ds_store', 'thumbs.db', 'desktop.ini'])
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

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}

function shouldSkip(name) {
  const lower = name.toLowerCase()
  return name.startsWith('.') || IGNORED_NAMES.has(lower) || /\.test\.(?:m?js|ts|tsx)$/i.test(name)
}

export function collectSkillEntries(skillDir) {
  const root = resolve(skillDir)
  const skillMdPath = resolve(root, 'SKILL.md')
  if (!existsSync(skillMdPath)) {
    throw new Error(`技能目录缺少 SKILL.md：${root}`)
  }
  const skillMd = readFileSync(skillMdPath, 'utf8')
  if (!/^---\r?\n[\s\S]*?\bname:\s*\S+[\s\S]*?\bdescription:\s*\S+[\s\S]*?\r?\n---/.test(skillMd)) {
    throw new Error('SKILL.md 缺少包含 name 与 description 的 YAML frontmatter')
  }

  const entries = []
  const walk = (absDir, relPrefix) => {
    const names = readdirSync(absDir).sort((a, b) => a.localeCompare(b))
    for (const name of names) {
      if (shouldSkip(name)) continue
      const full = resolve(absDir, name)
      const rel = relPrefix ? posix.join(relPrefix, name) : name
      const st = statSync(full)
      if (st.isDirectory()) {
        walk(full, rel)
      } else if (st.isFile()) {
        entries.push({ path: rel, data: readFileSync(full) })
      }
    }
  }
  walk(root, '')
  return entries
}

export function buildSkillZipBuffer(entries) {
  const localParts = []
  const centralParts = []
  let offset = 0

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.path, 'utf8')
    const rawBuf = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data)
    const compressed = deflateRawSync(rawBuf)
    const useDeflate = compressed.length < rawBuf.length
    const body = useDeflate ? compressed : rawBuf
    const method = useDeflate ? 8 : 0
    const crc = crc32(rawBuf)
    const utf8Flag = 0x0800

    const local = Buffer.alloc(30 + nameBuf.length + body.length)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(utf8Flag, 6)
    local.writeUInt16LE(method, 8)
    local.writeUInt32LE(crc, 14)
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
    central.writeUInt16LE(utf8Flag, 8)
    central.writeUInt16LE(method, 10)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(body.length, 20)
    central.writeUInt32LE(rawBuf.length, 24)
    central.writeUInt16LE(nameBuf.length, 28)
    central.writeUInt32LE(offset, 42)
    nameBuf.copy(central, 46)
    centralParts.push(central)

    offset += local.length
  }

  const cdSize = centralParts.reduce((sum, b) => sum + b.length, 0)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(cdSize, 12)
  eocd.writeUInt32LE(offset, 16)

  return Buffer.concat([...localParts, ...centralParts, eocd])
}

export function packSkill({
  skillDir = 'skills/lottery-3d-import',
  outFile = 'dist/lottery-3d-import-skill.zip',
} = {}) {
  const entries = collectSkillEntries(skillDir)
  const zipBuf = buildSkillZipBuffer(entries)
  const outPath = resolve(outFile)
  mkdirSync(dirname(outPath), { recursive: true })
  writeFileSync(outPath, zipBuf)
  return {
    outPath,
    bytes: zipBuf.length,
    files: entries.map(e => e.path),
  }
}

function main() {
  const args = process.argv.slice(2)
  let skillDir = 'skills/lottery-3d-import'
  let outFile = 'dist/lottery-3d-import-skill.zip'
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--dir' && args[i + 1]) skillDir = args[++i]
    else if (args[i] === '--out' && args[i + 1]) outFile = args[++i]
  }
  const result = packSkill({ skillDir, outFile })
  console.log(`已生成 WorkBuddy 兼容技能包：${result.outPath}（${(result.bytes / 1024).toFixed(1)} KB）`)
  console.log(`根目录条目（无双层嵌套）：${result.files.join('、')}`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
}
