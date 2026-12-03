import { computeScoreSummary } from '../utils/scoreCalculator.js'

/**
 * Lapis 2: Core Grading Engine (OpenCV.js)
 *
 * Fitur utama:
 * 1. Alignment Hybrid:
 *    - Jalur 1: Deteksi otomatis 4 fiducial markers (kotak konsentris di keempat sudut) bila dicetak pakai marker.
 *    - Jalur 2: ORB Feature Matching + Homography RANSAC untuk soal tanpa marker (termasuk fotokopi B&W & foto miring).
 * 2. Normalisasi Pencahayaan (Illumination Normalization):
 *    - Menghilangkan bayangan kamera, efek lipatan kertas, dan perbedaan gelap-terang fotokopian.
 * 3. Penilaian Relatif Per Nomor (Relative Per-Question Option Scoring):
 *    - Mengukur kelebihan goresan pensil/pulpen di sekitar kotak opsi (a, b, c) setelah kompensasi geser lokal ±4px.
 *    - Otomatis mengabaikan header nama siswa, gambar ilustrasi, dan coretan di luar opsi.
 *    - Auto-Flag akurat per nomor: MULTIPLE (ganda), EMPTY (kosong), LOW_CONFIDENCE (samar), OUT_OF_FRAME (terpotong).
 */

const SHIFT_CANDIDATES = [-4, -2, 0, 2, 4]

/**
 * Mengambil ImageData dari HTMLCanvasElement atau objek ImageData-like { data, width, height }.
 */
export function extractImageData(source) {
  if (source && source.data && typeof source.width === 'number' && typeof source.height === 'number') {
    return source
  }
  if (source && typeof source.getContext === 'function') {
    const ctx = source.getContext('2d', { willReadFrequently: true })
    return ctx.getImageData(0, 0, source.width, source.height)
  }
  throw new Error('Format gambar input tidak didukung oleh graderEngine.')
}

/**
 * Mengonversi ImageData RGBA ke cv.Mat grayscale (CV_8UC1).
 */
function imageDataToGrayMat(cv, imageData) {
  const rgba = cv.matFromImageData(imageData)
  const gray = new cv.Mat()
  try {
    cv.cvtColor(rgba, gray, cv.COLOR_RGBA2GRAY)
    return gray
  } finally {
    rgba.delete()
  }
}

/**
 * Normalisasi pencahayaan untuk menghapus bayangan kamera, gradasi lampu, dan lipatan kertas fotokopi.
 * Mengembalikan cv.Mat CV_8UC1 (kertas putih ~245-255, tinta tetap gelap).
 */
export function normalizeIllumination(cv, grayMat) {
  const small = new cv.Mat()
  const bgSmall = new cv.Mat()
  const bgFull = new cv.Mat()
  const kernel = cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(11, 11))
  const gray32 = new cv.Mat()
  const bg32 = new cv.Mat()
  const norm32 = new cv.Mat()
  const result = new cv.Mat()

  try {
    const scale = 0.25
    const smallW = Math.max(32, Math.round(grayMat.cols * scale))
    const smallH = Math.max(32, Math.round(grayMat.rows * scale))
    cv.resize(grayMat, small, new cv.Size(smallW, smallH), 0, 0, cv.INTER_AREA)

    // Closing mengisi teks/silangan tipis sehingga hanya latar belakang kertas & bayangan yang tersisa
    cv.morphologyEx(small, bgSmall, cv.MORPH_CLOSE, kernel)
    cv.GaussianBlur(bgSmall, bgSmall, new cv.Size(7, 7), 0)
    cv.resize(bgSmall, bgFull, new cv.Size(grayMat.cols, grayMat.rows), 0, 0, cv.INTER_LINEAR)

    grayMat.convertTo(gray32, cv.CV_32FC1)
    bgFull.convertTo(bg32, cv.CV_32FC1)
    // Pastikan pembagi tidak nol
    const maxMat = new cv.Mat(bg32.rows, bg32.cols, cv.CV_32FC1, new cv.Scalar(16))
    cv.max(bg32, maxMat, bg32)
    maxMat.delete()

    cv.divide(gray32, bg32, norm32, 255.0)
    norm32.convertTo(result, cv.CV_8UC1)
    return result
  } finally {
    small.delete()
    bgSmall.delete()
    bgFull.delete()
    kernel.delete()
    gray32.delete()
    bg32.delete()
    norm32.delete()
  }
}

