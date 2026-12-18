# DESIGN.md - CBT SD

## Design Read
> Reading this as: aplikasi ujian (CBT) untuk siswa SD/MI kelas 3-6, dengan bahasa visual
> "buku tulis siswa" (exercise book) yang hangat dan fokus, dial ENERGY 2 / RHYTHM 1 / MOTION 1.

## Identitas: "Buku Tulis"
Aplikasi ujian SD harus terasa seperti lembar latihan yang diketik rapi: kertas hangat,
tinta pekat, satu warna spidol papan tulis, dan motif penomoran buku latihan.

### Motif identitas (R-20, R-31)
1. **Tile penomoran buku latihan**: nomor soal, huruf opsi, dan inisial mapel selalu berada
   di dalam tile persegi-membulat, seperti penomoran soal di buku latihan cetak.
   Alasan: memberi konsistensi visual yang khas aplikasi ini dan menonjolkan penomoran
   yang memang penting bagi siswa SD.
2. **Garis titik-titik (soal isian)**: bidang jawaban isian/uraian memakai garis putus-putus
   seperti garis "titik-titik" lembar jawaban. Alasan: konvensi nyata lembar ujian Indonesia.

### Palet (R-29: 2 warna inti + 1 aksen; status fungsional tidak dihitung dekoratif)
| Token | Nilai | Peran | Alasan satu baris (R-31) |
|---|---|---|---|
| Kertas | `#FBF7EF` | latar halaman | kertas hangat = identitas buku tulis, bukan abu-abu SaaS |
| Kartu | `#FFFFFF` | permukaan kartu | kontras lembut terhadap kertas, tanpa bayangan |
| Tinta | `#33302A` | teks utama | tinta hangat, kontras 12.3:1 di kertas |
| Redup | `#6A6255` | teks sekunder | 5.6:1 di kertas, tetap terbaca di kelas terang |
| **Spidol (inti)** | `#0F766E` | tombol utama, terpilih, progress | hijau-toska papan tulis: warna kelas/sekolah, 5.47:1 dengan putih |
| Spidol tua | `#0C5B54` | hover, teks tautan, fokus | versi lebih pekat untuk teks (7.4:1) |
| Tint spidol | `#E7F4F1` | latar terpilih/chip | membedakan keadaan "aktif" tanpa glow |
| **Aksen (Ragu)** | `#C26A0D` / teks `#8A4604` / tint `#FCEFD9` | ragu-ragu saja | satu aksen di satu momen fungsional: menandai soal ragu |
| Hijau | teks `#166534` / tint `#E5F4E8` | terjawab/BENAR | status fungsional |
| Merah | teks `#A32218` / tint `#FBEAE7` | salah/waktu habis | status fungsional |

Semua pasangan diverifikasi WCAG AA lewat `scripts/cek_kontras.py` (25/25 PASS, R-25).

### Tipografi (R-06)
**Andika** (SIL Open Font License, di-bundle lokal `./fonts/`): rancangan SIL khusus untuk
pembaca awal usia SD, bentuk huruf a/g/1/l/I tidak ambigu. Dua bobot saja (400, 700).
Fallback: system sans. Alasan karakter brand: keterbacaan siswa kelas awal, bukan font default.

### Bentuk, garis, bayangan
- Radius bertingkat (R-11): kartu 20px; tombol/input 14px; opsi/tile kecil 10-12px.
  Chip status kecil tetap kapsul karena berisi label status nyata (R-09).
- Dua tingkat garis (R-31): garis "pensil" `#7D7462` 1.5px untuk batas komponen interaktif
  (input, opsi, tombol) agar lolos kontras non-teks 3:1; garis "cetak" `#E4DDD0` 1px
  hanya untuk pemisah struktur non-interaktif.
- Elemen permukaan memakai bayangan sangat tipis (`--bayang-kartu`) sebagai elevasi 1,
  bukan dekorasi. Bayangan besar hanya di modal, toast, dan sidebar mobile yang melayang.
- Tanpa glassmorphism, tanpa glow, tanpa gradien latar (R-01, R-10, R-13).

### Layout ujian (pembaruan)
- Layar ujian memakai satu area penuh setinggi viewport: topbar ringkas di atas, area soal
yang bisa scroll sendiri di tengah, dan bottombar permanen di bawah. Halaman tidak perlu di-scroll.
- Sidebar nomor soal adalah overlay paling atas (di atas topbar dan bottombar) di semua ukuran
  layar. Membukanya tidak menggeser komponen lain. Tombol "Daftar Soal" di bottombar membuka
  sidebar; tombol tutup, backdrop, dan Escape menutupnya.
- Topbar tidak lagi memuat tombol Nomor terpisah. Isinya: mapel, nomor peserta, nomor soal,
timer, indikator simpan, dan garis progres.
- Jawaban terpilih selalu menampilkan state visual (border spidol, latar tint, tile huruf terisi).
- Fokus keyboard dipindahkan ke judul layar atau teks soal saat berpindah layar/soal; modal
  menahan fokus di dalam dialog dan mengembalikannya ke elemen pemicu.

### Dial
- **ENERGY 2**: ramah anak (tombol besar, tile tebal) tapi tetap tenang untuk ujian.
- **RHYTHM 1**: layar ujian seragam dan dapat diprediksi (keputusan sadar: siswa butuh
  pola yang sama tiap soal; variasi hanya di layar login/mapel/selesai).
- **MOTION 1**: hanya umpan balik sentuhan/hover, transisi 150ms, fade layar 180ms,
  denyut timer hanya saat sisa waktu <= 5 menit (menandai keadaan nyata, R-19).
  Semua mati di `prefers-reduced-motion`.

### Keputusan tema (R-21)
Tema terang tetap. Alasan produk: ujian berlangsung di kelas terang dengan perangkat
sekolah; lembar ujian fisik adalah metafora produk; toggle tema saat ujian berwaktu
hanya menambah distraksi dan beban dukungan guru.

### Fokus tiap layar (levers)
- Login: kolom nomor peserta (input terbesar di layar).
- Pilih mapel: daftar kartu mapel.
- Ujian: kartu soal aktif; topbar & bottombar kecil dan tenang.
- Konfirmasi: tiga angka status jawaban.
- Selesai: kartu nilai besar.
