'use strict';
/**
 * Widok3D – widok z perspektywy pieszego (wysokość oczu 1,7 m), włączany przy maksymalnym przybliżeniu.
 * Własny silnik 3D na Canvas 2D: rzutowanie perspektywiczne, przycinanie płaszczyzną bliską,
 * algorytm malarza, mgła odległości, oświetlenie dzień/noc i efekty pogody.
 * Sterowanie: W/S/A/D lub strzałki – chodzenie, przeciąganie myszą – rozglądanie, Shift – bieg, kółko/Esc – wyjście.
 */
class Widok3D {
  constructor() {
    this.aktywny = false;
    this.obs = { x: 0, y: 0, yaw: 0, pitch: -0.04 };
    this.wysOczu = 1.7;
    this.fov = 72 * Math.PI / 180;
    this.klawisze = new Set();
    this._kolory = new Map();
    this._gwiazdy = Array.from({ length: 140 }, (_, i) => ({ a: hash01(i * 3.3) * TAU, e: 0.05 + hash01(i * 7.1) * 0.9, j: 0.4 + hash01(i * 1.9) * 0.6 }));
  }

  wejdz(renderer, miasto, x, y) {
    this.renderer = renderer;
    // ustaw obserwatora na najbliższym chodniku
    let najl = null, min = Infinity;
    for (const d of miasto.drogi) {
      if (!d.maChodnik) continue;
      const A = miasto.pobierzSkrzyzowanie(d.idSkrzyzowaniaA), B = miasto.pobierzSkrzyzowanie(d.idSkrzyzowaniaB);
      const r = Narzedzia.rzutNaOdcinek(x, y, A.pozycjaX, A.pozycjaY, B.pozycjaX, B.pozycjaY);
      if (r.d < min) { min = r.d; najl = { d, A, B, r }; }
    }
    if (najl && min < 60) {
      const { d, A, B, r } = najl;
      let ux = B.pozycjaX - A.pozycjaX, uy = B.pozycjaY - A.pozycjaY;
      const L = Math.hypot(ux, uy); ux /= L; uy /= L;
      const nx = -uy, ny = ux;
      const strona = (x - r.x) * nx + (y - r.y) * ny >= 0 ? 1 : -1;
      const off = d.szerokosc / 2 + KONFIG.szerokoscChodnika / 2;
      const t = Narzedzia.ogranicz(r.t, (A.cofniecie + 4) / L, 1 - (B.cofniecie + 4) / L);
      this.obs.x = A.pozycjaX + ux * L * t + nx * off * strona;
      this.obs.y = A.pozycjaY + uy * L * t + ny * off * strona;
      this.obs.yaw = Math.atan2(uy, ux) + (strona > 0 ? 0.35 : -0.35);
    } else { this.obs.x = x; this.obs.y = y; }
    this.obs.pitch = -0.04;
    this.aktywny = true;
  }

  wyjdz() { this.aktywny = false; this.klawisze.clear(); }

  obroc(dx, dy) {
    this.obs.yaw += dx * 0.0045;
    this.obs.pitch = Narzedzia.ogranicz(this.obs.pitch - dy * 0.0035, -0.7, 0.6);
  }

  aktualizuj(dt, miasto) {
    const k = this.klawisze;
    if (!k.size) return;
    const bieg = k.has('Shift') ? 6 : 1.8;
    let f = 0, s = 0;
    if (k.has('w') || k.has('ArrowUp')) f += 1;
    if (k.has('s') || k.has('ArrowDown')) f -= 1;
    if (k.has('a')) s -= 1;
    if (k.has('d')) s += 1;
    if (k.has('ArrowLeft') || k.has('q')) this.obs.yaw -= dt * 1.6;
    if (k.has('ArrowRight') || k.has('e')) this.obs.yaw += dt * 1.6;
    if (!f && !s) return;
    const c = Math.cos(this.obs.yaw), si = Math.sin(this.obs.yaw);
    const dx = (c * f - si * s) * bieg * dt, dy = (si * f + c * s) * bieg * dt;
    const nx = Narzedzia.ogranicz(this.obs.x + dx, 1, miasto.szerokosc - 1), ny = Narzedzia.ogranicz(this.obs.y + dy, 1, miasto.wysokosc - 1);
    const wBud = (x, y) => this.renderer._siatka.zapytaj(x - 1, y - 1, x + 1, y + 1).some(e => e.t === 'b' && x > e.o.x - 0.4 && x < e.o.x + e.o.w + 0.4 && y > e.o.y - 0.4 && y < e.o.y + e.o.h + 0.4);
    if (!wBud(nx, ny)) { this.obs.x = nx; this.obs.y = ny; }
    else if (!wBud(nx, this.obs.y)) this.obs.x = nx;
    else if (!wBud(this.obs.x, ny)) this.obs.y = ny;
  }

  /* ================= kolory ================= */
  _rgb(hex) {
    let c = this._kolory.get(hex);
    if (!c) { c = Narzedzia.rgb(hex); this._kolory.set(hex, c); }
    return c;
  }
  /** Kolor z cieniowaniem, oświetleniem i mgłą. */
  _kol(hex, cien, odl, emisja = false) {
    const [r, g, b] = this._rgb(hex);
    const sw = emisja ? 1 : this._swiatlo * cien;
    const f = Narzedzia.ogranicz((odl - this._mglaOd) / (this._mglaDo - this._mglaOd), 0, 1);
    const m = this._mglaRgb;
    return `rgb(${(r * sw * (1 - f) + m[0] * f) | 0},${(g * sw * (1 - f) + m[1] * f) | 0},${(b * sw * (1 - f) + m[2] * f) | 0})`;
  }

  /* ================= rzutowanie ================= */
  _kam(x, y, z) {
    const dx = x - this.obs.x, dy = y - this.obs.y, dz = z - this.wysOczu;
    const X = dx * this._rx + dy * this._ry;
    const Zf = dx * this._fx + dy * this._fy;
    return [X, dz * this._cp - Zf * this._sp, Zf * this._cp + dz * this._sp];
  }
  _rzut(c) { return [this._W2 + (c[0] / c[2]) * this._F, this._H2 - (c[1] / c[2]) * this._F]; }

