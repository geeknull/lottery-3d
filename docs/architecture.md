# 架构与 3D 舞台设计

本文描述 `lottery-3d` 当前的模块边界、抽奖控制流、舞台生命周期、舞台外观系统、头像生成、双屏遥控、独立彩排、现场检查与发版说明自动化机制。

## 模块分层与依赖边界

`lottery-3d` 是纯前端 React 19 + TypeScript（strict）+ three.js `CSS3DRenderer` 应用，源码位于 `src/views/lottery/` 下三个目录：

| 目录 | 职责 | 依赖约束 |
| --- | --- | --- |
| `src/views/lottery/core/` | 抽奖算法、状态机、命令编排、持久化、公平验证、双屏通信、外观与主题状态、头像与音频 | 可被 `components/` 引用；纯逻辑模块尽量不依赖 `lottery-config.ts` 单例以便单测 |
| `src/views/lottery/stage/` | 场景目录、生命周期、只读展示数据、统一驱动与分组 | 控制器经 `StageDriver` 调度演出，宿主注入显示数据 |
| `src/views/lottery/scenes/` | 各画布舞台的绘图与动效 | 只消费画面数据，不接触抽奖算法、存档、音频或浏览器事件 |
| `src/views/lottery/3d/` | CSS3D 场景初始化、镜头计算、布局变换、旋转与揭晓动画、卡片 DOM 构建 | 通过 `SceneData`（`src/views/lottery/3d/3d-scene-data.ts`）注入数据，**不反向 import `lottery-config.ts`** |
| `src/views/lottery/components/` | React 界面组件、抽屉/弹窗面板、事件接线与错误边界 | 通过 `useSyncExternalStore` 订阅运行状态、主题与外观；通过 `dispatchLotteryCommand` 触发抽奖动作 |

入口挂载（`src/main.tsx`）在根部包裹 `LotteryErrorBoundary`（`src/views/lottery/components/LotteryErrorBoundary.tsx`），作为 React 渲染异常的最后防线：发生渲染错误时展示可刷新的提示页，不修改任何已保存数据。由于错误边界只能捕获渲染期异常，`src/views/lottery/core/lottery-config.ts` 等模块顶层初始化路径必须保证永不抛错。

`src/App.tsx` 按 URL 查询参数分流主界面与副屏：

- 默认或 `?mode=display`：正式舞台（`Lottery`）。
- `?mode=rehearsal`：独立彩排舞台（同样渲染 `Lottery`，由 `src/views/lottery/core/rehearsal.ts` 隔离状态）。
- `?mode=control&session=<id>`：双屏控制窗（`LotteryControl`）。

## 运行状态与统一命令流

`src/views/lottery/core/lottery-status.ts` 中的 `phase` 是唯一的权威运行状态，粗粒度的 `wait / running / init` 与 `spin-change` 事件均从它派生：

```mermaid
stateDiagram-v2
    [*] --> init
    init --> idle: 场景就绪
    idle --> preparing: 开始抽奖
    presenting --> preparing: 开始下一轮
    preparing --> spinning: 布局与倒计时完成
    spinning --> revealing: 停止并锁定保存唯一结果
    revealing --> presenting: 揭晓完成或跳过
    presenting --> revealing: 重放同一份结果
    idle --> transitioning: 切换场景或形态 / 选奖 / 视角复位
    presenting --> transitioning: 切换场景 / 分组近景 / 视角复位
    transitioning --> idle: 布局完成
    transitioning --> presenting: 分组或复位完成
```

- **唯一命令入口**：本地按钮、键盘快捷键（`src/views/lottery/core/lottery-shortcuts.ts`）与双屏控制窗全部通过 `dispatchLotteryCommand`（`src/views/lottery/core/lottery-controller.ts`）派发 `LotteryCommand`（`src/views/lottery/core/lottery-commands.ts`），接线层不自行判断阶段或直接调用算法与 3D 接口。
- **停止先落盘后演出**：`stop()` 在第一个 `await` 前同步将阶段切为 `revealing` 以挡住任何来源的并发重复停止；随后只调用一次 `getRandomCard()` 抽取结果并立即持久化，再播放减速与飞卡演出。
- **跳过与重放不碰随机流**：`skipReveal` 与 `replayReveal` 只使用已保存的 `RevealResult`，不接触随机数发生器。跳过时先撤销当前 `presentation` 所有权再 `abort()`，避免旧 Promise 随后完成时二次公布结果或覆盖新阶段。
- **作废与撤销即时失效展示**：`getLastReveal()` 校验对应流水记录未被撤销且所有赢家仍在奖项有效中奖列表中；一旦作废或撤销，页面返回待机画面（经典和星光名片回到平铺）并清除无效的中奖聚焦状态。
- **轮播与倒计时取消安全**：`src/views/lottery/core/lottery-showcase.ts` 通过单调递增的 `generation` 与 `layoutOwner` 管理轮播所有权；新命令停止轮播后，旧布局即使完成也无权改动阶段。拖拽、滚轮、复位视角或被拒绝的开抽与重放指令通过 `stopShowcase({ finish: true })` 把卡片和相机送到目标位置，恢复拖动。新布局或揭晓接手时仍取消旧动画，从当前位置过渡。开抽前的 3-2-1 倒计时通过 `AbortSignal` 取消。

