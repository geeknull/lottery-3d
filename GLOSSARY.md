# 术语表

本表定义 `lottery-3d` 仓库中统一使用的领域术语与文档用语。文档、代码注释及提示文案优先使用「规范术语」；「避免使用」列出的旧叫法与过程编号由 `scripts/check-docs.mjs` 自动读取并拦截回退。

> 语法说明：「避免使用」列中，反引号内的纯文本按字面精确匹配，反引号内以 `/` 包裹的项按 JavaScript 正则匹配。

## 领域与产品术语

| 规范术语 | 含义 | 避免使用 |
| --- | --- | --- |
| 展示窗 | 投屏端主窗口（默认 URL 或 `?mode=display`），是抽奖算法、3D 场景与本地持久化的唯一权威执行端 | — |
| 控制窗 | 主持人操作端窗口（`?mode=control&session=<id>`），通过同源 `BroadcastChannel` 接收只读状态快照并发送控制命令，不本地执行抽奖逻辑 | — |
| 正式舞台 | 默认运行模式，读写正式配置与正式进度（`___lottery___`），允许连接双屏控制窗与恢复进度 | — |
| 独立彩排 | `?mode=rehearsal` 模式，加载正式配置的只读副本与独立内存随机流，不读写或清空正式进度，且与正式双屏频道隔离 | — |
| 舞台外观 | 右侧无遮罩实时预览抽屉控制的视觉与布局配置（风格与配色、可折叠三色槽自定义颜色、背景星空、3D 舞台形态、页面元素位置、演出专注模式、平铺墙轻晃动），独立于抽奖进度，改动不清空结果 | — |
| 主题配色 | 现行十二套配色，分三组（每组 4 套）：简约实体（`宣纸素白` `paper`、`晴空雾灰` `slate`、`朱红纸金` `crimson`、`曜石素黑` `obsidian`）、剧场光影（`深空极光` `cyan`、`盛典红金` `festive`、`星云紫金` `violet`、`翡翠鎏金` `emerald`）与霓虹赛博（`经典赛博` `classic` 默认、`琥珀终端` `amber`、`霓虹品红` `synthwave`、`矩阵翠绿` `matrix`） | `赛博青`、`春节红金`、`极客紫`、`经典复刻` |
| 内置动态曲风 | 三套纯 Web Audio 零文件动态编曲：`综艺心跳`（`game-show`，默认）、`霓虹派对`（`neon-party`）、`国风新潮`（`neo-chinese`），随抽奖阶段自动变奏并搭配对应音效，存于 `___lottery_music_preset___`，不参与 `configHash` | `五声音阶环境音` |
| 3D 舞台形态 | 四种卡片空间排布：`3D 球体`（`sphere`，开场默认）、`3D 螺旋卷`（`helix`）、`立体网格`（`grid`）、`平铺卡片墙`（`table`） | — |
| 揭晓节奏 | 奖项级演出预设：`简洁`（`standard`，默认）或 `隆重`（`ceremonial`），只影响减速、停顿与飞卡时序，不进入配置指纹或验证文件 | — |
| 配置指纹 | `configHash` 输出的十六进制摘要，由活动标题、奖项规则（名称/总数/每轮人数）、有序名单姓名以及工号（如有）决定；图片、头像、部门和揭晓节奏不参与 | — |
| 种子承诺指纹 | 开抽前计算的确定性承诺摘要（`seedCommit`）。HTTPS / localhost 下为加 256 位随机盐（`seedSalt`）并绑定有序名单（含工号）与奖项规则的 64 位 SHA-256；内网 HTTP 下退回 8 位无盐 FNV-1a | — |
| 验证文件 | 导出的 JSON 核验包（`format: 'lottery-3d-verification'`，v1 / v2），包含种子、承诺、有序名单、奖项规则、操作流水与最终状态，可离线跨设备独立复算并用于换机恢复进度 | — |
| 开抽前公证卡 | 将 64 位 SHA-256 承诺指纹按 8 位分组排版的公开核对卡（支持全屏投屏、打印与 PNG 导出），不含种子、随机盐和参与者姓名 | — |
| 操作流水 | 按时间顺序记录整场抽奖动作的 `drawLog`，包含 `draw`（抽奖）、`void`（单人作废）与 `undo`（整轮撤销，保留原轮并标记 `undone`，不回退随机状态） | — |
| 存档版本 | 正式进度存档中的单调递增整数 `revision`，配合 `storage` 事件实现同源多窗口单写保护，防止过期窗口覆盖最新结果 | — |
| 未恢复旧进度备份 | 存储在 `___lottery_rejected___` 的最近一份留底 JSON，用于保存启动校验未通过（`invalid-json` / `config-mismatch` / `invalid-progress`）或恢复时被替换（`replaced-by-restore`）的旧存档，可在配置面板导出排查 | — |
| 参与者身份列 | 名单首行带表头时解析的可选字段：`工号`（`employeeId`，参与配置指纹、承诺绑定与重名区分）与 `部门`（`department`，仅用于展示与 CSV 导出） | — |
| 活动文件夹 | 遵循「一次性导入，放什么就覆盖什么、没放就不动」原则的本地导入目录（可选包含 `event.json`、`prizes.csv/.xlsx`、`roster.csv/.xlsx/.txt`、`prizes/`、`avatars/` 与 `bgm.*`），导入前展示变更预览并一次性写入浏览器本地存储（含 IndexedDB 离线图片），完成后与原文件夹断开关联 | — |

## 仓库文档与代码约束（禁止回退词）

| 规范术语 | 含义 | 避免使用 |
| --- | --- | --- |
| 现行设计文档 | `docs/` 下的现状说明文档（`architecture.md`、`fairness-and-verification.md`、`storage-and-compatibility.md`、`performance/README.md`），以当前代码为准 | `docs/3d-stage-upgrade.md`、`docs/superpowers/`、`/(?<![:\w/-])plans\//`、`decisions-2026-11-13` |
| 历史归档引用 | 确需回溯历史设计过程时，使用 annotated tag 引用 `process-records-final:<原路径>`，不再引用已删计划编号或内部分支前缀 | `/计划\s*0\d\d/`、`/Plan\s+0\d\d/`、`/决策\s*0\d\d(?:\s*#\d+)?/`、`/设计\s*0\d\d/`、`/路线\s*[AB]/`、`advisor/`、`.claude/acceptance` |
| 现行技术栈与机制 | React 19、mitt 事件总线、`scripts/gen-release-notes.mjs` 自动生成发版说明、公平性面板手动导出验证文件 | `/Vue\s*[23]/`、`Vue.prototype.$bus`、`__NOTES_VERSION__`、`陈旧守卫`、`LotteryBackupReminder`、`backup-reminder.ts` |
| 面向外部读者的现状叙事 | 直接说明当前做法与原因，不使用内部 AI 施工单用语、圈号、状态符号或「本轮升级」式临时口吻 | `总控`、`红灯检查`、`漂移检查`、`/STOP\s*条件/`、`Claude Fable`、`superpowers:`、`/[①-⓿❶-➓]/`、`/【(?:已定|请过目)】/`、`/[✅❌]/`、`/本轮(?:从|提供|最明确|升级|继续|无头采样|采样)/` |
