# 找小牛截图求解工具（cow-solver）

纯前端、本地处理的「找小牛」游戏截图求解工具。选择或粘贴一张游戏截图，浏览器会在本地完成棋盘定位、规格推断、颜色区域识别、约束校验和求解，并在原图上标出每只小牛应放的位置；全程不向任何服务器上传图片。

- 技术栈：Vue 3 + TypeScript + Vite 6 + Canvas + Web Worker
- 部署形态：静态站点，默认子路径 `/cow-solver/`（GitHub Pages）
- 核心算法独立于 Vue（`src/core/**` 不依赖框架，可单独在 Node 中测试）
- 业务基线文档：[PROJECT_HANDOFF.md](PROJECT_HANDOFF.md)

## 快速开始

要求 Node.js ≥ 20 与 pnpm 9（`corepack enable` 即可启用 `packageManager` 指定的版本）。

```bash
pnpm install
pnpm dev          # 本地开发：http://localhost:5180/cow-solver/
```

```bash
pnpm build        # 类型检查 + 生产构建（输出 dist/，base = /cow-solver/）
pnpm preview      # 预览生产构建：http://localhost:5181/cow-solver/
```

如需在其他子路径或根路径预览，可覆盖 `VITE_BASE_PATH`：

```bash
VITE_BASE_PATH=/ pnpm build && pnpm preview
```

> 本应用无前端路由，刷新任意子路径页面都由静态服务器的 `index.html` 兜底即可；在 GitHub Pages 下 `/cow-solver/` 直接命中 `index.html`。

## 常用脚本

| 命令                              | 说明                                                                                     |
| --------------------------------- | ---------------------------------------------------------------------------------------- |
| `pnpm dev`                        | Vite 开发服务器（端口 5180）                                                             |
| `pnpm build`                      | `vue-tsc --noEmit` 后执行 Vite 生产构建                                                  |
| `pnpm preview`                    | 预览 `dist/`（端口 5181）                                                                |
| `pnpm typecheck`                  | 仅类型检查                                                                               |
| `pnpm lint` / `pnpm format:check` | ESLint / Prettier 检查                                                                   |
| `pnpm format`                     | Prettier 写入格式化                                                                      |
| `pnpm test`                       | Vitest 单元与集成测试（Node 环境）                                                       |
| `pnpm coverage`                   | 带 v8 覆盖率（阈值：行/函数 80%）                                                        |
| `pnpm fixtures`                   | 基于本地真实截图生成鲁棒性回归变体与合成棋盘（写入 `tests/fixtures/generated/`，已忽略） |
| `pnpm e2e`                        | Playwright E2E（移动端 Pixel 7 + 桌面 Chrome，两个 project）                             |

真实截图 `示例图像.png` 属于用户私有素材，已加入 `.gitignore`，不会被提交。没有该文件时，依赖它的集成测试会自动跳过，E2E 中的真实截图用例也会跳过；示例流程、合成棋盘与其余测试仍可运行。

## 使用方式

1. 打开页面，点击「选择截图」/「从相册选择」，或把截图拖进页面、直接粘贴（`Ctrl/Cmd + V`）。也可以点击「试试示例棋盘」体验完整流程。
2. 浏览器在 Web Worker 中识别棋盘（6–15 规格）与颜色区域并求解，可随时取消。
3. 识别成功后，结果页可在「原图 / 答案图」间切换、放大查看（1×/2×/3×），并可保存原分辨率标记图。
4. 自动定位不理想时，点「手动框选」拖出棋盘范围、选择规格后重新识别，无需重新选图。
5. 求解状态会明确区分：唯一解、多解、无解、超时、已取消、棋盘非法。

## 项目结构