- **全场呐喊只发停止命令**：`src/views/lottery/core/shout-mic.ts` 接入话筒并只输出音量，`src/views/lottery/core/shout-meter.ts` 把音量换算成进度，按现场底噪自动调整门槛。`LotteryShout`（`src/views/lottery/components/LotteryShout.tsx`）在满格时派发一次 `stop`，与按钮走同一条路径，不接触随机数。关闭玩法或话筒断开时释放话筒。

### 全局快捷键边界

`useLotteryShortcuts` 监听全局按键：空格 / `PageDown` / `PageUp` / `Enter` / `B` 触发 `toggleDraw`（适配常见翻页笔），`F` 切换全屏，`R` 执行视角复位。以下场景自动屏蔽快捷键：

- 存在输入控件焦点（`input`、`textarea`、`select`、`contenteditable`、`[role="textbox"]`）；
- 用键盘把焦点移到按钮或链接上时，空格与 `Enter` 保留原生激活行为。鼠标或触摸点过按钮后焦点会立即释放，下一次空格仍用于抽奖；
- 任意模态面板、确认框、过期提示或 `[role="dialog"]` / `[aria-modal="true"]` 打开时。

## 同一套抽奖流程如何切换舞台

`src/views/lottery/stage/host.ts` 持有当前舞台。待机或定格时改外观走 `applyScene`，选奖走 `selectPrize`，两者都先进入 `transitioning`。加载选中的分块后释放旧舞台，异步回调按挂载版本失效。只有宿主卸载才销毁抽奖流程。定格时换场复用仍有效的 `RevealResult` 和组号，不写流水、不重复播放中奖音效。分块不可用时优先保留已有舞台，首次加载失败则回到经典舞台并提示。

画布舞台经 `src/views/lottery/stage/data.ts` 取得只读显示字段。开抽时固定候选名单，重名按完整名单加工号或部门。画面可以循环显示部分候选人，实际抽取仍使用完整有序奖池。`src/views/lottery/stage/canvas.ts` 管理画布、缩放、帧时钟和取消信号。待机限速，持续慢帧时降低分辨率和装饰密度，定格后停止连续绘制。系统减少动态效果时直接定格。超过 12 人用文字总榜，分组后继续使用场景专属构图。

新增画布场景时在 `src/views/lottery/stage/catalog.ts` 登记稳定 ID 与名称，在 `src/views/lottery/stage/registry.ts` 注册动态加载器，在宿主选择默认控件配色，并同步导入工具的允许列表。下架舞台时在同一文件的 `RETIRED` 里指定替代舞台，旧偏好和旧活动文件夹才能继续使用。外观抽屉的缩略图只绘制一次示例数据。

## 经典和星光名片的 3D 场景生命周期与渲染管线

两套姓名卡舞台由 `isCardScene` 识别。彼此切换时宿主保留 CSS3D 实例、卡片和相机，只挂载或释放星光名片的光效。离开姓名卡舞台时先清理光效及订阅，再释放场景租约。

`src/views/lottery/3d/evolution-lighting.ts` 在原有动画循环中读取相机投影，拖拽和缩放只更新高光层的变换。形态、演出状态、尺寸或偏好变化时才调用 `src/views/lottery/3d/evolution-art.ts` 重绘装饰。名单达到 500 人时减少装饰并停用背景动效。

大名单在星光名片球面上由 `src/views/lottery/3d/evolution-sphere.ts` 轮换显示，每次最多 300 张。球面坐标可以复用，卡片 ID、索引和奖池顺序不变。刹停后冻结背景，中奖卡不受批次限制。切回经典舞台时恢复全员球面坐标。

