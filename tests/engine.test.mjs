import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvas } from '@napi-rs/canvas'
import { PDFDocument } from 'pdf-lib'
import {
  extractQuestionsFromPdfPages,
  normalizePdfTextItems,
} from '../src/core/engine/pdfOptionExtractor.js'
import { addCornerMarkersToPdf, FIDUCIAL_CONFIG } from '../src/core/engine/pdfMarkerStamper.js'
import { getOpenCv } from '../src/core/engine/opencvLoader.js'
import {
  detectCornerMarkers,
  gradeExamPages,
} from '../src/core/engine/graderEngine.js'
import {
  getOptionLetters,
  parsePastedKeys,
  computeScoreSummary,
} from '../src/core/utils/scoreCalculator.js'

/**
 * Helper membuat mock text item PDF.js di koordinat canvas (flip y dari bawah ke atas)
 */
function makePdfTextItem(str, canvasX, canvasY, width = 80, fontHeight = 20, pageHeight = 1600) {
  const pdfY = pageHeight - canvasY
  return {
    str,
    width,
    height: fontHeight,
    transform: [1, 0, 0, 1, canvasX, pdfY],
  }
}

test('scoreCalculator: mendukung opsi A-C, A-D, A-E dan kalkulasi skor konsisten', () => {
  assert.deepEqual(getOptionLetters(3), ['a', 'b', 'c'])
  assert.deepEqual(getOptionLetters(5), ['a', 'b', 'c', 'd', 'e'])

  const keys = parsePastedKeys('A D E B', [1, 2, 3, 4], 5)
  assert.deepEqual(keys, { '1': 'A', '2': 'D', '3': 'E', '4': 'B' })

  const summary = computeScoreSummary(
    [
      { detected: 'A', is_correct: true, flag_reason: null },
      { detected: 'E', is_correct: true, flag_reason: null },
      { detected: 'MULTIPLE', is_correct: false, flag_reason: 'Ganda' },
      { detected: 'OUT_OF_FRAME', is_correct: false, flag_reason: 'Terpotong' },
    ],
    4,
    100
  )
  assert.equal(summary.gradedQuestions, 3)
  assert.equal(summary.correctCount, 2)
  assert.equal(summary.wrongCount, 1)
  assert.equal(summary.score, 50)
  assert.equal(summary.hasFlags, true)
})

test('pdfOptionExtractor: mengekstrak soal multi-halaman, layout campuran, c tanpa titik, c.5, dan opsi A-E', () => {
  const w = 1200
  const h = 1600
  const identityTransform = (_vpT, itemT) => [1, 0, 0, 1, itemT[4], h - itemT[5]]
  const viewport = { width: w, height: h, scale: 1, transform: [1, 0, 0, 1, 0, 0] }

  const page1Items = [
    makePdfTextItem('1. Gerakan berpindah tempat disebut...', 120, 300, 380, 22, h),
    makePdfTextItem('a. Lokomotor', 160, 350, 140, 22, h),
    makePdfTextItem('b. Non lokomotor', 160, 395, 180, 22, h),
    makePdfTextItem('c. Manipulatif', 160, 440, 160, 22, h),
    makePdfTextItem('2. Contoh gambar gerak non lokomotor...', 120, 520, 420, 22, h),
    makePdfTextItem('a.', 160, 570, 22, 22, h),
    makePdfTextItem('b.', 450, 570, 22, 22, h),
    makePdfTextItem('c', 740, 570, 14, 22, h),
    makePdfTextItem('Nama : Budi', 680, 120, 150, 22, h),
  ]

  const page2Items = [
    makePdfTextItem('3.Jumlah anak suka jeruk...', 120, 200, 320, 22, h),
    makePdfTextItem('a. 1   b. 2   c.5', 160, 250, 420, 22, h),
  ]

  const pagesData = [
    { pageNumber: 1, width: w, height: h, lines: normalizePdfTextItems(page1Items, viewport, identityTransform) },
    { pageNumber: 2, width: w, height: h, lines: normalizePdfTextItems(page2Items, viewport, identityTransform) },
  ]

  const res = extractQuestionsFromPdfPages(pagesData, ['a', 'b', 'c'])
  assert.equal(res.totalQuestions, 3)
  assert.equal(res.hasTextLayer, true)
  assert.ok(res.pages[0].questions[1].options.c.anchorX > 700)
  assert.ok(res.pages[1].questions[0].options.c)

  // Uji dukungan 5 opsi (A-E)
  const aePage = [
    makePdfTextItem('1. Soal 5 opsi', 120, 200, 200, 22, h),
    makePdfTextItem('a. Satu', 160, 250, 100, 22, h),
    makePdfTextItem('b. Dua', 160, 290, 100, 22, h),
    makePdfTextItem('c. Tiga', 160, 330, 100, 22, h),
    makePdfTextItem('d. Empat', 160, 370, 100, 22, h),
    makePdfTextItem('e. Lima', 160, 410, 100, 22, h),
  ]
  const resAE = extractQuestionsFromPdfPages(
    [{ pageNumber: 1, width: w, height: h, lines: normalizePdfTextItems(aePage, viewport, identityTransform) }],
    ['a', 'b', 'c', 'd', 'e']
  )
  assert.deepEqual(Object.keys(resAE.pages[0].questions[0].options), ['a', 'b', 'c', 'd', 'e'])
})

