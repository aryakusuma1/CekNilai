/**
 * Helper murni perhitungan skor, opsi huruf (A-E), dan parsing kunci jawaban.
 * Bebas dari ketergantungan Vue maupun Supabase sehingga dapat digunakan ulang di Engine, Composables, dan Services.
 */

const ALL_LETTERS = ['a', 'b', 'c', 'd', 'e']

/**
 * Mengembalikan daftar huruf opsi huruf kecil sesuai jumlah opsi (3..5).
 * @param {number} optionCount
 * @returns {string[]}
 */
export function getOptionLetters(optionCount = 3) {
  const count = Math.min(5, Math.max(3, Number(optionCount) || 3))
  return ALL_LETTERS.slice(0, count)
}

/**
 * Mengembalikan daftar huruf opsi kapital sesuai jumlah opsi (3..5).
 * @param {number} optionCount
 * @returns {string[]}
 */
export function getUpperOptionLetters(optionCount = 3) {
  return getOptionLetters(optionCount).map((l) => l.toUpperCase())
}

/**
 * Mem-parsing string kunci jawaban (mis. "A B C D A") menjadi map { '1': 'A', ... }.
 * @param {string} rawText
 * @param {number[]} questionNumbers
 * @param {number} optionCount
 * @returns {Record<string, string>}
 */
export function parsePastedKeys(rawText, questionNumbers, optionCount = 3) {
  const allowed = getUpperOptionLetters(optionCount).join('')
  const regex = new RegExp(`[${allowed}]`, 'g')
  const tokens = String(rawText || '').toUpperCase().match(regex)
  if (!tokens || tokens.length === 0) return {}

  const parsed = {}
  questionNumbers.forEach((qNum, idx) => {
    if (tokens[idx]) {
      parsed[String(qNum)] = tokens[idx]
    }
  })
  return parsed
}

/**
 * Menghitung ringkasan skor akhir dari daftar detail per nomor soal.
 * @param {Array<{detected: string, is_correct: boolean, flag_reason: string|null}>} questionDetails
 * @param {number} totalQuestions
 * @param {number} maxScore
 */
export function computeScoreSummary(questionDetails, totalQuestions, maxScore = 100) {
  const visibleDetails = questionDetails.filter((d) => d.detected !== 'OUT_OF_FRAME')
  const correctCount = visibleDetails.filter((d) => d.is_correct).length
  const wrongCount = visibleDetails.length - correctCount
  const denominator = totalQuestions > 0 ? totalQuestions : Math.max(1, visibleDetails.length)
  const score = Number(((correctCount / denominator) * maxScore).toFixed(2))
  const hasFlags = questionDetails.some((d) => Boolean(d.flag_reason))

  return {
    gradedQuestions: visibleDetails.length,
    correctCount,
    wrongCount,
    score,
    hasFlags,
  }
}

