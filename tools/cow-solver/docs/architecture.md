# 架构设计

## 1. S0 仓库检查结论

接手时本地目录 `/Users/zgs/projects/cow-solver` 的实际状态：

- 不是 Git 仓库，仅有 `PROJECT_HANDOFF.md` 以及之后放入的 `示例图像.png`（1206×2622，第 144 关真实截图）。
- 同目录的 `skills-lock.json` 内容与 `示例图像.png` 完全一致（疑似复制截图时误覆盖）。该文件无法恢复原内容，已加入 `.gitignore`，不入库；请用户自行确认是否需要从备份/原来源恢复。
- 未发现 `HangerLIN/HangerLIN.github.io` 或 Hugo 站点仓库的本地检出，也无法在无外网凭据的当前环境核实 GitHub 仓库结构、Pages 源与现有 Actions 工作流。因此本次集成按「独立工具仓库 + 可在 Hugo 方案下嵌入」两种方式准备，真实博客集成待确认后再执行（详见 [deployment.md](deployment.md)）。
- 决策：以 `cow-solver` 为独立目录 `git init`（`main` 分支）按阶段提交；Vue 3 + TypeScript + Vite 6 + pnpm；核心算法放在 `src/core/`，不依赖 Vue/DOM；测试采用 Vitest + Playwright；部署为静态资源、`base = /cow-solver/`。

## 2. 分层与模块边界

```text
┌──────────────────────── 浏览器（Vue 应用） ────────────────────────┐
│ App.vue → UploadPanel / ProcessingPanel / ResultPanel / CropEditor │
│        ↑ useCowSolver（状态机 + Worker 客户端 + 取消/重试）          │
│  decode.ts（createImageBitmap，处理 EXIF 方向）                      │
└───────────────┬────────────────────────────────────────────────────┘
                │ postMessage（像素数据以 Transferable 传递）
┌───────────────▼──────────── Web Worker：pipeline.worker.ts ────────┐
│ detectBoard → recognizeWithBounds → validateBoard → solveBoard     │
└───────────────┬────────────────────────────────────────────────────┘
                │ 纯函数；Node 环境同样可运行
┌───────────────▼──────────────── src/core（无框架依赖） ────────────┐
│ detection → recognition/sampler → clustering → pipeline/recognize  │
│ validation/board → solver/solve                                    │
│ image/{lab,pixels} 提供颜色空间与采样基础                            │
└────────────────────────────────────────────────────────────────────┘
```

- `src/core/**` 只使用标准 TypeScript/JS 与 `PixelBuffer` 接口，不引用 `window`、Vue 或 DOM（浏览器解码单独放在 `src/core/image/decode.ts`，并在覆盖率统计中排除）。
- Worker 只负责重计算与进度上报；UI 状态、取消（终止 Worker 并按需重建）、错误提示都在主线程 composable 中管理。
- 渲染层 `src/rendering/` 负责将识别结果与解映射回原图分辨率（Canvas 始终按原图宽高绘制），并与 UI 组件解耦。

## 3. 数据模型（`src/types/index.ts`）

| 类型                | 说明                                                                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `PixelBuffer`       | `{ width, height, data: Uint8ClampedArray }`，RGBA 排列                                                                                                |
| `Rect` / `Position` | 像素矩形与原图坐标的格子位置（行/列）                                                                                                                  |
| `Board`             | `{ size, regions: number[][] }`，`regions[r][c]` 为区域编号 0..size-1                                                                                  |
| `RecognitionResult` | `board`、`bounds`、`confidence`、`warnings`、诊断信息、耗时等                                                                                          |
| `SolveResult`       | `status`（`UNIQUE` / `MULTIPLE` / `NO_SOLUTION` / `TIMEOUT` / `CANCELLED` / `INVALID`）、`positions`、`solutionsFound`、`nodes`、`elapsedMs`、`issues` |
| `SolveOptions`      | `timeoutMs`、`cancelled?: () => boolean`、`fixedCows`、`excludedCells`                                                                                 |

## 4. 端到端流程与状态机

1. 输入：相册/文件选择、拖拽、`paste` 事件。统一校验类型与大小（≤ 30 MB、≤ 1600 万像素），解码失败给出明确错误。
2. 解码：`createImageBitmap(file, { imageOrientation: 'from-image' })`，必要时回退 `<img>`；生成原尺寸 `ImageData` 与长边 ≤ 1000 的缩略图供检测/识别。
3. Worker `analyze`：检测棋盘 → 采样并聚类 → 校验 → 求解（4 s 超时）。过程中上报 `detecting → recognizing → solving` 阶段进度。
4. 主线程阶段（`useCowSolver.phase`）：

   ```text
   idle ──loadFile──▶ decoding ──▶ processing ──▶ ready
                                    │  ├─(未找到棋盘)─▶ needs-crop（提示手动框选）
                                    │  └─(CANCELLED)──▶ cancelled（保留原图，可继续/换图）
                                    └─(错误)─────────▶ error（保留原图，可重试）
   ready / needs-crop ──openCrop──▶ cropOpen → recognize(bounds,size) → processing → ready
   ```

5. 结果：`ResultPanel` 在原图上绘制或隐藏小牛标记，支持放大预览、原图/答案切换、保存（临时离屏 Canvas 始终绘制答案，转 Blob 下载，同时给出长按保存提示）。
6. 取消：terminate Worker 并以 `PipelineError('CANCELLED')` 结束当前请求；下一次识别会重新创建 Worker 并发送数据，不依赖被终止实例的状态。

## 5. 隐私与运行时约束

- 全程无 `fetch`/XHR 上传；不引用外部域名资源（字体使用系统字体栈，图标与小牛均为内联 SVG/Canvas）。
- Worker 在应用启动时预热创建，Worker 脚本随首屏静态资源一起加载，因此识别/保存阶段的网络面板不会出现新请求。
- 对象 URL 在使用后释放，图片数据不写入 `localStorage`/IndexedDB。
- 画布绘制始终基于原图分辨率（非缩略图），标记坐标准确映射。

## 6. 移动端与可访问性

- 移动端优先布局（安全区 `viewport-fit=cover`），触控目标 ≥ 44px，支持拖拽与粘贴桌面操作。
- 保留页面缩放（未禁用用户缩放），关键按钮有可读文本，状态变化通过文本 + 颜色双通道表达，支持 `prefers-color-scheme: dark`。
- 输出文件名经过清洗（`sanitizeFilename`），避免路径字符。

## 7. 工具链约束

- TypeScript 严格模式（`strict`、`noUncheckedIndexedAccess`、`noUnusedLocals`、`verbatimModuleSyntax`），不使用 `any`；统一 ESLint（typescript-eslint + eslint-plugin-vue + prettier 兼容）与 Prettier。
- 识别参数集中在 `src/core/recognition/params.ts` 与各算法文件顶部的常量，并附调整理由。
- 覆盖率阈值：`src/core`（排除浏览器解码与示例绘制）行/函数 ≥ 80%。
