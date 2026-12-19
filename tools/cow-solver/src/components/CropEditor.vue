<script setup lang="ts">
import { computed, ref } from 'vue';
import type { Rect } from '../types';
import type { DecodedImage } from '../core/image/decode';

const props = defineProps<{
  image: DecodedImage;
  objectUrl: string;
  initialBounds: Rect | null;
  initialSize: number;
  reason: string;
  busy: boolean;
}>();

const emit = defineEmits<{
  (e: 'apply', payload: { bounds: Rect; size: number }): void;
  (e: 'cancel'): void;
}>();

interface NormRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const SIZES = Array.from({ length: 10 }, (_, index) => index + 6);
const MIN_SPAN = 0.12;

const stageRef = ref<HTMLElement | null>(null);
const size = ref(clampSize(props.initialSize));

function clampSize(value: number): number {
  return Math.min(15, Math.max(6, Math.round(value) || 10));
}

function safeBounds(bounds: Rect | null): NormRect {
  if (!bounds || bounds.width <= 0 || bounds.height <= 0) {
    return { x: 0.08, y: 0.24, w: 0.84, h: 0.52 };
  }
  const x = Math.min(0.98, Math.max(0.01, bounds.x / props.image.width));
  const y = Math.min(0.98, Math.max(0.01, bounds.y / props.image.height));
  const w = Math.min(1 - x, Math.max(0.05, bounds.width / props.image.width));
  const h = Math.min(1 - y, Math.max(0.05, bounds.height / props.image.height));
  return { x, y, w, h };
}

const selection = ref<NormRect>(safeBounds(props.initialBounds));

const selectionStyle = computed(() => ({
  left: `${selection.value.x * 100}%`,
  top: `${selection.value.y * 100}%`,
  width: `${selection.value.w * 100}%`,
  height: `${selection.value.h * 100}%`,
}));

const pixelLabel = computed(() => {
  const width = Math.round(selection.value.w * props.image.width);
  const height = Math.round(selection.value.h * props.image.height);
  return `${width} × ${height}px`;
});

type Corner = 'nw' | 'ne' | 'sw' | 'se';
type DragMode = 'new' | 'move' | Corner;

interface DragState {
  mode: DragMode;
  startX: number;
  startY: number;
  origin: NormRect;
}

let drag: DragState | null = null;

function pointOf(event: PointerEvent): { x: number; y: number } {
  const stage = stageRef.value;
  if (!stage) return { x: 0, y: 0 };
  const rect = stage.getBoundingClientRect();
  return {
    x: Math.min(1, Math.max(0, (event.clientX - rect.left) / Math.max(1, rect.width))),
    y: Math.min(1, Math.max(0, (event.clientY - rect.top) / Math.max(1, rect.height))),
  };
}

function insideRect(point: { x: number; y: number }, rect: NormRect): boolean {
  return (
    point.x >= rect.x &&
    point.x <= rect.x + rect.w &&
    point.y >= rect.y &&
    point.y <= rect.y + rect.h
  );
}

function onPointerDown(event: PointerEvent): void {
  if (props.busy) return;
  const stage = stageRef.value;
  if (!stage) return;
  event.preventDefault();
  const point = pointOf(event);
  const target = event.target as HTMLElement | null;
  const corner = target?.dataset.corner as Corner | undefined;

  let mode: DragMode;
  if (corner) {
    mode = corner;
  } else if (insideRect(point, selection.value)) {
    mode = 'move';
  } else {
    mode = 'new';
  }

  drag = { mode, startX: point.x, startY: point.y, origin: { ...selection.value } };
  if (mode === 'new') {
    selection.value = { x: point.x, y: point.y, w: MIN_SPAN, h: MIN_SPAN };
  }
  stage.setPointerCapture(event.pointerId);
}