/**
 * Mendeteksi 4 fiducial markers (kotak konsentris hitam-putih-hitam) di sudut halaman.
 * Mengembalikan array 4 titik terurut [TL, TR, BR, BL] atau null jika tidak lengkap.
 */
export function detectCornerMarkers(cv, grayMat) {
  const blurred = new cv.Mat()
  const thresh = new cv.Mat()
  const contours = new cv.MatVector()
  const hierarchy = new cv.Mat()

  try {
    cv.GaussianBlur(grayMat, blurred, new cv.Size(3, 3), 0)
    cv.adaptiveThreshold(blurred, thresh, 255, cv.ADAPTIVE_THRESH_GAUSSIAN_C, cv.THRESH_BINARY_INV, 25, 10)
    cv.findContours(thresh, contours, hierarchy, cv.RETR_TREE, cv.CHAIN_APPROX_SIMPLE)

    const candidates = []
    const minOuterArea = Math.max(80, grayMat.cols * grayMat.rows * 0.00008)
    const maxOuterArea = grayMat.cols * grayMat.rows * 0.008

    for (let i = 0; i < contours.size(); i++) {
      const hPtr = hierarchy.intPtr(0, i)
      const childIdx = hPtr[2]
      if (childIdx < 0) continue

      const childPtr = hierarchy.intPtr(0, childIdx)
      const grandChildIdx = childPtr[2]
      if (grandChildIdx < 0) continue

      const cOuter = contours.get(i)
      const cInner = contours.get(grandChildIdx)
      try {
        const areaOuter = cv.contourArea(cOuter)
        if (areaOuter < minOuterArea || areaOuter > maxOuterArea) continue

        const areaInner = cv.contourArea(cInner)
        const ratio = areaInner / areaOuter
        if (ratio < 0.03 || ratio > 0.25) continue

        const rectOuter = cv.boundingRect(cOuter)
        const aspect = rectOuter.width / Math.max(1, rectOuter.height)
        if (aspect < 0.65 || aspect > 1.45) continue

        const periOuter = cv.arcLength(cOuter, true)
        const approx = new cv.Mat()
        cv.approxPolyDP(cOuter, approx, 0.06 * periOuter, true)
        const vertexCount = approx.rows
        approx.delete()
        if (vertexCount < 4 || vertexCount > 6) continue

        const mOuter = cv.moments(cOuter)
        const mInner = cv.moments(cInner)
        if (mOuter.m00 === 0 || mInner.m00 === 0) continue

        const cxO = mOuter.m10 / mOuter.m00
        const cyO = mOuter.m01 / mOuter.m00
        const cxI = mInner.m10 / mInner.m00
        const cyI = mInner.m01 / mInner.m00
        const dist = Math.hypot(cxO - cxI, cyO - cyI)
        if (dist > Math.max(5, rectOuter.width * 0.15)) continue

        candidates.push({ x: cxO, y: cyO, area: areaOuter })
      } finally {
        cOuter.delete()
        cInner.delete()
      }
    }

    if (candidates.length < 4) return null

    // Pilih kandidat terbaik untuk masing-masing sudut (TL, TR, BR, BL)
    const halfW = grayMat.cols * 0.5
    const halfH = grayMat.rows * 0.5
    const pickCorner = (filterFn, scoreFn) => {
      const list = candidates.filter(filterFn)
      if (list.length === 0) return null
      list.sort((a, b) => scoreFn(a) - scoreFn(b))
      return list[0]
    }

    const tl = pickCorner((c) => c.x < halfW && c.y < halfH, (c) => c.x + c.y)
    const tr = pickCorner((c) => c.x >= halfW && c.y < halfH, (c) => (grayMat.cols - c.x) + c.y)
    const br = pickCorner((c) => c.x >= halfW && c.y >= halfH, (c) => (grayMat.cols - c.x) + (grayMat.rows - c.y))
    const bl = pickCorner((c) => c.x < halfW && c.y >= halfH, (c) => c.x + (grayMat.rows - c.y))

    if (!tl || !tr || !br || !bl) return null

    // Pastikan keempat sudut membentuk area wajar (>25% luas gambar)
    const quadWidth = ((tr.x - tl.x) + (br.x - bl.x)) / 2
    const quadHeight = ((bl.y - tl.y) + (br.y - tr.y)) / 2
    if (quadWidth < grayMat.cols * 0.45 || quadHeight < grayMat.rows * 0.45) return null

    return [tl, tr, br, bl]
  } finally {
    blurred.delete()
    thresh.delete()
    contours.delete()
    hierarchy.delete()
  }
}

