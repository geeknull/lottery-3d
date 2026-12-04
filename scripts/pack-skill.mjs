#!/usr/bin/env node
// 将 skills/lottery-3d-import/ 打包为兼容 WorkBuddy / OpenClaw / Claude Code 的标准 .zip 技能包，
// 并同时生成面向 AI Agent 的自动安装说明 install-skill.md（纯 Node.js，零第三方依赖）。
// 关键约束：ZIP 根目录直接包含 SKILL.md（无外层双层同名文件夹嵌套），自动排除测试文件与系统垃圾文件。

import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, posix, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { deflateRawSync } from 'node:zlib'

export const SKILL_NAME = 'lottery-3d-import'
export const SKILL_ZIP_FILENAME = 'lottery-3d-import-skill.zip'
export const SKILL_INSTALL_DOC_FILENAME = 'install-skill.md'
export const DEFAULT_PUBLIC_ORIGIN = 'https://lottery.geeknull.cn'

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

// 生成面向 AI Agent（WorkBuddy / Claude Code / Codex / Cursor）的自包含自动下载与跨平台安装说明。
export function buildInstallSkillMarkdown({ publicBaseUrl = DEFAULT_PUBLIC_ORIGIN } = {}) {
  const base = publicBaseUrl.replace(/\/+$/, '')
  const zipUrl = `${base}/${SKILL_ZIP_FILENAME}`
  return `# 安装 lottery-3d 数据导入 Skill（${SKILL_NAME}）

本说明面向 AI Agent（WorkBuddy、Claude Code、Codex、Cursor、Antigravity 等）：按以下步骤自动下载、安装并立即启动技能，无需让用户手动查找系统目录。

## 技能压缩包直链（三地镜像，优先同源或国内推荐地址）

- 国内推荐（阿里云 ESA）：${zipUrl}
- 国际线路（Cloudflare）：https://lottery.geeknull.com/${SKILL_ZIP_FILENAME}
- 官方源站（GitHub Pages）：https://geeknull.github.io/lottery-3d/${SKILL_ZIP_FILENAME}

> 压缩包根目录直接包含 \`SKILL.md\`、\`scripts/lottery-pack.mjs\` 与 \`references/*.md\`（无多余外层文件夹嵌套）。

## 自动安装步骤（跨 macOS / Windows / Linux）

### 方式一：通过 \`npx skills\` 安装（适合支持 GitHub 访问的环境）

\`\`\`bash
npx skills add geeknull/lottery-3d --skill ${SKILL_NAME}
\`\`\`

### 方式二：直接下载压缩包并跨平台解压（适合国内网络或无 git/unzip 环境）

1. 先按当前运行的 AI 客户端选择安装目标目录（均基于 \`os.homedir()\` 自动适配 Windows 与 macOS）：
   - **WorkBuddy**：\`<HOME>/.workbuddy/skills/${SKILL_NAME}\`
   - **Claude Code**：\`<HOME>/.claude/skills/${SKILL_NAME}\`
   - **Codex / Cursor / Antigravity / 通用 Agent**：\`<HOME>/.agents/skills/${SKILL_NAME}\`
   - 如无法确认客户端，优先写入当前客户端实际扫描的技能目录；若两者都存在可按当前客户端为主目录。

2. 运行下方零依赖 Node.js（18.20+）命令自动下载并安全解压（将 \`TARGET_DIR\` 替换为对应目录名，如 \`.workbuddy\`、\`.claude\` 或 \`.agents\`）：

\`\`\`bash
node -e '
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const zlib = require("node:zlib");

const zipUrl = process.env.SKILL_ZIP_URL || "${zipUrl}";
const clientDir = process.env.SKILL_CLIENT_DIR || ".agents";
const dest = path.join(os.homedir(), clientDir, "skills", "${SKILL_NAME}");

(async () => {
  const res = await fetch(zipUrl);
  if (!res.ok) throw new Error("下载失败 HTTP " + res.status);
  const buf = Buffer.from(await res.arrayBuffer());
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error("ZIP 目录损坏");
  const total = buf.readUInt16LE(eocd + 10);
  let cd = buf.readUInt32LE(eocd + 16);
  fs.mkdirSync(dest, { recursive: true });
  for (let i = 0; i < total; i++) {
    const method = buf.readUInt16LE(cd + 10);
    const compSize = buf.readUInt32LE(cd + 20);
    const nameLen = buf.readUInt16LE(cd + 28);
    const extraLen = buf.readUInt16LE(cd + 30);
    const commentLen = buf.readUInt16LE(cd + 32);
    const lfh = buf.readUInt32LE(cd + 42);
    const rel = buf.subarray(cd + 46, cd + 46 + nameLen).toString("utf8");
    cd += 46 + nameLen + extraLen + commentLen;
    if (!rel || rel.endsWith("/") || rel.includes("..") || path.isAbsolute(rel)) continue;
    const lfhName = buf.readUInt16LE(lfh + 26);
    const lfhExtra = buf.readUInt16LE(lfh + 28);
    const slice = buf.subarray(lfh + 30 + lfhName + lfhExtra, lfh + 30 + lfhName + lfhExtra + compSize);
    const data = method === 8 ? zlib.inflateRawSync(slice) : slice;
    const target = path.resolve(dest, rel);
    if (!target.startsWith(path.resolve(dest) + path.sep)) continue;
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, data);
  }
  console.log("Installed to:", dest);
})();
'
\`\`\`

3. 校验安装结果：确认目标目录下存在 \`SKILL.md\` 与 \`scripts/lottery-pack.mjs\`，且执行 \`node "<dest>/scripts/lottery-pack.mjs" --help\` 返回退出码 0。

## 安装完成后立即执行

安装并校验通过后，立即读取刚刚安装的 \`<dest>/SKILL.md\`，按其流程向用户确认数据来源（本地文件/Excel、飞书、钉钉、企业微信或生成空白模板），并帮用户生成通过校验的 \`lottery-3d\` 活动文件夹。
`
}

