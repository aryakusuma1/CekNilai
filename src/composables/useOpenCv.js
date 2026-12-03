import { onMounted, ref, shallowRef } from 'vue'
import { getOpenCv } from '../core/engine/opencvLoader.js'

/**
 * Composable manajemen status inisialisasi OpenCV.js (singleton).
 */
export function useOpenCv() {
  const cvReady = ref(false)
  const cvError = ref('')
  const cvInstance = shallowRef(null)

  onMounted(async () => {
    try {
      cvInstance.value = await getOpenCv()
      cvReady.value = true
    } catch (err) {
      cvError.value = err?.message || 'Gagal memuat OpenCV.js'
    }
  })

  return {
    cvReady,
    cvError,
    cvInstance,
  }
}

