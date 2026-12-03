# Product Requirements Document (PRD)
## Aplikasi Koreksi Soal Otomatis Anak SD (Berbasis Web PWA & OpenCV.js)

**Versi Dokumen:** 1.3 (Sinkronisasi Skema, Validasi Koreksi, & Standar Keamanan Supabase)  
**Tanggal:** 3 Desember 2026  
**Target Platform:** Web App (PWA - Responsif HP & Laptop)  
**Biaya Operasional:** 100% Gratis (Tanpa AI API berbayar, Client-Side Processing, Supabase Free Tier)

---

## 1. Ringkasan Proyek & Tujuan

### 1.1 Latar Belakang
Guru SD (khususnya kelas rendah seperti Kelas I–III) sering menggunakan lembar soal cetak/fotokopian hitam-putih yang langsung disilang oleh siswa di kertas soal (bukan menggunakan LJK terpisah), dengan kombinasi soal teks dan gambar. Memeriksa lembar jawaban satu per satu secara manual untuk puluhan siswa memakan waktu lama dan rentan terhadap kelelahan/kesalahan hitung.

### 1.2 Tujuan Produk
Membangun aplikasi web (PWA) berprinsip **Zero-Touch Setup** (guru cukup upload file PDF soal tanpa perlu mengatur kotak koordinat manual) yang memungkinkan guru mengoreksi lembar soal pilihan ganda murni (**A–C**, dan siap untuk **A–D** maupun **A–E**, tanpa soal isian/esai) secara otomatis menggunakan **kamera HP** maupun **galeri** pada tahap awal, dengan arsitektur modular (*Clean Architecture*) yang **siap dikembangkan untuk mesin scanner** (USB maupun Wi-Fi) di masa depan tanpa perlu membangun ulang sistem inti.

### 1.3 Metrik Keberhasilan (KPI)
* Waktu setup ujian baru oleh guru **< 1 menit** (cukup upload PDF soal + kunci tanpa edit kotak manual).
* Waktu koreksi per siswa (3–4 halaman) berkurang menjadi **< 15 detik**.
* Akurasi pembacaan silangan mencapai **> 95%** pada kertas fotokopian hitam-putih normal.
* Sistem mampu mendeteksi anomali (*Auto-Flag*) per nomor soal seperti jawaban ganda, kosong, atau silangan sangat samar sehingga guru hanya perlu mengecek nomor yang bermasalah.

---

## 2. Arsitektur Sistem & Tech Stack

### 2.1 Tech Stack (100% Gratis)
* **Frontend Framework:** Vue.js 3 (Vite) + Vue Router + Tailwind CSS
* **PWA Support & Cache Offline:** `vite-plugin-pwa` (agar bisa di-install di layar utama HP, mendukung *Web Share Target* nantinya, dan mengonfigurasi batas ukuran cache `maximumFileSizeToCacheInBytes` menjadi min. `20 MB` agar file `/vendor/opencv.js` (~13 MB) cukup diunduh 1 kali lalu tersimpan permanen di memori HP).
* **Mesin Pemrosesan Gambar (Client-Side):** **OpenCV.js** (WebAssembly, dimuat via `/vendor/opencv.js`) — berjalan langsung di browser pengguna tanpa membebani server.
* **Konversi & Ekstraksi PDF:** **PDF.js (`pdfjs-dist`)** — merender halaman PDF Master ke gambar grayscale serta mengekstrak koordinat teks opsi (`a`–`e`) otomatis.
* **Penambahan Marker PDF (Opsional):** **`pdf-lib`** — menempelkan 4 kotak *fiducial markers* otomatis di sudut PDF soal sebelum dicetak untuk ujian berikutnya.
* **Export Data:** **SheetJS (`xlsx`)** — export rekap nilai langsung ke format Excel (`.xlsx`).
* **Backend & Database:** **Supabase** (PostgreSQL, Authentication, dan Supabase Storage untuk menyimpan gambar master soal).
* **Repository & Hosting:** GitHub (dengan `.gitignore` & `.env.example` bersih) + Vercel atau Netlify (Free Tier dengan HTTPS wajib untuk akses kamera).

