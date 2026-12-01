# 星穹智库 / Astral Data Bank

《崩坏：星穹铁道》全量设定集与沉浸式考据数据库网站，纯原生静态架构（HTML5 + 现代 CSS3 + 原生 ES6 Module），全面数据驱动渲染，开箱即用支持 GitHub Pages 静态托管。

> 在线访问地址：https://baihuanxi552-design.github.io/astral-data-bank/

## 当前全量收录统计
- **角色档案** (`data/characters.json`)：101 名（含四语 CV、80 级面板、养成材料跨库联动、完整技能与实机演示动图、2048px 高清星魂展台、故事、语音试听与官方影像）
- **光锥图鉴** (`data/lightcones.json`)：172 件
- **遗器考据** (`data/relics.json`)：64 套（自适应 4 部位隧洞遗器与 2 部位位面饰品）
- **模拟/差分宇宙奇物** (`data/curios.json`)：260 件（聚合模拟宇宙、不可知域及三期差分宇宙，含加权奇物与奇物背景故事）
- **寰宇书籍** (`data/books.json`)：689 册（覆盖二相乐园、翁法罗斯、雅利洛-VI、仙舟「罗浮」、匹诺康尼、空间站「黑塔」等全星域）
- **养成材料与道具** (`data/items.json`)：1,499 件（养成材料、合成素材、消耗品、贵重物、特殊道具、任务道具）

## 本地预览
1. Windows 下直接双击项目根目录的 `start-local.bat`，将自动启动本地静态服务并打开浏览器。
2. 或在命令行运行：
   ```bash
   python -m http.server 8080 --bind 127.0.0.1
   ```

## 在线一键更新数据（GitHub Actions）
项目已内置自动化工作流，无需本地手动敲命令：
1. 进入 GitHub 仓库的 **Actions** 标签页。
2. 选择左侧 **Sync HSR Wiki Data** 工作流，点击右侧 **Run workflow**（默认 `all` 全量同步）。
3. 数据同步并写回仓库后，工作流会自动联动重新部署 **GitHub Pages** 更新线上网站（每周三 12:00 亦会自动巡检同步一次）。

---
*非盈利玩家同人设定考据项目。游戏内文本、设定与图像版权归属 miHoYo / HoYoverse 所有。*
