# 活动文件夹导入规范

本文档定义 `lottery-3d` 的**活动文件夹**目录结构、字段约定与增量覆盖规则。该规范由浏览器端「导入活动文件夹」入口与配套数据准备 Skill 共同遵守。

## 核心原则：一次性导入，放什么就覆盖什么

活动文件夹是一个普通本地目录（文件夹名任意），**仅支持一次性快照导入，不支持持续监听本地目录**，且内部所有文件与子目录均可选：

- **一次性写入并断开关联**：确认导入后，浏览器一次性将配置与压缩后的离线图片/音乐写入本地存储（`localStorage` + `IndexedDB`），随后与原文件夹彻底断开联系。后续修改原文件夹不会自动同步，移动或删除原文件夹也不会影响舞台中的正式数据与开抽前公证卡；如需更新，重新拖入文件夹即可。
- **存在某项文件或字段**：用本次目录中的内容覆盖浏览器中对应的设置。
- **未放入某项文件或字段**：保持浏览器当前已保存的设置不变。

例如：

- 只放 `roster.csv` 与 `avatars/`：仅更新名单和员工头像，保留当前标题、奖项、主题与音乐。
- 只放 `avatars/` 或 `prizes/`：按当前生效的名单或奖项匹配替换图片，不改动配置指纹，也不清空已抽进度。
- 只放 `bgm.mp3`：仅替换自定义背景音乐，不影响已抽进度。
- 只放 `event.json`（其中只写 `theme` 或 `appearance`）：仅按字段更新舞台外观或主题配色。

导入前界面会弹出变更预览，逐项列明将覆盖的模块、保持不变的模块、图片匹配结果以及是否会重置抽奖进度，确认后才执行写入。

## 标准目录结构

```text
my-event/
├── event.json          # 可选：活动元信息与偏好设置（字段级合并）
├── prizes.csv          # 可选：奖项表（也支持 prizes.xlsx，按需懒加载解析）
├── roster.csv          # 可选：抽奖名单（也支持 roster.txt、roster.xlsx）
├── prizes/             # 可选：奖品图目录（png / jpg / jpeg / webp / gif / avif）
├── avatars/            # 可选：员工头像目录（png / jpg / jpeg / webp / gif / avif）
└── bgm.mp3             # 可选：自定义背景音乐（支持 mp3 / wav / ogg / m4a / aac / flac）
```

扫描目录时会自动忽略 `.DS_Store`、`Thumbs.db`、`desktop.ini`、`__MACOSX/` 及以 `.` 开头的隐藏文件。

## 文件格式说明

### `event.json`（可选）

JSON 对象，所有字段均可选，未出现的字段保持当前配置不变：

```json
{
  "headerTitle": "2026 年度盛典抽奖",
  "theme": "festive",
  "musicPreset": "auto",
  "sound": true,
  "countdown": true,
  "avatarStyle": "letter-rich",
  "avatarAutoDowngrade": true,
  "appearance": {
    "sceneId": "corona",
    "sceneByPrize": { "特等奖": "fireworks" },
    "idleLayout": "helix",
    "autoShowcase": true,
    "prizeDock": "bottom",
    "actionDock": "bottom",
    "titleAlign": "center",
    "focusMode": true,
    "idleSway": true
  }
}
```