### 2.2 Arsitektur 3 Lapis (Kesiapan Mesin Scanner)
Agar aplikasi mudah dikembangkan dari Kamera HP ke Mesin Scanner di masa depan, kode frontend dipisah menjadi 3 lapis independen:

```text
[ Lapis 1: Input Adapter (src/adapters/) ]
  ├── Fase 1 (MVP): fileUploadAdapter.js (Upload Galeri / Kamera HP, pilih batch atau per halaman)
  ├── Fase 1-3:     cameraStreamAdapter.js (Live Viewfinder WebRTC kamera di web)
  └── Fase 2 (Nanti): scannerAdapter.js (Batch PDF / AutoWatchFolder / Web Share Target)
           │
           ▼  (Output seragam: Array of Image/Canvas [Hal1, Hal2, ..., HalN])
[ Lapis 2: Core Grading Engine (src/core/) ]
  ├── pdfOptionExtractor.js
  │   - Ekstraksi otomatis koordinat opsi (A–C / A–D / A–E) dari text layer PDF Master
  │   - Fallback state-machine (mis. huruf opsi tanpa titik & estimasi geometris)
  └── graderEngine.js
      - Hybrid Alignment: 4-Corner Fiducial Markers (jika ada) ATAU ORB Feature Matching + Homography
      - Grayscale + Illumination Normalization (tahan kertas fotokopi B&W, bayangan, & lipatan)
      - Local Shift Registration & Relative Per-Question Scoring + Auto-Flag per nomor
           │
           ▼  (Output seragam: JSON { correctCount, wrongCount, score, hasFlags, questionDetails })
[ Lapis 3: Data Service (src/services/) ]
  └── Menyimpan hasil koreksi ke PostgreSQL (dengan konfirmasi timpa jika duplikat) & Storage
```

### 2.3 Struktur Proyek (Clean Architecture)
Setiap modul dipisah berdasarkan tanggung jawab tunggal (*Single Responsibility*) agar bebas duplikasi dan mudah dikembangkan:

```text
src/
├── adapters/                  # Lapis 1: Input gambar dari kamera, galeri, atau scanner
├── core/
│   ├── engine/                # Lapis 2: OpenCV.js, PDF.js, pdf-lib, dan mesin koreksi (murni JS)
│   └── utils/                 # Helper perhitungan skor & parsing kunci (bebas UI/Supabase)
├── services/                  # Lapis 3: Klien Supabase (Auth, Kelas, Ujian, Nilai) & Export Excel
├── composables/               # State & orkestrasi alur UI Vue (penghubung View <-> Core/Services)
├── components/                # Komponen UI modular yang reusable (common/, exam/, grading/)
├── views/                     # Halaman aplikasi tipis yang merangkai komponen & composables
├── router/                    # Pengaturan rute halaman & guard autentikasi (Tahap 2)
├── App.vue                    # Root shell tipis
└── main.js                    # Entry point aplikasi
```

---

## 3. Alur Kerja Sistem (User Flow)

