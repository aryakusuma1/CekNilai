import { onUnmounted, ref } from 'vue'
import { adaptImageFiles } from '../adapters/fileUploadAdapter.js'
import { gradeExamPages } from '../core/engine/graderEngine.js'
import { computeScoreSummary } from '../core/utils/scoreCalculator.js'

/**
 * Mengelola sesi koreksi lembar siswa (upload file/foto, pemanggilan graderEngine, & edit manual).
 */
export function useGradingSession(cvInstance, cvError, masterData, answerKeys) {
  const studentFiles = ref([])
  const studentPreviews = ref([])
  const autoMatchPage = ref(true)
  const isGrading = ref(false)
  const gradingError = ref('')
  const gradingResult = ref(null)

  function revokeStudentPreviews() {
    for (const item of studentPreviews.value) {
      if (item?.url) URL.revokeObjectURL(item.url)
    }
  }

  onUnmounted(revokeStudentPreviews)

  function selectStudentFiles(files) {
    if (!files?.length) return
    revokeStudentPreviews()
    studentFiles.value = files
    studentPreviews.value = files.map((f) => ({ name: f.name, url: URL.createObjectURL(f) }))
    gradingError.value = ''
  }

  function clearStudentFiles() {
    revokeStudentPreviews()
    studentFiles.value = []
    studentPreviews.value = []
    gradingError.value = ''
  }

  function resetGradingResult() {
    gradingResult.value = null
    gradingError.value = ''
  }

  async function runGrading() {
    if (!masterData.value || studentFiles.value.length === 0) return
    if (!cvInstance.value) {
      gradingError.value = cvError.value || 'OpenCV.js masih dimuat, silakan tunggu sebentar.'
      return
    }

    isGrading.value = true
    gradingError.value = ''
    try {
      const studentCanvases = await adaptImageFiles(studentFiles.value, 1400)
      gradingResult.value = gradeExamPages(
        cvInstance.value,
        studentCanvases,
        masterData.value.pages,
        answerKeys.value,
        {
          maxScore: 100,
          autoMatchPage: autoMatchPage.value,
        }
      )
    } catch (err) {
      gradingError.value = err?.message || 'Terjadi kesalahan saat memproses gambar siswa.'
    } finally {
      isGrading.value = false
    }
  }

  function toggleManualCorrect(detail) {
    if (!gradingResult.value) return
    detail.is_correct = !detail.is_correct
    detail.flag_reason = null
    const summary = computeScoreSummary(
      gradingResult.value.questionDetails,
      gradingResult.value.totalQuestions,
      100
    )
    Object.assign(gradingResult.value, summary)
  }

  return {
    studentFiles,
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
  }
}

