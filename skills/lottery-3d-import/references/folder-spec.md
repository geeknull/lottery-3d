# 活动文件夹格式速查

本文档与 `lottery-3d` 仓库中 `docs/import-pack.md` 同源，技能脱离仓库独立安装（如导入 WorkBuddy 本地技能包）时可直接查阅本文件。核心原则：**一次性写入浏览器（完成后与原文件夹断开关联，不会持续同步），放什么就覆盖什么，没放的保持浏览器现有设置不变**。

## 目录结构（所有项均可选）

```text
<任意文件夹名>/
├── event.json          # 字段级合并：标题/主题/舞台外观/内置曲风/头像风格/音效/倒计时
├── prizes.csv          # 奖项表（前端也支持 prizes.xlsx 懒加载解析）
├── roster.csv          # 抽奖名单（前端也支持 roster.xlsx / roster.txt，严守原始行序）
├── prizes/             # 奖品图目录（png / jpg / jpeg / webp / gif / avif）
├── avatars/            # 员工头像目录（png / jpg / jpeg / webp / gif / avif）
└── bgm.mp3             # 自定义背景音乐（mp3 / wav / ogg / m4a / aac / flac）
```

## `event.json` 可用字段

| 字段 | 可选值 / 类型 | 是否触发重置进度 |
| --- | --- | --- |
| `headerTitle` | 非空字符串 | 是 |
| `theme` | `paper`（宣纸素白）/ `slate`（晴空雾灰）/ `crimson`（朱红纸金）/ `obsidian`（曜石素黑）/ `cyan`（深空极光）/ `festive`（盛典红金）/ `violet`（星云紫金）/ `emerald`（翡翠鎏金）/ `classic`（经典赛博）/ `amber`（琥珀终端）/ `synthwave`（霓虹品红）/ `matrix`（矩阵翠绿） | 否 |
| `customColors` | `{ stageBg?, accent?, winnerBg? }`（`#RRGGBB` 或 `null`），或 `null` 恢复默认 | 否 |
| `musicPreset` | `game-show`（综艺心跳）/ `neon-party`（霓虹派对）/ `neo-chinese`（国风新潮） | 否 |
| `avatarStyle` | `letter-rich`（渐变首字）/ `fun-emoji`（表情）/ `letter`（纯色首字）/ `bottts`（机器人） | 否 |
| `avatarAutoDowngrade` | `boolean`（超过 500 人自动降级轻量首字头像） | 否 |
| `sound` / `countdown` | `boolean` | 否 |
| `appearance` | `{ idleLayout: sphere\|helix\|grid\|table, autoShowcase, prizeDock: bottom\|left\|top, actionDock: bottom\|with-prizes, titleAlign: left\|center\|hidden, focusMode, idleSway, backdropStars: auto\|on\|off }` | 否 |
| `appearance.sceneId` | 默认舞台 ID，见下方列表。待机形态 `idleLayout` 仅适用于原版和经典进化版 | 否 |
| `appearance.sceneByPrize` | 按奖项 ID 指定舞台，如 `{"特等奖":"fireworks"}` | 否 |
| `musicFile` | 目录内相对路径，如 `music/opening.mp3` | 否 |
| `clearCustomMusic` | `true` 时清除已有自定义音乐并回到内置动态曲风 | 否 |

舞台 ID 可选 `corona`（恒星日冕）、`evolution`（经典进化版）、`mobius`（莫比乌斯环）、`lantern`（万家灯火）、`landscape`（千里江山）、`corridor`（无限光廊）、`newspaper`（头版时刻）、`photo-wall`（全员合影）、`fireworks`（海港焰火）、`double-helix`（声浪双螺旋）、`golden-fan`（金扇）、`original`（原版）。

使用 `build --scene corona --scene-by-prize '{"特等奖":"fireworks"}'` 时，特等奖优先使用海港焰火，其余奖项使用恒星日冕。奖项 ID 通常为奖项名，重名时按原顺序加 `-2`、`-3` 等后缀并跳过已用 ID。未附奖项表时由浏览器在预览中核对已有奖项。即使加 `--merge`，指定 `--scene-by-prize` 也会替换整份奖项舞台设置，传 `'{}'` 可清空，省略则保留。

## 表格标准格式

- **`prizes.csv`**：表头 `名称,总数,每轮抽取,揭晓节奏,奖品图`（揭晓节奏支持 `简洁`/`standard`、`隆重`/`ceremonial`）。
- **`roster.csv`**：表头 `姓名,工号,部门,头像`（支持带双引号 RFC 4180 CSV；头像列支持 `avatars/E001.jpg`、`E001.jpg`、`https://...`、`data:image/...`）。

## 图片匹配优先级

- **奖品图**：表格显式指定文件名 → `prizes/<奖项名称>.<ext>`。
- **员工头像**：表格显式指定文件名 → `avatars/<工号>.<ext>` → `avatars/<姓名>.<ext>`（仅限名单中无重名时；重名自动跳过防错配）。
- 导入浏览器时图片会自动压缩并存入本机 IndexedDB（`lottery-images`），配置仅存短引用 `idb:`，不挤占 5MB `localStorage` 且支持断网展示。
