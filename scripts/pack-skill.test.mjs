import { describe, it, expect } from 'vitest'
import { buildSkillDistributionAssets, buildSkillZipBuffer, collectSkillEntries } from './pack-skill.mjs'

function listZipEntryNames(buf) {
  const names = []
  let pos = buf.length - 22
  while (pos >= 0 && buf.readUInt32LE(pos) !== 0x06054b50) pos--
  const total = buf.readUInt16LE(pos + 10)
  let cd = buf.readUInt32LE(pos + 16)
  for (let i = 0; i < total; i++) {
    const nameLen = buf.readUInt16LE(cd + 28)
    const extraLen = buf.readUInt16LE(cd + 30)
    const commentLen = buf.readUInt16LE(cd + 32)
    names.push(buf.subarray(cd + 46, cd + 46 + nameLen).toString('utf8'))
    cd += 46 + nameLen + extraLen + commentLen
  }
  return names
}

describe('pack-skill (WorkBuddy / OpenClaw 技能包打包)', () => {
  it('ZIP 根目录直接包含 SKILL.md（无外层同名文件夹嵌套）且排除测试文件', () => {
    const entries = collectSkillEntries('skills/lottery-3d-import')
    const zip = buildSkillZipBuffer(entries)
    const names = listZipEntryNames(zip)

    expect(names).toContain('SKILL.md')
    expect(names).toContain('scripts/lottery-pack.mjs')
    expect(names).toContain('references/channel-feishu.md')
    expect(names).toContain('references/channel-dingtalk.md')
    expect(names).toContain('references/channel-wecom.md')
    expect(names.some(n => n.startsWith('lottery-3d-import/'))).toBe(false)
    expect(names.some(n => n.includes('.test.'))).toBe(false)
  })

  it('同时生成含直链与跨平台安装说明的 install-skill.md', () => {
    const { zip, installMd } = buildSkillDistributionAssets()
    expect(zip.length).toBeGreaterThan(1000)
    expect(installMd).toContain('https://lottery.geeknull.cn/lottery-3d-import-skill.zip')
    expect(installMd).toContain('npx skills add geeknull/lottery-3d --skill lottery-3d-import')
    expect(installMd).toContain('SKILL.md')
  })
})
