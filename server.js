/**
 * Server della serata giochi.
 *
 * Fa due cose sole:
 *  1. serve i file statici di public/ e data/
 *  2. espone /api/yt/search, che esiste solo perche' il browser non puo'
 *     interrogare youtube.com da un'altra origine (CORS).
 *
 * Zero dipendenze: niente npm install, si avvia con `node server.js`.
 */

const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { existsSync, readFileSync } = require('node:fs');

const PORT = Number(process.env.PORT) || 3000;
const ROOT = __dirname;

// --- .env minimale (solo per YT_API_KEY, che e' opzionale) -----------------

function caricaEnv() {
  const file = path.join(ROOT, '.env');
  if (!existsSync(file)) return;
  for (const riga of readFileSync(file, 'utf8').split('\n')) {
    const m = riga.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
}
caricaEnv();

// --- File statici ---------------------------------------------------------

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

async function serviStatico(req, res, urlPath) {
  // Un solo punto di ingresso per i file: qualsiasi cosa fuori da ROOT viene
  // rifiutata, cosi' un ../../ nella URL non puo' leggere il resto del disco.
  const relativo = decodeURIComponent(urlPath).replace(/^\/+/, '');
  let assoluto = path.resolve(ROOT, relativo === '' ? 'public/index.html' : relativo);

  // Le URL "pulite" (/karaoke) e la root puntano dentro public/.
  if (!existsSync(assoluto) && !relativo.startsWith('data/')) {
    const dentroPublic = path.resolve(ROOT, 'public', relativo);
    if (existsSync(dentroPublic)) assoluto = dentroPublic;
    else if (existsSync(dentroPublic + '.html')) assoluto = dentroPublic + '.html';
  }

  const dentroRoot =
    assoluto === ROOT || assoluto.startsWith(ROOT + path.sep);
  if (!dentroRoot) {
    res.writeHead(403).end('Accesso negato');
    return;
  }

  try {
    const info = await fs.stat(assoluto);
    if (info.isDirectory()) assoluto = path.join(assoluto, 'index.html');
    const contenuto = await fs.readFile(assoluto);
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(assoluto).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(contenuto);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404 — non trovato');
  }
}

// --- Ricerca YouTube ------------------------------------------------------

const cache = new Map(); // query -> { scadenza, risultati }
const TTL_CACHE = 30 * 60 * 1000;

function durataDaISO(iso) {
  // PT4M13S -> "4:13"
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso || '');
  if (!m) return '';
  const [h, min, s] = [Number(m[1] || 0), Number(m[2] || 0), Number(m[3] || 0)];
  const mm = h ? String(min).padStart(2, '0') : String(min);
  return (h ? `${h}:` : '') + `${mm}:${String(s).padStart(2, '0')}`;
}

/** Strada 1: API ufficiale. Piu' affidabile, ma serve una chiave. */
async function cercaConApi(q, chiave) {
  const ricerca = new URL('https://www.googleapis.com/youtube/v3/search');
  ricerca.searchParams.set('part', 'snippet');
  ricerca.searchParams.set('type', 'video');
  // Filtra a monte i video non incorporabili: sono la causa numero uno
  // di uno schermo nero a meta' serata.
  ricerca.searchParams.set('videoEmbeddable', 'true');
  ricerca.searchParams.set('maxResults', '12');
  ricerca.searchParams.set('q', q);
  ricerca.searchParams.set('key', chiave);

  const r = await fetch(ricerca);
  if (!r.ok) throw new Error(`YouTube API ha risposto ${r.status}`);
  const dati = await r.json();
  const items = dati.items || [];
  if (!items.length) return [];

  // Seconda chiamata solo per le durate (search non le restituisce).
  const durate = new Map();
  try {
    const ids = items.map((i) => i.id.videoId).join(',');
    const dettagli = new URL('https://www.googleapis.com/youtube/v3/videos');
    dettagli.searchParams.set('part', 'contentDetails');
    dettagli.searchParams.set('id', ids);
    dettagli.searchParams.set('key', chiave);
    const rd = await fetch(dettagli);
    if (rd.ok) {
      for (const v of (await rd.json()).items || []) {
        durate.set(v.id, durataDaISO(v.contentDetails?.duration));
      }
    }
  } catch {
    /* le durate sono un di piu': se falliscono si tira dritto */
  }

  return items.map((i) => ({
    id: i.id.videoId,
    titolo: i.snippet.title,
    canale: i.snippet.channelTitle,
    durata: durate.get(i.id.videoId) || '',
    thumb: i.snippet.thumbnails?.medium?.url || '',
  }));
}