/**
 * Validasi matriks Homography 3x3 agar tidak melengkung ekstrem / terbalik.
 */
function isHomographyPlausible(H, srcW, srcH, dstW, dstH) {
  if (!H || H.empty() || H.rows !== 3 || H.cols !== 3) return false
  const d = H.data64F
  if (!d || d.length < 9) return false
  for (let i = 0; i < 9; i++) {
    if (!Number.isFinite(d[i])) return false
  }

  // Cek determinan sub-matriks 2x2 (orientasi & skala)
  const det = d[0] * d[4] - d[1] * d[3]
  if (det <= 0.1 || det >= 15.0) return false

  // Proyeksikan 4 sudut master ke domain student atau sebaliknya
  const project = (x, y) => {
    const denom = d[6] * x + d[7] * y + d[8]
    if (Math.abs(denom) < 1e-6) return null
    return {
      x: (d[0] * x + d[1] * y + d[2]) / denom,
      y: (d[3] * x + d[4] * y + d[5]) / denom,
    }
  }

  const pts = [project(0, 0), project(srcW, 0), project(srcW, srcH), project(0, srcH)]
  if (pts.some((p) => !p)) return false

  // Cek apakah sisi berlawanan tidak saling menyilang (cross product bertanda sama)
  for (let i = 0; i < 4; i++) {
    const a = pts[i]
    const b = pts[(i + 1) % 4]
    const c = pts[(i + 2) % 4]
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)
    if (cross <= 0) return false
  }

  // Pastikan ukuran hasil proyeksi masih masuk akal terhadap target
  const minX = Math.min(...pts.map((p) => p.x))
  const maxX = Math.max(...pts.map((p) => p.x))
  const minY = Math.min(...pts.map((p) => p.y))
  const maxY = Math.max(...pts.map((p) => p.y))
  if (maxX - minX < dstW * 0.25 || maxY - minY < dstH * 0.25) return false

  return true
}

/**
 * Mengekstrak fitur ORB dari satu halaman (bisa di-cache untuk Master agar koreksi banyak siswa cepat).
 */
export function extractOrbFeatures(cv, grayMat, maxFeatures = 2500) {
  const orb = new cv.ORB(maxFeatures)
  const kp = new cv.KeyPointVector()
  const desc = new cv.Mat()
  const mask = new cv.Mat()
  try {
    orb.detectAndCompute(grayMat, mask, kp, desc)
    return { kp, desc }
  } finally {
    orb.delete()
    mask.delete()
  }
}

/**
 * Meluruskan foto/scan siswa ke koordinat Master halaman tertentu.
 * Mencoba 4-Corner Markers lebih dulu (jika tersedia di kedua gambar), lalu fallback ke ORB Feature Matching.
 */