function applyDrag(point: { x: number; y: number }): void {
  if (!drag) return;
  const { mode, startX, startY, origin } = drag;
  let next: NormRect = { ...origin };

  if (mode === 'new') {
    const x = Math.min(startX, point.x);
    const y = Math.min(startY, point.y);
    next = {
      x,
      y,
      w: Math.max(MIN_SPAN, Math.abs(point.x - startX)),
      h: Math.max(MIN_SPAN, Math.abs(point.y - startY)),
    };
  } else if (mode === 'move') {
    const dx = point.x - startX;
    const dy = point.y - startY;
    next.x = Math.min(1 - origin.w, Math.max(0, origin.x + dx));
    next.y = Math.min(1 - origin.h, Math.max(0, origin.y + dy));
  } else {
    const right = origin.x + origin.w;
    const bottom = origin.y + origin.h;
    if (mode === 'nw' || mode === 'sw') {
      next.x = Math.min(right - MIN_SPAN, Math.max(0, point.x));
      next.w = right - next.x;
    }
    if (mode === 'ne' || mode === 'se') {
      next.w = Math.min(1 - origin.x, Math.max(MIN_SPAN, point.x - origin.x));
    }
    if (mode === 'nw' || mode === 'ne') {
      next.y = Math.min(bottom - MIN_SPAN, Math.max(0, point.y));
      next.h = bottom - next.y;
    }
    if (mode === 'sw' || mode === 'se') {
      next.h = Math.min(1 - origin.y, Math.max(MIN_SPAN, point.y - origin.y));
    }
  }

  next.x = Math.min(1 - MIN_SPAN, Math.max(0, next.x));
  next.y = Math.min(1 - MIN_SPAN, Math.max(0, next.y));
  next.w = Math.min(1 - next.x, Math.max(MIN_SPAN, next.w));
  next.h = Math.min(1 - next.y, Math.max(MIN_SPAN, next.h));
  selection.value = next;
}

function onPointerMove(event: PointerEvent): void {
  if (!drag) return;
  event.preventDefault();
  applyDrag(pointOf(event));
}

function onPointerUp(event: PointerEvent): void {
  if (!drag) return;
  drag = null;
  const stage = stageRef.value;
  if (stage?.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId);
}

function resetSelection(): void {
  selection.value = safeBounds(props.initialBounds);
}

function apply(): void {
  const rect = selection.value;
  const bounds: Rect = {
    x: Math.round(rect.x * props.image.width),
    y: Math.round(rect.y * props.image.height),
    width: Math.max(8, Math.round(rect.w * props.image.width)),
    height: Math.max(8, Math.round(rect.h * props.image.height)),
  };
  emit('apply', { bounds, size: size.value });
}
</script>

