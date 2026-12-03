<script setup>
import { computed, nextTick, ref, watch } from 'vue'

const props = defineProps({
  result: { type: Object, required: true },
  masterData: { type: Object, default: null },
})

const emit = defineEmits(['toggle-correct'])

const activePageIdx = ref(0)
const alignedCanvasEl = ref(null)

const activePageResult = computed(() => {
  if (!props.result?.pageResults?.length) return null
  return props.result.pageResults[activePageIdx.value] || props.result.pageResults[0]
})

function drawAligned() {
  const canvas = alignedCanvasEl.value
  const pageRes = activePageResult.value
  if (!canvas || !pageRes || !pageRes.aligned || !pageRes.alignedPreview) return

  const { width, height, data } = pageRes.alignedPreview
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  ctx.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0)

  const masterPage = props.masterData?.pages.find((p) => p.pageNumber === pageRes.pageNumber)
  if (!masterPage) return

  ctx.lineWidth = 2.5
  ctx.font = 'bold 14px sans-serif'
  for (const detail of pageRes.details) {
    const masterQ = masterPage.questions.find((q) => q.q_num === detail.q_num)
    if (!masterQ) continue

    for (const [opt, box] of Object.entries(masterQ.options)) {
      const optUpper = opt.toUpperCase()
      const isDetected = detail.detected === optUpper
      const isExpected = detail.expected === optUpper

      if (isDetected && detail.is_correct) {
        ctx.strokeStyle = '#16a34a'
        ctx.fillStyle = 'rgba(22, 163, 74, 0.22)'
      } else if (isDetected && !detail.is_correct) {
        ctx.strokeStyle = '#dc2626'
        ctx.fillStyle = 'rgba(220, 38, 38, 0.22)'
      } else if (isExpected) {
        ctx.strokeStyle = '#2563eb'
        ctx.fillStyle = 'rgba(37, 99, 235, 0.12)'
      } else {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.7)'
        ctx.fillStyle = 'rgba(148, 163, 184, 0.05)'
      }

      ctx.fillRect(box.x, box.y, box.w, box.h)
      ctx.strokeRect(box.x, box.y, box.w, box.h)

      const m = detail.optionMetrics?.[opt]
      if (m) {
        ctx.fillStyle = '#0f172a'
        ctx.fillText(`${detail.q_num}${opt} (${m.score})`, box.x, Math.max(14, box.y - 3))
      }
    }
  }
}

watch(
  () => props.result,
  async () => {
    activePageIdx.value = 0
    await nextTick()
    drawAligned()
  },
  { immediate: true }
)

watch(activePageIdx, async () => {
  await nextTick()
  drawAligned()
})
</script>

<template>
  <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 class="text-base font-bold text-slate-900">Hasil Koreksi Otomatis</h2>
        <p class="text-xs text-slate-500">
          Terbaca {{ result.gradedQuestions }} dari {{ result.totalQuestions }} soal
        </p>
      </div>
      <span
        class="rounded-full px-3 py-1 text-xs font-semibold"
        :class="result.hasFlags ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'"
      >
        {{ result.hasFlags ? 'Perlu Cek (Auto-Flag)' : 'Aman' }}
      </span>
    </div>

    <div class="mt-4 grid grid-cols-3 gap-3 text-center">
      <div class="rounded-xl bg-emerald-50 p-3">
        <div class="text-xs font-medium text-emerald-700">Benar</div>
        <div class="mt-0.5 text-2xl font-bold text-emerald-800">{{ result.correctCount }}</div>
      </div>
      <div class="rounded-xl bg-rose-50 p-3">
        <div class="text-xs font-medium text-rose-700">Salah</div>
        <div class="mt-0.5 text-2xl font-bold text-rose-800">{{ result.wrongCount }}</div>
      </div>
      <div class="rounded-xl bg-blue-50 p-3">
        <div class="text-xs font-medium text-blue-700">Nilai Akhir</div>
        <div class="mt-0.5 text-2xl font-bold text-blue-800">{{ result.score }}</div>
      </div>
    </div>

    <div class="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
      <button
        v-for="d in result.questionDetails"
        :key="d.q_num"
        type="button"
        @click="emit('toggle-correct', d)"
        class="rounded-xl border p-2 text-left text-xs transition hover:shadow-xs"
        :class="
          d.detected === 'OUT_OF_FRAME'
            ? 'border-slate-200 bg-slate-50 text-slate-400'
            : d.flag_reason
              ? 'border-amber-300 bg-amber-50 text-amber-900'
              : d.is_correct
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-rose-200 bg-rose-50 text-rose-900'
        "
      >
        <div class="flex items-center justify-between font-bold">
          <span>No. {{ d.q_num }}</span>
          <span>{{ d.detected }}</span>
        </div>
        <div class="mt-0.5 text-[11px] opacity-80">Kunci: {{ d.expected || '-' }}</div>
        <div v-if="d.flag_reason" class="mt-1 truncate text-[10px] font-medium text-amber-700" :title="d.flag_reason">
          {{ d.flag_reason }}
        </div>
      </button>
    </div>
    <p class="mt-2 text-[11px] text-slate-400">
      Tips: Klik salah satu kotak nomor di atas untuk mengubah status Benar/Salah secara manual (1 klik).
    </p>

    <div class="mt-5 border-t border-slate-200 pt-4">
      <div class="mb-2 flex items-center justify-between">
        <h3 class="text-xs font-semibold uppercase tracking-wide text-slate-600">
          Inspeksi Alignment & Pembacaan Opsi
        </h3>
        <div class="flex gap-1">
          <button
            v-for="(pr, idx) in result.pageResults"
            :key="idx"
            type="button"
            @click="activePageIdx = idx"
            class="rounded-md px-2 py-1 text-xs font-medium"
            :class="activePageIdx === idx ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-600'"
          >
            Hal {{ pr.pageNumber }}
          </button>
        </div>
      </div>

      <div v-if="activePageResult && !activePageResult.aligned" class="rounded-lg bg-rose-50 p-3 text-xs text-rose-700">
        {{ activePageResult.error }}
      </div>
      <div v-else-if="activePageResult" class="space-y-2">
        <p class="text-[11px] text-slate-500">
          Metode Pelurusan: <strong>{{ activePageResult.alignmentMethod }}</strong>
          (Inliers: {{ activePageResult.inliers }})
        </p>
        <div class="overflow-auto rounded-xl border border-slate-200 bg-slate-100 p-2">
          <canvas ref="alignedCanvasEl" class="mx-auto h-auto max-w-full rounded shadow-xs"></canvas>
        </div>
      </div>
    </div>
  </div>
</template>