export function alignStudentToMaster(cv, studentGray, masterGray, masterCache = null) {
  // 1. Jalur cepat: 4-Corner Markers (jika master punya marker dan student juga terdeteksi 4 marker)
  const masterMarkers = masterCache?.markers ?? detectCornerMarkers(cv, masterGray)
  if (masterMarkers) {
    const studentMarkers = detectCornerMarkers(cv, studentGray)
    if (studentMarkers) {
      const srcTri = cv.matFromArray(4, 1, cv.CV_32FC2, [
        studentMarkers[0].x, studentMarkers[0].y,
        studentMarkers[1].x, studentMarkers[1].y,
        studentMarkers[2].x, studentMarkers[2].y,
        studentMarkers[3].x, studentMarkers[3].y,
      ])
      const dstTri = cv.matFromArray(4, 1, cv.CV_32FC2, [
        masterMarkers[0].x, masterMarkers[0].y,
        masterMarkers[1].x, masterMarkers[1].y,
        masterMarkers[2].x, masterMarkers[2].y,
        masterMarkers[3].x, masterMarkers[3].y,
      ])
      const H = cv.getPerspectiveTransform(srcTri, dstTri)
      srcTri.delete()
      dstTri.delete()

      try {
        const aligned = new cv.Mat()
        const validMask = new cv.Mat()
        const ones = new cv.Mat(studentGray.rows, studentGray.cols, cv.CV_8UC1, new cv.Scalar(255))
        const dsize = new cv.Size(masterGray.cols, masterGray.rows)

        cv.warpPerspective(studentGray, aligned, H, dsize, cv.INTER_LINEAR, cv.BORDER_CONSTANT, new cv.Scalar(255))
        cv.warpPerspective(ones, validMask, H, dsize, cv.INTER_NEAREST, cv.BORDER_CONSTANT, new cv.Scalar(0))
        ones.delete()

        return {
          method: 'marker',
          confidence: 1.0,
          inliers: 4,
          alignedGray: aligned,
          validMask,
        }
      } finally {
        H.delete()
      }
    }
  }

  // 2. Jalur universal: ORB Feature Matching + Homography RANSAC
  const studentFeat = extractOrbFeatures(cv, studentGray, 3000)
  const ownedMasterFeat = masterCache?.orb ? null : extractOrbFeatures(cv, masterGray, 3000)
  const masterFeat = masterCache?.orb || ownedMasterFeat

  const bf = new cv.BFMatcher(cv.NORM_HAMMING, false)
  const knnMatches = new cv.DMatchVectorVector()

  try {
    if (studentFeat.desc.empty() || masterFeat.desc.empty() || studentFeat.kp.size() < 12) {
      return null
    }

    bf.knnMatch(studentFeat.desc, masterFeat.desc, knnMatches, 2)

    const goodMatches = []
    for (let i = 0; i < knnMatches.size(); i++) {
      const pair = knnMatches.get(i)
      if (pair.size() >= 2) {
        const m = pair.get(0)
        const n = pair.get(1)
        if (m.distance < 0.75 * n.distance) {
          goodMatches.push(m)
        }
      }
      pair.delete()
    }

    if (goodMatches.length < 14) {
      return null
    }

    const srcArr = []
    const dstArr = []
    for (const m of goodMatches) {
      const sPt = studentFeat.kp.get(m.queryIdx).pt
      const dPt = masterFeat.kp.get(m.trainIdx).pt
      srcArr.push(sPt.x, sPt.y)
      dstArr.push(dPt.x, dPt.y)
    }

    const srcPts = cv.matFromArray(goodMatches.length, 1, cv.CV_32FC2, srcArr)
    const dstPts = cv.matFromArray(goodMatches.length, 1, cv.CV_32FC2, dstArr)
    const inlierMask = new cv.Mat()
    const H = cv.findHomography(srcPts, dstPts, cv.RANSAC, 5.0, inlierMask)

    try {
      let inliers = 0
      for (let i = 0; i < inlierMask.rows; i++) {
        if (inlierMask.ucharAt(i, 0) > 0) inliers++
      }

      if (inliers < 14 || !isHomographyPlausible(H, studentGray.cols, studentGray.rows, masterGray.cols, masterGray.rows)) {
        return null
      }

      const aligned = new cv.Mat()
      const validMask = new cv.Mat()
      const ones = new cv.Mat(studentGray.rows, studentGray.cols, cv.CV_8UC1, new cv.Scalar(255))
      const dsize = new cv.Size(masterGray.cols, masterGray.rows)

      cv.warpPerspective(studentGray, aligned, H, dsize, cv.INTER_LINEAR, cv.BORDER_CONSTANT, new cv.Scalar(255))
      cv.warpPerspective(ones, validMask, H, dsize, cv.INTER_NEAREST, cv.BORDER_CONSTANT, new cv.Scalar(0))
      ones.delete()

      return {
        method: 'orb',
        confidence: Math.min(1, inliers / Math.max(25, goodMatches.length)),
        inliers,
        goodMatches: goodMatches.length,
        alignedGray: aligned,
        validMask,
      }
    } finally {
      srcPts.delete()
      dstPts.delete()
      inlierMask.delete()
      H.delete()
    }
  } finally {
    studentFeat.kp.delete()
    studentFeat.desc.delete()
    if (ownedMasterFeat) {
      ownedMasterFeat.kp.delete()
      ownedMasterFeat.desc.delete()
    }
    bf.delete()
    knnMatches.delete()
  }
}

