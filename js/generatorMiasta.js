'use strict';
/**
 * GENERATOR_MIASTA – proceduralne generowanie mapy, sieci dróg, skrzyżowań, rond i sygnalizacji.
 * Kolejność: utworzMape() → planujDzielnice() → generujDrogi() → generujSkrzyzowania() → dodajSygnalizacje() → dekoracje.
 */
class GeneratorMiasta {
  constructor(p = {}) {
    this.id = p.id || 1;
    this.idMiasta = p.idMiasta || null;
    this.nazwa = (p.nazwa || '').trim() || 'Nowe miasto';
    this.kolumny = Narzedzia.ogranicz(parseInt(p.kolumny, 10) || 10, 3, 24);
    this.wiersze = Narzedzia.ogranicz(parseInt(p.wiersze, 10) || 7, 3, 16);
    this.gestosc = Narzedzia.ogranicz(p.gestosc ?? 0.7, 0, 1);
    this.udzialRond = Narzedzia.ogranicz(p.udzialRond ?? 0.25, 0, 1);
    this.autostrada = p.autostrada ?? true;
    this.wjazdy = p.wjazdy ?? true;
    this.liczbaBudow = Narzedzia.ogranicz(p.liczbaBudow ?? 2, 0, 8);
    this.ziarno = (p.ziarno ?? Math.floor(Math.random() * 1e9)) >>> 0;
    this.liczbaDrog = p.liczbaDrog || 0;
    this.liczbaSkrzyzowan = p.liczbaSkrzyzowan || 0;
    this.rozmiarMiasta = this.kolumny * this.wiersze;
  }

  generujMiasto() {
    this.rng = utworzRng(this.ziarno);
    const miasto = this.utworzMape();
    this.planujDzielnice();
    this.generujDrogi(miasto);
    this.generujSkrzyzowania(miasto);
    this.dodajSygnalizacje(miasto);
    miasto.zbudujStrukture();
    this.wyliczPopularnosc(miasto);
    this.generujDekoracje(miasto);
    this.idMiasta = miasto.id;
    this.liczbaDrog = miasto.drogi.length;
    this.liczbaSkrzyzowan = miasto.skrzyzowania.length;
    return miasto;
  }

  /* ---------- mapa ---------- */
  utworzMape() {
    const r = this.rng, Z = Narzedzia;
    const mBok = this.wjazdy ? 90 : 45;
    const mDol = this.autostrada ? 175 : mBok;
    this.xs = []; this.ys = [];
    let x = mBok;
    for (let i = 0; i < this.kolumny; i++) { this.xs.push(Z.zaokraglij(x)); x += Z.zakres(r, 82, 130); }
    let y = mBok;
    for (let j = 0; j < this.wiersze; j++) { this.ys.push(Z.zaokraglij(y)); y += Z.zakres(r, 82, 120); }
    const miasto = new Miasto({
      id: Narzedzia.nowyIdentyfikator('miasto'), nazwa: this.nazwa,
      ziarno: this.ziarno, dataUtworzenia: new Date().toISOString(),
    });
    miasto.utworzMape(this.xs[this.xs.length - 1] + mBok, this.ys[this.ys.length - 1] + mDol);
    this.srodek = { x: (this.xs[0] + this.xs[this.xs.length - 1]) / 2, y: (this.ys[0] + this.ys[this.ys.length - 1]) / 2 };
    this.promienMiasta = Math.hypot(this.xs[this.xs.length - 1] - this.srodek.x, this.ys[this.ys.length - 1] - this.srodek.y);
    return miasto;
  }

  _id(i, j) { return j * this.kolumny + i + 1; }
  _ij(id) { const k = id - 1; return { i: k % this.kolumny, j: Math.floor(k / this.kolumny) }; }
  _odlSrodka(x, y) { return Math.min(1, Math.hypot(x - this.srodek.x, y - this.srodek.y) / this.promienMiasta); }

