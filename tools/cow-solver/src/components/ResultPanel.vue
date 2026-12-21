<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import type { RecognitionResult, SolveResult } from '../types';
import type { DecodedImage } from '../core/image/decode';
import {
  canvasToBlob,
  downloadBlob,
  paintResult,
  sanitizeFilename,
} from '../rendering/boardRenderer';

const props = defineProps<{
  image: DecodedImage;
  recognition: RecognitionResult;
  solve: SolveResult;
  showMarkers: boolean;
  statusText: string;
  statusTone: 'good' | 'warn' | 'danger' | 'neutral';
  totalElapsedMs: number;
  warnings: readonly string[];
  fileName: string;
  canShowAnswer: boolean;
}>();

const emit = defineEmits<{
  (e: 'toggle', showMarkers: boolean): void;
  (e: 'crop'): void;
  (e: 'pick'): void;
}>();

const canvasRef = ref<HTMLCanvasElement | null>(null);
const zoomOpen = ref(false);
const zoomScale = ref(1);
// 放大层必须展示画好标记的画布，而不是原始截图。
const zoomSrc = ref('');
const saveOpen = ref(false);
const saving = ref(false);
const exportUrl = ref('');
const exportError = ref('');

const cellCount = computed(() => props.recognition.board.size);
const elapsedLabel = computed(() => {
  const total = props.totalElapsedMs;
  if (total < 1000) return `${Math.max(1, Math.round(total))} ms`;
  return `${(total / 1000).toFixed(2)} s`;
});

const exportName = computed(() => `${sanitizeFilename(props.fileName)}-答案.png`);

function draw(): void {
  const canvas = canvasRef.value;
  if (!canvas) return;
  paintResult(canvas, {
    source: props.image.bitmap,
    width: props.image.width,
    height: props.image.height,
    recognition: props.recognition,
    positions: props.canShowAnswer ? props.solve.positions : [],
    showMarkers: props.showMarkers && props.canShowAnswer,
  });
}

// 首次绘制放在 onMounted：条件渲染时 watch 的 post 回调可能早于模板 ref 绑定。
onMounted(() => draw());

watch(
  () => [props.showMarkers, props.recognition, props.image, props.canShowAnswer] as const,
  () => draw(),
  { flush: 'post' },
);

async function save(): Promise<void> {
  if (saving.value) return;
  saving.value = true;
  exportError.value = '';
  const temp = document.createElement('canvas');
  paintResult(temp, {
    source: props.image.bitmap,
    width: props.image.width,
    height: props.image.height,
    recognition: props.recognition,
    positions: props.canShowAnswer ? props.solve.positions : [],
    showMarkers: props.canShowAnswer,
  });
  try {
    const blob = await canvasToBlob(temp);
    if (exportUrl.value) URL.revokeObjectURL(exportUrl.value);
    exportUrl.value = URL.createObjectURL(blob);
    downloadBlob(blob, exportName.value);
    saveOpen.value = true;
  } catch (error) {
    exportError.value = error instanceof Error ? error.message : '保存失败';
  } finally {
    temp.width = 0;
    temp.height = 0;
    saving.value = false;
  }
}

function openZoom(): void {
  const canvas = canvasRef.value;
  if (!canvas || canvas.width === 0) return;
  // 画布始终按原图分辨率绘制，toDataURL 可保留完整清晰度。
  zoomSrc.value = canvas.toDataURL('image/png');
  zoomScale.value = 1;
  zoomOpen.value = true;
}

function closeSave(): void {
  saveOpen.value = false;
}

onUnmounted(() => {
  if (exportUrl.value) URL.revokeObjectURL(exportUrl.value);
});

// 放大层打开期间若切换原图/答案，同步刷新放大内容。
watch(
  () => [props.showMarkers, props.canShowAnswer] as const,
  () => {
    if (!zoomOpen.value) return;
    const canvas = canvasRef.value;
    if (canvas && canvas.width > 0) zoomSrc.value = canvas.toDataURL('image/png');
  },
  { flush: 'post' },
);
</script>

