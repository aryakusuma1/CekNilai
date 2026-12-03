/**
 * Lapis 1: Input Adapter (Upload Gambar / Foto / Hasil Scan)
 * Menghasilkan output seragam berupa array HTMLCanvasElement / ImageData berurutan [Hal1, Hal2, ..., HalN]
 * sehingga Lapis 2 (Core Engine) tidak bergantung pada sumber input (Kamera HP, Upload File, atau Scanner).
 */

/**
 * Memuat File/Blob gambar menjadi HTMLImageElement.
 * @param {File|Blob} file
 * @returns {Promise<HTMLImageElement>}
 */
export function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = (err) => {
      URL.revokeObjectURL(url)
      reject(err)
    }
    img.src = url
  })
}

/**
 * Mengonversi gambar (HTMLImageElement / HTMLCanvasElement) menjadi canvas kerja
 * dengan lebar maksimum standar (default 1400px) agar ringan di OpenCV.js.
 *
 * @param {HTMLImageElement|HTMLCanvasElement} source
 * @param {number} maxWidth
 * @returns {HTMLCanvasElement}
 */
export function normalizeInputToCanvas(source, maxWidth = 1400) {
  const srcW = source.naturalWidth || source.width
  const srcH = source.naturalHeight || source.height
  const scale = srcW > maxWidth ? maxWidth / srcW : 1
  const targetW = Math.round(srcW * scale)
  const targetH = Math.round(srcH * scale)

  const canvas = document.createElement('canvas')
  canvas.width = targetW
  canvas.height = targetH
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(source, 0, 0, targetW, targetH)
  return canvas
}

/**
 * Adapter utama untuk array File gambar yang diupload atau diambil lewat <input capture>.
 * @param {File[]} files
 * @param {number} maxWidth
 * @returns {Promise<HTMLCanvasElement[]>}
 */
export async function adaptImageFiles(files, maxWidth = 1400) {
  const canvases = []
  for (const file of files) {
    const img = await loadImageFromFile(file)
    canvases.push(normalizeInputToCanvas(img, maxWidth))
  }
  return canvases
}