### 3.1 Alur Persiapan Ujian (1 Kali per Paket Soal — Zero-Touch)
1. Guru membuat **Sesi Ujian Baru** (Judul, Mata Pelajaran, Kelas, Pilihan Opsi: `A–C`, `A–D`, atau `A–E`).
2. Guru meng-upload **PDF Master Soal Kosong** (Master selalu berbentuk file PDF digital).
   * Sistem otomatis mendeteksi jumlah halaman (misal 3 halaman untuk PJOK, 4 halaman untuk Bahasa Indonesia), merender gambar grayscale referensi, dan mengekstrak koordinat opsi (`a–c` / `a–d` / `a–e`) untuk setiap nomor soal secara otomatis tanpa intervensi manual guru.
   * *Validasi PDF Tanpa Teks (`hasTextLayer = false`):* Jika guru tidak sengaja meng-upload PDF hasil scan gambar (yang tidak memiliki lapisan teks digital), aplikasi langsung menolak dengan pesan ramah agar memakai file PDF asli ekspor Word/Docs.
   * *Opsional Cetak Berikutnya:* Jika soal belum dicetak, guru dapat mengklik 1 tombol **"Unduh PDF + 4 Marker Sudut"** agar cetakan berikutnya memiliki 4 kotak hitam di sudut untuk pelurusan kamera yang lebih cepat. Untuk soal yang sudah terlanjur dicetak tanpa marker, sistem tetap langsung berjalan memakai *ORB Feature Matching*.
3. Guru memasukkan **Kunci Jawaban** (pilih cara tercepat):
   * **Cara A (Upload/Foto Lembar Kunci):** Guru menyilang 1 lembar soal cetak lalu memfotonya (atau upload scan); sistem otomatis membaca opsi mana yang disilang per nomor.
   * **Cara B (Input Cepat di Layar):** Guru langsung memilih/mengetik daftar huruf kunci per nomor 1–N tanpa perlu mencetak lembar kunci.
4. Guru klik **Simpan Sesi Ujian** — sistem memvalidasi bahwa seluruh nomor soal `1..N` sudah memiliki kunci sebelum ujian berstatus `'ready'`.

### 3.2 Alur Koreksi Lembar Murid (Fase 1 - Kamera HP & Galeri)
1. Guru memilih Sesi Ujian, lalu memilih nama siswa dari daftar kelas (atau mengetik nama siswa baru secara manual).
   * *Cache Gambar Master Sesi:* Saat guru membuka sesi koreksi ujian tersebut, gambar Master Halaman 1–N cukup diunduh **1 kali saja** dari Supabase Storage lalu disimpan sementara di memori browser / cache lokal (`IndexedDB`), sehingga koreksi murid ke-1 hingga ke-30 berjalan instan tanpa mengunduh ulang dan hemat kuota egress.
   * *Pencegahan Duplikat (Siswa Terdaftar & Input Manual):* Jika siswa yang dipilih sudah memiliki nilai sebelumnya pada ujian tersebut — baik berdasarkan `student_id` maupun pencocokan nama manual `student_name_fallback` (tanpa membedakan huruf besar/kecil) — aplikasi memunculkan **konfirmasi *"Siswa ini sudah dinilai (Nilai: X), timpa nilai?"*** sebelum menimpa hasil lama. (Tersedia pula opsi untuk sekalian menyimpan nama manual baru ke daftar kelas).
2. Guru mengambil foto / upload **Halaman 1** → **Halaman 2** → ... → **Halaman N** melalui **dua cara yang sama-sama tersedia**:
   * **Live Viewfinder di web:** Memotret langsung dari kamera web dengan panduan bingkai, langsung masuk ke slot halaman.
   * **Galeri / Kamera bawaan HP:** Memilih semua file halaman sekaligus atau upload satu per satu sesuai halaman yang dipilih.
3. Sistem langsung memproses gambar tersebut menggunakan `graderEngine.js`:
   * Mengubah ke grayscale dan melakukan *Hybrid Alignment* (4 marker sudut atau *ORB Feature Matching* terhadap Master Halaman terkait).
   * Membersihkan bayangan kamera & lipatan kertas fotokopi (*Illumination Normalization*).
   * Mengukur kelebihan tinta pensil/pulpen di sekitar area huruf opsi (`a.`–`e.`) untuk setiap nomor soal secara relatif, sehingga area header nama siswa maupun gambar ilustrasi otomatis terabaikan.
   * Menandai **Auto-Flag** tepat di nomor tertentu bila terdeteksi **jawaban ganda** (≥ 2 opsi tersilang) atau **kosong/samar**.
   * *Validasi Halaman Tidak Lengkap / Gagal Baca:* Jika ada halaman yang gagal diluruskan (blur/salah halaman) atau ada nomor soal yang terpotong di luar frame (`OUT_OF_FRAME`), sistem menampilkan peringatan agar guru memotret/mengunggah ulang halaman bermasalah sebelum menyimpan nilai agar tidak tersimpan nilai separuh soal.
