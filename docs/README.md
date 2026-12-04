# 文档目录

本目录保存 `lottery-3d` 的现行设计与运维文档，全部以当前代码实现为准。

## 按角色阅读

- **活动主持人 / 现场执行**：先读根目录 [README.md](../README.md) 的使用与现场离线准备章节，再看 [持久化、恢复与浏览器兼容性](storage-and-compatibility.md) 了解断网、换机恢复和浏览器降级边界。
- **二次开发 / 开源贡献者**：先读 [AGENTS.md](../AGENTS.md) 掌握命令、端口与不可破坏的业务不变量，再按模块阅读下方设计文档与 [术语表](../GLOSSARY.md)。

## 文档列表

| 文档 | 内容摘要 |
| --- | --- |
| [README.md](../README.md) | 项目概述、在线地址、主要能力、现场离线准备、本地开发与多平台部署说明 |
| [AGENTS.md](../AGENTS.md) | 开发命令、端口约定、目录职责、核心不变量与验证规则 |
| [GLOSSARY.md](../GLOSSARY.md) | 领域术语定义与文档/代码防回退禁止词表 |
| [架构与 3D 舞台设计](architecture.md) | 状态机、统一命令流、CSS3D 场景生命周期、舞台外观抽屉、动态音乐与音效、头像风格、双屏遥控、彩排与现场检查、发版说明自动化 |
| [公平性、身份列与验证规格](fairness-and-verification.md) | 种子化随机算法、唯一 ID、工号与部门身份列、v1/v2 种子承诺与验证文件格式、开抽前公证卡、安全边界 |
| [持久化、恢复与浏览器兼容性](storage-and-compatibility.md) | localStorage / IndexedDB 存储模型、多窗口单写保护、从验证文件恢复进度、浏览器能力降级与部署约束 |
| [CSS3D 舞台性能基准](performance/README.md) | 500 / 1000 / 3000 人名单渲染与内存采样数据、方法说明与复现命令 |
| [ADR-0001：文档架构与归档决策](decisions/ADR-0001-docs-cleanup.md) | 文档重组结构、历史过程记录归档标签（`process-records-final`）、防回退检查设计与暂缓事项 |
