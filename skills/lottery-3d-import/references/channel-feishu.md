# 飞书渠道导入指南

优先探测本机是否已安装并登录 `lark-cli`；有 CLI 时直连拉取并离线下载头像，无 CLI 时引导 3 步导出后用 `lottery-pack.mjs build` 自动转换脱敏。

## 路径 A：已安装 `lark-cli`（推荐，全自动）

### 1. 先检查 CLI 与登录态

```bash
which lark-cli && lark-cli auth status
```

- 未安装或未登录：可提醒用户运行 `lark-cli auth login` 完成个人扫码授权，或改走下方路径 B。
- 检查 `identities.user.available`（拉多维表格/电子表格/群成员必备）与 `identities.bot.available`（批量拉高清 `avatar_240` 头像与中文真名时使用；缺失时自动降级保留姓名与部门，不阻塞导入）。

### 2. 直接用 `lottery-pack.mjs feishu` 一键拉取

#### 场景 1：从飞书群成员拉名单 + 部门 + 离线高清头像

```bash
# 按群名关键词查找（命中多个群时会列出 chat_id 供精确指定）
node "$PACK" feishu --out ./annual-event \
  --chat-query "年会全员群" \
  --download-avatars \
  --title "2026 年度盛典抽奖"

# 已知 chat_id 时直接拉取（自动只取真人、排除机器人）
node "$PACK" feishu --out ./annual-event \
  --chat-id oc_xxxxxxxxxxxx \
  --download-avatars
```

脚本内部执行的标准只读链路：
1. `lark-cli im +chat-members-list --chat-id <oc_xxx> --member-types user --page-all --json --as user`（只拉真人成员）。
2. `lark-cli contact +search-user --user-ids <100人/批> --json --as user`（补全 `department` 部门字段）。
3. 批量调用 `/open-apis/contact/v3/users/batch`（50 人/批获取中文真名、工号与 `avatar_240`）：优先 `--as user` 覆盖用户可见的全员通讯录，若缺少 `contact:contact.base:readonly` 权限再退回 `--as bot` 补漏，并提示用户可运行 `lark-cli auth login --scope contact:contact.base:readonly` 开启全员头像读取。
4. 若传入 `--download-avatars`：并发下载全部头像到 `avatars/` 并改写 `roster.csv` 为本地相对路径，保证现场断网零裂图。

#### 场景 2：从飞书多维表格（Base）拉名单或奖项

```bash
# 直接传多维表格链接（可选 --table 指定子表名或 table_id）
node "$PACK" feishu --out ./annual-event \
  --base-url "https://xxx.feishu.cn/base/bascnXXXX?table=tblYYYY" \
  --download-avatars
```

如果多维表格里**分别有「名单表」和「奖项表」**，先拉名单，再分步拉奖项合并：

```bash
lark-cli base +record-list --base-token <token> --table-id <奖项表id> \
  --format ndjson --output ./tmp-prizes.ndjson --overwrite --as user
node "$PACK" build --out ./annual-event --merge --prizes ./tmp-prizes.ndjson
```

> 遇到飞书多维表格内人员字段、单选字段或链接字段时，`lottery-pack.mjs` 会自动展平其嵌套结构。若多维表格把奖品图存在「附件」列，可借助 `lark-drive` 或 `lark-cli drive +download` 下载到 `prizes/` 后用 `--prizes-dir` 匹配。

#### 场景 3：从飞书电子表格（Sheets）拉名单或奖项

```bash
# 单可见子表可直接传链接；多子表通过 --sheet-name 或 --sheet-id 指定
node "$PACK" feishu --out ./annual-event \
  --sheet-url "https://xxx.feishu.cn/sheets/shtcnXXXX" \
  --sheet-name "抽奖名单"
```

如需同时从同一电子表格的另一个子表拉奖项：

```bash
lark-cli sheets +csv-get --url "https://xxx.feishu.cn/sheets/shtcnXXXX" \
  --sheet-name "奖项设置" --include-row-prefix=false --output-path ./tmp-prizes.json --as user
node "$PACK" build --out ./annual-event --merge --prizes ./tmp-prizes.json
```

### 常见权限与边界说明

- **群人数上限截断**：若 `im +chat-members-list` 返回 `truncations[]`，提示企业安全策略限制了普通成员拉全员大群，建议改从飞书多维表格/人事花名册导出。
- **跨租户外部成员**：`is_cross_tenant=true` 时部门/工号可能为空，仅保留姓名，不影响抽奖。
- **部门树全量拉取**：普通员工账号通常无全公司组织架构权限，优先走「活动群成员」或「多维表格 / 电子表格」。

---

## 路径 B：未安装 `lark-cli`（3 步手动导出 + 自动清洗）

引导用户在飞书中完成导出，然后把文件路径交给 `lottery-pack.mjs build`：

1. **多维表格 / 电子表格**：右上角 `...` →「下载为」→ 选 `.xlsx` 或 `.csv`。
2. **飞书管理后台（管理员）**：组织架构 → 成员与部门 →「批量导入/导出」→ 导出员工信息 `.xlsx`。
3. 拿到文件后运行：

```bash
node "$PACK" build --out ./annual-event --roster ./飞书导出名单.xlsx
```

脚本会自动识别飞书常见列名（`姓名`/`成员`、`工号`/`用户 ID`、`部门`/`主部门`），并自动剥离手机号、企业邮箱、身份证号等敏感列。