/**
 * Mengukur skor kelebihan goresan (excess ink) pada sebuah kotak ROI opsi
 * dengan pencarian geser lokal ±4px untuk menoleransi lengkungan kertas fotokopian.
 */
function measureOptionExcessInk(masterNormData, masterDilatedData, studentNormData, validMaskData, imgW, imgH, box) {
  const x0 = Math.max(4, box.x)
  const y0 = Math.max(4, box.y)
  const x1 = Math.min(imgW - 5, box.x + box.w)
  const y1 = Math.min(imgH - 5, box.y + box.h)

  if (x1 <= x0 || y1 <= y0) {
    return { validRatio: 0, score: 0, pixelRatio: 0 }
  }

  let validCount = 0
  let totalPixels = 0
  for (let y = y0; y < y1; y++) {
    const rowOff = y * imgW
    for (let x = x0; x < x1; x++) {
      totalPixels++
      if (validMaskData[rowOff + x] > 0) validCount++
    }
  }

  const validRatio = totalPixels > 0 ? validCount / totalPixels : 0
  if (validRatio < 0.75) {
    return { validRatio, score: 0, pixelRatio: 0 }
  }

  // Ambil nilai minimum excess ink dari kandidat geser lokal (dx, dy)
  // Pada opsi yang tidak disilang, huruf tercetak akan pas dengan mask master pada shift terbaik (~0 excess)
  // Pada opsi yang disilang, lengan tanda silang (X) tetap menyisakan banyak piksel gelap di semua shift
  let bestScore = Infinity
  let bestPixelRatio = 0

  for (const dy of SHIFT_CANDIDATES) {
    for (const dx of SHIFT_CANDIDATES) {
      let sumExcess = 0
      let markedPixels = 0
      let nonMasterPixels = 0

      for (let y = y0; y < y1; y++) {
        const mRow = y * imgW
        const sRow = (y + dy) * imgW
        for (let x = x0; x < x1; x++) {
          const sIdx = sRow + (x + dx)
          if (validMaskData[sIdx] === 0) continue

          const masterInkDilated = 255 - masterDilatedData[mRow + x]
          const studentInk = 255 - studentNormData[sIdx]

          if (masterInkDilated < 90) {
            nonMasterPixels++
          }

          const diff = studentInk - masterInkDilated - 28
          if (diff > 0) {
            sumExcess += diff
            if (diff > 18) markedPixels++
          }
        }
      }

      const denom = Math.max(1, nonMasterPixels)
      const normScore = sumExcess / denom
      const pxRatio = markedPixels / denom

      if (normScore < bestScore) {
        bestScore = normScore
        bestPixelRatio = pxRatio
      }
    }
  }

  return {
    validRatio,
    score: Number.isFinite(bestScore) ? Number(bestScore.toFixed(2)) : 0,
    pixelRatio: Number(bestPixelRatio.toFixed(4)),
  }
}

/**
 * Mengklasifikasikan pilihan siswa ('A' | 'B' | 'C' | 'MULTIPLE' | 'EMPTY' | 'OUT_OF_FRAME')
 * dari skor relatif semua opsi pada nomor soal yang sama.
 */
function classifyQuestionChoice(optionMetrics) {
  const entries = Object.entries(optionMetrics)
  if (entries.length === 0) {
    return { detected: 'EMPTY', flagReason: 'Opsi soal tidak ditemukan', confidence: 0 }
  }

  if (entries.some(([, m]) => m.validRatio < 0.75)) {
    return { detected: 'OUT_OF_FRAME', flagReason: 'Soal terpotong di luar frame foto', confidence: 0 }
  }

  // Kombinasi intensitas excess + rasio piksel tergores
  const ranked = entries
    .map(([letter, m]) => ({
      letter: letter.toUpperCase(),
      combined: m.score + m.pixelRatio * 45,
      score: m.score,
      pixelRatio: m.pixelRatio,
    }))
    .sort((a, b) => b.combined - a.combined)

  const top = ranked[0]
  const second = ranked[1] || { combined: 0, score: 0, pixelRatio: 0 }

  // Ambang minimal goresan pensil/pulpen
  const MIN_MARK = 3.2
  const CLEAR_MARK = 5.0

  if (top.combined < MIN_MARK || top.pixelRatio < 0.035) {
    return {
      detected: 'EMPTY',
      flagReason: 'Tidak ada silangan terdeteksi (kosong/terlalu tipis)',
      confidence: 0,
    }
  }

  // Deteksi silangan ganda (dua opsi sama-sama tinggi)
  if (second.combined >= MIN_MARK && second.pixelRatio >= 0.045 && second.combined >= top.combined * 0.58) {
    return {
      detected: 'MULTIPLE',
      flagReason: `Terdeteksi silangan ganda (${top.letter} & ${second.letter})`,
      confidence: Number((1 - second.combined / Math.max(0.01, top.combined)).toFixed(2)),
    }
  }

  const ratioMargin = (top.combined - second.combined) / Math.max(0.01, top.combined)
  if (top.combined < CLEAR_MARK && ratioMargin < 0.35) {
    return {
      detected: top.letter,
      flagReason: `Silangan ${top.letter} agak samar, mohon cek sekilas`,
      confidence: Number(ratioMargin.toFixed(2)),
    }
  }

  return {
    detected: top.letter,
    flagReason: null,
    confidence: Number(Math.min(1, ratioMargin).toFixed(2)),
  }
}

