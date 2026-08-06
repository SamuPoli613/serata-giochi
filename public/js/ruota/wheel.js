/** Disegno e animazione della ruota su canvas. */

import { SPICCHI, BANCAROTTA, PASSA } from './game.js';

const COLORI_VALORE = ['#7a1f4a', '#b3306c', '#8f3fb8', '#5c2f9e', '#1f6a8f', '#2b8f6a'];

function stileSpicchio(spicchio, indice) {
  if (spicchio.tipo === BANCAROTTA) {
    return { sfondo: '#0a0a0a', testo: '#ff4d4d', etichetta: 'BANCAROTTA', piccolo: true };
  }
  if (spicchio.tipo === PASSA) {
    return { sfondo: '#4a4a58', testo: '#ffffff', etichetta: 'PASSA', piccolo: true };
  }
  if (spicchio.valore >= 2500) {
    return { sfondo: '#d4a017', testo: '#1a1200', etichetta: String(spicchio.valore) };
  }
  return {
    sfondo: COLORI_VALORE[indice % COLORI_VALORE.length],
    testo: '#ffffff',
    etichetta: String(spicchio.valore),
  };
}

export class Ruota {
  constructor(canvas, { suTic } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.rotazione = 0; // radianti
    this.girando = false;
    this.suTic = suTic || (() => {});
    this.passo = (Math.PI * 2) / SPICCHI.length;
    this.adattaSchermo();
    window.addEventListener('resize', () => this.adattaSchermo());
  }

  adattaSchermo() {
    const dpr = window.devicePixelRatio || 1;
    const lato = this.canvas.clientWidth || 460;
    this.canvas.width = lato * dpr;
    this.canvas.height = lato * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.lato = lato;
    this.disegna();
  }

  /** Indice dello spicchio attualmente sotto la lancetta (in alto). */
  indiceCorrente() {
    // La lancetta punta a -90°. Si torna indietro dalla rotazione applicata.
    const angolo = (-Math.PI / 2 - this.rotazione) % (Math.PI * 2);
    const positivo = (angolo + Math.PI * 2) % (Math.PI * 2);
    return Math.floor(positivo / this.passo) % SPICCHI.length;
  }

  disegna() {
    const { ctx, lato } = this;
    const c = lato / 2;
    const raggio = c - 12;

    ctx.clearRect(0, 0, lato, lato);

    // Corona esterna
    ctx.beginPath();
    ctx.arc(c, c, raggio + 8, 0, Math.PI * 2);
    ctx.fillStyle = '#16161f';
    ctx.fill();
    ctx.strokeStyle = '#3a3a55';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.save();
    ctx.translate(c, c);
    ctx.rotate(this.rotazione);

    SPICCHI.forEach((spicchio, i) => {
      const stile = stileSpicchio(spicchio, i);
      const da = i * this.passo;
      const a = da + this.passo;

      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, raggio, da, a);
      ctx.closePath();
      ctx.fillStyle = stile.sfondo;
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.45)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Etichetta scritta lungo il raggio, leggibile dall'esterno.
      ctx.save();
      ctx.rotate(da + this.passo / 2);
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = stile.testo;
      ctx.font = `900 ${stile.piccolo ? lato * 0.031 : lato * 0.048}px system-ui, sans-serif`;
      ctx.fillText(stile.etichetta, raggio - 14, 0);
      ctx.restore();
    });

    ctx.restore();

    // Mozzo centrale
    ctx.beginPath();
    ctx.arc(c, c, raggio * 0.17, 0, Math.PI * 2);
    const grad = ctx.createLinearGradient(c - 30, c - 30, c + 30, c + 30);
    grad.addColorStop(0, '#ff2d6f');
    grad.addColorStop(1, '#ffc94a');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = '#0a0a0f';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Lancetta in alto
    ctx.beginPath();
    ctx.moveTo(c - 15, 4);
    ctx.lineTo(c + 15, 4);
    ctx.lineTo(c, 40);
    ctx.closePath();
    ctx.fillStyle = '#ffc94a';
    ctx.fill();
    ctx.strokeStyle = '#0a0a0f';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  /** Gira e si ferma su uno spicchio casuale. Torna l'indice. */
  gira() {
    if (this.girando) return Promise.resolve(null);
    this.girando = true;

    const bersaglio = Math.floor(Math.random() * SPICCHI.length);

    // Angolo che porta il centro dello spicchio scelto sotto la lancetta,
    // piu' un mucchio di giri completi per la scena.
    const centro = (bersaglio + 0.5) * this.passo;
    const finale = -Math.PI / 2 - centro;
    const giriInteri = 5 + Math.floor(Math.random() * 3);

    const inizio = this.rotazione;
    let delta = finale - (inizio % (Math.PI * 2)) + giriInteri * Math.PI * 2;
    while (delta < giriInteri * Math.PI * 2) delta += Math.PI * 2;

    const durata = 4200 + Math.random() * 900;
    const partenza = performance.now();
    let ultimoIndice = this.indiceCorrente();

    return new Promise((risolvi) => {
      const passo = (ora) => {
        const t = Math.min((ora - partenza) / durata, 1);
        // Decelerazione morbida: parte forte e si spegne piano.
        const eased = 1 - Math.pow(1 - t, 3.4);
        this.rotazione = inizio + delta * eased;
        this.disegna();

        const indice = this.indiceCorrente();
        if (indice !== ultimoIndice) {
          ultimoIndice = indice;
          this.suTic();
        }

        if (t < 1) {
          requestAnimationFrame(passo);
        } else {
          this.rotazione = inizio + delta;
          this.disegna();
          this.girando = false;
          risolvi(bersaglio);
        }
      };
      requestAnimationFrame(passo);
    });
  }
}
