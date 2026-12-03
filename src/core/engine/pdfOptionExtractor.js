/**
 * Ekstraktor otomatis koordinat soal & opsi (a, b, c) dari text layer PDF.js.
 * Dirancang agar guru cukup upload PDF tanpa perlu mengatur kotak koordinat manual.
 */

const DEFAULT_OPTION_LETTERS = ['a', 'b', 'c']

/**
 * Mengukur perkiraan offset piksel karakter dalam satu text item PDF.
 * Menggunakan canvas measureText jika tersedia di browser, atau estimasi proporsional di Node.
 */
function measureCharOffsets(text, totalWidth, fontHeight) {
  if (!text) return [0]
  if (typeof document !== 'undefined') {
    const canvas = measureCharOffsets._canvas || (measureCharOffsets._canvas = document.createElement('canvas'))
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.font = `${Math.max(8, fontHeight)}px "Times New Roman", serif`
      const fullW = ctx.measureText(text).width || 1
      const offsets = [0]
      for (let i = 1; i <= text.length; i++) {
        offsets.push((ctx.measureText(text.slice(0, i)).width / fullW) * totalWidth)
      }
      return offsets
    }
  }

  // Fallback proporsional sederhana (dipakai saat unit test Node tanpa DOM)
  const weights = Array.from(text).map((ch) => {
    if (ch === ' ') return 0.35
    if ('.,:;!|ijlI'.includes(ch)) return 0.35
    if ('mwMW'.includes(ch)) return 1.35
    return 0.95
  })
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1
  const offsets = [0]
  let acc = 0
  for (const w of weights) {
    acc += w
    offsets.push((acc / totalWeight) * totalWidth)
  }
  return offsets
}

/**
 * Mengonversi raw items dari page.getTextContent() menjadi token berposisi piksel
 * dalam sistem koordinat gambar referensi (origin kiri-atas, lebar = viewport.width).
 */
export function normalizePdfTextItems(textItems, viewport, transformFn) {
  const tokens = []

  for (const item of textItems) {
    if (!item.str || !item.str.trim()) continue

    const m = transformFn(viewport.transform, item.transform)
    const x = m[4]
    const baselineY = m[5]
    const fontHeight = Math.hypot(m[2], m[3]) || item.height * viewport.scale || 16
    const totalWidth = Math.max(1, item.width * viewport.scale)
    const str = item.str
    const offsets = measureCharOffsets(str, totalWidth, fontHeight)

    // Pecah jika satu text item memuat beberapa bagian berjauhan (misal "a. Rumah   b. Sekolah")
    // atau pecah berdasarkan spasi agar nomor soal & huruf opsi punya koordinat akurat
    const partRegex = /\S+/g
    let match
    while ((match = partRegex.exec(str)) !== null) {
      const startIdx = match.index
      const endIdx = startIdx + match[0].length
      const partX = x + offsets[startIdx]
      const partW = Math.max(4, offsets[endIdx] - offsets[startIdx])
      tokens.push({
        text: match[0],
        x: partX,
        y: baselineY,
        w: partW,
        h: fontHeight,
      })
    }
  }

  // Urutkan visual: baris dari atas ke bawah, lalu kiri ke kanan
  tokens.sort((a, b) => {
    const rowTol = Math.min(a.h, b.h) * 0.55
    if (Math.abs(a.y - b.y) <= rowTol) {
      return a.x - b.x
    }
    return a.y - b.y
  })

  // Kelompokkan ke dalam baris visual
  const lines = []
  for (const tok of tokens) {
    const lastLine = lines[lines.length - 1]
    if (lastLine && Math.abs(tok.y - lastLine.y) <= Math.min(tok.h, lastLine.h) * 0.55) {
      lastLine.tokens.push(tok)
      lastLine.y = (lastLine.y * (lastLine.tokens.length - 1) + tok.y) / lastLine.tokens.length
    } else {
      lines.push({
        y: tok.y,
        h: tok.h,
        tokens: [tok],
      })
    }
  }

  for (const line of lines) {
    line.tokens.sort((a, b) => a.x - b.x)
  }

  return lines
}

/**
 * Mencocokkan token nomor soal di awal baris, misal "1.", "10.Contoh", "12.Lengkapi".
 */
function parseQuestionNumberToken(tokenText) {
  const m = tokenText.match(/^(\d{1,2})\.(.*)$/)
  if (!m) return null
  const num = Number.parseInt(m[1], 10)
  if (num < 1 || num > 60) return null
  return num
}