  /* ---------- dzielnice (typy kwartałów) ---------- */
  planujDzielnice() {
    const r = this.rng, K = this.kolumny, W = this.wiersze;
    this.komorki = [];
    for (let j = 0; j < W - 1; j++) {
      for (let i = 0; i < K - 1; i++) {
        const cx = (this.xs[i] + this.xs[i + 1]) / 2, cy = (this.ys[j] + this.ys[j + 1]) / 2;
        const o = this._odlSrodka(cx, cy);
        const wagi = { bloki: 0.7 - 0.5 * o, domy: 0.08 + 0.6 * o, park: 0.11, handel: 0.12 * (1 - o) + 0.03, parking: 0.05 };
        const typ = Narzedzia.wybierzWazone(r, Object.keys(wagi), k => wagi[k]);
        this.komorki.push({ i, j, typ, o, x: this.xs[i], y: this.ys[j], w: this.xs[i + 1] - this.xs[i], h: this.ys[j + 1] - this.ys[j] });
      }
    }
    // stacje służb
    const wolne = () => this.komorki.filter(k => !['szpital', 'policja', 'straz', 'budowa'].includes(k.typ));
    const wybierzBlisko = (tx, ty) => {
      let najl = null, min = Infinity;
      for (const k of wolne()) {
        const d = Math.hypot(k.x + k.w / 2 - tx, k.y + k.h / 2 - ty) + r() * 40;
        if (d < min) { min = d; najl = k; }
      }
      return najl;
    };
    const s = this.srodek, sx = (this.xs[this.xs.length - 1] - this.xs[0]) / 2, sy = (this.ys[this.ys.length - 1] - this.ys[0]) / 2;
    if (this.komorki.length >= 4) {
      const plan = [['szpital', s.x, s.y - sy * 0.2], ['policja', s.x - sx * 0.45, s.y + sy * 0.15], ['straz', s.x + sx * 0.45, s.y + sy * 0.1]];
      for (const [typ, tx, ty] of plan) { const k = wybierzBlisko(tx, ty); if (k) k.typ = typ; }
    }
    // budowy
    const kand = Narzedzia.tasuj(r, wolne().filter(k => k.typ === 'bloki' || k.typ === 'handel' || k.typ === 'parking'));
    for (let n = 0; n < this.liczbaBudow && n < kand.length; n++) kand[n].typ = 'budowa';
  }

  _komorka(i, j) {
    if (i < 0 || j < 0 || i >= this.kolumny - 1 || j >= this.wiersze - 1) return null;
    return this.komorki[j * (this.kolumny - 1) + i];
  }

