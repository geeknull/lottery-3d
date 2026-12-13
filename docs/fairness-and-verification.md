# 公平性、身份列与验证规格

本文档定义 `lottery-3d` 的随机抽取算法、名单与身份列规则、种子承诺与验证文件格式、开抽前公证卡规范以及已知安全边界。修改相关逻辑前，必须确认旧存档与旧验证文件仍可恢复和验证。

## 核心不变量

1. **名单顺序是算法输入**：抽取前的奖池顺序由名单顺序过滤得出（`src/views/lottery/core/lottery-algorithm.ts` 的 `recomputeRemain`），任何展示或解析逻辑都不得对名单排序。
2. **唯一 ID 向后兼容**：卡片与奖项 ID 由 `createIdAllocator()`（`src/views/lottery/core/lottery-config-users.ts`）按姓名顺序生成。无撞车时固定为 `姓名`、`姓名-2`、`姓名-3`；仅当序号结果与已有名称冲突时继续递增后缀（例如 `张三、张三、张三-2` 生成 `张三、张三-2、张三-2-2`）。引入工号后卡片 ID 仍由姓名生成，以保证已有存档和验证文件不受影响。
3. **撤销不回退随机状态**：`undoLastDraw()` 退回有效中奖人与名额、奖项轮数减一，但**不回退 `rngState`**。被撤销轮次在 `drawLog` 中保留并标记 `undone: true`，另追加一条 `type: 'undo'` 流水，确保随机状态链连续且重抽得到新结果。
4. **单人作废记录奖池去向**：`voidWinner()` 退回 1 个奖项名额，并记录 `type: 'void'` 流水与 `note`（`'退回奖池'` 或 `'不再参与'`）；选「不再参与」时加入 `cardListExcluded`，后续不再进入奖池。
5. **兼容历史小数名额**：旧配置入口允许 `>= 1` 的小数名额或每轮人数，校验与复算（`src/views/lottery/core/fairness-package.ts` 的 `prizeRuleNumber`）保持接受有限数字 `>= 1`，沿用实际抽取循环次数 `Math.min(remaining, everyTimeGet, pool.length)`，不得事后收紧为整数规则。

## 随机算法与抽取规则

- **算法标识**：`mulberry32-v1`（`src/views/lottery/core/lottery-rng.ts`）。
- **状态表示**：单个无符号 32 位整数（`uint32`）。新场次通过 `crypto.getRandomValues` 生成初始 `seed`（不可用时降级为 `Math.random`），`rngState` 初始等于 `seed`。
- **单轮抽取**：`getRandomCard(prize)` 浅拷贝当前有序剩余池 `cardListRemainAll`，记录抽取前的 `rngStateBefore` 与 `poolIds`，循环调用 `rng.nextInt(0, pool.length - 1)` 不放回抽取 `selectCount` 人，写回新的 `rngState`、中奖记录与流水，并立即调用 `setLocalStorage()` 持久化。

## 名单解析与参与者身份列

配置面板支持纯姓名、头像链接与可选身份列（`工号`、`部门`），核心逻辑位于 `src/views/lottery/core/config-store.ts` 与 `src/views/lottery/core/participant-identity.ts`。

### 文件编码与分隔符

- 文本文件导入（`.txt` / `.csv`）经 `decodeTextFile()` 解码：先检测 UTF-16 LE/BE BOM，再按严格 UTF-8（`fatal: true`）解码，失败时按 `gb18030`（GBK 超集）解码。若文本仍含替换字符，界面提示检查编码或另存为 UTF-8。不支持 Big5、Shift-JIS；极少数恰好合法 UTF-8 的 GBK 字节序列会按 UTF-8 解析。表格文件（`.xlsx`）通过按需懒加载解析器读取首表。
- 列分隔符支持半角逗号 `,`、制表符 `\t`（Excel 直接复制粘贴）与全角逗号 `，`。表头模式支持 RFC 4180 带双引号的 CSV 单元格（如含逗号的部门名 `"研发部,平台组"` 与翻倍引号 `""`）。

### 无表头模式与表头模式

1. **无表头模式（旧格式完全兼容）**：当首个非空行不是身份表头时，走 `parseLegacyRoster()`——只切第一个分隔符，第二列匹配 `/^(https?:\/\/|data:image\/|idb:)/` 才识别为头像，否则整行只取第一列姓名。如果检测到多列非头像内容，面板显示黄字提示建议补充表头，不改变解析结果。
2. **粘贴名单**时，首个非空行第一格须为姓名类列名，后面至少一格为工号、部门或头像类列名，才按表头读取。列名与活动文件夹共用 [名单列名表](../src/views/lottery/core/config-store.ts) 中的 `ROSTER_COLUMN_ALIASES`。比较前去掉首尾空白，英文转小写，空格和连字符转下划线。
   - 姓名列支持 `姓名`、`名字`、`员工姓名`、`成员姓名`、`真实姓名`、`用户名`、`name`、`full_name`、`username` 等。
   - 工号列支持 `工号`、`编号`、`员工工号`、`员工编号`、`学号`、`employee_id`、`emp_id`、`staff_id`、`id` 等。
   - 部门列支持 `部门`、`所属部门`、`部门名称`、`组织`、`团队`、`department`、`dept`、`team`、`org`。
   - 头像列支持 `头像`、`头像链接`、`照片`、`avatar`、`photo`、`image` 等。未加引号的 `data:image/` 地址应放在末列，以保留其中的逗号。
   - 解析时忽略未知列和姓名为空的行。缺列按空值处理，空值不写入对象键。
