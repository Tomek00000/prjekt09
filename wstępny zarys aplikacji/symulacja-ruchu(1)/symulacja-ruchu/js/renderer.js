'use strict';
/**
 * Renderer 2D – widok z góry.
 * Warstwa statyczna (teren, drogi, oznakowanie, budynki, drzewa) jest rysowana do kafelków w pamięci podręcznej,
 * warstwa dynamiczna (pojazdy, piesi, światła, służby, remonty, budowy, pogoda, noc) – co klatkę.
 */
const KOLORY = {
  tlo: '#e6e2f4',
  trawa: '#8ccb67',
  obszar: { bloki: '#a3d47f', domy: '#a0d57a', park: '#7cc35a', handel: '#c9cad6', parking: '#c4c5d1', sluzby: '#cfd2dc', budowa: '#c9b48e' },
  chodnik: '#e6dcc4',
  krawoznik: '#cfc5ad',
  asfalt: '#4a4a57',
  asfaltAutostrady: '#454552',
  pobocze: '#9db57f',
  linie: '#f4f4f8',
  linieZolte: '#ffd75e',
  drzewa: ['#3f8f45', '#4aa250', '#5a9a46'],
  woda: '#78c3e6',
  trasa: '#6a3fd0',
  swiatla: { czerwone: '#ff4040', zolte: '#ffcf33', zielone: '#33e070' },
};

