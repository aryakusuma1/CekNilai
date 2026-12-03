<script setup>
defineProps({
  ready: { type: Boolean, default: false },
  error: { type: String, default: '' },
})
</script>

<template>
  <div class="flex items-center gap-2">
    <span
      v-if="ready"
      class="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700 ring-1 ring-emerald-200"
    >
      <span class="h-2 w-2 rounded-full bg-emerald-500"></span>
      OpenCV.js Siap
    </span>
    <span
      v-else-if="error"
      class="inline-flex items-center rounded-full bg-rose-50 px-3 py-1 text-xs font-medium text-rose-700 ring-1 ring-rose-200"
    >
      {{ error }}
    </span>
    <span
      v-else
      class="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700 ring-1 ring-amber-200"
    >
      Memuat OpenCV.js...
    </span>
  </div>
</template>

