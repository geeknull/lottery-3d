import { describe, it, expect } from 'vitest'
import { buildAgentInstallPrompt, resolveSkillLinks } from './skill-distribution'

describe('skill-distribution', () => {
  it('线上 HTTPS 站点与 GitHub Pages 子路径保留当前同源地址', () => {
    const esa = resolveSkillLinks('https://lottery.geeknull.cn/', './')
    expect(esa.downloadHref).toBe('https://lottery.geeknull.cn/lottery-3d-import-skill.zip')
    expect(esa.shareZipUrl).toBe('https://lottery.geeknull.cn/lottery-3d-import-skill.zip')
    expect(esa.shareInstallDocUrl).toBe('https://lottery.geeknull.cn/install-skill.md')

    const gh = resolveSkillLinks('https://geeknull.github.io/lottery-3d/?mode=display', './')
    expect(gh.downloadHref).toBe('https://geeknull.github.io/lottery-3d/lottery-3d-import-skill.zip')
    expect(gh.shareZipUrl).toBe('https://geeknull.github.io/lottery-3d/lottery-3d-import-skill.zip')
    expect(gh.shareInstallDocUrl).toBe('https://geeknull.github.io/lottery-3d/install-skill.md')
  })

  it('本地开发与内网地址：下载走当前源，分享链接与 Prompt 自动回退国内公网地址', () => {
    const local = resolveSkillLinks('http://127.0.0.1:8080/', './')
    expect(local.downloadHref).toBe('http://127.0.0.1:8080/lottery-3d-import-skill.zip')
    expect(local.shareZipUrl).toBe('https://lottery.geeknull.cn/lottery-3d-import-skill.zip')
    expect(local.shareInstallDocUrl).toBe('https://lottery.geeknull.cn/install-skill.md')
  })

  it('生成的自动安装 Prompt 包含安装说明与压缩包地址', () => {
    const links = resolveSkillLinks('https://lottery.geeknull.cn/', './')
    const prompt = buildAgentInstallPrompt(links)
    expect(prompt).toContain('https://lottery.geeknull.cn/install-skill.md')
    expect(prompt).toContain('https://lottery.geeknull.cn/lottery-3d-import-skill.zip')
    expect(prompt).toContain('SKILL.md')
  })
})