| 字段 | 类型与取值 | 是否参与配置指纹 | 说明 |
| --- | --- | --- | --- |
| `headerTitle` | 非空字符串 | 是 | 活动标题 |
| `prizes` | `PrizeConfig[]` | 是（名称/总数/每轮人数） | 奖项列表；目录中若同时存在 `prizes.csv` / `prizes.xlsx`，以表格文件为准 |
| `roster` | `(string \| RosterEntry)[]` | 是（顺序/姓名/工号） | 名单列表；兼容直接放入导出的 `抽奖配置.json`。目录中若同时存在 `roster.*`，以名单文件为准 |
| `avatarStyle` | `letter-rich` / `fun-emoji` / `letter` / `bottts` | 否 | 未提供自定义头像时的默认生成风格 |
| `avatarAutoDowngrade` | 布尔值 | 否 | 大名单（超过 500 人）自动改用轻量首字头像 |
| `theme` | `paper` / `slate` / `crimson` / `obsidian` / `cyan` / `festive` / `violet` / `emerald` / `classic` / `amber` / `synthwave` / `matrix` | 否 | 主题配色 |
| `customColors` | `{ stageBg?, accent?, winnerBg? }`（各项为 `#RRGGBB` 或 `null`）或 `null` | 否 | 自定义三色槽（舞台底色 / 强调色 / 中奖卡色；设为 `null` 恢复主题默认） |
| `appearance` | `Partial<StageAppearance>` | 否 | 舞台外观偏好（含 `backdropStars: auto \| on \| off`），按子字段合并 |
| `musicPreset` | `auto` / `game-show` / `neon-party` / `neo-chinese` / `gala` / `film` | 否 | `auto` 跟随舞台，指定曲目后换场保留 |
| `sound` | 布尔值 | 否 | 抽奖音效开关 |
| `countdown` | 布尔值 | 否 | 开抽前 3-2-1 倒计时开关 |
| `musicFile` | 字符串（相对路径） | 否 | 显式指定目录内的背景音乐文件（如 `music/opening.mp3`） |
| `clearCustomMusic` | 布尔值 | 否 | 显式设为 `true` 且未提供新音频文件时，清除已有自定义音乐并回到内置动态曲风 |

`appearance.sceneId` 设置默认舞台。可选 `corona`（恒星日冕）、`evolution`（星光名片）、`mobius`（剧院启幕）、`lantern`（万家灯火）、`landscape`（千里江山）、`corridor`（无限光廊）、`newspaper`（头版时刻）、`fireworks`（海港焰火）、`double-helix`（万人现场）、`departures`（登机时刻）、`neon-street`（霓虹夜街）、`capsule`（幸运扭蛋）、`original`（经典）。`idleLayout` 仅控制经典和星光名片的待机形态。「剧院启幕」和「万人现场」分别沿用原「莫比乌斯环」和「声浪双螺旋」的 ID。旧文件里已下架的 `photo-wall`（全员合影）换成星光名片，`golden-fan`（金扇）换成剧院启幕。已有活动的全场场景和按奖项设置都会生效，无需改文件。

`appearance.sceneByPrize` 可让指定奖项优先使用独立舞台。示例中特等奖使用海港焰火，其余奖项使用恒星日冕。键为奖项 ID，通常就是奖项名称，重名时按表格顺序加 `-2`、`-3` 等后缀并跳过已用 ID。导入时会对照预览中勾选后的奖项表校验。**提供该字段会替换整份奖项舞台设置**，写 `{}` 可清空，省略则保留现有设置。

### `prizes.csv` / `prizes.xlsx`（可选）

UTF-8、UTF-16 或 GBK/GB18030 编码，支持标准带双引号的 CSV 单元格与多行按原序解析：

```csv
名称,总数,每轮抽取,揭晓节奏,奖品图
特等奖,1,1,隆重,特等奖.png
一等奖,3,1,隆重,prizes/一等奖.png
二等奖,10,5,简洁,
三等奖,20,10,简洁,
```

| 列含义 | 支持表头（英文不分大小写） | 必填与默认值 |
| --- | --- | --- |
| 奖项名称 | `名称`、`奖项`、`奖项名称`、`奖品`、`name`、`prize` | 必填，非空 |
| 总数量 | `总数`、`数量`、`名额`、`总名额`、`count`、`total` | 必填，大于等于 1 的有效数字 |
| 每轮抽取 | `每轮抽取`、`每轮`、`每次抽取`、`单轮人数`、`every_time_get`、`everyTimeGet`、`per_round` | 可选，默认 `1` |
| 揭晓节奏 | `揭晓节奏`、`节奏`、`presentation` | 可选；支持 `简洁`/`standard`（默认）、`隆重`/`ceremonial` |
| 奖品图 | `奖品图`、`图片`、`img`、`image` | 可选；支持 `prizes/` 下文件名/相对路径、`http(s)://` 或 `data:image/` |

