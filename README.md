# lottery-3d

基于 three.js `CSS3DRenderer` 的纯前端 3D 抽奖程序，无需后端，支持离线运行（PWA）、双屏遥控与离线可验证公平。

## 在线地址

- [https://lottery.geeknull.cn/](https://lottery.geeknull.cn/)（阿里云 ESA，国内访问推荐）
- [https://lottery.geeknull.com/](https://lottery.geeknull.com/)（Cloudflare）
- [https://geeknull.github.io/lottery-3d/](https://geeknull.github.io/lottery-3d/)（GitHub Pages）

各地址发布同一份构建产物，但浏览器按源分开保存配置、媒体和中奖进度。一场活动从准备到结束请固定使用同一个地址；中途更换地址或设备时，先导出配置 JSON 和验证文件，再在新地址导入并恢复进度。

## 核心能力

### 舞台外观与 3D 展示

点击右上角「舞台外观」打开右侧无遮罩实时预览抽屉，所有视觉调整即时生效、不清空抽奖进度：

- **主题配色**：`深空极光`（默认）、`盛典红金`、`星云紫金`、`经典赛博`四套主题，同步切换界面样式与星空/彩带/喜报色板。
- **3D 舞台形态**：支持 `3D 球体`（默认开场）、`3D 螺旋卷`、`立体网格`、`平铺卡片墙`四种形态，默认开启「开场自动轮播」（按球体 → 螺旋 → 网格 → 平铺循环；拖拽、滚轮或开始抽奖自动停止）。
- **页面元素布局**：自由组合活动标题位置（左上/居中/隐藏）、奖项列表位置（底部/左侧/顶部）、抽奖操作栏位置（底部居中/随左侧栏），并可开关「演出专注模式」（抽奖与揭晓时淡隐外围控件）与「平铺墙轻晃动」。
- **连贯揭晓与多人展示**：平滑加速、连续减速归正、短暂停顿、按行错峰飞出并定格；支持跳过动画与重放同一份结果（不重新抽奖）。多人中奖先显示总览，可由主持人切换每组不超过 6 人的均匀分组近景。
- **视角复位**：拖拽旋转、滚轮缩放后，点击右下角「视角复位」或按 `R` 恢复居中构图，保留当前形态与中奖结果。

### 活动配置与主持控制

点击右上角「配置」打开活动配置面板，其余辅助工具位于右上角「更多工具」下拉菜单中：

- **基础配置**：自定义活动标题、奖项（名称/总数/每轮抽取/揭晓节奏「简洁 / 隆重」/奖品图）、生成头像风格（`渐变首字`默认 / `表情` / `纯色首字` / `机器人`，支持大名单自动降级）、背景音乐（内置三套纯 Web Audio 动态编曲「`综艺心跳`默认 / `霓虹派对` / `国风新潮`」，随待机/滚动/开奖自动变奏，或上传本地音频）及曲风联动抽奖音效/3-2-1 蓄力倒计时。配置可导出/导入 JSON，中奖名单可导出 CSV。未配置时使用内置示例数据。
- **名单与工号、部门**：支持粘贴或导入 `.txt` / `.csv`（自动识别 UTF-8、UTF-16 与 GBK/GB18030）。首行写表头（如 `姓名,工号,部门`，支持中文 `姓名`/`名字`/`工号`/`编号`/`部门`/`头像` 与英文 `name`/`employee_id`/`department`/`avatar`，头像列放最后，不支持带双引号的 CSV 单元格）即可启用身份列：卡片展示工号并在悬停提示附部门，控制窗、中奖名单、喜报图和揭晓横幅读屏文本对重名者附加身份后缀，导出 CSV 追加 `工号,部门` 列。工号参与配置指纹、开抽前指纹与验证文件，修改工号会重置进度；部门仅用于展示与导出，修改不清空进度。
- **快捷键**：`空格` = 开始/停止抽奖（兼容常见翻页笔 `PageDown` / `PageUp` / `B` / `Enter`），`F` = 切换全屏，`R` = 视角复位。输入内容或打开模态面板时自动屏蔽全局快捷键。
- **作废与撤销**：「展示中奖」面板支持按姓名搜索、导出喜报 PNG 与单个作废（可选退回奖池或不再参与）；「撤销」整轮重来，名额退回且重抽获得新随机结果（不回退随机状态）。
- **双屏遥控**：点击右上角「双屏控制」打开配对控制窗拖至主持人屏幕，可选奖、开始/停、跳过/重放、切分组、复位视角和查看最近中奖；连上后展示窗自动隐藏操作区。需同机、同浏览器、同源，展示窗刷新后需重新打开控制窗。
- **独立彩排与现场检查**：在「更多工具」中进入「独立彩排」（`?mode=rehearsal`，内存独立进度，不改写正式结果）和「现场检查」（逐项验证音频试听、配置图片、离线缓存、本地存储持久性与双屏心跳）。
- **抽奖历史**：在「更多工具 → 抽奖历史」查看带时间戳的抽奖/作废/撤销完整流水，支持导出 CSV。
- **单一正式窗口保护**：同一浏览器同时打开多个正式窗口时，任一窗口写入后其他过期窗口会立即锁定并提示刷新，避免互相覆盖结果。

### 可验证公平、公证卡与换机恢复

在「更多工具 → 可验证公平性」面板中：

- **承诺指纹与公证卡**：HTTPS / localhost 下开抽前生成加 256 位随机盐并绑定有序名单（含工号）与奖项规则的 64 位 SHA-256 指纹（内网 HTTP 下降级为 8 位无盐 FNV-1a 兼容指纹）。点击「公证卡」可全屏投屏、打印或导出分组指纹与 8 位短码 PNG（不含种子和姓名；本机时间不能证明公布时间；开抽后生成的卡片带红字警示，彩排卡片带水印）。
- **种子保密与离线复算**：面板默认隐藏当前种子，活动结束前请勿投屏或分享种子与验证文件。活动结束后导出验证文件（JSON），任何人在另一设备导入即可独立复算整场结果，并可通过「核对卡片指纹」输入框比对开抽前公证卡指纹。
- **从验证文件恢复进度**：投影电脑故障、浏览器数据被清或换机时，先导入活动配置 JSON，再在公平性面板点「从验证文件恢复进度」。恢复前会完整复算验证文件并逐项比对名单（顺序、姓名、工号）与奖项规则，不一致即拒绝；覆盖已有进度时会红字确认并将旧进度留底（可在配置面板「导出未恢复的旧进度」找回，留底失败则中止恢复）。仅在正式舞台、未连控制窗且空闲时可用；内网 HTTP 下无法复算 SHA-256 承诺，请使用 HTTPS 或 localhost。需要备份时可在每个奖项抽完后于公平性面板手动下载验证文件。

## 现场离线准备

1. 在实际投影电脑与浏览器中联网打开固定线上地址，配置名单、奖项、图片与自定义音乐（内置合成音乐和生成头像不依赖外网）。
2. 资源加载完成后，打开「更多工具 → 现场检查」。若「本地存储」未开启持久保存，点「申请持久保存」降低空间紧张时被清理的风险。随后**断网并刷新**，确认标题、名单、图片正常，再用「独立彩排」试抽一轮验证交互。
3. 如使用双屏，断网后打开控制窗完整试抽。HTTP(S) 外链头像不在 PWA 预缓存范围内，需完全离线时请使用内置生成头像或内嵌图片。
4. 导出配置 JSON 备份；每个奖项抽完后在公平性面板手动下载验证文件妥善保管（活动结束后再公开）。避免使用隐私模式、清理站点数据或切换浏览器/地址；含工号或部门的新配置请勿用旧版本打开再导出，以免丢失身份列。
5. 活动期间若弹出新版本更新提示，先选择「稍后」，待活动结束后再更新并重做断网刷新检查。

如需离线使用本地构建产物，请先运行 `pnpm build`，再启动本地预览服务：

```bash
pnpm preview --host 127.0.0.1 --port 4173 --strictPort
```

浏览器打开 `http://127.0.0.1:4173/`。**不支持双击 `dist/index.html`（`file://`）打开**：浏览器会拦截 ES 模块加载。

## 技术栈

- React 19（函数组件 + Hooks，`useSyncExternalStore` 桥接核心状态）
- TypeScript 6（strict）
- Vite 8（Rolldown）+ vite-plugin-pwa（离线缓存）
- three.js（`CSS3DRenderer`）+ `@tweenjs/tween.js` + `mitt`
- Vitest + React Testing Library + Playwright（Chromium E2E 与真实生产 PWA 测试）
- Oxlint + ESLint（`eslint-plugin-react-hooks`）

## 本地开发

需要 Node >= 22.12（推荐 24，见 `.nvmrc`）与 pnpm：

```bash
pnpm install
pnpm dev            # 开发服务器 http://localhost:8080
pnpm type-check     # TypeScript 类型检查
pnpm lint           # oxlint + eslint 代码检查
pnpm lint:fix       # 自动修复可修复的 lint 问题
pnpm check:docs     # 文档术语、路径与链接防回退检查
pnpm test           # 单元测试（Vitest）
pnpm build          # 类型检查 + 生产构建（输出到 dist/）
pnpm preview        # 本地预览生产构建产物
pnpm e2e:smoke      # 极速冒烟 E2E（6 条核心链路，独占 127.0.0.1:18180）
pnpm e2e            # 核心交互 E2E（多 Worker 并行，独占 127.0.0.1:18180）
pnpm e2e:pwa        # 真实生产构建离线与升级 E2E（独占 127.0.0.1:18181）
node scripts/gen-icons.mjs   # 修改 scripts/icons/*.svg 后重新生成 public/ 图标
```

## 部署

推送到 `main` 分支后，GitHub Actions（`.github/workflows/ci.yml`）在 lint、文档检查、单测与构建全部通过后，把同一份 `dist` 发布到三个地址（端到端测试拆至可选工作流 `.github/workflows/e2e.yml`，支持手动触发或给 PR 贴 `run-e2e` 标签按需运行）：

- **GitHub Pages**：`deploy` 任务经 `actions/deploy-pages` 发布。
- **Cloudflare Pages（`lottery.geeknull.com`）与阿里云 ESA Pages（`lottery.geeknull.cn`）**：`publish-dist-branch` 任务将 `dist` 强推为 `dist` 分支唯一提交，两家平台通过各自的 GitHub App 监听 `dist` 分支原样发布，仓库不保存外部凭证。两家 GitHub App 的仓库访问范围均须包含本仓库。`gh-pages` 分支为历史存档，`dist` 分支只放构建产物，勿手动提交。
- 入口文件（`/`、`index.html`、`sw.js`、`manifest.webmanifest`、`release-notes.json`）在边缘不长期缓存，推送后约半分钟内即可生效并被在线页面检测到更新。

## 性能与兼容性概览

- **名单规模**：CSS3D 渲染采用相机公转、单帧绘制去重、单时钟布局驱动，并在 500 人起简化非中奖卡阴影与发光。500 / 1000 / 3000 人的采样数据与复现命令见 [CSS3D 舞台性能基准](docs/performance/README.md)；名单超过 1000 人会给出性能提示，建议在实际投影设备彩排后再确定现场节奏。
- **浏览器目标**：Vite 8 默认构建目标（Chrome / Edge 111+、Firefox 114+、Safari / iOS 16.4+）。完整能力与 PWA 离线需 HTTPS 或 localhost，详细降级矩阵见 [持久化、恢复与浏览器兼容性](docs/storage-and-compatibility.md)。

## 文档导航

- [文档目录](docs/README.md)
- [架构与 3D 舞台设计](docs/architecture.md)
- [公平性、身份列与验证规格](docs/fairness-and-verification.md)
- [持久化、恢复与浏览器兼容性](docs/storage-and-compatibility.md)
- [CSS3D 舞台性能基准](docs/performance/README.md)
- [领域术语表](GLOSSARY.md)
- [开发协作约束](AGENTS.md)

## 参考项目与许可证

- [three.js 元素周期表示例](https://github.com/mrdoob/three.js/blob/dev/examples/css3d_periodictable.html)
- [moshang-xc/lottery](https://github.com/moshang-xc/lottery)（早期前端示例来源）
- [Canvas 星空背景示例](https://github.com/curran/HTML5Examples/blob/gh-pages/canvas/starfield/script.js)

本项目采用 [MIT License](LICENSE) 开源。
