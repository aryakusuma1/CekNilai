<script setup>
defineProps({
  hasMaster: { type: Boolean, default: false },
  cvReady: { type: Boolean, default: false },
  cvError: { type: String, default: '' },
  previews: { type: Array, default: () => [] },
  autoMatchPage: { type: Boolean, default: true },
  isGrading: { type: Boolean, default: false },
  gradingError: { type: String, default: '' },
})

const emit = defineEmits(['select-files', 'clear-files', 'update:autoMatchPage', 'run-grading'])

function onFilesChange(event) {
  const files = Array.from(event.target.files || [])
  if (files.length) emit('select-files', files)
}
</script>

<template>
  <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs" :class="{ 'opacity-60': !hasMaster }">
    <div class="flex items-center justify-between">
      <h2 class="text-sm font-semibold uppercase tracking-wide text-slate-800">
        3. Uji Koreksi Lembar Siswa
      </h2>
      <span
        v-if="!cvReady && !cvError"
        class="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800"
      >
        Menunggu OpenCV...
      </span>
    </div>
    <p class="mt-1 text-xs text-slate-500">
      Upload foto kertas fotokopian siswa (bisa 1 halaman atau semua halaman sekaligus).
    </p>

    <div class="mt-3 flex gap-2" :class="{ 'pointer-events-none opacity-60': !hasMaster }">
      <label class="flex-1 cursor-pointer rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-center text-xs font-medium text-slate-700 hover:bg-slate-100">
        Pilih Gambar / Galeri
        <input type="file" accept="image/*" multiple class="hidden" @change="onFilesChange" />
      </label>
      <label class="cursor-pointer rounded-xl border border-blue-200 bg-blue-50 px-3 py-2.5 text-center text-xs font-medium text-blue-700 hover:bg-blue-100">
        Kamera HP
        <input type="file" accept="image/*" capture="environment" class="hidden" @change="onFilesChange" />
      </label>
    </div>

    <div v-if="previews.length" class="mt-3 space-y-2">
      <div class="flex items-center justify-between text-xs text-slate-600">
        <span>{{ previews.length }} foto dipilih</span>
        <button type="button" @click="emit('clear-files')" class="text-rose-600 hover:underline">
          Hapus
        </button>
      </div>
      <div class="grid grid-cols-3 gap-2">
        <div
          v-for="(item, idx) in previews"
          :key="idx"
          class="overflow-hidden rounded-lg border border-slate-200 bg-slate-50"
        >
          <img :src="item.url" :alt="item.name" class="h-24 w-full object-cover" />
          <div class="truncate px-1.5 py-1 text-[10px] text-slate-600">{{ item.name }}</div>
        </div>
      </div>
    </div>

    <label class="mt-3 flex items-center gap-2 text-xs text-slate-600">
      <input
        :checked="autoMatchPage"
        @change="emit('update:autoMatchPage', $event.target.checked)"
        type="checkbox"
        class="rounded border-slate-300"
      />
      Cocokkan halaman otomatis (ORB) jika foto tunggal/urutannya acak
    </label>

    <button
      type="button"
      :disabled="!hasMaster || !cvReady || isGrading || previews.length === 0"
      @click="emit('run-grading')"
      class="mt-4 w-full rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
    >
      {{
        !cvReady
          ? 'Menunggu OpenCV.js...'
          : isGrading
            ? 'Sedang Mengoreksi dengan OpenCV...'
            : 'Koreksi Sekarang'
      }}
    </button>

    <p v-if="gradingError" class="mt-2 text-xs font-medium text-rose-600">{{ gradingError }}</p>
  </div>
</template>

