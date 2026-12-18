/**
 * CBT SD - Google Apps Script (taruh di Extensions > Apps Script milik Spreadsheet)
 *
 * FUNGSI:
 *  - doPost   : menerima jawaban dari aplikasi siswa, memvalidasi, menilai otomatis,
 *               dan menulis satu baris hasil ke tab kelas (contoh tab "4.1").
 *  - doGet    : ping (tes deploy), nama (cek nama siswa), soal (proxy pengambil soal).
 *  - setupSpreadsheet : membuat tab Roster, tab kelas sesuai DAFTAR_KELAS, dan Rekap.
 *
 * STRUKTUR TAB (MODE_TAB):
 *  'kelas' -> satu Spreadsheet per mapel, tab per kelas: 4.1, 4.2, 4.3, 4.4  (disarankan)
 *  'mapel' -> satu tab untuk semua kelas bernama Hasil_<Mapel>
 *  'satu'  -> satu tab bernama Hasil
 *
 * DEPLOY: Deploy > New deployment > Web app > Execute as: Me > Who has access: Anyone.
 *         Salin URL yang berakhir /exec ke Pastebin config mapel.
 *
 * CATATAN: blok antara //<PARSER-BLOK> dan //</PENILAI-BLOK> harus sama
 * dengan blok yang ada di index.html agar logika selalu sama.
 */

const KONFIG = {
  MODE_TAB: 'kelas',                       /* 'kelas' | 'mapel' | 'satu' */
  DAFTAR_KELAS: ['4.1', '4.2', '4.3', '4.4'], /* ubah sesuai kelas di sekolahmu */
  ROSTER_ID: '',                           /* opsional: ID Spreadsheet Roster terpusat (kosong = pakai sheet ini) */
  TOLERANSI_WAKTU_DETIK: 3600,             /* selisih waktu yang masih ditoleransi saat submit */
  PASTEBIN_RAW: 'https://pastebin.com/raw/'
};

