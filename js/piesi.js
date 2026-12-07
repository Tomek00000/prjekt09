'use strict';
/**
 * SystemPieszych – piesi chodzą chodnikami, przechodzą przez jezdnię po przejściach (zebrach).
 * Na skrzyżowaniach z sygnalizacją czekają na czerwone dla pojazdów, gdzie indziej – na lukę w ruchu.
 * Pojazdy nie wjeżdżają na skrzyżowanie, gdy ktoś jest na przejściu na ich drodze.
 */
const NAROZNIKI = [{ sx: 1, sy: -1 }, { sx: -1, sy: -1 }, { sx: -1, sy: 1 }, { sx: 1, sy: 1 }]; // NE, NW, SW, SE
const RAMIONA_NAROZNIKA = [['N', 'E'], ['N', 'W'], ['S', 'W'], ['S', 'E']];
const WEKTOR_RAMIENIA = { N: { x: 0, y: -1 }, S: { x: 0, y: 1 }, E: { x: 1, y: 0 }, W: { x: -1, y: 0 } };
// narożnik po drugiej stronie ramienia
const PRZEZ_RAMIE = { N: { 0: 1, 1: 0 }, S: { 2: 3, 3: 2 }, E: { 0: 3, 3: 0 }, W: { 1: 2, 2: 1 } };
// narożnik u sąsiada po przejściu wzdłuż ramienia (odbicie względem osi prostopadłej)
const WZDLUZ_RAMIENIA = { N: { 0: 3, 1: 2 }, S: { 3: 0, 2: 1 }, E: { 0: 1, 3: 2 }, W: { 1: 0, 2: 3 } };

class SystemPieszych {
  constructor(silnik) {
    this.silnik = silnik;
    this.miasto = silnik.miasto;
    this.nastId = 1;
    this._licznik = 0;
    this.wezly = this.miasto.skrzyzowania.filter(s => s.sterowanie !== 'brzeg' && s.sasiedzi.some(x => x.droga.maChodnik));
  }

  get piesi() { return this.miasto.piesi; }

  docelowaLiczba() {
    const z = this.silnik.zegar, h = z.godzina;
    let f = 0.25 + 0.75 * z.popyt(h);
    if (h < 6 || h > 22) f *= 0.35;
    const w = KONFIG.pogoda[this.silnik.pogoda.globalna].piesi;
    return Math.round(KONFIG.piesi.maks * f * w * (this.silnik.opcje.piesi ?? 1) * Math.min(1.6, this.miasto.skrzyzowania.length / 70 + 0.4));
  }

  /* ---------- geometria chodników ---------- */
  _o(N) {
    const ch = KONFIG.szerokoscChodnika;
    return N.czyRondo ? (N.promienZewn + ch / 2) * 0.7071 : N.rozmiar / 2 + ch / 2;
  }
  _off(droga) { return droga.szerokosc / 2 + KONFIG.szerokoscChodnika / 2; }
  _dS(N, off) {
    const ch = KONFIG.szerokoscChodnika;
    if (N.czyRondo) { const R = N.promienZewn + ch / 2; return Math.sqrt(Math.max(1, R * R - off * off)); }
    return Math.max(this._o(N), N.rozmiar / 2 + ch / 2);
  }
  _dZ(N) { return (N.czyRondo ? N.promienZewn : N.rozmiar / 2) + 2; }
  naroznik(N, q) { const o = this._o(N), c = NAROZNIKI[q]; return { x: N.pozycjaX + c.sx * o, y: N.pozycjaY + c.sy * o }; }
  _bok(q, A) {
    const c = NAROZNIKI[q], u = WEKTOR_RAMIENIA[A];
    const dot = c.sx * u.x + c.sy * u.y;
    return { x: c.sx - dot * u.x, y: c.sy - dot * u.y };
  }

  /* ---------- tworzenie pieszych ---------- */
  dodajPieszego() {
    if (!this.wezly.length) return null;
    for (let proba = 0; proba < 6; proba++) {
      const N = this.wezly[Math.floor(Math.random() * this.wezly.length)];
      const q = Math.floor(Math.random() * 4);
      const pt = this.naroznik(N, q);
      const pog = KONFIG.pogoda[this.silnik.pogoda.wPunkcie(pt.x, pt.y)];
      if (Math.random() > pog.piesi) continue;
      const ubrania = ['#3f51b5', '#e91e63', '#009688', '#ff9800', '#795548', '#607d8b', '#9c27b0', '#4caf50', '#f44336', '#ffffff'];
      const p = {
        id: this.nastId++, x: pt.x, y: pt.y, kat: 0,
        wezel: N.id, naroznik: q, kolejka: [], sciezka: null, s: 0,
        v: Narzedzia.zakres(Math.random, KONFIG.piesi.predkosc[0], KONFIG.piesi.predkosc[1]),
        stan: 'idzie', czekanie: 0, wiek: 0, maxWiek: Narzedzia.zakres(Math.random, 150, 420),
        kolor: ubrania[Math.floor(Math.random() * ubrania.length)],
        spodnie: ['#263238', '#37474f', '#1a237e', '#4e342e'][Math.floor(Math.random() * 4)],
        skora: ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac'][Math.floor(Math.random() * 5)],
        parasol: ['#e53935', '#1e88e5', '#fdd835', '#43a047', '#8e24aa'][Math.floor(Math.random() * 5)],
        faza: Math.random() * 10, poprzednieRamie: null,
      };
      this.miasto.piesi.push(p);
      this._zaplanuj(p);
      return p;
    }
    return null;
  }