/**
 * Mengoreksi 1 halaman gambar siswa terhadap 1 halaman Master yang sudah memiliki `questions` (option_regions).
 */
export function gradeSinglePage(cv, studentImageSource, masterPage, answerKeys = {}, masterCache = null) {
  const studentImgData = extractImageData(studentImageSource)
  const masterImgData = extractImageData(masterPage.imageData || masterPage.canvas)

  const studentRawGray = imageDataToGrayMat(cv, studentImgData)
  const masterGray = masterCache?.masterGray || imageDataToGrayMat(cv, masterImgData)
  const masterNorm = masterCache?.masterNorm || normalizeIllumination(cv, masterGray)

  // Erode masterNorm (= dilate tinta hitam pada teks/huruf master) sebesar 3x3
  // agar pergeseran sub-piksel pada tepi huruf tercetak tidak terbaca sebagai silangan
  let masterEroded = masterCache?.masterEroded
  let ownedEroded = false
  if (!masterEroded) {
    masterEroded = new cv.Mat()
    const erodeKernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(3, 3))
    cv.erode(masterNorm, masterEroded, erodeKernel)
    erodeKernel.delete()
    ownedEroded = true
  }

  let alignment = null
  let studentAlignedNorm = null

  try {
    alignment = alignStudentToMaster(cv, studentRawGray, masterGray, masterCache)
    if (!alignment) {
      return {
        aligned: false,
        pageNumber: masterPage.pageNumber,
        error: 'Gagal menyelaraskan gambar dengan master halaman ini. Pastikan seluruh soal terlihat cukup jelas.',
        details: [],
      }
    }

    studentAlignedNorm = normalizeIllumination(cv, alignment.alignedGray)

    const masterNormData = masterNorm.data
    const masterDilatedData = masterEroded.data
    const studentNormData = studentAlignedNorm.data
    const validMaskData = alignment.validMask.data
    const imgW = masterGray.cols
    const imgH = masterGray.rows

    const details = []
    for (const q of masterPage.questions || []) {
      const optionMetrics = {}
      for (const [optKey, box] of Object.entries(q.options || {})) {
        optionMetrics[optKey] = measureOptionExcessInk(
          masterNormData,
          masterDilatedData,
          studentNormData,
          validMaskData,
          imgW,
          imgH,
          box
        )
      }

      const classification = classifyQuestionChoice(optionMetrics)
      const expected = answerKeys[String(q.q_num)] ? String(answerKeys[String(q.q_num)]).toUpperCase() : null
      const isCorrect = Boolean(expected && classification.detected === expected)

      details.push({
        q_num: q.q_num,
        pageNumber: masterPage.pageNumber,
        detected: classification.detected,
        expected,
        is_correct: isCorrect,
        flag_reason: classification.flagReason,
        confidence: classification.confidence,
        optionMetrics,
      })
    }

    // Ekspor pratinjau ImageData hasil pelurusan untuk ditampilkan di UI verifikasi bila diperlukan
    const rgbaPreview = new cv.Mat()
    let alignedPreview = null
    try {
      cv.cvtColor(studentAlignedNorm, rgbaPreview, cv.COLOR_GRAY2RGBA)
      alignedPreview = {
        width: rgbaPreview.cols,
        height: rgbaPreview.rows,
        data: new Uint8ClampedArray(rgbaPreview.data),
      }
    } finally {
      rgbaPreview.delete()
    }

    return {
      aligned: true,
      pageNumber: masterPage.pageNumber,
      alignmentMethod: alignment.method,
      inliers: alignment.inliers,
      alignedPreview,
      details,
    }
  } finally {
    studentRawGray.delete()
    if (!masterCache?.masterGray) masterGray.delete()
    if (!masterCache?.masterNorm) masterNorm.delete()
    if (ownedEroded) masterEroded.delete()
    if (alignment) {
      alignment.alignedGray.delete()
      alignment.validMask.delete()
    }
    if (studentAlignedNorm) studentAlignedNorm.delete()
  }
}