4. **Layar Hasil & Verifikasi Cepat:**
   * Menampilkan ringkasan: **Benar, Salah, Nilai Akhir** (dengan pembulatan **2 desimal**, misal `66.67` untuk 15/30 soal; guru bebas membulatkan sendiri di Excel bila perlu).
   * Jika **Aman (Hijau):** Guru langsung klik **Simpan & Lanjut Murid Berikutnya**.
   * Jika **Ada Peringatan / Auto-Flag (Kuning):** Aplikasi menyorot nomor spesifik yang dicurigai ganda/kosong. Guru cukup klik nomor tersebut untuk mengoreksi status Benar/Salah sebelum menyimpan.

### 3.3 Alur Rekap & Export
1. Guru membuka halaman **Rekap Nilai** (bisa dari HP maupun Laptop).
2. Melihat tabel seluruh siswa (Nama, Benar, Salah, Nilai, Status).
3. Melihat **Analisis Butir Soal** (persentase siswa yang menjawab benar/salah per nomor).
4. Klik **Export ke Excel (`.xlsx`)**.

---

## 4. Spesifikasi Fitur

### 4.1 Fitur MVP (Fase 1 - Fokus Kamera HP & Galeri)
| Modul | Fitur | Prioritas |
| :--- | :--- | :--- |
| **Autentikasi** | Login / Register Guru menggunakan Supabase Auth (Email & Password). | Wajib |
| **Manajemen Kelas** | Tambah kelas & daftar nama siswa (bisa input manual atau paste dari Excel). | Wajib |
| **Manajemen Ujian** | Upload PDF Master Soal Kosong (validasi harus PDF berteks digital, halaman dinamis, opsi A–C / A–D / A–E), auto-ekstrak soal & opsi tanpa edit kotak manual, validasi kunci lengkap. | Wajib |
| **Marker PDF (Opsional)** | Tambah 4 kotak marker sudut otomatis pada PDF soal yang akan dicetak berikutnya (`pdf-lib`). | Opsional |
| **Input Kunci** | Scan/foto lembar kunci jawaban guru ATAU input cepat daftar kunci (A–E) di layar. | Wajib |
| **Koreksi Kamera & Galeri** | Mendukung **Live Viewfinder kamera web** dan **Upload Galeri/Kamera HP** (sekaligus atau pilih satu per satu per halaman), serta cegah simpan jika ada halaman gagal align / `OUT_OF_FRAME`. | Wajib |
| **Auto-Flag & Edit** | Peringatan otomatis per nomor soal (ganda/kosong/samar) + tombol ubah status Benar/Salah 1 klik + nilai akhir 2 desimal + konfirmasi timpa jika siswa sudah dinilai. | Wajib |
| **Rekap, Export, & PWA** | Tabel nilai kelas, statistik soal tersulit, download `.xlsx`, serta PWA cache (`opencv.js` ~13 MB tersimpan offline di HP). | Wajib |

### 4.2 Fitur Pengembangan (Fase 2 - Dukungan Mesin Scanner)
* **Batch Upload PDF/Gambar:** Upload 1 file PDF berisi puluhan halaman hasil scan ADF, sistem otomatis memecah per `N` halaman untuk setiap siswa.
* **Auto-Watch Folder (PC):** Memantau folder lokal hasil scanner menggunakan *File System Access API* agar hasil scan langsung dikoreksi otomatis.
* **PWA Web Share Target (HP):** Menerima gambar langsung dari tombol *Share* aplikasi scanner Wi-Fi (Epson/Canon/HP).
* **Local Bridge (Opsional):** Penghubung `.exe` lokal agar tombol Scan di web bisa langsung menarik kertas dari scanner USB.

