<script setup>
defineProps({
  optionCount: { type: Number, default: 3 },
  masterFileName: { type: String, default: '' },
  masterData: { type: Object, default: null },
  isProcessing: { type: Boolean, default: false },
  isStamping: { type: Boolean, default: false },
  error: { type: String, default: '' },
})

const emit = defineEmits(['upload-pdf', 'change-option-count', 'download-marked'])

const optionChoices = [
  { value: 3, label: 'A–C (3 Opsi)' },
  { value: 4, label: 'A–D (4 Opsi)' },
  { value: 5, label: 'A–E (5 Opsi)' },
]

function onFileChange(event) {
  const file = event.target.files?.[0]
  if (file) emit('upload-pdf', file)
}
</script>

<template>
  <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
    <div class="flex items-center justify-between">
      <h2 class="text-sm font-semibold uppercase tracking-wide text-slate-800">
        1. Upload PDF Master Soal
      </h2>
      <span class="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
        Zero-Touch
      </span>
    </div>
    <p class="mt-1 text-xs text-slate-500">
      Cukup upload file PDF soal asli. Halaman dan posisi opsi dideteksi otomatis.
    </p>

    <div class="mt-3 flex gap-1.5 rounded-lg bg-slate-100 p-1 text-xs font-medium">
      <button
        v-for="choice in optionChoices"
        :key="choice.value"
        type="button"
        @click="emit('change-option-count', choice.value)"
        class="flex-1 rounded-md py-1.5 transition"
        :class="optionCount === choice.value ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-800'"
      >
        {{ choice.label }}
      </button>
    </div>

    <label
      class="mt-3 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-5 text-center transition hover:border-blue-400 hover:bg-blue-50/40"
    >
      <span class="text-sm font-medium text-slate-700">
        {{ masterFileName || 'Pilih file PDF Master Soal (.pdf)' }}
      </span>
      <span class="mt-1 text-xs text-slate-400">Contoh: Soal PJOK / Bahasa Indonesia</span>
      <input type="file" accept="application/pdf" class="hidden" @change="onFileChange" />
    </label>

    <p v-if="isProcessing" class="mt-3 text-xs font-medium text-blue-600">
      Membaca PDF dan mengekstrak opsi soal otomatis...
    </p>
    <p v-if="error" class="mt-3 text-xs font-medium text-rose-600">{{ error }}</p>

    <div v-if="masterData" class="mt-4 space-y-3 rounded-xl bg-slate-50 p-3 text-xs">
      <div class="flex flex-wrap gap-2">
        <span class="rounded-md bg-white px-2.5 py-1 font-medium text-slate-700 ring-1 ring-slate-200">
          {{ masterData.totalPages }} Halaman
        </span>
        <span class="rounded-md bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700 ring-1 ring-emerald-200">
          {{ masterData.totalQuestions }} Soal Terdeteksi
        </span>
        <span class="rounded-md bg-white px-2.5 py-1 text-slate-600 ring-1 ring-slate-200">
          Text Layer: {{ masterData.hasTextLayer ? 'Ada' : 'Tidak Ada' }}
        </span>
      </div>

      <button
        type="button"
        :disabled="isStamping"
        @click="emit('download-marked')"
        class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
      >
        {{ isStamping ? 'Menyiapkan PDF...' : 'Opsional: Unduh PDF + 4 Marker Sudut (Untuk Cetak Berikutnya)' }}
      </button>
    </div>
  </div>
</template>

