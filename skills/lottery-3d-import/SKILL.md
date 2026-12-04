---
name: lottery-3d-import
version: 1.0.0
description: "准备和导入 lottery-3d 抽奖数据：生成标准活动文件夹模板、把杂乱 Excel/CSV/图片/音频/聊天接龙清洗脱敏成可直接拖入浏览器的活动文件夹、通过飞书（lark-cli 多维表格/电子表格/群成员与离线头像下载）或钉钉/企业微信导出表自动转换，并执行会前校验。当用户要准备抽奖名单、导入数据、创建抽奖模板、从飞书/钉钉/企微导出名单或头像、打包活动文件夹给 lottery-3d 使用时触发。"
metadata:
  openclaw:
    requires:
      bins: ["node"]
---

# lottery-3d 数据导入助手

面向纯前端 3D 抽奖应用 `lottery-3d`，兼容 **WorkBuddy**（支持本地技能包导入与 `~/.workbuddy/skills/`）、**OpenClaw / ClawHub** 以及 **Claude Code / Codex / Cursor / Antigravity** 等主流 Agent 客户端。通过**标准活动文件夹**（放什么就覆盖什么，未放入的保持浏览器现状）把零散素材或外部平台数据转换为可直接拖入网页导入的干净目录。

随附零依赖纯 Node.js（18.20+）脚本 [lottery-pack.mjs](scripts/lottery-pack.mjs) 处理全部表格解析、编码识别、敏感列脱敏、图片配对与校验；**切勿由模型逐行抄写名单或擅自对名单排序**（名单顺序参与 `lottery-3d` 随机流与配置指纹）。

## 第一步：识别分支并按需读取参考

根据用户当前需求进入对应分支（只需读取命中的参考文档）：

1. **生成空白模板文件夹** → 直接运行 `init` 命令。
2. **飞书数据导入**（多维表格 Base / 电子表格 Sheets / 群成员 / 通讯录 / 飞书导出表） → 先读 [`references/channel-feishu.md`](references/channel-feishu.md)。
3. **钉钉数据导入**（花名册 / 部门通讯录 / 群或审批导出表 / 自建 CLI 或 MCP） → 先读 [`references/channel-dingtalk.md`](references/channel-dingtalk.md)。
4. **企业微信数据导入**（通讯录 / 微盘 / 收集表导出表 / 自建 CLI 或 MCP） → 先读 [`references/channel-wecom.md`](references/channel-wecom.md)。
5. **本地文件夹 / Excel / WPS / 腾讯文档 / 微信群接龙 / 散乱图片音频** → 先读 [`references/channel-generic.md`](references/channel-generic.md)。
6. **需要查阅活动文件夹完整字段、匹配优先级与增量覆盖约定** → 读 [`references/folder-spec.md`](references/folder-spec.md)。

## 第二步：确定覆盖范围与歧义（只问必要问题）

在运行脚本生成或覆盖前，确认以下仍不明确的点（用户已说明的直接采用，无需重复确认）：

- **输出目录路径**：默认在用户指定位置或当前工作目录创建 `<活动名>-lottery-pack/`；若在已有活动文件夹上做局部更新，加 `--merge` 仅覆盖本次项。
- **是否只更新部分内容**：例如只需更新名单与头像时，不要凭空生成 `prizes.csv` 或 `event.json` 覆盖主持人浏览器中已配好的奖项。
- **重名与去重策略**：默认严格保留原始顺序与全部条目；仅在用户明确要求去重时才传 `--dedupe`。存在重名且无工号时，提醒补充工号或显式头像列。
- **离线头像**：若数据源含外链头像（如飞书 CDN），默认建议加 `--download-avatars` 下载到 `avatars/`，保证年会断网不裂图。

## 第三步：用确定性脚本生成并校验

脚本路径以本技能目录为基准，记为 `PACK=scripts/lottery-pack.mjs`（运行时替换成实际绝对路径）：

```bash
# 1. 创建标准模板文件夹（minimal | standard | full）
node "$PACK" init ./annual-event --preset standard --title "2026 年度盛典抽奖"

# 2. 清洗本地任意表格/图片/音频并组装（增量更新加 --merge）
node "$PACK" build --out ./annual-event \
  --roster ./raw/花名册.xlsx \
  --prizes ./raw/奖项.csv \
  --avatars-dir ./raw/员工照片 \
  --prizes-dir ./raw/奖品图 \
  --bgm ./raw/opening.mp3 \
  --title "2026 年度盛典抽奖" \
  --theme festive

# 3. 飞书直连（已安装并登录 lark-cli 时）
node "$PACK" feishu --out ./annual-event --chat-query "全员群" --download-avatars

# 4. 校验活动文件夹（必须通过后再交付）
node "$PACK" validate ./annual-event
```

### 硬性安全规则

- **隐私脱敏**：`build` 与 `feishu` 只输出 `姓名,工号,部门,头像`，自动剥离手机号、邮箱、身份证号、银行卡、家庭住址、薪资等敏感列；交付前核对报告确认未泄露隐私字段。
- **保序不重排**：保持输入名单原始行顺序，除非用户明确指定，否则不对名单做字母或拼音排序。
- **重名头像不乱配**：存在重名参与者时，脚本会跳过按姓名模糊匹配头像；向用户列出重名者，建议用工号命名头像文件或在表格头像列显式指定。

## 第四步：交付与浏览器导入指引

`validate` 返回退出码 0 后，向用户汇报：

1. **产物路径与覆盖清单**：目录内生成了哪些文件（提醒未生成的文件导入时不会覆盖浏览器原设置）。
2. **核对摘要**：名单人数、重名数、重复工号、奖品总数、已配对/未配对的头像与奖品图数量、已自动剥离的敏感列、目录体积。
3. **风险提醒**：超过 1000 人建议用独立彩排模式（`?mode=rehearsal`）在现场投影设备试跑；如仍含外链头像提醒断网风险。
4. **两步导入操作**：
   - 固定使用同一个 `lottery-3d` 线上或本地地址（浏览器按源隔离存储）。
   - 打开右上角「配置」→ 将生成的文件夹直接拖入顶部「活动文件夹批量导入」区域（或点「选择活动文件夹」）→ 在变更预览中核对覆盖项与进度影响后确认即可。