/**
 * Mencocokkan label opsi seperti "a.", "b.", "c.", "c.5", "a.Pujian".
 * Jika allowDotless = true, menerima token tunggal "c" tanpa titik (kasus PJOK no 2).
 */
function parseOptionToken(tokenText, expectedLetters = DEFAULT_OPTION_LETTERS, allowDotless = false) {
  const lettersPattern = expectedLetters.join('')
  const dottedRegex = new RegExp(`^([${lettersPattern}])\\.(.*)$`, 'i')
  const m = tokenText.match(dottedRegex)
  if (m) {
    return m[1].toLowerCase()
  }
  if (allowDotless) {
    const dotlessRegex = new RegExp(`^([${lettersPattern}])$`, 'i')
    const dm = tokenText.match(dotlessRegex)
    if (dm) {
      return dm[1].toLowerCase()
    }
  }
  return null
}

/**
 * Menghitung kotak ROI di sekitar huruf opsi (a./b./c.) tempat siswa biasa menyilang.
 */
function buildOptionBox(token, pageWidth, pageHeight) {
  const fh = Math.max(14, token.h)
  // Lebar dan tinggi kotak sedikit melebar ke kiri & kanan huruf opsi untuk menangkap silangan pensil
  const padLeft = Math.round(fh * 0.85)
  const padRight = Math.round(fh * 1.45)
  const padTop = Math.round(fh * 1.05)
  const padBottom = Math.round(fh * 0.55)

  // Ambil lebar hanya ~2 karakter (huruf opsi + titik), bukan seluruh kata panjang bila menyatu
  const letterSpan = Math.min(token.w, fh * 1.05)
  const x = Math.max(0, Math.round(token.x - padLeft))
  const y = Math.max(0, Math.round(token.y - padTop))
  const w = Math.min(pageWidth - x, Math.round(letterSpan + padLeft + padRight))
  const h = Math.min(pageHeight - y, Math.round(padTop + padBottom))

  return {
    x,
    y,
    w,
    h,
    anchorX: Math.round(token.x + letterSpan * 0.45),
    anchorY: Math.round(token.y - fh * 0.35),
    fontHeight: Math.round(fh),
  }
}

/**
 * Pastikan kotak ROI antar opsi horizontal di satu baris tidak saling tumpang tindih.
 */
function preventHorizontalOverlap(optionsMap) {
  const entries = Object.entries(optionsMap).filter(([, box]) => Boolean(box))
  entries.sort((a, b) => a[1].x - b[1].x)

  for (let i = 0; i < entries.length - 1; i++) {
    const [, curr] = entries[i]
    const [, next] = entries[i + 1]
    const sameRow = Math.abs(curr.anchorY - next.anchorY) < Math.max(curr.fontHeight, next.fontHeight) * 1.2
    if (sameRow && curr.x + curr.w > next.x - 4) {
      const mid = Math.round((curr.anchorX + next.anchorX) / 2)
      curr.w = Math.max(18, mid - curr.x - 2)
      const shift = Math.max(0, mid + 2 - next.x)
      if (shift > 0 && next.w - shift >= 18) {
        next.x += shift
        next.w -= shift
      }
    }
  }
}

/**
 * Mengekstrak seluruh soal dan kotak opsi (a, b, c) di seluruh halaman PDF secara otomatis.
 *
 * @param {Array<{pageNumber: number, width: number, height: number, lines: Array}>} pagesData
 * @param {string[]} optionLetters
 * @returns {{ totalQuestions: number, hasTextLayer: boolean, pages: Array }}
 */
