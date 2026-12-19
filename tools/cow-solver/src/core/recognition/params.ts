/**
 * 图像识别与聚类参数集中管理。修改这些参数前先跑 tests/integration 的合成样本，
 * 并记录对真实截图（待补充）成功率的影响。
 */
export const recognitionParams = {
  /** 每格向内收缩比例，避开边框、圆角与格内图标。 */
  cellInsetRatio: 0.16,
  /** 每格内部采样网格大小（n×n 点取中位色）。 */
  sampleGrid: 5,
  /** 颜色离散度（平均 ΔE）超过该值视为格子不稳。 */
  dispersionWarn: 2.6,
  /** 两区域颜色 ΔE 低于该值视为“非常接近”，给出混淆警告。 */
  colorSimilarityWarn: 12,
  /** 低于该置信度时提示用户核对。 */
  confidenceWarn: 0.58,
  /** 聚类迭代上限。 */
  kmeansMaxIterations: 40,
  /** 连通性修复的最大轮数。 */
  connectivityRounds: 4,
  /** 小块（格数不超过该值）才进行连通性合并。 */
  maxOrphanBlock: 4,
} as const;