  /* ---------- drogi ---------- */
  generujDrogi(miasto) {
    const K = this.kolumny, W = this.wiersze, r = this.rng;
    const wybierzLinie = (n, ile, wyklucz = new Set()) => {
      let kand = [];
      for (let i = 1; i < n - 1; i++) if (!wyklucz.has(i)) kand.push(i);
      if (!kand.length) kand = [...Array(n).keys()].filter(i => !wyklucz.has(i));
      Narzedzia.tasuj(r, kand);
      // unikaj sąsiadujących linii głównych
      const wyn = [];
      for (const k of kand) { if (wyn.length >= ile) break; if (!wyn.some(x => Math.abs(x - k) < 2)) wyn.push(k); }
      return new Set(wyn);
    };
    const glowneW = wybierzLinie(W, Math.max(1, Math.round(W / 4))), glowneK = wybierzLinie(K, Math.max(1, Math.round(K / 4)));
    const zbiorczeW = wybierzLinie(W, Math.round(W / 4), glowneW), zbiorczeK = wybierzLinie(K, Math.round(K / 4), glowneK);
    this.glowneW = glowneW; this.glowneK = glowneK;

    const klasa = (poziomo, i, j) => {
      if (poziomo ? glowneW.has(j) : glowneK.has(i)) return 'glowna';
      if (poziomo ? zbiorczeW.has(j) : zbiorczeK.has(i)) return 'zbiorcza';
      const sas = poziomo ? [this._komorka(i, j - 1), this._komorka(i, j)] : [this._komorka(i - 1, j), this._komorka(i, j)];
      const istn = sas.filter(Boolean);
      if (istn.length && istn.every(k => k.typ === 'domy')) return 'osiedlowa';
      return 'lokalna';
    };

    const krawedzie = [];
    for (let j = 0; j < W; j++) for (let i = 0; i < K - 1; i++)
      krawedzie.push({ a: this._id(i, j), b: this._id(i + 1, j), typ: klasa(true, i, j) });
    for (let i = 0; i < K; i++) for (let j = 0; j < W - 1; j++)
      krawedzie.push({ a: this._id(i, j), b: this._id(i, j + 1), typ: klasa(false, i, j) });

    const rodzic = Array.from({ length: K * W + 1 }, (_, k) => k);
    const znajdz = (k) => { while (rodzic[k] !== k) { rodzic[k] = rodzic[rodzic[k]]; k = rodzic[k]; } return k; };
    const polacz = (a, b) => { const x = znajdz(a), y = znajdz(b); if (x === y) return false; rodzic[x] = y; return true; };
    const wazna = (e) => e.typ === 'glowna' || e.typ === 'zbiorcza';

    const wybrane = new Set();
    for (const e of krawedzie) if (wazna(e)) { wybrane.add(e); polacz(e.a, e.b); }
    const pozostale = Narzedzia.tasuj(r, krawedzie.filter(e => !wazna(e)));
    const odrzucone = [];
    for (const e of pozostale) { if (polacz(e.a, e.b)) wybrane.add(e); else odrzucone.push(e); }
    for (const e of odrzucone) if (r() < this.gestosc) wybrane.add(e);
    const stopien = new Map();
    for (const e of wybrane) { stopien.set(e.a, (stopien.get(e.a) || 0) + 1); stopien.set(e.b, (stopien.get(e.b) || 0) + 1); }
    for (const e of odrzucone) {
      if (wybrane.has(e)) continue;
      if ((stopien.get(e.a) === 1 || stopien.get(e.b) === 1) && r() < 0.8) {
        wybrane.add(e);
        stopien.set(e.a, stopien.get(e.a) + 1); stopien.set(e.b, stopien.get(e.b) + 1);
      }
    }

    this.punkty = new Map();
    for (let j = 0; j < W; j++) for (let i = 0; i < K; i++) this.punkty.set(this._id(i, j), { x: this.xs[i], y: this.ys[j] });
    this.dodatkowe = new Map();   // id -> { sterowanie, typ }
    let nastId = K * W + 1;
    const nowyPunkt = (x, y, info) => { const id = nastId++; this.punkty.set(id, { x, y }); this.dodatkowe.set(id, info); return id; };

    let idDrogi = 1;
    const dodajDroge = (a, b, typ) => {
      const T = KONFIG.typyDrog[typ];
      const pa = this.punkty.get(a), pb = this.punkty.get(b);
      miasto.dodajDroge(new Droga({
        id: idDrogi++, idMiasta: miasto.id, idSkrzyzowaniaA: a, idSkrzyzowaniaB: b,
        dlugosc: Narzedzia.zaokraglij(Math.hypot(pb.x - pa.x, pb.y - pa.y)),
        liczbaPasow: T.pasyNaKierunek * 2, predkoscMaksymalna: T.predkoscMaks, typDrogi: typ,
      }));
    };
    for (const e of krawedzie) if (wybrane.has(e)) dodajDroge(e.a, e.b, e.typ);

    // wjazdy do miasta na końcach alei głównych
    const szer = miasto.szerokosc;
    if (this.wjazdy) {
      for (const j of glowneW) {
        dodajDroge(nowyPunkt(6, this.ys[j], { sterowanie: 'brzeg', typ: 'wjazd' }), this._id(0, j), 'glowna');
        dodajDroge(this._id(K - 1, j), nowyPunkt(szer - 6, this.ys[j], { sterowanie: 'brzeg', typ: 'wjazd' }), 'glowna');
      }
      for (const i of glowneK) {
        dodajDroge(nowyPunkt(this.xs[i], 6, { sterowanie: 'brzeg', typ: 'wjazd' }), this._id(i, 0), 'glowna');
        if (!this.autostrada) dodajDroge(this._id(i, W - 1), nowyPunkt(this.xs[i], miasto.wysokosc - 6, { sterowanie: 'brzeg', typ: 'wjazd' }), 'glowna');
      }
    }

    // autostrada wzdłuż południowej granicy
    if (this.autostrada) {
      const yh = this.ys[W - 1] + 118;
      this.yAutostrady = yh;
      const kol = K >= 7 ? [Math.round((K - 1) * 0.18), Math.round((K - 1) * 0.5), Math.round((K - 1) * 0.82)] : [1, K - 2];
      const kolumny = [...new Set(kol.filter(c => c >= 0 && c < K))].sort((a, b) => a - b);
      let poprz = nowyPunkt(6, yh, { sterowanie: 'brzeg', typ: 'wjazd' });
      for (const c of kolumny) {
        const w = nowyPunkt(this.xs[c], yh, { sterowanie: 'pierwszenstwo', typ: 'wezel_autostradowy', osGlowna: 1 });
        dodajDroge(poprz, w, 'autostrada');
        dodajDroge(this._id(c, W - 1), w, 'zjazd');
        poprz = w;
      }
      dodajDroge(poprz, nowyPunkt(szer - 6, yh, { sterowanie: 'brzeg', typ: 'wjazd' }), 'autostrada');
    }
  }