export function extractQuestionsFromPdfPages(pagesData, optionLetters = DEFAULT_OPTION_LETTERS) {
  let expectedNextQ = 1
  let totalTokens = 0
  let leftMarginAnchor = null
  const resultPages = []

  // Cari jangkar margin kiri tempat nomor soal berada (misal "1.", "2.", ...)
  const candidateXs = []
  for (const p of pagesData) {
    for (const line of p.lines) {
      const first = line.tokens[0]
      if (!first) continue
      const num = parseQuestionNumberToken(first.text)
      if (num !== null && first.x < p.width * 0.35) {
        candidateXs.push(first.x)
      }
    }
  }
  if (candidateXs.length > 0) {
    candidateXs.sort((a, b) => a - b)
    leftMarginAnchor = candidateXs[Math.floor(candidateXs.length * 0.35)]
  }

  for (const page of pagesData) {
    totalTokens += page.lines.reduce((sum, l) => sum + l.tokens.length, 0)
    const questions = []
    let currentQ = null

    for (const line of page.lines) {
      const firstTok = line.tokens[0]
      if (!firstTok) continue

      // Cek apakah baris ini memulai nomor soal baru
      const qNum = parseQuestionNumberToken(firstTok.text)
      const nearLeftMargin =
        leftMarginAnchor === null ? firstTok.x < page.width * 0.3 : Math.abs(firstTok.x - leftMarginAnchor) < page.width * 0.12

      if (qNum !== null && nearLeftMargin && qNum >= expectedNextQ && qNum <= expectedNextQ + 3) {
        currentQ = {
          q_num: qNum,
          pageNumber: page.pageNumber,
          yStart: Math.round(firstTok.y - firstTok.h),
          rawOptions: {},
        }
        questions.push(currentQ)
        expectedNextQ = qNum + 1
      }

      if (!currentQ) continue

      // Pindai token di baris ini untuk mencari opsi a., b., c.
      for (let i = 0; i < line.tokens.length; i++) {
        const tok = line.tokens[i]
        // Jangan salah baca angka soal yang juga mengandung teks setelah titik
        if (i === 0 && parseQuestionNumberToken(tok.text) !== null) {
          // Kasus langka jika nomor soal & opsi a. ada di token terpisah setelahnya -> lanjut ke token berikutnya
          continue
        }

        const optLetter = parseOptionToken(tok.text, optionLetters, false)
        if (optLetter && !currentQ.rawOptions[optLetter]) {
          // Pastikan urutan masuk akal (misal 'b' muncul setelah 'a', atau 'a' muncul pertama)
          const idx = optionLetters.indexOf(optLetter)
          const prevLetter = idx > 0 ? optionLetters[idx - 1] : null
          if (!prevLetter || currentQ.rawOptions[prevLetter]) {
            currentQ.rawOptions[optLetter] = tok
          }
        }
      }
    }

    // Putaran fallback kedua per soal: jika ada opsi yang belum ketemu (misal huruf 'c' tanpa titik di PJOK No. 2)
    for (let qi = 0; qi < questions.length; qi++) {
      const q = questions[qi]
      const nextQ = questions[qi + 1]
      const yMin = q.yStart
      const yMax = nextQ ? nextQ.yStart : page.height

      // Cek apakah ada token tanpa titik (misal "c" tunggal) di dalam rentang y soal ini
      for (const line of page.lines) {
        if (line.y < yMin || line.y >= yMax) continue
        for (const tok of line.tokens) {
          const dotlessOpt = parseOptionToken(tok.text, optionLetters, true)
          if (dotlessOpt && !q.rawOptions[dotlessOpt]) {
            const idx = optionLetters.indexOf(dotlessOpt)
            const prevLetter = idx > 0 ? optionLetters[idx - 1] : null
            if (!prevLetter || q.rawOptions[prevLetter]) {
              q.rawOptions[dotlessOpt] = tok
            }
          }
        }
      }

      // Fallback geometris terakhir jika huruf opsi terakhir (mis. 'c', 'd', atau 'e') hilang dari text layer
      // tetapi dua opsi sebelumnya sejajar horizontal atau vertikal
      for (let oi = 2; oi < optionLetters.length; oi++) {
        const missingOpt = optionLetters[oi]
        const prev1 = q.rawOptions[optionLetters[oi - 1]]
        const prev2 = q.rawOptions[optionLetters[oi - 2]]
        if (!q.rawOptions[missingOpt] && prev1 && prev2) {
          const dx = prev1.x - prev2.x
          const dy = prev1.y - prev2.y
          const estX = Math.min(page.width - 40, Math.max(10, prev1.x + dx))
          const estY = Math.min(page.height - 20, Math.max(20, prev1.y + dy))
          q.rawOptions[missingOpt] = {
            text: `${missingOpt}(est)`,
            x: estX,
            y: estY,
            w: prev1.w,
            h: prev1.h,
            estimated: true,
          }
        }
      }

      // Bangun kotak ROI akhir
      const options = {}
      for (const letter of optionLetters) {
        if (q.rawOptions[letter]) {
          options[letter] = buildOptionBox(q.rawOptions[letter], page.width, page.height)
        }
      }
      preventHorizontalOverlap(options)
      q.options = options
      delete q.rawOptions
    }

    resultPages.push({
      pageNumber: page.pageNumber,
      width: page.width,
      height: page.height,
      questions,
    })
  }

  const totalQuestions = resultPages.reduce((sum, p) => sum + p.questions.length, 0)
  return {
    hasTextLayer: totalTokens > 15,
    totalQuestions,
    pages: resultPages,
  }
}

