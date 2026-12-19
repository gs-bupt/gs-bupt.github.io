<script setup lang="ts">
withDefaults(defineProps<{ halo?: boolean; animated?: boolean }>(), {
  halo: true,
  animated: true,
});
</script>

<template>
  <div class="mascot" :class="{ animated }" aria-hidden="true">
    <svg v-if="halo" class="halo" viewBox="0 0 160 160">
      <defs>
        <radialGradient id="cow-halo" cx="50%" cy="45%" r="60%">
          <stop offset="0%" stop-color="#f6dcc8" />
          <stop offset="62%" stop-color="#f3e3d2" />
          <stop offset="100%" stop-color="#f7efe3" stop-opacity="0" />
        </radialGradient>
      </defs>
      <circle cx="80" cy="80" r="78" fill="url(#cow-halo)" />
    </svg>

    <svg class="cow" viewBox="0 0 160 150">
      <!-- 牛角 -->
      <path
        d="M60 42c-2-10 3-17 11-19-2 6-1 12 3 16"
        fill="#f3d8a5"
        stroke="#b0764f"
        stroke-width="2.6"
        stroke-linejoin="round"
      />
      <path
        d="M100 42c2-10-3-17-11-19 2 6 1 12-3 16"
        fill="#f3d8a5"
        stroke="#b0764f"
        stroke-width="2.6"
        stroke-linejoin="round"
      />

      <!-- 耳朵 -->
      <ellipse
        cx="32"
        cy="64"
        rx="20"
        ry="12"
        fill="#f7e3cb"
        stroke="#b0764f"
        stroke-width="3"
        transform="rotate(-34 32 64)"
      />
      <ellipse
        cx="128"
        cy="64"
        rx="20"
        ry="12"
        fill="#f7e3cb"
        stroke="#b0764f"
        stroke-width="3"
        transform="rotate(34 128 64)"
      />
      <ellipse cx="33" cy="65" rx="10" ry="5" fill="#f3c6b4" transform="rotate(-34 33 65)" />
      <ellipse cx="127" cy="65" rx="10" ry="5" fill="#f3c6b4" transform="rotate(34 127 65)" />

      <!-- 脸 -->
      <ellipse cx="80" cy="84" rx="52" ry="47" fill="#fdf1e2" stroke="#b0764f" stroke-width="3" />

      <!-- 斑块 -->
      <ellipse cx="46" cy="64" rx="17" ry="12" fill="#a9693f" transform="rotate(-22 46 64)" />
      <ellipse cx="116" cy="92" rx="12" ry="9" fill="#a9693f" transform="rotate(12 116 92)" />
      <path d="M120 58c6-3 11 0 12 5 1 4-2 7-6 7-5 0-8-3-8-6 0-3 1-5 2-6Z" fill="#a9693f" />

      <!-- 头顶毛发 -->
      <path
        d="M66 39c2-10 9-13 12-5 2-11 10-11 12-3"
        fill="none"
        stroke="#b0764f"
        stroke-width="4"
        stroke-linecap="round"
      />

      <!-- 眼睛 -->
      <circle cx="64" cy="80" r="4.8" fill="#2f2117" />
      <circle cx="96" cy="80" r="4.8" fill="#2f2117" />
      <circle cx="65.6" cy="78.2" r="1.5" fill="#fff" />
      <circle cx="97.6" cy="78.2" r="1.5" fill="#fff" />

      <!-- 腮红 -->
      <circle cx="50" cy="94" r="6.5" fill="#f3c6b4" opacity="0.75" />
      <circle cx="110" cy="94" r="6.5" fill="#f3c6b4" opacity="0.75" />

      <!-- 口鼻 -->
      <ellipse cx="80" cy="99" rx="18" ry="13" fill="#f2b7a4" stroke="#e09c88" stroke-width="2" />
      <ellipse cx="73" cy="97" rx="3.2" ry="4.4" fill="#8d4c2c" />
      <ellipse cx="87" cy="97" rx="3.2" ry="4.4" fill="#8d4c2c" />
      <path
        d="M80 103c0 4-4 6-7 4M80 103c0 4 4 6 7 4"
        fill="none"
        stroke="#b0764f"
        stroke-width="2.2"
        stroke-linecap="round"
      />
    </svg>
  </div>
</template>

<style scoped>
.mascot {
  position: relative;
  width: 100%;
  max-width: 150px;
  margin: 0 auto;
  aspect-ratio: 1;
}

.mascot > svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.cow {
  transform-origin: 50% 80%;
}

.animated .cow {
  animation: bob 5s var(--ease-out) infinite;
}

.animated .halo {
  animation: breathe 7s ease-in-out infinite;
}

@keyframes bob {
  0%,
  100% {
    transform: translateY(0) rotate(0deg);
  }
  50% {
    transform: translateY(-3px) rotate(-1.2deg);
  }
}

@keyframes breathe {
  0%,
  100% {
    opacity: 0.9;
    transform: scale(1);
  }
  50% {
    opacity: 1;
    transform: scale(1.035);
  }
}
</style>
