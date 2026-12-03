<script setup>
defineProps({
  disabled: { type: Boolean, default: false },
  mode: { type: String, default: 'quick' },
  pasteText: { type: String, default: '' },
  questionNumbers: { type: Array, default: () => [] },
  optionLetters: { type: Array, default: () => ['A', 'B', 'C'] },
  answerKeys: { type: Object, default: () => ({}) },
  previews: { type: Array, default: () => [] },
  isExtracting: { type: Boolean, default: false },
  scanStatus: { type: String, default: '' },
  scanError: { type: String, default: '' },
})

const emit = defineEmits([
  'update:mode',
  'update:pasteText',
  'apply-pasted',
  'set-key',
  'upload-key-sheets',
])

function onKeyFilesChange(event) {
  const files = Array.from(event.target.files || [])
  if (files.length) emit('upload-key-sheets', files)
}
</script>

<template>
  <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs" :class="{ 'opacity-50 pointer-events-none': disabled }">
    <h2 class="text-sm font-semibold uppercase tracking-wide text-slate-800">
      2. Kunci Jawaban
    </h2>

    <div class="mt-3 flex gap-2 rounded-lg bg-slate-100 p-1 text-xs font-medium">
      <button
        type="button"
        @click="emit('update:mode', 'quick')"
        class="flex-1 rounded-md py-1.5 transition"
        :class="mode === 'quick' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'"
      >
        Input Cepat ({{ optionLetters.join('/') }})
      </button>
      <button
        type="button"
        @click="emit('update:mode', 'scan')"
        class="flex-1 rounded-md py-1.5 transition"
        :class="mode === 'scan' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'"
      >
        Foto/Upload Lembar Kunci
      </button>
    </div>

    <div v-if="mode === 'quick'" class="mt-3 space-y-3">
      <div class="flex gap-2">
        <input
          :value="pasteText"
          @input="emit('update:pasteText', $event.target.value)"
          type="text"
          :placeholder="`Paste urutan kunci, mis: ${optionLetters.join(' ')} ...`"
          class="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
        />
        <button
          type="button"
          @click="emit('apply-pasted')"
          class="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700"
        >
          Terapkan
        </button>
      </div>

      <div class="grid max-h-56 grid-cols-2 gap-2 overflow-y-auto pr-1">
        <div
          v-for="qNum in questionNumbers"
          :key="qNum"
          class="flex items-center justify-between gap-1 rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
        >
          <span class="font-semibold text-slate-700">No. {{ qNum }}</span>
          <div class="flex flex-wrap gap-1">
            <button
              v-for="opt in optionLetters"
              :key="opt"
              type="button"
              @click="emit('set-key', qNum, opt)"
              class="h-6 w-6 rounded font-semibold transition"
              :class="answerKeys[String(qNum)] === opt ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'"
            >
              {{ opt }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <div v-else class="mt-3 space-y-2.5">
      <label
        class="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-4 text-center hover:border-emerald-400"
      >
        <span class="text-xs font-medium text-slate-700">Upload Foto/Scan Lembar Kunci Guru</span>
        <input type="file" accept="image/*" multiple class="hidden" @change="onKeyFilesChange" />
      </label>

      <div v-if="previews.length" class="grid grid-cols-3 gap-2">
        <div
          v-for="(item, idx) in previews"
          :key="idx"
          class="overflow-hidden rounded-lg border border-slate-200 bg-slate-50"
        >
          <img :src="item.url" :alt="item.name" class="h-24 w-full object-cover" />
          <div class="truncate px-1.5 py-1 text-[10px] text-slate-600">{{ item.name }}</div>
        </div>
      </div>

      <p v-if="isExtracting" class="text-xs text-blue-600">Memproses lembar kunci...</p>
      <p v-if="scanStatus" class="text-xs font-medium text-emerald-700">{{ scanStatus }}</p>
      <p v-if="scanError" class="text-xs font-medium text-rose-600">{{ scanError }}</p>
    </div>
  </div>
</template>

