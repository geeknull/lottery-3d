// 数据导入 Skill（lottery-3d-import）的下载地址、公网分享链接与自动安装 Prompt 构造。

export const SKILL_ZIP_FILENAME = 'lottery-3d-import-skill.zip'
export const SKILL_INSTALL_DOC_FILENAME = 'install-skill.md'
export const DEFAULT_PUBLIC_SITE = 'https://lottery.geeknull.cn/'
export const NPX_SKILLS_COMMAND = 'npx skills add geeknull/lottery-3d --skill lottery-3d-import'

export interface SkillDistributionLinks {
  downloadHref: string // 当前站点同源直链，适合在页面直接触发下载
  shareZipUrl: string // 公网可达直链（本地开发态自动回退至国内线上地址，发给外部 AI 也能访问）
  shareInstallDocUrl: string
  npxCommand: string
}

function isLocalOrPrivateHost(hostname: string): boolean {
  const lower = hostname.toLowerCase()
  if (lower === 'localhost' || lower === '127.0.0.1' || lower === '::1' || lower.endsWith('.local')) {
    return true
  }
  if (lower.startsWith('10.') || lower.startsWith('192.168.')) return true
  const m172 = lower.match(/^172\.(\d+)\./)
  if (m172) {
    const second = Number(m172[1])
    if (second >= 16 && second <= 31) return true
  }
  return false
}

export function resolveSkillLinks(locationHref: string, baseUrl = './'): SkillDistributionLinks {
  let downloadHref = `./${SKILL_ZIP_FILENAME}`
  let publicBase = DEFAULT_PUBLIC_SITE

  try {
    const base = new URL(baseUrl, locationHref)
    downloadHref = new URL(SKILL_ZIP_FILENAME, base).href
    if (base.protocol === 'https:' && !isLocalOrPrivateHost(base.hostname)) {
      publicBase = base.href
    }
  } catch {
    // 非法 URL 时保守回退到相对路径与默认线上地址
  }

  return {
    downloadHref,
    shareZipUrl: new URL(SKILL_ZIP_FILENAME, publicBase).href,
    shareInstallDocUrl: new URL(SKILL_INSTALL_DOC_FILENAME, publicBase).href,
    npxCommand: NPX_SKILLS_COMMAND,
  }
}

export function buildAgentInstallPrompt(links: Pick<SkillDistributionLinks, 'shareZipUrl' | 'shareInstallDocUrl'>): string {
  return [
    '请帮我下载、安装并立即运行 lottery-3d 数据导入 Skill（lottery-3d-import）：',
    `1. 先读取安装说明：${links.shareInstallDocUrl}`,
    `2. 从 ${links.shareZipUrl} 下载 Skill 压缩包，自动安装到当前 AI 客户端对应的 Skill 目录并校验可用（不要让我手动区分系统路径）。`,
    '3. 安装完成后，读取该 Skill 的 SKILL.md，立即询问我要整理的数据来源（本地 Excel/CSV/图片文件夹、飞书、钉钉、企业微信，或生成空白模板），帮我生成可直接拖入 lottery-3d 导入的活动文件夹。',
  ].join('\n')
}