`Lottery3d`（`src/views/lottery/components/Lottery3d.tsx`）通过宿主调用 `createLotteryScene(sceneData)`（`src/views/lottery/3d/3d.ts`）并持有租约对象：

- **租约隔离**：每次 `init` 递增 `generation`；卸载时只有持有当前 `generation` 的清理函数才会执行 `dispose()`，防止 React StrictMode 的旧清理回调销毁新挂载的场景。
- **完整销毁**：`dispose()` 依次停止 `requestAnimationFrame` 循环、清理待机环绕监听、移除 `resize` 监听与 `ResizeObserver`、停止并清空 `tweenGroup` 中的所有 Tween（先 `stop()` 令等待者 settle 再 `removeAll()`）、释放 `TrackballControls` 与 CSS3D DOM、清空布局缓存和 `SceneData`。
- **单帧绘制去重**：`render()`（`src/views/lottery/3d/3d-core.ts`）仅置位脏标记，主动画循环在更新 Tween、控件与待机环绕后统一执行一次 `flushRender()`，消除同帧重复绘制。`getRenderStats()` 暴露请求次数、实际绘制次数与帧计数，供诊断与性能采样使用。
- **单时钟布局与大名单优化**：卡片布局切换由单条进度 Tween 驱动所有卡片插值，避免同时维护 `2N` 条 Tween。名单达到 500 人及以上时，容器添加 `is-large-roster` 类名，简化非中奖卡的阴影与发光，全部参与者仍保留在场景中。
- **中奖演出与分组展示**：
  - 旋转通过公转相机实现（`src/views/lottery/3d/3d-action.ts`），复用全部卡片矩阵，只变更单个相机容器变换。
  - 名单达到 500 人且停止前连续两个旋转帧间隔超过 100 毫秒时，跳过整球减速和停顿，隐藏背景卡，只让中奖卡飞入。重放仍按设定节奏演出，下一轮重新测量。
  - 揭晓顺序为：平滑加速（`spinAt` smoothstep 积分）→ 连续 Hermite 减速归正 → 短暂停顿 → 按行错峰飞出 → 镜头聚焦定格。中奖卡使用实底与可换行姓名，奖项标题置顶不遮挡舞台，非中奖卡淡化，短暂彩带限制在左右边缘并快速退场。
  - 奖项支持两档揭晓节奏（`src/views/lottery/3d/stage-motion.ts`）：`standard`（简洁，停顿 220 ms / 飞卡 720 ms / 镜头 900 ms）与 `ceremonial`（隆重，停顿 500 ms / 飞卡 1050 ms / 镜头 1250 ms，减速与错峰同步拉长）。旧配置缺省简洁，不从奖项名称或人数猜测等级；节奏在 `start()` 时锁定，重放沿用结果快照，且不参与配置指纹或验证文件；系统「减少动态效果」与跳过演出优先于两档时序。
  - 多人中奖先展示总览，再由主持人按组切换近景。单组上限为 `WINNER_GROUP_SIZE = 6`，按均匀分组切分（例如 10 人分为 5 + 5，13 人分为 5 + 4 + 4）。
  - 视角复位（`resetCameraView`）保留当前布局与中奖展示；窗口缩放或奖项栏位置变化时通过 `syncSceneLayout` 重算相机适配距离。
  - 星空背景（`src/views/lottery/components/LotteryStarfield.tsx`）采用 140 颗 Canvas 粒子，在 `presenting` 阶段停止运动，并在系统开启「减少动态效果」（`prefers-reduced-motion: reduce`）时全局覆盖倒计时、旋转、减速、飞卡、分组、环绕与星空动效。

## 舞台外观、主题与顶栏结构

抽屉优先显示全场和按奖项选择的场景。「布局设置」和「高级设置」默认收起，仅两套姓名卡舞台提供「3D 形态与动效」。展开分组不写入偏好，改动外观不清空抽奖进度。

界面配色默认使用宿主按场景推荐的主题。手选预设后，即使与当前推荐色相同，换场也继续使用这套配色。仅自定义色槽时，未覆盖的部分仍随场景切换。「高级设置」中的「跟随场景」由 `followSceneTheme()` 移除预设和自定义颜色，立即应用当前推荐色。