<template>
  <section class="result fade-up">
    <div class="statusbar">
      <span class="chip" :class="`tone-${statusTone}`">{{ statusText }}</span>
      <span class="meta">{{ cellCount }} × {{ cellCount }}</span>
      <span class="meta">{{ elapsedLabel }}</span>
    </div>

    <div
      class="frame"
      role="button"
      tabindex="0"
      :aria-label="`答案预览，点击放大查看。当前${showMarkers ? '显示答案' : '显示原图'}`"
      @click="openZoom"
      @keydown.enter.prevent="openZoom"
      @keydown.space.prevent="openZoom"
    >
      <canvas
        ref="canvasRef"
        :aria-label="`棋盘标记结果，共 ${cellCount} 行 ${cellCount} 列`"
      ></canvas>
      <span class="zoom-hint" aria-hidden="true">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="m16 16 4 4M11 8v6M8 11h6" />
        </svg>
        放大
      </span>
    </div>

    <div v-if="canShowAnswer" class="segmented" role="group" aria-label="查看模式">
      <button type="button" :class="{ active: !showMarkers }" @click="emit('toggle', false)">
        原图
      </button>
      <span class="divider" aria-hidden="true"></span>
      <button type="button" :class="{ active: showMarkers }" @click="emit('toggle', true)">
        答案
      </button>
    </div>

    <div class="actions">
      <button class="btn btn-primary" type="button" :disabled="saving" @click="save">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.9"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M12 4v11m0 0 4-4m-4 4-4-4" />
          <path d="M5 17v2.5h14V17" />
        </svg>
        {{ saving ? '正在保存…' : '保存图片' }}
      </button>
      <button class="btn btn-ghost" type="button" @click="emit('crop')">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.9"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M4 9V4h5M20 15v5h-5M4 4l5 5M20 20l-5-5" />
        </svg>
        校正棋盘
      </button>
    </div>

    <button class="btn btn-quiet pick" type="button" @click="emit('pick')">换一张截图</button>

    <ul v-if="warnings.length > 0" class="warnings">
      <li v-for="warning in warnings" :key="warning">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.9"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M12 8v5M12 16.5v.5" />
          <circle cx="12" cy="12" r="9" />
        </svg>
        {{ warning }}
      </li>
    </ul>

    <p v-if="exportError" class="export-error" role="alert">{{ exportError }}</p>

    <!-- 放大查看 -->
    <div v-if="zoomOpen" class="overlay" @click="zoomOpen = false">
      <div class="zoom-toolbar" @click.stop>
        <button
          v-for="scale in [1, 2, 3]"
          :key="scale"
          type="button"
          :class="{ active: zoomScale === scale }"
          @click="zoomScale = scale"
        >
          {{ scale }}×
        </button>
        <button type="button" class="close" aria-label="关闭放大预览" @click="zoomOpen = false">
          ✕
        </button>
      </div>
      <div class="zoom-body" @click.stop>
        <img
          :src="zoomSrc"
          :alt="showMarkers ? '答案放大预览' : '原图放大预览'"
          :style="{ width: `${zoomScale * 100}%`, maxWidth: 'none' }"
        />
      </div>
    </div>

    <!-- 保存结果 -->
    <div v-if="saveOpen" class="overlay" @click="closeSave">
      <div class="sheet" role="dialog" aria-modal="true" aria-label="保存答案图" @click.stop>
        <h3>答案图已生成</h3>
        <p>若浏览器没有自动下载，长按下方图片保存到相册。</p>
        <img v-if="exportUrl" :src="exportUrl" :alt="exportName" />
        <div class="sheet-actions">
          <a class="btn btn-primary" :href="exportUrl" :download="exportName">下载图片</a>
          <button class="btn btn-ghost" type="button" @click="closeSave">完成</button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.result {
  padding-top: 8px;
}

.statusbar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 2px 2px 12px;
}

.chip {
  height: 28px;
  padding: 0 11px;
  font-size: 12.5px;
}

.tone-good {
  background: var(--green-soft);
  color: var(--green);
}

.tone-warn {
  background: var(--accent-soft);
  color: var(--accent-deep);
}

.tone-danger {
  background: var(--danger-soft);
  color: var(--danger);
}

.tone-neutral {
  background: color-mix(in srgb, var(--ink) 6%, transparent);
  color: var(--ink-2);
}

.meta {
  font-size: 12.5px;
  color: var(--ink-3);
  font-variant-numeric: tabular-nums;
}

.meta + .meta::before {
  content: '·';
  margin-right: 8px;
  color: var(--line-strong);
}