---

## 5. Struktur Database (Supabase PostgreSQL)

### 5.1 Relasi Antar Tabel (ERD Sederhana)
```text
auth.users (Supabase)
   │ 1:N
   ├──► classes ──(1:N)──► students
   │                          │
   │ 1:N                      │ 1:N
   └──► exams ────(1:N)──► exam_pages (Master Kosong + Koordinat Opsi)
          │
          │ 1:N
          └──► grading_results (Hasil Koreksi per Siswa)
```

### 5.2 Skema Tabel Detail (SQL)

#### 1. Tabel `classes` (Data Kelas)
Menyimpan daftar kelas yang diajar oleh guru.
```sql
CREATE TABLE classes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name VARCHAR(100) NOT NULL, -- Contoh: "Kelas II-A"
  academic_year VARCHAR(20) NOT NULL, -- Contoh: "2026-2027"
  created_at TIMESTAMPTZ DEFAULT now()
);
```

#### 2. Tabel `students` (Data Siswa)
Menyimpan daftar siswa di setiap kelas agar guru tidak perlu mengetik ulang nama saat mengoreksi.
```sql
CREATE TABLE students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  name VARCHAR(150) NOT NULL,
  nis VARCHAR(50), -- Opsional
  created_at TIMESTAMPTZ DEFAULT now()
);
```

#### 3. Tabel `exams` (Paket Soal / Sesi Ujian)
Menyimpan informasi umum ujian, jumlah pilihan opsi, kunci jawaban, dan pengaturan skor.
```sql
CREATE TABLE exams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  class_id UUID REFERENCES classes(id) ON DELETE SET NULL,
  title VARCHAR(200) NOT NULL, -- Contoh: "PAS 1 PJOK Kelas II"
  subject VARCHAR(100) NOT NULL, -- Contoh: "PJOK"
  total_questions INT NOT NULL DEFAULT 20,
  total_pages INT NOT NULL DEFAULT 3, -- Dinamis: 3 (PJOK), 4 (B. Indonesia), dll.
  option_count INT NOT NULL DEFAULT 3, -- 3 (A-C), 4 (A-D), atau 5 (A-E)
  max_score NUMERIC(5,2) NOT NULL DEFAULT 100.00,
  alignment_mode VARCHAR(20) NOT NULL DEFAULT 'auto', -- 'auto' | 'marker' | 'orb'
  -- Kunci jawaban terpetakan per nomor soal
  -- Contoh JSON: {"1": "A", "2": "B", ...}
  answer_keys JSONB NOT NULL DEFAULT '{}'::jsonb,
  status VARCHAR(20) DEFAULT 'draft', -- 'draft' | 'ready' | 'archived'
  created_at TIMESTAMPTZ DEFAULT now()
);
```

#### 4. Tabel `exam_pages` (Master Soal Kosong & Koordinat Opsi)
Menyimpan URL gambar soal kosong per halaman serta koordinat semua opsi (`a`–`e`) hasil ekstraksi PDF dalam format `JSONB`.
```sql
CREATE TABLE exam_pages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id UUID NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  page_number INT NOT NULL, -- 1, 2, 3, ...
  blank_image_url TEXT NOT NULL, -- Path di Supabase Storage (grayscale)
  image_width INT NOT NULL, -- Lebar gambar standar referensi (misal: 1200px)
  image_height INT NOT NULL, -- Tinggi gambar standar referensi
  has_corner_markers BOOLEAN NOT NULL DEFAULT false,
  -- Koordinat semua opsi hasil auto-extract PDF pada halaman ini
  -- Contoh JSON: [{"q_num": 1, "options": {"a": {"x":120,"y":310,"w":48,"h":40}, "b": {...}, "c": {...}}}]
  option_regions JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(exam_id, page_number)
);
```