```text
src/
  core/                 框架无关的核心算法（可独立测试）
    validation/         棋盘合法性校验、解的校验、区域重编号
    solver/             逐行 DFS + 前向检查求解器（超时/取消/固定约束）
    image/              RGB↔CIELAB、像素采样工具、浏览器端解码
    detection/          背景估计、前景掩码、连通域、规格评分与诊断
    recognition/        格子采样与参数集中管理
    clustering/         CIELAB K-Means 聚类与连通性修复
    pipeline/           检测→采样→聚类→校验→置信度/警告
    sample/             浏览器端绘制示例棋盘（走真实识别流程，非跳过算法）
  workers/              Web Worker 协议与流水线（analyze / recognize）
  composables/          useCowSolver：状态机、Worker 客户端、取消与重试
  components/           上传、处理中、结果、手动框选、小牛吉祥物
  rendering/            原图坐标绘制小牛标记、导出 Blob/下载
  styles/               设计变量（含深色模式）与通用样式
  types/                共享数据模型
tests/
  unit/                 solver / validation / clustering
  integration/          第 144 关真实截图与鲁棒性变体（非棋盘负样本）
  e2e/                  Playwright 移动端与桌面端全流程
tools/
  gen-fixtures.mjs      生成真实截图变体与合成棋盘
  capture-previews.mjs  启动预览并截取页面预览图
docs/                   架构、算法、测试与部署文档、页面预览图
```

## 文档索引

- [docs/architecture.md](docs/architecture.md)：S0 仓库检查结论、模块边界、数据模型、状态机与隐私设计
- [docs/recognition.md](docs/recognition.md)：图像识别流程、参数含义、置信度与已知限制
- [docs/solver.md](docs/solver.md)：求解规则、剪枝与停止语义
- [docs/testing.md](docs/testing.md)：测试矩阵、实测结果、性能数据与待验证事项
- [docs/deployment.md](docs/deployment.md)：GitHub Pages 子路径集成、连续构建验收与回滚

## 页面预览

`docs/preview/` 下为 Playwright 实拍截图（Pixel 7 视口与桌面视口）：

| 文件                             | 内容                                   |
| -------------------------------- | -------------------------------------- |
| `01-home-mobile.png`             | 移动端首页                             |
| `02-processing-mobile.png`       | 处理中                                 |
| `03-result-mobile.png`           | 示例识别结果（答案图）                 |
| `04-crop-mobile.png`             | 手动框选校正                           |
| `05-cancelled-mobile.png`        | 取消后保留截图可继续                   |
| `06-result-desktop.png`          | 桌面端结果页                           |
| `07-home-dark-mobile.png`        | 深色模式首页                           |
| `08-result-dark-mobile.png`      | 深色模式结果页                         |
| `09-site-integration-home.png`   | 集成到博客仓库后的 `/cow-solver/` 首页 |
| `10-site-integration-result.png` | 集成后的示例识别结果                   |
| `11-live-site-result.png`        | 线上实际运行的识别结果（HTTP）         |
| `12-live-blog-nav.png`           | 线上博客导航中的「找小牛」入口         |
| `13-zoom-answer-mobile.png`      | 修复后放大层的答案标记（移动端）       |
| `14-live-zoom-answer.png`        | 线上放大层答案标记（修复后）           |
| `15-post-merge-live-tool.png`    | 依赖合并后线上工具页与放大答案         |

重新生成：`pnpm build && node tools/capture-previews.mjs`（站点集成图由部署验证时截图）。

## 隐私说明

- 图片只在浏览器内存与 Web Worker 中解码和处理，不上传、不落地存储。
- 不加载任何外部 CDN、字体或统计脚本；Worker 在页面加载阶段预创建，识别过程不会发起新的网络请求（E2E 已断言）。
- 导出的标记图通过本地 Blob 生成；下载受限时（如部分移动端内置浏览器）提供图片及「长按保存」提示。

## 状态

- 已上线：`https://www.hahahaha.space/cow-solver/`（站点仓库 `gs-bupt/gs-bupt.github.io` 提交 `5eec8af`，Actions `50520297554` 全部通过）。当前 HTTPS 证书仍在 GitHub 侧签发，暂以 HTTP 访问；详见部署文档。
- 本地完成、已验证、已分批提交到本地 Git 仓库。
- 集成方式、发布步骤与回滚说明见 [docs/deployment.md](docs/deployment.md)。
- 已知限制与待验证事项见 [docs/testing.md](docs/testing.md)。
