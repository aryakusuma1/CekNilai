import { computed, onUnmounted, ref, shallowRef } from 'vue'
import { adaptImageFiles } from '../adapters/fileUploadAdapter.js'
import { extractAnswerKeysFromKeySheets } from '../core/engine/graderEngine.js'
import { addCornerMarkersToPdf } from '../core/engine/pdfMarkerStamper.js'
import { processMasterPdf } from '../core/engine/pdfRenderer.js'
import {
  getOptionLetters,
  getUpperOptionLetters,
  parsePastedKeys,
} from '../core/utils/scoreCalculator.js'

/**
 * Mengelola seluruh alur setup ujian (upload PDF Master, jumlah opsi A-E, marker opsional, dan kunci jawaban).
 */
export function useExamSetup(cvInstance, cvError) {
  const optionCount = ref(3) // 3 = A-C, 4 = A-D, 5 = A-E
  const masterFileName = ref('')
  const masterPdfBytes = shallowRef(null)
  const masterData = shallowRef(null)
  const isProcessingMaster = ref(false)
  const masterError = ref('')
  const isStampingMarkers = ref(false)

  const keyInputMode = ref('quick') // 'quick' | 'scan'
  const answerKeys = ref({})
  const pasteKeyText = ref('')
  const isExtractingKeySheet = ref(false)
  const keyScanStatus = ref('')
  const keyScanError = ref('')
  const keySheetPreviews = ref([])

  const optionLettersUpper = computed(() => getUpperOptionLetters(optionCount.value))

  const questionNumbers = computed(() => {
    if (!masterData.value) return []
    const nums = []
    for (const page of masterData.value.pages) {
      for (const q of page.questions) {
        nums.push(q.q_num)
      }
    }
    return nums.sort((a, b) => a - b)
  })

  function revokeKeyPreviews() {
    for (const item of keySheetPreviews.value) {
      if (item?.url) URL.revokeObjectURL(item.url)
    }
  }

  onUnmounted(revokeKeyPreviews)

  async function parseCurrentMasterBytes(bytes) {
    isProcessingMaster.value = true
    masterError.value = ''
    try {
      const optionLetters = getOptionLetters(optionCount.value)
      const parsed = await processMasterPdf(bytes, { targetWidth: 1200, optionLetters })
      masterData.value = parsed

      const allowed = new Set(getUpperOptionLetters(optionCount.value))
      const nextKeys = {}
      for (const p of parsed.pages) {
        for (const q of p.questions) {
          const prev = answerKeys.value[String(q.q_num)]
          nextKeys[String(q.q_num)] = prev && allowed.has(prev) ? prev : 'A'
        }
      }
      answerKeys.value = nextKeys
    } catch (err) {
      masterError.value = err?.message || 'Gagal membaca PDF Master.'
    } finally {
      isProcessingMaster.value = false
    }
  }

  async function uploadMasterPdf(file) {
    if (!file) return
    masterFileName.value = file.name
    const buffer = await file.arrayBuffer()
    const bytes = new Uint8Array(buffer)
    masterPdfBytes.value = bytes
    await parseCurrentMasterBytes(bytes)
  }

  async function changeOptionCount(nextCount) {
    optionCount.value = nextCount
    if (masterPdfBytes.value) {
      await parseCurrentMasterBytes(masterPdfBytes.value)
    }
  }

  async function downloadMarkedPdf() {
    if (!masterPdfBytes.value) return
    isStampingMarkers.value = true
    try {
      const stampedBytes = await addCornerMarkersToPdf(masterPdfBytes.value)
      const blob = new Blob([stampedBytes], { type: 'application/pdf' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = masterFileName.value.replace(/\.pdf$/i, '') + '_4marker.pdf'
      a.click()
      URL.revokeObjectURL(url)
    } finally {
      isStampingMarkers.value = false
    }
  }

  function setAnswerKey(qNum, letter) {
    answerKeys.value = { ...answerKeys.value, [String(qNum)]: letter }
  }

  function applyPastedKeys() {
    const parsed = parsePastedKeys(pasteKeyText.value, questionNumbers.value, optionCount.value)
    if (Object.keys(parsed).length === 0) return
    answerKeys.value = { ...answerKeys.value, ...parsed }
  }

  async function uploadKeySheets(files) {
    if (!files?.length) return
    revokeKeyPreviews()
    keySheetPreviews.value = files.map((f) => ({ name: f.name, url: URL.createObjectURL(f) }))
    keyScanError.value = ''
    keyScanStatus.value = ''

    if (!masterData.value) {
      keyScanError.value = 'Upload PDF Master Soal terlebih dahulu di langkah 1.'
      return
    }
    if (!cvInstance.value) {
      keyScanError.value = cvError.value || 'OpenCV.js masih dimuat, tunggu beberapa detik lalu pilih foto lagi.'
      return
    }

    isExtractingKeySheet.value = true
    keyScanStatus.value = 'Membaca lembar kunci jawaban...'
    try {
      const canvases = await adaptImageFiles(files, 1400)
      const res = extractAnswerKeysFromKeySheets(cvInstance.value, canvases, masterData.value.pages)
      answerKeys.value = { ...answerKeys.value, ...res.answerKeys }
      const count = Object.keys(res.answerKeys).length
      keyScanStatus.value =
        count > 0
          ? `Berhasil mengekstrak ${count} kunci jawaban dari foto lembar kunci.`
          : 'Tidak ada silangan kunci yang terbaca. Pastikan foto halaman soal cukup terang dan utuh.'
    } catch (err) {
      keyScanError.value = err?.message || 'Gagal membaca lembar kunci.'
      keyScanStatus.value = ''
    } finally {
      isExtractingKeySheet.value = false
    }
  }

  return {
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
  }
}

