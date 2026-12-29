# lottery-3d 开发说明

纯前端 3D 抽奖程序：React 19、TypeScript（strict）、three.js CSS3DRenderer、Canvas 2D、Vite 8、vite-plugin-pwa，部署到 GitHub Pages（并经 `dist` 分支同步发布）。

先读这些文档：`README.md`（项目概览）、`docs/README.md`（文档索引）、`docs/event-guide.md`（现场准备与操作）、`docs/architecture.md`（控制流、场景生命周期与外观系统）、`docs/fairness-and-verification.md`（公平验证与身份列）、`docs/storage-and-compatibility.md`（持久化、恢复与浏览器降级）、`GLOSSARY.md`（术语与禁止旧叫法）。

## 语言

注释、提交信息、PR 和仓库文档使用中文。提交信息带 `fix:`、`feat:`、`docs:`、`test:`、`refactor:`、`chore:` 前缀。

## 命令

    pnpm dev          # 开发服务器，端口 8080
    pnpm type-check   # 类型检查
    pnpm lint         # oxlint + eslint
    pnpm check:docs   # 文档术语、路径与链接防回退检查
    pnpm test         # 单元测试
    pnpm build        # 类型检查 + 生产构建
    pnpm e2e:smoke    # 极速冒烟 E2E（7 条核心链路），约 10–15 秒
    pnpm e2e          # 核心 E2E（多 Worker 并行），约 45–55 秒
    pnpm e2e:pwa      # 生产构建的离线与升级 E2E，约 20–25 秒

单个文件：`pnpm exec vitest run <路径>`、`pnpm e2e e2e/<文件>`。

## 端口

- 8080：`pnpm dev`
- 18180：`pnpm e2e` / `pnpm e2e:smoke` 独占
- 18181：`pnpm e2e:pwa` 独占
- 18182：性能采样和普通预览

启动前确认端口归属。不要结束未知进程，也不要复用未知服务。

## 目录

- `src/views/lottery/core/`：业务逻辑、持久化、公平验证、外观与主题、双屏通信。
- `src/views/lottery/stage/` 与 `src/views/lottery/scenes/` 管理舞台宿主与各场景绘图。只从宿主获取展示数据，场景不自行抽奖。
- `src/views/lottery/3d/`：经典与星光名片共用的 CSS3D 场景与动画，通过 `SceneData` 注入数据，不反向 import `lottery-config`。
- `src/views/lottery/components/`：React 组件与抽屉/弹窗面板。
- `docs/`：现行架构、公平验证、存储兼容与性能基准文档。
- `e2e/`：Playwright，`e2e/production/` 是真实生产构建的 PWA 测试。

## 必须守住的规则

抽奖流程：

- `lottery-status.ts` 的 `phase` 是唯一运行状态。本地按钮、键盘和双屏都走 `dispatchLotteryCommand`。
- 停止时先锁定阶段、抽取并保存结果，然后才开始演出。跳过和重放只使用已保存的结果，不接触随机算法。

公平验证：

- 名单顺序是算法输入，不能排序。
- 撤销不回退随机状态，被撤销的轮次保留在流水里。
- 旧配置允许小数名额，复算要沿用实际抽取循环。
- 改动算法、奖池顺序或验证文件格式前，先确认旧存档和旧验证文件仍能恢复和验证。

持久化：

- 进度只存 ID，图片和音乐存 IndexedDB，不要把图片写进 localStorage。
- 正式进度写入必须经过 `writeProgress()` / `setLocalStorage()`，遵守多窗口 `revision` 版本检查。
- 配额写入失败要提示主持人，不能静默丢结果。
- `configHash` 只包含标题、奖项规则、名单姓名与工号（如有）。图片、头像、部门、揭晓节奏和内置音乐曲风不参与，改它们不能清进度。
- 彩排（`?mode=rehearsal`）不读写正式进度。

安全与兼容：

- 名单和奖项内容来自用户，渲染时用 `textContent` 或 React 文本，不要用 `innerHTML`。
- 内网 HTTP 不是安全上下文。`crypto.subtle`、`crypto.randomUUID`、`navigator.clipboard`、`navigator.storage`、`navigator.locks`、Service Worker 都可能不存在，使用前必须有降级。
- 导出 CSV 的单元格要经过 `escapeCsvCell`。

## 验证

- 每个改动点都要端到端验证后再提交，一项一提交，不要攒成大提交。
- 改动 UI、选择器或流程时，日常开发先跑 `pnpm e2e:smoke` 秒级反馈，push 前跑全量 `pnpm e2e`（涉及离线/缓存/PWA 再跑 `pnpm e2e:pwa`）。
- 改动 UI 布局、弹窗或文案长度明显变化后，提交前必须用真实浏览器截屏核对渲染结果（覆盖默认与窄视口），并对易重叠区域补 Playwright 几何防重叠断言。
- 默认 GitHub Actions CI（`.github/workflows/ci.yml`）只跑基础门禁（`lint` / `check:docs` / `test` / `build`）以保证极速；E2E 放在可选工作流 `.github/workflows/e2e.yml`（支持 Actions 手动 `workflow_dispatch` 选 `smoke | core | pwa | all`，或给 PR 贴 `run-e2e` 标签触发）。
- 浏览器验收期间不要改源文件，Vite HMR 会重载模块状态。
- 性能采样不要和 E2E 同时跑。
- 隐藏的浏览器窗格里 `requestAnimationFrame` 会暂停，抽奖动画不推进。这种情况用无头 Playwright 验证。
- GitHub Actions 改动只能靠一次真实 push 验证，要明确告诉用户。
- 自动 E2E 只覆盖 Chromium，Firefox、Safari 和现场设备需要人工彩排。