function sciezkaZaokraglona(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function hash01(i) { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

class Renderer {
  constructor(plotno) {
    this.plotno = plotno;
    this.ctx = plotno.getContext('2d');
    this.kamera = { x: 0, y: 0, zoom: 1 };
    this.miasto = null;
    this.dpr = 1; this.szer = 1; this.wys = 1;
    this.widok = { x0: 0, y0: 0, x1: 0, y1: 0 };
    this._kafelki = new Map();
    this._limitKafli = 110;
    this._sprite = this._utworzSprite();
    this._szum = this._utworzSzum();
    this.zmienRozmiar();
    if (window.ResizeObserver) new ResizeObserver(() => this.zmienRozmiar()).observe(plotno.parentElement);
    else window.addEventListener('resize', () => this.zmienRozmiar());
  }

  /* ================= przygotowanie ================= */
  _utworzSprite() {
    const glow = (kol, r = 64) => {
      const c = document.createElement('canvas'); c.width = c.height = r * 2;
      const g = c.getContext('2d'), gr = g.createRadialGradient(r, r, 0, r, r, r);
      gr.addColorStop(0, kol + 'ff'); gr.addColorStop(0.25, kol + 'aa'); gr.addColorStop(1, kol + '00');
      g.fillStyle = gr; g.fillRect(0, 0, r * 2, r * 2);
      return c;
    };
    const stozek = () => {
      const c = document.createElement('canvas'); c.width = 128; c.height = 64;
      const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 128, 0);
      gr.addColorStop(0, 'rgba(255,244,200,0.85)'); gr.addColorStop(1, 'rgba(255,244,200,0)');
      g.fillStyle = gr; g.beginPath(); g.moveTo(0, 28); g.lineTo(128, 0); g.lineTo(128, 64); g.lineTo(0, 36); g.closePath(); g.fill();
      return c;
    };
    return {
      ciepla: glow('#ffd27a'), biala: glow('#fff6dc'), czerwona: glow('#ff3030'), niebieska: glow('#3a6bff'),
      pomaranczowa: glow('#ff9a1f'), zielona: glow('#2fe36b'), zolta: glow('#ffd23f'), mgla: glow('#f4f5f8', 96), stozek: stozek(),
    };
  }

  _utworzSzum() {
    const mk = (baza, rozrzut, n) => {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const g = c.getContext('2d'); g.fillStyle = baza; g.fillRect(0, 0, 64, 64);
      for (let i = 0; i < n; i++) {
        const v = (Math.random() - 0.5) * rozrzut;
        g.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`;
        g.fillRect(Math.random() * 64, Math.random() * 64, 1 + Math.random() * 1.5, 1 + Math.random() * 1.5);
      }
      return c;
    };
    return { asfalt: mk(KOLORY.asfalt, 0.16, 900), trawa: mk(KOLORY.trawa, 0.14, 700) };
  }

  _wzor(ctx, nazwa, L) {
    try {
      const p = ctx.createPattern(this._szum[nazwa], 'repeat');
      if (p.setTransform) p.setTransform(new DOMMatrix().scale(1 / L));
      return p;
    } catch (e) { return nazwa === 'asfalt' ? KOLORY.asfalt : KOLORY.trawa; }
  }

  zmienRozmiar() {
    const r = this.plotno.getBoundingClientRect();
    this.dpr = window.devicePixelRatio || 1;
    this.szer = Math.max(1, r.width); this.wys = Math.max(1, r.height);
    this.plotno.width = Math.round(this.szer * this.dpr);
    this.plotno.height = Math.round(this.wys * this.dpr);
  }

  ustawMiasto(m) {
    this.miasto = m;
    this._kafelki.clear();
    this._swiatla = [];
    if (!m) return;
    this._wersjaStat = m.wersjaStatyczna;
    const S = new SiatkaPrzestrzenna(64), ch = KONFIG.szerokoscChodnika;
    const d = m.dekoracje;
    for (const b of d.budynki) S.dodaj({ t: 'b', o: b }, b.x - 1, b.y - 1, b.w + 12, b.h + 12);
    for (const t of d.drzewa) S.dodaj({ t: 't', o: t }, t.x - t.r - 1, t.y - t.r - 1, 2 * t.r + 3, 2 * t.r + 3);
    for (const o of d.obszary) S.dodaj({ t: 'o', o }, o.x - 1, o.y - 1, o.w + 2, o.h + 2);
    for (const p of d.parkingi) S.dodaj({ t: 'p', o: p }, p.x, p.y, p.w, p.h);
    for (const s of d.stawy) S.dodaj({ t: 's', o: s }, s.x - s.rx - 1, s.y - s.ry - 1, 2 * s.rx + 2, 2 * s.ry + 2);
    for (const dr of m.drogi) {
      const A = m.pobierzSkrzyzowanie(dr.idSkrzyzowaniaA), B = m.pobierzSkrzyzowanie(dr.idSkrzyzowaniaB);
      const mg = dr.szerokosc / 2 + ch + 3;
      S.dodaj({ t: 'd', o: dr, A, B }, Math.min(A.pozycjaX, B.pozycjaX) - mg, Math.min(A.pozycjaY, B.pozycjaY) - mg,
        Math.abs(A.pozycjaX - B.pozycjaX) + 2 * mg, Math.abs(A.pozycjaY - B.pozycjaY) + 2 * mg);
    }
    for (const s of m.skrzyzowania) {
      const r = s.rozmiar / 2 + ch + 2;
      S.dodaj({ t: 'w', o: s }, s.pozycjaX - r, s.pozycjaY - r, 2 * r, 2 * r);
    }
    this._siatka = S;

    // światła w nocy: okna budynków
    this._okna = [];
    for (const b of d.budynki) {
      const n = Math.min(6, Math.floor((b.w * b.h) / 140) + 1);
      for (let i = 0; i < n; i++) {
        const h = hash01((b.ziarno || 1) + i * 13.7);
        if (h < 0.35) continue;
        this._okna.push({ x: b.x + b.w * (0.15 + 0.7 * hash01(h * 91 + i)), y: b.y + b.h * (0.15 + 0.7 * hash01(h * 53 + i * 3)), r: 3 + hash01(i + h) * 3 });
      }
    }
    for (const sk of m.skrzyzowania) {
      for (const sg of sk.sygnalizacje) {
        const dr = m.pobierzDroge(sg.idDrogi);
        const inny = m.pobierzSkrzyzowanie(dr.drugiKoniec(sk.id));
        let ux = sk.pozycjaX - inny.pozycjaX, uy = sk.pozycjaY - inny.pozycjaY;
        const l = Math.hypot(ux, uy) || 1; ux /= l; uy /= l;
        const nx = -uy, ny = ux, odl = dr.szerokosc / 2 + 1.4;
        this._swiatla.push({ sg, sk, x: sk.pozycjaX - ux * sk.cofniecie + nx * odl, y: sk.pozycjaY - uy * sk.cofniecie + ny * odl, kat: Math.atan2(uy, ux) });
      }
    }
  }

  /* ================= kamera ================= */
  dopasuj() {
    if (!this.miasto) return;
    const m = this.miasto;
    this.kamera.zoom = Math.min(this.szer / m.szerokosc, this.wys / m.wysokosc) * 0.95;
    this.kamera.x = m.szerokosc / 2;
    this.kamera.y = m.wysokosc / 2;
  }
  ekranNaSwiat(sx, sy) {
    const k = this.kamera;
    return { x: (sx - this.szer / 2) / k.zoom + k.x, y: (sy - this.wys / 2) / k.zoom + k.y };
  }
  swiatNaEkran(x, y) {
    const k = this.kamera;
    return { x: (x - k.x) * k.zoom + this.szer / 2, y: (y - k.y) * k.zoom + this.wys / 2 };
  }
  przesun(dx, dy) { this.kamera.x -= dx / this.kamera.zoom; this.kamera.y -= dy / this.kamera.zoom; }
  get zoomMaks() { return 16; }
  przybliz(f, sx = this.szer / 2, sy = this.wys / 2) {
    const p1 = this.ekranNaSwiat(sx, sy);
    this.kamera.zoom = Narzedzia.ogranicz(this.kamera.zoom * f, 0.12, this.zoomMaks);
    const p2 = this.ekranNaSwiat(sx, sy);
    this.kamera.x += p1.x - p2.x; this.kamera.y += p1.y - p2.y;
  }
  widoczny(x, y, w, h) {
    const v = this.widok;
    return x + w >= v.x0 && x <= v.x1 && y + h >= v.y0 && y <= v.y1;
  }

  znajdzPojazd(sx, sy) {
    if (!this.miasto) return null;
    const p = this.ekranNaSwiat(sx, sy);
    const prog = Math.max(4, 12 / this.kamera.zoom);
    let najl = null, min = prog * prog;
    for (const q of this.miasto.pojazdy) {
      const d = (q.pozycjaX - p.x) ** 2 + (q.pozycjaY - p.y) ** 2;
      if (d < min) { min = d; najl = q; }
    }
    return najl;
  }

  znajdzDroge(sx, sy) {
    if (!this.miasto) return null;
    const p = this.ekranNaSwiat(sx, sy);
    let najl = null, min = Infinity;
    for (const it of this._siatka.zapytaj(p.x - 20, p.y - 20, p.x + 20, p.y + 20)) {
      if (it.t !== 'd') continue;
      const r = Narzedzia.rzutNaOdcinek(p.x, p.y, it.A.pozycjaX, it.A.pozycjaY, it.B.pozycjaX, it.B.pozycjaY);
      if (r.d < it.o.szerokosc / 2 + 3 && r.d < min && r.t > 0.05 && r.t < 0.95) { min = r.d; najl = it.o; }
    }
    return najl;
  }

  /* ================= kafelki statyczne ================= */
  _poziom() {
    const z = this.kamera.zoom * this.dpr;
    return Narzedzia.ogranicz(Math.pow(2, Math.round(Math.log2(z))), 0.125, 32);
  }

  _kafel(L, tx, ty, utworz) {
    const k = L + ':' + tx + ':' + ty;
    let c = this._kafelki.get(k);
    if (c) { this._kafelki.delete(k); this._kafelki.set(k, c); return c; }
    if (!utworz) return null;
    c = document.createElement('canvas'); c.width = c.height = 512;
    const g = c.getContext('2d');
    const T = 512 / L;
    g.setTransform(L, 0, 0, L, -tx * T * L, -ty * T * L);
    this._rysujStatyczne(g, tx * T, ty * T, (tx + 1) * T, (ty + 1) * T, L);
    this._kafelki.set(k, c);
    while (this._kafelki.size > this._limitKafli) this._kafelki.delete(this._kafelki.keys().next().value);
    return c;
  }

  _rysujKafelki() {
    const ctx = this.ctx, k = this.kamera, dpr = this.dpr;
    const L = this._poziom(), T = 512 / L, v = this.widok;
    const skala = (k.zoom * dpr) / L;
    let budzet = 8;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = true;
    for (let tx = Math.floor(v.x0 / T); tx <= Math.floor(v.x1 / T); tx++) {
      for (let ty = Math.floor(v.y0 / T); ty <= Math.floor(v.y1 / T); ty++) {
        const sx = ((tx * T - k.x) * k.zoom + this.szer / 2) * dpr, sy = ((ty * T - k.y) * k.zoom + this.wys / 2) * dpr;
        const rozm = 512 * skala;
        const x0 = Math.floor(sx), y0 = Math.floor(sy), w = Math.ceil(sx + rozm) - x0 + 1, h = Math.ceil(sy + rozm) - y0 + 1;
        const istnial = this._kafelki.has(L + ':' + tx + ':' + ty);
        const c = this._kafel(L, tx, ty, budzet > 0);
        if (c) { if (!istnial) budzet--; ctx.drawImage(c, x0, y0, w, h); continue; }
        // zastępczo: kafel z niższego poziomu
        let narysowano = false;
        for (let d = 1; d <= 3 && !narysowano; d++) {
          const L2 = L / Math.pow(2, d), T2 = 512 / L2;
          const tx2 = Math.floor((tx * T) / T2), ty2 = Math.floor((ty * T) / T2);
          const c2 = this._kafel(L2, tx2, ty2, false);
          if (c2) {
            const f = 512 / Math.pow(2, d), ox = ((tx * T - tx2 * T2) / T2) * 512, oy = ((ty * T - ty2 * T2) / T2) * 512;
            ctx.drawImage(c2, ox, oy, f, f, x0, y0, w, h);
            narysowano = true;
          }
        }
        if (!narysowano) { ctx.fillStyle = KOLORY.trawa; ctx.fillRect(x0, y0, w, h); }
      }
    }
    // zlicz budżet tylko dla nowych kafli
  }

  _rysujStatyczne(ctx, x0, y0, x1, y1, L) {
    const m = this.miasto;
    ctx.fillStyle = KOLORY.tlo;
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.fillStyle = this._wzor(ctx, 'trawa', L);
    ctx.fillRect(Math.max(0, x0), Math.max(0, y0), Math.min(m.szerokosc, x1) - Math.max(0, x0), Math.min(m.wysokosc, y1) - Math.max(0, y0));

    const el = this._siatka.zapytaj(x0, y0, x1, y1);
    const grupy = { b: [], t: [], o: [], p: [], s: [], d: [], w: [] };
    for (const e of el) grupy[e.t].push(e);

    for (const { o } of grupy.o) {
      ctx.fillStyle = KOLORY.obszar[o.typ] || KOLORY.trawa;
      sciezkaZaokraglona(ctx, o.x - 1, o.y - 1, o.w + 2, o.h + 2, 3); ctx.fill();
      if (o.typ === 'park' && L > 0.5) {
        ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(o.x, o.y + o.h * 0.5); ctx.quadraticCurveTo(o.x + o.w * 0.5, o.y + o.h * 0.15, o.x + o.w, o.y + o.h * 0.6); ctx.stroke();
      }
    }
    for (const { o: s } of grupy.s) {
      ctx.fillStyle = '#5aa9d0'; ctx.beginPath(); ctx.ellipse(s.x, s.y, s.rx + 0.9, s.ry + 0.9, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = KOLORY.woda; ctx.beginPath(); ctx.ellipse(s.x, s.y, s.rx, s.ry, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.beginPath(); ctx.ellipse(s.x - s.rx * 0.25, s.y - s.ry * 0.3, s.rx * 0.4, s.ry * 0.25, 0, 0, TAU); ctx.fill();
    }
    for (const { o: p } of grupy.p) this._rysujParking(ctx, p, L);

    this._rysujDrogi(ctx, grupy.d, grupy.w, L);
    if (L > 0.35) this._rysujOznakowanie(ctx, grupy.d, grupy.w, L);

    const bud = grupy.b.map(e => e.o);
    for (const b of bud) this._rysujCienBudynku(ctx, b);
    for (const b of bud) this._rysujBudynek(ctx, b, L);
    for (const { o: t } of grupy.t) {
      ctx.fillStyle = 'rgba(25,55,25,0.22)';
      ctx.beginPath(); ctx.arc(t.x + t.r * 0.45, t.y + t.r * 0.45, t.r, 0, TAU); ctx.fill();
    }
    for (const { o: t } of grupy.t) {
      const kol = KOLORY.drzewa[t.k] || KOLORY.drzewa[0];
      ctx.fillStyle = Narzedzia.przyciemnij(kol, 0.15);
      ctx.beginPath(); ctx.arc(t.x, t.y, t.r, 0, TAU); ctx.fill();
      if (L > 0.6) {
        ctx.fillStyle = kol;
        ctx.beginPath(); ctx.arc(t.x - t.r * 0.18, t.y - t.r * 0.18, t.r * 0.75, 0, TAU); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        ctx.beginPath(); ctx.arc(t.x - t.r * 0.35, t.y - t.r * 0.35, t.r * 0.38, 0, TAU); ctx.fill();
      }
    }
  }

  _rysujParking(ctx, p, L) {
    ctx.fillStyle = '#9fa0b0';
    ctx.fillRect(p.x, p.y, p.w, p.h);
    if (L < 1) return;
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 0.15;
    const poziomo = p.w >= p.h, dl = poziomo ? p.w : p.h, gl = poziomo ? p.h : p.w;
    ctx.beginPath();
    for (let t = 2.6; t < dl - 1; t += 2.6) {
      for (const strona of [0, 1]) {
        if (gl < 11 && strona) continue;
        const a = strona ? gl - 5 : 0, b = strona ? gl : 5;
        if (poziomo) { ctx.moveTo(p.x + t, p.y + a); ctx.lineTo(p.x + t, p.y + b); }
        else { ctx.moveTo(p.x + a, p.y + t); ctx.lineTo(p.x + b, p.y + t); }
      }
    }
    ctx.stroke();
    // zaparkowane auta (stałe, dekoracyjne)
    const kol = ['#e6e9ef', '#3d7be0', '#e94f4f', '#2d2d36', '#c9ccd6', '#5fbf77', '#f0b429'];
    let i = 0;
    for (let t = 2.6; t < dl - 2.6; t += 2.6, i++) {
      for (const strona of [0, 1]) {
        if (gl < 11 && strona) continue;
        const h = hash01(p.x * 3.1 + p.y * 1.7 + i * 7 + strona);
        if (h > 0.55) continue;
        ctx.save();
        const a = strona ? gl - 2.5 : 2.5;
        if (poziomo) { ctx.translate(p.x + t + 1.3, p.y + a); ctx.rotate(Math.PI / 2); }
        else { ctx.translate(p.x + a, p.y + t + 1.3); }
        Renderer.rysujKsztaltPojazdu(ctx, 'osobowy', kol[Math.floor(h * 100) % kol.length], 4.2, 1.75, {}, L > 2);
        ctx.restore();
      }
    }
  }

  _rysujDrogi(ctx, drogi, wezly, L) {
    const ch = KONFIG.szerokoscChodnika;
    ctx.lineCap = 'butt';
    // pobocza / chodniki
    for (const { o: d, A, B } of drogi) {
      ctx.strokeStyle = d.maChodnik ? KOLORY.krawoznik : KOLORY.pobocze;
      ctx.lineWidth = d.szerokosc + (d.maChodnik ? 2 * ch + 0.6 : 4);
      ctx.beginPath(); ctx.moveTo(A.pozycjaX, A.pozycjaY); ctx.lineTo(B.pozycjaX, B.pozycjaY); ctx.stroke();
      if (d.maChodnik) {
        ctx.strokeStyle = KOLORY.chodnik; ctx.lineWidth = d.szerokosc + 2 * ch;
        ctx.beginPath(); ctx.moveTo(A.pozycjaX, A.pozycjaY); ctx.lineTo(B.pozycjaX, B.pozycjaY); ctx.stroke();
      }
    }
    for (const { o: s } of wezly) {
      if (s.sterowanie === 'brzeg') continue;
      const maCh = s.sasiedzi.some(x => x.droga.maChodnik);
      ctx.fillStyle = maCh ? KOLORY.chodnik : KOLORY.pobocze;
      const dod = maCh ? 2 * ch : 4;
      if (s.czyRondo) { ctx.beginPath(); ctx.arc(s.pozycjaX, s.pozycjaY, s.promienZewn + dod / 2, 0, TAU); ctx.fill(); }
      else if (s.stopien === 1) { ctx.beginPath(); ctx.arc(s.pozycjaX, s.pozycjaY, s.rozmiar * 0.8 + dod / 2, 0, TAU); ctx.fill(); }
      else { const r = s.rozmiar + dod; ctx.fillRect(s.pozycjaX - r / 2, s.pozycjaY - r / 2, r, r); }
    }
    // asfalt
    const asf = this._wzor(ctx, 'asfalt', L);
    ctx.strokeStyle = asf; ctx.fillStyle = asf;
    for (const { o: d, A, B } of drogi) {
      ctx.lineWidth = d.szerokosc;
      ctx.beginPath(); ctx.moveTo(A.pozycjaX, A.pozycjaY); ctx.lineTo(B.pozycjaX, B.pozycjaY); ctx.stroke();
    }
    for (const { o: s } of wezly) {
      if (s.sterowanie === 'brzeg') continue;
      if (s.czyRondo) { ctx.beginPath(); ctx.arc(s.pozycjaX, s.pozycjaY, s.promienZewn, 0, TAU); ctx.fill(); }
      else if (s.stopien === 1) { ctx.beginPath(); ctx.arc(s.pozycjaX, s.pozycjaY, s.rozmiar * 0.8, 0, TAU); ctx.fill(); }
      else ctx.fillRect(s.pozycjaX - s.rozmiar / 2, s.pozycjaY - s.rozmiar / 2, s.rozmiar, s.rozmiar);
    }
    // wyspy rond
    for (const { o: s } of wezly) {
      if (!s.czyRondo) continue;
      const Ri = s.promienWyspy;
      ctx.fillStyle = '#d9d4c6'; ctx.beginPath(); ctx.arc(s.pozycjaX, s.pozycjaY, Ri + 0.6, 0, TAU); ctx.fill();
      ctx.fillStyle = '#86c463'; ctx.beginPath(); ctx.arc(s.pozycjaX, s.pozycjaY, Ri, 0, TAU); ctx.fill();
      if (L > 0.5) {
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * TAU, rr = Ri * 0.65;
          ctx.fillStyle = ['#ff6fa3', '#ffd23f', '#ffffff', '#b46cff'][i % 4];
          ctx.beginPath(); ctx.arc(s.pozycjaX + Math.cos(a) * rr, s.pozycjaY + Math.sin(a) * rr, 0.7, 0, TAU); ctx.fill();
        }
        ctx.fillStyle = '#3f8f45'; ctx.beginPath(); ctx.arc(s.pozycjaX, s.pozycjaY, Ri * 0.38, 0, TAU); ctx.fill();
        ctx.fillStyle = '#56a24c'; ctx.beginPath(); ctx.arc(s.pozycjaX - 0.6, s.pozycjaY - 0.6, Ri * 0.26, 0, TAU); ctx.fill();
      }
    }
  }

  _rysujOznakowanie(ctx, drogi, wezly, L) {
    const m = this.miasto, w = KONFIG.szerokoscPasa;
    for (const { o: d, A, B } of drogi) {
      let ux = B.pozycjaX - A.pozycjaX, uy = B.pozycjaY - A.pozycjaY;
      const Ld = Math.hypot(ux, uy); ux /= Ld; uy /= Ld;
      const nx = -uy, ny = ux;
      const sA = A.sterowanie === 'brzeg' ? 0 : A.cofniecie, sB = B.sterowanie === 'brzeg' ? 0 : B.cofniecie;
      const px = A.pozycjaX + ux * sA, py = A.pozycjaY + uy * sA, qx = B.pozycjaX - ux * sB, qy = B.pozycjaY - uy * sB;
      const linia = (off, kolor, szer, kreska) => {
        ctx.strokeStyle = kolor; ctx.lineWidth = szer; ctx.setLineDash(kreska || []);
        ctx.beginPath(); ctx.moveTo(px + nx * off, py + ny * off); ctx.lineTo(qx + nx * off, qy + ny * off); ctx.stroke();
      };
      const n = d.pasyNaKierunek, ps = d.polSrodka, pol = d.szerokosc / 2;
      if (d.typDrogi === 'autostrada') {
        linia(0, '#9a9aa6', ps * 2, null);
        linia(0, '#d0d0d8', 0.35, null);
        for (const s of [-1, 1]) {
          linia(s * (ps + 0.2), KOLORY.linie, 0.15);
          linia(s * (pol - 0.25), KOLORY.linie, 0.18);
          for (let k = 1; k < n; k++) linia(s * (ps + k * w), KOLORY.linie, 0.15, [4, 8]);
        }
      } else if (n > 1) {
        linia(0.2, KOLORY.linieZolte, 0.16); linia(-0.2, KOLORY.linieZolte, 0.16);
        for (let k = 1; k < n; k++) { linia(k * w, KOLORY.linie, 0.14, [3, 4]); linia(-k * w, KOLORY.linie, 0.14, [3, 4]); }
      } else if (d.typDrogi === 'osiedlowa') {
        // brak linii środkowej, próg zwalniający pośrodku
        if (L > 0.8 && Ld > 40) {
          ctx.save(); ctx.translate((A.pozycjaX + B.pozycjaX) / 2, (A.pozycjaY + B.pozycjaY) / 2); ctx.rotate(Math.atan2(uy, ux));
          for (let y = -pol + 0.3, i = 0; y < pol - 0.3; y += 0.7, i++) { ctx.fillStyle = i % 2 ? '#202020' : '#f2c230'; ctx.fillRect(-0.6, y, 1.2, 0.7); }
          ctx.restore();
        }
      } else if (d.typDrogi === 'zjazd') {
        linia(0, KOLORY.linie, 0.15, [3, 3]);
        linia(pol - 0.25, KOLORY.linie, 0.14); linia(-pol + 0.25, KOLORY.linie, 0.14);
      } else {
        linia(0, KOLORY.linie, 0.16, [3, 3]);
      }
      ctx.setLineDash([]);

      // oznakowanie przy wlotach
      for (const E of [A, B]) {
        if (E.sterowanie === 'brzeg' || E.stopien < 3) continue;
        const inny = E === A ? B : A;
        let ex = E.pozycjaX - inny.pozycjaX, ey = E.pozycjaY - inny.pozycjaY;
        const l = Math.hypot(ex, ey); ex /= l; ey /= l;
        ctx.save();
        ctx.translate(E.pozycjaX, E.pozycjaY);
        ctx.rotate(Math.atan2(ey, ex));
        const r0 = E.czyRondo ? E.promienZewn : E.rozmiar / 2;
        if (E.maPrzejscia) {
          ctx.fillStyle = 'rgba(255,255,255,0.88)';
          for (let y = -pol + 0.4; y < pol - 0.3; y += 1.2) ctx.fillRect(-(r0 + 3.5), y, 3, 0.6);
        }
        const xl = -E.cofniecie;
        const ustap = E.czyRondo || (E.sterowanie === 'pierwszenstwo' && E.grupaDrogi(d.id) !== E.osGlowna);
        if (E.maSygnalizacje && !E.czyRondo) {
          ctx.fillStyle = KOLORY.linie; ctx.fillRect(xl - 0.25, ps + 0.15, 0.45, pol - ps - 0.15);
        } else if (ustap && L > 0.7) {
          ctx.fillStyle = KOLORY.linie;
          for (let y = ps + 0.3; y < pol - 0.5; y += 0.9) {
            ctx.beginPath(); ctx.moveTo(xl - 0.9, y); ctx.lineTo(xl - 0.9, y + 0.6); ctx.lineTo(xl, y + 0.3); ctx.closePath(); ctx.fill();
          }
        }
        // strzałki kierunkowe na pasach wielopasowych
        if (L > 1.6 && d.pasyNaKierunek > 1 && !E.czyRondo) {
          ctx.fillStyle = 'rgba(255,255,255,0.85)';
          for (let k = 0; k < n; k++) {
            const y = ps + (k + 0.5) * w;
            this._strzalka(ctx, xl - 9, y, k === 0 ? 'lewo' : 'prawo');
          }
        }
        // znak ograniczenia prędkości przy wyjeździe ze skrzyżowania (lewa strona dla kierunku od E)
        if (L > 2.2 && d.maChodnik) {
          const sx = -(E.cofniecie + 6), sy = -(pol + KONFIG.szerokoscChodnika * 0.55);
          ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(sx, sy, 0.75, 0, TAU); ctx.fill();
          ctx.strokeStyle = '#e02020'; ctx.lineWidth = 0.18; ctx.beginPath(); ctx.arc(sx, sy, 0.68, 0, TAU); ctx.stroke();
          ctx.save(); ctx.translate(sx, sy); ctx.rotate(-Math.atan2(ey, ex));
          ctx.fillStyle = '#111'; ctx.font = 'bold 0.7px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(String(Math.round(d.predkoscMaksymalna * 3.6)), 0, 0.03);
          ctx.restore();
        }
        ctx.restore();
      }
    }
    // pierścień ronda
    for (const { o: s } of wezly) {
      if (!s.czyRondo) continue;
      ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 0.15; ctx.setLineDash([2, 2]);
      ctx.beginPath(); ctx.arc(s.pozycjaX, s.pozycjaY, s.promienZewn - 0.4, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  _strzalka(ctx, x, y, kier) {
    ctx.beginPath();
    ctx.moveTo(x - 2.5, y - 0.12); ctx.lineTo(x + 0.6, y - 0.12); ctx.lineTo(x + 0.6, y - 0.45); ctx.lineTo(x + 1.6, y); ctx.lineTo(x + 0.6, y + 0.45); ctx.lineTo(x + 0.6, y + 0.12); ctx.lineTo(x - 2.5, y + 0.12);
    ctx.closePath(); ctx.fill();
    const s = kier === 'lewo' ? -1 : 1;
    ctx.beginPath();
    ctx.moveTo(x - 1.2, y); ctx.lineTo(x - 0.4, y + s * 0.9); ctx.lineTo(x - 0.75, y + s * 1.05); ctx.lineTo(x - 0.15, y + s * 1.5); ctx.lineTo(x + 0.15, y + s * 0.8); ctx.lineTo(x - 0.15, y + s * 0.85); ctx.lineTo(x - 0.85, y);
    ctx.closePath(); ctx.fill();
  }

  _rysujCienBudynku(ctx, b) {
    const c = Math.min(14, (b.h3 || b.wys * 4) * 0.32);
    ctx.fillStyle = 'rgba(35,25,80,0.2)';
    ctx.beginPath();
    ctx.moveTo(b.x + b.w, b.y); ctx.lineTo(b.x + b.w + c, b.y + c * 0.8); ctx.lineTo(b.x + b.w + c, b.y + b.h + c * 0.8);
    ctx.lineTo(b.x + c, b.y + b.h + c * 0.8); ctx.lineTo(b.x, b.y + b.h); ctx.lineTo(b.x + b.w, b.y + b.h);
    ctx.closePath(); ctx.fill();
  }

  _rysujBudynek(ctx, b, L) {
    const Z = Narzedzia;
    ctx.fillStyle = Z.przyciemnij(b.kolor, 0.18);
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.fillStyle = b.kolor;
    ctx.fillRect(b.x, b.y, b.w - 0.5, b.h - 0.6);
    if (b.typ === 'dom') {
      const poz = b.w > b.h;
      ctx.fillStyle = b.dach;
      ctx.fillRect(b.x + 0.3, b.y + 0.3, b.w - 0.6, b.h - 0.6);
      ctx.fillStyle = Z.przyciemnij(b.dach, 0.22);
      if (poz) ctx.fillRect(b.x + 0.3, b.y + b.h / 2, b.w - 0.6, b.h / 2 - 0.3);
      else ctx.fillRect(b.x + b.w / 2, b.y + 0.3, b.w / 2 - 0.3, b.h - 0.6);
      ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 0.15;
      ctx.beginPath();
      if (poz) { ctx.moveTo(b.x + 0.3, b.y + b.h / 2); ctx.lineTo(b.x + b.w - 0.3, b.y + b.h / 2); }
      else { ctx.moveTo(b.x + b.w / 2, b.y + 0.3); ctx.lineTo(b.x + b.w / 2, b.y + b.h - 0.3); }
      ctx.stroke();
      if (L > 1.5 && hash01(b.ziarno || 3) > 0.5) {
        ctx.fillStyle = '#2b3a5a';
        ctx.fillRect(b.x + b.w * 0.15, b.y + b.h * 0.12, b.w * 0.3, b.h * 0.25);
      }
      return;
    }
    const mg = Math.min(b.w, b.h) * 0.08 + 0.4;
    ctx.fillStyle = b.dach;
    ctx.fillRect(b.x + mg, b.y + mg, b.w - 2 * mg, b.h - 2 * mg);
    if (L > 1) {
      ctx.fillStyle = 'rgba(60,50,110,0.28)';
      const h = hash01(b.ziarno || 7);
      ctx.fillRect(b.x + b.w * (0.2 + h * 0.4), b.y + b.h * 0.25, Math.min(3, b.w * 0.18), Math.min(2.5, b.h * 0.18));
      ctx.fillRect(b.x + b.w * 0.25, b.y + b.h * (0.55 + h * 0.2), Math.min(2, b.w * 0.12), Math.min(2, b.h * 0.12));
    }
    if (b.typ === 'sklep') {
      for (let x = 0, i = 0; x < b.w; x += 1.6, i++) {
        ctx.fillStyle = i % 2 ? '#ffffff' : '#f06b6b';
        ctx.fillRect(b.x + x, b.y + b.h - 2.2, Math.min(1.6, b.w - x), 2.2);
      }
    } else if (b.typ === 'szpital') {
      const cx = b.x + b.w * 0.7, cy = b.y + b.h / 2, r = Math.min(b.w, b.h) * 0.28;
      ctx.fillStyle = '#e0e0e6'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#f2c230'; ctx.lineWidth = 0.5; ctx.beginPath(); ctx.arc(cx, cy, r * 0.85, 0, TAU); ctx.stroke();
      ctx.fillStyle = '#2b2b33'; ctx.font = `bold ${r * 1.1}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('H', cx, cy + r * 0.05);
      ctx.fillStyle = '#e53935';
      const kx = b.x + b.w * 0.25, ky = b.y + b.h / 2, kr = Math.min(b.w, b.h) * 0.18;
      ctx.fillRect(kx - kr, ky - kr / 3, 2 * kr, (2 * kr) / 3); ctx.fillRect(kx - kr / 3, ky - kr, (2 * kr) / 3, 2 * kr);
    } else if (b.typ === 'policja') {
      ctx.fillStyle = '#1f3d8a'; ctx.font = `bold ${Math.min(b.h * 0.3, 5)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('POLICJA', b.x + b.w / 2, b.y + b.h / 2);
    } else if (b.typ === 'straz') {
      for (let i = 0; i < 4; i++) { ctx.fillStyle = i % 2 ? '#ffffff' : '#b71c1c'; ctx.fillRect(b.x + b.w * (0.1 + i * 0.2), b.y + b.h - 3, b.w * 0.16, 3); }
      ctx.fillStyle = '#ffffff'; ctx.font = `bold ${Math.min(b.h * 0.28, 5)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('STRAŻ', b.x + b.w / 2, b.y + b.h * 0.4);
    }
  }

  /* ================= klatka ================= */
  rysuj(miasto, o = {}) {
    const ctx = this.ctx, k = this.kamera, dpr = this.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = KOLORY.tlo;
    ctx.fillRect(0, 0, this.szer, this.wys);
    if (!miasto) return;
    if (miasto !== this.miasto || miasto.wersjaStatyczna !== this._wersjaStat) this.ustawMiasto(miasto);

    this.widok = {
      x0: k.x - this.szer / 2 / k.zoom, x1: k.x + this.szer / 2 / k.zoom,
      y0: k.y - this.wys / 2 / k.zoom, y1: k.y + this.wys / 2 / k.zoom,
    };
    this._rysujKafelki();

    for (const p of miasto.pojazdy) p.aktualizujPozycje();
    const swiat = () => ctx.setTransform(dpr * k.zoom, 0, 0, dpr * k.zoom, dpr * (this.szer / 2 - k.x * k.zoom), dpr * (this.wys / 2 - k.y * k.zoom));
    swiat();
    const t = o.czas || 0;

    if (o.mapaRuchu) this.rysujMapeRuchu(miasto);
    this.rysujBudowy(miasto, t);
    this.rysujRemonty(miasto, t);
    if (o.pogoda) this.rysujPogodePodloze(miasto, o.pogoda, t);
    if (o.pokazCele) this.rysujCele(miasto);
    if (o.wybrany && !o.wybrany.usuniety) this.rysujTrase(miasto, o.wybrany);
    this.rysujPiesi(miasto, o.pogoda, t);
    this.rysujPojazdy(miasto, o, t);
    this.rysujSygnalizacje(t);
    this.rysujSluzbyNaMiejscu(o.zdarzenia, t);
    if (o.pogoda) this.rysujPogodeNad(miasto, o.pogoda, t);

    // noc
    const ciemnosc = o.zegar ? (1 - o.zegar.swiatlo) * 0.62 : 0;
    if (ciemnosc > 0.02) this.rysujNoc(miasto, ciemnosc, o, t);
    swiat();
    this.rysujZnacznikiWypadkow(o.zdarzenia, t);
    if (o.podswietlonaDroga) this.rysujPodswietlenie(miasto, o.podswietlonaDroga);
    if (o.pogoda && o.pokazStrefy) this.rysujStrefy(o.pogoda);
    if (o.zaznaczenie) {
      const z = o.zaznaczenie;
      ctx.fillStyle = 'rgba(106,63,208,0.15)'; ctx.strokeStyle = KOLORY.trasa; ctx.lineWidth = 2 / k.zoom; ctx.setLineDash([6 / k.zoom, 4 / k.zoom]);
      ctx.fillRect(Math.min(z.x0, z.x1), Math.min(z.y0, z.y1), Math.abs(z.x1 - z.x0), Math.abs(z.y1 - z.y0));
      ctx.strokeRect(Math.min(z.x0, z.x1), Math.min(z.y0, z.y1), Math.abs(z.x1 - z.x0), Math.abs(z.y1 - z.y0));
      ctx.setLineDash([]);
    }
  }

  /* ================= warstwy dynamiczne ================= */
  rysujMapeRuchu(m) {
    const ctx = this.ctx;
    ctx.lineCap = 'butt';
    for (const d of m.drogi) {
      const A = m.pobierzSkrzyzowanie(d.idSkrzyzowaniaA), B = m.pobierzSkrzyzowanie(d.idSkrzyzowaniaB);
      const g = d.obciazenie || 0;
      const t = Narzedzia.ogranicz(g / 90, 0, 1);
      const kol = t < 0.5 ? Narzedzia.mieszaj('#2ecc71', '#f1c40f', t * 2) : Narzedzia.mieszaj('#f1c40f', '#e74c3c', (t - 0.5) * 2);
      ctx.strokeStyle = kol + 'aa';
      ctx.lineWidth = Math.max(d.szerokosc * 0.8, 3 / this.kamera.zoom);
      ctx.beginPath(); ctx.moveTo(A.pozycjaX, A.pozycjaY); ctx.lineTo(B.pozycjaX, B.pozycjaY); ctx.stroke();
    }
  }

  rysujBudowy(m, t) {
    const ctx = this.ctx;
    for (const b of m.budowy) {
      if (!this.widoczny(b.x - 30, b.y - 30, b.w + 60, b.h + 60)) continue;
      ctx.fillStyle = '#b89e74'; ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = 'rgba(90,70,40,0.25)';
      for (let i = 0; i < 8; i++) { const h = hash01(b.id * 11 + i); ctx.beginPath(); ctx.arc(b.x + b.w * hash01(h * 7), b.y + b.h * hash01(h * 3), 1 + h * 2, 0, TAU); ctx.fill(); }
      // budynek w budowie
      const bx = b.x + 4, by = b.y + 4, bw = b.w * 0.62, bh = b.h - 8;
      const pietra = Math.max(1, Math.floor(b.postep * b.pietra));
      ctx.fillStyle = 'rgba(30,20,60,0.2)'; const c = Math.min(12, pietra * 1.1); ctx.fillRect(bx + c, by + c * 0.8, bw, bh);
      ctx.fillStyle = '#a7a7ad'; ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = '#7d7d86'; ctx.lineWidth = 0.25;
      for (let i = 1; i <= pietra; i++) { const s = (i / (pietra + 1)) * 0.9; ctx.strokeRect(bx + bw * s * 0.05, by + bh * s * 0.05, bw * (1 - s * 0.1), bh * (1 - s * 0.1)); }
      ctx.strokeStyle = '#5c5c66'; ctx.lineWidth = 0.35;
      for (let x = bx; x <= bx + bw; x += 4) { ctx.beginPath(); ctx.moveTo(x, by); ctx.lineTo(x, by + bh); ctx.stroke(); }
      // materiały
      ctx.fillStyle = '#c96f3a'; ctx.fillRect(b.x + b.w * 0.72, b.y + b.h * 0.6, 5, 3);
      ctx.fillStyle = '#8a6a3a'; ctx.fillRect(b.x + b.w * 0.78, b.y + b.h * 0.3, 4, 6);
      // ogrodzenie
      ctx.strokeStyle = '#ff8a00'; ctx.lineWidth = 0.5; ctx.setLineDash([1.2, 0.8]);
      ctx.strokeRect(b.x + 0.3, b.y + 0.3, b.w - 0.6, b.h - 0.6); ctx.setLineDash([]);
      // dźwig
      const tx = b.x + b.w * 0.82, ty = b.y + b.h * 0.18, dl = Math.max(b.w, b.h) * 0.75, kat = b.katDzwigu || 0;
      ctx.save(); ctx.translate(tx, ty);
      ctx.fillStyle = 'rgba(30,20,60,0.25)';
      ctx.save(); ctx.translate(10, 8); ctx.rotate(kat); ctx.fillRect(-dl * 0.25, -0.6, dl * 1.25, 1.2); ctx.restore();
      ctx.fillStyle = '#f5b800'; ctx.fillRect(-1.2, -1.2, 2.4, 2.4);
      ctx.rotate(kat);
      ctx.fillStyle = '#f5b800'; ctx.fillRect(0, -0.55, dl, 1.1);
      ctx.fillStyle = '#e0a400'; ctx.fillRect(-dl * 0.25, -0.7, dl * 0.25, 1.4);
      ctx.fillStyle = '#555'; ctx.fillRect(-dl * 0.22, -1, 3, 2);
      ctx.strokeStyle = '#333'; ctx.lineWidth = 0.15;
      for (let x = 0; x < dl; x += 1.5) { ctx.beginPath(); ctx.moveTo(x, -0.55); ctx.lineTo(x + 0.75, 0.55); ctx.stroke(); }
      const hak = dl * (0.45 + 0.3 * Math.sin(t * 0.2 + b.id));
      ctx.fillStyle = '#222'; ctx.fillRect(hak - 0.5, -0.5, 1, 1);
      ctx.restore();
    }
  }

  rysujRemonty(m, t) {
    const ctx = this.ctx, Z = this.kamera.zoom;
    for (const r of m.remonty) {
      const d = m.pobierzDroge(r.idDrogi);
      if (!d) continue;
      const A = m.pobierzSkrzyzowanie(d.idSkrzyzowaniaA), B = m.pobierzSkrzyzowanie(d.idSkrzyzowaniaB);
      if (!this.widoczny(Math.min(A.pozycjaX, B.pozycjaX) - 20, Math.min(A.pozycjaY, B.pozycjaY) - 20, Math.abs(A.pozycjaX - B.pozycjaX) + 40, Math.abs(A.pozycjaY - B.pozycjaY) + 40)) continue;
      let ux = B.pozycjaX - A.pozycjaX, uy = B.pozycjaY - A.pozycjaY;
      const L = Math.hypot(ux, uy); ux /= L; uy /= L;
      const kat = Math.atan2(uy, ux), pol = d.szerokosc / 2;
      if (r.typ === 'zamkniecie') {
        ctx.save(); ctx.translate(A.pozycjaX, A.pozycjaY); ctx.rotate(kat);
        const s0 = A.cofniecie + 1, s1 = L - B.cofniecie - 1;
        for (const s of [s0, s1]) this._bariera(ctx, s, -pol, pol);
        const sr = L / 2;
        ctx.fillStyle = '#7a5a3a'; sciezkaZaokraglona(ctx, sr - 9, -pol + 0.8, 18, d.szerokosc - 1.6, 1.5); ctx.fill();
        ctx.fillStyle = '#5e4128'; sciezkaZaokraglona(ctx, sr - 6, -pol + 1.8, 9, d.szerokosc - 3.6, 1); ctx.fill();
        for (let s = s0 + 4; s < s1 - 2; s += 6) { this._pacholek(ctx, s, -pol + 0.6); this._pacholek(ctx, s, pol - 0.6); }
        this._koparka(ctx, sr + 4, 0.5, t);
        this._robotnik(ctx, sr - 3, pol - 2, t);
        this._robotnik(ctx, sr + 10, -pol + 2, t + 2);
        ctx.restore();
        if (Z < 1.5) {
          ctx.save(); ctx.translate((A.pozycjaX + B.pozycjaX) / 2, (A.pozycjaY + B.pozycjaY) / 2); ctx.scale(1 / Z, 1 / Z);
          this._ikona(ctx, '🚧', '#ff8a00'); ctx.restore();
        }
      } else if (r.__pas) {
        const p = r.__pas;
        const s0 = r.s0, s1 = r.s1;
        ctx.save(); ctx.translate(p.x0, p.y0); ctx.rotate(p.kat);
        ctx.fillStyle = '#7a5a3a'; ctx.fillRect(s0 + 3, -1.3, s1 - s0 - 6, 2.6);
        for (let s = s0 - 12; s <= s1; s += 2.4) {
          const f = Narzedzia.ogranicz((s - (s0 - 12)) / 12, 0, 1);
          this._pacholek(ctx, s, 1.6 - f * 3.3);
          if (s >= s0) this._pacholek(ctx, s, 1.6);
        }
        this._bariera(ctx, s0, -1.75, 1.75);
        this._robotnik(ctx, (s0 + s1) / 2, 0.3, t);
        ctx.restore();
        if (Z < 1.5) {
          ctx.save(); const pt = p.punkt((s0 + s1) / 2); ctx.translate(pt.x, pt.y); ctx.scale(1 / Z, 1 / Z);
          this._ikona(ctx, '🚧', '#ff8a00'); ctx.restore();
        }
      }
    }
  }

  _bariera(ctx, s, y0, y1) {
    for (let y = y0, i = 0; y < y1; y += 0.8, i++) { ctx.fillStyle = i % 2 ? '#ffffff' : '#e53935'; ctx.fillRect(s - 0.3, y, 0.6, Math.min(0.8, y1 - y)); }
    ctx.fillStyle = '#ffcf33'; ctx.beginPath(); ctx.arc(s, y0, 0.35, 0, TAU); ctx.arc(s, y1, 0.35, 0, TAU); ctx.fill();
  }
  _pacholek(ctx, x, y) {
    ctx.fillStyle = '#ff6d00'; ctx.beginPath(); ctx.arc(x, y, 0.4, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(x, y, 0.18, 0, TAU); ctx.fill();
  }
  _robotnik(ctx, x, y, t) {
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.arc(x + 0.2, y + 0.2, 0.45, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ff8f00'; ctx.beginPath(); ctx.ellipse(x, y, 0.32, 0.45, Math.sin(t) * 0.3, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffeb3b'; ctx.beginPath(); ctx.arc(x, y, 0.24, 0, TAU); ctx.fill();
  }
  _koparka(ctx, x, y, t) {
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(-2.6, -1.4, 5.6, 3.2);
    ctx.fillStyle = '#333'; ctx.fillRect(-2.8, -1.6, 5.4, 0.7); ctx.fillRect(-2.8, 0.9, 5.4, 0.7);
    ctx.rotate(Math.sin(t * 0.4) * 0.5);
    ctx.fillStyle = '#f5b800'; ctx.fillRect(-1.8, -1.2, 3.4, 2.4);
    ctx.fillStyle = '#2b3a5a'; ctx.fillRect(-0.4, -1, 1.2, 1);
    ctx.fillStyle = '#e0a400'; ctx.fillRect(1.6, -0.3, 3.2, 0.6);
    ctx.fillStyle = '#444'; ctx.fillRect(4.6, -0.6, 0.8, 1.2);
    ctx.restore();
  }
  _ikona(ctx, znak, kol) {
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(0, 0, 10, 0, TAU); ctx.fill();
    ctx.strokeStyle = kol; ctx.lineWidth = 2; ctx.stroke();
    ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(znak, 0, 1);
  }

  rysujCele(m) {
    const ctx = this.ctx;
    ctx.lineWidth = Math.max(0.3, 1 / this.kamera.zoom);
    ctx.globalAlpha = 0.25;
    for (const p of m.pojazdy) {
      if (p.stacjonarny || p.uprzywilejowany) continue;
      const c = m.pobierzSkrzyzowanie(p.cel);
      ctx.strokeStyle = p.parKierowcy.kolor;
      ctx.beginPath(); ctx.moveTo(p.pozycjaX, p.pozycjaY); ctx.lineTo(c.pozycjaX, c.pozycjaY); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    const cele = new Map();
    for (const p of m.pojazdy) if (!p.uprzywilejowany) cele.set(p.cel, (cele.get(p.cel) || 0) + 1);
    for (const [id, n] of cele) {
      const c = m.pobierzSkrzyzowanie(id);
      ctx.fillStyle = 'rgba(106,63,208,0.8)';
      ctx.beginPath(); ctx.arc(c.pozycjaX, c.pozycjaY, 1.5 + Math.min(5, n * 0.5), 0, TAU); ctx.fill();
    }
  }

  rysujTrase(m, p) {
    const ctx = this.ctx;
    if (!p.pas && !p.krzywa) return;
    const pkt = [{ x: p.pozycjaX, y: p.pozycjaY }];
    if (!p.krzywa) pkt.push({ x: p.pas.x1, y: p.pas.y1 });
    for (let i = p.indeks + 1; i < p.trasa.length - 1; i++) {
      let l;
      if (i === p.indeks + 1 && p.krzywa) l = p.krzywa.pasDo;
      else if (i === p.indeks + 1 && p.nastepnyPas) l = p.nastepnyPas;
      else l = m.pasyMiedzy(p.trasa[i], p.trasa[i + 1])[0];
      if (!l) break;
      pkt.push({ x: l.x0, y: l.y0 }, { x: l.x1, y: l.y1 });
    }
    ctx.strokeStyle = 'rgba(106,63,208,0.8)';
    ctx.lineWidth = Math.max(1.2, 4 / this.kamera.zoom);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    pkt.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
    ctx.stroke();
    ctx.lineCap = 'butt';
    const c = m.pobierzSkrzyzowanie(p.cel);
    const r = Math.max(3, 9 / this.kamera.zoom);
    ctx.fillStyle = KOLORY.trasa;
    ctx.beginPath(); ctx.arc(c.pozycjaX, c.pozycjaY, r, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(c.pozycjaX, c.pozycjaY, r * 0.45, 0, TAU); ctx.fill();
    ctx.font = `bold ${r * 1.1}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillStyle = KOLORY.trasa;
    ctx.fillText('CEL', c.pozycjaX, c.pozycjaY - r * 1.2);
  }

  rysujPiesi(m, pogoda, t) {
    const ctx = this.ctx, z = this.kamera.zoom;
    if (z < 0.7) return;
    for (const p of m.piesi) {
      if (!this.widoczny(p.x - 2, p.y - 2, 4, 4)) continue;
      if (z < 2) {
        ctx.fillStyle = p.kolor; ctx.beginPath(); ctx.arc(p.x, p.y, 0.45, 0, TAU); ctx.fill();
        continue;
      }
      const typ = pogoda ? pogoda.wPunkcie(p.x, p.y) : 'slonecznie';
      Renderer.rysujPieszego(ctx, p, typ === 'deszcz' || typ === 'snieg');
    }
  }

  static rysujPieszego(ctx, p, parasol, kamizelka = false) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.kat || 0);
    ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.ellipse(0.15, 0.15, 0.35, 0.42, 0, 0, TAU); ctx.fill();
    const krok = p.stan === 'czeka' ? 0 : Math.sin(p.faza || 0) * 0.28;
    ctx.fillStyle = p.spodnie || '#333';
    ctx.beginPath(); ctx.ellipse(krok, -0.14, 0.17, 0.09, 0, 0, TAU); ctx.ellipse(-krok, 0.14, 0.17, 0.09, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = kamizelka ? '#c6ff00' : p.kolor;
    ctx.beginPath(); ctx.ellipse(0, 0, 0.2, 0.34, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = p.skora || '#f1c27d';
    ctx.beginPath(); ctx.arc(0, 0, 0.15, 0, TAU); ctx.fill();
    if (kamizelka) { ctx.fillStyle = '#1a237e'; ctx.beginPath(); ctx.arc(0, 0, 0.13, 0, TAU); ctx.fill(); }
    if (parasol) {
      ctx.fillStyle = p.parasol || '#1e88e5';
      ctx.beginPath(); ctx.arc(0.05, 0, 0.62, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 0.05;
      for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(0.05, 0); ctx.lineTo(0.05 + Math.cos(i * 1.57) * 0.62, Math.sin(i * 1.57) * 0.62); ctx.stroke(); }
    }
    ctx.restore();
  }

  rysujPojazdy(m, o, t) {
    const ctx = this.ctx, szczegoly = this.kamera.zoom > 1.1;
    const z = this.kamera.zoom;
    for (const p of m.pojazdy) {
      if (!this.widoczny(p.pozycjaX - 8, p.pozycjaY - 8, 16, 16)) continue;
      ctx.save();
      ctx.translate(p.pozycjaX, p.pozycjaY);
      ctx.rotate(p.katRysowania ?? p.kat);
      ctx.globalAlpha = Math.min(1, p.wiek * 2);
      if (p === o.wybrany) {
        ctx.strokeStyle = KOLORY.trasa; ctx.lineWidth = Math.max(0.5, 2 / z);
        sciezkaZaokraglona(ctx, -p.dlugosc / 2 - 1, -p.szerokosc / 2 - 1, p.dlugosc + 2, p.szerokosc + 2, 1.2);
        ctx.stroke();
      }
      Renderer.rysujKsztaltPojazdu(ctx, p.typPojazdu, p.kolor, p.dlugosc, p.szerokosc, {
        hamuje: p.przysp < -1, sygnal: p.sygnal && !p.zaparkowany ? true : p.zaparkowany, czas: t, rozbity: p.rozbity, awaryjne: p.rozbity || p.zaparkowany,
      }, szczegoly);
      if (o.pokazKierowcow && !p.uprzywilejowany) {
        ctx.rotate(-(p.katRysowania ?? p.kat));
        const r = Math.max(0.7, 2.5 / z);
        ctx.fillStyle = p.parKierowcy.kolor; ctx.strokeStyle = '#fff'; ctx.lineWidth = r * 0.3;
        ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
      if (p.uprzywilejowany && p.sygnal && !p.zaparkowany && z < 1.2) {
        const f = Math.sin(t * 12) > 0;
        ctx.fillStyle = f ? 'rgba(60,110,255,0.8)' : 'rgba(255,50,50,0.8)';
        ctx.beginPath(); ctx.arc(p.pozycjaX, p.pozycjaY, 4 / z, 0, TAU); ctx.fill();
      }
    }
    // dostawy na budowy (przeszkody typu "dostawa")
    for (const pas of m.pasy) {
      for (const q of pas.pojazdy) {
        if (!q.przeszkoda || q.typ !== 'dostawa') continue;
        const pt = pas.punkt(q.s - q.dlugosc / 2);
        if (!this.widoczny(pt.x - 6, pt.y - 6, 12, 12)) continue;
        ctx.save(); ctx.translate(pt.x + pas.nx * 0.6, pt.y + pas.ny * 0.6); ctx.rotate(pas.kat);
        Renderer.rysujKsztaltPojazdu(ctx, 'ciezarowka', '#f5b800', 8.5, 2.4, { awaryjne: true, czas: t }, szczegoly);
        ctx.restore();
      }
    }
  }

  rysujSygnalizacje(t) {
    const ctx = this.ctx, z = this.kamera.zoom;
    const miga = Math.sin(t * 6) > 0;
    for (const s of this._swiatla || []) {
      if (!this.widoczny(s.x - 4, s.y - 4, 8, 8)) continue;
      const policja = !!s.sk.policjant;
      const stan = policja ? (miga ? 'zolte' : null) : s.sg.stan;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.kat);
      if (z < 1.6) {
        ctx.fillStyle = '#2b2840'; ctx.beginPath(); ctx.arc(0, 0, 1.6, 0, TAU); ctx.fill();
        ctx.fillStyle = stan ? KOLORY.swiatla[stan] : '#555';
        ctx.beginPath(); ctx.arc(0, 0, 1.15, 0, TAU); ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(0,0,0,0.25)'; sciezkaZaokraglona(ctx, -0.55, -1.8, 1.7, 4, 0.45); ctx.fill();
        ctx.fillStyle = '#2b2840'; sciezkaZaokraglona(ctx, -0.85, -2, 1.7, 4, 0.45); ctx.fill();
        for (const [st, y] of [['czerwone', -1.25], ['zolte', 0], ['zielone', 1.25]]) {
          const akt = stan === st;
          if (akt) { ctx.globalAlpha = 0.45; ctx.drawImage(this._sprite[st === 'czerwone' ? 'czerwona' : st === 'zolte' ? 'zolta' : 'zielona'], -1.4, y - 1.4, 2.8, 2.8); ctx.globalAlpha = 1; }
          ctx.fillStyle = akt ? KOLORY.swiatla[st] : '#4a4660';
          ctx.beginPath(); ctx.arc(0, y, 0.5, 0, TAU); ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  rysujSluzbyNaMiejscu(zd, t) {
    if (!zd) return;
    const ctx = this.ctx;
    for (const w of zd.wypadki) {
      if (!this.widoczny(w.x - 30, w.y - 30, 60, 60)) continue;
      // odłamki
      for (let i = 0; i < 10; i++) {
        const h = hash01(w.id * 31 + i);
        ctx.fillStyle = i % 3 ? 'rgba(60,60,70,0.7)' : 'rgba(220,230,240,0.8)';
        ctx.fillRect(w.x + (h - 0.5) * 7, w.y + (hash01(h * 9) - 0.5) * 7, 0.35, 0.25);
      }
      // dym przy ciężkich wypadkach
      if (w.ciezkosc === 'ciezka' && w.stan !== 'akcja') {
        for (let i = 0; i < 4; i++) {
          const f = (t * 0.4 + i / 4) % 1;
          ctx.globalAlpha = 0.35 * (1 - f);
          ctx.drawImage(this._sprite.mgla, w.x - 3 + f * 6, w.y - 3 - f * 6, 4 + f * 8, 4 + f * 8);
        }
        ctx.globalAlpha = 1;
      }
      if (w.zabezpieczony && w.policjantPoz) {
        const kat = w.wezel && w.wezel.policjant ? (w.wezel.policjant.faza === 1 ? 0 : Math.PI / 2) : 0;
        Renderer.rysujPolicjanta(ctx, w.policjantPoz.x, w.policjantPoz.y, kat, t);
      }
      if (w.stan === 'akcja') {
        const k = w.jednostki.find(u => u.typPojazdu === 'karetka' && !u.usuniety);
        if (k) {
          for (let i = 0; i < 2; i++) Renderer.rysujPieszego(ctx, { x: w.x + 1.5 + i * 1.2, y: w.y + 1.2, kat: t * 0.3 + i, kolor: '#e53935', spodnie: '#263238', skora: '#f1c27d', faza: t * 3 + i }, false, false);
          ctx.fillStyle = '#ffffff'; ctx.fillRect(w.x + 1.2, w.y - 0.6, 2, 0.8);
        }
      }
    }
  }

  static rysujPolicjanta(ctx, x, y, kat, t) {
    ctx.save(); ctx.translate(x, y); ctx.scale(1.4, 1.4);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.arc(0.15, 0.15, 0.45, 0, TAU); ctx.fill();
    ctx.rotate(kat);
    ctx.strokeStyle = '#c6ff00'; ctx.lineWidth = 0.14; ctx.lineCap = 'round';
    const mach = Math.sin(t * 4) * 0.4;
    ctx.beginPath(); ctx.moveTo(0, 0.2); ctx.lineTo(0.75, 0.2 + mach); ctx.moveTo(0, -0.2); ctx.lineTo(-0.75, -0.2 - mach); ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.fillStyle = '#c6ff00'; ctx.beginPath(); ctx.ellipse(0, 0, 0.22, 0.36, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(0, 0, 0.16, 0, TAU); ctx.fill();
    ctx.fillStyle = '#1a237e'; ctx.beginPath(); ctx.arc(0, 0, 0.09, 0, TAU); ctx.fill();
    ctx.restore();
  }

  rysujZnacznikiWypadkow(zd, t) {
    if (!zd) return;
    const ctx = this.ctx, z = this.kamera.zoom;
    for (const w of zd.wypadki) {
      if (!this.widoczny(w.x - 50, w.y - 50, 100, 100)) continue;
      const puls = (t * 1.2) % 1;
      ctx.save(); ctx.translate(w.x, w.y); ctx.scale(1 / z, 1 / z);
      ctx.strokeStyle = `rgba(229,57,53,${1 - puls})`; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, 14 + puls * 22, 0, TAU); ctx.stroke();
      ctx.translate(0, -26);
      ctx.fillStyle = w.zabezpieczony ? '#ff8a00' : '#e53935';
      ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(11, 8); ctx.lineTo(-11, 8); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold 12px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('!', 0, 2);
      ctx.restore();
    }
  }

  rysujPodswietlenie(m, d) {
    const ctx = this.ctx;
    const A = m.pobierzSkrzyzowanie(d.idSkrzyzowaniaA), B = m.pobierzSkrzyzowanie(d.idSkrzyzowaniaB);
    ctx.strokeStyle = 'rgba(255,138,0,0.55)'; ctx.lineWidth = d.szerokosc + 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(A.pozycjaX, A.pozycjaY); ctx.lineTo(B.pozycjaX, B.pozycjaY); ctx.stroke();
    ctx.lineCap = 'butt';
  }

  /* ================= pogoda ================= */
  _prostokatEkranu(o) {
    const a = this.swiatNaEkran(o.x, o.y), b = this.swiatNaEkran(o.x + o.w, o.y + o.h);
    const x0 = Math.max(0, a.x), y0 = Math.max(0, a.y), x1 = Math.min(this.szer, b.x), y1 = Math.min(this.wys, b.y);
    if (x1 <= x0 || y1 <= y0) return null;
    return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
  }

  rysujPogodePodloze(m, pogoda, t) {
    const ctx = this.ctx;
    for (const o of pogoda.obszary(m)) {
      if (!this.widoczny(o.x, o.y, o.w, o.h)) continue;
      let kol = null;
      if (o.typ === 'deszcz') kol = 'rgba(25,45,85,0.17)';
      else if (o.typ === 'snieg') kol = 'rgba(248,250,255,0.5)';
      else if (o.typ === 'oblodzenie') kol = 'rgba(205,232,255,0.36)';
      else if (o.typ === 'mgla') kol = 'rgba(200,204,212,0.12)';
      if (!kol) continue;
      ctx.fillStyle = kol;
      ctx.fillRect(o.x, o.y, o.w, o.h);
    }
  }

  rysujPogodeNad(m, pogoda, t) {
    const ctx = this.ctx, dpr = this.dpr;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const obsz = pogoda.obszary(m);
    for (const o of obsz) {
      if (o.typ === 'slonecznie') continue;
      const r = this._prostokatEkranu(o);
      if (!r) continue;
      // nie rysuj efektu globalnego tam, gdzie jest strefa o innej pogodzie – wystarczy przybliżenie: rysuj wszystko, strefy później nadpisują
      ctx.save();
      ctx.beginPath(); ctx.rect(r.x0, r.y0, r.w, r.h); ctx.clip();
      if (o.typ === 'deszcz') {
        const n = Math.min(900, Math.floor((r.w * r.h) / 1400));
        ctx.strokeStyle = 'rgba(200,215,240,0.55)'; ctx.lineWidth = 1;
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          const x = r.x0 + ((hash01(i + o.id * 1000) * r.w + t * 90) % r.w);
          const y = r.y0 + ((hash01(i * 1.7 + 3 + o.id) * r.h + t * 620 * (0.8 + hash01(i) * 0.4)) % r.h);
          ctx.moveTo(x, y); ctx.lineTo(x - 3, y + 13);
        }
        ctx.stroke();
        ctx.strokeStyle = 'rgba(220,230,255,0.35)';
        ctx.beginPath();
        for (let i = 0; i < n / 6; i++) {
          const f = (t * 2 + hash01(i * 3.3)) % 1;
          const x = r.x0 + hash01(i * 5.1 + Math.floor(t * 2 + hash01(i * 3.3))) * r.w, y = r.y0 + hash01(i * 7.7 + Math.floor(t * 2 + hash01(i * 3.3))) * r.h;
          ctx.moveTo(x + 4 * f, y); ctx.arc(x, y, 4 * f, 0, TAU);
        }
        ctx.stroke();
      } else if (o.typ === 'snieg') {
        const n = Math.min(700, Math.floor((r.w * r.h) / 1800));
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          const rr = 1 + hash01(i * 2.1) * 2;
          const x = r.x0 + ((hash01(i + 9) * r.w + Math.sin(t * 0.8 + i) * 12 + t * 15) % r.w + r.w) % r.w;
          const y = r.y0 + ((hash01(i * 3.7) * r.h + t * (35 + rr * 15)) % r.h);
          ctx.moveTo(x + rr, y); ctx.arc(x, y, rr, 0, TAU);
        }
        ctx.fill();
      } else if (o.typ === 'oblodzenie') {
        const n = Math.min(300, Math.floor((r.w * r.h) / 3000));
        for (let i = 0; i < n; i++) {
          const a = Math.max(0, Math.sin(t * 3 + i * 1.3));
          if (a < 0.6) continue;
          ctx.fillStyle = `rgba(255,255,255,${(a - 0.6) * 2.2})`;
          const x = r.x0 + hash01(i * 4.1) * r.w, y = r.y0 + hash01(i * 6.3) * r.h;
          ctx.fillRect(x - 2, y - 0.5, 4, 1); ctx.fillRect(x - 0.5, y - 2, 1, 4);
        }
      } else if (o.typ === 'mgla') {
        ctx.fillStyle = 'rgba(222,225,232,0.48)';
        ctx.fillRect(r.x0, r.y0, r.w, r.h);
        const n = Math.min(40, Math.floor((r.w * r.h) / 30000) + 4);
        ctx.globalAlpha = 0.45;
        for (let i = 0; i < n; i++) {
          const rr = 120 + hash01(i * 3) * 180;
          const x = r.x0 + ((hash01(i) * (r.w + 2 * rr) + t * 8 * (0.5 + hash01(i * 7))) % (r.w + 2 * rr)) - rr;
          const y = r.y0 + hash01(i * 5.5) * r.h;
          ctx.drawImage(this._sprite.mgla, x - rr, y - rr * 0.6, rr * 2, rr * 1.2);
        }
        ctx.globalAlpha = 1;
      }
      ctx.restore();
    }
    ctx.restore();
  }

  rysujStrefy(pogoda) {
    const ctx = this.ctx, z = this.kamera.zoom;
    for (const s of pogoda.strefy) {
      ctx.strokeStyle = 'rgba(106,63,208,0.9)'; ctx.lineWidth = 2 / z; ctx.setLineDash([8 / z, 5 / z]);
      ctx.strokeRect(s.x, s.y, s.w, s.h);
      ctx.setLineDash([]);
      ctx.save(); ctx.translate(s.x, s.y); ctx.scale(1 / z, 1 / z);
      const tekst = `${KONFIG.pogoda[s.typ].ikona} ${KONFIG.pogoda[s.typ].nazwa}`;
      ctx.font = 'bold 12px system-ui, sans-serif';
      const w = ctx.measureText(tekst).width + 12;
      ctx.fillStyle = 'rgba(106,63,208,0.92)'; sciezkaZaokraglona(ctx, 4, 4, w, 20, 6); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillText(tekst, 10, 14.5);
      ctx.restore();
    }
  }

  /* ================= noc ================= */
  rysujNoc(m, ciemnosc, o, t) {
    const ctx = this.ctx, k = this.kamera, dpr = this.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = `rgba(8,12,38,${ciemnosc})`;
    ctx.fillRect(0, 0, this.szer, this.wys);
    ctx.setTransform(dpr * k.zoom, 0, 0, dpr * k.zoom, dpr * (this.szer / 2 - k.x * k.zoom), dpr * (this.wys / 2 - k.y * k.zoom));
    ctx.globalCompositeOperation = 'lighter';
    const a = Math.min(1, ciemnosc * 1.5);
    const S = this._sprite;
    ctx.globalAlpha = 0.55 * a;
    for (const l of m.latarnie) {
      if (!this.widoczny(l.x - 10, l.y - 10, 20, 20)) continue;
      ctx.drawImage(S.ciepla, l.x - 9, l.y - 9, 18, 18);
    }
    ctx.globalAlpha = 0.45 * Narzedzia.ogranicz((ciemnosc - 0.12) / 0.4, 0, 1);
    for (const w of this._okna) {
      if (!this.widoczny(w.x - 5, w.y - 5, 10, 10)) continue;
      ctx.drawImage(S.ciepla, w.x - w.r, w.y - w.r, w.r * 2, w.r * 2);
    }
    for (const p of m.pojazdy) {
      if (!this.widoczny(p.pozycjaX - 25, p.pozycjaY - 25, 50, 50) || p.rozbity) continue;
      const kat = p.katRysowania ?? p.kat, c = Math.cos(kat), s = Math.sin(kat);
      const fx = p.pozycjaX + c * p.dlugosc / 2, fy = p.pozycjaY + s * p.dlugosc / 2;
      ctx.globalAlpha = 0.3 * a;
      ctx.save(); ctx.translate(fx, fy); ctx.rotate(kat);
      ctx.drawImage(S.stozek, 0, -4, 14, 8);
      ctx.restore();
      ctx.globalAlpha = 0.6 * a;
      ctx.drawImage(S.biala, fx - 1.2, fy - 1.2, 2.4, 2.4);
      const bx = p.pozycjaX - c * p.dlugosc / 2, by = p.pozycjaY - s * p.dlugosc / 2;
      ctx.drawImage(S.czerwona, bx - 1.3, by - 1.3, 2.6, 2.6);
    }
    ctx.globalAlpha = 0.7 * a;
    for (const s of this._swiatla || []) {
      if (!this.widoczny(s.x - 5, s.y - 5, 10, 10)) continue;
      const st = s.sg.stan;
      ctx.drawImage(S[st === 'czerwone' ? 'czerwona' : st === 'zolte' ? 'zolta' : 'zielona'], s.x - 3, s.y - 3, 6, 6);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    // światła błyskowe służb zawsze widoczne
    this._rysujBlyski(m, t, true);
  }

  _rysujBlyski(m, t) {
    const ctx = this.ctx, S = this._sprite;
    ctx.globalCompositeOperation = 'lighter';
    for (const p of m.pojazdy) {
      if (!this.widoczny(p.pozycjaX - 15, p.pozycjaY - 15, 30, 30)) continue;
      if (p.uprzywilejowany && (p.sygnal || p.zaparkowany)) {
        const f = Math.sin(t * 14 + p.id) > 0;
        ctx.globalAlpha = 0.8;
        ctx.drawImage(f ? S.niebieska : (p.typPojazdu === 'policja' ? S.czerwona : S.niebieska), p.pozycjaX - 6, p.pozycjaY - 6, 12, 12);
      } else if (p.rozbity && Math.sin(t * 5 + p.id) > 0) {
        ctx.globalAlpha = 0.6;
        ctx.drawImage(S.pomaranczowa, p.pozycjaX - 4, p.pozycjaY - 4, 8, 8);
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  /* ================= kształt pojazdu ================= */
  static rysujKsztaltPojazdu(ctx, typ, kolor, L, W, st = {}, szczegoly = true) {
    const Z = Narzedzia;
    const r = Math.min(W * 0.35, typ === 'autobus' || typ === 'ciezarowka' || typ === 'straz' ? 0.45 : 0.7);
    ctx.fillStyle = 'rgba(20,10,50,0.3)';
    sciezkaZaokraglona(ctx, -L / 2 + 0.3, -W / 2 + 0.35, L, W, r); ctx.fill();
    const baza = st.rozbity ? Z.przyciemnij(kolor, 0.3) : kolor;
    ctx.fillStyle = Z.przyciemnij(baza, 0.22);
    sciezkaZaokraglona(ctx, -L / 2, -W / 2, L, W, r); ctx.fill();
    ctx.fillStyle = baza;
    sciezkaZaokraglona(ctx, -L / 2 + 0.08, -W / 2 + 0.16, L - 0.16, W - 0.32, r * 0.9); ctx.fill();
    if (!szczegoly) {
      if (st.sygnal && (typ === 'karetka' || typ === 'policja' || typ === 'straz')) {
        ctx.fillStyle = Math.sin((st.czas || 0) * 14) > 0 ? '#3a6bff' : '#ff3030';
        ctx.fillRect(-0.4, -W / 2 + 0.2, 0.8, W - 0.4);
      }
      return;
    }
    const szyba = '#25304a';
    const blyskSzyby = 'rgba(255,255,255,0.22)';
    if (typ === 'autobus') {
      ctx.fillStyle = szyba; ctx.fillRect(-L / 2 + 0.6, -W / 2 + 0.1, L - 1.4, 0.35); ctx.fillRect(-L / 2 + 0.6, W / 2 - 0.45, L - 1.4, 0.35);
      ctx.fillStyle = Z.rozjasnij(baza, 0.3); ctx.fillRect(-L / 2 + 0.7, -W / 2 + 0.5, L - 1.8, W - 1.0);
      ctx.fillStyle = szyba; ctx.fillRect(L / 2 - 0.75, -W / 2 + 0.25, 0.6, W - 0.5);
      ctx.fillStyle = 'rgba(70,70,90,0.35)';
      for (let x = -L / 2 + 1.6; x < L / 2 - 2; x += 3.2) ctx.fillRect(x, -0.4, 1.3, 0.8);
    } else if (typ === 'ciezarowka') {
      const kab = Math.min(2.2, L * 0.28);
      ctx.fillStyle = Z.rozjasnij(baza, 0.12); ctx.fillRect(L / 2 - kab, -W / 2 + 0.15, kab - 0.1, W - 0.3);
      ctx.fillStyle = szyba; ctx.fillRect(L / 2 - 0.55, -W / 2 + 0.3, 0.4, W - 0.6);
      ctx.fillStyle = '#f1f1f4'; ctx.fillRect(-L / 2 + 0.1, -W / 2 + 0.08, L - kab - 0.35, W - 0.16);
      ctx.strokeStyle = 'rgba(0,0,0,0.15)'; ctx.lineWidth = 0.08;
      for (let x = -L / 2 + 1; x < L / 2 - kab; x += 1) { ctx.beginPath(); ctx.moveTo(x, -W / 2 + 0.1); ctx.lineTo(x, W / 2 - 0.1); ctx.stroke(); }
    } else if (typ === 'straz') {
      ctx.fillStyle = szyba; ctx.fillRect(L / 2 - 0.8, -W / 2 + 0.25, 0.6, W - 0.5);
      ctx.fillStyle = '#c9c9d2'; ctx.fillRect(-L / 2 + 0.8, -0.55, L - 2.6, 1.1);
      ctx.strokeStyle = '#8a8a96'; ctx.lineWidth = 0.1;
      for (let x = -L / 2 + 1; x < L / 2 - 1.8; x += 0.6) { ctx.beginPath(); ctx.moveTo(x, -0.55); ctx.lineTo(x, 0.55); ctx.stroke(); }
      ctx.fillStyle = '#ffffff'; ctx.fillRect(-L / 2 + 0.2, -W / 2 + 0.05, L - 0.4, 0.14); ctx.fillRect(-L / 2 + 0.2, W / 2 - 0.19, L - 0.4, 0.14);
    } else {
      const dach = Z.rozjasnij(baza, 0.16);
      ctx.fillStyle = szyba;
      ctx.beginPath();
      ctx.moveTo(L * 0.1, -W / 2 + 0.22); ctx.lineTo(L * 0.3, -W / 2 + 0.32); ctx.lineTo(L * 0.3, W / 2 - 0.32); ctx.lineTo(L * 0.1, W / 2 - 0.22); ctx.closePath(); ctx.fill();
      ctx.fillStyle = blyskSzyby; ctx.fillRect(L * 0.16, -W / 2 + 0.4, L * 0.05, W * 0.35);
      ctx.fillStyle = szyba;
      ctx.beginPath();
      ctx.moveTo(-L * 0.38, -W / 2 + 0.3); ctx.lineTo(-L * 0.26, -W / 2 + 0.26); ctx.lineTo(-L * 0.26, W / 2 - 0.26); ctx.lineTo(-L * 0.38, W / 2 - 0.3); ctx.closePath(); ctx.fill();
      ctx.fillStyle = dach;
      const dl = typ === 'sportowy' ? 0.3 : 0.38;
      sciezkaZaokraglona(ctx, -L * 0.26, -W / 2 + 0.3, L * dl, W - 0.6, 0.3); ctx.fill();
      ctx.fillStyle = Z.przyciemnij(baza, 0.3);
      ctx.fillRect(L * 0.2, -W / 2 - 0.12, 0.25, 0.16); ctx.fillRect(L * 0.2, W / 2 - 0.04, 0.25, 0.16);
      if (typ === 'sportowy') {
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.fillRect(-L / 2 + 0.2, -0.3, L - 0.4, 0.2); ctx.fillRect(-L / 2 + 0.2, 0.1, L - 0.4, 0.2);
      } else if (typ === 'suv') {
        ctx.strokeStyle = 'rgba(30,30,40,0.6)'; ctx.lineWidth = 0.12;
        ctx.beginPath(); ctx.moveTo(-L * 0.22, -W / 2 + 0.5); ctx.lineTo(L * 0.08, -W / 2 + 0.5); ctx.moveTo(-L * 0.22, W / 2 - 0.5); ctx.lineTo(L * 0.08, W / 2 - 0.5); ctx.stroke();
      } else if (typ === 'policja') {
        ctx.fillStyle = '#ffffff'; ctx.fillRect(-L * 0.26, -W / 2 + 0.3, L * 0.38, W - 0.6);
        ctx.fillStyle = '#ffffff'; ctx.fillRect(-L / 2 + 0.3, -W / 2 + 0.08, L - 0.6, 0.12); ctx.fillRect(-L / 2 + 0.3, W / 2 - 0.2, L - 0.6, 0.12);
      } else if (typ === 'karetka') {
        ctx.fillStyle = '#fbfbf5'; ctx.fillRect(-L / 2 + 0.2, -W / 2 + 0.2, L * 0.72, W - 0.4);
        ctx.fillStyle = '#e53935'; ctx.fillRect(-L / 2 + 0.1, -W / 2 + 0.04, L - 0.2, 0.18); ctx.fillRect(-L / 2 + 0.1, W / 2 - 0.22, L - 0.2, 0.18);
        ctx.fillRect(-L * 0.18, -0.5, 1.4, 0.4); ctx.fillRect(-L * 0.18 + 0.5, -0.95, 0.4, 1.3);
      }
    }
    if (typ === 'karetka' || typ === 'policja' || typ === 'straz') {
      const on = st.sygnal;
      const f = Math.sin((st.czas || 0) * 14) > 0;
      const x = typ === 'straz' ? L / 2 - 1.1 : typ === 'karetka' ? L * 0.24 : -L * 0.05;
      ctx.fillStyle = on ? (f ? '#3a6bff' : '#1b2f7a') : '#344';
      ctx.fillRect(x - 0.22, -W / 2 + 0.25, 0.44, W / 2 - 0.25);
      ctx.fillStyle = on ? (f ? (typ === 'policja' ? '#5a1010' : '#1b2f7a') : (typ === 'policja' ? '#ff3030' : '#3a6bff')) : '#344';
      ctx.fillRect(x - 0.22, 0, 0.44, W / 2 - 0.25);
    }
    // światła
    ctx.fillStyle = '#fff6c2';
    ctx.fillRect(L / 2 - 0.22, -W / 2 + 0.2, 0.22, 0.42); ctx.fillRect(L / 2 - 0.22, W / 2 - 0.62, 0.22, 0.42);
    ctx.fillStyle = st.hamuje ? '#ff2a2a' : '#8f2232';
    ctx.fillRect(-L / 2, -W / 2 + 0.2, 0.2, 0.42); ctx.fillRect(-L / 2, W / 2 - 0.62, 0.2, 0.42);
    if (st.awaryjne && Math.sin((st.czas || 0) * 6) > 0) {
      ctx.fillStyle = '#ffa000';
      for (const [x, y] of [[L / 2 - 0.2, -W / 2 + 0.05], [L / 2 - 0.2, W / 2 - 0.25], [-L / 2, -W / 2 + 0.05], [-L / 2, W / 2 - 0.25]]) ctx.fillRect(x, y, 0.2, 0.2);
    }
    if (st.rozbity) {
      ctx.fillStyle = 'rgba(30,30,30,0.55)';
      ctx.beginPath(); ctx.moveTo(L / 2, -W / 2); ctx.lineTo(L / 2 - 0.9, -W / 2); ctx.lineTo(L / 2 - 0.4, -0.1); ctx.lineTo(L / 2, 0.2); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 0.08;
      ctx.beginPath(); ctx.moveTo(L * 0.12, -W / 2 + 0.3); ctx.lineTo(L * 0.22, 0); ctx.lineTo(L * 0.15, W / 2 - 0.4); ctx.stroke();
    }
  }
}