/** Estrae il blob JSON di ytInitialData dall'HTML della pagina risultati. */
function estraiYtInitialData(html) {
  const inizio = html.indexOf('ytInitialData');
  if (inizio === -1) return null;
  const apertura = html.indexOf('{', inizio);
  if (apertura === -1) return null;

  // Scansione bilanciata delle graffe: le regex sbagliano sui JSON annidati
  // e qui dentro ci sono titoli pieni di parentesi e virgolette.
  let profondita = 0;
  let inStringa = false;
  let escape = false;
  for (let i = apertura; i < html.length; i++) {
    const c = html[i];
    if (inStringa) {
      if (escape) escape = false;
      else if (c === '\\') escape = true;
      else if (c === '"') inStringa = false;
      continue;
    }
    if (c === '"') inStringa = true;
    else if (c === '{') profondita++;
    else if (c === '}') {
      profondita--;
      if (profondita === 0) {
        try {
          return JSON.parse(html.slice(apertura, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

/** Strada 2 (predefinita): nessuna chiave, si legge la pagina dei risultati. */
async function cercaSenzaChiave(q) {
  const url =
    'https://www.youtube.com/results?search_query=' +
    encodeURIComponent(q) +
    '&sp=EgIQAQ%3D%3D'; // filtro "solo video"

  const r = await fetch(url, {
    headers: {
      // Senza uno User-Agent da browser YouTube serve una pagina diversa.
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
        '(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      'Accept-Language': 'it-IT,it;q=0.9',
    },
  });
  if (!r.ok) throw new Error(`YouTube ha risposto ${r.status}`);

  const dati = estraiYtInitialData(await r.text());
  if (!dati) throw new Error('struttura della pagina YouTube non riconosciuta');

  const sezioni =
    dati?.contents?.twoColumnSearchResultsRenderer?.primaryContents
      ?.sectionListRenderer?.contents || [];

  const risultati = [];
  for (const sezione of sezioni) {
    for (const voce of sezione?.itemSectionRenderer?.contents || []) {
      const v = voce.videoRenderer;
      if (!v?.videoId) continue;
      risultati.push({
        id: v.videoId,
        titolo: v.title?.runs?.[0]?.text || v.title?.simpleText || '(senza titolo)',
        canale:
          v.ownerText?.runs?.[0]?.text ||
          v.longBylineText?.runs?.[0]?.text ||
          '',
        durata: v.lengthText?.simpleText || '',
        thumb: v.thumbnail?.thumbnails?.[0]?.url || '',
      });
      if (risultati.length >= 12) return risultati;
    }
  }
  return risultati;
}

async function gestisciRicerca(req, res, url) {
  const q = (url.searchParams.get('q') || '').trim();
  if (!q) {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ errore: 'parametro q mancante' }));
    return;
  }

  const inCache = cache.get(q);
  if (inCache && inCache.scadenza > Date.now()) {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ risultati: inCache.risultati, fonte: 'cache' }));
    return;
  }

  const chiave = process.env.YT_API_KEY;
  try {
    let risultati;
    let fonte;
    if (chiave) {
      try {
        risultati = await cercaConApi(q, chiave);
        fonte = 'api';
      } catch (e) {
        // Quota finita o chiave sbagliata: si ripiega invece di fermarsi.
        console.warn('[ricerca] API fallita, ripiego sullo scraping:', e.message);
        risultati = await cercaSenzaChiave(q);
        fonte = 'scraping (ripiego)';
      }
    } else {
      risultati = await cercaSenzaChiave(q);
      fonte = 'scraping';
    }

    cache.set(q, { scadenza: Date.now() + TTL_CACHE, risultati });
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ risultati, fonte }));
  } catch (e) {
    console.error('[ricerca] fallita:', e.message);
    res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(
      JSON.stringify({
        errore: e.message,
        suggerimento:
          'La ricerca automatica non ha funzionato. Puoi sempre incollare direttamente un link YouTube.',
      })
    );
  }
}

// --- Avvio ----------------------------------------------------------------

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  if (url.pathname === '/api/yt/search') {
    await gestisciRicerca(req, res, url);
    return;
  }
  if (url.pathname === '/api/stato') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, ricerca: process.env.YT_API_KEY ? 'api' : 'scraping' }));
    return;
  }

  await serviStatico(req, res, url.pathname);
});

server.listen(PORT, () => {
  console.log(`
  ╔══════════════════════════════════════════════════╗
  ║   SERATA GIOCHI — pronto                         ║
  ╠══════════════════════════════════════════════════╣
  ║   Apri:    http://localhost:${String(PORT).padEnd(21)}║
  ║   Ricerca: ${(process.env.YT_API_KEY ? 'API YouTube (chiave trovata)' : 'senza chiave (scraping)').padEnd(38)}║
  ╚══════════════════════════════════════════════════╝
`);
});