3. **从文件导入名单**时，配置面板先尝试上述粘贴规则。若不匹配，首个非空行含姓名列且至少两格有内容时，也按表头读取。姓名可以位于任意列，如 `工号,员工姓名` 或 `序号,姓名,手机号`。仅一列 `姓名` 且下方有数据时也可识别。
4. **重复工号处理**：工号不作为卡片 ID，因此工号重复仅在配置面板显示黄字警告，不阻止保存。
5. **配置保存格式**：`UserLotteryConfig.version` 保持 `1`。名单条目无头像、工号、部门时存为纯字符串，任一项存在时存为对象。旧版本应用打开含身份列的新配置不会报错，但重新导出时会丢弃身份列，现场应避免混用新旧版本。

### 身份字段的分层展示与导出

| 字段 | 是否进 `configHash` | 是否进种子承诺与验证文件 | 展示与导出行为 |
| --- | --- | --- | --- |
| `employeeId`（工号） | 是（名单中至少一人有工号时才加入 `rosterEmployeeIds`，无工号时哈希输入不变） | 是（v2 承诺上下文写 `[id, name, employeeId]`；验证文件名单仅在有工号时写入非空字符串 `employeeId`） | 3D 卡片 `.details` 优先显示工号（无工号显示卡片 ID）；控制窗、中奖名单面板、喜报图与揭晓横幅读屏文本仅对**重名者**附加 `（工号）` |
| `department`（部门） | 否（修改部门不清空进度） | 否（不进入对外验证文件，缩小敏感信息暴露面） | 3D 卡片 `title` 悬停提示附部门；重名者无工号时后缀回退为 `（部门）` |

- **CSV 导出**：仅当名单中至少一人带工号或部门时，中奖名单 CSV 表头扩展为 `奖项,姓名,工号,部门`（否则保持 `奖项,姓名`），抽奖流水 CSV 在末尾追加两列变为 `时间,操作,奖项,姓名,备注,工号,部门`（按 `winnerIds` 查当前卡片，不修改 `DrawLogEntry` 存储结构）。两种导出均带 UTF-8 BOM，所有单元格均经过 `escapeCsvCell()` 中和公式前缀（`= + - @ \t \r`）并按 RFC 4180 转义。

## 种子承诺与验证文件规格

### 承诺算法与版本

承诺由 `ensureSeedCommit()`（`src/views/lottery/core/lottery-fairness.ts`）在打开公平性面板或首次开始抽奖前异步计算并持久化，已有承诺后保持不变：

| 验证包版本 | `commitmentAlgorithm` | 计算消息与算法 | 适用场景 |
| --- | --- | --- | --- |
| `version: 2`（当前默认） | `sha256-salted` | `SHA-256("lottery-3d-commitment-v2:" + seed + ":" + seedSalt + ":" + commitmentContext)` | 安全上下文（HTTPS / localhost）的新场次 |
| `version: 1`（历史兼容） | `sha256` | `SHA-256("lottery-3d-seed:" + seed)` | 加盐上线前已生成无盐 SHA-256 承诺的旧存档 |
| `version: 1`（降级兼容） | `fnv1a32` | `FNV-1a-32("lottery-3d-seed:" + seed)`（8 位十六进制） | 非安全上下文（如内网 HTTP，缺少 `crypto.subtle`） |

- `seedSalt` 为 32 字节（64 位十六进制）随机盐（`randomSalt()`），防止从公开的 64 位 SHA-256 指纹穷举 `2^32` 种种子。
- `commitmentContext(roster, prizes)` 序列化 `{ roster, prizes }`：名单条目有工号时为 `[id, name, employeeId]`，无工号时为 `[id, name]`；奖项条目为 `[id, name, count, everyTimeGet]`。活动标题、图片、头像、部门和揭晓节奏均不参与承诺。

### 验证文件结构（`VerificationPackage`）

`createVerificationPackage()` 导出纯业务 JSON（深拷贝数组，不随后续操作变异）：

```ts
interface VerificationPackage {
  format: 'lottery-3d-verification'
  version: 1 | 2
  algorithm: 'mulberry32-v1'
  commitmentAlgorithm: 'sha256' | 'fnv1a32' | 'sha256-salted'
  seed: number
  seedSalt?: string // 仅 version 2，64 位小写十六进制
  seedCommit: string
  roster: { id: string; name: string; employeeId?: string }[]
  prizes: { id: string; name: string; count: number; everyTimeGet: number }[]
  drawLog: DrawLogEntry[]
  finalState: {
    rngState: number
    excludedIds: string[]
    prizes: { id: string; countRemain: number; round: number; winnerIds: string[] }[]
  }
}
```

