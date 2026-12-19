<script setup lang="ts">
import { computed, onUnmounted } from 'vue';
import UploadPanel from './components/UploadPanel.vue';
import ProcessingPanel from './components/ProcessingPanel.vue';
import ResultPanel from './components/ResultPanel.vue';
import CropEditor from './components/CropEditor.vue';
import { useCowSolver } from './composables/useCowSolver';
import type { Rect } from './types';

const {
  phase,
  stage,
  image,
  recognition,
  solve,
  objectUrl,
  fileName,
  errorMessage,
  cropReason,
  showMarkers,
  warnings,
  totalElapsedMs,
  isBusy,
  isReady,
  canShowAnswer,
  statusText,
  statusTone,
  reset,
  loadFile,
  retry,
  recognize,
  cancel,
  openCrop,
  closeCrop,
} = useCowSolver();

const showUpload = computed(
  () => phase.value === 'idle' || (phase.value === 'error' && !image.value),
);
const showResult = computed(
  () =>
    (isReady.value || phase.value === 'needs-crop') &&
    recognition.value !== null &&
    solve.value !== null,
);
const cropOpen = computed(() => phase.value === 'needs-crop' && image.value !== null);

function onFile(file: File): void {
  void loadFile(file);
}

function onApply(payload: { bounds: Rect; size: number }): void {
  void recognize(payload.bounds, payload.size);
}

function onToggle(value: boolean): void {
  showMarkers.value = value;
}

function onCrop(): void {
  openCrop('拖动选框或改选规格，然后重新识别。');
}

onUnmounted(reset);
</script>

<template>
  <div class="shell">
    <header class="topbar">
      <div class="brand">
        <span class="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 32 32">
            <ellipse
              cx="16"
              cy="18"
              rx="9"
              ry="8.4"
              fill="#fdf1e2"
              stroke="#8d4c2c"
              stroke-width="1.6"
            />
            <ellipse
              cx="7.2"
              cy="12"
              rx="3.4"
              ry="2.4"
              fill="#f7e3cb"
              stroke="#8d4c2c"
              stroke-width="1.2"
              transform="rotate(-22 7.2 12)"
            />
            <ellipse
              cx="24.8"
              cy="12"
              rx="3.4"
              ry="2.4"
              fill="#f7e3cb"
              stroke="#8d4c2c"
              stroke-width="1.2"
              transform="rotate(22 24.8 12)"
            />
            <circle cx="12.8" cy="17" r="1.5" fill="#2f2117" />
            <circle cx="19.2" cy="17" r="1.5" fill="#2f2117" />
            <ellipse cx="16" cy="21.4" rx="3.6" ry="2.5" fill="#f2b7a4" />
          </svg>
        </span>
        <span class="brand-name">找小牛</span>
      </div>
      <span class="privacy">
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
        本地处理
      </span>
    </header>

    <main class="main">
      <UploadPanel v-if="showUpload" :error-message="errorMessage" @file="onFile" />

      <ProcessingPanel
        v-if="isBusy"
        :stage="stage"
        :decoding="phase === 'decoding'"
        @cancel="cancel"
      />

      <ResultPanel
        v-else-if="showResult && image && recognition && solve"
        :image="image"
        :object-url="objectUrl"
        :recognition="recognition"
        :solve="solve"
        :show-markers="showMarkers"
        :status-text="statusText"
        :status-tone="statusTone"
        :total-elapsed-ms="totalElapsedMs"
        :warnings="warnings"
        :file-name="fileName || '找小牛-截图'"
        :can-show-answer="canShowAnswer"
        @toggle="onToggle"
        @crop="onCrop"
        @pick="reset"
      />

      <section v-else-if="phase === 'cancelled' && image" class="card notice fade-up">
        <h2>已取消</h2>
        <p>截图还在，可以从这里继续识别。</p>
        <div class="notice-actions">
          <button class="btn btn-primary" type="button" @click="retry">继续识别</button>
          <button class="btn btn-ghost" type="button" @click="reset">换一张</button>
        </div>
      </section>

      <section v-else-if="phase === 'error' && image" class="card notice fade-up">
        <h2>这张图没处理成功</h2>
        <p>{{ errorMessage }}</p>
        <div class="notice-actions">
          <button class="btn btn-primary" type="button" @click="retry">重试</button>
          <button class="btn btn-ghost" type="button" @click="openCrop()">手动框选</button>
        </div>
        <button class="btn btn-quiet" type="button" @click="reset">换一张截图</button>
      </section>
    </main>

    <footer class="foot">
      <span>图片只在浏览器内处理，不会上传到任何服务器</span>
    </footer>

    <CropEditor
      v-if="cropOpen && image"
      :image="image"
      :object-url="objectUrl"
      :initial-bounds="recognition?.bounds ?? null"
      :initial-size="recognition?.board.size ?? 10"
      :reason="cropReason"
      :busy="isBusy"
      @apply="onApply"
      @cancel="closeCrop"
    />
  </div>
</template>

<style scoped>
.shell {
  width: 100%;
  max-width: 720px;
  margin: 0 auto;
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  padding: 0 clamp(16px, 4.5vw, 28px) calc(16px + env(safe-area-inset-bottom));
}

.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 2px 4px;
}

.brand {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.brand-mark {
  width: 30px;
  height: 30px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: var(--accent-soft);
  border: 1px solid color-mix(in srgb, var(--accent) 22%, var(--line));
}

.brand-mark svg {
  width: 24px;
  height: 24px;
}

.brand-name {
  font-size: 16px;
  font-weight: 750;
  letter-spacing: 0.02em;
}

.privacy {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  border-radius: 999px;
  background: var(--green-soft);
  color: var(--green);
  font-size: 11.5px;
  font-weight: 600;
}

.privacy svg {
  width: 13px;
  height: 13px;
}

.main {
  flex: 1;
  padding-top: 2px;
}

.foot {
  padding: 26px 0 4px;
  text-align: center;
  font-size: 11.5px;
  color: var(--ink-3);
}

.notice {
  margin-top: 26px;
  padding: 24px;
  max-width: 460px;
  margin-inline: auto;
  text-align: center;
  animation: fadeUp 300ms var(--ease-out) both;
}

.notice h2 {
  margin: 0 0 6px;
  font-size: 19px;
}

.notice p {
  margin: 0 0 18px;
  font-size: 13.5px;
  color: var(--ink-2);
}

.notice-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin-bottom: 8px;
}

.notice-actions .btn {
  width: 100%;
}
</style>