  /* ---------- skrzyżowania i sposób sterowania ---------- */
  generujSkrzyzowania(miasto) {
    const r = this.rng;
    this._incydentne = new Map();
    for (const d of miasto.drogi) {
      for (const k of [d.idSkrzyzowaniaA, d.idSkrzyzowaniaB]) {
        if (!this._incydentne.has(k)) this._incydentne.set(k, []);
        this._incydentne.get(k).push(d);
      }
    }
    const ranga = { autostrada: 5, glowna: 4, zjazd: 3, zbiorcza: 3, lokalna: 2, osiedlowa: 1 };
    for (const [id, p] of this.punkty) {
      const drogi = this._incydentne.get(id) || [];
      if (!drogi.length) continue;
      const dod = this.dodatkowe.get(id);
      const sk = new Skrzyzowanie({ id, idMiasta: miasto.id, pozycjaX: p.x, pozycjaY: p.y });
      const n = drogi.length;
      sk.typ = dod ? dod.typ : n >= 4 ? 'czterowlotowe' : n === 3 ? 'trojwlotowe' : n === 1 ? 'slepa_ulica' : 'odcinek';
      if (dod) { sk.sterowanie = dod.sterowanie; if (dod.osGlowna != null) sk.osGlowna = dod.osGlowna; }
      else if (n <= 2) sk.sterowanie = 'brak';
      else {
        const typy = drogi.map(d => d.typDrogi);
        const os = (d) => { const q = this.punkty.get(d.drugiKoniec(id)); return Math.abs(q.x - p.x) > Math.abs(q.y - p.y) ? 1 : 0; };
        const sumy = [0, 0];
        for (const d of drogi) sumy[os(d)] += ranga[d.typDrogi];
        sk.osGlowna = sumy[1] > sumy[0] ? 1 : sumy[0] > sumy[1] ? 0 : (r() < 0.5 ? 0 : 1);
        const glowneOsie = new Set(drogi.filter(d => d.typDrogi === 'glowna').map(os));
        const x = r();
        if (typy.includes('zjazd')) sk.sterowanie = 'sygnalizacja';
        else if (glowneOsie.size === 2) {
          if (x < this.udzialRond * 0.6) { sk.sterowanie = 'rondo_sygnalizacja'; sk.promien = KONFIG.promienRonda.duzy; }
          else sk.sterowanie = 'sygnalizacja';
        } else if (typy.includes('glowna') || typy.includes('zbiorcza')) {
          if (x < this.udzialRond) { sk.sterowanie = 'rondo'; sk.promien = typy.includes('glowna') ? KONFIG.promienRonda.duzy : KONFIG.promienRonda.maly; }
          else if (x < this.udzialRond + (1 - this.udzialRond) * 0.72) sk.sterowanie = 'sygnalizacja';
          else sk.sterowanie = 'pierwszenstwo';
        } else {
          if (x < this.udzialRond * 1.2) { sk.sterowanie = 'rondo'; sk.promien = KONFIG.promienRonda.maly; }
          else if (x < this.udzialRond * 1.2 + 0.45) sk.sterowanie = 'pierwszenstwo';
          else sk.sterowanie = 'sygnalizacja';
        }
      }
      if (n === 2 && sk.typ === 'odcinek') {
        const [a, b] = drogi.map(d => this.punkty.get(d.drugiKoniec(id)));
        sk.typ = (Math.abs(a.x - b.x) < 1 || Math.abs(a.y - b.y) < 1) ? 'przelot' : 'zakret';
      }
      miasto.dodajSkrzyzowanie(sk);
    }
  }

