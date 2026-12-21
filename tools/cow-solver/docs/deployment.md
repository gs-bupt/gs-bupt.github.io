# 部署与 GitHub Pages 集成说明

> 本文档为部署准备、已落地集成与回滚手册。**当前状态：已推送并完成线上发布（站点仓库提交 `5eec8af`），Actions 构建、部署与冒烟测试全部通过；线上已实测。**

## 0. 已确认的站点仓库与集成结果（2026-12-20）

- 用户 GitHub Pages 仓库确认为 `gs-bupt/gs-bupt.github.io`：Hexo 6.3 + Fluid 主题，自定义域名 `https://www.hahahaha.space`，Pages 源为 GitHub Actions 上传 Hexo 生成的 `public/`。
- 已按工程内嵌方式在站点仓库完成集成（本地克隆处 `/Users/zgs/projects/gs-bupt.github.io`）：
  - 源码位于 `tools/cow-solver/`（源自本项目 Git 归档，不含真实截图与生成物）；
  - `scripts/build-cow-solver.mjs` 在 Hexo 构建前安装工具依赖、构建，并把 `dist/` 同步到 `source/cow-solver/`（生成目录，已加入站点 `.gitignore`）；
  - `_config.yml` 的 `skip_render` 增加 `cow-solver/**/*`，由 Hexo 原样复制到 `public/cow-solver/`；
  - `package.json`：`build` 先执行 `build:cow-solver` 再 `hexo generate`；`check` 追加 `check:cow-solver` 静态产物检查；`server` 同样先构建工具；
  - CI（`.github/workflows/pages.yml`）在 `npm run check` 前执行 `corepack enable pnpm` 与 `pnpm install --frozen-lockfile && pnpm test`；
  - 导航栏新增「找小牛」入口（`_config.fluid.yml`）；线上冒烟测试（`test/check-deployment.js`）新增 `/cow-solver/` 检查；
  - `test/check-cow-solver.js` 校验 `public/cow-solver/index.html` 的标题、无外链、`/cow-solver/assets/` 下的 JS/CSS 引用、Worker 产物存在且被主 bundle 引用。
- 本地验证结果：
  - `npm run check` 全部通过（KaTeX、文章与图片引用、heart 动画契约、cow-solver 静态产物）；
  - 连续两次完整构建后 `/cow-solver/`、博客首页与 `/about/` 均返回 200，标题正常；导航中可见「找小牛」入口；
  - Playwright 实测：`/cow-solver/` 无控制台错误，全部请求均来自本站（无外部域名），示例棋盘子路径下完成识别与求解（10×10、唯一解、107 ms）；
  - 集成后页面预览见本项目 `docs/preview/09-site-integration-home.png`、`10-site-integration-result.png`。
- 站点仓库提交 `5eec8af add 找小牛 cow-solver tool` 已推送至 `main`；GitHub Actions 运行 `50520297554` 的 build / deploy / smoke 全部通过。
- 线上实测（2026-12-20，HTTP）：
  - `http://www.hahahaha.space/cow-solver/` 200，标题「找小牛 · 截图求解」，刷新正常；
  - 示例棋盘在线上完成识别与求解（10×10、唯一解、104 ms），控制台无错误，10 个请求全部来自本站，无外部域名；
  - 博客首页 200，标题「Gs-Blog」，导航中的「找小牛」入口可见可用；
  - 预览见 `docs/preview/11-live-site-result.png`、`12-live-blog-nav.png`。
- **HTTPS 注意**：Pages API 显示自定义域名的证书状态为 `new`（"This domain was recently added. The certificate request process will begin shortly."）。在 GitHub 完成证书签发前，访问 `https://www.hahahaha.space/` 会因证书仅覆盖 `*.github.io` 而报 `ERR_CERT_COMMON_NAME_INVALID`；这是域名侧配置问题（与本次集成无关），需在仓库 Pages 设置中确认域名并等待证书签发，或由用户重新保存自定义域名以触发签发。

## 1. 目标形态

- 线上地址：`https://www.hahahaha.space/cow-solver/`（自定义域名 + 子路径）。
- 单页应用、无前端路由；`/cow-solver/` 直接命中 `index.html`，刷新无需服务器兜底。
- Vite `base` 默认 `/cow-solver/`（`vite.config.ts` 可用 `VITE_BASE_PATH` 覆盖）。

## 2. 集成架构（站点仓库内）

```text
tools/cow-solver/             源码、锁文件、测试、工具文档（入库）
        │  pnpm install && pnpm build（CI 先跑 pnpm test）
        ▼
tools/cow-solver/dist/        构建产物（忽略）
        │  scripts/build-cow-solver.mjs 复制
        ▼
source/cow-solver/            生成目录（忽略，可随时重建）
        │  Hexo skip_render 原样复制
        ▼
public/cow-solver/            Pages 发布目录中的工具（忽略）
```

要点：

- 只替换 `source/cow-solver/` 自身，脚本用 `fs.rmSync(OUT_DIR)` 限定路径，不会清空 `source/`、`public/` 或其他文章。
- `tools/cow-solver` 的 `pnpm install` 失败时构建会明确报错退出，不会静默产出缺少工具的站点。
- Worker 资源与主 bundle 同目录，子路径引用由 Vite `base` 保证。

## 3. 本地开发与构建命令

站点仓库根目录：

```bash
npm ci
npm run build:cow-solver   # 仅构建工具并同步 source/cow-solver/
npm run build              # 工具 + Hexo 完整构建（输出 public/）
npm run check              # 主要校验：build + math/site/heart/cow-solver 检查
npm run server             # 本地预览：先构建工具，再启动 Hexo server
```

工具自身（`tools/cow-solver/`）：