  _zaplanuj(p) {
    const N = this.miasto.pobierzSkrzyzowanie(p.wezel);
    const q = p.naroznik;
    const opcje = [];
    for (const A of RAMIONA_NAROZNIKA[q]) {
      const r = N.ramiona.get(A);
      if (r && r.droga.maChodnik) {
        opcje.push({ typ: 'wzdluz', A, w: A === p.poprzednieRamie ? 0.4 : 2 });
        if (N.maPrzejscia) opcje.push({ typ: 'przez', A, w: 1.3 });
      } else if (!r) {
        opcje.push({ typ: 'dookola', A, w: 0.6 });
      }
    }
    const o = Narzedzia.wybierzWazone(Math.random, opcje, x => x.w);
    const C = this.naroznik(N, q);
    p.kolejka = [];
    if (!o) { p.kolejka.push({ punkty: [C, C], typ: 'idzie' }); return; }
    if (o.typ === 'dookola') {
      const q2 = PRZEZ_RAMIE[o.A][q];
      p.kolejka.push({ punkty: [C, this.naroznik(N, q2)], typ: 'idzie', koniec: { wezel: N.id, naroznik: q2 } });
    } else if (o.typ === 'przez') {
      const r = N.ramiona.get(o.A), u = WEKTOR_RAMIENIA[o.A], off = this._off(r.droga), dZ = this._dZ(N);
      const v1 = this._bok(q, o.A), q2 = PRZEZ_RAMIE[o.A][q], v2 = this._bok(q2, o.A);
      const Z1 = { x: N.pozycjaX + u.x * dZ + v1.x * off, y: N.pozycjaY + u.y * dZ + v1.y * off };
      const Z2 = { x: N.pozycjaX + u.x * dZ + v2.x * off, y: N.pozycjaY + u.y * dZ + v2.y * off };
      p.kolejka.push({ punkty: [C, Z1], typ: 'idzie' });
      p.kolejka.push({ punkty: [Z1, Z2], typ: 'przejscie', wezel: N.id, idDrogi: r.droga.id });
      p.kolejka.push({ punkty: [Z2, this.naroznik(N, q2)], typ: 'idzie', koniec: { wezel: N.id, naroznik: q2 } });
    } else {
      const r = N.ramiona.get(o.A), M = this.miasto.pobierzSkrzyzowanie(r.id);
      const u = WEKTOR_RAMIENIA[o.A], v = this._bok(q, o.A), off = this._off(r.droga);
      const P1 = { x: N.pozycjaX + u.x * this._dS(N, off) + v.x * off, y: N.pozycjaY + u.y * this._dS(N, off) + v.y * off };
      const P2 = { x: M.pozycjaX - u.x * this._dS(M, off) + v.x * off, y: M.pozycjaY - u.y * this._dS(M, off) + v.y * off };
      const q2 = WZDLUZ_RAMIENIA[o.A][q];
      const odwr = { N: 'S', S: 'N', E: 'W', W: 'E' }[o.A];
      p.kolejka.push({ punkty: [C, P1, P2, this.naroznik(M, q2)], typ: 'idzie', koniec: { wezel: M.id, naroznik: q2, ramie: odwr } });
    }
    this._nastepnyOdcinek(p);
  }

  _nastepnyOdcinek(p) {
    const o = p.kolejka.shift();
    if (!o) { p.sciezka = null; return; }
    p.odcinek = o;
    p.sciezka = new Sciezka(o.punkty);
    p.s = 0;
    p.stan = o.typ === 'przejscie' ? 'czeka' : 'idzie';
    p.czekanie = 0;
  }