test('pdfMarkerStamper: menambahkan 4 marker sudut ke PDF tanpa merusak jumlah halaman', async () => {
  const srcDoc = await PDFDocument.create()
  srcDoc.addPage([595, 842])
  srcDoc.addPage([595, 842])
  const srcBytes = await srcDoc.save()

  const stampedBytes = await addCornerMarkersToPdf(srcBytes)
  const outDoc = await PDFDocument.load(stampedBytes)
  assert.equal(outDoc.getPageCount(), 2)
  assert.ok(stampedBytes.length > srcBytes.length)
})

function renderSyntheticExamSheet({ withMarkers = false, studentMode = false } = {}) {
  const w = 1000
  const h = 1400
  const canvas = createCanvas(w, h)
  const ctx = canvas.getContext('2d')

  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, w, h)

  if (withMarkers) {
    const size = Math.max(14, Math.min(22, Math.round(w * FIDUCIAL_CONFIG.sizeRatio * 1.4)))
    const insetX = Math.round(w * FIDUCIAL_CONFIG.insetRatioX)
    const insetY = Math.round(h * FIDUCIAL_CONFIG.insetRatioY)
    const corners = [
      [insetX, insetY],
      [w - insetX - size, insetY],
      [insetX, h - insetY - size],
      [w - insetX - size, h - insetY - size],
    ]
    for (const [cx, cy] of corners) {
      ctx.fillStyle = '#000000'
      ctx.fillRect(cx, cy, size, size)
      ctx.fillStyle = '#ffffff'
      const mp = size * 0.2
      ctx.fillRect(cx + mp, cy + mp, size - mp * 2, size - mp * 2)
      ctx.fillStyle = '#000000'
      const ip = size * 0.36
      ctx.fillRect(cx + ip, cy + ip, size - ip * 2, size - ip * 2)
    }
  }

  ctx.strokeStyle = '#111111'
  ctx.lineWidth = 3
  ctx.strokeRect(100, 90, 800, 90)
  ctx.fillStyle = '#111111'
  ctx.font = 'bold 26px serif'
  ctx.fillText('PENILAIAN AKHIR SEMESTER I - PJOK KELAS II', 140, 130)
  ctx.font = '20px serif'
  ctx.fillText('Nama :', 140, 165)

  if (studentMode) {
    ctx.fillStyle = '#333333'
    ctx.font = 'italic 22px serif'
    ctx.fillText('Siti Aminah', 220, 165)
  }

  const questions = [
    { q_num: 1, text: '1. Gerakan berpindah tempat disebut...', y: 270, layout: 'vertical' },
    { q_num: 2, text: '2. Lari zig-zag dilakukan dengan cara...', y: 520, layout: 'horizontal' },
    { q_num: 3, text: '3. Saat melompat bertumpu dengan...', y: 720, layout: 'vertical' },
    { q_num: 4, text: '4. Memutar lengan termasuk gerak...', y: 970, layout: 'vertical' },
  ]

  const metaQuestions = []
  for (const q of questions) {
    ctx.fillStyle = '#111111'
    ctx.font = '24px serif'
    ctx.fillText(q.text, 100, q.y)

    ctx.strokeStyle = '#222222'
    ctx.lineWidth = 2
    ctx.strokeRect(720, q.y - 20, 90, 60)
    ctx.beginPath()
    ctx.moveTo(720, q.y - 20)
    ctx.lineTo(810, q.y + 40)
    ctx.stroke()

    const opts = {}
    const coords =
      q.layout === 'vertical'
        ? [
            ['a', 150, q.y + 52, 'a. Lokomotor'],
            ['b', 150, q.y + 98, 'b. Non lokomotor'],
            ['c', 150, q.y + 144, 'c. Manipulatif'],
          ]
        : [
            ['a', 150, q.y + 55, 'a. Cepat'],
            ['b', 410, q.y + 55, 'b. Lamban'],
            ['c', 650, q.y + 55, 'c. Berbelok'],
          ]

    for (const [k, ox, oy, label] of coords) {
      ctx.fillStyle = '#111111'
      ctx.font = '24px serif'
      ctx.fillText(label, ox, oy)
      opts[k] = {
        x: Math.round(ox - 20),
        y: Math.round(oy - 25),
        w: 62,
        h: 42,
        anchorX: ox + 10,
        anchorY: oy - 8,
        fontHeight: 24,
      }
    }
    metaQuestions.push({ q_num: q.q_num, pageNumber: 1, options: opts })
  }

  if (studentMode) {
    const drawCross = (box, shade = 'rgba(55, 55, 55, 0.85)') => {
      ctx.strokeStyle = shade
      ctx.lineWidth = 3
      const cx = box.anchorX
      const cy = box.anchorY
      ctx.beginPath()
      ctx.moveTo(cx - 14, cy - 13)
      ctx.lineTo(cx + 15, cy + 13)
      ctx.moveTo(cx + 15, cy - 13)
      ctx.lineTo(cx - 14, cy + 13)
      ctx.stroke()
    }

    drawCross(metaQuestions[0].options.b)
    drawCross(metaQuestions[1].options.c)
    drawCross(metaQuestions[2].options.a)
    drawCross(metaQuestions[2].options.b)
  }

  return { canvas, metaQuestions, width: w, height: h }
}