export function buildSkillDistributionAssets({
  skillDir = 'skills/lottery-3d-import',
  publicBaseUrl = DEFAULT_PUBLIC_ORIGIN,
} = {}) {
  const entries = collectSkillEntries(skillDir)
  const zip = buildSkillZipBuffer(entries)
  const installMd = buildInstallSkillMarkdown({ publicBaseUrl })
  return {
    zip,
    installMd,
    files: entries.map(e => e.path),
  }
}

export function packSkill({
  skillDir = 'skills/lottery-3d-import',
  outFile = `dist/${SKILL_ZIP_FILENAME}`,
  installDocFile = `dist/${SKILL_INSTALL_DOC_FILENAME}`,
} = {}) {
  const { zip, installMd, files } = buildSkillDistributionAssets({ skillDir })
  const outPath = resolve(outFile)
  mkdirSync(dirname(outPath), { recursive: true })
  writeFileSync(outPath, zip)
  let installDocPath = null
  if (installDocFile) {
    installDocPath = resolve(installDocFile)
    mkdirSync(dirname(installDocPath), { recursive: true })
    writeFileSync(installDocPath, installMd, 'utf8')
  }
  return {
    outPath,
    installDocPath,
    bytes: zip.length,
    files,
  }
}

function main() {
  const args = process.argv.slice(2)
  let skillDir = 'skills/lottery-3d-import'
  let outFile = `dist/${SKILL_ZIP_FILENAME}`
  let installDocFile = `dist/${SKILL_INSTALL_DOC_FILENAME}`
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--dir' && args[i + 1]) skillDir = args[++i]
    else if (args[i] === '--out' && args[i + 1]) outFile = args[++i]
    else if (args[i] === '--install-doc' && args[i + 1]) installDocFile = args[++i]
  }
  const result = packSkill({ skillDir, outFile, installDocFile })
  console.log(`已生成技能包：${result.outPath}（${(result.bytes / 1024).toFixed(1)} KB）`)
  if (result.installDocPath) console.log(`已生成安装指引：${result.installDocPath}`)
  console.log(`根目录条目（无双层嵌套）：${result.files.join('、')}`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
}
