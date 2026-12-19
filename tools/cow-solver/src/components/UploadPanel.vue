<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import CowMascot from './CowMascot.vue';
import { createExampleFile } from '../core/sample/exampleScreenshot';

defineProps<{ errorMessage?: string }>();
const emit = defineEmits<{ (e: 'file', file: File): void }>();

const fileInput = ref<HTMLInputElement | null>(null);
const dragging = ref(false);
const preparingExample = ref(false);
const exampleError = ref('');

function openPicker(): void {
  fileInput.value?.click();
}

function submitFile(file: File | undefined | null): void {
  if (!file) return;
  emit('file', file);
}

function onFileChange(event: Event): void {
  const input = event.target as HTMLInputElement;
  submitFile(input.files?.[0]);
  input.value = '';
}

function onDrop(event: DragEvent): void {
  dragging.value = false;
  submitFile(event.dataTransfer?.files?.[0]);
}

function onPaste(event: ClipboardEvent): void {
  const items = event.clipboardData?.items;
  if (!items) return;
  for (const item of items) {
    if (item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) {
        event.preventDefault();
        submitFile(file);
        return;
      }
    }
  }
}

async function loadExample(): Promise<void> {
  preparingExample.value = true;
  exampleError.value = '';
  try {
    const file = await createExampleFile();
    emit('file', file);
  } catch (error) {
    exampleError.value = error instanceof Error ? error.message : '示例生成失败';
  } finally {
    preparingExample.value = false;
  }
}

onMounted(() => window.addEventListener('paste', onPaste));
onUnmounted(() => window.removeEventListener('paste', onPaste));
</script>

<template>
  <section class="hero">
    <div class="mascot-wrap">
      <CowMascot />
    </div>

    <h1>截图一放，<span class="accent">答案就现</span></h1>
    <p class="lede">自动找到棋盘、认出颜色分区，把每头小牛标回原图。</p>

    <div
      class="dropzone"
      :class="{ dragging }"
      role="button"
      tabindex="0"
      aria-label="选择游戏截图"
      @click="openPicker"
      @keydown.enter.prevent="openPicker"
      @keydown.space.prevent="openPicker"
      @dragover.prevent="dragging = true"
      @dragleave.prevent="dragging = false"
      @drop.prevent="onDrop"
    >
      <input
        ref="fileInput"
        class="sr-only"
        type="file"
        accept="image/*"
        aria-hidden="true"
        tabindex="-1"
        @change="onFileChange"
      />
      <span class="upload-icon" aria-hidden="true">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5" />
          <path d="M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15" />
        </svg>
      </span>
      <span class="drop-title">选择截图</span>
      <span class="drop-sub">相册、文件、拖拽或粘贴</span>
    </div>

    <p class="formats">支持 PNG · JPG · WebP，最长边建议不超过 4000px</p>

    <div class="features">
      <span>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <rect x="5" y="10" width="14" height="10" rx="2.5" />
          <path d="M8.5 10V7.5a3.5 3.5 0 0 1 7 0V10" />
        </svg>
        图片不上传
      </span>
      <span>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M13 3 5 13.5h5.5L10 21l8-10.5h-5.5L13 3Z" />
        </svg>
        本地实时计算
      </span>
      <span>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <rect x="7" y="2.5" width="10" height="19" rx="2.5" />
          <path d="M11 18.5h2" />
        </svg>
        手机优先
      </span>
    </div>

    <button class="example" type="button" :disabled="preparingExample" @click="loadExample">
      <span>{{ preparingExample ? '正在生成示例…' : '先用示例棋盘试试' }}</span>
      <svg
        v-if="!preparingExample"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M5 12h13M13 6l6 6-6 6" />
      </svg>
    </button>

    <p v-if="errorMessage || exampleError" class="alert" role="alert">
      {{ exampleError || errorMessage }}
    </p>
  </section>
</template>

<style scoped>
.hero {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  padding: 18px 0 8px;
}

.mascot-wrap {
  width: 148px;
  margin-bottom: 4px;
}

h1 {
  margin: 6px 0 6px;
  font-size: clamp(28px, 7.4vw, 38px);
  line-height: 1.22;
  font-weight: 750;
  letter-spacing: -0.015em;
}

.accent {
  color: var(--accent-deep);
  position: relative;
  white-space: nowrap;
}

.accent::after {
  content: '';
  position: absolute;
  left: 2%;
  right: 2%;
  bottom: 0.06em;
  height: 0.16em;
  background: color-mix(in srgb, var(--accent) 28%, transparent);
  border-radius: 999px;
  z-index: -1;
}

.lede {
  margin: 0 0 22px;
  max-width: 30em;
  color: var(--ink-2);
  font-size: 15px;
}

.dropzone {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 26px 18px 24px;
  border-radius: var(--radius-lg);
  border: 2px dashed var(--line-strong);
  background: color-mix(in srgb, var(--card) 80%, transparent);
  transition:
    border-color 160ms var(--ease-out),
    background-color 160ms var(--ease-out),
    transform 160ms var(--ease-out);
  cursor: pointer;
}

.dropzone:hover {
  border-color: color-mix(in srgb, var(--accent) 55%, var(--line-strong));
  background: var(--card);
}

.dropzone.dragging {
  border-color: var(--accent);
  background: var(--accent-soft);
  transform: scale(1.006);
}

.upload-icon {
  width: 54px;
  height: 54px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  color: var(--accent-ink);
  background: linear-gradient(180deg, #d8764b, var(--accent));
  box-shadow: 0 8px 20px rgb(169 79 43 / 28%);
  margin-bottom: 10px;
}

.upload-icon svg {
  width: 25px;
  height: 25px;
}

.drop-title {
  font-size: 18px;
  font-weight: 700;
  letter-spacing: 0.01em;
}

.drop-sub {
  font-size: 13.5px;
  color: var(--ink-3);
}

.formats {
  margin: 10px 0 18px;
  font-size: 12.5px;
  color: var(--ink-3);
}

.features {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin-bottom: 22px;
}

.features span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 11px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--card) 70%, transparent);
  border: 1px solid var(--line);
  color: var(--ink-2);
  font-size: 12.5px;
  font-weight: 550;
}

.features svg {
  width: 14px;
  height: 14px;
  color: var(--green);
}

.example {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 6px;
  border: 0;
  background: transparent;
  color: var(--accent-deep);
  font-size: 14.5px;
  font-weight: 600;
}

.example svg {
  width: 16px;
  height: 16px;
  transition: transform 160ms var(--ease-out);
}

.example:hover:not(:disabled) svg {
  transform: translateX(3px);
}

.example:disabled {
  opacity: 0.6;
}

.alert {
  width: 100%;
  margin: 14px 0 0;
  padding: 11px 14px;
  border-radius: var(--radius-sm);
  background: var(--danger-soft);
  color: var(--danger);
  font-size: 13.5px;
  text-align: left;
}
</style>