<template>
  <div class="crop-overlay" role="dialog" aria-modal="true" aria-label="校正棋盘">
    <div class="crop-sheet">
      <header class="crop-head">
        <div>
          <h2>校正棋盘</h2>
          <p>{{ reason }}</p>
        </div>
        <button
          type="button"
          class="close"
          aria-label="取消校正"
          :disabled="busy"
          @click="emit('cancel')"
        >
          ✕
        </button>
      </header>

      <div
        ref="stageRef"
        class="crop-stage"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerUp"
      >
        <img :src="objectUrl" alt="待校正的截图" draggable="false" />
        <div class="selection" :style="selectionStyle">
          <span class="handle nw" data-corner="nw"></span>
          <span class="handle ne" data-corner="ne"></span>
          <span class="handle sw" data-corner="sw"></span>
          <span class="handle se" data-corner="se"></span>
          <span class="size-tag">{{ pixelLabel }}</span>
        </div>
      </div>

      <p class="crop-help">拖动四角调整范围，拖动框内移动，点击空白处重新框选。</p>

      <div class="size-row">
        <span class="size-label">棋盘规格</span>
        <div class="sizes" role="group" aria-label="棋盘规格">
          <button
            v-for="option in SIZES"
            :key="option"
            type="button"
            :class="{ active: size === option }"
            :disabled="busy"
            @click="size = option"
          >
            {{ option }}
          </button>
        </div>
      </div>

      <div class="crop-actions">
        <button type="button" class="btn btn-ghost" :disabled="busy" @click="resetSelection">
          重置
        </button>
        <button type="button" class="btn btn-primary" :disabled="busy" @click="apply">
          {{ busy ? '识别中…' : '重新识别' }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.crop-overlay {
  position: fixed;
  inset: 0;
  z-index: 30;
  background: rgb(20 17 13 / 78%);
  backdrop-filter: blur(8px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 12px;
  overflow: auto;
  animation: fadeIn 180ms var(--ease-out) both;
}

.crop-sheet {
  width: min(96vw, 560px);
  max-height: 94dvh;
  overflow: auto;
  background: var(--card);
  border-radius: var(--radius-lg);
  padding: 18px;
  box-shadow: var(--shadow-lg);
  animation: fadeUp 240ms var(--ease-out) both;
}

.crop-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}

.crop-head h2 {
  margin: 0 0 3px;
  font-size: 19px;
}

.crop-head p {
  margin: 0;
  font-size: 12.5px;
  color: var(--ink-2);
}

.close {
  flex: none;
  width: 40px;
  height: 40px;
  border: 1px solid var(--line);
  border-radius: 50%;
  background: var(--paper-deep);
  color: var(--ink-2);
  font-size: 15px;
}

.crop-stage {
  position: relative;
  margin: 0 auto;
  width: fit-content;
  max-width: 100%;
  border-radius: var(--radius-md);
  overflow: hidden;
  background: #17140f;
  touch-action: none;
  user-select: none;
}

.crop-stage img {
  display: block;
  max-width: 100%;
  max-height: min(48dvh, 520px);
  width: auto;
  height: auto;
  pointer-events: none;
}

.selection {
  position: absolute;
  border: 2px solid #f7d8b0;
  border-radius: 10px;
  box-shadow:
    0 0 0 9999px rgb(10 8 6 / 56%),
    0 0 0 1px rgb(0 0 0 / 30%) inset;
  cursor: move;
  background: rgb(255 240 220 / 6%);
}

.handle {
  position: absolute;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: #fff6ea;
  border: 2px solid var(--accent);
  box-shadow: 0 3px 10px rgb(0 0 0 / 32%);
}

.handle::before {
  content: '';
  position: absolute;
  inset: -8px;
  border-radius: 50%;
}

.handle.nw {
  left: -13px;
  top: -13px;
  cursor: nwse-resize;
}
.handle.ne {
  right: -13px;
  top: -13px;
  cursor: nesw-resize;
}
.handle.sw {
  left: -13px;
  bottom: -13px;
  cursor: nesw-resize;
}
.handle.se {
  right: -13px;
  bottom: -13px;
  cursor: nwse-resize;
}

.size-tag {
  position: absolute;
  left: 50%;
  bottom: -34px;
  transform: translateX(-50%);
  padding: 3px 10px;
  border-radius: 999px;
  background: rgb(20 17 13 / 82%);
  color: #f7ede0;
  font-size: 11.5px;
  white-space: nowrap;
  pointer-events: none;
}

.crop-help {
  margin: 34px 0 14px;
  font-size: 12px;
  color: var(--ink-3);
  text-align: center;
}

.size-row {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 16px;
}

.size-label {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ink-2);
}

.sizes {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 6px;
}

.sizes button {
  min-height: 40px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--paper-deep);
  color: var(--ink-2);
  font-size: 14px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.sizes button.active {
  background: var(--accent);
  border-color: var(--accent-deep);
  color: var(--accent-ink);
  box-shadow: 0 6px 16px rgb(169 79 43 / 26%);
}

.crop-actions {
  display: grid;
  grid-template-columns: 0.8fr 1.3fr;
  gap: 10px;
}

.crop-actions .btn {
  width: 100%;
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