function simulateCameraPhoto(srcCanvas) {
  const out = createCanvas(srcCanvas.width, srcCanvas.height)
  const ctx = out.getContext('2d')
  ctx.fillStyle = '#cccccc'
  ctx.fillRect(0, 0, out.width, out.height)

  ctx.save()
  ctx.translate(out.width / 2, out.height / 2)
  ctx.rotate((2.4 * Math.PI) / 180)
  ctx.scale(0.92, 0.92)
  ctx.translate(-srcCanvas.width / 2, -srcCanvas.height / 2)
  ctx.drawImage(srcCanvas, 0, 0)
  ctx.restore()

  const grad = ctx.createLinearGradient(0, 0, out.width, out.height)
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.25)')
  grad.addColorStop(0.5, 'rgba(0, 0, 0, 0.05)')
  grad.addColorStop(1, 'rgba(0, 0, 0, 0.22)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, out.width, out.height)

  return out.getContext('2d').getImageData(0, 0, out.width, out.height)
}

test('graderEngine: jalur 4-Corner Markers akurat mendeteksi B, C, MULTIPLE, dan EMPTY walau ada bayangan & miring', async () => {
  const cv = await getOpenCv()
  const master = renderSyntheticExamSheet({ withMarkers: true, studentMode: false })
  const studentClean = renderSyntheticExamSheet({ withMarkers: true, studentMode: true })

  const masterImg = master.canvas.getContext('2d').getImageData(0, 0, master.width, master.height)
  const studentPhoto = simulateCameraPhoto(studentClean.canvas)

  const rgba = cv.matFromImageData(studentPhoto)
  const gray = new cv.Mat()
  cv.cvtColor(rgba, gray, cv.COLOR_RGBA2GRAY)
  const corners = detectCornerMarkers(cv, gray)
  rgba.delete()
  gray.delete()
  assert.ok(corners && corners.length === 4, 'Keempat marker sudut harus terdeteksi')

  const result = gradeExamPages(
    cv,
    [studentPhoto],
    [{ pageNumber: 1, width: master.width, height: master.height, imageData: masterImg, questions: master.metaQuestions }],
    { '1': 'B', '2': 'C', '3': 'A', '4': 'C' }
  )

  assert.equal(result.pageResults[0].alignmentMethod, 'marker')
  assert.equal(result.questionDetails[0].detected, 'B')
  assert.equal(result.questionDetails[0].is_correct, true)
  assert.equal(result.questionDetails[1].detected, 'C')
  assert.equal(result.questionDetails[1].is_correct, true)
  assert.equal(result.questionDetails[2].detected, 'MULTIPLE')
  assert.ok(result.questionDetails[2].flag_reason)
  assert.equal(result.questionDetails[3].detected, 'EMPTY')
  assert.ok(result.questionDetails[3].flag_reason)
  assert.equal(result.correctCount, 2)
  assert.equal(result.score, 50)
})

test('graderEngine: jalur tanpa marker (ORB Feature Matching) akurat meluruskan & mengoreksi', async () => {
  const cv = await getOpenCv()
  const master = renderSyntheticExamSheet({ withMarkers: false, studentMode: false })
  const studentClean = renderSyntheticExamSheet({ withMarkers: false, studentMode: true })

  const masterImg = master.canvas.getContext('2d').getImageData(0, 0, master.width, master.height)
  const studentPhoto = simulateCameraPhoto(studentClean.canvas)

  const result = gradeExamPages(
    cv,
    [studentPhoto],
    [{ pageNumber: 1, width: master.width, height: master.height, imageData: masterImg, questions: master.metaQuestions }],
    { '1': 'B', '2': 'C', '3': 'A', '4': 'C' }
  )

  assert.equal(result.pageResults[0].aligned, true)
  assert.equal(result.pageResults[0].alignmentMethod, 'orb')
  assert.equal(result.questionDetails[0].detected, 'B')
  assert.equal(result.questionDetails[1].detected, 'C')
  assert.equal(result.questionDetails[2].detected, 'MULTIPLE')
  assert.equal(result.questionDetails[3].detected, 'EMPTY')
})