### 离线独立复算流程

`verifyVerificationPackage(value)`（`src/views/lottery/core/fairness-package.ts`）完全不读取当前页面状态，可在另一设备独立运行：

1. 校验包格式、版本、`commitmentAlgorithm`、`seedSalt`（v2 必为 64 位十六进制）、名单/奖项字段及 `employeeId`（缺省或非空字符串）。
2. 按 `commitmentAlgorithm` 复算承诺并比对 `seedCommit`。v1 `fnv1a32` 始终走 FNV 复算；SHA-256 承诺在无 `crypto.subtle` 的非安全上下文直接返回失败，不降级。
3. 校验名单与奖项 ID 无重复，从 `rngFromState(pkg.seed)` 起步逐条重放 `drawLog`：
   - `draw`：核对剩余名额、奖池顺序 `poolIds`、`rngStateBefore`，按规则重抽并比对 `winnerIds`；
   - `void`：核对有效中奖状态及 `note`（`'退回奖池'` / `'不再参与'`），更新排除集合；
   - `undo`：核对最近一轮有效抽奖，退回名额与中奖记录，不回退 RNG 状态。
4. 核对所有 `draw` 记录的 `undone` 标记与 `undo` 流水一一对应。
5. 核对最终 `rngState`、`excludedIds` 以及每个奖项的 `countRemain`、`round`、`winnerIds` 与 `finalState` 完全一致。

## 开抽前公证卡与防泄露设计

公平性面板（`src/views/lottery/components/LotteryFairness.tsx`）与公证卡模块（`src/views/lottery/core/attestation.ts`、`src/views/lottery/core/attestation-png.ts`、`src/views/lottery/components/LotteryAttestation.tsx`）围绕「开抽前公开指纹、活动中保密种子、活动后公开核验」设计：

- **卡片内容**：活动标题、64 位指纹按 8 位一组排成两行（另给前 8 位短码）、名单人数、奖项摘要、绑定范围说明、承诺与随机算法、本机生成时间（附注「本机时间，不能作为公布时间的证明」）与三步核对指引。**严禁在卡片上出现种子、随机盐、参与者姓名或工号。**
- **状态区分**：
  - `pending`（生成中）：按钮置灰。
  - `fnv`（8 位非加密指纹）：禁止出卡，按钮置灰并提示使用 HTTPS 或 localhost。
  - `unsalted`（64 位无盐旧存档）：允许出卡，醒目标注「仅绑定种子，不绑定名单和奖项规则」。
  - `salted`（64 位加盐）：正常卡。
  - 若 `drawLog` 中已存在抽奖记录（`type === 'draw'`，含被撤销轮次），卡片顶部与导出 PNG 页脚均以红字标明「本场已抽 N 轮，此卡不是开抽前凭证」。
  - 彩排模式叠加「彩排，不具效力」水印（全屏与 PNG 均带水印，文件名 `公证卡-彩排-<短码>.png`；正式文件名 `公证卡-<短码>.png`）。
- **三种呈现**：全屏浮层（纯 React 文本渲染）、`@media print` 黑字白底打印样式、纯文字 Canvas 导出 PNG（不画外链图以避免画布污染）。公证卡由主持人在需要公示时主动打开；抽奖进行中（非 `idle`/`presenting`）禁用打开，若面板开启期间双屏控制窗启动抽奖，浮层自动关闭。
- **种子默认隐藏与指纹核对**：公平性面板默认折叠「当前种子」（点击「显示种子」才展开），配有红色全边框风险警示框，导出按钮旁提示「验证数据含种子，活动结束后再分享」。导入外部验证文件后，面板同时展示文件中的分组指纹并提供「核对卡片指纹」输入框（忽略空格与大小写，不一致时精确指出第几组不同）。

## 已知安全边界与局限

- **本地程序无法证明公布时间**：验证通过只说明文件内部承诺、流水与结果自洽且与公证卡指纹一致，无法证明指纹确实在开抽前公布，也无法阻止整份数据与公证卡一同被替换。现场需靠投屏拍照、群聊留痕或打印签字确立公布时间。
- **32 位随机状态的风险边界**：`mulberry32-v1` 的内部状态只有 32 位。加盐承诺阻止了开抽前从指纹反推种子，但若活动中途泄露种子、验证文件，或对手在公开名单前提下收集前几轮中奖人并在本地穷举 `2^32` 状态空间，理论上可预测后续轮次。因此在活动全部结束前不要投屏种子或分享验证文件；如未来需要抗中途预测，需单独立项升级为 256 位密码学计数器流（如 `sha256-ctr-v1`）并保留 `mulberry32-v1` 历史复算兼容。
- **已知展示缺口**：
  - 名单只填部门未填工号时，重名卡片在舞台 `.details` 上仍显示卡片 ID（如 `陈静-2`），部门仅在悬停提示及中奖/导出位置展示；
  - 抽奖历史时间线面板 UI 当前只显示姓名（其导出的流水 CSV 已包含工号与部门列）。
