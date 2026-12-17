/**
 * Proxy serverless (Vercel Function) untuk mengambil teks dari Pastebin.
 *
 * Browser diblokir CORS saat memuat https://pastebin.com/raw/... secara langsung.
 * Fungsi ini mengambilnya dari sisi server lalu mengirim ulang dengan header CORS.
 * Hanya menerima URL raw Pastebin (bukan open proxy).
 *
 * Contoh:
 *   GET /api/proxy?kode=esRqNA5A
 *   GET /api/proxy?url=https://pastebin.com/raw/esRqNA5A
 */

const PASTEBIN_RAW = 'https://pastebin.com/raw/';
const KODE_RE = /^[A-Za-z0-9_-]{1,64}$/;
const TIMEOUT_MS = 12000;
const MAX_BYTES = 2 * 1024 * 1024;

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function kirimJson(res, status, obj, cacheControl) {
  setCors(res);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', cacheControl || 'no-store');
  res.end(JSON.stringify(obj));
}

function ambilKode(req) {
  let url;
  try {
    url = new URL(req.url, 'https://proxy.local');
  } catch (e) {
    return { galat: 'URL permintaan tidak sah' };
  }
  const kode = url.searchParams.get('kode');
  if (kode) {
    if (!KODE_RE.test(kode)) return { galat: 'Format kode Pastebin tidak sah' };
    return { kode: kode };
  }
  const urlParam = url.searchParams.get('url');
  if (urlParam) {
    let u;
    try {
      u = new URL(urlParam);
    } catch (e) {
      return { galat: 'Parameter url tidak sah' };
    }
    const cocok = u.protocol === 'https:' &&
      u.hostname === 'pastebin.com' &&
      /^\/raw\/([A-Za-z0-9_-]{1,64})\/?$/.test(u.pathname);
    if (!cocok) return { galat: 'Hanya URL https://pastebin.com/raw/<kode> yang diizinkan' };
    return { kode: u.pathname.match(/^\/raw\/([^/]+)/)[1] };
  }
  return { galat: 'Sertakan parameter kode atau url' };
}

module.exports = async function handler(req, res) {
  setCors(res);

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.setHeader('Access-Control-Max-Age', '86400');
    res.end();
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD, OPTIONS');
    kirimJson(res, 405, { ok: false, error: 'METODE_TIDAK_DIDUKUNG' });
    return;
  }

  const target = ambilKode(req);
  if (target.galat) {
    kirimJson(res, 400, { ok: false, error: 'PERMINTAAN_TIDAK_SAH', detail: target.galat });
    return;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let upstream;
  try {
    upstream = await fetch(PASTEBIN_RAW + encodeURIComponent(target.kode), {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'User-Agent': 'CBT-SD-Proxy/1.0' }
    });
  } catch (e) {
    clearTimeout(timer);
    kirimJson(res, 502, { ok: false, error: 'GAGAL_MENGAMBIL_PASTEBIN' });
    return;
  }
  clearTimeout(timer);

  if (upstream.status === 404) {
    kirimJson(res, 404, { ok: false, error: 'KODE_TIDAK_DITEMUKAN' });
    return;
  }
  if (!upstream.ok) {
    kirimJson(res, 502, { ok: false, error: 'GAGAL_MENGAMBIL_PASTEBIN', status: upstream.status });
    return;
  }

  let teks;
  try {
    teks = await upstream.text();
  } catch (e) {
    kirimJson(res, 502, { ok: false, error: 'GAGAL_MEMBACA_PASTEBIN' });
    return;
  }
  if (Buffer.byteLength(teks, 'utf8') > MAX_BYTES) {
    kirimJson(res, 413, { ok: false, error: 'PASTEBIN_TERLALU_BESAR' });
    return;
  }
  if (!teks.trim()) {
    kirimJson(res, 404, { ok: false, error: 'KODE_TIDAK_DITEMUKAN' });
    return;
  }

  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(req.method === 'HEAD' ? undefined : teks);
};