  dodajSygnalizacje(miasto) {
    const r = this.rng, S = KONFIG.sygnalizacja;
    let id = 1;
    for (const sk of miasto.skrzyzowania) {
      if (sk.sterowanie !== 'sygnalizacja' && sk.sterowanie !== 'rondo_sygnalizacja') continue;
      const drogi = this._incydentne.get(sk.id) || [];
      const G = Narzedzia.calkowita(r, S.zielone[0], S.zielone[1]);
      const Y = S.zolte, R = G + Y + 2 * S.wszystkieCzerwone;
      const przes = Narzedzia.zaokraglij(r() * (G + Y + R));
      for (const d of drogi) {
        const p = this.punkty.get(d.drugiKoniec(sk.id));
        const grupa = Math.abs(p.x - sk.pozycjaX) > Math.abs(p.y - sk.pozycjaY) ? 1 : 0;
        miasto.dodajSygnalizacje(new SygnalizacjaSwietlna({
          id: id++, idSkrzyzowania: sk.id, idDrogi: d.id, grupa,
          czasZielonego: G, czasCzerwonego: R, czasZoltego: Y, przesuniecie: przes,
        }));
      }
    }
  }

  /* ---------- popularność węzłów (źródła i cele podróży) ---------- */
  wyliczPopularnosc(miasto) {
    const atr = { bloki: 1.0, domy: 0.3, park: 0.8, handel: 3.2, parking: 1.2, szpital: 1.5, policja: 0.5, straz: 0.3, budowa: 0.4 };
    const mie = { bloki: 1.3, domy: 1.6, park: 0, handel: 0.1, parking: 0.2, szpital: 0.1, policja: 0, straz: 0, budowa: 0 };
    for (const s of miasto.skrzyzowania) {
      if (s.sterowanie === 'brzeg' || s.typ === 'wezel_autostradowy') { s.atrakcyjnosc = 0; s.mieszkalnosc = 0; continue; }
      const ij = this._ij(s.id);
      let a = 0.1, m = 0.1;
      if (s.id <= this.kolumny * this.wiersze) {
        for (const [di, dj] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) {
          const k = this._komorka(ij.i + di, ij.j + dj);
          if (!k) continue;
          a += atr[k.typ] || 0.5; m += mie[k.typ] || 0.5;
        }
      }
      const o = this._odlSrodka(s.pozycjaX, s.pozycjaY);
      a *= 1 + 1.6 * (1 - o);
      if (s.sasiedzi.some(x => x.droga.typDrogi === 'glowna')) a *= 1.3;
      s.atrakcyjnosc = a; s.mieszkalnosc = m;
    }
  }