  czyMoznaPrzejsc(N, idDrogi) {
    if (N.policjant) {
      const g = N.grupaDrogi(idDrogi);
      const G = KONFIG.policjant.zielone, P = KONFIG.policjant.przerwa;
      const f = N.policjant.t % (G + P);
      return N.policjant.faza !== -1 && N.policjant.faza !== g && f < 6;
    }
    const sg = N.sygnalizacjaDla(idDrogi);
    // faza dla pieszych: tylko pierwsze sekundy czerwonego dla pojazdów, aby skręcający mogli później przejechać
    if (sg) return sg.stan === 'czerwone' && sg.pozostalo > 6 && sg.czasCzerwonego - sg.pozostalo < 9;
    for (const pas of this.miasto.pasyDo(N.id)) {
      if (pas.wyjazdy.length) { if (pas.idDrogi === idDrogi) return false; }
      const q = pas.pojazdy.find(x => !x.przeszkoda && !x.stacjonarny);
      if (!q) continue;
      const d = pas.dlugosc - q.s;
      // pojazd długo czekający przy linii ma teraz pierwszeństwo (płynność ruchu)
      if (d < 8 && q.czasPostoju > 4 && q.nastepnyPas && (pas.idDrogi === idDrogi || q.nastepnyPas.idDrogi === idDrogi)) return false;
      if (pas.idDrogi !== idDrogi) continue;
      if (d < Math.max(12, q.predkosc * 2.5) && q.predkosc > 1) return false;
      if (q.zobowiazany) return false;
    }
    for (const pas of this.miasto.pasyZ(N.id)) if (pas.idDrogi === idDrogi && pas.rezerwacje.length) return false;
    return true;
  }

  aktualizuj(dt) {
    const piesi = this.miasto.piesi;
    this._licznik += dt;
    if (this._licznik > 0.5) {
      this._licznik = 0;
      const cel = this.docelowaLiczba();
      if (piesi.length < cel) for (let i = 0; i < 3 && piesi.length < cel; i++) this.dodajPieszego();
    }
    const doUsuniecia = [];
    for (const p of piesi) {
      p.wiek += dt;
      if (!p.sciezka) { doUsuniecia.push(p); continue; }
      const o = p.odcinek;
      if (p.stan === 'czeka') {
        const N = this.miasto.pobierzSkrzyzowanie(o.wezel);
        p.czekanie += dt;
        const sg = N.sygnalizacjaDla(o.idDrogi);
        const wymus = !sg && !N.policjant && p.czekanie > 35;
        if (this.czyMoznaPrzejsc(N, o.idDrogi) || wymus) {
          p.stan = 'przechodzi';
          if (!N.przejscia.has(o.idDrogi)) N.przejscia.set(o.idDrogi, new Set());
          N.przejscia.get(o.idDrogi).add(p);
        } else {
          const pt = p.sciezka.punkt(0);
          p.x = pt.x; p.y = pt.y; p.kat = pt.kat;
          continue;
        }
      }
      const pog = KONFIG.pogoda[this.silnik.pogoda.wPunkcie(p.x, p.y)];
      const v = p.v * (p.stan === 'przechodzi' ? 1.15 : 1) * (pog === KONFIG.pogoda.oblodzenie ? 0.6 : 1);
      p.s += v * dt;
      p.faza += v * dt * 2.2;
      const pt = p.sciezka.punkt(Math.min(p.s, p.sciezka.dlugosc));
      p.x = pt.x; p.y = pt.y; p.kat = pt.kat;
      if (p.s >= p.sciezka.dlugosc) {
        if (p.stan === 'przechodzi') {
          const N = this.miasto.pobierzSkrzyzowanie(o.wezel);
          const zb = N.przejscia.get(o.idDrogi);
          if (zb) zb.delete(p);
        }
        if (o.koniec) {
          p.wezel = o.koniec.wezel; p.naroznik = o.koniec.naroznik; p.poprzednieRamie = o.koniec.ramie || null;
          if (p.wiek > p.maxWiek) { doUsuniecia.push(p); continue; }
          this._zaplanuj(p);
        } else {
          this._nastepnyOdcinek(p);
        }
      }
    }
    for (const p of doUsuniecia) this.usun(p);
  }

  usun(p) {
    if (p.stan === 'przechodzi' && p.odcinek) {
      const N = this.miasto.pobierzSkrzyzowanie(p.odcinek.wezel);
      const zb = N && N.przejscia.get(p.odcinek.idDrogi);
      if (zb) zb.delete(p);
    }
    Narzedzia.usunZTablicy(this.miasto.piesi, p);
  }

  wypelnij() {
    const cel = this.docelowaLiczba();
    for (let i = 0; i < cel * 2 && this.miasto.piesi.length < cel; i++) {
      const p = this.dodajPieszego();
      if (p && p.sciezka) {
        p.s = Math.random() * p.sciezka.dlugosc * (p.odcinek.typ === 'idzie' ? 1 : 0);
        const pt = p.sciezka.punkt(p.s); p.x = pt.x; p.y = pt.y;
      }
    }
  }
}
