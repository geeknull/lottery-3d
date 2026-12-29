<div align="center">

# <img src="public/favicon.svg" width="32" height="32" alt="" align="absmiddle" /> lottery-3d

**开源抽奖大屏** · 13 套舞台 · 离线可用

**[试抽一轮](https://lottery.geeknull.cn/?mode=rehearsal)** · [正式抽奖](https://lottery.geeknull.cn/) · [指南](docs/event-guide.md) · [开发](#本地运行)

[![恒星日冕舞台，三等奖每轮抽取 10 位。点击进入独立彩排](docs/images/hero-stage.jpg)](https://lottery.geeknull.cn/?mode=rehearsal)

按 <kbd>空格</kbd> 开始，滚动后再按一次。<br>
彩排与正式场共用外观，进度独立。

</div>

## 舞台预览

中奖后点「切换场景」，选好舞台并关闭面板，再点「重放揭晓」。换场不会改变中奖名单。

| 抽奖中 | 中奖定格 |
| :---: | :---: |
| [![剧院启幕，聚光灯下轮换候选人姓名](docs/images/theatre-draw.jpg)](docs/images/theatre-draw.jpg)<br>**剧院启幕** | [![红幕拉开，聚光灯照亮特等奖得主](docs/images/theatre-result.jpg)](docs/images/theatre-result.jpg)<br>特等奖 · 1 位 |
| [![万人现场，演唱会大屏上的姓名随音浪切换](docs/images/concert-draw.jpg)](docs/images/concert-draw.jpg)<br>**万人现场** | [![演唱会大屏分两行展示十位三等奖得主](docs/images/concert-result.jpg)](docs/images/concert-result.jpg)<br>三等奖 · 10 位 |

<details>
<summary><strong>查看全部 13 套舞台</strong></summary>

在[舞台外观](docs/images/appearance-drawer.jpg)里选全场默认舞台。要给特等奖换个开场，先选中特等奖，勾选单独设置，再点舞台缩略图。

[![依次为恒星日冕、星光名片、剧院启幕、万家灯火、千里江山、无限光廊、头版时刻、海港焰火、万人现场、登机时刻、霓虹夜街、幸运扭蛋、经典](docs/images/stages.jpg)](docs/images/stages.jpg)

</details>

## 现场使用

[国内线路](https://lottery.geeknull.cn/) · [国际线路](https://lottery.geeknull.com/) · [GitHub Pages](https://geeknull.github.io/lottery-3d/)

**同一场活动请固定电脑、浏览器和网址。** 名单和进度保存在本机浏览器，换地址不会同步。

1. **准备活动**　在正式场打开「配置」，粘贴 Excel 名单并设置奖项。头像、奖品图和音乐可用[活动文件夹](docs/import-pack.md)一起导入。
2. **断网彩排**　在「更多工具 → 现场检查」确认缓存就绪。按[离线清单](docs/event-guide.md#会前离线准备清单)断网刷新，再进「独立彩排」试抽。
3. **正式开场**　返回正式场，核对奖项和舞台。需要双屏时，打开「双屏控制」，把控制窗拖到本机的另一块屏幕。
4. **带动气氛**　想让全场一起喊停，打开「更多工具 → [全场呐喊](docs/event-guide.md#主持操作)」，喊满能量就自动停止。
5. **导出结果**　在「展示中奖」里下载中奖名单或喜报。

需要[验证抽奖结果](docs/event-guide.md#可验证公平公证卡与换机恢复)时，请在**开抽前**公布公证卡，活动结束后再导出验证文件。

<details>
<summary>翻页笔、快捷键与音乐</summary>

- <kbd>空格</kbd>、<kbd>Enter</kbd>、<kbd>PageUp</kbd>、<kbd>PageDown</kbd> 或 <kbd>B</kbd> 均可开始或停止抽奖。
- <kbd>F</kbd> 切换全屏，<kbd>R</kbd> 复位 3D 视角。打开面板或输入文字时，全局快捷键暂停。
- 五套内置配乐默认跟随舞台。在「[配置](docs/images/config-music.jpg)」里试听一轮、固定曲目或上传本地音乐。背景音乐与抽奖音效可分别静音。

</details>

<details>
<summary>用 AI 助手整理名单、头像和奖项</summary>

- **WorkBuddy**　[下载数据导入技能包](https://lottery.geeknull.cn/lottery-3d-import-skill.zip)，在「技能 → 导入本地技能包」中选择 ZIP 文件。
- **Claude Code、Codex、Cursor**　按[安装说明](https://lottery.geeknull.cn/install-skill.md)安装 [lottery-3d-import](skills/lottery-3d-import/SKILL.md)，让助手生成活动文件夹。

</details>

## 本地运行

纯前端项目，使用 React、TypeScript 和 three.js。推荐 Node.js 24 和 pnpm 10.33.0。

```bash
pnpm install --frozen-lockfile
pnpm dev
```

打开 [localhost:8080](http://localhost:8080/)。运行 `pnpm build` 生成 `dist/`，通过 [HTTP 服务预览](docs/event-guide.md#本地离线构建预览)。

[架构](docs/architecture.md) · [性能](docs/performance/README.md) · [开发测试](AGENTS.md) · [文档目录](docs/README.md)

---

[MIT License](LICENSE) · 感谢 [three.js CSS3D 示例](https://github.com/mrdoob/three.js/blob/dev/examples/css3d_periodictable.html)、[moshang-xc/lottery](https://github.com/moshang-xc/lottery) 和 [Canvas 星空示例](https://github.com/curran/HTML5Examples/blob/gh-pages/canvas/starfield/script.js)。
