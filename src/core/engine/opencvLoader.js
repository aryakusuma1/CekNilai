let cachedCvPromise = null

async function resolveCvCandidate(candidate) {
  const resolved =
    candidate && (candidate instanceof Promise || typeof candidate.then === 'function')
      ? await candidate
      : candidate

  if (resolved && resolved.Mat) {
    return resolved
  }
  if (typeof globalThis !== 'undefined' && globalThis.cv && globalThis.cv.Mat) {
    return globalThis.cv
  }

  return new Promise((resolve, reject) => {
    const target = resolved || globalThis.cv
    if (!target) {
      reject(new Error('OpenCV.js gagal dimuat.'))
      return
    }
    if (typeof target.then === 'function') {
      target.then((ready) => resolve(ready)).catch(reject)
      return
    }
    const prev = target.onRuntimeInitialized
    target.onRuntimeInitialized = () => {
      if (typeof prev === 'function') prev()
      resolve(target)
    }
  })
}

function loadOpenCvScriptInBrowser(scriptUrl = '/vendor/opencv.js') {
  if (globalThis.cv) {
    return resolveCvCandidate(globalThis.cv)
  }

  return new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-ceknilai-opencv="1"]')
    const onReady = () => {
      resolveCvCandidate(globalThis.cv).then(resolve).catch(reject)
    }

    if (existing) {
      if (globalThis.cv) {
        onReady()
        return
      }
      existing.addEventListener('load', onReady, { once: true })
      existing.addEventListener('error', () => reject(new Error('Gagal memuat skrip /vendor/opencv.js.')), { once: true })
      return
    }

    const script = document.createElement('script')
    script.src = scriptUrl
    script.async = true
    script.dataset.ceknilaiOpencv = '1'
    script.onload = onReady
    script.onerror = () => reject(new Error('Gagal memuat skrip /vendor/opencv.js.'))
    document.head.appendChild(script)
  })
}

/**
 * Memuat dan menginisialisasi instance OpenCV.js sekali saja (singleton).
 * Di browser memuat skrip statis /vendor/opencv.js untuk menghindari bug pembungkus CJS/Promise Vite,
 * sedangkan di Node.js (unit test) memuat paket @techstark/opencv-js langsung.
 *
 * @returns {Promise<any>}
 */
export async function getOpenCv() {
  if (!cachedCvPromise) {
    if (typeof document !== 'undefined') {
      cachedCvPromise = loadOpenCvScriptInBrowser('/vendor/opencv.js').catch((err) => {
        cachedCvPromise = null
        throw err
      })
    } else {
      const nodePkg = '@techstark/opencv-js'
      cachedCvPromise = import(/* @vite-ignore */ nodePkg)
        .then((mod) => resolveCvCandidate(mod.default ?? mod))
        .catch((err) => {
          cachedCvPromise = null
          throw err
        })
    }
  }
  return cachedCvPromise
}
