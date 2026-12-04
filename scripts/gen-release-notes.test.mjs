import { describe, it, expect } from 'vitest'
import { buildReleaseNotes, isBreakingCommit } from './gen-release-notes.mjs'

describe('isBreakingCommit', () => {
  it('识别 Conventional Commits 感叹号与正文 BREAKING CHANGE', () => {
    expect(isBreakingCommit('feat!: 调整存档格式')).toBe(true)
    expect(isBreakingCommit('fix(storage)!: 移除旧键')).toBe(true)
    expect(isBreakingCommit('refactor: 重构', '说明\n\nBREAKING CHANGE: 旧存档需导出迁移')).toBe(true)
    expect(isBreakingCommit('feat: 新增主题')).toBe(false)
  })
})

describe('buildReleaseNotes', () => {
  it('组装 version/build/breaking/notes，默认非破坏性更新', () => {
    expect(buildReleaseNotes(['改了 A', '改了 B'], '142', '1f9e568'))
      .toEqual({ version: '142', build: '1f9e568', breaking: false, notes: ['改了 A', '改了 B'] })
  })
  it('去两端空白、去空行、去重', () => {
    expect(buildReleaseNotes(['  A  ', '', 'A', 'B'], '1', 'x').notes).toEqual(['A', 'B'])
  })
  it('最多保留 8 条 notes，但超出 8 条的破坏性提交仍标记 breaking: true', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({
      subject: i === 10 ? 'feat!: 不兼容变更' : 'feat: 普通提交 ' + i,
      body: '',
    }))
    const out = buildReleaseNotes(many, '1', 'x')
    expect(out.notes).toHaveLength(8)
    expect(out.breaking).toBe(true)
  })
  it('支持正文含 BREAKING-CHANGE 标记 breaking: true', () => {
    const out = buildReleaseNotes([{ subject: 'refactor: 升级', body: 'BREAKING-CHANGE: 格式变更' }], '2', 'abc')
    expect(out.breaking).toBe(true)
  })
})