#### 5. Tabel `grading_results` (Hasil Koreksi Siswa)
Menyimpan skor akhir dan detail benar/salah/flag per nomor soal untuk setiap siswa.
```sql
CREATE TABLE grading_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id UUID NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  student_id UUID REFERENCES students(id) ON DELETE SET NULL,
  student_name_fallback VARCHAR(150), -- Jika guru input nama manual tanpa daftar kelas
  correct_count INT NOT NULL,
  wrong_count INT NOT NULL,
  score NUMERIC(5,2) NOT NULL,
  has_flags BOOLEAN DEFAULT false, -- True jika ada nomor yang kena peringatan Auto-Flag
  -- Detail per nomor soal untuk analisis butir soal
  -- Contoh JSON: [{"q_num": 1, "detected": "B", "expected": "B", "is_correct": true, "flag_reason": null}, ...]
  question_details JSONB NOT NULL DEFAULT '[]'::jsonb,
  input_source VARCHAR(30) DEFAULT 'camera', -- 'camera' | 'upload' | 'scanner'
  graded_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(exam_id, student_id) -- Dengan dialog konfirmasi timpa di UI sebelum upsert
);

-- Index untuk performa query, anti-duplikat nama manual, & evaluasi RLS
CREATE INDEX idx_classes_teacher ON classes(teacher_id);
CREATE INDEX idx_students_class ON students(class_id);
CREATE INDEX idx_exams_teacher ON exams(teacher_id);
CREATE INDEX idx_exam_pages_exam ON exam_pages(exam_id);
CREATE INDEX idx_grading_results_exam_student ON grading_results(exam_id, student_id);
CREATE UNIQUE INDEX idx_grading_results_exam_manual_name
  ON grading_results(exam_id, lower(btrim(student_name_fallback)))
  WHERE student_id IS NULL AND student_name_fallback IS NOT NULL;
```

### 5.3 Supabase Storage Buckets & Policy
Untuk menghemat kuota gratis Supabase Storage (1 GB), **hanya gambar Master Soal Kosong yang disimpan permanen**. Foto kertas murid cukup diproses di memori browser (RAM) lalu dibuang setelah skor JSON tersimpan.
* **Bucket Name:** `exam-masters` (Private / Authenticated access)
* **Struktur Path:** `{teacher_id}/{exam_id}/page_{page_number}.jpg` (dikompresi ke grayscale lebar maks 1200px sebelum upload agar ringan).
* **Akses File, Cache Sesi, & Storage RLS:** Pembacaan gambar menggunakan *Signed URL* atau SDK `download` (bukan Public URL) dan di-cache di memori/IndexedDB browser selama sesi koreksi berlangsung agar tidak diunduh berulang kali tiap ganti murid. Bucket `storage.objects` diberi policy `SELECT`, `INSERT`, `UPDATE`, dan `DELETE` untuk role `authenticated` khusus pada folder milik `auth.uid()` sendiri agar upload ulang/hapus ujian berjalan aman.

### 5.4 Keamanan (Row Level Security - RLS)
* Aktifkan RLS di semua tabel dan tentukan role `TO authenticated` secara eksplisit (hindari fungsi `auth.role()` yang sudah usang).
* Gunakan `(select auth.uid())` di ekspresi policy agar efisien di Postgres.
* Untuk `classes` dan `exams`: guru hanya bisa mengakses data di mana `teacher_id = (select auth.uid())`.
* Untuk `students`, `exam_pages`, dan `grading_results`: RLS memverifikasi kepemilikan melalui relasi ke `classes.teacher_id` atau `exams.teacher_id`.
* Semua policy `UPDATE` wajib menyertakan klausa `USING` dan `WITH CHECK` agar tidak ada celah pengalihan kepemilikan baris antar akun.

