import { PDFDocument, rgb } from 'pdf-lib'

export const FIDUCIAL_CONFIG = {
  insetRatioX: 0.025,
  insetRatioY: 0.02,
  sizeRatio: 0.026,
}

/**
 * Menambahkan 4 fiducial markers (kotak konsentris hitam-putih-hitam) di keempat sudut
 * setiap halaman PDF agar kamera HP & scanner dapat meluruskan kertas dengan presisi tinggi
 * tanpa mengubah tata letak isi soal.
 *
 * @param {ArrayBuffer|Uint8Array} pdfBytes
 * @returns {Promise<Uint8Array>}
 */
export async function addCornerMarkersToPdf(pdfBytes) {
  const pdfDoc = await PDFDocument.load(pdfBytes)
  const pages = pdfDoc.getPages()

  for (const page of pages) {
    const { width, height } = page.getSize()
    const size = Math.max(14, Math.min(22, Math.round(width * FIDUCIAL_CONFIG.sizeRatio)))
    const insetX = Math.max(12, Math.round(width * FIDUCIAL_CONFIG.insetRatioX))
    const insetY = Math.max(12, Math.round(height * FIDUCIAL_CONFIG.insetRatioY))

    const corners = [
      { x: insetX, y: height - insetY - size }, // Top-Left
      { x: width - insetX - size, y: height - insetY - size }, // Top-Right
      { x: insetX, y: insetY }, // Bottom-Left
      { x: width - insetX - size, y: insetY }, // Bottom-Right
    ]

    for (const c of corners) {
      // Lapisan luar hitam
      page.drawRectangle({
        x: c.x,
        y: c.y,
        width: size,
        height: size,
        color: rgb(0, 0, 0),
      })
      // Cincin putih di tengah (memudahkan OpenCV RETR_TREE mendeteksi nested square tanpa false positive)
      const midPad = size * 0.2
      page.drawRectangle({
        x: c.x + midPad,
        y: c.y + midPad,
        width: size - midPad * 2,
        height: size - midPad * 2,
        color: rgb(1, 1, 1),
      })
      // Inti hitam di pusat
      const innerPad = size * 0.36
      page.drawRectangle({
        x: c.x + innerPad,
        y: c.y + innerPad,
        width: size - innerPad * 2,
        height: size - innerPad * 2,
        color: rgb(0, 0, 0),
      })
    }
  }

  return pdfDoc.save()
}