  /* ---------- dekoracje: budynki, zieleń, stacje, budowy ---------- */
  generujDekoracje(miasto) {
    const r = utworzRng((this.ziarno ^ 0x9E3779B9) >>> 0);
    const Z = Narzedzia, z = (v) => Z.zaokraglij(v);
    const zwykle = miasto.drogi.filter(d => d.typDrogi !== 'autostrada');
    const maxSzer = Math.max(...zwykle.map(d => d.szerokosc));
    const wciecie = maxSzer / 2 + KONFIG.szerokoscChodnika + 1.5;
    const dek = { obszary: [], budynki: [], drzewa: [], parkingi: [], stawy: [] };
    const ronda = miasto.skrzyzowania.filter(s => s.czyRondo);
    const kolidujeZRondem = (x, y, w, h) => ronda.some(s => {
      const px = Z.ogranicz(s.pozycjaX, x, x + w), py = Z.ogranicz(s.pozycjaY, y, y + h);
      return Math.hypot(px - s.pozycjaX, py - s.pozycjaY) < s.promienZewn + KONFIG.szerokoscChodnika + 1.5;
    });

    const drzewo = (x, y, rr) => { if (!kolidujeZRondem(x - 1, y - 1, 2, 2)) dek.drzewa.push({ x: z(x), y: z(y), r: z(rr ?? Z.zakres(r, 1.8, 3.2)), k: Math.floor(r() * 3) }); };
    const budynek = (x, y, w, h, typ, kolor, dach, h3) => {
      if (kolidujeZRondem(x, y, w, h)) return false;
      dek.budynki.push({ x: z(x), y: z(y), w: z(w), h: z(h), typ, kolor, dach, wys: z(Math.min(8, 1 + h3 / 4)), h3: z(h3), ziarno: Math.floor(r() * 1e6) });
      return true;
    };

    const palBloki = ['#9a9ad6', '#a8a3dc', '#8e8bc9', '#b3aee0', '#9fa6d8', '#a59bd1', '#c2b8a3', '#b9a48f'];
    const palDomy = ['#efe1c8', '#f0d2b4', '#e2d3ee', '#d3e0ee', '#f2e6d0', '#e8d5c0'];
    const palDachy = ['#c0705a', '#a5605a', '#8a73b8', '#7b6aa8', '#6f5a4e'];

    const zabudowa = (x, y, w, h, domy, o) => {
      const dz = domy ? Z.zakres(r, 13, 17) : Z.zakres(r, 18, 26);
      const nx = Math.max(1, Math.floor(w / dz)), ny = Math.max(1, Math.floor(h / dz));
      const lw = w / nx, lh = h / ny;
      for (let a = 0; a < nx; a++) for (let b = 0; b < ny; b++) {
        const brzeg = a === 0 || b === 0 || a === nx - 1 || b === ny - 1;
        const x0 = x + a * lw, y0 = y + b * lh;
        if (brzeg || r() < 0.25) {
          if (domy) {
            const bw = lw * Z.zakres(r, 0.5, 0.68), bh = lh * Z.zakres(r, 0.5, 0.68);
            const bx = x0 + Z.zakres(r, 1.5, lw - bw - 1.5), by = y0 + Z.zakres(r, 1.5, lh - bh - 1.5);
            budynek(bx, by, bw, bh, 'dom', Z.wybierz(r, palDomy), Z.wybierz(r, palDachy), Z.zakres(r, 6, 8.5));
            if (r() < 0.6) drzewo(x0 + lw * 0.5 + (bx > x0 + lw / 3 ? -lw * 0.3 : lw * 0.3), y0 + lh * 0.5, Z.zakres(r, 1.4, 2.2));
          } else {
            const m = Z.zakres(r, 1, 2.5);
            if (lw - 2 * m < 4 || lh - 2 * m < 4) continue;
            const k = Z.wybierz(r, palBloki);
            const pietra = Math.round(Z.zakres(r, 3, 6) + (1 - o) * Z.zakres(r, 2, 9));
            budynek(x0 + m, y0 + m, lw - 2 * m, lh - 2 * m, 'blok', k, Z.rozjasnij(k, 0.25), pietra * 3.1);
          }
        } else {
          const n = Z.calkowita(r, 1, 3);
          for (let t = 0; t < n; t++) drzewo(x0 + Z.zakres(r, 3, lw - 3), y0 + Z.zakres(r, 3, lh - 3));
        }
      }
    };

    const stacjaInfo = {
      szpital: { nazwa: 'Szpital', kolor: '#f3f3f6', dach: '#ffffff', h3: 16 },
      policja: { nazwa: 'Komenda Policji', kolor: '#9fb3d9', dach: '#c7d4ee', h3: 11 },
      straz: { nazwa: 'Straż Pożarna', kolor: '#d9534f', dach: '#ef8a86', h3: 9 },
    };

    let idBudowy = 1;
    for (const kom of this.komorki) {
      const x = kom.x + wciecie, y = kom.y + wciecie, w = kom.w - 2 * wciecie, h = kom.h - 2 * wciecie;
      if (w < 12 || h < 12) continue;
      const typObszaru = ['szpital', 'policja', 'straz'].includes(kom.typ) ? 'sluzby' : kom.typ;
      dek.obszary.push({ x: z(x), y: z(y), w: z(w), h: z(h), typ: typObszaru });
      const typ = kom.typ;
      if (typ === 'bloki' || typ === 'domy') zabudowa(x, y, w, h, typ === 'domy', kom.o);
      else if (typ === 'park') {
        let staw = null;
        if (r() < 0.5) {
          staw = { x: z(x + w / 2 + Z.zakres(r, -w * 0.1, w * 0.1)), y: z(y + h / 2), rx: z(w * Z.zakres(r, 0.15, 0.25)), ry: z(h * Z.zakres(r, 0.12, 0.2)) };
          dek.stawy.push(staw);
        }
        const n = Math.floor((w * h) / 110);
        for (let t = 0; t < n; t++) {
          const tx = x + Z.zakres(r, 3, w - 3), ty = y + Z.zakres(r, 3, h - 3);
          if (staw && ((tx - staw.x) / (staw.rx + 3)) ** 2 + ((ty - staw.y) / (staw.ry + 3)) ** 2 < 1) continue;
          drzewo(tx, ty);
        }
      } else if (typ === 'handel') {
        const poziomo = w > h;
        const bw = poziomo ? w * 0.55 : w - 4, bh = poziomo ? h - 4 : h * 0.55;
        const k = Z.wybierz(r, ['#b8b2e2', '#c7c2ea', '#a9a3d8', '#d6c9b5']);
        budynek(x + 2, y + 2, bw, bh, 'sklep', k, Z.rozjasnij(k, 0.3), Z.zakres(r, 7, 10));
        const px = poziomo ? x + bw + 5 : x + 2, py = poziomo ? y + 2 : y + bh + 5;
        const pw = poziomo ? w - bw - 7 : w - 4, ph = poziomo ? h - 4 : h - bh - 7;
        if (pw > 6 && ph > 6) dek.parkingi.push({ x: z(px), y: z(py), w: z(pw), h: z(ph) });
      } else if (typ === 'parking') {
        dek.parkingi.push({ x: z(x + 2), y: z(y + 2), w: z(w - 4), h: z(h - 4) });
        for (let t = 0; t < 4; t++) drzewo(x + Z.zakres(r, 2, w - 2), y + (t % 2 ? h - 1.5 : 1.5), 1.8);
      } else if (stacjaInfo[typ]) {
        const inf = stacjaInfo[typ];
        const bw = Math.min(w - 6, 46), bh = Math.min(h - 6, 30);
        const bx = x + (w - bw) / 2, by = y + 3;
        budynek(bx, by, bw, bh, typ, inf.kolor, inf.dach, inf.h3);
        dek.parkingi.push({ x: z(x + 3), y: z(by + bh + 4), w: z(w - 6), h: z(Math.max(6, h - bh - 10)) });
        // węzeł wyjazdowy: narożnik kwartału z najwyższym stopniem
        const narozniki = [this._id(kom.i, kom.j), this._id(kom.i + 1, kom.j), this._id(kom.i, kom.j + 1), this._id(kom.i + 1, kom.j + 1)]
          .map(id => miasto.pobierzSkrzyzowanie(id)).filter(Boolean).sort((a, b) => b.stopien - a.stopien);
        if (narozniki.length) {
          miasto.stacje.push({ typ, nazwa: inf.nazwa, idSkrzyzowania: narozniki[0].id, x: z(bx), y: z(by), w: z(bw), h: z(bh) });
        }
      } else if (typ === 'budowa') {
        const b = this._utworzBudowe(miasto, kom, x, y, w, h, idBudowy++, r);
        if (b) miasto.budowy.push(b);
      }
    }

    // szpaler drzew wzdłuż alei głównych
    for (const d of miasto.drogi) {
      if (d.typDrogi !== 'glowna') continue;
      const A = miasto.pobierzSkrzyzowanie(d.idSkrzyzowaniaA), B = miasto.pobierzSkrzyzowanie(d.idSkrzyzowaniaB);
      if (A.sterowanie === 'brzeg' || B.sterowanie === 'brzeg') continue;
      let ux = B.pozycjaX - A.pozycjaX, uy = B.pozycjaY - A.pozycjaY;
      const L = Math.hypot(ux, uy); ux /= L; uy /= L;
      const off = d.szerokosc / 2 + KONFIG.szerokoscChodnika + 0.9;
      for (let t = A.cofniecie + 10; t < L - B.cofniecie - 8; t += 13) {
        for (const s of [-1, 1]) drzewo(A.pozycjaX + ux * t - uy * off * s, A.pozycjaY + uy * t + ux * off * s, 1.6);
      }
    }

    // zieleń poza siatką ulic (z dala od dróg)
    const gx0 = this.xs[0] - wciecie, gx1 = this.xs[this.xs.length - 1] + wciecie;
    const gy0 = this.ys[0] - wciecie, gy1 = this.ys[this.ys.length - 1] + wciecie;
    const odcinki = miasto.drogi.map(d => {
      const A = miasto.pobierzSkrzyzowanie(d.idSkrzyzowaniaA), B = miasto.pobierzSkrzyzowanie(d.idSkrzyzowaniaB);
      return { ax: A.pozycjaX, ay: A.pozycjaY, bx: B.pozycjaX, by: B.pozycjaY, m: d.szerokosc / 2 + 5 };
    });
    const n = Math.floor((miasto.szerokosc + miasto.wysokosc) / 4);
    for (let t = 0; t < n * 3 && t < 3500; t++) {
      const tx = Z.zakres(r, 3, miasto.szerokosc - 3), ty = Z.zakres(r, 3, miasto.wysokosc - 3);
      if (tx > gx0 && tx < gx1 && ty > gy0 && ty < gy1) continue;
      if (odcinki.some(o => Narzedzia.rzutNaOdcinek(tx, ty, o.ax, o.ay, o.bx, o.by).d < o.m)) continue;
      drzewo(tx, ty);
    }
    miasto.dekoracje = dek;
  }

