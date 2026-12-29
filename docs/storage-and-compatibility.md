# 持久化、恢复与浏览器兼容性

本文档说明 `lottery-3d` 的本地存储模型、多窗口并发保护、通过验证文件换机恢复进度的约束，以及浏览器构建目标、非安全上下文降级策略与部署要求。

## 本地存储布局

应用完全运行在浏览器本地，按源（协议 + 域名 + 端口）隔离存储。不同线上入口或不同本地端口各自独立保存数据。

### localStorage 键一览

| 键名 | 维护模块 | 内容 | 是否参与 `configHash` |
| --- | --- | --- | --- |
| `___lottery_config___` | `src/views/lottery/core/config-store.ts` | 用户自定义配置 JSON（`version: 1`，含标题、奖项、名单、头像风格与自动降级开关，奖品图与离线员工头像只存 `idb:` 引用） | 标题、奖项规则、名单姓名与工号参与；图片、头像、头像风格、部门、揭晓节奏不参与 |
| `___lottery___` | `src/views/lottery/core/lottery-config.ts` | 正式抽奖进度（`version: 2`，含 `revision`、`hash`、仅按 ID 记录的中奖/剩余/排除列表、`seed`、`rngState`、`seedCommit`、`seedSalt`、`drawLog`） | 启动恢复时比对 `hash` |
| `___lottery_rejected___` | `src/views/lottery/core/lottery-config.ts` | 最近一份无法恢复或恢复覆盖前的旧进度留底 JSON（`{ at, reason, raw }`） | 否 |
| `___lottery_theme___` | `src/views/lottery/core/lottery-theme.ts` | 手选主题配色 ID，未设置时使用场景推荐色（`paper` / `slate` / `crimson` / `obsidian` / `cyan` / `festive` / `violet` / `emerald` / `classic` / `amber` / `synthwave` / `matrix`） | 否 |
| `___lottery_custom_colors___` | `src/views/lottery/core/lottery-theme.ts` | 可选的三色槽自定义颜色 JSON（`{ stageBg?, accent?, winnerBg? }`），未设置时跟随主题默认 | 否 |
| `___lottery_appearance___` | `src/views/lottery/core/stage-appearance.ts` | 舞台外观偏好 JSON（全场场景、按奖项 ID 覆盖、经典和星光名片的默认形态、自动轮播、控件位置、背景星空、专注模式、轻晃动）。读到已下架的舞台 ID 时换成相近舞台 | 否 |
| `___lottery_sound___` / `___lottery_countdown___` | `src/views/lottery/core/lottery-sound.ts` / `src/views/lottery/core/lottery-countdown.ts` | 抽奖音效与 3-2-1 倒计时开关 | 否 |
| `___lottery_music_preset___` | `src/views/lottery/core/lottery-music.ts` | 缺失或无效时按 `auto` 跟随舞台。旧值 `game-show`、`neon-party`、`neo-chinese` 和新增的 `gala`、`film` 均固定曲目，换场不改写 | 否 |
| `___lottery_music_custom___` | `src/views/lottery/core/lottery-music-store.ts` | 是否有自定义背景音乐的同步布尔标记（`'1'`） | 否 |
| `___lottery_compat_dismissed___` | `src/views/lottery/components/LotteryCompatNotice.tsx` | 是否已关闭兼容提示。存储不可用时仍会提示 | 否 |

### IndexedDB 媒体存储

图片与自定义音频统一使用 `createKeyValueStore(dbName, storeName)`（`src/views/lottery/core/idb-kv.ts`）：