/* ============================ alat bantu ============================ */
function lempar(kode, detail){ throw new Error('CBTERR|' + kode + (detail ? '|' + detail : '')); }
function pesanGalat(err){
  const m = String((err && err.message) || err);
  if (m.indexOf('CBTERR|') === 0){
    const bag = m.split('|');
    return { ok: false, error: bag[1], detail: bag.slice(2).join('|') };
  }
  return { ok: false, error: 'GAGAL_SERVER', detail: m };
}
function keluaran(obj){
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
function normTeks(s){ return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
function idSpreadsheet(nilai){
  const v = normTeks(nilai);
  if (!v) return '';
  const m = v.match(/\/spreadsheets\/d\/([A-Za-z0-9_-]+)/);
  return m ? m[1] : v;
}
function r2(n){ return Math.round(n * 100) / 100; }
function setSama(a, b){
  const x = Array.from(new Set(a.map(function(v){ return String(v).toLowerCase(); }))).sort().join(',');
  const y = Array.from(new Set(b.map(function(v){ return String(v).toLowerCase(); }))).sort().join(',');
  return x === y && x.length > 0;
}

/* ---- dekode kunci terenkode (base64 + XOR), murni JS (browser & V8) ---- */
const B64_ALFABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function b64KeBytes(s){
  s = String(s).replace(/[^A-Za-z0-9+/=]/g, '');
  const bytes = [];
  let buf = 0, bit = 0;
  for (let i = 0; i < s.length; i++){
    const idx = B64_ALFABET.indexOf(s.charAt(i));
    if (idx < 0) continue;
    if (s.charAt(i) === '=') break;
    buf = (buf << 6) | idx; bit += 6;
    if (bit >= 8){ bit -= 8; bytes.push((buf >> bit) & 0xFF); }
  }
  return bytes;
}
function bytesKeTeks(bytes){
  let out = '';
  let i = 0;
  while (i < bytes.length){
    const b = bytes[i];
    if (b < 0x80){ out += String.fromCharCode(b); i += 1; }
    else if (b < 0xE0){ out += String.fromCharCode(((b & 0x1F) << 6) | ((bytes[i + 1] || 0) & 0x3F)); i += 2; }
    else if (b < 0xF0){
      out += String.fromCharCode(((b & 0x0F) << 12) | (((bytes[i + 1] || 0) & 0x3F) << 6) | ((bytes[i + 2] || 0) & 0x3F));
      i += 3;
    } else {
      const cp = ((b & 0x07) << 18) | (((bytes[i + 1] || 0) & 0x3F) << 12) | (((bytes[i + 2] || 0) & 0x3F) << 6) | ((bytes[i + 3] || 0) & 0x3F);
      const p = cp - 0x10000;
      out += String.fromCharCode(0xD800 + (p >> 10), 0xDC00 + (p & 0x3FF));
      i += 4;
    }
  }
  return out;
}
function dekodeKunci(nilai, kodeKunci){
  const v = normTeks(nilai);
  if (!/^enc:/i.test(v)) return v;
  const kunci = String(kodeKunci || 'cbt');
  try {
    const bytes = b64KeBytes(v.slice(4).trim());
    const hasil = bytes.map(function(b, i){ return b ^ (kunci.charCodeAt(i % kunci.length) & 0xFF); });
    return bytesKeTeks(hasil).trim();
  } catch (e){ return v; }
}

//<PARSER-BLOK>
/* =====================================================================
   PARSER SOAL
   Membaca format tag [SECTION] [QUESTION] [TYPE] [ANSWER] [SCORE] dst.
   Nomor soal pada file hanya label; urutan internal memakai indeks.
   ===================================================================== */
const TIPE_SOAL = ['PG', 'PGK', 'JODOH', 'BS', 'ISIAN', 'URAIAN'];

function parseSoal(teks){
  const barisArr = String(teks).split(/\r\n|\r|\n/);
  const galat = [];
  const header = {
    mapel: '', judul: '', durasi: 60,
    acakSoal: false, acakOpsi: false,
    tampilNilai: true, pgkMode: 'parsial',
    toleransi: null, kodeKunci: '', sheet: ''
  };
  const sections = [];
  let bagian = null, soal = null, mode = 'header', labelDipakai = false;

  const gal = (no, pesan) => { if (galat.length < 30) galat.push({ baris: no, pesan: pesan }); };
  const mulaiBagian = () => { bagian = { tipe: 'PG', judul: [], soal: [] }; sections.push(bagian); mode = 'bagian'; soal = null; };
  const mulaiSoal = (no) => {
    if (!bagian) mulaiBagian();
    soal = { tipe: bagian.tipe, label: '', baris: no, teks: [], opsi: [], kiri: [], kanan: [], kunci: null, key: null, skor: null, multi: false };
    bagian.soal.push(soal); mode = 'soal'; labelDipakai = false;
  };

  for (let i = 0; i < barisArr.length; i++){
    const b = barisArr[i].trim();
    if (!b) continue;
    const m = b.match(/^\[([A-Za-z]+)\]\s*(.*)$/);

    if (m){
      const tag = m[1].toUpperCase(), val = m[2].trim();
      switch (tag){
        case 'SECTION': mulaiBagian(); break;
        case 'QUESTION': mulaiSoal(i + 1); break;
        case 'TYPE': {
          if (!bagian) mulaiBagian();
          const t = val.toUpperCase();
          if (TIPE_SOAL.indexOf(t) < 0) gal(i + 1, 'Tipe soal tidak dikenal: "' + val + '" (pilihan: ' + TIPE_SOAL.join(', ') + ')');
          bagian.tipe = t;
          if (soal) soal.tipe = t;
          break;
        }
        case 'LEFT': mode = 'kiri'; break;
        case 'RIGHT': mode = 'kanan'; break;
        case 'ANSWER': if (soal) soal.kunci = val; break;
        case 'KEY': if (soal) soal.key = val; break;
        case 'SCORE': {
          if (soal){
            const s = parseFloat(String(val).replace(',', '.'));
            if (isNaN(s)) gal(i + 1, 'Tag [SCORE] bukan angka: "' + val + '"');
            else soal.skor = s;
          }
          break;
        }
        case 'MAPEL': header.mapel = val; break;
        case 'JUDUL': header.judul = val; break;
        case 'DURASI': {
          const d = parseInt(val, 10);
          if (d > 0) header.durasi = d; else gal(i + 1, 'Tag [DURASI] bukan angka menit: "' + val + '"');
          break;
        }
        case 'ACAK': {
          const a = val.toLowerCase();
          const aktif = /soal|opsi|ya/.test(a) && !/tidak/.test(a);
          header.acakSoal = aktif && (/soal/.test(a) || /ya/.test(a));
          header.acakOpsi = aktif && (/opsi/.test(a) || /ya/.test(a));
          break;
        }
        case 'SHOWSCORE': header.tampilNilai = !/^tidak/i.test(val); break;
        case 'PGKMODE': header.pgkMode = /^semua/i.test(val) ? 'semua' : 'parsial'; break;
        case 'TOLERANSI': { const t = parseInt(val, 10); if (!isNaN(t) && t >= 0) header.toleransi = t; break; }
        case 'KODEKUNCI': header.kodeKunci = val; break;
        case 'SHEET': header.sheet = val; break;
        default: break; /* tag tak dikenal diabaikan */
      }
      continue;
    }

    if (mode === 'header') continue; /* teks sebelum [SECTION] diabaikan */
    if (mode === 'bagian'){
      if (/^[A-Za-z]\.$/.test(b)) continue; /* label bagian A. / B. / C. */
      bagian.judul.push(b);
      continue;
    }
    if (mode === 'kiri'){
      const mk = b.match(/^(\d+)[.)]\s*(.+)$/);
      if (mk) soal.kiri.push(mk[2].trim());
      else gal(i + 1, 'Baris [LEFT] harus diawali angka, contoh "1. Kucing"');
      continue;
    }
    if (mode === 'kanan'){
      const mk = b.match(/^([A-Za-z])[.)]\s*(.+)$/);
      if (mk) soal.kanan.push({ huruf: mk[1].toLowerCase(), teks: mk[2].trim() });
      else gal(i + 1, 'Baris [RIGHT] harus diawali huruf, contoh "a. Meong"');
      continue;
    }
    /* mode === 'soal' */
    if (!labelDipakai && /^\d+\.?$/.test(b)){ soal.label = b.replace(/\.$/, ''); labelDipakai = true; continue; }
    const mo = b.match(/^([A-Za-z])[.)]\s*(.+)$/);
    if (mo && (soal.tipe === 'PG' || soal.tipe === 'PGK' || soal.tipe === 'BS')){
      soal.opsi.push({ huruf: mo[1].toLowerCase(), teks: mo[2].trim() });
    } else {
      soal.teks.push(b);
    }
  }

  /* ---------- validasi tiap soal ---------- */
  let g = 0;
  for (const bag of sections){
    for (const s of bag.soal){
      g++;
      if (s.skor == null) s.skor = (s.tipe === 'URAIAN' ? 10 : 1);
      const lokasi = 'Soal ke-' + g + (s.label ? ' (nomor file ' + s.label + ')' : '') + ' baris ' + s.baris;
      const lk = dekodeKunci(s.kunci == null ? '' : s.kunci, header.kodeKunci);
      const hurufDuplikat = (daftar) => {
        const lihat = {};
        for (const o of daftar){
          if (lihat[o.huruf]) return true;
          lihat[o.huruf] = true;
        }
        return false;
      };
      if (s.teks.join('').trim() === '' && s.tipe !== 'BS') gal(s.baris, lokasi + ': teks soal kosong');
      switch (s.tipe){
        case 'PG': {
          if (s.opsi.length < 2) gal(s.baris, lokasi + ': soal PG butuh minimal 2 pilihan (contoh "a. ..." dan "b. ...")');
          else if (hurufDuplikat(s.opsi)) gal(s.baris, lokasi + ': ada huruf pilihan ganda');
          if (!lk) gal(s.baris, lokasi + ': butuh tag [ANSWER] berisi huruf kunci');
          else {
            const k = normTeks(lk).toLowerCase();
            if (s.opsi.length && !s.opsi.some((o) => o.huruf === k)) gal(s.baris, lokasi + ': [ANSWER] "' + k + '" tidak ada di daftar pilihan');
            s.kunci = k;
          }
          break;
        }
        case 'PGK': {
          if (s.opsi.length < 2) gal(s.baris, lokasi + ': soal PGK butuh minimal 2 pilihan');
          else if (hurufDuplikat(s.opsi)) gal(s.baris, lokasi + ': ada huruf pilihan ganda');
          if (!lk) gal(s.baris, lokasi + ': butuh tag [ANSWER], contoh "a,c"');
          else {
            const kunci = lk.split(',').map((x) => normTeks(x).toLowerCase()).filter(Boolean);
            if (!kunci.length) gal(s.baris, lokasi + ': [ANSWER] PGK kosong');
            else if (s.opsi.length && kunci.some((k) => !s.opsi.some((o) => o.huruf === k))) gal(s.baris, lokasi + ': [ANSWER] "' + lk + '" ada huruf yang tidak ada di pilihan');
            s.kunci = kunci;
          }
          break;
        }
        case 'JODOH': {
          if (s.kiri.length < 2) gal(s.baris, lokasi + ': soal JODOH butuh minimal 2 baris [LEFT]');
          if (s.kanan.length < 1) gal(s.baris, lokasi + ': soal JODOH butuh minimal 1 baris [RIGHT]');
          if (!lk) gal(s.baris, lokasi + ': butuh tag [ANSWER], contoh "1-c,2-a,3-b"');
          else {
            const pasangan = {};
            for (const seg of lk.split(',')){
              const p = seg.trim().match(/^(\d+)\s*-\s*([A-Za-z])$/);
              if (!p){ gal(s.baris, lokasi + ': format [ANSWER] jodoh salah di bagian "' + seg.trim() + '" (harus seperti 1-c)'); continue; }
              const no = String(parseInt(p[1], 10));
              const huruf = p[2].toLowerCase();
              if (parseInt(no, 10) < 1 || parseInt(no, 10) > s.kiri.length) gal(s.baris, lokasi + ': pasangan nomor ' + no + ' tidak ada di [LEFT]');
              if (!s.kanan.some((o) => o.huruf === huruf)) gal(s.baris, lokasi + ': pasangan huruf "' + huruf + '" tidak ada di [RIGHT]');
              pasangan[no] = huruf;
            }
            if (s.kiri.length && Object.keys(pasangan).length !== s.kiri.length) gal(s.baris, lokasi + ': jumlah pasangan [ANSWER] (' + Object.keys(pasangan).length + ') harus sama dengan jumlah [LEFT] (' + s.kiri.length + ')');
            s.kunci = pasangan;
          }
          break;
        }
        case 'BS': {
          if (s.opsi.length > 0){
            s.multi = true;
            if (hurufDuplikat(s.opsi)) gal(s.baris, lokasi + ': ada huruf pernyataan ganda');
            if (!lk) gal(s.baris, lokasi + ': butuh tag [ANSWER], contoh "a=B,b=S"');
            else {
              const pasangan = {};
              for (const seg of lk.split(',')){
                const p = seg.trim().match(/^([A-Za-z])\s*=\s*(B|S|BENAR|SALAH)$/i);
                if (!p){ gal(s.baris, lokasi + ': format [ANSWER] benar/salah salah di bagian "' + seg.trim() + '" (harus seperti a=B)'); continue; }
                const huruf = p[1].toLowerCase();
                const nilai = p[2].toUpperCase().charAt(0);
                if (!s.opsi.some((o) => o.huruf === huruf)) gal(s.baris, lokasi + ': pernyataan "' + huruf + '" tidak ada di daftar');
                pasangan[huruf] = nilai;
              }
              if (s.opsi.length && Object.keys(pasangan).length !== s.opsi.length) gal(s.baris, lokasi + ': jumlah kunci (' + Object.keys(pasangan).length + ') harus sama dengan jumlah pernyataan (' + s.opsi.length + ')');
              s.kunci = pasangan;
            }
          } else {
            if (!lk) gal(s.baris, lokasi + ': butuh tag [ANSWER] berisi B (benar) atau S (salah)');
            else {
              const k = lk.toUpperCase();
              if (k.charAt(0) !== 'B' && k.charAt(0) !== 'S') gal(s.baris, lokasi + ': [ANSWER] benar/salah harus B atau S');
              s.kunci = k.charAt(0);
            }
          }
          break;
        }
        case 'ISIAN': {
          if (!lk) gal(s.baris, lokasi + ': butuh tag [ANSWER], contoh "Jakarta | DKI Jakarta"');
          else {
            const alt = lk.split('|').map((x) => normTeks(x)).filter(Boolean);
            if (!alt.length) gal(s.baris, lokasi + ': [ANSWER] isian kosong');
            s.kunci = alt;
          }
          break;
        }
        case 'URAIAN': {
          s.kunci = s.key ? normTeks(s.key) : '';
          break;
        }
        default: break;
      }
    }
  }

  const adaSoal = sections.some((b) => b.soal.length > 0);
  if (!adaSoal) galat.push({ baris: 0, pesan: 'File tidak berisi soal. Pastikan ada tag [QUESTION].' });

  let maksAuto = 0, maksUraian = 0;
  for (const bag of sections){
    for (const s of bag.soal){
      if (s.tipe === 'URAIAN') maksUraian += s.skor;
      else maksAuto += s.skor;
    }
  }

  return { ok: galat.length === 0 && adaSoal, galat: galat, header: header, sections: sections, maksAuto: maksAuto, maksUraian: maksUraian };
}