  _utworzBudowe(miasto, kom, x, y, w, h, id, r) {
    // droga, przy której stoi plac budowy (preferuj dolną/górną krawędź kwartału)
    const kand = [
      [this._id(kom.i, kom.j + 1), this._id(kom.i + 1, kom.j + 1)],
      [this._id(kom.i, kom.j), this._id(kom.i + 1, kom.j)],
      [this._id(kom.i, kom.j), this._id(kom.i, kom.j + 1)],
      [this._id(kom.i + 1, kom.j), this._id(kom.i + 1, kom.j + 1)],
    ];
    let droga = null;
    for (const [a, b] of kand) {
      droga = miasto.drogi.find(d => (d.idSkrzyzowaniaA === a && d.idSkrzyzowaniaB === b) || (d.idSkrzyzowaniaA === b && d.idSkrzyzowaniaB === a));
      if (droga) break;
    }
    const cx = x + w / 2, cy = y + h / 2;
    let pas = null;
    if (droga) {
      droga.limitBudowy = 30 / 3.6;
      // pas po stronie placu budowy (prawy bok pasa skierowany do placu), zewnętrzny
      for (const p of droga.pasy) {
        const mx = (p.x0 + p.x1) / 2, my = (p.y0 + p.y1) / 2;
        if ((cx - mx) * p.nx + (cy - my) * p.ny > 0 && (!pas || p.indeksWKierunku > pas.indeksWKierunku)) pas = p;
      }
    }
    const Z = Narzedzia;
    return {
      id, x: Z.zaokraglij(x), y: Z.zaokraglij(y), w: Z.zaokraglij(w), h: Z.zaokraglij(h),
      postep: Z.zaokraglij(Z.zakres(r, 0.05, 0.6), 100), pietra: Z.calkowita(r, 5, 12),
      kolor: Z.wybierz(r, ['#a8a3dc', '#9fa6d8', '#b3aee0', '#c2b8a3']),
      idDrogi: droga ? droga.id : null, idPasa: pas ? pas.id : null,
      katDzwigu: Z.zaokraglij(r() * TAU, 100),
    };
  }

  eksportuj() {
    return {
      id: this.id, idMiasta: this.idMiasta, liczbaDrog: this.liczbaDrog, liczbaSkrzyzowan: this.liczbaSkrzyzowan,
      rozmiarMiasta: this.rozmiarMiasta, kolumny: this.kolumny, wiersze: this.wiersze, gestosc: this.gestosc, ziarno: this.ziarno,
      udzialRond: this.udzialRond, autostrada: this.autostrada, wjazdy: this.wjazdy, liczbaBudow: this.liczbaBudow,
    };
  }
}