- **事务提交语义**：写入在 `tx.oncomplete` 时才 resolve，事务中止（`tx.onabort`，如配额超限）时 reject，避免请求成功但事务回滚造成的假成功。`openDb()` 失败后清除缓存的 Promise，允许后续重试。
- **分库隔离与批量事务**：奖品图与本地导入的员工头像统一存 `lottery-images` 库（object store `images`，引用前缀 `idb:`，`src/views/lottery/core/image-store.ts`）；背景音乐存 `lottery-music` 库（object store `music`，固定键 `bgm`，`src/views/lottery/core/lottery-music-store.ts`）。分库可避免图片垃圾回收 `gcImages()` 误删背景音乐。数据库名、store 名与版本号（`1`）保持不变，避免破坏已有用户媒体。`putManyImages()`、`getManyImages()` 与 `gcImages()` 均采用单事务批量读写，大名单头像批量写入与启动水合时只需一次事务；若某张头像引用缺失或 IndexedDB 不可用，启动水合自动回退为内置生成头像。
- **配置保存顺序**：`createConfigApplication()`（`src/views/lottery/core/config-apply.ts`）强制按「重入保护 → 校验配置 → 若指纹变化则二次确认 → 持久化图片至 IndexedDB → 写入配置 JSON → 按需清空旧进度 → 回收无用图片 → 刷新页面」执行，保证图片或配置保存失败时绝不会先清空已有进度。
- **配额失败保护**：每轮抽奖的 `setLocalStorage()` 捕获 `QuotaExceededError`，不打断揭晓动画，并通过 `storage-error` 事件向主持人发出一次性提示，提醒尽快导出数据。

### 重置范围与失败处理