- **主题配色与三色槽自定义颜色**（`src/views/lottery/core/lottery-theme.ts`、`src/views/lottery/core/custom-colors.ts`、`src/views/lottery/core/lottery-theme.scss`）：主题 ID 保存在 localStorage 的 `___lottery_theme___`，「高级设置」采用「风格 × 精选配色」二级选择（先选 `简约实体` / `剧场光影` / `霓虹赛博`，再从该风格的 4 套精选配色中挑选，跨风格切换时按相近色系衔接并记住会话内上次所选），共十二套：简约实体（`paper` 宣纸素白、`slate` 晴空雾灰、`crimson` 朱红纸金、`obsidian` 曜石素黑，纯净哑光底、默认关闭星空与舞台光晕）、剧场光影（`cyan` 深空极光、`festive` 盛典红金、`violet` 星云紫金、`emerald` 翡翠鎏金）以及霓虹赛博（`classic` 经典赛博，两套姓名卡舞台默认、`amber` 琥珀终端、`synthwave` 霓虹品红、`matrix` 矩阵翠绿，纯黑虚空、锐利霓虹卡边、选中奖项四边流光与圆形 HUD）。抽屉内另提供默认折叠的「自定义颜色」面板（保存在 `___lottery_custom_colors___`，开放 `stageBg` 舞台底色、`accent` 强调色与 `winnerBg` 中奖卡色三个独立色槽，支持预设色、系统取色盘与一键恢复默认；点选任意预设配色或切换风格时自动覆盖清空自定义颜色）：由 `deriveCustomColorVars()` 按底色自动判定明暗模式并派生满足 WCAG 对比度的卡片、按钮、文字、边框、彩带与喜报色板，不参与 `configHash` 且不清空进度。
- **舞台外观偏好**（`src/views/lottery/core/stage-appearance.ts`）：保存在 `___lottery_appearance___`，由右侧无遮罩抽屉 `LotteryAppearanceDrawer`（`src/views/lottery/components/LotteryAppearanceDrawer.tsx`）实时控制：
  - `sceneId` 控制全场，`sceneByPrize` 按奖项 ID 覆盖。无外观记录默认 `corona`，旧记录缺少场景字段则保留 `original`。两者均不参与配置指纹。
  - `idleLayout` 控制两套姓名卡舞台的开场与待机默认 3D 舞台形态，支持 `sphere`（默认）、`helix`、`grid`、`table`。
  - `autoShowcase` 控制两套姓名卡舞台的开场自动轮播（默认 `true`，按 `sphere → helix → grid → table` 每形态停留 6 秒，相机移动 1.5 秒，卡片错峰变形共 3 秒。拖拽、滚轮、复位视角或发起抽奖时轮播自动停止。系统启用减少动态效果时不自动启动）。
  - `prizeDock`（奖项列表位置：`bottom` 默认 / `left` / `top`）、`actionDock`（操作栏位置：`bottom` 默认 / 仅 `prizeDock === 'left'` 时可选 `with-prizes`）、`titleAlign`（标题位置：`center` 默认 / `left` / `hidden`；顶部奖项模式会自动将居中标题避让至左上）。
  - `backdropStars`（默认 `auto`）：背景星空独立开关，支持 `auto`（跟随主题）、`on`（强制开启）与 `off`（强制关闭），可在任意风格下按场地需求叠加或关闭 Canvas 星空粒子。
  - `focusMode`（默认 `true`）：抽奖与揭晓时淡隐外围控件。
  - `idleSway`（默认 `true`）：平铺墙待机时通过容器属性 `data-table-sway` 驱动纯 CSS GPU 轻晃动，不改动相机也不触发 `renderer.render`，大名单（≥ 500 人）、拖拽或减少动态效果下自动停稳。
