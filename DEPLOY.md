# 星穹智库极简部署指南

1. 在 GitHub 新建空仓库（例如 `astral-databank`），不要勾选初始化 README。
2. 在本项目根目录执行推送（`.cache/` 已自动忽略）：
   ```bash
   git init && git add . && git commit -m "feat: 初始化星穹智库"
   git branch -M main && git remote add origin <你的仓库URL> && git push -u origin main
   ```
3. **方式 A · GitHub Pages（推荐，与自动更新无缝闭环）**：打开仓库 **Settings → Pages**，将 **Source** 改为 `GitHub Actions`，随后每次推送或数据更新都会由 [deploy-pages.yml](.github/workflows/deploy-pages.yml) 自动发布。
4. **方式 B · Netlify 极速托管**：登录 Netlify 点击 **Add new site → Import an existing project** 选择本仓库，[netlify.toml](netlify.toml) 会自动配置发布目录、防裂图 `no-referrer` 头与缓存策略，直接点击 **Deploy** 即可。
5. **开启每周无人值守自动更新**：打开 GitHub 仓库 **Actions** 页面启用 Workflows（每周三北京时间 16:00 自动运行 [auto-sync-wiki.yml](.github/workflows/auto-sync-wiki.yml)），在游戏版本更新后也可随时点击 **Run workflow** 立即同步。
6. 若你同时使用 Netlify 并关联同一个 GitHub 仓库，Bot 自动提交新数据后 Netlify 也会一并触发重新部署。