  _przytnij(pk) {
    const N = 0.25, wyn = [];
    for (let i = 0; i < pk.length; i++) {
      const a = pk[i], b = pk[(i + 1) % pk.length];
      const ia = a[2] >= N, ib = b[2] >= N;
      if (ia) wyn.push(a);
      if (ia !== ib) {
        const t = (N - a[2]) / (b[2] - a[2]);
        wyn.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, N]);
      }
    }
    return wyn;
  }

  /** Rysuje wielokąt w świecie (punkty [x,y,z]). */
  _wielokat(pts, kolor) {
    const ctx = this.ctx;
    let pk = pts.map(p => this._kam(p[0], p[1], p[2]));
    let przed = 0;
    for (const c of pk) if (c[2] >= 0.25) przed++;
    if (!przed) return;
    if (przed < pk.length) pk = this._przytnij(pk);
    if (pk.length < 3) return;
    ctx.fillStyle = kolor;
    ctx.beginPath();
    for (let i = 0; i < pk.length; i++) {
      const s = this._rzut(pk[i]);
      if (i) ctx.lineTo(s[0], s[1]); else ctx.moveTo(s[0], s[1]);
    }
    ctx.closePath();
    ctx.fill();
  }

  _odl(x, y) { return Math.hypot(x - this.obs.x, y - this.obs.y); }
  _wPolu(x, y, r) {
    const dx = x - this.obs.x, dy = y - this.obs.y;
    const zf = dx * this._fx + dy * this._fy;
    if (zf < -r - 1) return false;
    const X = Math.abs(dx * this._rx + dy * this._ry);
    return X - r < (Math.max(zf, 0) + r) * this._tanPol * 1.15 + 2;
  }

  /** Prostopadłościan obrócony o kąt (środek cx,cy). */
  _pudlo(cx, cy, kat, dl, sz, z0, z1, kBok, kGora, odl) {
    const c = Math.cos(kat), s = Math.sin(kat), hx = dl / 2, hy = sz / 2;
    const P = [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]].map(([a, b]) => [cx + a * c - b * s, cy + a * s + b * c]);
    const sciany = [];
    for (let i = 0; i < 4; i++) {
      const A = P[i], B = P[(i + 1) % 4];
      const ex = B[0] - A[0], ey = B[1] - A[1];
      const nx = ey, ny = -ex;
      const mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2;
      if ((this.obs.x - mx) * nx + (this.obs.y - my) * ny <= 0) continue;
      const nl = Math.hypot(nx, ny) || 1;
      const cien = 0.68 + 0.32 * ((nx / nl) * this._slonce[0] + (ny / nl) * this._slonce[1]);
      sciany.push({ d: this._odl(mx, my), pts: [[A[0], A[1], z0], [B[0], B[1], z0], [B[0], B[1], z1], [A[0], A[1], z1]], cien, A, B });
    }
    sciany.sort((a, b) => b.d - a.d);
    for (const f of sciany) this._wielokat(f.pts, this._kol(kBok, f.cien, odl));
    if (z1 < this.wysOczu && kGora) this._wielokat(P.map(p => [p[0], p[1], z1]), this._kol(kGora, 1.05, odl));
    return sciany;
  }

  _sprite(x, y, z, r, kolor, alfa = 1) {
    const c = this._kam(x, y, z);
    if (c[2] < 0.3) return;
    const s = this._rzut(c), rr = (r / c[2]) * this._F;
    if (rr < 0.4) return;
    const ctx = this.ctx;
    ctx.globalAlpha = alfa;
    ctx.fillStyle = kolor;
    ctx.beginPath(); ctx.arc(s[0], s[1], rr, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
  }
  _blask(x, y, z, r, img, alfa) {
    const c = this._kam(x, y, z);
    if (c[2] < 0.3) return;
    const s = this._rzut(c), rr = Narzedzia.ogranicz((r / c[2]) * this._F, 1.5, 55);
    const ctx = this.ctx;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alfa;
    ctx.drawImage(img, s[0] - rr, s[1] - rr, rr * 2, rr * 2);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  /* ================= klatka ================= */
  rysuj(ctx, W, H, dpr, miasto, o) {
    this.ctx = ctx;
    const R = this.renderer;
    const ob = this.obs;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this._W2 = W / 2; this._H2 = H / 2;
    this._F = (W / 2) / Math.tan(this.fov / 2);
    this._tanPol = Math.tan(this.fov / 2) * Math.max(1, W / H) * 0.75 + 0.2;
    this._fx = Math.cos(ob.yaw); this._fy = Math.sin(ob.yaw);
    this._rx = -this._fy; this._ry = this._fx;
    this._cp = Math.cos(ob.pitch); this._sp = Math.sin(ob.pitch);
    this._slonce = [0.55, 0.83];
    const t = o.czas || 0;
    const swiatlo = o.zegar ? o.zegar.swiatlo : 1;
    this._swiatlo = 0.3 + 0.7 * swiatlo;
    const typPog = o.pogoda ? o.pogoda.wPunkcie(ob.x, ob.y) : 'slonecznie';
    const pog = KONFIG.pogoda[typPog];
    this._pogoda = typPog;

    // niebo i mgła
    const dzienGora = typPog === 'slonecznie' ? '#5f9ff5' : '#8a93a4', dzienHor = typPog === 'slonecznie' ? '#d4e6ff' : '#cdd2db';
    const nocGora = '#050819', nocHor = '#1c2448';
    const zmierzch = swiatlo > 0 && swiatlo < 1 ? 1 - Math.abs(swiatlo - 0.5) * 2 : 0;
    let gora = Narzedzia.mieszaj(nocGora, dzienGora, swiatlo), hor = Narzedzia.mieszaj(nocHor, dzienHor, swiatlo);
    if (zmierzch > 0 && typPog === 'slonecznie') hor = Narzedzia.mieszaj(hor, '#ff9a62', zmierzch * 0.7);
    if (typPog === 'mgla') { gora = Narzedzia.mieszaj(gora, hor, 0.7); }
    this._mglaRgb = this._rgb(hor);
    this._mglaDo = 25 + 420 * Math.pow(pog.widocznosc, 1.5);
    this._mglaOd = this._mglaDo * 0.22;
    const zasieg = Math.min(this._mglaDo + 10, 330);

    const yHor = this._H2 + this._F * Math.tan(ob.pitch);
    const gN = ctx.createLinearGradient(0, 0, 0, Math.max(1, yHor));
    gN.addColorStop(0, gora); gN.addColorStop(1, hor);
    ctx.fillStyle = gN; ctx.fillRect(0, 0, W, Math.max(0, yHor) + 1);
    if (swiatlo < 0.5 && typPog !== 'mgla' && typPog !== 'deszcz') {
      ctx.fillStyle = '#ffffff';
      for (const g of this._gwiazdy) {
        let da = ((g.a - ob.yaw + Math.PI) % TAU + TAU) % TAU - Math.PI;
        if (Math.abs(da) > this.fov / 2 + 0.1) continue;
        const x = this._W2 + Math.tan(da) * this._F, y = yHor - Math.tan(g.e) * this._F;
        if (y > yHor) continue;
        ctx.globalAlpha = (0.5 - swiatlo) * 2 * g.j * (0.7 + 0.3 * Math.sin(t * 2 + g.a * 10));
        ctx.fillRect(x, y, 1.6, 1.6);
      }
      ctx.globalAlpha = 1;
    }
    // ziemia
    const kTrawy = typPog === 'snieg' ? '#eef2f7' : typPog === 'oblodzenie' ? '#c9dccf' : typPog === 'deszcz' ? '#6fa957' : '#7dbb5c';
    const gZ = ctx.createLinearGradient(0, yHor, 0, H);
    gZ.addColorStop(0, hor); gZ.addColorStop(0.08, this._kol(kTrawy, 0.95, this._mglaDo * 0.7)); gZ.addColorStop(1, this._kol(kTrawy, 1, 5));
    ctx.fillStyle = gZ; ctx.fillRect(0, Math.min(H, yHor), W, H - yHor + 1);

    const el = R._siatka.zapytaj(ob.x - zasieg, ob.y - zasieg, ob.x + zasieg, ob.y + zasieg);
    const grupy = { b: [], t: [], o: [], p: [], s: [], d: [], w: [] };
    for (const e of el) grupy[e.t].push(e);

    this._rysujPodloze(grupy, typPog, zasieg);
    this._rysujObiekty(grupy, miasto, o, t, typPog, zasieg, swiatlo);
    this._rysujPogode(ctx, W, H, typPog, t, yHor);
    this._rysujHud(ctx, W, H, miasto, o, typPog);
  }

  _kolAsfaltu(typ) { return typ === 'snieg' ? '#8f929c' : typ === 'oblodzenie' ? '#7f8a99' : typ === 'deszcz' ? '#3b3b46' : '#4c4c58'; }

  _rysujPodloze(g, typPog, zasieg) {
    const ob = this.obs, ch = KONFIG.szerokoscChodnika;
    const kAsf = this._kolAsfaltu(typPog);
    const kCh = typPog === 'snieg' ? '#f2f4f8' : '#d9cfb6';
    const snieg = typPog === 'snieg';
    const kObsz = { bloki: '#93c770', domy: '#8fc86a', park: '#6fb24c', handel: '#b9bac6', parking: '#a4a5b4', sluzby: '#c4c7d1', budowa: '#a88f63' };
    // obszary
    for (const { o } of g.o) {
      const d = this._odl(Narzedzia.ogranicz(ob.x, o.x, o.x + o.w), Narzedzia.ogranicz(ob.y, o.y, o.y + o.h));
      if (d > zasieg) continue;
      const k = snieg && o.typ !== 'parking' && o.typ !== 'handel' ? '#eef1f6' : (kObsz[o.typ] || '#86c060');
      this._wielokat([[o.x, o.y, 0], [o.x + o.w, o.y, 0], [o.x + o.w, o.y + o.h, 0], [o.x, o.y + o.h, 0]], this._kol(k, 1, d));
    }
    for (const { o: p } of g.p) {
      const d = this._odl(Narzedzia.ogranicz(ob.x, p.x, p.x + p.w), Narzedzia.ogranicz(ob.y, p.y, p.y + p.h));
      this._wielokat([[p.x, p.y, 0.01], [p.x + p.w, p.y, 0.01], [p.x + p.w, p.y + p.h, 0.01], [p.x, p.y + p.h, 0.01]], this._kol(kAsf, 1.05, d));
    }
    for (const { o: s } of g.s) {
      const pts = [];
      for (let i = 0; i < 18; i++) { const a = (i / 18) * TAU; pts.push([s.x + Math.cos(a) * s.rx, s.y + Math.sin(a) * s.ry, 0.02]); }
      this._wielokat(pts, this._kol(typPog === 'oblodzenie' || snieg ? '#cfe6f5' : '#5fb3dc', 1, this._odl(s.x, s.y)));
    }
    const pas = (A, B, szer, z, kol) => {
      let ux = B.pozycjaX - A.pozycjaX, uy = B.pozycjaY - A.pozycjaY;
      const L = Math.hypot(ux, uy); ux /= L; uy /= L;
      const nx = -uy * szer / 2, ny = ux * szer / 2;
      const r = Narzedzia.rzutNaOdcinek(ob.x, ob.y, A.pozycjaX, A.pozycjaY, B.pozycjaX, B.pozycjaY);
      this._wielokat([[A.pozycjaX + nx, A.pozycjaY + ny, z], [B.pozycjaX + nx, B.pozycjaY + ny, z], [B.pozycjaX - nx, B.pozycjaY - ny, z], [A.pozycjaX - nx, A.pozycjaY - ny, z]], this._kol(kol, 1, Math.max(0, r.d - szer / 2)));
    };
    const wezel = (s, r, z, kol, kolo) => {
      const d = Math.max(0, this._odl(s.pozycjaX, s.pozycjaY) - r);
      if (kolo) {
        const pts = [];
        for (let i = 0; i < 28; i++) { const a = (i / 28) * TAU; pts.push([s.pozycjaX + Math.cos(a) * r, s.pozycjaY + Math.sin(a) * r, z]); }
        this._wielokat(pts, this._kol(kol, 1, d));
      } else {
        const h = r;
        this._wielokat([[s.pozycjaX - h, s.pozycjaY - h, z], [s.pozycjaX + h, s.pozycjaY - h, z], [s.pozycjaX + h, s.pozycjaY + h, z], [s.pozycjaX - h, s.pozycjaY + h, z]], this._kol(kol, 1, d));
      }
    };
    for (const { o: d, A, B } of g.d) pas(A, B, d.szerokosc + (d.maChodnik ? 2 * ch : 4), 0.03, d.maChodnik ? kCh : '#8aa66d');
    for (const { o: s } of g.w) {
      if (s.sterowanie === 'brzeg') continue;
      const maCh = s.sasiedzi.some(x => x.droga.maChodnik);
      if (s.czyRondo) wezel(s, s.promienZewn + ch, 0.03, kCh, true);
      else wezel(s, s.rozmiar / 2 + (maCh ? ch : 2), 0.03, maCh ? kCh : '#8aa66d', s.stopien === 1);
    }
    for (const { o: d, A, B } of g.d) pas(A, B, d.szerokosc, 0.05, kAsf);
    for (const { o: s } of g.w) {
      if (s.sterowanie === 'brzeg') continue;
      if (s.czyRondo) wezel(s, s.promienZewn, 0.05, kAsf, true);
      else wezel(s, s.stopien === 1 ? s.rozmiar * 0.8 : s.rozmiar / 2, 0.05, kAsf, s.stopien === 1);
    }
    for (const { o: s } of g.w) if (s.czyRondo) { wezel(s, s.promienWyspy + 0.5, 0.18, '#d6d1c4', true); wezel(s, s.promienWyspy, 0.2, snieg ? '#eef1f6' : '#78b955', true); }

    // oznakowanie poziome (blisko)
    const kL = snieg ? '#c9ccd4' : '#f2f2f6';
    for (const { o: d, A, B } of g.d) {
      const r = Narzedzia.rzutNaOdcinek(ob.x, ob.y, A.pozycjaX, A.pozycjaY, B.pozycjaX, B.pozycjaY);
      if (r.d > 70) continue;
      let ux = B.pozycjaX - A.pozycjaX, uy = B.pozycjaY - A.pozycjaY;
      const L = Math.hypot(ux, uy); ux /= L; uy /= L;
      const nx = -uy, ny = ux;
      const sA = A.sterowanie === 'brzeg' ? 0 : A.cofniecie, sB = B.sterowanie === 'brzeg' ? 0 : B.cofniecie;
      const kreska = (s0, s1, off, sz, kol) => {
        const ax = A.pozycjaX + ux * s0 + nx * off, ay = A.pozycjaY + uy * s0 + ny * off, bx = A.pozycjaX + ux * s1 + nx * off, by = A.pozycjaY + uy * s1 + ny * off;
        const mx = this._odl((ax + bx) / 2, (ay + by) / 2);
        if (mx > 75) return;
        this._wielokat([[ax - nx * sz, ay - ny * sz, 0.07], [bx - nx * sz, by - ny * sz, 0.07], [bx + nx * sz, by + ny * sz, 0.07], [ax + nx * sz, ay + ny * sz, 0.07]], this._kol(kol, 1, mx));
      };
      const dlugie = d.pasyNaKierunek > 1;
      if (d.typDrogi === 'autostrada') {
        kreska(sA, L - sB, 0, d.polSrodka, '#a9a9b4');
      } else if (dlugie) {
        kreska(sA, L - sB, 0.2, 0.08, '#ffd75e'); kreska(sA, L - sB, -0.2, 0.08, '#ffd75e');
      } else if (d.typDrogi !== 'osiedlowa') {
        for (let s = sA + 1; s < L - sB - 1; s += 6) kreska(s, Math.min(s + 3, L - sB), 0, 0.08, kL);
      }
      if (dlugie) for (const sg of [-1, 1]) for (let s = sA + 2; s < L - sB - 2; s += 7) kreska(s, Math.min(s + 3, L - sB), sg * (d.polSrodka + KONFIG.szerokoscPasa), 0.07, kL);
      // zebry
      for (const E of [A, B]) {
        if (!E.maPrzejscia) continue;
        const r0 = E.czyRondo ? E.promienZewn : E.rozmiar / 2;
        const zn = E === A ? 1 : -1;
        const sBaza = E === A ? r0 + 0.5 : L - r0 - 3.5;
        const pol = d.szerokosc / 2;
        for (let y = -pol + 0.4; y < pol - 0.3; y += 1.2) kreska(sBaza, sBaza + 3, y + 0.3, 0.3, kL);
        void zn;
      }
    }
  }

  _rysujObiekty(g, miasto, o, t, typPog, zasieg, swiatlo) {
    const ob = this.obs, R = this.renderer;
    const obiekty = [];
    const dodaj = (d, fn) => { if (d < zasieg) obiekty.push({ d, fn }); };
    const snieg = typPog === 'snieg';
    const noc = swiatlo < 0.45;

    for (const { o: b } of g.b) {
      const px = Narzedzia.ogranicz(ob.x, b.x, b.x + b.w), py = Narzedzia.ogranicz(ob.y, b.y, b.y + b.h);
      const d = this._odl(px, py);
      if (!this._wPolu(b.x + b.w / 2, b.y + b.h / 2, Math.hypot(b.w, b.h) / 2)) continue;
      dodaj(d, () => this._budynek(b, d, snieg, noc));
    }
    for (const { o: tr } of g.t) {
      const d = this._odl(tr.x, tr.y) - tr.r;
      if (!this._wPolu(tr.x, tr.y, tr.r + 1)) continue;
      dodaj(d, () => this._drzewo(tr, d, snieg));
    }
    for (const p of miasto.pojazdy) {
      const d = this._odl(p.pozycjaX, p.pozycjaY) - p.dlugosc / 2;
      if (d > zasieg || !this._wPolu(p.pozycjaX, p.pozycjaY, p.dlugosc)) continue;
      dodaj(Math.max(0, d), () => this._pojazd(p, d, t, noc));
    }
    for (const pas of miasto.pasy) {
      for (const q of pas.pojazdy) {
        if (!q.przeszkoda) continue;
        const pt = pas.punkt(q.s - q.dlugosc / 2);
        const d = this._odl(pt.x, pt.y);
        if (d > zasieg || !this._wPolu(pt.x, pt.y, q.dlugosc)) continue;
        if (q.typ === 'dostawa') dodaj(d, () => this._pojazd({ typPojazdu: 'ciezarowka', kolor: '#f5b800', dlugosc: 8.5, szerokosc: 2.4, wysokosc: 3, pozycjaX: pt.x + pas.nx * 0.6, pozycjaY: pt.y + pas.ny * 0.6, kat: pas.kat, awaryjne: true }, d, t, noc));
        else dodaj(d, () => this._roboty(pas, q, d, t));
      }
    }
    for (const r of miasto.remonty) {
      if (r.typ !== 'zamkniecie') continue;
      const dr = miasto.pobierzDroge(r.idDrogi), A = miasto.pobierzSkrzyzowanie(dr.idSkrzyzowaniaA), B = miasto.pobierzSkrzyzowanie(dr.idSkrzyzowaniaB);
      const rz = Narzedzia.rzutNaOdcinek(ob.x, ob.y, A.pozycjaX, A.pozycjaY, B.pozycjaX, B.pozycjaY);
      if (rz.d < zasieg) dodaj(rz.d, () => this._zamkniecie(dr, A, B, t));
    }
    for (const p of miasto.piesi) {
      const d = this._odl(p.x, p.y);
      if (d > 90 || !this._wPolu(p.x, p.y, 1)) continue;
      dodaj(d, () => this._postac(p.x, p.y, p, d, typPog === 'deszcz' || snieg, false, t));
    }
    if (o.zdarzenia) for (const w of o.zdarzenia.wypadki) {
      if (w.zabezpieczony && w.policjantPoz) {
        const d = this._odl(w.policjantPoz.x, w.policjantPoz.y);
        if (d < 120) dodaj(d, () => this._postac(w.policjantPoz.x, w.policjantPoz.y, { kolor: '#c6ff00', spodnie: '#1a237e', skora: '#f1c27d', faza: 0, stan: 'czeka' }, d, false, true, t));
      }
    }
    for (const s of R._swiatla || []) {
      const d = this._odl(s.x, s.y);
      if (d > Math.min(zasieg, 200) || !this._wPolu(s.x, s.y, 3)) continue;
      dodaj(d, () => this._sygnalizator(s, d, t));
    }
    for (const l of miasto.latarnie) {
      const d = this._odl(l.x, l.y);
      if (d > Math.min(zasieg, 160) || !this._wPolu(l.x, l.y, 3)) continue;
      dodaj(d, () => this._latarnia(l, d, noc));
    }
    for (const b of miasto.budowy) {
      const px = Narzedzia.ogranicz(ob.x, b.x, b.x + b.w), py = Narzedzia.ogranicz(ob.y, b.y, b.y + b.h);
      const d = this._odl(px, py);
      if (d < zasieg + 40) dodaj(d, () => this._budowa(b, d, t));
    }
    obiekty.sort((a, b) => b.d - a.d);
    for (const x of obiekty) x.fn();
  }

  _budynek(b, d, snieg, noc) {
    const h = b.h3 || b.wys * 4;
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    if (b.typ === 'dom') {
      const hs = h * 0.58;
      this._pudlo(cx, cy, 0, b.w, b.h, 0, hs, b.kolor, null, d);
      this._dach(b, hs, h, snieg ? '#f4f6fa' : b.dach, d);
      if (d < 70) this._okna(b, 0.9, hs - 0.6, 2.8, 3.2, d, noc, 0.55);
      return;
    }
    const kSc = b.typ === 'szpital' ? '#f1f1f5' : b.kolor;
    const sciany = this._pudlo(cx, cy, 0, b.w, b.h, 0, h, kSc, snieg ? '#f4f6fa' : b.dach, d);
    if (b.typ === 'sklep') {
      for (const f of sciany) this._wielokat([[f.A[0], f.A[1], 3.2], [f.B[0], f.B[1], 3.2], [f.B[0], f.B[1], 3.9], [f.A[0], f.A[1], 3.9]], this._kol('#e85a5a', f.cien, d));
    }
    if (d < 95) this._okna(b, 1.2, h - 0.8, 3.1, 3.4, d, noc, b.typ === 'sklep' ? 0.85 : 0.5, sciany);
    if (b.typ === 'szpital' && d < 150) {
      for (const f of sciany) {
        const mx = (f.A[0] + f.B[0]) / 2, my = (f.A[1] + f.B[1]) / 2, z = h - 2.5;
        const ux = (f.B[0] - f.A[0]), uy = (f.B[1] - f.A[1]), l = Math.hypot(ux, uy);
        const ex = ux / l, ey = uy / l;
        const q = (a0, a1, z0, z1) => this._wielokat([[mx + ex * a0, my + ey * a0, z0], [mx + ex * a1, my + ey * a1, z0], [mx + ex * a1, my + ey * a1, z1], [mx + ex * a0, my + ey * a0, z1]], this._kol('#e53935', 1, d, noc));
        q(-1.2, 1.2, z - 0.4, z + 0.4); q(-0.4, 0.4, z - 1.2, z + 1.2);
      }
    }
  }

  _dach(b, z0, z1, kol, d) {
    const poz = b.w > b.h;
    const x0 = b.x - 0.3, x1 = b.x + b.w + 0.3, y0 = b.y - 0.3, y1 = b.y + b.h + 0.3;
    if (poz) {
      const ym = (y0 + y1) / 2;
      const p1 = [[x0, y0, z0], [x1, y0, z0], [x1, ym, z1], [x0, ym, z1]], p2 = [[x0, y1, z0], [x1, y1, z0], [x1, ym, z1], [x0, ym, z1]];
      const fr = this.obs.y < ym ? [p2, p1] : [p1, p2];
      this._wielokat(fr[0], this._kol(kol, 0.75, d)); this._wielokat(fr[1], this._kol(kol, 0.95, d));
      for (const x of [x0 + 0.3, x1 - 0.3]) this._wielokat([[x, b.y, z0], [x, ym, z1], [x, b.y + b.h, z0]], this._kol(b.kolor, 0.85, d));
    } else {
      const xm = (x0 + x1) / 2;
      const p1 = [[x0, y0, z0], [x0, y1, z0], [xm, y1, z1], [xm, y0, z1]], p2 = [[x1, y0, z0], [x1, y1, z0], [xm, y1, z1], [xm, y0, z1]];
      const fr = this.obs.x < xm ? [p2, p1] : [p1, p2];
      this._wielokat(fr[0], this._kol(kol, 0.75, d)); this._wielokat(fr[1], this._kol(kol, 0.95, d));
      for (const y of [y0 + 0.3, y1 - 0.3]) this._wielokat([[b.x, y, z0], [xm, y, z1], [b.x + b.w, y, z0]], this._kol(b.kolor, 0.85, d));
    }
  }

  _okna(b, z0, z1, krokZ, krokX, d, noc, udzial, sciany = null) {
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    if (!sciany) {
      sciany = [];
      const P = [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]];
      for (let i = 0; i < 4; i++) {
        const A = P[i], B = P[(i + 1) % 4];
        const nx = B[1] - A[1], ny = -(B[0] - A[0]);
        const mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2;
        if ((this.obs.x - mx) * nx + (this.obs.y - my) * ny > 0) sciany.push({ A, B, cien: 0.9 });
      }
    }
    let licz = 0;
    for (const f of sciany) {
      const ux = f.B[0] - f.A[0], uy = f.B[1] - f.A[1], L = Math.hypot(ux, uy);
      const ex = ux / L, ey = uy / L;
      const nx = ey * 0.04, ny = -ex * 0.04;
      const kol = Math.max(1, Math.floor(L / krokX));
      const off = (L - kol * krokX) / 2;
      for (let z = z0; z + 1.3 < z1; z += krokZ) {
        for (let i = 0; i < kol; i++) {
          if (++licz > 260) return;
          const a = off + i * krokX + krokX * 0.25, a2 = a + krokX * udzial;
          const h = hash01((b.ziarno || 1) + i * 7.3 + z * 3.1 + f.A[0]);
          const swieci = noc && h > 0.45;
          const kolor = swieci ? this._kol('#ffd98a', 1, d * 0.5, true) : this._kol(h > 0.8 ? '#8aa6c9' : '#405673', 1, d);
          const x0 = f.A[0] + ex * a + nx, y0 = f.A[1] + ey * a + ny, x1 = f.A[0] + ex * a2 + nx, y1 = f.A[1] + ey * a2 + ny;
          this._wielokat([[x0, y0, z], [x1, y1, z], [x1, y1, z + 1.4], [x0, y0, z + 1.4]], kolor);
        }
      }
      void cx; void cy;
    }
  }

  _drzewo(tr, d, snieg) {
    const pien = Math.max(1.8, tr.r * 0.9);
    this._pudlo(tr.x, tr.y, 0.3, 0.35, 0.35, 0, pien + 0.5, '#6b4a2e', null, d);
    const kol = KONFIG.drzewa ? KONFIG.drzewa[tr.k] : null;
    const k = kol || ['#3f8f45', '#4aa250', '#5a9a46'][tr.k] || '#3f8f45';
    const z = pien + tr.r * 0.8;
    this._sprite(tr.x, tr.y, z, tr.r * 1.15, this._kol(Narzedzia.przyciemnij(k, 0.2), 0.9, d));
    this._sprite(tr.x, tr.y, z + tr.r * 0.25, tr.r * 0.85, this._kol(k, 1, d));
    if (snieg) this._sprite(tr.x, tr.y, z + tr.r * 0.55, tr.r * 0.55, this._kol('#f5f7fb', 1, d));
  }

  _pojazd(p, d, t, noc) {
    const typ = p.typPojazdu, L = p.dlugosc, W = p.szerokosc, H = p.wysokosc || 1.5;
    const kat = p.katRysowania ?? p.kat, x = p.pozycjaX, y = p.pozycjaY;
    const c = Math.cos(kat), s = Math.sin(kat);
    const kol = p.rozbity ? Narzedzia.przyciemnij(p.kolor, 0.35) : p.kolor;
    if (d < 45) {
      for (const [a, b] of [[L * 0.32, W * 0.42], [L * 0.32, -W * 0.42], [-L * 0.32, W * 0.42], [-L * 0.32, -W * 0.42]]) {
        this._pudlo(x + a * c - b * s, y + a * s + b * c, kat, 0.65, 0.25, 0, 0.62, '#1d1d24', null, d);
      }
    }
    const szyba = '#2a3550';
    if (typ === 'autobus' || typ === 'straz' || typ === 'ciezarowka' || typ === 'karetka') {
      if (typ === 'ciezarowka') {
        const kab = 2.1;
        const cx = x + (L / 2 - kab / 2) * c, cy = y + (L / 2 - kab / 2) * s;
        this._pudlo(cx, cy, kat, kab, W, 0.35, H * 0.85, kol, Narzedzia.rozjasnij(kol, 0.1), d);
        const bx = x - (kab / 2) * c, by = y - (kab / 2) * s;
        this._pudlo(bx, by, kat, L - kab - 0.2, W, 0.45, H, '#eeeef2', '#ffffff', d);
      } else {
        const sc = this._pudlo(x, y, kat, L, W, 0.3, H, kol, Narzedzia.rozjasnij(kol, 0.15), d);
        if (d < 80) for (const f of sc) {
          const ux = f.B[0] - f.A[0], uy = f.B[1] - f.A[1], ll = Math.hypot(ux, uy);
          if (ll < 3) { this._wielokat([[f.A[0], f.A[1], H * 0.5], [f.B[0], f.B[1], H * 0.5], [f.B[0], f.B[1], H * 0.88], [f.A[0], f.A[1], H * 0.88]], this._kol(szyba, 1, d)); continue; }
          const ex = ux / ll, ey = uy / ll;
          this._wielokat([[f.A[0] + ex * 0.6, f.A[1] + ey * 0.6, H * 0.52], [f.B[0] - ex * 0.6, f.B[1] - ey * 0.6, H * 0.52], [f.B[0] - ex * 0.6, f.B[1] - ey * 0.6, H * 0.85], [f.A[0] + ex * 0.6, f.A[1] + ey * 0.6, H * 0.85]], this._kol(typ === 'karetka' ? '#e53935' : szyba, 1, d));
        }
      }
    } else {
      const hDol = H * 0.55;
      this._pudlo(x, y, kat, L, W, 0.3, hDol, kol, kol, d);
      const off = typ === 'sportowy' ? -0.2 : -0.25;
      const dl = L * (typ === 'sportowy' ? 0.42 : 0.5);
      this._pudlo(x + off * c, y + off * s, kat, dl, W * 0.86, hDol, H, szyba, typ === 'policja' ? '#ffffff' : Narzedzia.rozjasnij(kol, 0.1), d);
    }
    // światła
    const emis = (a, b, z, r, img, al) => this._blask(x + a * c - b * s, y + a * s + b * c, z, r, img, al);
    const S = this.renderer._sprite;
    if (noc && !p.rozbity) {
      emis(L / 2, W * 0.35, 0.7, 0.9, S.biala, 0.9); emis(L / 2, -W * 0.35, 0.7, 0.9, S.biala, 0.9);
    }
    if ((noc || p.przysp < -1) && !p.rozbity) { emis(-L / 2, W * 0.35, 0.8, p.przysp < -1 ? 0.7 : 0.4, S.czerwona, 0.9); emis(-L / 2, -W * 0.35, 0.8, p.przysp < -1 ? 0.7 : 0.4, S.czerwona, 0.9); }
    if (p.uprzywilejowany && (p.sygnal || p.zaparkowany)) {
      const f = Math.sin(t * 14 + (p.id || 0)) > 0;
      emis(0, W * 0.25, H + 0.15, 1.1, f ? S.niebieska : S.czerwona, 1);
      emis(0, -W * 0.25, H + 0.15, 1.1, f ? (p.typPojazdu === 'policja' ? S.czerwona : S.niebieska) : S.niebieska, 1);
    }
    if ((p.rozbity || p.zaparkowany || p.awaryjne) && Math.sin(t * 6) > 0) {
      emis(L / 2, W * 0.45, 0.7, 0.45, S.pomaranczowa, 1); emis(-L / 2, -W * 0.45, 0.7, 0.45, S.pomaranczowa, 1);
    }
    if (p.rozbity && p.wypadekRef && p.wypadekRef.ciezkosc === 'ciezka' && !p.wypadekRef.zabezpieczony) {
      for (let i = 0; i < 3; i++) { const f = (t * 0.3 + i / 3) % 1; this._sprite(x, y, H + f * 6, 0.8 + f * 2.5, 'rgb(90,90,95)', 0.35 * (1 - f)); }
    }
  }

  _postac(x, y, p, d, parasol, policjant, t) {
    const c0 = this._kam(x, y, 0), c1 = this._kam(x, y, 1.75);
    if (c0[2] < 0.4) return;
    const s0 = this._rzut(c0), s1 = this._rzut(c1);
    const h = s0[1] - s1[1];
    if (h < 2) return;
    const ctx = this.ctx, w = h * 0.28;
    const krok = p.stan === 'czeka' || policjant ? 0 : Math.sin(p.faza || 0) * w * 0.35;
    const k = (hex) => this._kol(hex, 1, d);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(s0[0], s0[1], w * 0.7, w * 0.18, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = k(p.spodnie || '#263238'); ctx.lineWidth = w * 0.32; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(s0[0] - w * 0.15, s1[1] + h * 0.52); ctx.lineTo(s0[0] - w * 0.15 + krok, s0[1] - 1);
    ctx.moveTo(s0[0] + w * 0.15, s1[1] + h * 0.52); ctx.lineTo(s0[0] + w * 0.15 - krok, s0[1] - 1); ctx.stroke();
    ctx.fillStyle = k(policjant ? '#c6ff00' : p.kolor);
    sciezkaZaokraglona(ctx, s0[0] - w / 2, s1[1] + h * 0.17, w, h * 0.38, w * 0.3); ctx.fill();
    if (policjant) {
      const mach = Math.sin(t * 4) * h * 0.12;
      ctx.strokeStyle = k('#c6ff00'); ctx.lineWidth = w * 0.22;
      ctx.beginPath(); ctx.moveTo(s0[0] + w * 0.4, s1[1] + h * 0.25); ctx.lineTo(s0[0] + w * 1.6, s1[1] + h * 0.15 + mach); ctx.stroke();
    }
    ctx.lineCap = 'butt';
    ctx.fillStyle = k(p.skora || '#f1c27d');
    ctx.beginPath(); ctx.arc(s0[0], s1[1] + h * 0.09, h * 0.085, 0, TAU); ctx.fill();
    if (policjant) { ctx.fillStyle = k('#ffffff'); ctx.fillRect(s0[0] - h * 0.09, s1[1] - h * 0.01, h * 0.18, h * 0.05); }
    if (parasol && !policjant) {
      ctx.fillStyle = k(p.parasol || '#1e88e5');
      ctx.beginPath(); ctx.ellipse(s0[0], s1[1] - h * 0.04, w * 1.5, h * 0.1, 0, Math.PI, TAU); ctx.fill();
      ctx.strokeStyle = k('#333'); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(s0[0], s1[1] - h * 0.04); ctx.lineTo(s0[0], s1[1] + h * 0.3); ctx.stroke();
    }
  }

  _sygnalizator(s, d, t) {
    const kat = s.kat;
    const c = Math.cos(kat), si = Math.sin(kat);
    this._pudlo(s.x, s.y, 0, 0.18, 0.18, 0, 3.0, '#3a3a44', null, d);
    this._pudlo(s.x, s.y, kat, 0.35, 0.4, 2.3, 3.4, '#22202c', '#22202c', d);
    // kierowcy patrzą w stronę -kat (podjeżdżają w kierunku kat); światło widać od strony nadjeżdżających
    const fx = s.x - c * 0.2, fy = s.y - si * 0.2;
    const widac = (this.obs.x - s.x) * -c + (this.obs.y - s.y) * -si > 0;
    if (!widac) return;
    const policja = !!s.sk.policjant;
    const stan = policja ? (Math.sin(t * 6) > 0 ? 'zolte' : null) : s.sg.stan;
    const S = this.renderer._sprite;
    for (const [st, z] of [['czerwone', 3.15], ['zolte', 2.85], ['zielone', 2.55]]) {
      const akt = stan === st;
      this._sprite(fx, fy, z, 0.11, akt ? KOLORY.swiatla[st] : '#3c3a48');
      if (akt) this._blask(fx, fy, z, 0.45, S[st === 'czerwone' ? 'czerwona' : st === 'zolte' ? 'zolta' : 'zielona'], 0.8);
    }
  }

  _latarnia(l, d, noc) {
    this._pudlo(l.x, l.y, 0, 0.16, 0.16, 0, 6.5, '#55555f', null, d);
    this._sprite(l.x, l.y, 6.6, 0.28, noc ? '#fff3c4' : '#9a9aa4');
    if (noc) this._blask(l.x, l.y, 6.5, 2.4, this.renderer._sprite.ciepla, 0.55);
  }

  _roboty(pas, q, d, t) {
    const s0 = q.s - q.dlugosc, s1 = q.s;
    for (let s = s0 - 10; s <= s1; s += 2.5) {
      const f = Narzedzia.ogranicz((s - (s0 - 10)) / 10, 0, 1);
      const pt = pas.punkt(s), off = 1.6 - f * 3.3;
      const x = pt.x + pas.nx * off, y = pt.y + pas.ny * off;
      if (this._odl(x, y) > 120) continue;
      this._pudlo(x, y, 0, 0.35, 0.35, 0, 0.7, '#ff6d00', '#ffffff', d);
    }
    const pt = pas.punkt(s0);
    this._pudlo(pt.x, pt.y, pas.kat + Math.PI / 2, 3.4, 0.25, 0.3, 1.2, '#e53935', '#ffffff', d);
    const pr = pas.punkt((s0 + s1) / 2);
    this._postac(pr.x, pr.y, { kolor: '#ff8f00', spodnie: '#37474f', skora: '#e0ac69', faza: t * 3 }, d, false, false, t);
  }

  _zamkniecie(dr, A, B, t) {
    let ux = B.pozycjaX - A.pozycjaX, uy = B.pozycjaY - A.pozycjaY;
    const L = Math.hypot(ux, uy); ux /= L; uy /= L;
    const kat = Math.atan2(uy, ux) + Math.PI / 2;
    for (const s of [A.cofniecie + 1, L - B.cofniecie - 1]) {
      const x = A.pozycjaX + ux * s, y = A.pozycjaY + uy * s, d = this._odl(x, y);
      this._pudlo(x, y, kat, dr.szerokosc, 0.3, 0.4, 1.3, '#e53935', '#ffffff', d);
    }
    const x = A.pozycjaX + ux * L / 2, y = A.pozycjaY + uy * L / 2, d = this._odl(x, y);
    this._pudlo(x, y, Math.atan2(uy, ux) + Math.sin(t * 0.4) * 0.5, 3.4, 2.4, 0.5, 2.6, '#f5b800', '#e0a400', d);
    this._pudlo(x, y, Math.atan2(uy, ux), 5.2, 3, 0, 0.6, '#333338', null, d);
  }

  _budowa(b, d, t) {
    const pietra = Math.max(1, Math.floor(b.postep * b.pietra));
    const h = pietra * 3.1;
    const bx = b.x + 4 + b.w * 0.31, by = b.y + b.h / 2;
    this._pudlo(bx, by, 0, b.w * 0.62, b.h - 8, 0, h, '#a9a9b0', '#9a9aa2', d);
    // ogrodzenie
    const kol = '#ff8a00';
    this._pudlo(b.x + b.w / 2, b.y, 0, b.w, 0.1, 0, 2, kol, null, d);
    this._pudlo(b.x + b.w / 2, b.y + b.h, 0, b.w, 0.1, 0, 2, kol, null, d);
    this._pudlo(b.x, b.y + b.h / 2, 0, 0.1, b.h, 0, 2, kol, null, d);
    this._pudlo(b.x + b.w, b.y + b.h / 2, 0, 0.1, b.h, 0, 2, kol, null, d);
    // dźwig
    const tx = b.x + b.w * 0.82, ty = b.y + b.h * 0.18, wys = Math.max(28, h + 12), dl = Math.max(b.w, b.h) * 0.75;
    this._pudlo(tx, ty, 0, 1.6, 1.6, 0, wys, '#f5b800', '#f5b800', d);
    const k = b.katDzwigu || 0;
    this._pudlo(tx + Math.cos(k) * dl / 2, ty + Math.sin(k) * dl / 2, k, dl, 1, wys, wys + 1.2, '#f5b800', '#f5b800', d);
    this._pudlo(tx - Math.cos(k) * dl * 0.12, ty - Math.sin(k) * dl * 0.12, k, dl * 0.25, 1.4, wys - 0.3, wys + 1.4, '#555560', '#555560', d);
    const hak = dl * (0.45 + 0.3 * Math.sin(t * 0.2 + b.id));
    const hx = tx + Math.cos(k) * hak, hy = ty + Math.sin(k) * hak;
    const a = this._kam(hx, hy, wys), c = this._kam(hx, hy, wys * 0.45);
    if (a[2] > 0.3 && c[2] > 0.3) {
      const sa = this._rzut(a), sc = this._rzut(c);
      this.ctx.strokeStyle = this._kol('#222222', 1, d); this.ctx.lineWidth = 1;
      this.ctx.beginPath(); this.ctx.moveTo(sa[0], sa[1]); this.ctx.lineTo(sc[0], sc[1]); this.ctx.stroke();
    }
  }

  /* ================= pogoda i HUD ================= */
  _rysujPogode(ctx, W, H, typ, t, yHor) {
    if (typ === 'deszcz') {
      ctx.strokeStyle = 'rgba(200,210,230,0.45)'; ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let i = 0; i < 420; i++) {
        const x = (hash01(i) * W + t * 40 + this.obs.yaw * 300) % W;
        const y = (hash01(i * 1.7) * H + t * 900 * (0.7 + hash01(i * 3) * 0.6)) % H;
        ctx.moveTo(x, y); ctx.lineTo(x - 4, y + 22);
      }
      ctx.stroke();
    } else if (typ === 'snieg') {
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.beginPath();
      for (let i = 0; i < 360; i++) {
        const r = 1 + hash01(i * 2.3) * 3;
        const x = ((hash01(i) * W + Math.sin(t + i) * 25 + this.obs.yaw * 300) % W + W) % W;
        const y = (hash01(i * 4.1) * H + t * (30 + r * 25)) % H;
        ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU);
      }
      ctx.fill();
    } else if (typ === 'mgla') {
      const g = ctx.createLinearGradient(0, yHor - H * 0.4, 0, H);
      g.addColorStop(0, 'rgba(220,224,230,0.15)'); g.addColorStop(0.45, 'rgba(220,224,230,0.55)'); g.addColorStop(1, 'rgba(220,224,230,0.2)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    if (this._swiatlo < 0.6) {
      const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,10,${(0.6 - this._swiatlo) * 0.9})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
  }

  _rysujHud(ctx, W, H, miasto, o, typPog) {
    const R = 78, cx = W - R - 16, cy = H - R - 16, zas = 140;
    ctx.save();
    ctx.fillStyle = 'rgba(30,24,60,0.72)'; ctx.beginPath(); ctx.arc(cx, cy, R + 4, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.clip();
    ctx.fillStyle = '#8ccb67'; ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R);
    const sk = R / zas, ob = this.obs;
    ctx.translate(cx, cy); ctx.rotate(-ob.yaw - Math.PI / 2); ctx.scale(sk, sk); ctx.translate(-ob.x, -ob.y);
    for (const e of this.renderer._siatka.zapytaj(ob.x - zas, ob.y - zas, ob.x + zas, ob.y + zas)) {
      if (e.t === 'd') {
        ctx.strokeStyle = '#4a4a57'; ctx.lineWidth = e.o.szerokosc;
        ctx.beginPath(); ctx.moveTo(e.A.pozycjaX, e.A.pozycjaY); ctx.lineTo(e.B.pozycjaX, e.B.pozycjaY); ctx.stroke();
      } else if (e.t === 'b') { ctx.fillStyle = e.o.kolor; ctx.fillRect(e.o.x, e.o.y, e.o.w, e.o.h); }
    }
    for (const p of miasto.pojazdy) {
      if (Math.abs(p.pozycjaX - ob.x) > zas || Math.abs(p.pozycjaY - ob.y) > zas) continue;
      ctx.fillStyle = p.uprzywilejowany ? '#3a6bff' : p.rozbity ? '#ff3030' : '#ffffff';
      ctx.fillRect(p.pozycjaX - 2.5, p.pozycjaY - 2.5, 5, 5);
    }
    ctx.restore();
    ctx.save(); ctx.translate(cx, cy);
    ctx.fillStyle = '#ffcf33'; ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7); ctx.closePath(); ctx.fill();
    const polnoc = -ob.yaw - Math.PI / 2 - Math.PI / 2;
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 12px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('N', Math.cos(polnoc) * (R - 10), Math.sin(polnoc) * (R - 10));
    ctx.restore();

    const tekst = `${o.zegar ? Narzedzia.formatGodziny(o.zegar.sekunda) : ''}  ${KONFIG.pogoda[typPog].ikona} ${KONFIG.pogoda[typPog].nazwa}`;
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(30,24,60,0.72)';
    const w1 = ctx.measureText(tekst).width + 24;
    sciezkaZaokraglona(ctx, 16, 16, w1, 32, 10); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(tekst, 28, 32);
    const pom = 'W/S/A/D – chodzenie · Q/E lub ←/→ – obrót · przeciągnij – rozglądanie · Shift – bieg · kółko w dół / Esc – widok z góry';
    ctx.font = '12px system-ui, sans-serif';
    const w2 = ctx.measureText(pom).width + 24;
    ctx.fillStyle = 'rgba(30,24,60,0.6)'; sciezkaZaokraglona(ctx, (W - w2) / 2, H - 40, w2, 26, 13); ctx.fill();
    ctx.fillStyle = '#e9e4ff'; ctx.textAlign = 'center'; ctx.fillText(pom, W / 2, H - 27);
  }
}