/**
 * Mencari halaman Master yang paling cocok secara otomatis untuk sebuah foto siswa
 * (berguna bila foto diupload tunggal atau urutannya tertukar).
 */
export function findBestMatchingMasterPage(cv, studentImageSource, masterPages) {
  const studentImgData = extractImageData(studentImageSource)
  const studentRawGray = imageDataToGrayMat(cv, studentImgData)
  let best = null

  try {
    for (const mp of masterPages) {
      const masterImgData = extractImageData(mp.imageData || mp.canvas)
      const masterGray = imageDataToGrayMat(cv, masterImgData)
      try {
        const res = alignStudentToMaster(cv, studentRawGray, masterGray)
        if (res) {
          const score = res.method === 'marker' ? 1000 : res.inliers
          res.alignedGray.delete()
          res.validMask.delete()
          if (!best || score > best.score) {
            best = { pageNumber: mp.pageNumber, score, method: res.method }
          }
        }
      } finally {
        masterGray.delete()
      }
    }
    return best
  } finally {
    studentRawGray.delete()
  }
}

/**
 * Mengoreksi seluruh array gambar siswa [Hal1, Hal2, ...] dan menghitung rekap skor akhir.
 */
export function gradeExamPages(cv, studentImages, masterPages, answerKeys = {}, options = {}) {
  const maxScore = options.maxScore ?? 100
  const autoMatchPage = options.autoMatchPage ?? false

  const pageResults = []
  const allDetails = []

  for (let i = 0; i < studentImages.length; i++) {
    const studentImg = studentImages[i]
    let targetMaster = masterPages[i] || masterPages[0]

    if (autoMatchPage || studentImages.length < masterPages.length) {
      const bestMatch = findBestMatchingMasterPage(cv, studentImg, masterPages)
      if (bestMatch) {
        targetMaster = masterPages.find((p) => p.pageNumber === bestMatch.pageNumber) || targetMaster
      }
    }

    const res = gradeSinglePage(cv, studentImg, targetMaster, answerKeys)
    pageResults.push(res)
    if (res.aligned) {
      allDetails.push(...res.details)
    }
  }

  allDetails.sort((a, b) => a.q_num - b.q_num)
  const totalQuestions = masterPages.reduce((sum, p) => sum + (p.questions?.length || 0), 0)
  const summary = computeScoreSummary(allDetails, totalQuestions, maxScore)

  return {
    totalQuestions,
    ...summary,
    pageResults,
    questionDetails: allDetails,
  }
}

/**
 * Mengekstrak kunci jawaban otomatis dari foto/scan lembar soal yang telah disilang oleh guru.
 */
export function extractAnswerKeysFromKeySheets(cv, keySheetImages, masterPages) {
  const detectedKeys = {}
  const pageResults = []
  const validChoices = new Set(['A', 'B', 'C', 'D', 'E'])

  for (let i = 0; i < keySheetImages.length; i++) {
    const img = keySheetImages[i]
    let targetMaster = masterPages[i]
    if (!targetMaster || keySheetImages.length < masterPages.length) {
      const best = findBestMatchingMasterPage(cv, img, masterPages)
      if (best) {
        targetMaster = masterPages.find((p) => p.pageNumber === best.pageNumber)
      }
    }
    if (!targetMaster) continue

    const res = gradeSinglePage(cv, img, targetMaster, {})
    pageResults.push(res)
    if (res.aligned) {
      for (const d of res.details) {
        if (validChoices.has(d.detected)) {
          detectedKeys[String(d.q_num)] = d.detected
        }
      }
    }
  }

  return {
    answerKeys: detectedKeys,
    pageResults,
  }
}
