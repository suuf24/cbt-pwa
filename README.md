# CBT SD — Aplikasi Ujian PWA Tanpa Server

Aplikasi ujian berbasis komputer (CBT) untuk siswa SD/MI. Soal disimpan di Pastebin,
penilaian otomatis dijalankan oleh Google Apps Script, nilai langsung masuk ke
Google Spreadsheet. **Tidak perlu server sendiri** — semua layanan gratis.

```
Login → Pilih Mapel → Kode Ujian → Ujian → Kumpulkan → Spreadsheet
                |             |                                  ^
          Pastebin config  Pastebin soal                  Apps Script
```

| Komponen | Teknologi | Fungsi |
|---|---|---|
| Aplikasi siswa | PWA (`index.html` + `manifest.json` + `sw.js`) | Login, pilih mapel, kerjakan soal, kirim jawaban |
| Bank soal | Pastebin (raw) | Menyimpan soal + kunci jawaban |
| Config mapel | Pastebin terpisah (JSON) | Daftar mapel + URL Apps Script tiap mapel |
| Penilaian & database | Apps Script + Spreadsheet | Menilai otomatis, menulis nilai ke tab kelas |
| Hosting | Vercel (repo GitHub) — bisa juga GitHub Pages + Vercel untuk API | Menyajikan file PWA + proxy API serverless |
| Proxy CORS | Vercel Function (`api/proxy.js`) | Mengambil raw Pastebin dari server agar tidak kena CORS |

Prinsip utama: aplikasi di HP **tidak pernah** menulis langsung ke Spreadsheet.
Semua dikirim ke URL Apps Script mapel terpilih, dan Apps Script yang menilai
serta menulis ke Sheet — jadi nilai tidak bisa dimanipulasi dari HP.

---

## Struktur File

```
index.html          aplikasi siswa (parser, 6 tipe soal, timer, autosave, antrean)
template.html       halaman pembuat prompt template soal (/template)
script.html         halaman salin Apps Script (/script)
manifest.json       metadata PWA
sw.js               service worker (cache shell, agar bisa dibuka offline)
icon-192.png
icon-512.png
icon-maskable-512.png
fonts/
  plus-jakarta-sans-latin.woff2
api/
  proxy.js          proxy serverless (Vercel) untuk mengambil raw Pastebin tanpa CORS
apps-script/
  Code.gs           doPost (penilaian + [SHEET]), doGet (ping/nama/proxy), setupSpreadsheet
contoh/
  contoh-soal-ipas.txt       siap tempel ke Pastebin untuk uji coba
  contoh-soal-english.txt    contoh kedua (mapel English)
  contoh-config-mapel.json   format config daftar mapel
  contoh-roster.csv          contoh isi tab Roster
```

---

## Langkah Deploy

### Langkah 1 — Buat Spreadsheet per mapel

Satu mapel = satu Google Spreadsheet. Contoh untuk mapel **English**: buat
Spreadsheet bernama `CBT English`. Nanti tab-nya diisi per kelas: `4.1`, `4.2`,
`4.3`, `4.4` — dibuat otomatis saat siswa submit, atau sekaligus di Langkah 2.

> Alternatif: kalau semua nilai mau dipegang satu orang, boleh satu Spreadsheet
> untuk semua mapel — set `MODE_TAB: 'mapel'` di Code.gs (lihat "Konfigurasi Lanjutan").

### Langkah 2 — Pasang Apps Script

1. Buka Spreadsheet English → menu **Extensions → Apps Script**. (Atau buka
   `https://nama-project.vercel.app/script` lalu klik **Salin Script**.)
2. Hapus isi editor, tempel script yang disalin.
3. Sesuaikan bagian atas file:
   - `DAFTAR_KELAS: ['4.1', '4.2', '4.3', '4.4']` — daftar kelas yang memakai mapel ini.
   - `MODE_TAB: 'kelas'` (default; tab per kelas seperti contoh di atas).
4. Jalankan fungsi `setupSpreadsheet` sekali (pilih fungsi di dropdown → **Run**,
   izinkan akses saat diminta). Tab `Roster`, tab kelas, dan `Rekap` dibuat otomatis.
