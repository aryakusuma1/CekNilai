import * as pdfjsLib from 'pdfjs-dist'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { extractQuestionsFromPdfPages, normalizePdfTextItems } from './pdfOptionExtractor.js'

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl

/**
 * Mengonversi gambar canvas berwarna menjadi grayscale kontras standar fotokopi ringan.
 * @param {HTMLCanvasElement} canvas
 */
function convertCanvasToGrayscale(canvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const d = imgData.data
  for (let i = 0; i < d.length; i += 4) {
    const lum = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2])
    d[i] = lum
    d[i + 1] = lum
    d[i + 2] = lum
  }
  ctx.putImageData(imgData, 0, 0)
}

/**
 * Memuat PDF Master Soal Kosong, merender setiap halaman menjadi gambar grayscale referensi,
 * serta mengekstrak koordinat soal & opsi (a, b, c) secara otomatis tanpa intervensi guru.
 *
 * @param {ArrayBuffer|Uint8Array} pdfBytes
 * @param {{ targetWidth?: number, optionLetters?: string[] }} [options]
 */
export async function processMasterPdf(pdfBytes, options = {}) {
  const targetWidth = options.targetWidth ?? 1200
  const optionLetters = options.optionLetters ?? ['a', 'b', 'c']

  // Salin bytes agar PDF.js worker tidak memindahkan/mengosongkan buffer asli jika dipakai lagi oleh pdf-lib
  const dataCopy = new Uint8Array(pdfBytes).slice()
  const loadingTask = pdfjsLib.getDocument({
    data: dataCopy,
    standardFontDataUrl: '/pdfjs/standard_fonts/',
  })
  const pdfDoc = await loadingTask.promise

  const renderedPages = []
  const textPagesData = []

  for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
    const page = await pdfDoc.getPage(pageNum)
    const baseViewport = page.getViewport({ scale: 1.0 })
    const scale = targetWidth / baseViewport.width
    const viewport = page.getViewport({ scale })

    const canvas = document.createElement('canvas')
    canvas.width = Math.round(viewport.width)
    canvas.height = Math.round(viewport.height)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })

    // Isi latar putih solid dulu agar area transparan tidak menjadi hitam
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)

    await page.render({ canvasContext: ctx, viewport }).promise
    convertCanvasToGrayscale(canvas)

    const textContent = await page.getTextContent()
    const lines = normalizePdfTextItems(textContent.items, viewport, pdfjsLib.Util.transform)

    textPagesData.push({
      pageNumber: pageNum,
      width: canvas.width,
      height: canvas.height,
      lines,
    })

    renderedPages.push({
      pageNumber: pageNum,
      width: canvas.width,
      height: canvas.height,
      canvas,
      imageData: ctx.getImageData(0, 0, canvas.width, canvas.height),
    })
  }

  const extracted = extractQuestionsFromPdfPages(textPagesData, optionLetters)

  // Gabungkan hasil ekstraksi ke tiap halaman master
  const pages = renderedPages.map((rp) => {
    const extPage = extracted.pages.find((p) => p.pageNumber === rp.pageNumber)
    return {
      ...rp,
      questions: extPage ? extPage.questions : [],
    }
  })

  return {
    totalPages: pdfDoc.numPages,
    totalQuestions: extracted.totalQuestions,
    hasTextLayer: extracted.hasTextLayer,
    pages,
  }
}