- **球体待机环绕**（`src/views/lottery/3d/idle-orbit.ts`）：处于 `sphere` 布局且 `phase === 'idle'` 时，镜头约每 3 分钟缓慢环绕一圈；拖拽、滚轮或显式视角复位会暂停环绕，仅在重新完成一次球体布局后才重新允许。
- **顶栏组织**（`src/views/lottery/components/Lottery.tsx`）：右上角常驻背景音乐、抽奖音效（独立静音开关）、双屏控制、全屏、舞台外观、配置六个高频入口，其余能力（数据导入 Skill、现场检查、独立彩排、可验证公平性、抽奖历史、GitHub 源码）收拢于「更多工具」下拉菜单。
- **背景音乐与抽奖音效**分别开关，共用 `lottery-music-synth.ts` 的播放逻辑。开启内置配乐后由配乐接管抽奖节拍。上传的音乐优先循环播放，独立音效只在倒数和定格时加入打击乐。
  - `src/views/lottery/core/music-presets.ts` 定义五首配乐和舞台映射。默认 `auto` 根据宿主实际挂载的场景选曲，按奖项换场和加载失败回退也会同步。固定曲目时忽略场景变化。
  - 「临界心跳」由 `lottery-heartbeat.ts` 合成，蓄势 1.2 秒。恒星日冕搭配该曲时通过 `StageDriver.heartbeat` 绘制倒数光圈，与声音共用 `heartbeat-timing.ts` 的节拍。其余四首按 `scores/score.ts` 编排，蓄势 0.8 秒。关闭倒计时或启用减少动态效果时直接滚动。
  - 停抽先进入 `revealing`，结果保存后才奏响揭晓段。只有从 `revealing` 进入 `presenting` 才庆祝，定格 5.5 秒后回到暖场。换场和翻组不会重播。「试听一轮」独立播放各段，不执行抽奖命令。
  - `src/views/lottery/core/stage-instruments.mp3` 取自 [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE/tree/440300901dfe9275fd84e0b7763af1f8443ae62e)（CC0）。22 个单音经裁剪、响度调整、首尾淡化后，按 `SAMPLES` 顺序拼接为 32 kHz 单声道 MP3，约 535 KiB。替换采样需同步核对各组的起点、单音长度和音高。离线缓存包含此文件，加载或解码失败时用合成音色继续演奏。

## 头像生成与防白屏策略

`src/views/lottery/core/avatar-styles.ts` 提供四个内置生成款头像风格（仅在名单条目未提供自定义头像链接时使用）：

| 风格 ID | 名称 | 特性 |
| --- | --- | --- |
| `letter-rich` | 渐变首字（默认，也是大名单降级目标） | 宝石色调渐变底与首字 |
| `fun-emoji` | 表情 | 静态内置 `@dicebear/collection` `funEmoji` |
| `letter` | 纯色首字 | 由 `src/views/lottery/core/avatar.ts` 生成，同时作为异常兜底 |
| `bottts` | 机器人（标记 `heavy: true`） | 静态内置 `@dicebear/collection` `bottts` |

- **大名单降级**：当名单人数超过 `AVATAR_HEAVY_WARN = 500` 且选用重风格时，配置面板给出性能黄字提示；勾选「大名单自动用轻量头像」（`avatarAutoDowngrade`）后，`resolveStyle()` 在建卡时自动降级为 `letter-rich`，面板仍保留用户所选风格。`avatarStyle` 与 `avatarAutoDowngrade` 不参与 `configHash`，切换风格不清空抽奖进度。
- **首字头像用 CSS 绘制**：姓名卡遇到两种首字头像时，由 `src/views/lottery/3d/3d-card-element.ts` 直接画出底色和文字，不为每人创建一张 SVG 图片。SVG 图片各不相同，数千张同时上屏会占用大量内存并拖慢每一帧。其他位置仍使用同一份 SVG。
- **Unicode 与 SVG 安全**：`avatarInitial()`（`src/views/lottery/core/avatar.ts`）使用 `Array.from()` 按码点取首字（兼容 Firefox 114，不使用 `Intl.Segmenter` 或 `String.prototype.toWellFormed`），将孤立代理字符（`/\p{Cs}/gu`）替换为 `?` 并转义 `&`、`<`、`>` 为 XML 实体，避免以 emoji、扩展区汉字或特殊符号开头的姓名在 `encodeURIComponent` 或 SVG 解析时抛错白屏。`generateAvatarFor()` 采用两层 `try/catch`，任何风格异常均回退纯色首字直至 `'?'`，保证永不抛出异常。

## 双屏遥控架构

双屏面向「一台电脑接大屏投影 + 主持人笔记本扩展屏」的离线现场，不依赖后端，明确不支持跨设备遥控。