5. Isi tab **Roster**: kolom `username, nama, kelas, rombel, absen`
   (contoh ada di `contoh/contoh-roster.csv`). `4315` = kelas 4, rombel 3, absen 15.
6. **Deploy → New deployment → pilih jenis Web app**:
   - *Execute as*: **Me**
   - *Who has access*: **Anyone**
7. Salin URL yang berakhir dengan `/exec`.

Ulangi untuk tiap mapel (atau salin Spreadsheet lama → ganti soalnya).

### Langkah 3 — Buat config mapel di Pastebin

1. Buka [pastebin.com](https://pastebin.com) → buat paste baru berisi JSON
   (format lihat `contoh/contoh-config-mapel.json`), isi URL `/exec` tiap mapel:
   ```json
   {
     "mapel": [
       { "nama": "English", "url": "https://script.google.com/macros/s/XXXX/exec" },
       { "nama": "IPAS", "url": "https://script.google.com/macros/s/YYYY/exec" }
     ]
   }
   ```
2. Simpan dengan **Paste Exposure: Unlisted**, lalu salin **URL RAW**-nya
   (format `https://pastebin.com/raw/XXXXXXXX`).
3. Buka `index.html`, cari blok `PENGATURAN` di bagian atas `<script>`
   dan isi:
   ```js
   CONFIG_URL: "https://pastebin.com/raw/XXXXXXXX",
   ```

### Langkah 4 — Buat soal ujian di Pastebin

Salin `contoh/contoh-soal-ipas.txt` sebagai pola, ubah sesuai kebutuhan, tempel
ke Pastebin (Unlisted), salin **URL RAW**-nya — ambil kode terakhirnya
(mis. `https://pastebin.com/raw/esRqNA5A` → kode `esRqNA5A`). Kode itulah yang
dibagikan ke siswa. Buat paste baru **untuk setiap ujian baru**.

Pastikan tag `[MAPEL]` sama dengan nama mapel di config (mis. `English`) —
aplikasi menolak soal yang mapelnya tidak cocok.

### Langkah 5 — Hosting PWA + API serverless (Vercel, gratis)

Cara paling mudah: satu repo GitHub, satu project Vercel. PWA dan proxy API
berjalan di domain yang sama, jadi `PROXY_API: "/api/proxy"` langsung bekerja.

1. Upload isi repo ini ke GitHub (`index.html` dan folder `api/` berada di root repo).
2. Buka [vercel.com](https://vercel.com) → **Add New → Project** → pilih repo tersebut.
3. Pada **Root Directory**, biarkan default (`./`). Framework Preset: **Other**.
   Build Command & Output Directory dikosongkan.
4. Klik **Deploy**. Alamat `https://nama-project.vercel.app` akan aktif.
   Proxy API ada di `https://nama-project.vercel.app/api/proxy?kode=XXXXXXXX`.
5. Biarkan `PROXY_API: "/api/proxy"` di `index.html` untuk hosting Vercel.

**Kalau PWA tetap mau di GitHub Pages** (API di Vercel):
1. Deploy repo ke Vercel dengan langkah 2–4 di atas; catat alamat
   `https://nama-project.vercel.app`.
2. Di `index.html`, isi:
   ```js
   PROXY_API: "https://nama-project.vercel.app/api/proxy",
   ```
3. Buka repo GitHub → **Settings → Pages → Deploy from a branch → main → Save**.
   Karena `index.html` sudah di root, halaman langsung tersaji.

Proxy hanya menerima `https://pastebin.com/raw/<kode>` (bukan open proxy),
responsnya diberi header CORS dan cache 60 detik di edge Vercel. Kalau proxy
API gagal, aplikasi tetap mencoba proxy publik gratis (`GUNAKAN_PROXY_CORS`).

6. Bagikan alamat aplikasi ke siswa. Di Chrome Android muncul opsi
   **"Tambahkan ke layar utama"** — aplikasi terpasang seperti aplikasi biasa.

### Tautan langsung dengan kode ujian

Di Vercel, kode ujian bisa dibagikan lewat path URL:

```
https://nama-project.vercel.app/code=KODE
```

Siswa cukup login dengan nomor peserta dan memilih mapel; kode sudah terisi
dan langsung diperiksa tanpa mengetik ulang. Kalau daftar mapel hanya berisi
satu mapel, mapel itu dipilih otomatis. File `vercel.json` mengarahkan path
`/code=...` ke `index.html` agar tidak 404.

### Halaman pembuat template soal

Buka `https://nama-project.vercel.app/template` untuk membuat prompt soal.
Pilih mapel, durasi, opsi acak, ID Spreadsheet pengumpul (opsional), materi
**Bab** dan **Sub Bab** (mode paragraf panjang atau poin-poin), serta tipe soal
yang disertakan. Tiap tipe yang dicentang bisa diisi jumlah soalnya (opsional,
textbox biasa), dan penghitung **Total soal** langsung menjumlahkannya.
Klik **Salin Prompt** untuk menyalin kalimat pembuka "Buatkan soal berdasarkan
template dibawah ini dengan output codebox." beserta template dan `[JUMLAH]`
tiap tipe. Tempel prompt ke AI, lalu tempel hasil codebox-nya ke Pastebin.
File `vercel.json` juga mengarahkan path `/template` ke `template.html`.

### Halaman salin Apps Script

Buka `https://nama-project.vercel.app/script` untuk menyalin kode Apps Script
yang dipakai di Spreadsheet. Halaman ini menampilkan langkah pemasangan dan
tombol **Salin Script**. File `vercel.json` mengarahkan path `/script` ke
`script.html`.

### Langkah 6 — Uji coba

Checklist sebelum dipakai kelas sungguhan:
1. Buka URL aplikasi → login `4315` → mapel muncul (config terbaca).
2. Masukkan kode ujian → info ujian muncul, tanpa daftar galat format.
3. Kerjakan semua tipe soal → kumpulkan → "Jawaban Terkirim" + nilai
   (jika `[SHOWSCORE] ya`).
4. Cek Spreadsheet: tab kelas (mis. `4.3`) berisi 1 baris baru; kolom
   `total` terisi otomatis dari rumus `=F+G`.
5. Matikan internet HP, kerjakan 1 ujian lagi → saat kumpul muncul
   "Tersimpan di HP" → nyalakan internet → jawaban terkirim otomatis.

---

## Format Soal

Tag di bagian atas file:

| Tag | Arti | Default |
|---|---|---|
| `[MAPEL]` | Dicocokkan dengan mapel yang dipilih siswa | - |
| `[JUDUL]` | Judul ujian yang tampil di aplikasi | - |
| `[DURASI]` | Durasi ujian dalam menit | 60 |
| `[ACAK]` | `soal` / `opsi` / `soal,opsi` / `tidak` | tidak |
| `[SHOWSCORE]` | `ya` / `tidak` — siswa melihat nilai setelah kumpul | ya |
| `[PGKMODE]` | `parsial` / `semua` — cara menilai soal PGK | parsial |
| `[TOLERANSI]` | Toleransi keterlambatan submit (detik, override server) | 3600 |
| `[KODEKUNCI]` | Sandi untuk kunci terenkode `enc:` (opsional) | cbt |
| `[SHEET]` | ID atau URL Google Spreadsheet pengumpul jawaban (opsional) | Spreadsheet tempat script dipasang |

Enam tipe soal (blok `[SECTION]` berisi `[TYPE]` + petunjuk, blok `[QUESTION]`
berisi soal + `[ANSWER]` + `[SCORE]`; skor default 1, URAIAN default 10):

1. **PG** — pilihan ganda, jawaban satu huruf: `[ANSWER] c`.
2. **PGK** — pilih semua yang benar, dipisah koma: `[ANSWER] a,c`.
   - `parsial`: tiap kunci benar +skor/n, pilihan salah −skor/n, minimal 0.
   - `semua`: benar semua dapat skor penuh, selain itu 0.
3. **JODOH** — menjodohkan dengan blok `[LEFT]` dan `[RIGHT]`;
   jawaban `1-c,2-a,3-b`. Di HP tampil sebagai dropdown per butir.
4. **BS** — benar/salah. Satu pernyataan: `[ANSWER] B`. Beberapa pernyataan
   dalam satu soal: tulis pernyataan sebagai `a. ...`, `b. ...` lalu
   `[ANSWER] a=B,b=S`.
5. **ISIAN** — jawaban singkat, beberapa alternatif dipisah `|`:
   `[ANSWER] Jakarta | DKI Jakarta`. Pembanding mengabaikan huruf besar/kecil,
   spasi, dan tanda baca di akhir. Angka mendukung toleransi: `[ANSWER] 100±5`.
6. **URAIAN** — tidak dinilai otomatis; jawaban masuk ke Sheet, guru mengisi
   kolom `nilai uraian` manual, kolom `total` terhitung sendiri.

Aturan penting: nomor soal pada file **hanya label** (urutan internal memakai
indeks); baris kosong diabaikan; jika format salah, aplikasi menampilkan
**nomor baris** yang bermasalah saat guru memasukkan kode — berguna untuk
memperbaiki soal sebelum ujian.

---

## Fitur Ketahanan

- **Autosave**: jawaban + sisa waktu disimpan di HP tiap perubahan. Aplikasi
  tertutup / baterai habis → siswa lanjut dari posisi terakhir (banner
  "Lanjutkan Ujian" muncul di layar mapel).
- **Timer berbasis timestamp**: sisa waktu dihitung dari selisih waktu mulai,
  aman walau aplikasi ditutup-dibuka.
- **Antrean kirim offline**: submit gagal karena sinyal → jawaban masuk antrean
  di HP dan dikirim otomatis saat online (dicoba tiap 30 detik + saat sinyal
  kembali). Server menolak duplikat (`SUDAH_MENGIRIM`), jadi tidak ada nilai ganda.
- **Pengacakan**: `[ACAK] soal,opsi` mengacak urutan soal dan pilihan **di dalam
  setiap bagian/sesi saja**; urutan bagian (PG, PGK, BS, JODOH, ISIAN, URAIAN)
  tetap sesuai file soal. Seed dibuat sekali per sesi dan disimpan bersama sesi,
  jadi lanjut/reload tetap memakai urutan yang sama, sedangkan sesi baru
  mendapat urutan sendiri. Jawaban tetap direkam pada nomor asli sehingga
  penilaian tidak terpengaruh.
- **Pengaman ganda kirim**: tombol Kumpulkan dinonaktifkan setelah ditekan.

---

## Keamanan

| Risiko | Penanganan |
|---|---|
| Kunci jawaban terbaca di Pastebin publik | Untuk ujian penting, enkode kunci: awali header dengan `[KODEKUNCI] sandiguru`, lalu tulis `[ANSWER] enc:XXXX`. Sandi X dibuat di Console browser (F12) dengan: `const t='a,c',k='sandiguru';btoa(String.fromCharCode(...new TextEncoder().encode(t).map((b,i)=>b^k.charCodeAt(i%k.length)&0xFF)))` — tempel hasilnya setelah `enc:`. Kunci tetap bisa dinilai Apps Script, tapi tidak terbaca siswa. |
| URL Apps Script publik | Validasi berlapis di server: username wajib ada di Roster, `[MAPEL]` harus cocok, satu submit per username per kode, batas waktu (`[DURASI]` + toleransi). |
| Siswa menebak username teman | Untuk peremajaan: tambahkan kolom PIN di Roster + cek PIN di `balas()` (pola kode sudah disiapkan). |
| PWA tidak bisa mengunci layar | Batasan PWA. Bila pengawasan ketat perlu, bungkus jadi APK lewat PWABuilder/Capacitor dengan file yang sama. |

## Konfigurasi Lanjutan (Code.gs)

- `MODE_TAB: 'kelas'` — tab per kelas `4.1`, `4.2`, ... (default, sesuai kebiasaan
  guru mengarsipkan per kelas).
- `MODE_TAB: 'mapel'` — semua kelas satu tab `Hasil_<Mapel>` (cocok jika satu
  Spreadsheet dipakai banyak mapel).
- `MODE_TAB: 'satu'` — semua masuk tab `Hasil`.
- `ROSTER_ID` — isi ID Spreadsheet Roster terpusat bila tidak mau menyalin
  Roster ke tiap mapel (ambil ID dari URL Sheet).
- `[SHEET]` — tag di file soal untuk memilih Spreadsheet pengumpul jawaban.
  Isi dengan ID (bagian di antara `/d/` dan `/edit` pada URL Spreadsheet) atau
tempel URL lengkap. Jika `[SHEET]` tidak ada, hasil masuk ke Spreadsheet tempat
script dipasang. Roster dibaca dari `ROSTER_ID`, Spreadsheet `[SHEET]`, lalu
Spreadsheet tempat script dipasang. Script harus punya akses ke Spreadsheet
tujuan (gunakan akun yang sama saat membuat deployment).
- `TOLERANSI_WAKTU_DETIK` — default 3600 (1 jam) supaya jawaban yang menunggu
  antrean offline tetap diterima di hari yang sama. Per ujian bisa dioverride
  dengan tag `[TOLERANSI]`.

## Pesan Galat Server

| Kode | Arti |
|---|---|
| `USERNAME_TIDAK_TERDAFTAR` | Nomor peserta tidak ada di tab Roster |
| `MAPEL_TIDAK_COCOK` | Tag `[MAPEL]` berbeda dengan mapel yang dipilih |
| `KODE_TIDAK_DITEMUKAN` | Kode Pastebin salah / paste belum publik |
| `FORMAT_SOAL_RUSAK` | Parser menemukan kesalahan format (detail dikirim) |
| `SUDAH_MENGIRIM` | Username + kode yang sama sudah pernah submit |
| `WAKTU_TERLAMPAUI` | Submit melewati `[DURASI]` + toleransi |
| `SHEET_TIDAK_DITEMUKAN` | ID/URL pada `[SHEET]` salah atau tidak bisa diakses script |

## Troubleshooting

- **Daftar mapel gagal dimuat** — Pastebin diblokir CORS browser.
  Aplikasi memakai proxy API `PROXY_API` (`api/proxy.js` di Vercel),
  lalu cadangan proxy publik (`GUNAKAN_PROXY_CORS`), dan config yang pernah
  berhasil disimpan offline. Kalau masih gagal, cek URL RAW (harus
  `pastebin.com/raw/...`), lalu cek `PROXY_API` bisa dibuka di browser:
  `https://nama-project.vercel.app/api/proxy?kode=XXXXXXXX` harus menampilkan
  teks mentah paste.
- **Tombol "Coba Contoh Ujian (Demo)"** muncul selama `CONFIG_URL` belum diisi —
  demo menilai langsung di HP (tidak masuk Spreadsheet). Begitu `CONFIG_URL`
  diisi, tombol demo hilang.
- **Submit selalu ditolak waktu** — pastikan jam HP siswa setelan otomatis,
  dan naikkan `[TOLERANSI]` bila perlu.
- **Kuota Apps Script habis** — kuota gratis cukup untuk satu sekolah per hari;
  Apps Script meng-cache file soal 5 menit agar fetch Pastebin tidak berulang.

---

## Catatan Teknis

- Parser & logika penilaian ada di dua tempat (JS aplikasi dan Code.gs) namun
  **disalin identik otomatis** dari satu sumber; kedua salinan diuji dengan
  suite yang sama (paritas terjamin).
- Respons Apps Script berupa JSON; aplikasi mengirim `POST` dengan
  `Content-Type: text/plain` sehingga tidak terkena preflight CORS.
- Struktur baris hasil: `waktu kirim, username, nama, kode ujian, judul,
  nilai otomatis, nilai uraian, total (=F+G), durasi (menit), jawaban (JSON)`.
- Rekap berisi rumus rata-rata/tertinggi/terendah per tab kelas.
