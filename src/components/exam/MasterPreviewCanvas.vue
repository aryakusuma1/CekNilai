<script setup>
import { computed, nextTick, ref, watch } from 'vue'

const props = defineProps({
  masterData: { type: Object, default: null },
  answerKeys: { type: Object, default: () => ({}) },
})

const activePageIdx = ref(0)
const showOverlay = ref(true)
const canvasEl = ref(null)

const activePage = computed(() => {
  if (!props.masterData?.pages?.length) return null
  return props.masterData.pages[activePageIdx.value] || props.masterData.pages[0]
})

function draw() {
  const canvas = canvasEl.value
  const page = activePage.value
  if (!canvas || !page) return

  canvas.width = page.width
  canvas.height = page.height
  const ctx = canvas.getContext('2d')
  ctx.drawImage(page.canvas, 0, 0)

  if (!showOverlay.value) return

  ctx.lineWidth = 2
  ctx.font = 'bold 14px sans-serif'
  for (const q of page.questions) {
    for (const [opt, box] of Object.entries(q.options)) {
      const expected = props.answerKeys[String(q.q_num)]
      const isKey = expected && expected.toLowerCase() === opt
      ctx.strokeStyle = isKey ? '#16a34a' : '#2563eb'
      ctx.fillStyle = isKey ? 'rgba(22, 163, 74, 0.16)' : 'rgba(37, 99, 235, 0.08)'
      ctx.fillRect(box.x, box.y, box.w, box.h)
      ctx.strokeRect(box.x, box.y, box.w, box.h)

      ctx.fillStyle = isKey ? '#15803d' : '#1d4ed8'
      ctx.fillText(`${q.q_num}${opt}`, box.x + 2, Math.max(14, box.y - 3))
    }
  }
}

watch(
  () => props.masterData,
  async () => {
    activePageIdx.value = 0
    await nextTick()
    draw()
  }
)

watch([activePageIdx, showOverlay, () => props.answerKeys], async () => {
  await nextTick()
  draw()
})
</script>

<template>
  <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 class="text-sm font-semibold uppercase tracking-wide text-slate-800">
        Pratinjau Master Soal (Opsi Terdeteksi Otomatis)
      </h2>
      <label v-if="masterData" class="flex items-center gap-1.5 text-xs text-slate-600">
        <input v-model="showOverlay" type="checkbox" />
        Tampilkan kotak opsi
      </label>
    </div>

    <div v-if="masterData" class="mt-3">
      <div class="mb-3 flex flex-wrap gap-1.5">
        <button
          v-for="(page, idx) in masterData.pages"
          :key="page.pageNumber"
          type="button"
          @click="activePageIdx = idx"
          class="rounded-lg px-3 py-1 text-xs font-medium transition"
          :class="activePageIdx === idx ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'"
        >
          Hal {{ page.pageNumber }} ({{ page.questions.length }} soal)
        </button>
      </div>
      <div class="overflow-auto rounded-xl border border-slate-200 bg-slate-100 p-2">
        <canvas ref="canvasEl" class="mx-auto h-auto max-w-full rounded bg-white shadow-xs"></canvas>
      </div>
    </div>
    <div
      v-else
      class="mt-4 flex h-64 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-400"
    >
      Upload PDF Master Soal di sebelah kiri untuk melihat pratinjau halaman dan kotak opsi otomatis.
    </div>
  </div>
</template>