- **单一权威模式**：展示窗是唯一执行端，持有随机状态、算法、3D 舞台与持久化；控制窗（`src/views/lottery/components/LotteryControl.tsx`）仅渲染展示窗广播的只读 `StateSnapshot`（`src/views/lottery/core/lottery-snapshot.ts`），并将用户操作发回展示窗执行。
- **实例隔离配对**：每个展示窗加载时生成独立 `displaySessionId`，通过 `BroadcastChannel('lottery-3d-sync:' + sessionId)` 通信（`src/views/lottery/core/lottery-sync.ts`）。双屏要求同一台电脑、同一浏览器、同源页面（不同端口属于不同源，无法互通）。打开控制窗时经 URL 传递 `?mode=control&session=<id>`，因此复制标签页不会串台，展示窗刷新后需重新打开控制窗配对。
- **心跳与消息校验**：双方每 `3000 ms` 发送一次 `heartbeat`，超过 `8000 ms` 无有效消息判定断开。所有入站消息必须通过 `isValidSyncMessage()` 结构校验后才生效，防止线上发布窗口期两端版本不一致导致控制窗白屏。
- **展示窗自动精简**：控制窗连上后，展示窗自动隐藏本地操作按钮并显示「退出双屏控制」；控制窗断开后自动恢复单屏操作。
- **控制窗命令范围**：支持选奖、开始/停止、跳过动画、重放揭晓、中奖总览与分组切换、视角复位、查看最近一轮中奖名单（重名者带身份后缀）。作废、撤销、配置修改、历史导出和进度恢复保留在展示窗操作。

## 独立彩排与现场检查

- **独立彩排**（`?mode=rehearsal`）：沿用正式配置的只读副本，在内存中初始化独立随机流，跳过所有正式进度的读取、写入、清空与多窗口过期检查，不连接正式双屏频道，页面刷新即重置彩排状态。
- **现场检查**（`src/views/lottery/components/LotteryPreflight.tsx`、`src/views/lottery/core/preflight.ts`）：开场前从「更多工具 → 现场检查」进入，检查五项真实运行证据：
  1. **音频**：播放真实自定义音乐或 Web Audio 合成音，浏览器播放成功后仍需现场人员点击确认听到外放声音才标记就绪。
  2. **奖品图与头像**：以最大并发 8 真实加载配置中的 `idb:` 与外链图片（7 秒超时）。
  3. **离线资源**：核对 Service Worker 是否控制当前页面，以及入口页与脚本/样式是否命中 `CacheStorage`（开发服务器会提示未受离线服务控制）；外链图片未缓存时会明确提醒。
  4. **本地存储**：探针测试 localStorage 可写性、检测 `navigator.storage.persisted()` 与 `estimate()`、核对 `___lottery___`、`___lottery_config___` 与 `___lottery_rejected___` 字符数（阈值 `4_000_000`）及配额占用（阈值 `80%`）。`navigator.storage.persist()` 仅在用户点击「申请持久保存」时调用，不在加载时自动弹窗。
  5. **双屏连接**：依据真实控制窗心跳状态判定。

## 发版说明自动化

`scripts/gen-release-notes.mjs` 在 CI 执行 `pnpm build` 前自动生成 `public/release-notes.json`（随构建产物发布到 `dist/`，不提交回仓库、不打 Git tag）：

- `version`：当前仓库总提交数（`git rev-list --count HEAD`，单调递增）。
- `build`：当前短 SHA（`git rev-parse --short HEAD`）。
- `breaking`：推送范围内是否包含破坏性提交（提交标题含 `type!:` / `[breaking]` 或正文含 `BREAKING CHANGE:`），默认 `false`。
- `notes`：本次推送范围 `BEFORE..AFTER` 内去重后的非合并提交标题（最多 8 条；无有效 `BEFORE` 时回退最近 8 条）。
- 仓库内提交的 `public/release-notes.json` 为本地开发占位文件（`version: "dev"`、`breaking: false`、`notes: []`）。
- **PWA 分级更新**（`src/views/lottery/core/pwa-update.ts`、`src/views/lottery/components/LotteryUpdateBanner.tsx`）：Service Worker 发现新版本进入等待态时实时拉取 `release-notes.json`（`cache: 'no-store'`）：
  - **普通更新（`breaking: false`）**：后台静默激活新 Service Worker，不弹窗、不强刷当前页（不打断抽奖、音频与双屏），下次刷新或重新打开自动生效；
  - **破坏性更新（`breaking: true`）**：保持新 Service Worker 在等待态不自动激活，弹出 `LotteryUpdateBanner` 等待主持人确认；若本场已抽过奖升级为警示态，提醒抽完并导出备份后再更新；
  - **离线兜底**：拉取失败时保守跳过，既不误激活也不打扰现场。