---

## 6. Rancangan Halaman (UI/UX)

1. **Halaman Login & Register:** Form sederhana email & password.
2. **Dashboard Utama:** Daftar sesi ujian terbaru + tombol cepat *"Buat Ujian Baru"* dan *"Kelola Kelas"*.
3. **Setup Ujian (Zero-Touch, 1 Layar Ringkas):**
   * Isi Info Ujian (Judul, Mapel, Kelas, Jumlah Pilihan Opsi `A–C / A–D / A–E`) → **Upload PDF Master Soal Kosong**.
   * Sistem otomatis mengekstrak jumlah halaman & seluruh nomor soal + opsi tanpa perlu guru menggambar/menggeser kotak.
   * Pilih/Input Kunci Jawaban (Upload/Foto Lembar Kunci **atau** klik cepat kunci di daftar nomor) + tombol opsional *"Unduh PDF + 4 Marker Sudut"*.
4. **Halaman Koreksi (Mobile-First):**
   * Dropdown pilih nama siswa (+ konfirmasi *"Siswa ini sudah dinilai, timpa nilai?"* jika sudah ada skor).
   * Indikator halaman dinamis (`Hal 1/N`, `Hal 2/N`, ...).
   * Pilihan mode foto ganda: **Live Viewfinder kamera web** dengan bingkai panduan **DAN** **Upload Galeri / Kamera HP** (pilih semua sekaligus atau upload satu per satu per halaman).
   * Modal Hasil Cepat (Skor besar, daftar nomor hijau/merah/kuning beserta flag per nomor, tombol *Simpan & Lanjut*).
5. **Halaman Rekap & Analisis:**
   * Ringkasan rata-rata kelas, nilai tertinggi, nilai terendah.
   * Tabel nilai siswa + fitur pencarian & edit manual.
   * Grafik/daftar soal dengan tingkat kesalahan tertinggi.
   * Tombol **Export Excel (`.xlsx`)**.

---

## 7. Roadmap Pengembangan

* **Tahap 1: Prototipe Core Engine & Clean Architecture (Selesai/Validasi Awal)**
  * Membuat skrip `pdfOptionExtractor.js` (`PDF.js`), `graderEngine.js` (`OpenCV.js`), fitur opsional *4-Corner Marker PDF Stamper* (`pdf-lib`), dan dukungan opsi A–E.
  * Menata struktur kode sesuai Clean Architecture (`adapters/`, `core/`, `services/`, `composables/`, `components/`, `views/`) serta konfigurasi dasar GitHub (`.gitignore`, `.env.example`).
* **Tahap 2: Setup Supabase & Manajemen Ujian (1 Minggu)**
  * Membuat tabel SQL, RLS, dan Storage di Supabase.
  * Membangun fitur Login, Kelas, Upload PDF Master (`PDF.js`), dan Input/Scan Kunci Jawaban (`services/` + `views/`).
* **Tahap 3: Fitur Koreksi Kamera, Rekap Excel, & PWA Cache (1–2 Minggu)**
  * Membangun antarmuka *Live Viewfinder* + *Upload Galeri*, konfirmasi timpa nilai siswa duplikat, layar verifikasi *Auto-Flag*, halaman rekap nilai, dan export `SheetJS`.
  * Optimasi pemrosesan gambar di **Web Worker** agar kamera tetap mulus saat koreksi beruntun.
  * Konfigurasi PWA (`vite-plugin-pwa` dengan batas cache dinaikkan untuk `/vendor/opencv.js`) dan deploy ke Vercel.
* **Tahap 4: Integrasi Mesin Scanner (Pengembangan Lanjutan)**
  * Menambahkan `scannerAdapter.js` (Batch PDF, `AutoWatchFolder`, & `Web Share Target`) pada Lapis Input.