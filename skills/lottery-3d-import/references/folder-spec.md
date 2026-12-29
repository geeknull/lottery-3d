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
| `musicPreset` | `auto`（跟随舞台）/ `game-show`（临界心跳）/ `neon-party`（全场沸腾）/ `neo-chinese`（山河鼓鸣）/ `gala`（鎏金序曲）/ `film`（时光快门） | 否 |
| `avatarStyle` | `letter-rich`（渐变首字）/ `fun-emoji`（表情）/ `letter`（纯色首字）/ `bottts`（机器人） | 否 |
| `avatarAutoDowngrade` | `boolean`（超过 500 人自动降级轻量首字头像） | 否 |
| `sound` / `countdown` | `boolean` | 否 |
| `appearance` | `{ idleLayout: sphere\|helix\|grid\|table, autoShowcase, prizeDock: bottom\|left\|top, actionDock: bottom\|with-prizes, titleAlign: left\|center\|hidden, focusMode, idleSway, backdropStars: auto\|on\|off }` | 否 |
| `appearance.sceneId` | 默认舞台 ID，见下方列表。待机形态 `idleLayout` 仅适用于经典和星光名片 | 否 |
| `appearance.sceneByPrize` | 按奖项 ID 指定舞台，如 `{"特等奖":"fireworks"}` | 否 |
| `musicFile` | 目录内相对路径，如 `music/opening.mp3` | 否 |
| `clearCustomMusic` | 设为 `true` 且未提供新音频时，清除已上传的音乐并恢复内置配乐 | 否 |

首次使用默认跟随舞台。导入时省略 `musicPreset` 会保留现有选择，传 `auto` 可恢复自动选曲，指定曲目 ID 则换场也保留该曲目。已有自定义音乐优先播放。

舞台 ID 可选 `corona`（恒星日冕）、`evolution`（星光名片）、`mobius`（剧院启幕）、`lantern`（万家灯火）、`landscape`（千里江山）、`corridor`（无限光廊）、`newspaper`（头版时刻）、`fireworks`（海港焰火）、`double-helix`（万人现场）、`departures`（登机时刻）、`neon-street`（霓虹夜街）、`capsule`（幸运扭蛋）、`original`（经典）。旧文件夹里的 `photo-wall` 和 `golden-fan` 已下架，仍能导入，分别换成星光名片和剧院启幕，新建时不要再用。

使用 `build --scene corona --scene-by-prize '{"特等奖":"fireworks"}'` 时，特等奖优先使用海港焰火，其余奖项使用恒星日冕。奖项 ID 通常为奖项名，重名时按原顺序加 `-2`、`-3` 等后缀并跳过已用 ID。未附奖项表时由浏览器在预览中核对已有奖项。即使加 `--merge`，指定 `--scene-by-prize` 也会替换整份奖项舞台设置，传 `'{}'` 可清空，省略则保留。

## 表格标准格式

- **`prizes.csv`**：表头 `名称,总数,每轮抽取,揭晓节奏,奖品图`（揭晓节奏支持 `简洁`/`standard`、`隆重`/`ceremonial`）。
- **`roster.csv`**：表头 `姓名,工号,部门,头像`（支持带双引号 RFC 4180 CSV；头像列支持 `avatars/E001.jpg`、`E001.jpg`、`https://...`、`data:image/...`）。

## 图片匹配优先级

- **奖品图**：表格显式指定文件名 → `prizes/<奖项名称>.<ext>`。
- **员工头像**：表格显式指定文件名 → `avatars/<工号>.<ext>` → `avatars/<姓名>.<ext>`（仅限名单中无重名时；重名自动跳过防错配）。
- 导入浏览器时图片会自动压缩并存入本机 IndexedDB（`lottery-images`），配置仅存短引用 `idb:`，不挤占 5MB `localStorage` 且支持断网展示。