主持人操作见[现场指南](event-guide.md#重新抽奖恢复外观与清空活动)。重置抽奖进度仅删除 `___lottery___`。恢复默认外观只删除场景布局、手选主题和自定义颜色三项，并实时更新舞台。存储受限时，界面会提示外观可能仅在当前窗口生效。

恢复出厂由 `src/views/lottery/core/factory-reset.ts` 处理。先检查场次并清空进度，失败即中止。成功后禁止本场次继续写入，逐项删除配置、旧进度备份和偏好，等待图片库与音乐库各自完成清理。各存储之间没有统一事务，部分失败时列出未清除的项目，刷新后可重试。保留其他应用的存储和离线缓存。

## 多窗口单写保护

同一浏览器中打开多个正式标签页或 PWA 窗口时，共享同一份 localStorage。为避免两个窗口用各自内存里的旧随机状态重复抽中同一批人或互相覆盖结果，`src/views/lottery/core/lottery-config.ts` 采用基于单调版本 `revision` 的乐观并发控制（不依赖仅安全上下文可用的 `navigator.locks`）：

1. 正式存档保存单调递增的整数 `revision`（旧存档缺省按 `0` 处理）。每次 `writeProgress()` 成功写入后递增 `knownRevision`；写入失败时 `knownRevision` 保持不变。所有对 `___lottery___` 的写入都必须经过 `writeProgress()`。
2. 写入前检查存储中的 `revision` 是否仍等于本窗口的 `knownRevision`；同时监听 `window` 的 `storage` 事件，一旦其他窗口写入或清空 `___lottery___`，本窗口立即进入过期状态并广播 `progress-stale`。
3. 过期窗口的 `start()`、`stop()`、`voidWinner()`、`undoLastDraw()` 与 `replaceProgress()` 全部被拦截，不再修改结果或写入存储；界面弹出模态遮罩 `LotteryStaleNotice`（`role="dialog"`，`z-index: 1300`，自动屏蔽全局快捷键），引导关闭多余窗口或刷新载入最新进度。
4. 启动时无论旧存档是否通过恢复校验，都在 `getLocalStorage()` 后无条件将 `knownRevision` 同步为存储当前版本，避免旧存档被拒后新场次误判为过期。
5. 彩排窗口（`?mode=rehearsal`）与只读控制窗不受影响，也不会令正式窗口过期。
6. 保存或导入活动配置、重置进度、恢复出厂前，额外核对本窗口加载的活动配置，避免两个未开抽的窗口版本都为零时误删或写回旧名单。其他窗口修改图片或揭晓节奏不会中断抽奖，但覆盖配置或重置时需要先刷新。
7. **已知边界**：版本检查与写入并非原子操作，两个窗口同时写入仍可能冲突。现场请只用一个正式窗口。

## 旧进度留底与验证文件恢复

### 启动拒绝留底

启动加载 `___lottery___` 时，若遇到 JSON 损坏（`invalid-json`）、配置指纹不符（`config-mismatch`）或 `isSavedRestorable()` 结构/引用校验未通过（`invalid-progress`），程序不会静默覆盖旧存档，而是：

1. 将原文与原因写入 `___lottery_rejected___`（只保留最近一份；备份写入失败不阻断启动）；
2. 通过一次性标志 `takeRejectedNotice()`（防 StrictMode 双次提醒）在主界面提示主持人；
3. 在配置面板显示「导出未恢复的旧进度」按钮，导出 `未恢复的抽奖进度.json` 供排查。

被拒绝的旧存档不含名单与奖项快照，无法独立复算，因此**不作为进度恢复来源**。

### 从验证文件恢复进度（换机 / 数据丢失）

恢复采用「现有配置 JSON + 现有验证文件」双文件模型，不引入新格式，核心实现位于 `src/views/lottery/core/progress-restore.ts` 与 `src/views/lottery/core/lottery-config.ts` 的 `replaceProgress()`：

1. **入口与前置条件**：位于「可验证公平性」面板的「从验证文件恢复进度」按钮。仅在正式舞台、未连接双屏控制窗且阶段为空闲（`idle` 或 `presenting`）时可用；彩排模式禁用。
2. **六步校验（`planProgressRestore`）**：
   - 解析 JSON；
   - 运行 `verifyVerificationPackage()` 完整复算承诺、流水与最终状态（非安全上下文下拒绝 SHA-256 验证文件，不降级）；
   - `compareRoster()` 按顺序逐位比对名单 `id`、`name` 与 `employeeId`；
   - `comparePrizes()` 按顺序逐项比对奖项 `id`、`name`、`count` 与 `everyTimeGet`；
   - `rebuildSavedProgress()` 重放 `drawLog` 还原跨奖项的 `cardListWinAll` 顺序，并按当前名单顺序过滤出 `cardListRemainAll`；
   - 通过 `isSavedRestorable()` 做最终结构校验。
3. **二次确认**：确认框显示当前活动标题（验证文件不含标题，需人工核对）以及备份与当前场次的轮数、中奖人数。若当前已有流水，展示红字警示（若备份更旧则额外指出会丢失几轮），按钮文案改为「替换当前进度并刷新」。确认后再次检查阶段与双屏连接状态。
4. **留底、写后读回与失败回滚**：
   - 仅当存储存在旧存档且当前场次 `drawLog.length > 0` 时，先以 `reason: 'replaced-by-restore'` 留底到 `___lottery_rejected___`（空流水不留底，避免覆盖启动时保留的真实旧进度）。**留底写入失败（配额不足）时直接中止恢复**，要求先导出当前验证文件。
   - 记录内存快照 → `applySavedProgress()` → `writeProgress()`（遵守多窗口 `revision`）→ 从 localStorage 读回并校验字节与 `serializeProgress(knownRevision)` 完全相等。确认一致后刷新页面生效。任一步失败立即回滚内存且不刷新页面。若主存档仍是原样且备份仍为本次留底，放回之前的 `___lottery_rejected___`（原来没有就删除刚写的留底）。若主存档已改变，保留新留底，避免丢失原场次唯一的副本。
5. **备份习惯**：舞台不在奖项抽完后主动弹窗打扰，主持人可在每个奖项抽完后于公平性面板手动下载验证文件，与配置 JSON 一并保存。

## 支持的运行方式与浏览器目标

- **运行方式**：使用线上 HTTPS 地址，或通过本地 HTTP 服务在 `localhost` / `127.0.0.1` 运行。**不支持双击 `dist/index.html`（`file://`）启动**：浏览器会阻止 ES 模块与跨源资源加载，页面内能力检测无法执行。
- **构建目标**：采用 Vite 8 默认构建目标——**Chrome / Edge 111+、Firefox 114+、Safari / iOS 16.4+**。构建工具只转换语法，不自动补齐全部 Web API。
- **自动化验证边界**：仓库 E2E 仅覆盖 Chromium（核心交互在开发服务独占 `127.0.0.1:18180`；真实生产构建的 PWA 测试独占 `127.0.0.1:18181`，使用 `/lottery-3d/` 子路径临时构建多份产物而不覆盖仓库 `dist/`，验证离线刷新、普通更新后台静默激活以及破坏性更新等待确认后无损升级并保留名单与中奖进度）。Firefox、Safari、内网 HTTP 下载行为与现场投影设备均需会前人工彩排验证。

## Web API 能力检测与降级矩阵

启动时的能力检测（`src/views/lottery/core/capability-check.ts`、`src/views/lottery/components/LotteryCompatNotice.tsx`）仅对增强功能给出温和提示，不阻断核心抽奖，但它不能替代离线缓存的断网实测。

| API / 资源 | 用途 | 受限或不可用时的行为 |
| --- | --- | --- |
| `localStorage` | 配置、进度、主题、外观 | 读取受限时按默认配置和新场次启动，兼容提示说明配置和进度无法保存。写入失败时提醒主持人及时导出，刷新后可能丢失本次结果 |
| `crypto.getRandomValues` | 种子与随机盐生成 | 降级为 `Math.random` |
| `crypto.randomUUID` | 图片 ID 与双屏会话 ID | 降级为随机十六进制/时间戳组合 |
| `crypto.subtle` | SHA-256 加盐承诺、验证文件复算 | 缺失时新场次退回 8 位无盐 FNV-1a（不绑定名单）；无法复算 SHA-256 验证文件，也无法用 SHA-256 文件恢复进度（仅兼容 FNV 文件可在非安全上下文验证/恢复）；公证卡按钮置灰 |
| `IndexedDB` | 奖品图片、自定义音乐 | 无法保存或读取自定义媒体，配置保存图片失败时中止且不清旧进度 |
| `BroadcastChannel` | 同源双屏遥控 | 双屏按钮置灰停用，主屏照常单窗运行 |
| `navigator.storage` | 持久保存查询/申请与配额估算 | 现场检查提示无法确认持久保存，建议提前导出备份 |
| `navigator.locks` | 未采用 | 多窗口保护改用 `revision` + `storage` 事件，兼容内网 HTTP |
| Service Worker / CacheStorage | PWA 离线资源预缓存 | 未受控或预缓存未完成时无法保证断网刷新，现场检查标为待确认 |
| `mediaDevices.getUserMedia` | 全场呐喊读取现场音量 | 说明原因并关闭该玩法，抽奖仍可手动停止 |
| `clipboard.writeText` | 复制验证数据 | 失败时提示改用下载验证文件 |
| Web Audio | 内置音乐与抽奖音效 | 需用户手势激活；受限时静音，不影响抽奖 |
| `DecompressionStream` | 活动文件夹与名单 `.xlsx` 按需懒加载解析 | 缺失时明确提示改用 `.csv` 导入；不导入 `.xlsx` 时完全不加载该模块 |
| HTTP(S) 外链头像 | 名单远程头像 | 不进入应用预缓存，断网后可能缺图；离线活动应改用活动文件夹 `avatars/` 离线入库或内置生成头像 |

## 大规模存储与部署约束

- **流水的 `poolIds` 增长**：每轮抽奖记录抽取前的完整有序奖池 ID。按估算，1000 人 100 轮约 85 万字符，3000 人 300 轮约 790 万字符，可能触及浏览器约 5M 字符的 localStorage 上限；现场检查会在本地配置、正式进度与未恢复旧进度备份合计达到 `4_000_000` 字符或站点配额占用超过 `80%` 时提前提醒导出。
- **图标缓存刷新**：`public/` 下图标由 `scripts/gen-icons.mjs` 从 `scripts/icons/*.svg` 生成，文件名固定。`vite.config.ts` 构建时为 `index.html` 与 PWA manifest 中的图标 URL 自动附加 `?v=<内容前8位SHA-256>`，并配置 Workbox `ignoreURLParametersMatching` 忽略 `v` 参数，兼顾缓存刷新与离线命中。
- **CI 权限与多平台发布**（`.github/workflows/ci.yml`、`.github/workflows/e2e.yml`）：
  - 顶层权限均收敛为 `contents: read`；`deploy` 任务仅声明 `pages: write` 与 `id-token: write`；`publish-dist-branch` 任务仅声明 `contents: write` 用于将通过基础验证的同一份 `dist` 强推为 `dist` 分支唯一提交。
  - GitHub Pages 由 `actions/deploy-pages` 发布；Cloudflare Pages 与阿里云 ESA Pages 通过各自 GitHub App 监听 `dist` 分支原样发布，不在 GitHub 仓库保存外部凭证。
  - 默认 `ci.yml` 运行在 `ubuntu-latest`，仅执行极速基础门禁（`lint`、`check:docs`、`test`、`build`）；可选端到端工作流 `e2e.yml` 固定在 `ubuntu-24.04`（当前 `@playwright/test` 的 Chromium 系统依赖在 24.04 更稳定），支持手动 `workflow_dispatch` 或 PR 贴 `run-e2e` 标签按需触发。
  - 所有 GitHub Actions 改动只能通过一次真实推送验证。
