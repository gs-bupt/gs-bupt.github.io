<script setup lang="ts">
import { computed } from 'vue';
import type { WorkerStage } from '../workers/protocol';

const props = defineProps<{ stage: WorkerStage | null; decoding: boolean }>();
const emit = defineEmits<{ (e: 'cancel'): void }>();

const steps = [
  { key: 'detecting', label: '定位棋盘' },
  { key: 'recognizing', label: '识别颜色区域' },
  { key: 'solving', label: '计算答案' },
] as const;

const activeIndex = computed(() => {
  if (props.decoding) return -1;
  if (!props.stage) return 0;
  return steps.findIndex((step) => step.key === props.stage);
});

const title = computed(() => {
  if (props.decoding) return '正在读取图片';
  if (props.stage === 'recognizing') return '正在识别颜色区域';
  if (props.stage === 'solving') return '正在计算答案';
  return '正在定位棋盘';
});
</script>

<template>
  <section class="processing card" aria-live="polite">
    <div class="scanner" aria-hidden="true">
      <span class="ring"></span>
      <span class="core">
        <svg viewBox="0 0 32 32">
          <ellipse
            cx="16"
            cy="17"
            rx="9"
            ry="8"
            fill="#fff6ec"
            stroke="#a9542e"
            stroke-width="1.4"
          />
          <ellipse
            cx="7.5"
            cy="11.5"
            rx="3.4"
            ry="2.4"
            fill="#f7e3cb"
            stroke="#a9542e"
            stroke-width="1.2"
            transform="rotate(-22 7.5 11.5)"
          />
          <ellipse
            cx="24.5"
            cy="11.5"
            rx="3.4"
            ry="2.4"
            fill="#f7e3cb"
            stroke="#a9542e"
            stroke-width="1.2"
            transform="rotate(22 24.5 11.5)"
          />
          <circle cx="13" cy="16" r="1.5" fill="#2f2117" />
          <circle cx="19" cy="16" r="1.5" fill="#2f2117" />
          <ellipse cx="16" cy="20.5" rx="3.6" ry="2.6" fill="#f2b7a4" />
        </svg>
      </span>
    </div>

    <h2>{{ title }}</h2>
    <p class="sub">图片只在本机解析，不会上传</p>

    <ol class="steps">
      <li
        v-for="(step, index) in steps"
        :key="step.key"
        :class="{
          done: activeIndex > index,
          active: activeIndex === index,
          waiting: activeIndex < index,
        }"
      >
        <span class="dot" aria-hidden="true"></span>
        {{ step.label }}
      </li>
    </ol>

    <button class="btn btn-ghost" type="button" @click="emit('cancel')">取消</button>
  </section>
</template>

<style scoped>
.processing {
  margin-top: 26px;
  padding: 34px 26px 26px;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  max-width: 420px;
  margin-inline: auto;
  animation: fadeUp 300ms var(--ease-out) both;
}

.scanner {
  position: relative;
  width: 84px;
  height: 84px;
  display: grid;
  place-items: center;
  margin-bottom: 18px;
}

.ring {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  border: 3px solid color-mix(in srgb, var(--accent) 16%, var(--line));
  border-top-color: var(--accent);
  animation: spin 1.15s linear infinite;
}

.core {
  width: 56px;
  height: 56px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: var(--accent-soft);
}

.core svg {
  width: 34px;
  height: 34px;
}

h2 {
  margin: 0 0 4px;
  font-size: 19px;
  font-weight: 700;
}

.sub {
  margin: 0;
  font-size: 13px;
  color: var(--ink-3);
}

.steps {
  display: flex;
  align-items: center;
  gap: 4px;
  list-style: none;
  margin: 24px 0 26px;
  padding: 0;
  width: 100%;
  justify-content: center;
}

.steps li {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  color: var(--ink-3);
  white-space: nowrap;
}

.steps li:not(:last-child)::after {
  content: '';
  width: 16px;
  height: 1px;
  background: var(--line-strong);
  margin-left: 2px;
}

.dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--line-strong);
  transition: background-color 200ms var(--ease-out);
}

.steps li.active {
  color: var(--ink);
  font-weight: 650;
}

.steps li.active .dot {
  background: var(--accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 18%, transparent);
  animation: pulseSoft 1.4s ease-in-out infinite;
}

.steps li.done {
  color: var(--green);
}

.steps li.done .dot {
  background: var(--green);
}

.processing .btn {
  min-width: 132px;
}

@media (max-width: 360px) {
  .steps {
    gap: 2px;
  }
  .steps li {
    font-size: 11.5px;
  }
  .steps li:not(:last-child)::after {
    width: 8px;
  }
}
</style>