### `roster.csv` / `roster.xlsx` / `roster.txt`（可选）

严守文件原始行顺序，不进行排序（名单顺序直接决定随机抽取映射与配置指纹）。

```csv
姓名,工号,部门,头像
张伟,E001,"研发部,平台组",E001.jpg
张伟,E002,市场部,avatars/E002.png
李娜,E003,设计部,
```

- 支持自动识别 UTF-8、UTF-16 与 GBK/GB18030 编码，支持标准 RFC 4180 带双引号单元格。
- 表头支持中文和英文。常见列名有 `员工姓名`、`员工工号`、`所属部门`、`头像`、`name`、`employee_id`、`department`、`avatar`。完整别名见 [名单列名表](../src/views/lottery/core/config-store.ts) 中的 `ROSTER_COLUMN_ALIASES`。
- 首个非空行含姓名列且至少两格有内容时，姓名可以放在任意列。对于 `序号,姓名,手机号`，只读取姓名。第一行只有一列 `姓名` 且下方有数据时，也按表头读取。
- 头像列在活动文件夹导入中除支持 `http(s)://`、`data:image/` 与 `idb:` 外，还支持指向 `avatars/` 目录的文件名或相对路径（如 `E001.jpg` 或 `avatars/E001.jpg`）。
- 若未提供表头，兼容每行一个姓名的纯文本名单（`roster.txt`）。

### `prizes/` 与 `avatars/` 图片自动配对规则

目录内图片导入时会在浏览器本地压缩并存入 IndexedDB（`lottery-images` 库），配置 JSON 中仅保留 `idb:` 短引用，不占用 `localStorage` 5MB 配额，且支持 PWA 离线展示。

- **奖品图匹配优先级**：
  1. `prizes.csv` / `event.json` 中显式填写的文件名或相对路径；
  2. `prizes/<奖项名称>.<扩展名>`（忽略文件名首尾空白与扩展名大小写）。
- **员工头像匹配优先级**：
  1. 名单 `头像` 列显式填写的本地文件名或相对路径；
  2. `avatars/<工号>.<扩展名>`（工号优先，彻底避免重名混淆）；
  3. `avatars/<姓名>.<扩展名>`（仅当该姓名在名单中**唯一无重名**时生效；存在重名时自动跳过并在导入预览中提醒改用工号命名或显式指定头像列）。

### 背景音乐（可选）

首次使用默认按[舞台选曲](event-guide.md#选择配乐)。增量导入时省略 `musicPreset` 会保留现有选择，写入 `"auto"` 可恢复自动选曲。要固定配乐，可选 `game-show`（临界心跳）、`neon-party`（全场沸腾）、`neo-chinese`（山河鼓鸣）、`gala`（鎏金序曲）或 `film`（时光快门）。旧文件中的曲目 ID 继续有效。

自定义音乐优先播放，单独修改 `musicPreset` 不会清除它。以下任一方式可将音频写入本机音乐库（`lottery-music` IndexedDB）。

1. 在 `event.json` 中通过 `musicFile` 指定相对路径；
2. 根目录放置名为 `bgm.<mp3|wav|ogg|m4a|aac|flac>` 的音频文件；
3. `music/` 子目录下放置单个音频文件。

## 安全与离线约束

- **本地处理、不上传服务器**：所有解析、图片压缩与存储写入均在本地浏览器完成。
- **彩排只读隔离**：`?mode=rehearsal` 独立彩排模式不支持写入正式配置。
- **进度安全**：凡改动 `headerTitle`、奖项规则、名单姓名/顺序或工号，均按配置指纹判定为会重置已抽进度并在预览弹窗中显式提示；仅改动头像、部门、奖品图、揭晓节奏、主题、舞台外观或音乐时，完全保留当前中奖进度。
- **浏览器兼容**：桌面端 Chrome / Edge 111+、Firefox 114+、Safari 16.4+ 均支持选择或拖入本地文件夹；`.xlsx` 解析器采用按需懒加载，仅在目录含 `.xlsx` 文件时加载，若运行环境缺少原生 `DecompressionStream`，会提示另存为 `.csv` 后导入。
