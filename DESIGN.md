# DESIGN.md - CBT SD

## Design Read
> Reading this as: aplikasi ujian (CBT) untuk siswa SD/MI kelas 3-6, dengan bahasa visual
> dashboard bersih: latar sejuk, kartu putih, aksen biru, dan panel samping biru tua,
> dial ENERGY 2 / RHYTHM 1 / MOTION 1.

## Identitas: "Dashboard Biru"
Aplikasi ujian SD memakai tone dashboard modern yang tenang: latar abu-biru muda, kartu putih
bersudut membulat dengan bayangan tipis, aksen biru untuk aksi utama, dan panel samping
bergradasi biru tua untuk navigasi nomor soal. Motif penomoran buku latihan tetap dipertahankan.

### Motif identitas (R-20, R-31)
1. **Tile penomoran**: nomor soal, huruf opsi, dan inisial mapel selalu berada
   di dalam tile persegi-membulat.
   Alasan: memberi konsistensi visual yang khas aplikasi ini dan menonjolkan penomoran
   yang memang penting bagi siswa SD.
2. **Garis titik-titik (soal isian)**: bidang jawaban isian/uraian memakai garis putus-putus
   seperti garis "titik-titik" lembar jawaban. Alasan: konvensi nyata lembar ujian Indonesia.

### Palet (R-29: 2 warna inti + 1 aksen; status fungsional tidak dihitung dekoratif)
| Token | Nilai | Peran | Alasan satu baris (R-31) |
|---|---|---|---|
| Kertas | `#F1F4FA` | latar halaman | abu-biru muda yang sejuk, kartu putih menonjol |
| Kartu | `#FFFFFF` | permukaan kartu | kontras lembut terhadap kertas, bayangan tipis |
| Tinta | `#1B2340` | teks utama | navy pekat, kontras 15.4:1 di kartu |
| Redup | `#5D6884` | teks sekunder | 5.0:1 di kertas, tetap terbaca di kelas terang |
| **Spidol (inti)** | `#3556D6` | tombol utama, terpilih, progress | biru dashboard, 6.08:1 dengan putih |
| Spidol tua | `#263FA6` | hover, teks tautan, fokus | versi lebih pekat untuk teks (8.96:1) |
| Tint spidol | `#E9EEFC` | latar terpilih/chip | membedakan keadaan "aktif" tanpa glow |
| Navy panel | `#1B3180` → `#0D1A45` | panel samping nomor soal | gradasi biru tua seperti sidebar dashboard |
| **Aksen (Ragu)** | `#C2710C` / teks `#8A4A04` / tint `#FCEFD9` | ragu-ragu saja | satu aksen di satu momen fungsional: menandai soal ragu |
| Hijau | teks `#0E6B46` / tint `#E6F6EE` | terjawab/BENAR | status fungsional |
| Merah | teks `#B3261E` / tint `#FDECEA` | salah/waktu habis | status fungsional |

Semua pasangan teks diverifikasi WCAG AA (rasio >= 4.5:1). Batas komponen interaktif
(`--garis-kuat` `#7A86A6`) lolos kontras non-teks >= 3:1.

### Tipografi (R-06)
**Plus Jakarta Sans** (SIL Open Font License, di-bundle lokal `./fonts/` sebagai satu file
variable font, bobot 200-800): sans modern yang elegan dengan bentuk huruf terbuka dan jelas.
Fallback: system sans. Alasan karakter brand: bersih seperti dashboard dan tetap mudah dibaca siswa.
Kode dan area teks teknis tetap memakai monospace sistem.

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