.frame {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 8px;
  border-radius: var(--radius-lg);
  background: linear-gradient(180deg, #272320, #1b1815);
  box-shadow: var(--shadow-md);
  cursor: zoom-in;
  overflow: hidden;
  min-height: 200px;
}

.frame canvas {
  display: block;
  max-width: 100%;
  max-height: min(58dvh, 620px);
  width: auto;
  height: auto;
  border-radius: calc(var(--radius-lg) - 8px);
}

.zoom-hint {
  position: absolute;
  right: 14px;
  bottom: 14px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  padding: 0 10px;
  border-radius: 999px;
  background: rgb(20 18 16 / 62%);
  color: #f5eee3;
  font-size: 12px;
  backdrop-filter: blur(6px);
  pointer-events: none;
  opacity: 0.85;
}

.zoom-hint svg {
  width: 14px;
  height: 14px;
}

.segmented {
  display: flex;
  align-items: center;
  width: fit-content;
  margin: 14px auto 0;
  padding: 4px;
  border-radius: 999px;
  background: var(--paper-deep);
  border: 1px solid var(--line);
}

.segmented button {
  min-height: 38px;
  padding: 0 22px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--ink-2);
  font-size: 14px;
  font-weight: 600;
  transition:
    background-color 160ms var(--ease-out),
    color 160ms var(--ease-out),
    box-shadow 160ms var(--ease-out);
}

.segmented button.active {
  background: var(--card);
  color: var(--ink);
  box-shadow: var(--shadow-sm);
}

.segmented .divider {
  width: 1px;
  height: 18px;
  background: var(--line-strong);
  opacity: 0.55;
}

.actions {
  display: grid;
  grid-template-columns: 1.15fr 1fr;
  gap: 10px;
  margin-top: 16px;
}

.actions .btn {
  width: 100%;
  min-height: 54px;
}

.actions svg {
  width: 19px;
  height: 19px;
}

.pick {
  display: block;
  margin: 12px auto 0;
  width: fit-content;
}

.warnings {
  list-style: none;
  margin: 18px 0 0;
  padding: 14px 16px;
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--accent-soft) 55%, var(--card));
  border: 1px solid color-mix(in srgb, var(--accent) 22%, var(--line));
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.warnings li {
  display: flex;
  gap: 8px;
  font-size: 13px;
  line-height: 1.55;
  color: var(--accent-deep);
}

.warnings svg {
  flex: none;
  width: 16px;
  height: 16px;
  margin-top: 2px;
}

.export-error {
  margin: 12px 0 0;
  font-size: 13px;
  color: var(--danger);
}

.overlay {
  position: fixed;
  inset: 0;
  z-index: 40;
  background: rgb(18 15 12 / 88%);
  backdrop-filter: blur(10px);
  display: flex;
  flex-direction: column;
  animation: fadeIn 200ms var(--ease-out) both;
}

.zoom-toolbar {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 6px;
  padding: max(14px, env(safe-area-inset-top)) 14px 10px;
}

.zoom-toolbar button {
  min-width: 52px;
  min-height: 40px;
  padding: 0 14px;
  border-radius: 999px;
  border: 1px solid rgb(255 255 255 / 20%);
  background: rgb(255 255 255 / 8%);
  color: #f4ede2;
  font-size: 13px;
  font-weight: 600;
}

.zoom-toolbar button.active {
  background: #f4ede2;
  color: #241d16;
}

.zoom-toolbar button.close {
  margin-left: auto;
  min-width: 44px;
}

.zoom-body {
  flex: 1;
  overflow: auto;
  padding: 0 12px 12px;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  -webkit-overflow-scrolling: touch;
}

.zoom-body img {
  border-radius: 14px;
  box-shadow: 0 20px 60px rgb(0 0 0 / 45%);
}

.sheet {
  margin: auto;
  width: min(92vw, 460px);
  max-height: 86dvh;
  overflow: auto;
  background: var(--card);
  border-radius: var(--radius-lg);
  padding: 22px;
  box-shadow: var(--shadow-lg);
  animation: fadeUp 240ms var(--ease-out) both;
}

.sheet h3 {
  margin: 0 0 4px;
  font-size: 18px;
}

.sheet p {
  margin: 0 0 14px;
  font-size: 13px;
  color: var(--ink-2);
}

.sheet img {
  width: 100%;
  max-height: 46dvh;
  object-fit: contain;
  border-radius: var(--radius-md);
  background: var(--paper-deep);
  margin-bottom: 16px;
}

.sheet-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.sheet-actions .btn {
  text-decoration: none;
  min-height: 50px;
}

@keyframes fadeIn {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
</style>