```bash
pnpm install --frozen-lockfile
pnpm test
pnpm e2e
```

要求 Node 22（站点 `.nvmrc`）与 pnpm 9（工具 `packageManager`，CI 通过 `corepack enable pnpm` 启用）。

## 4. 本地验收清单

- [x] `npm run check` 全部通过，`public/cow-solver/` 含 `index.html`、主 JS/CSS、Vue chunk 与 Worker。
- [x] `/cow-solver/` 首页、刷新、示例识别与求解正常，控制台无错误。
- [x] 资源路径均带 `/cow-solver/` 前缀；Worker 脚本加载成功（识别完成、可取消）。
- [x] 页面无外部域名请求；识别与保存期间无新网络请求（工具仓库 E2E 断言）。
- [x] 博客首页、`/about/`、导航入口正常；连续两次构建结果稳定。
- [ ] 线上冒烟（`check:deployment` 的 `/cow-solver/` 项）需推送并经 Actions 部署后验证。

## 5. 提交与发布步骤（已执行）

在站点仓库 `/Users/zgs/projects/gs-bupt.github.io`：

1. 检查 `git status`，确认仅包含：`.github/workflows/pages.yml`、`.gitignore`、`_config.fluid.yml`、`_config.yml`、`package.json`、`test/check-deployment.js`、`scripts/build-cow-solver.mjs`、`test/check-cow-solver.js`、`tools/cow-solver/**`（不含 `node_modules/`、`dist/`、`source/cow-solver/`、真实截图）。
2. 提交（仓库规范为简短命令式信息，`AGENTS.md` 约定）：

   ```bash
   git add tools/cow-solver scripts test .github .gitignore _config.yml _config.fluid.yml package.json
   git commit -m "add 找小牛 cow-solver tool"
   git push origin main
   ```

   注意：`tools/cow-solver/.claude/` 已在归档时剔除；工具目录内 `docs/deployment.md` 仍含本地路径说明，无敏感信息。

3. 实际推送后 GitHub Actions 依次执行：`npm ci` → `corepack enable pnpm` → 工具 `pnpm install && pnpm test` → `npm run check` → 上传 `public/` → 部署 → 冒烟测试（首页、Skill 文章、公式文章、`/cow-solver/`），运行 `50520297554` 全部通过。
4. 关键改动均在 `main` 上新增目录与配置项；`tools/cow-solver` 的构建步骤只影响本工具目录与 `source/cow-solver/`。

## 6. 回滚步骤

1. 对集成提交执行 `git revert <commit>`（不要改写已发布历史）。
2. 本地重新执行 `npm run check`，确认 `public/cow-solver/` 不再生成、博客内容与检查全部通过。
3. 推送回滚提交，等待 Actions 部署完成；冒烟测试不再包含 `/cow-solver/`（如保留检查会因 404 失败，需与回滚一并还原 `test/check-deployment.js`）。
4. 若线上严重故障且需立即止血：可临时撤销最近一次 Pages 部署（Actions 运行记录）或在 Pages 设置中切换发布源。
5. 回滚后验证：博客首页、文章、`/about/`、`/archives/` 正常；`/cow-solver/` 返回预期状态；无残留引用。

## 7. 备选方案（未采用）

- 独立仓库发布：把本项目 `main` 推送为独立仓库并单独启用 Pages，地址为 `https://<username>.github.io/cow-solver/`，与博客互不影响。本次选择内嵌站点仓库，不另建发布流程。
- `PROJECT_HANDOFF.md` 曾假设目标站点为 Hugo + `docs/` 发布；实际仓库为 Hexo + Actions 上传 `public/`，因此采用第 2 节的集成架构。

## 8. 发布记录

- 2026-12-20：站点仓库提交 `5eec8af` 推送 `main`，Actions `50520297554` 构建/部署/冒烟全部通过，`/cow-solver/` 已上线。
- 2026-12-21：修复放大层丢失答案标记（提交 `7d25984`），Actions `50706225217` 全部通过；线上移动端实测放大层与画布逐像素一致（差异 0），截图见 `docs/preview/14-live-zoom-answer.png`。
- 2026-12-21：修复构建脚本被 Hexo 当插件加载（`scripts/` 目录自动加载）；脚本移至 `tools/build-cow-solver.mjs`（提交 `0f9f586`），构建不再出现 `Script load failed`。
- 2026-12-21：合并三个 Dependabot PR——`#10` 六项 minor/patch（`f028bfe`）、`#1` generator-index 4.0.0（`575856b`）、`#6` Hexo 6→8（`cdf44db`），三次 Actions 运行均构建/部署/冒烟通过。合并前后均在本地以当前 main 合并并跑 `npm run check` 验证。
- 合并后线上回归：首页、`/page/2/`、`/archives/`、`/categories/`、`/about/`、公式文章（32 个 KaTeX 节点）、Skill 文章、`/cow-solver/` 全部 200；工具示例识别为唯一解，放大层逐像素一致（差异 0）。
- 2026-12-21：修复两处历史遗留（提交 `bb24eb7`）——补上 `source/img/favicon.png`（由站点头像生成 192×192，页脚微信二维码与友链头像不再 404），并移除首页一言 API 配置中的 `User-Agent`/`Host`/`Connection` 请求头（浏览器禁止脚本设置，原本每次请求都会报 `Refused to set unsafe header`）。线上复测首页、`/about/`、`/links/`、`/cow-solver/` 均 200，控制台无错误、无 4xx 资源；截图见 `docs/preview/16-about-fixed.png`。
- 仅新增工具与相关配置：未修改任何文章内容；主题文件未改动，唯一可见变化是导航栏新增「找小牛」。
- 回滚基线：上一提交为 `ce94a62`（"feat: replace heart page with fullscreen 3D particle heart"）。
