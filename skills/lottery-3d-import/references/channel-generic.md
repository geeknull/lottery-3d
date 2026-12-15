# 通用数据源导入指南（本地文件夹 / Excel / WPS / 腾讯文档 / 接龙文本）

当用户手里只有零散的本地文件、Excel/WPS 表格、腾讯文档/金山文档导出表、或微信/飞书群接龙文本时，按以下场景快速转换为标准活动文件夹。

## 场景 1：Excel / WPS / 腾讯文档 / 金山文档

- `.xlsx` 与 `.csv` / `.tsv` 均可直接交给 `build`（自动识别 UTF-8、UTF-16、GBK/GB18030，支持带引号逗号单元格）：

```bash
node "$PACK" build --out ./annual-event \
  --roster ./原始资料/2026名单.xlsx \
  --prizes ./原始资料/奖品清单.xlsx
```

- **旧版 `.xls` 文件**：脚本与前端均会明确提示，请在 Excel / WPS 中「另存为 `.xlsx` 或 `.csv`」。
- **多 Sheet 工作簿**：`lottery-pack.mjs` 默认读取第一个工作表；若名单和奖项在同一个 `.xlsx` 的不同子表里，提醒用户把两个子表分别另存为 `roster.csv` 与 `prizes.csv`，或借助本地工具拆表后分别传入 `--roster` 与 `--prizes`。
- **非常规表头**：例如姓名列叫「同学名字」、工号列叫「卡号」，用显式列参数：

```bash
node "$PACK" build --out ./annual-event \
  --roster ./原始资料/报名表.xlsx \
  --name-col "同学名字" --id-col "卡号" --dept-col "小组"
```

## 场景 2：微信 / 钉钉 / 飞书群接龙纯文本

用户直接发来一段类似下面的文字：

```text
#接龙 年会抽奖报名
1. 张三
2. 李四
3. 王五
```

处理方式：
1. 去掉首行 `#接龙 ...` 标题，保存名单行到临时 `raw-roster.txt`。
2. 加 `--strip-list-prefix` 自动清除序号并生成规范 `roster.csv`：

```bash
node "$PACK" build --out ./annual-event --roster ./raw-roster.txt --strip-list-prefix
```

## 场景 3：散落的员工照片文件夹 & 奖品图文件夹

- **增量只更新头像或奖品图**（不覆盖主持人浏览器里已配好的奖项和标题）：

```bash
# 只打包头像目录（也可顺带配合 --roster 校验匹配率）
node "$PACK" build --out ./avatars-patch --avatars-dir ./原始照片

# 只打包奖品图目录
node "$PACK" build --out ./prizes-patch --prizes-dir ./原始奖品图
```

- **命名建议**：
  - 员工有重名时，头像文件必须按「工号.jpg」命名，或在 `roster.csv` 的「头像」列写明对应文件名；否则脚本与前端都会安全跳过该重名者，避免张冠李戴。
  - 奖品图直接按奖项名命名（如 `特等奖.png`、`一等奖.jpg`）即可免填 `prizes.csv` 的图片列。

## 场景 4：选择背景音乐

支持 `.mp3` / `.wav` / `.ogg` / `.m4a` / `.aac` / `.flac`：

```bash
node "$PACK" build --out ./annual-event --merge --bgm ./开场高燃.mp3
```

使用内置配乐时，`--music-preset auto` 会跟随舞台选曲。想固定一首，可用 `--music-preset gala` 选择「鎏金序曲」，全部曲目见[格式速查](folder-spec.md)。已上传的音乐优先播放，仅在需要清除它时加 `--clear-custom-music`，并确保导入目录中没有新音频。