/* ---- pengacak deterministik (urutan sama bila reload, beda antar siswa) ---- */
function hashTeks(s){
  let h = 2166136261;
  for (let i = 0; i < s.length; i++){ h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function buatAcak(seed){
  let a = seed >>> 0;
  return function(){
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function acakArr(arr, rnd){
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--){
    const j = Math.floor(rnd() * (i + 1));
    const tmp = a[i]; a[i] = a[j]; a[j] = tmp;
  }
  return a;
}

/* Menyusun model tampilan siswa: urutan soal/opsi (jika [ACAK]) dipetakan
   ke indeks asli, sehingga jawaban tetap direkam dengan huruf/posisi asli. */
function susunUjian(hasil, username, kode){
  const rnd = buatAcak(hashTeks(normTeks(username) + '|' + normTeks(kode) + '|' + hasil.header.judul));
  const flat = [];
  hasil.sections.forEach((bag, idxBag) => {
    bag.soal.forEach((s) => flat.push({ bag: bag, idxBag: idxBag, s: s }));
  });
  const urutan = hasil.header.acakSoal ? acakArr(flat.map((_, i) => i), rnd) : flat.map((_, i) => i);
  const hurufTampil = (i) => 'abcdefghijklmnopqrstuvwxyz'.charAt(i) || String(i + 1);
  const daftar = urutan.map((idxAsli) => {
    const { bag, idxBag, s } = flat[idxAsli];
    /* Opsi diacak tetap ditampilkan dengan huruf berurutan a,b,c,...
       jawaban direkam memakai huruf asli (o.asli) agar penilaian tetap benar. */
    let opsiTampil = s.opsi;
    let kananTampil = s.kanan;
    if (hasil.header.acakOpsi){
      if (s.tipe === 'PG' || s.tipe === 'PGK') opsiTampil = acakArr(s.opsi, rnd);
      else if (s.tipe === 'JODOH') kananTampil = acakArr(s.kanan, rnd);
    }
    opsiTampil = opsiTampil.map((o, i) => ({ huruf: hurufTampil(i), asli: o.huruf, teks: o.teks }));
    kananTampil = kananTampil.map((o, i) => ({ huruf: hurufTampil(i), asli: o.huruf, teks: o.teks }));
    return {
      g: idxAsli + 1,
      tipe: s.tipe,
      multi: s.multi,
      teks: s.teks.join('\n').trim(),
      instruksi: bag.judul.join(' '),
      idxBag: idxBag,
      skor: s.skor,
      opsi: opsiTampil,
      kiri: s.kiri.slice(),
      kanan: kananTampil,
      kunci: s.kunci
    };
  });
  return { header: hasil.header, daftar: daftar, maksAuto: hasil.maksAuto, maksUraian: hasil.maksUraian };
}

/* Daftar datar soal sesuai urutan file (dipakai penilaian; g = nomor internal) */
function flatenSoal(hasil){
  const daftar = [];
  let g = 0;
  for (const bag of hasil.sections){
    for (const s of bag.soal){
      g++;
      daftar.push({
        g: g, tipe: s.tipe, multi: s.multi,
        teks: s.teks.join('\n').trim(),
        instruksi: bag.judul.join(' '),
        skor: s.skor, opsi: s.opsi, kiri: s.kiri, kanan: s.kanan, kunci: s.kunci
      });
    }
  }
  return daftar;
}
//</PARSER-BLOK>

//<PENILAI-BLOK>
/* =====================================================================
   PENILAIAN OTOMATIS (logika sama dipakai Apps Script dan mode demo)
   ===================================================================== */
function angkaDari(s){
  const t = String(s).trim().replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
  return parseFloat(t);
}
function normJwb(s){
  return normTeks(s).toLowerCase().replace(/[.,;:!?"'…]+$/, '').trim();
}
function cekIsian(alternatif, jaw){
  const j = normJwb(jaw);
  if (!j) return false;
  const ja = angkaDari(j);
  for (const k of alternatif){
    const tol = String(k).match(/^(.*?)\s*±\s*(-?\d+(?:[.,]\d+)?)$/);
    if (tol){
      const kt = angkaDari(tol[1]);
      const jt = angkaDari(j);
      if (kt != null && jt != null){
        const t = parseFloat(String(tol[2]).replace(',', '.'));
        if (Math.abs(jt - kt) <= t + 1e-9) return true;
        continue;
      }
    }
    if (normJwb(k) === j) return true;
    const ka = angkaDari(k);
    if (ka != null && ja != null && Math.abs(ka - ja) < 1e-9) return true;
  }
  return false;
}
function nilaiSatuan(item, jaw, pgkMode){
  const skor = item.skor;
  switch (item.tipe){
    case 'PG': {
      if (jaw == null || jaw === '') return 0;
      return normTeks(jaw).toLowerCase() === String(item.kunci).toLowerCase() ? skor : 0;
    }
    case 'PGK': {
      const pilih = Array.isArray(jaw) ? jaw.map((x) => String(x).toLowerCase()) : [];
      if (!pilih.length) return 0;
      const kunci = item.kunci;
      if (pgkMode === 'semua') return setSama(pilih, kunci) ? skor : 0;
      const per = skor / kunci.length;
      let n = 0;
      Array.from(new Set(pilih)).forEach((p) => { n += kunci.indexOf(p) >= 0 ? per : -per; });
      return r2(Math.max(0, Math.min(skor, n)));
    }
    case 'JODOH': {
      const j = jaw && typeof jaw === 'object' && !Array.isArray(jaw) ? jaw : {};
      const per = skor / item.kiri.length;
      let benar = 0;
      for (let i = 0; i < item.kiri.length; i++){
        const kunciHuruf = item.kunci[String(i + 1)];
        const pilih = j[String(i + 1)];
        if (pilih != null && normTeks(pilih).toLowerCase() === String(kunciHuruf).toLowerCase()) benar++;
      }
      return r2(per * benar);
    }
    case 'BS': {
      if (item.multi){
        const j = jaw && typeof jaw === 'object' && !Array.isArray(jaw) ? jaw : {};
        const per = skor / Object.keys(item.kunci).length;
        let benar = 0;
        Object.keys(item.kunci).forEach((k) => {
          if (normTeks(j[k] || '').toUpperCase().charAt(0) === item.kunci[k].charAt(0)) benar++;
        });
        return r2(per * benar);
      }
      if (jaw == null || jaw === '') return 0;
      return normTeks(jaw).toUpperCase().charAt(0) === String(item.kunci).toUpperCase().charAt(0) ? skor : 0;
    }
    case 'ISIAN': return cekIsian(item.kunci, jaw == null ? '' : jaw) ? skor : 0;
    case 'URAIAN': return null; /* dinilai guru manual */
    default: return 0;
  }
}
function terjawabIt(it, jaw){
  const j = jaw[String(it.g)];
  if (j == null) return false;
  if (Array.isArray(j)) return j.length > 0;
  if (typeof j === 'object') return Object.keys(j).length > 0;
  return String(j).trim() !== '';
}
function hitungNilai(daftar, jawaban, pgkMode){
  let nilai = 0, maks = 0, maksUraian = 0, adaUraian = false;
  const perSoal = [];
  const jaw = jawaban || {};
  for (const item of daftar){
    if (item.tipe === 'URAIAN'){ maksUraian += item.skor; adaUraian = true; perSoal.push({ g: item.g, nilai: null }); continue; }
    maks += item.skor;
    const n = nilaiSatuan(item, jaw[String(item.g)], pgkMode);
    nilai += n;
    perSoal.push({ g: item.g, nilai: n });
  }
  return { nilai: r2(nilai), maks: maks, maksUraian: maksUraian, adaUraian: adaUraian, perSoal: perSoal };
}
//</PENILAI-BLOK>

/* ============================ Roster ============================ */
function sheetRoster(ssTarget){
  let ss = KONFIG.ROSTER_ID ? SpreadsheetApp.openById(KONFIG.ROSTER_ID)
    : (ssTarget || SpreadsheetApp.getActive());
  let sh = ss.getSheetByName('Roster');
  /* Jika [SHEET] menunjuk Spreadsheet lain yang tidak punya Roster, pakai Roster sheet aktif. */
  if (!sh && ssTarget && !KONFIG.ROSTER_ID){
    ss = SpreadsheetApp.getActive();
    sh = ss.getSheetByName('Roster');
  }
  if (!sh){
    if (KONFIG.ROSTER_ID) lempar('ROSTER_TIDAK_ADA');
    sh = ss.insertSheet('Roster');
    isiHeaderRoster(sh);
  }
  return sh;
}
function isiHeaderRoster(sh){
  if (sh.getLastRow() > 0) return;
  sh.getRange(1, 1, 1, 5).setValues([['username', 'nama', 'kelas', 'rombel', 'absen']])
    .setFontWeight('bold').setBackground('#E7F4F1');
  sh.setFrozenRows(1);
  sh.setColumnWidth(2, 220);
}
function cariRoster(username, ssTarget){
  const sh = sheetRoster(ssTarget);
  const data = sh.getDataRange().getValues();
  for (let i = 1; i < data.length; i++){
    if (normTeks(data[i][0]) === username){
      return { nama: normTeks(data[i][1]) || username, kelas: normTeks(data[i][2]), rombel: normTeks(data[i][3]) };
    }
  }
  lempar('USERNAME_TIDAK_TERDAFTAR');
}

/* ============================ file soal ============================ */
function ambilSoal(kode){
  const cache = CacheService.getScriptCache();
  const kunci = 'soal_' + kode;
  let teks = cache.get(kunci);
  if (!teks){
    let res;
    try {
      res = UrlFetchApp.fetch(KONFIG.PASTEBIN_RAW + encodeURIComponent(kode), { muteHttpExceptions: true, followRedirects: true });
    } catch (e){ lempar('KODE_TIDAK_DITEMUKAN', String(e)); }
    if (res.getResponseCode() !== 200) lempar('KODE_TIDAK_DITEMUKAN', 'HTTP ' + res.getResponseCode());
    teks = res.getContentText();
    if (!teks || !/\[(SECTION|QUESTION|MAPEL)\]/.test(teks)) lempar('KODE_TIDAK_DITEMUKAN');
    try { cache.put(kunci, teks, 300); } catch (e2){ /* cache penuh: abaikan */ }
  }
  return teks;
}

/* ============================ tab hasil ============================ */
function namaAmanTab(nama){ return String(nama).replace(/[\/\\?*\[\]:]/g, '-').slice(0, 100) || 'Hasil'; }

function isiHeaderHasil(sh){
  if (sh.getLastRow() > 0) return;
  sh.getRange(1, 1, 1, 10).setValues([[
    'waktu kirim', 'username', 'nama', 'kode ujian', 'judul',
    'nilai otomatis', 'nilai uraian', 'total', 'durasi (menit)', 'jawaban (JSON)'
  ]]).setFontWeight('bold').setBackground('#E7F4F1');
  sh.setFrozenRows(1);
  sh.setColumnWidth(10, 420);
}

function tabHasil(ss, mapel, username){
  let nama = 'Hasil';
  if (KONFIG.MODE_TAB === 'mapel') nama = 'Hasil_' + namaAmanTab(mapel || 'Umum');
  else if (KONFIG.MODE_TAB === 'kelas') nama = username.charAt(0) + '.' + username.charAt(1);
  let sh = ss.getSheetByName(nama);
  if (!sh){ sh = ss.insertSheet(nama); isiHeaderHasil(sh); }
  return sh;
}

function sudahMengirim(sh, username, kode){
  const data = sh.getDataRange().getValues();
  for (let i = 1; i < data.length; i++){
    if (normTeks(data[i][1]) === username && normTeks(data[i][3]) === kode) return true;
  }
  return false;
}

/* ============================ doPost ============================ */
function doPost(e){
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const body = JSON.parse(e.postData.contents);
    return keluaran(balas(body));
  } catch (err){
    return keluaran(pesanGalat(err));
  } finally {
    try { lock.releaseLock(); } catch (e2){ /* abaikan */ }
  }
}

function balas(body){
  if (!body || typeof body !== 'object') lempar('DATA_TIDAK_SAH');
  const username = normTeks(body.username);
  const mapel = normTeks(body.mapel);
  const kode = normTeks(body.kode);
  if (!/^\d{4}$/.test(username)) lempar('USERNAME_TIDAK_VALID');
  if (!kode) lempar('KODE_TIDAK_ADA');
  if (!body.jawaban || typeof body.jawaban !== 'object') lempar('DATA_TIDAK_SAH', 'jawaban');

  const teks = ambilSoal(kode);                              /* 1. ambil file soal */
  const hasil = parseSoal(teks);
  if (!hasil.ok || !hasil.sections.some(function(b){ return b.soal.length > 0; })){
    lempar('FORMAT_SOAL_RUSAK', JSON.stringify(hasil.galat.slice(0, 5)));
  }
  if (hasil.header.mapel && mapel && normTeks(hasil.header.mapel).toLowerCase() !== mapel.toLowerCase()){
    lempar('MAPEL_TIDAK_COCOK', hasil.header.mapel);         /* 2. mapel cocok? */
  }

  /* 3. Spreadsheet pengumpul: [SHEET] berisi ID/URL Spreadsheet; kosong = sheet aktif. */
  let ss;
  if (hasil.header.sheet){
    const id = idSpreadsheet(hasil.header.sheet);
    if (!id) lempar('SHEET_TIDAK_DITEMUKAN');
    try { ss = SpreadsheetApp.openById(id); }
    catch (e){ lempar('SHEET_TIDAK_DITEMUKAN'); }
  } else {
    ss = SpreadsheetApp.getActive();
  }

  const roster = cariRoster(username, ss);                   /* 4. ada di Roster? */
  const tab = tabHasil(ss, mapel, username);
  if (sudahMengirim(tab, username, kode)) lempar('SUDAH_MENGIRIM'); /* 4. belum pernah submit? */

  const mulai = new Date(body.mulai);                        /* 5. batas waktu */
  if (isNaN(mulai.getTime())) lempar('WAKTU_TIDAK_SAH');
  const toleransi = hasil.header.toleransi != null ? hasil.header.toleransi : KONFIG.TOLERANSI_WAKTU_DETIK;
  const detik = (Date.now() - mulai.getTime()) / 1000;
  if (detik > hasil.header.durasi * 60 + toleransi) lempar('WAKTU_TERLAMPAUI');

  const daftar = flatenSoal(hasil);
  const h = hitungNilai(daftar, body.jawaban, hasil.header.pgkMode);
  const durasiPakai = Math.max(0, Math.round(detik / 60 * 10) / 10);

  tab.appendRow([
    new Date(), username, roster.nama, kode, hasil.header.judul || '',
    h.nilai, '', '', durasiPakai, JSON.stringify(body.jawaban)
  ]);
  const no = tab.getLastRow();
  tab.getRange(no, 8).setFormula('=F' + no + '+G' + no);     /* total = otomatis + uraian */

  return {
    ok: true, nilai: h.nilai, maks: h.maks, maksUraian: h.maksUraian,
    tampilNilai: hasil.header.tampilNilai, nama: roster.nama
  };
}

/* ============================ doGet ============================ */
function doGet(e){
  const p = (e && e.parameter) || {};
  const aksi = String(p.action || 'ping').toLowerCase();
  try {
    if (aksi === 'ping'){
      return keluaran({ ok: true, app: 'CBT SD', versi: '1.0.0', waktu: new Date().toISOString() });
    }
    if (aksi === 'nama'){
      const r = cariRoster(normTeks(p.username));
      return keluaran({ ok: true, nama: r.nama, kelas: r.kelas, rombel: r.rombel });
    }
    if (aksi === 'soal'){
      const kode = normTeks(p.kode);
      if (!kode) lempar('KODE_TIDAK_ADA');
      return keluaran({ ok: true, teks: ambilSoal(kode) });
    }
    return keluaran({ ok: false, error: 'AKSI_TIDAK_DIKENAL' });
  } catch (err){
    return keluaran(pesanGalat(err));
  }
}

/* ============================ setup sekali jalan ============================ */
/** Jalankan manual dari editor Apps Script (pilih fungsi > Run). */
function setupSpreadsheet(){
  const ss = SpreadsheetApp.getActive();

  /* Roster */
  let roster = ss.getSheetByName('Roster');
  if (!roster) roster = ss.insertSheet('Roster');
  isiHeaderRoster(roster);

  /* Tab hasil sesuai MODE_TAB */
  let daftar = ['Hasil'];
  if (KONFIG.MODE_TAB === 'kelas') daftar = KONFIG.DAFTAR_KELAS.slice();
  else if (KONFIG.MODE_TAB === 'mapel') daftar = ['Hasil_Umum'];
  daftar.forEach(function(k){
    let sh = ss.getSheetByName(k);
    if (!sh){ sh = ss.insertSheet(k); }
    isiHeaderHasil(sh);
  });

  /* Rekap rata-rata per tab */
  let rekap = ss.getSheetByName('Rekap');
  if (!rekap) rekap = ss.insertSheet('Rekap');
  rekap.getRange(1, 1, 1, 5).setValues([['Tab Kelas', 'Jumlah Nilai', 'Rata-rata Total', 'Tertinggi', 'Terendah']])
    .setFontWeight('bold').setBackground('#E7F4F1');
  rekap.setFrozenRows(1);
  daftar.forEach(function(k, i){
    const r = i + 2;
    rekap.getRange(r, 1).setValue(k);
    rekap.getRange(r, 2).setFormula("=COUNT('" + k + "'!H2:H)");
    rekap.getRange(r, 3).setFormula("=IFERROR(ROUND(AVERAGE('" + k + "'!H2:H),1),\"-\")");
    rekap.getRange(r, 4).setFormula("=IFERROR(MAX('" + k + "'!H2:H),\"-\")");
    rekap.getRange(r, 5).setFormula("=IFERROR(MIN('" + k + "'!H2:H),\"-\")");
  });

  SpreadsheetApp.getActive().toast('Setup selesai. Isi tab Roster dengan daftar siswa.', 'CBT SD', 10);
}
