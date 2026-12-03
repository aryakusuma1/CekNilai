<script setup>
import StatusBadge from '../components/common/StatusBadge.vue'
import AnswerKeyCard from '../components/exam/AnswerKeyCard.vue'
import MasterPreviewCanvas from '../components/exam/MasterPreviewCanvas.vue'
import MasterUploadCard from '../components/exam/MasterUploadCard.vue'
import GradingResultPanel from '../components/grading/GradingResultPanel.vue'
import StudentUploadCard from '../components/grading/StudentUploadCard.vue'
import { useExamSetup } from '../composables/useExamSetup.js'
import { useGradingSession } from '../composables/useGradingSession.js'
import { useOpenCv } from '../composables/useOpenCv.js'

const { cvReady, cvError, cvInstance } = useOpenCv()

const {
  optionCount,
  optionLettersUpper,
  questionNumbers,
  masterFileName,
  masterData,
  isProcessingMaster,
  masterError,
  isStampingMarkers,
  keyInputMode,
  answerKeys,
  pasteKeyText,
  isExtractingKeySheet,
  keyScanStatus,
  keyScanError,
  keySheetPreviews,
  uploadMasterPdf,
  changeOptionCount,
  downloadMarkedPdf,
  setAnswerKey,
  applyPastedKeys,
  uploadKeySheets,
} = useExamSetup(cvInstance, cvError)

const {
  studentPreviews,
  autoMatchPage,
  isGrading,
  gradingError,
  gradingResult,
  selectStudentFiles,
  clearStudentFiles,
  resetGradingResult,
  runGrading,
  toggleManualCorrect,
} = useGradingSession(cvInstance, cvError, masterData, answerKeys)

async function onUploadMaster(file) {
  resetGradingResult()
  await uploadMasterPdf(file)
}

async function onChangeOptionCount(nextCount) {
  resetGradingResult()
  await changeOptionCount(nextCount)
}
</script>

<template>
  <div class="min-h-screen bg-slate-50 pb-16">
    <header class="sticky top-0 z-20 border-b border-slate-200 bg-white">
      <div class="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
        <div>
          <h1 class="text-lg font-bold text-slate-900">CekNilai — Core Engine (Tahap 1)</h1>
          <p class="text-xs text-slate-500">
            Zero-Touch PDF Extractor + Hybrid OpenCV Alignment (Clean Architecture)
          </p>
        </div>
        <StatusBadge :ready="cvReady" :error="cvError" />
      </div>
    </header>

    <div v-if="cvError" class="mx-auto mt-4 max-w-6xl px-4">
      <div class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
        Gagal memuat mesin OpenCV.js: {{ cvError }} — silakan muat ulang halaman.
      </div>
    </div>

    <main class="mx-auto mt-6 grid max-w-6xl gap-6 px-4 lg:grid-cols-12">
      <section class="space-y-6 lg:col-span-5">
        <MasterUploadCard
          :option-count="optionCount"
          :master-file-name="masterFileName"
          :master-data="masterData"
          :is-processing="isProcessingMaster"
          :is-stamping="isStampingMarkers"
          :error="masterError"
          @upload-pdf="onUploadMaster"
          @change-option-count="onChangeOptionCount"
          @download-marked="downloadMarkedPdf"
        />

        <AnswerKeyCard
          :disabled="!masterData"
          v-model:mode="keyInputMode"
          v-model:paste-text="pasteKeyText"
          :question-numbers="questionNumbers"
          :option-letters="optionLettersUpper"
          :answer-keys="answerKeys"
          :previews="keySheetPreviews"
          :is-extracting="isExtractingKeySheet"
          :scan-status="keyScanStatus"
          :scan-error="keyScanError"
          @apply-pasted="applyPastedKeys"
          @set-key="setAnswerKey"
          @upload-key-sheets="uploadKeySheets"
        />

        <StudentUploadCard
          :has-master="Boolean(masterData)"
          :cv-ready="cvReady"
          :cv-error="cvError"
          :previews="studentPreviews"
          v-model:auto-match-page="autoMatchPage"
          :is-grading="isGrading"
          :grading-error="gradingError"
          @select-files="selectStudentFiles"
          @clear-files="clearStudentFiles"
          @run-grading="runGrading"
        />
      </section>

      <section class="space-y-6 lg:col-span-7">
        <GradingResultPanel
          v-if="gradingResult"
          :result="gradingResult"
          :master-data="masterData"
          @toggle-correct="toggleManualCorrect"
        />

        <MasterPreviewCanvas
          :master-data="masterData"
          :answer-keys="answerKeys"
        />
      </section>
    </main>
  </div>
</template>

