// 从「本次 push 的提交」生成 public/release-notes.json：
// version=提交数、build=短 SHA、breaking=是否含破坏性提交、notes=push 范围内非 merge 提交标题(cap 8)。
// CI 在 build 前运行；不 commit 回仓、不打 tag。
import { execSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

const MAX_NOTES = 8
const BREAKING_SUBJECT_RE = /^(?:[a-z]+(?:\([^)]+\))?!:|\[breaking\]|breaking:)/i
const BREAKING_BODY_RE = /^BREAKING[ -]CHANGE:/im

// 判断单条提交是否声明了不兼容更新（Conventional Commits `type!:` 或正文 `BREAKING CHANGE:`）。
export function isBreakingCommit(subject, body = '') {
  return BREAKING_SUBJECT_RE.test((subject || '').trim()) || BREAKING_BODY_RE.test(body || '')
}

// 纯函数：把提交列表整理成 release-notes 结构（去两端空白、去空、去重、cap 8，全量检测 breaking）。便于单测。
export function buildReleaseNotes(commits, version, build) {
  const seen = new Set()
  const notes = []
  let breaking = false
  for (const item of commits) {
    const rawSubject = typeof item === 'string' ? item : item?.subject
    const rawBody = typeof item === 'string' ? '' : item?.body
    const s = (rawSubject || '').trim()
    if (isBreakingCommit(s, rawBody)) breaking = true
    if (!s || seen.has(s)) continue
    seen.add(s)
    if (notes.length < MAX_NOTES) notes.push(s)
  }
  return { version, build, breaking, notes }
}

function git(args) {
  return execSync(`git ${args}`, { encoding: 'utf8' }).trim()
}

function readCommits(range) {
  const raw = git(`log ${range} --no-merges --pretty=format:%s%x1f%b%x1e`)
  if (!raw) return []
  return raw
    .split('\x1e')
    .map(rec => rec.trim())
    .filter(Boolean)
    .map(rec => {
      const [subject = '', body = ''] = rec.split('\x1f')
      return { subject, body }
    })
}

function main() {
  const before = process.env.BEFORE || ''
  const after = process.env.AFTER || 'HEAD'
  // 有效 before（非空、非全 0）→ 用 push 范围；否则回退最近 8 条
  const validBefore = before && !/^0+$/.test(before)
  const range = validBefore ? `${before}..${after}` : `-${MAX_NOTES}`
  const commits = readCommits(range)
  const version = git('rev-list --count HEAD')
  const build = git('rev-parse --short HEAD')
  const data = buildReleaseNotes(commits, version, build)
  const out = fileURLToPath(new URL('../public/release-notes.json', import.meta.url))
  writeFileSync(out, JSON.stringify(data, null, 2) + '\n')
  console.log(`release-notes.json: version=${version} build=${build} breaking=${data.breaking} notes=${data.notes.length}`)
}

// 仅在被直接执行时跑 main（被 import/测试时不跑）
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
}
