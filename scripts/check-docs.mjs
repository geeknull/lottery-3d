// 文档术语、路径与小节引用防回退检查。
// - 禁止词表直接从 GLOSSARY.md 的「避免使用」列读取，不另写副本。
// - 检查范围：Markdown 文档、源码注释、源码字符串字面量与 JSX 文本、文档相对链接与锚点、
//   文档中反引号包裹的仓内路径、以及文档与注释中的「路径 + 小节标题」引用。
// - 支持 --rev <git-ref> 读取目标提交的 git 对象，并用当前工作区（基分支）的术语表与规则校验。
import { spawnSync } from 'node:child_process'
import { existsSync, lstatSync, readFileSync } from 'node:fs'
import { dirname, extname, posix, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import ts from 'typescript'

const CODE_EXTS = new Set(['.ts', '.tsx', '.js', '.mjs', '.cjs', '.css', '.scss'])
const JS_LIKE_EXTS = new Set(['.ts', '.tsx', '.js', '.mjs', '.cjs'])
const SCAN_CODE_PREFIXES = ['src/', 'scripts/', 'e2e/']

// 放行清单（每项注明理由）：
// 1. GLOSSARY.md：术语表本身在「避免使用」列列出全部禁止词。
// 2. docs/decisions/：ADR 决策记录允许引用历史归档路径与背景说明（历史记录类文档）。
// 3. scripts/check-docs.mjs：检查器自身源码。
// 4. src/views/lottery/core/__fixtures__/：历史基线回归夹具，不得改动。
const TERM_ALLOW_FILES = new Set(['GLOSSARY.md', 'scripts/check-docs.mjs'])
const TERM_ALLOW_PREFIXES = ['docs/decisions/', 'src/views/lottery/core/__fixtures__/']
const INLINE_PATH_ALLOW_PREFIXES = ['docs/decisions/']

// 针对非提交示例输出路径的放行（复现命令中的示例产出路径，并非仓库已有文件）
const EXAMPLE_OUTPUT_PATHS = new Set(['docs/performance/repeat-upgraded.json'])

const REPO_ROOT_FILES = new Set([
  'README.md',
  'AGENTS.md',
  'CLAUDE.md',
  'GLOSSARY.md',
  'LICENSE',
  'package.json',
  'tsconfig.json',
  'vite.config.ts',
  'eslint.config.js',
  'playwright.config.ts',
  'playwright.pwa.config.ts',
])
const REPO_PATH_PREFIXES = ['src/', 'docs/', 'scripts/', 'e2e/', 'public/', '.github/']

function runGit(args, cwd, input) {
  const res = spawnSync('git', args, { cwd, input, maxBuffer: 1 << 28 })
  if (res.error) throw res.error
  if (res.status !== 0) {
    throw new Error(`git ${args.slice(0, 3).join(' ')} 失败：${res.stderr.toString().trim()}`)
  }
  return res.stdout
}

function loadRepoFiles(cwd, rev) {
  const files = new Map()
  if (rev) {
    const rawList = runGit(['ls-tree', '-r', '-z', rev], cwd).toString('utf8')
    const entries = []
    for (const rec of rawList.split('\0')) {
      if (!rec) continue
      const tab = rec.indexOf('\t')
      const [mode, type, oid] = rec.slice(0, tab).split(' ')
      const filePath = rec.slice(tab + 1)
      if (type !== 'blob' || mode === '120000') continue
      entries.push([filePath, oid])
    }
    if (entries.length === 0) return files
    const batch = runGit(['cat-file', '--batch'], cwd, Buffer.from(entries.map(([, oid]) => `${oid}\n`).join('')))
    let pos = 0
    for (const [filePath] of entries) {
      const nl = batch.indexOf(10, pos)
      const size = Number(batch.subarray(pos, nl).toString().split(' ')[2])
      const buf = batch.subarray(nl + 1, nl + 1 + size)
      pos = nl + 1 + size + 1
      files.set(filePath, buf.subarray(0, 4096).includes(0) ? null : buf.toString('utf8'))
    }
    return files
  }

  const listed = runGit(['ls-files', '-z', '-co', '--exclude-standard'], cwd).toString('utf8')
  for (const filePath of listed.split('\0')) {
    if (!filePath) continue
    const full = resolve(cwd, filePath)
    if (!existsSync(full) || !lstatSync(full).isFile()) continue
    const buf = readFileSync(full)
    files.set(filePath, buf.subarray(0, 4096).includes(0) ? null : buf.toString('utf8'))
  }
  return files
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// 从 GLOSSARY.md 的 Markdown 表格「避免使用」列提取禁止词与正则规则
export function parseGlossaryRules(glossaryText) {
  const rules = []
  let inAvoidTable = false
  let avoidColIndex = -1

  for (const rawLine of glossaryText.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line.startsWith('|')) {
      inAvoidTable = false
      avoidColIndex = -1
      continue
    }
    const cells = line
      .slice(1, line.endsWith('|') ? -1 : undefined)
      .split('|')
      .map(c => c.trim())

    if (!inAvoidTable) {
      const idx = cells.findIndex(c => c.includes('避免使用'))
      if (idx !== -1) {
        inAvoidTable = true
        avoidColIndex = idx
      }
      continue
    }
    if (cells.every(c => /^:?-{3,}:?$/.test(c))) continue
    const avoidCell = cells[avoidColIndex] ?? ''
    if (!avoidCell || avoidCell === '—' || avoidCell === '-') continue

    for (const match of avoidCell.matchAll(/`([^`]+)`/g)) {
      const token = match[1].trim()
      if (!token) continue
      const regexLiteral = token.match(/^\/(.+)\/([a-z]*)$/)
      if (regexLiteral) {
        const flags = [...new Set(['g', 'u', ...regexLiteral[2]])].join('')
        rules.push({ raw: token, rx: new RegExp(regexLiteral[1], flags) })
      } else {
        rules.push({ raw: token, rx: new RegExp(escapeRegExp(token), 'gu') })
      }
    }
  }
  return rules
}

function lineNumberAt(text, offset) {
  let line = 1
  for (let i = 0; i < offset; i++) {
    if (text.charCodeAt(i) === 10) line++
  }
  return line
}

function scriptKindFor(ext) {
  if (ext === '.tsx') return ts.ScriptKind.TSX
  if (ext === '.ts') return ts.ScriptKind.TS
  return ts.ScriptKind.JS
}

// 用 TypeScript AST 提取 JS/TS/TSX 的全部注释、字符串字面量与 JSX 文本，
// 避免正则字面量（如 /[",\n\r]/）或复杂模板表达式干扰词法切分。
function extractJsTokens(filePath, text, ext) {
  const sf = ts.createSourceFile(filePath, text, ts.ScriptTarget.Latest, true, scriptKindFor(ext))
  const commentsByPos = new Map()
  const strings = []

  function collectRanges(ranges) {
    if (!ranges) return
    for (const range of ranges) {
      if (!commentsByPos.has(range.pos)) {
        commentsByPos.set(range.pos, { text: text.slice(range.pos, range.end), offset: range.pos })
      }
    }
  }

  function visit(node) {
    collectRanges(ts.getLeadingCommentRanges(text, node.pos))
    collectRanges(ts.getTrailingCommentRanges(text, node.end))

    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node) ||
      ts.isJsxText(node)
    ) {
      const value = node.text
      if (value) {
        strings.push({ text: value, offset: node.getStart(sf) })
      }
    }
    ts.forEachChild(node, visit)
  }

  visit(sf)
  collectRanges(ts.getLeadingCommentRanges(text, sf.endOfFileToken.pos))

  return { comments: [...commentsByPos.values()], strings }
}

// 切分 CSS/SCSS 中的注释（跳过单双引号字符串内的 // 与 /*）
function extractStyleTokens(text, ext) {
  const comments = []
  const isScss = ext === '.scss'
  const len = text.length
  let i = 0

  while (i < len) {
    const ch = text[i]
    const next = text[i + 1]
    if (isScss && ch === '/' && next === '/') {
      const start = i
      i += 2
      while (i < len && text[i] !== '\n') i++
      comments.push({ text: text.slice(start, i), offset: start })
      continue
    }
    if (ch === '/' && next === '*') {
      const start = i
      i += 2
      while (i < len && !(text[i] === '*' && text[i + 1] === '/')) i++
      if (i < len) i += 2
      comments.push({ text: text.slice(start, i), offset: start })
      continue
    }
    if (ch === '\'' || ch === '"') {
      const quote = ch
      i++
      while (i < len && text[i] !== quote) {
        if (text[i] === '\\') i += 2
        else if (text[i] === '\n') break
        else i++
      }
      if (i < len && text[i] === quote) i++
      continue
    }
    i++
  }

  return { comments, strings: [] }
}

export function extractCodeTokens(filePath, text, ext) {
  return JS_LIKE_EXTS.has(ext) ? extractJsTokens(filePath, text, ext) : extractStyleTokens(text, ext)
}

// GitHub 风格标题锚点生成（兼容中文与英文标题）
function slugifyHeading(title) {
  return title
    .trim()
    .toLowerCase()
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s+/g, '-')
}

function parseMarkdownHeadings(text) {
  const titles = new Set()
  const anchors = new Set()
  const slugCounts = new Map()
  let inFence = false
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*```/.test(line)) {
      inFence = !inFence
      continue
    }
    if (inFence) continue
    const m = line.match(/^#{1,6}\s+(.+?)\s*#*\s*$/)
    if (!m) continue
    const clean = m[1].replace(/`([^`]+)`/g, '$1').trim()
    titles.add(clean)
    const base = slugifyHeading(clean)
    const count = slugCounts.get(base) ?? 0
    slugCounts.set(base, count + 1)
    anchors.add(count === 0 ? base : `${base}-${count}`)
  }
  return { titles, anchors }
}

function isTermAllowed(filePath) {
  if (TERM_ALLOW_FILES.has(filePath)) return true
  if (TERM_ALLOW_PREFIXES.some(p => filePath.startsWith(p))) return true
  return false
}

function isCodeScanTarget(filePath) {
  return SCAN_CODE_PREFIXES.some(p => filePath.startsWith(p)) && CODE_EXTS.has(extname(filePath).toLowerCase())
}

function resolveDocTarget(fromFile, target) {
  const clean = target.replace(/^<\s*|\s*>$/g, '').trim()
  if (!clean || /^(?:https?:|mailto:|tel:|data:)/i.test(clean)) return null
  const [rawPath, rawAnchor] = clean.split('#')
  const resolvedPath = rawPath
    ? posix.normalize(rawPath.startsWith('/') ? rawPath.slice(1) : posix.join(dirname(fromFile) === '.' ? '' : dirname(fromFile), rawPath))
    : fromFile
  return { path: resolvedPath, anchor: rawAnchor ? decodeURIComponent(rawAnchor) : null }
}

function pathExistsInRepo(files, candidate) {
  if (files.has(candidate)) return true
  const asDir = candidate.endsWith('/') ? candidate : `${candidate}/`
  for (const key of files.keys()) {
    if (key.startsWith(asDir)) return true
  }
  return false
}

function isRepoPathCandidate(token) {
  if (!token || /\s/.test(token)) return false
  if (token.includes('*') || token.includes('<') || token.includes('>') || token.includes('${') || token.includes('://')) return false
  if (token.includes(':')) return false
  const stripped = token.replace(/^\.\//, '')
  if (REPO_ROOT_FILES.has(stripped)) return true
  return REPO_PATH_PREFIXES.some(prefix => stripped.startsWith(prefix))
}

export function checkRepository({ root = process.cwd(), rev = null } = {}) {
  const files = loadRepoFiles(root, rev)
  const errors = []

  // --rev 模式下从当前工作区（基分支）读取术语表，防止候选提交删除规则绕过检查
  const localGlossaryPath = resolve(root, 'GLOSSARY.md')
  const glossaryText = rev && existsSync(localGlossaryPath)
    ? readFileSync(localGlossaryPath, 'utf8')
    : files.get('GLOSSARY.md')
  if (!glossaryText) {
    return { errors: ['[术语表] 找不到 GLOSSARY.md，无法加载禁止词表'], stats: { docs: 0, code: 0, rules: 0 } }
  }
  const rules = parseGlossaryRules(glossaryText)
  if (rules.length === 0) {
    return { errors: ['[术语表] GLOSSARY.md「避免使用」列未解析出任何规则'], stats: { docs: 0, code: 0, rules: 0 } }
  }

  // 预解析所有 Markdown 标题与锚点，供链接与小节标题引用校验复用
  const mdHeadings = new Map()
  for (const [filePath, text] of files) {
    if (extname(filePath).toLowerCase() === '.md' && text !== null) {
      mdHeadings.set(filePath, parseMarkdownHeadings(text))
    }
  }

  let docCount = 0
  let codeCount = 0

  function checkTermsInSlice(filePath, fullText, sliceText, baseOffset, scopeLabel) {
    for (const rule of rules) {
      rule.rx.lastIndex = 0
      let m
      while ((m = rule.rx.exec(sliceText)) !== null) {
        const line = lineNumberAt(fullText, baseOffset + m.index)
        if (isTermAllowed(filePath, line)) continue
        errors.push(`[禁止旧叫法·${scopeLabel}] ${filePath}:${line}: 命中 "${m[0]}"（来自 GLOSSARY.md 规则 ${rule.raw}）`)
      }
    }
  }

  function checkSectionCitations(filePath, fullText, sliceText, baseOffset) {
    // 匹配 `<path>.md「标题」`、`<path>.md“标题”`、`<path>.md"标题"`（不匹配带 tag 前缀的归档路径）
    const citeRx = /(?<![:\w/-])([A-Za-z0-9_./-]+\.md)\s*[「“"]([^」”"\r\n]+)[」”"]/g
    let m
    while ((m = citeRx.exec(sliceText)) !== null) {
      const targetPath = posix.normalize(m[1].replace(/^\.\//, ''))
      const heading = m[2].trim()
      const line = lineNumberAt(fullText, baseOffset + m.index)
      const info = mdHeadings.get(targetPath)
      if (!info) {
        errors.push(`[小节引用] ${filePath}:${line}: 目标文档不存在 ${targetPath}`)
      } else if (!info.titles.has(heading)) {
        errors.push(`[小节引用] ${filePath}:${line}: ${targetPath} 中不存在小节标题「${heading}」`)
      }
    }
  }

  for (const [filePath, text] of files) {
    if (text === null) continue
    const ext = extname(filePath).toLowerCase()

    if (ext === '.md') {
      docCount++
      if (!TERM_ALLOW_FILES.has(filePath) && !TERM_ALLOW_PREFIXES.some(p => filePath.startsWith(p))) {
        checkTermsInSlice(filePath, text, text, 0, '文档')
      }

      const lines = text.split(/\r?\n/)
      let inFence = false
      let offset = 0
      for (let idx = 0; idx < lines.length; idx++) {
        const lineText = lines[idx]
        const lineNo = idx + 1
        if (/^\s*```/.test(lineText)) {
          inFence = !inFence
          offset += lineText.length + 1
          continue
        }
        if (inFence) {
          offset += lineText.length + 1
          continue
        }

        // 相对链接与锚点：[label](target)
        for (const m of lineText.matchAll(/(?<!!)\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
          const resolved = resolveDocTarget(filePath, m[1])
          if (!resolved) continue
          if (!pathExistsInRepo(files, resolved.path)) {
            errors.push(`[失效链接] ${filePath}:${lineNo}: 链接目标不存在 ${m[1]}（解析为 ${resolved.path}）`)
            continue
          }
          if (resolved.anchor) {
            const info = mdHeadings.get(resolved.path)
            if (info && !info.anchors.has(resolved.anchor) && !info.anchors.has(slugifyHeading(resolved.anchor))) {
              errors.push(`[失效锚点] ${filePath}:${lineNo}: ${resolved.path} 中不存在锚点 #${resolved.anchor}`)
            }
          }
        }

        // 反引号仓内路径校验（放行 ADR 与术语表自身）
        if (!TERM_ALLOW_FILES.has(filePath) && !INLINE_PATH_ALLOW_PREFIXES.some(p => filePath.startsWith(p))) {
          for (const m of lineText.matchAll(/`([^`]+)`/g)) {
            const raw = m[1].trim()
            if (!isRepoPathCandidate(raw)) continue
            const candidate = posix.normalize(raw.replace(/^\.\//, '').replace(/\/$/, ''))
            if (EXAMPLE_OUTPUT_PATHS.has(candidate)) continue
            if (!pathExistsInRepo(files, candidate)) {
              errors.push(`[失效路径] ${filePath}:${lineNo}: 引用的仓库路径不存在 \`${raw}\``)
            }
          }
        }

        if (!TERM_ALLOW_FILES.has(filePath) && !INLINE_PATH_ALLOW_PREFIXES.some(p => filePath.startsWith(p))) {
          checkSectionCitations(filePath, text, lineText, offset)
        }

        offset += lineText.length + 1
      }
      continue
    }

    if (isCodeScanTarget(filePath)) {
      codeCount++
      const { comments, strings } = extractCodeTokens(filePath, text, ext)
      for (const c of comments) {
        checkTermsInSlice(filePath, text, c.text, c.offset, '代码注释')
        checkSectionCitations(filePath, text, c.text, c.offset)
      }
      for (const s of strings) {
        checkTermsInSlice(filePath, text, s.text, s.offset, '源码字符串')
      }
    }
  }

  return { errors, stats: { docs: docCount, code: codeCount, rules: rules.length } }
}

function main() {
  const args = process.argv.slice(2)
  let rev = null
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--rev') {
      rev = args[++i]
      if (!rev) {
        console.error('check-docs: --rev 缺少提交引用参数')
        process.exit(2)
      }
    }
  }
  const { errors, stats } = checkRepository({ root: process.cwd(), rev })
  if (errors.length > 0) {
    console.error(`check-docs: 发现 ${errors.length} 处问题（已扫描 ${stats.docs} 份文档、${stats.code} 个代码文件，加载 ${stats.rules} 条术语规则）：`)
    for (const err of errors) console.error(`  - ${err}`)
    process.exit(1)
  }
  console.log(`check-docs: 通过（0 处错误；已扫描 ${stats.docs} 份文档、${stats.code} 个代码文件，加载 ${stats.rules} 条术语规则）`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
}
