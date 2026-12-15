<div align="center">

<img src="public/favicon.svg" width="84" height="84" alt="lottery-3d logo" />

# lottery-3d

**纯前端抽奖大屏，支持 12 套舞台与离线演出**

零后端部署 · PWA 离线可用 · 双屏遥控 · 动态背景音乐与音效 · 离线可验证公平

[![CI & Deploy](https://github.com/geeknull/lottery-3d/actions/workflows/ci.yml/badge.svg)](https://github.com/geeknull/lottery-3d/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Live Demo](https://img.shields.io/badge/Demo-lottery.geeknull.cn-0ea5e9)](https://lottery.geeknull.cn/)
![React 19](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)
![TypeScript 6](https://img.shields.io/badge/TypeScript-6-3178c6?logo=typescript&logoColor=white)
![Vite 8](https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-Offline_Ready-5a0fc8?logo=pwa&logoColor=white)

[在线体验](#在线体验) · [界面预览](#界面预览) · [功能介绍](#功能介绍) · [现场指南](docs/event-guide.md) · [快速开始](#快速开始) · [文档目录](docs/README.md)

</div>

<p align="center">
  <img src="docs/images/hero-stage.jpg" alt="恒星日冕抽奖舞台" width="100%" />
</p>

## 在线体验

开箱即用，无需安装或搭建服务器：

| 在线地址 | 托管线路 | 说明 |
| --- | --- | --- |
| [https://lottery.geeknull.cn/](https://lottery.geeknull.cn/) | 阿里云 ESA Pages | 国内访问推荐 |
| [https://lottery.geeknull.com/](https://lottery.geeknull.com/) | Cloudflare Pages | 国际线路 |
| [https://geeknull.github.io/lottery-3d/](https://geeknull.github.io/lottery-3d/) | GitHub Pages | 官方源站 |

> 浏览器按源独立存储配置与进度，同一场活动请固定使用同一个地址；离线准备与换机恢复见 [现场使用指南](docs/event-guide.md)。

## 界面预览

| 星光名片 · 舞台外观实时预览 | 盛典红金 · 3D 螺旋卷形态 |
| :---: | :---: |
| <img src="docs/images/appearance-drawer.jpg" alt="星光名片的 3D 球体与十二套舞台预览" width="100%" /> | <img src="docs/images/festive-helix.jpg" alt="盛典红金主题与 3D 螺旋卷" width="100%" /> |
| **多人聚焦揭晓与分组近景** | **活动配置与内置动态音乐** |
| <img src="docs/images/winner-reveal.jpg" alt="多人中奖聚焦展示" width="100%" /> | <img src="docs/images/config-music.jpg" alt="活动配置与内置动态背景音乐" width="100%" /> |

## 功能介绍

- **12 套舞台**。打开「舞台外观」选择恒星日冕、星光名片、莫比乌斯环、万家灯火、千里江山、无限光廊、头版时刻、全员合影、海港焰火、声浪双螺旋、金扇或原版。每套都有自己的抽奖与中奖画面。可按奖项单独设置，定格后也可以用同一轮结果对比效果。
- **外观与布局**。界面配色默认跟随场景。展开「布局设置」调整控件位置，或在「高级设置」里选择全场配色、自定义颜色和开关专注模式。原版和星光名片都支持 3D 球体、3D 螺旋卷、立体网格、平铺卡片墙与轮播。星光名片为四种形态分别配光，揭晓时用金色聚光突出中奖者。
- **动态背景音乐与独立音效**：右上角分别提供背景音乐与抽奖音效独立快捷开关；内置 `综艺心跳` / `霓虹派对` / `国风新潮` 三套离线合成编曲，内置压限均衡响度，也支持上传本地音乐。
- **可验证公平与公证卡**：开抽前生成加盐 SHA-256 承诺指纹并导出公证卡 PNG，活动结束后导出验证文件支持跨设备离线复算，也可用于突发换机恢复进度。
- **双屏遥控与独立彩排**：支持同源双屏控制窗远程控场；内置 `?mode=rehearsal` 独立彩排模式与会前「现场检查」清单，彩排绝不污染正式进度。
- **活动文件夹一键导入与数据准备技能**：支持直接拖入本地活动文件夹（放什么就覆盖什么，没放的保持现状），内置模板压缩包下载、按需懒加载 `.xlsx` 与带引号 CSV 解析、员工头像与奖品图自动离线存入 IndexedDB；仓库附带 `skills/lottery-3d-import/` 数据准备技能与零依赖 Node.js 脚本，兼容 **WorkBuddy**、Claude Code、Codex 与 Cursor，支持飞书（`lark-cli`）、钉钉/企业微信导出表与本地杂乱素材自动清洗脱敏。
- **完善的名单与防错机制**：支持 UTF-8 / UTF-16 / GBK 导入、`姓名 / 工号 / 部门 / 头像` 身份列与重名区分、单个作废/整轮撤销、多窗口防覆盖保护与 CSV / 喜报 PNG 导出。
- **纯前端离线运行（PWA）**：所有数据留在本机浏览器（`localStorage` + `IndexedDB`），资源预缓存后可完全断网运行。

## 快捷键

| 按键 | 作用 |
| --- | --- |
| `Space` / `PageDown` / `PageUp` / `B` / `Enter` | 开始 / 停止抽奖（兼容常见翻页笔） |
| `F` | 切换全屏 |
| `R` | 视角复位（保留当前形态与中奖结果） |

> 在输入框输入或打开弹窗面板时自动屏蔽全局快捷键。

## 快速开始

只想导入名单时，打开[在线抽奖](https://lottery.geeknull.cn/)，点击右上角「配置」，上传 `.xlsx`、`.csv` 或 `.txt`。也可以直接从 Excel 粘贴姓名。需要同时导入奖项、头像和音乐时，按[现场指南](docs/event-guide.md)准备活动文件夹。

本地开发需要 Node.js ≥ 22.12，推荐用 `.nvmrc` 指定的 Node.js 24。包管理器版本与 `package.json` 一致，使用 pnpm 10.33.0。

```bash
pnpm install --frozen-lockfile
pnpm dev      # 启动本地开发服务 http://localhost:8080
pnpm build    # 类型检查 + 生产构建（输出到 dist/）
```

<details>
<summary>展开全部开发、检查与测试命令</summary>

```bash
pnpm type-check     # TypeScript 类型检查
pnpm lint           # oxlint + eslint 代码检查
pnpm lint:fix       # 自动修复可修复的 lint 问题
pnpm check:docs     # 文档术语、路径与链接防回退检查
pnpm pack:skill     # 生成 WorkBuddy / OpenClaw 本地导入技能包（dist/lottery-3d-import-skill.zip）
pnpm test           # 单元测试（Vitest）
pnpm preview        # 本地预览生产构建产物（请通过 HTTP 访问，不支持 file://）
pnpm exec playwright install chromium  # 首次跑浏览器测试前安装 Chromium
pnpm e2e:smoke      # 极速冒烟 E2E（7 条核心链路，约 10–15 秒）
pnpm e2e            # 核心交互 E2E（多 Worker 并行，约 45–55 秒）
pnpm e2e:pwa        # 真实生产构建离线与升级 E2E（约 20–25 秒）
node scripts/gen-icons.mjs   # 修改 scripts/icons/*.svg 后重新生成 public/ 图标
```

</details>

## 安装数据导入 Skill（WorkBuddy / Claude Code / Codex / Cursor）

如果你用 AI 办公助手或编程 Agent 协助整理名单、头像与奖项（支持本地 Excel/CSV/图片、飞书 `lark-cli`、钉钉与企业微信导出表自动清洗脱敏），无需克隆仓库，直接按下面任一方式即可安装 `lottery-3d-import` 技能（每次发版自动同步最新技能包）：

- **WorkBuddy 图形界面导入（最简单，无需找目录）**：
  - 直接下载构建产物压缩包：[lottery-3d-import-skill.zip（国内推荐）](https://lottery.geeknull.cn/lottery-3d-import-skill.zip) · [国际线路](https://lottery.geeknull.com/lottery-3d-import-skill.zip) · [GitHub Pages](https://geeknull.github.io/lottery-3d/lottery-3d-import-skill.zip)
  - 也可在网页右上角「更多工具 → 数据导入 Skill」（或「配置 → 获取导入 Skill」）一键下载；下载后在 WorkBuddy 左侧「技能 → 导入本地技能包」上传并启用即可。
- **一句话发给 AI 自动下载、安装并开始整理（WorkBuddy / Claude Code / Codex / Cursor）**：
  > 请帮我下载、安装并立即运行 lottery-3d 数据导入 Skill（`lottery-3d-import`）：先读取 `https://lottery.geeknull.cn/install-skill.md`，从 `https://lottery.geeknull.cn/lottery-3d-import-skill.zip` 下载并自动安装到当前客户端的 Skill 目录，安装完成后读取 `SKILL.md` 并帮我准备活动文件夹。
- **开发者命令行安装（`skills.sh`）**：
  ```bash
  npx skills add geeknull/lottery-3d --skill lottery-3d-import
  ```

## 文档导航

| 面向读者 | 文档 | 内容 |
| --- | --- | --- |
| 主持人 / 现场执行 | [现场使用、名单配置与离线准备指南](docs/event-guide.md) | 固定地址、身份列表头、离线彩排清单、公证卡与换机恢复 |
| 活动素材准备 | [活动文件夹导入规范](docs/import-pack.md) · [导入数据 Skill](skills/lottery-3d-import/SKILL.md) | 活动文件夹增量导入、模板下载、飞书/钉钉/企业微信数据清洗脱敏 |
| 开发者 / 架构师 | [架构与 3D 舞台设计](docs/architecture.md) | 状态机、舞台切换与生命周期、舞台外观、动态音频、双屏与彩排 |
| 审计 / 公平验证 | [公平性、身份列与验证规格](docs/fairness-and-verification.md) | 随机算法、承诺指纹、验证文件格式、公证卡与安全边界 |
| 运维 / 兼容性 | [持久化、恢复与浏览器兼容性](docs/storage-and-compatibility.md) | 存储键布局、多窗口保护、API 降级矩阵、三地部署与 CI |
| 性能评估 | [舞台性能基准](docs/performance/README.md) | 500 / 1000 / 3000 人采样数据与复现方法 |
| 协作约束 | [AGENTS.md](AGENTS.md) · [术语表](GLOSSARY.md) · [文档目录](docs/README.md) | 开发约定、核心不变量、统一术语与全站文档索引 |

## 致谢与协议

- 致谢 [three.js CSS3D 元素周期表示例](https://github.com/mrdoob/three.js/blob/dev/examples/css3d_periodictable.html)、[moshang-xc/lottery](https://github.com/moshang-xc/lottery) 与 [Canvas 星空背景示例](https://github.com/curran/HTML5Examples/blob/gh-pages/canvas/starfield/script.js)。
- 本项目基于 [MIT License](LICENSE) 开源。
