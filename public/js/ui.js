/** Utilita' comuni: DOM, toast, modali e suoni generati al volo. */

export const $ = (sel, radice = document) => radice.querySelector(sel);
export const $$ = (sel, radice = document) => [...radice.querySelectorAll(sel)];

/** Crea un elemento: el('button.primario', { onclick }, 'Testo') */
export function el(descrizione, attributi = {}, ...figli) {
  const [tag, ...classi] = descrizione.split('.');
  const nodo = document.createElement(tag || 'div');
  if (classi.length) nodo.className = classi.join(' ');

  for (const [k, v] of Object.entries(attributi)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') {
      nodo.addEventListener(k.slice(2).toLowerCase(), v);
    } else if (k === 'class') {
      nodo.className += ' ' + v;
    } else if (k === 'html') {
      nodo.innerHTML = v;
    } else if (k in nodo && k !== 'list') {
      nodo[k] = v;
    } else {
      nodo.setAttribute(k, v);
    }
  }

  for (const f of figli.flat()) {
    if (f === null || f === undefined || f === false) continue;
    nodo.append(f.nodeType ? f : document.createTextNode(String(f)));
  }
  return nodo;
}

// --- Toast -----------------------------------------------------------

function areaToast() {
  let area = document.getElementById('toast-area');
  if (!area) {
    area = el('div', { id: 'toast-area' });
    document.body.append(area);
  }
  return area;
}

export function toast(messaggio, tipo = '', durata = 3000) {
  const t = el('div.toast' + (tipo ? '.' + tipo : ''), {}, messaggio);
  areaToast().append(t);
  setTimeout(() => {
    t.style.transition = 'opacity .3s, transform .3s';
    t.style.opacity = '0';
    t.style.transform = 'translateY(10px)';
    setTimeout(() => t.remove(), 320);
  }, durata);
}

// --- Modale ----------------------------------------------------------

/** Apre una modale. `contenuto(chiudi)` deve tornare un nodo. */
export function modale(contenuto, { chiudibile = true } = {}) {
  const velo = el('div.velo');
  const chiudi = () => {
    velo.remove();
    document.removeEventListener('keydown', suEsc);
  };
  const suEsc = (e) => {
    if (e.key === 'Escape' && chiudibile) chiudi();
  };

  const box = el('div.modale');
  box.append(contenuto(chiudi));
  velo.append(box);
  velo.addEventListener('click', (e) => {
    if (e.target === velo && chiudibile) chiudi();
  });
  document.addEventListener('keydown', suEsc);
  document.body.append(velo);
  return chiudi;
}

export function conferma(messaggio, testoOk = 'Conferma') {
  return new Promise((risolvi) => {
    modale((chiudi) =>
      el(
        'div',
        {},
        el('h2', { style: 'font-size:1.3rem;margin-bottom:16px' }, messaggio),
        el(
          'div',
          { style: 'display:flex;gap:10px;justify-content:flex-end;margin-top:22px' },
          el('button.fantasma', { onclick: () => { chiudi(); risolvi(false); } }, 'Annulla'),
          el('button.primario', { onclick: () => { chiudi(); risolvi(true); } }, testoOk)
        )
      )
    );
  });
}

// --- Suoni -----------------------------------------------------------
// Generati con WebAudio: nessun file audio da procurare e passano bene
// nella condivisione schermo di Discord.

let ctx = null;

function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

/** Sblocca l'audio al primo gesto dell'utente (richiesto dai browser). */
export function sbloccaAudio() {
  audio();
}

function nota(freq, inizio, durata, volume = 0.18, forma = 'sine') {
  const c = audio();
  if (!c) return;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = forma;
  osc.frequency.setValueAtTime(freq, c.currentTime + inizio);
  gain.gain.setValueAtTime(0, c.currentTime + inizio);
  gain.gain.linearRampToValueAtTime(volume, c.currentTime + inizio + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + inizio + durata);
  osc.connect(gain).connect(c.destination);
  osc.start(c.currentTime + inizio);
  osc.stop(c.currentTime + inizio + durata + 0.02);
}

export const suoni = {
  clic: () => nota(880, 0, 0.05, 0.06, 'square'),
  tic: () => nota(1500, 0, 0.03, 0.05, 'square'),

  giusto() {
    nota(660, 0, 0.12, 0.16);
    nota(880, 0.09, 0.18, 0.16);
    nota(1320, 0.19, 0.26, 0.13);
  },

  sbagliato() {
    nota(200, 0, 0.22, 0.16, 'sawtooth');
    nota(150, 0.13, 0.3, 0.14, 'sawtooth');
  },

  bancarotta() {
    for (let i = 0; i < 7; i++) nota(420 - i * 45, i * 0.075, 0.2, 0.16, 'sawtooth');
  },

  vittoria() {
    [523, 659, 784, 1047, 1319].forEach((f, i) => nota(f, i * 0.1, 0.4, 0.16));
  },

  passa() {
    nota(400, 0, 0.14, 0.12, 'triangle');
    nota(300, 0.12, 0.2, 0.12, 'triangle');
  },
};

// --- Formattazione ---------------------------------------------------

export function euro(n) {
  return new Intl.NumberFormat('it-IT').format(Math.round(n)) + ' €';
}

/** Colore stabile per giocatore: derivato dal nome, cosi' ognuno tiene il suo. */
const COLORI = [
  '#ff2d6f', '#ffc94a', '#a45cff', '#35d07f',
  '#4db8ff', '#ff8a3d', '#ff5ec4', '#7ee787',
];

export function coloreDi(nome) {
  let h = 0;
  for (const c of String(nome)) h = (h * 31 + c.charCodeAt(0)) % 9973;
  return COLORI[h % COLORI.length];
}

/** Barra di navigazione condivisa fra le pagine. */
export function barra(titolo) {
  return el(
    'header.barra',
    {},
    el('a.logo', { href: '/' }, '🎉 Serata ', el('span', {}, 'Giochi')),
    el('span.pillola', {}, titolo),
    el('div.spazio'),
    el('a.bottone.fantasma', { href: '/' }, '← Hub')
  );
}
