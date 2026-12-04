# 安装 lottery-3d 数据导入 Skill（lottery-3d-import）

本说明面向 AI Agent（WorkBuddy、Claude Code、Codex、Cursor、Antigravity 等）：按以下步骤自动下载、安装并立即启动技能，无需让用户手动查找系统目录。

## 技能压缩包直链（三地镜像，优先同源或国内推荐地址）

- 国内推荐（阿里云 ESA）：https://lottery.geeknull.cn/lottery-3d-import-skill.zip
- 国际线路（Cloudflare）：https://lottery.geeknull.com/lottery-3d-import-skill.zip
- 官方源站（GitHub Pages）：https://geeknull.github.io/lottery-3d/lottery-3d-import-skill.zip

> 压缩包根目录直接包含 `SKILL.md`、`scripts/lottery-pack.mjs` 与 `references/*.md`（无多余外层文件夹嵌套）。

## 自动安装步骤（跨 macOS / Windows / Linux）

### 方式一：通过 `npx skills` 安装（适合支持 GitHub 访问的环境）

```bash
npx skills add geeknull/lottery-3d --skill lottery-3d-import
```

### 方式二：直接下载压缩包并跨平台解压（适合国内网络或无 git/unzip 环境）

1. 先按当前运行的 AI 客户端选择安装目标目录（均基于 `os.homedir()` 自动适配 Windows 与 macOS）：
   - **WorkBuddy**：`<HOME>/.workbuddy/skills/lottery-3d-import`
   - **Claude Code**：`<HOME>/.claude/skills/lottery-3d-import`
   - **Codex / Cursor / Antigravity / 通用 Agent**：`<HOME>/.agents/skills/lottery-3d-import`
   - 如无法确认客户端，优先写入当前客户端实际扫描的技能目录；若两者都存在可按当前客户端为主目录。

2. 运行下方零依赖 Node.js（18.20+）命令自动下载并安全解压（将 `TARGET_DIR` 替换为对应目录名，如 `.workbuddy`、`.claude` 或 `.agents`）：

```bash
node -e '
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const zlib = require("node:zlib");

const zipUrl = process.env.SKILL_ZIP_URL || "https://lottery.geeknull.cn/lottery-3d-import-skill.zip";
const clientDir = process.env.SKILL_CLIENT_DIR || ".agents";
const dest = path.join(os.homedir(), clientDir, "skills", "lottery-3d-import");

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
```

3. 校验安装结果：确认目标目录下存在 `SKILL.md` 与 `scripts/lottery-pack.mjs`，且执行 `node "<dest>/scripts/lottery-pack.mjs" --help` 返回退出码 0。

## 安装完成后立即执行

安装并校验通过后，立即读取刚刚安装的 `<dest>/SKILL.md`，按其流程向用户确认数据来源（本地文件/Excel、飞书、钉钉、企业微信或生成空白模板），并帮用户生成通过校验的 `lottery-3d` 活动文件夹。
