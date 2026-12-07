'use strict';
/**
 * Modele danych – encje z diagramu ERD:
 * MIASTO, DROGA, PAS_DROGI, SKRZYZOWANIE, SYGNALIZACJA_SWIETLNA, POJAZD, SYMULACJA, HISTORIA_SYMULACJI.
 */

const TAU = Math.PI * 2;

/* ===================== SKRZYZOWANIE ===================== */
class Skrzyzowanie {
  constructor(d) {
    this.id = d.id;
    this.idMiasta = d.idMiasta;
    this.pozycjaX = d.pozycjaX;
    this.pozycjaY = d.pozycjaY;
    this.typ = d.typ || 'skrzyzowanie';
    this.sterowanie = d.sterowanie || null;   // sygnalizacja | pierwszenstwo | rondo | rondo_sygnalizacja | brzeg | brak
    this.osGlowna = d.osGlowna ?? 1;           // dla pierwszeństwa: 0 – oś pionowa, 1 – pozioma
    this.promien = d.promien || 0;             // promień toru jazdy ronda
    this.atrakcyjnosc = d.atrakcyjnosc ?? 1;   // cele podróży (praca, usługi)
    this.mieszkalnosc = d.mieszkalnosc ?? 1;   // źródła podróży (mieszkania)
    // dane wyliczane
    this.sasiedzi = [];
    this.ramiona = new Map();                  // 'N' | 'E' | 'S' | 'W' -> { id, droga }
    this.sygnalizacje = [];
    this._sygnalizacjaWgDrogi = new Map();
    this.rozmiar = 7;
    this.cofniecie = 4;
    this.maPrzejscia = false;
    this._resetRuntime();
  }
  _resetRuntime() {
    this.przejscia = new Map();   // idDrogi -> Set pieszych na przejściu
    this.policjant = null;
    this.wypadek = null;
    this.rondoPojazdy = [];
    this._alarmPas = null;
  }
  get stopien() { return this.sasiedzi.length; }
  get maSygnalizacje() { return this.sygnalizacje.length > 0; }
  get czyRondo() { return this.sterowanie === 'rondo' || this.sterowanie === 'rondo_sygnalizacja'; }
  get promienZewn() { return this.promien + 2.25; }
  get promienWyspy() { return Math.max(3, this.promien - 2.25); }
  sygnalizacjaDla(idDrogi) { return this._sygnalizacjaWgDrogi.get(idDrogi) || null; }

  static kierunekRamienia(dx, dy) {
    if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'E' : 'W';
    return dy > 0 ? 'S' : 'N';
  }
  ramieDrogi(idDrogi) {
    for (const [k, r] of this.ramiona) if (r.droga.id === idDrogi) return k;
    return null;
  }
  /** 0 – wlot pionowy (N/S), 1 – poziomy (E/W). */
  grupaDrogi(idDrogi) { const r = this.ramieDrogi(idDrogi); return r === 'E' || r === 'W' ? 1 : 0; }
}

/* ===================== DROGA ===================== */
class Droga {
  constructor(d) {
    this.id = d.id;
    this.idMiasta = d.idMiasta;
    this.idSkrzyzowaniaA = d.idSkrzyzowaniaA;
    this.idSkrzyzowaniaB = d.idSkrzyzowaniaB;
    this.dlugosc = d.dlugosc;
    this.liczbaPasow = d.liczbaPasow;
    this.predkoscMaksymalna = d.predkoscMaksymalna;
    this.typDrogi = d.typDrogi || 'lokalna';
    this.zamknieta = !!d.zamknieta;
    this.limitBudowy = d.limitBudowy || 0;
    this.pasy = [];
    this.obciazenie = 0;
  }
  get pasyNaKierunek() { return Math.max(1, Math.floor(this.liczbaPasow / 2)); }
  get polSrodka() { return this.typDrogi === 'autostrada' ? KONFIG.pasRozdzielczyAutostrady : 0; }
  get szerokosc() { return this.pasyNaKierunek * 2 * KONFIG.szerokoscPasa + 2 * this.polSrodka; }
  get maChodnik() { const t = KONFIG.typyDrog[this.typDrogi]; return t ? t.chodnik : true; }
  get nazwaTypu() { const t = KONFIG.typyDrog[this.typDrogi]; return t ? t.nazwa : this.typDrogi; }
  drugiKoniec(id) { return id === this.idSkrzyzowaniaA ? this.idSkrzyzowaniaB : this.idSkrzyzowaniaA; }
}

/* ===================== PAS_DROGI ===================== */
class PasDrogi {
  constructor(d) {
    this.id = d.id;
    this.idDrogi = d.idDrogi;
    this.numerPasa = d.numerPasa;
    this.kierunekRuchu = d.kierunekRuchu || '';
    this.zSkrzyzowania = d.zSkrzyzowania;
    this.doSkrzyzowania = d.doSkrzyzowania;
    this.indeksWKierunku = d.indeksWKierunku ?? 0;
    this._resetRuntime();
  }
  _resetRuntime() {
    this.pojazdy = [];        // pojazdy i przeszkody, malejąco po s
    this.wyjazdy = [];
    this.rezerwacje = [];
    this.objezdzajacy = 0;
    this.strefaObjazdu = null;
    this.gestosc = 0;
  }

  ustawGeometrie(A, B, droga) {
    let dx = B.pozycjaX - A.pozycjaX, dy = B.pozycjaY - A.pozycjaY;
    const L = Math.hypot(dx, dy) || 1;
    dx /= L; dy /= L;
    const nx = -dy, ny = dx;
    const off = droga.polSrodka + (this.indeksWKierunku + 0.5) * KONFIG.szerokoscPasa;
    this.dx = dx; this.dy = dy; this.nx = nx; this.ny = ny;
    this.x0 = A.pozycjaX + dx * A.cofniecie + nx * off;
    this.y0 = A.pozycjaY + dy * A.cofniecie + ny * off;
    this.x1 = B.pozycjaX - dx * B.cofniecie + nx * off;
    this.y1 = B.pozycjaY - dy * B.cofniecie + ny * off;
    this.dlugosc = Math.max(1, L - A.cofniecie - B.cofniecie);
    this.kat = Math.atan2(dy, dx);
    this.kierunekRuchu = Narzedzia.kierunekKompasu(dx, dy);
    this.droga = droga;
  }
  get vmax() {
    const d = this.droga;
    return d.limitBudowy ? Math.min(d.predkoscMaksymalna, d.limitBudowy) : d.predkoscMaksymalna;
  }
  punkt(s) { return { x: this.x0 + this.dx * s, y: this.y0 + this.dy * s, kat: this.kat }; }
}

/* ===================== SYGNALIZACJA_SWIETLNA ===================== */
class SygnalizacjaSwietlna {
  constructor(d) {
    this.id = d.id;
    this.idSkrzyzowania = d.idSkrzyzowania;
    this.idDrogi = d.idDrogi;
    this.grupa = d.grupa || 0;
    this.stan = d.stan || 'czerwone';
    this.czasZielonego = d.czasZielonego;
    this.czasCzerwonego = d.czasCzerwonego;
    this.czasZoltego = d.czasZoltego;
    this.przesuniecie = d.przesuniecie || 0;
    this.pozostalo = 0;
  }
  get cykl() { return this.czasZielonego + this.czasZoltego + this.czasCzerwonego; }

  aktualizujStan(czas) {
    const G = this.czasZielonego, Y = this.czasZoltego;
    const wc = (this.czasCzerwonego - G - Y) / 2;
    const przes = this.grupa * (G + Y + wc);
    const c = this.cykl;
    const f = (((czas + this.przesuniecie - przes) % c) + c) % c;
    if (f < G) { this.stan = 'zielone'; this.pozostalo = G - f; }
    else if (f < G + Y) { this.stan = 'zolte'; this.pozostalo = G + Y - f; }
    else { this.stan = 'czerwone'; this.pozostalo = c - f; }
    return this.stan;
  }
}

/* ===================== POJAZD ===================== */
class Pojazd {
  constructor(d) {
    const t = KONFIG.typyPojazdow[d.typ];
    this.id = d.id;
    this.typPojazdu = d.typ;
    this.idDrogi = null;
    this.dlugosc = t.dlugosc;
    this.szerokosc = t.szerokosc;
    this.wysokosc = t.wysokosc;
    this.maksymalnaPredkosc = t.predkoscMaks;
    this.aBaz = t.przyspieszenie;
    this.bBaz = t.hamowanie;
    this.kolor = d.kolor;

    // kierowca
    this.kierowca = d.kierowca || 'standardowy';
    this.pijany = !!d.pijany;
    this.uprzywilejowany = !!t.sluzby;
    this.parKierowcy = this.uprzywilejowany ? KONFIG.kierowcaSluzb : (this.pijany ? KONFIG.kierowcaPijany : KONFIG.typyKierowcow[this.kierowca]);
    this.wspolczynnik = d.wspolczynnik || 1;
    this.predkosc = 0;
    this.przysp = 0;
    this._bufor = [];
    this._czekaStart = 0;
    this._fazaPijany = Math.random() * 10;

    this.trasa = d.trasa;
    this.indeks = 0;
    this.cel = d.trasa[d.trasa.length - 1];
    this.wersjaTrasy = d.wersjaTrasy ?? 0;

    this.pas = null;
    this.krzywa = null;
    this.poprzedniaKrzywa = null;
    this.s = 0;

    this.nastepnyPas = null;
    this.mozeWjechac = false;
    this.zobowiazany = false;
    this.czekalNaSkret = false;
    this.wjechalNaCzerwonym = 0;

    // stany specjalne
    this.rozbity = false;
    this.zaparkowany = false;
    this.stalaPozycja = null;
    this.misja = null;          // dla służb: { wypadek, etap, celPas, celS, stacja }
    this.sygnal = this.uprzywilejowany;
    this.ustepuje = 0;          // czas do końca ustępowania pojazdowi uprzywilejowanemu
    this.objazdy = [];
    this.objezdza = false;
    this.offsetBoczny = 0;
    this.cooldownPasa = 2;
    this.wypadekRef = null;

    this.czasPostoju = 0;
    this.czasPodrozy = 0;
    this.przebytaDroga = 0;
    this.wiek = 0;
    this.usuniety = false;
    this.pogoda = 'slonecznie';

    this.pozycjaX = 0;
    this.pozycjaY = 0;
    this.kat = 0;
    this.kierunek = '';
  }

  get stacjonarny() { return this.rozbity || this.zaparkowany; }
  get objazdDozwolony() {
    if (this.zaparkowany) return true;
    return !!(this.rozbity && this.wypadekRef && this.wypadekRef.zabezpieczony);
  }
  get nazwaKierowcy() { return this.parKierowcy.nazwa; }

  czyOstatniOdcinek() { return !this.krzywa && this.indeks + 2 >= this.trasa.length; }

  _punktNa(s) {
    if (this.krzywa) {
      if (s >= 0) return this.krzywa.sciezka.punkt(s);
      const pz = this.krzywa.pasZ;
      return pz.punkt(pz.dlugosc + s);
    }
    if (s >= 0 || !this.poprzedniaKrzywa) return this.pas.punkt(s);
    const k = this.poprzedniaKrzywa;
    return k.sciezka.punkt(k.dlugosc + s);
  }

  aktualizujPozycje() {
    if (this.stalaPozycja) {
      this.pozycjaX = this.stalaPozycja.x; this.pozycjaY = this.stalaPozycja.y; this.kat = this.stalaPozycja.kat;
      return;
    }
    if (!this.pas && !this.krzywa) return;
    const przod = this._punktNa(this.s);
    const tyl = this._punktNa(this.s - this.dlugosc);
    let x = (przod.x + tyl.x) / 2, y = (przod.y + tyl.y) / 2;
    const dx = przod.x - tyl.x, dy = przod.y - tyl.y;
    if (dx * dx + dy * dy > 1e-6) this.kat = Math.atan2(dy, dx);
    let kat = this.kat;
    if (this.offsetBoczny) {
      x += -Math.sin(kat) * this.offsetBoczny;
      y += Math.cos(kat) * this.offsetBoczny;
    }
    if (this.rozbity && this.katUszkodzenia) kat += this.katUszkodzenia;
    if (this.pijany && this.predkosc > 2) kat += Math.sin(this._fazaPijany * 1.7) * 0.06;
    this.pozycjaX = x; this.pozycjaY = y;
    this.katRysowania = kat;
    this.kierunek = Narzedzia.kierunekKompasu(dx, dy);
  }
}

/* ===================== MIASTO ===================== */
class Miasto {
  constructor(d) {
    this.id = d.id;
    this.nazwa = d.nazwa;
    this.szerokosc = d.szerokosc;
    this.wysokosc = d.wysokosc;
    this.dataUtworzenia = d.dataUtworzenia || new Date().toISOString();
    this.ziarno = d.ziarno ?? 0;

    this.drogi = [];
    this.skrzyzowania = [];
    this.sygnalizacje = [];
    this.pasy = [];
    this.pojazdy = [];
    this.piesi = [];
    this.stacje = [];
    this.budowy = [];
    this.remonty = [];
    this.latarnie = [];
    this.dekoracje = { obszary: [], budynki: [], drzewa: [], parkingi: [], stawy: [] };

    this.wersjaSieci = 1;
    this.wersjaStatyczna = 1;
    this.karaDrogi = new Map();
    this.karaWezlow = new Map();

    this._skrz = new Map();
    this._drogi = new Map();
    this._pasyKierunek = new Map();
    this._pasyDo = new Map();
    this._pasyZ = new Map();
    this._krzywe = new Map();
  }

  utworzMape(szerokosc, wysokosc) { this.szerokosc = szerokosc; this.wysokosc = wysokosc; }
  dodajSkrzyzowanie(s) { this.skrzyzowania.push(s); this._skrz.set(s.id, s); }
  dodajDroge(d) { this.drogi.push(d); this._drogi.set(d.id, d); }
  dodajSygnalizacje(sg) { this.sygnalizacje.push(sg); }

  pobierzSkrzyzowanie(id) { return this._skrz.get(id); }
  pobierzDroge(id) { return this._drogi.get(id); }
  pobierzDrogi() { return this.drogi; }
  pobierzPojazdy() { return this.pojazdy; }
  pasyMiedzy(od, doW) { return this._pasyKierunek.get(od + '>' + doW) || []; }
  pasyDo(idSkrz) { return this._pasyDo.get(idSkrz) || []; }
  pasyZ(idSkrz) { return this._pasyZ.get(idSkrz) || []; }
  get dlugoscSieci() { return this.drogi.reduce((s, d) => s + d.dlugosc, 0); }
  zmienSiec() { this.wersjaSieci++; }

  zbudujStrukture() {
    this._skrz = new Map(this.skrzyzowania.map(s => [s.id, s]));
    this._drogi = new Map(this.drogi.map(d => [d.id, d]));
    for (const s of this.skrzyzowania) {
      s.sasiedzi = []; s.ramiona = new Map(); s.sygnalizacje = []; s._sygnalizacjaWgDrogi = new Map();
      s._resetRuntime();
    }
    for (const d of this.drogi) {
      const A = this._skrz.get(d.idSkrzyzowaniaA), B = this._skrz.get(d.idSkrzyzowaniaB);
      if (!A || !B) throw new Error(`Droga ${d.id} odwołuje się do nieistniejącego skrzyżowania.`);
      d.dlugosc = Narzedzia.zaokraglij(Math.hypot(B.pozycjaX - A.pozycjaX, B.pozycjaY - A.pozycjaY));
      A.sasiedzi.push({ id: B.id, droga: d });
      B.sasiedzi.push({ id: A.id, droga: d });
      A.ramiona.set(Skrzyzowanie.kierunekRamienia(B.pozycjaX - A.pozycjaX, B.pozycjaY - A.pozycjaY), { id: B.id, droga: d });
      B.ramiona.set(Skrzyzowanie.kierunekRamienia(A.pozycjaX - B.pozycjaX, A.pozycjaY - B.pozycjaY), { id: A.id, droga: d });
      d.pasy = [];
    }
    for (const sg of this.sygnalizacje) {
      const s = this._skrz.get(sg.idSkrzyzowania);
      if (!s) continue;
      s.sygnalizacje.push(sg);
      s._sygnalizacjaWgDrogi.set(sg.idDrogi, sg);
    }
    for (const s of this.skrzyzowania) {
      if (!s.sterowanie) {
        s.sterowanie = s.maSygnalizacje ? 'sygnalizacja' : (s.stopien >= 3 ? 'pierwszenstwo' : 'brak');
      }
      if (s.czyRondo && !s.promien) s.promien = KONFIG.promienRonda.maly;
      const bezPieszych = s.sasiedzi.some(x => !x.droga.maChodnik);
      s.maPrzejscia = s.stopien >= 3 && !bezPieszych && s.sterowanie !== 'brzeg';
      const maxSzer = s.sasiedzi.reduce((m, x) => Math.max(m, x.droga.szerokosc), KONFIG.szerokoscPasa * 2);
      if (s.czyRondo) {
        s.rozmiar = 2 * s.promienZewn;
        s.cofniecie = s.promienZewn + 1.5 + (s.maPrzejscia ? KONFIG.odstepPrzejscia : 0);
      } else {
        s.rozmiar = maxSzer;
        s.cofniecie = s.rozmiar / 2 + (s.maPrzejscia || s.maSygnalizacje ? KONFIG.odstepPrzejscia : 0.5);
      }
    }

    if (this.pasy.length === 0) this._utworzPasy();

    this._pasyKierunek = new Map();
    this._pasyDo = new Map();
    this._pasyZ = new Map();
    const dodaj = (mapa, k, p) => { if (!mapa.has(k)) mapa.set(k, []); mapa.get(k).push(p); };
    for (const p of this.pasy) {
      const d = this._drogi.get(p.idDrogi);
      p.ustawGeometrie(this._skrz.get(p.zSkrzyzowania), this._skrz.get(p.doSkrzyzowania), d);
      p._resetRuntime();
      d.pasy.push(p);
      dodaj(this._pasyKierunek, p.zSkrzyzowania + '>' + p.doSkrzyzowania, p);
      dodaj(this._pasyDo, p.doSkrzyzowania, p);
      dodaj(this._pasyZ, p.zSkrzyzowania, p);
    }
    for (const lista of this._pasyKierunek.values()) lista.sort((a, b) => a.indeksWKierunku - b.indeksWKierunku);
    for (const p of this.pasy) {
      const lista = this.pasyMiedzy(p.zSkrzyzowania, p.doSkrzyzowania);
      p.sasiednie = lista.filter(x => x !== p && Math.abs(x.indeksWKierunku - p.indeksWKierunku) === 1);
      p.przeciwny = this.pasyMiedzy(p.doSkrzyzowania, p.zSkrzyzowania)[0] || null;
    }
    this._krzywe = new Map();
    this.pojazdy = [];
    this.piesi = [];
    this._zbudujLatarnie();
  }

  _utworzPasy() {
    let id = 1;
    for (const d of this.drogi) {
      const n = d.pasyNaKierunek;
      for (let k = 0; k < n; k++)
        this.pasy.push(new PasDrogi({ id: id++, idDrogi: d.id, numerPasa: k + 1, zSkrzyzowania: d.idSkrzyzowaniaA, doSkrzyzowania: d.idSkrzyzowaniaB, indeksWKierunku: k }));
      for (let k = 0; k < n; k++)
        this.pasy.push(new PasDrogi({ id: id++, idDrogi: d.id, numerPasa: n + k + 1, zSkrzyzowania: d.idSkrzyzowaniaB, doSkrzyzowania: d.idSkrzyzowaniaA, indeksWKierunku: k }));
    }
  }

  _zbudujLatarnie() {
    this.latarnie = [];
    for (const d of this.drogi) {
      const A = this._skrz.get(d.idSkrzyzowaniaA), B = this._skrz.get(d.idSkrzyzowaniaB);
      let ux = B.pozycjaX - A.pozycjaX, uy = B.pozycjaY - A.pozycjaY;
      const L = Math.hypot(ux, uy); ux /= L; uy /= L;
      const nx = -uy, ny = ux;
      const autostrada = d.typDrogi === 'autostrada';
      const off = autostrada ? 0 : d.szerokosc / 2 + KONFIG.szerokoscChodnika * 0.75;
      const krok = autostrada ? 45 : 32;
      let strona = 1;
      for (let t = A.cofniecie + 8; t < L - B.cofniecie - 4; t += krok) {
        this.latarnie.push({ x: A.pozycjaX + ux * t + nx * off * strona, y: A.pozycjaY + uy * t + ny * off * strona, srodkowa: autostrada });
        if (!autostrada) strona = -strona;
      }
    }
  }

  /** Tor przejazdu przez skrzyżowanie / rondo z pasa p1 na p2. */
  krzywa(p1, p2) {
    const klucz = p1.id + '>' + p2.id;
    let k = this._krzywe.get(klucz);
    if (k) return k;
    const wezel = this._skrz.get(p1.doSkrzyzowania);
    const p0 = { x: p1.x1, y: p1.y1 }, p3 = { x: p2.x0, y: p2.y0 };
    const d1 = { x: p1.dx, y: p1.dy }, d2 = { x: p2.dx, y: p2.dy };
    let punkty, typ, vmax, thetaIn = 0, thetaOut = 0, rondo = false;

    const bezier = () => {
      const dot = d1.x * d2.x + d1.y * d2.y, cross = d1.x * d2.y - d1.y * d2.x;
      const dist = Math.hypot(p3.x - p0.x, p3.y - p0.y);
      let a;
      if (dot > 0.7) { typ = 'prosto'; a = dist / 3; }
      else if (dot < -0.7) { typ = 'zawracanie'; a = Math.max(4, dist * 0.9); }
      else { typ = cross > 0 ? 'prawo' : 'lewo'; a = dist * 0.4; }
      punkty = probkujBeziera(p0, { x: p0.x + d1.x * a, y: p0.y + d1.y * a }, { x: p3.x - d2.x * a, y: p3.y - d2.y * a }, p3, 18);
      vmax = typ === 'prosto' ? Math.min(p1.vmax, p2.vmax) : KONFIG.predkoscNaZakrecie[typ];
    };

    if (wezel.czyRondo) {
      const cx = wezel.pozycjaX, cy = wezel.pozycjaY, R = wezel.promien;
      const thIn = Math.atan2(p0.y - cy, p0.x - cx), thOut = Math.atan2(p3.y - cy, p3.x - cx);
      let delta = (((thIn - thOut) % TAU) + TAU) % TAU;
      if (delta < 0.05) delta += TAU;
      const alfa = 0.42;
      if (delta < 2 * alfa + 0.25) {
        bezier();
        typ = 'prawo';
      } else {
        const thA = thIn - alfa, thB = thOut + alfa;
        const pt = (th) => ({ x: cx + R * Math.cos(th), y: cy + R * Math.sin(th) });
        const tg = (th) => ({ x: Math.sin(th), y: -Math.cos(th) });
        const A = pt(thA), tA = tg(thA), B = pt(thA - (delta - 2 * alfa)), tB = tg(thA - (delta - 2 * alfa));
        const k1 = Math.hypot(A.x - p0.x, A.y - p0.y) * 0.45, k2 = Math.hypot(p3.x - B.x, p3.y - B.y) * 0.45;
        punkty = probkujBeziera(p0, { x: p0.x + d1.x * k1, y: p0.y + d1.y * k1 }, { x: A.x - tA.x * k1, y: A.y - tA.y * k1 }, A, 10);
        const luk = delta - 2 * alfa, n = Math.max(2, Math.ceil(luk / 0.08));
        for (let i = 1; i <= n; i++) punkty.push(pt(thA - (luk * i) / n));
        punkty.push(...probkujBeziera(B, { x: B.x + tB.x * k2, y: B.y + tB.y * k2 }, { x: p3.x - d2.x * k2, y: p3.y - d2.y * k2 }, p3, 10, true));
        typ = 'rondo';
        vmax = KONFIG.predkoscNaZakrecie.rondo;
        thetaIn = thA; thetaOut = thA - luk;
        rondo = true;
      }
    } else {
      bezier();
    }
    const sciezka = new Sciezka(punkty);
    k = { id: klucz, pasZ: p1, pasDo: p2, sciezka, dlugosc: sciezka.dlugosc, vmax, typ, rondo, thetaIn, thetaOut, wezel, pojazdy: [] };
    this._krzywe.set(klucz, k);
    return k;
  }

  /* --- pojazdy --- */
  dodajPojazd(p) { this.pojazdy.push(p); }

  odlaczPojazd(p) {
    if (p.krzywa) {
      Narzedzia.usunZTablicy(p.krzywa.pojazdy, p);
      Narzedzia.usunZTablicy(p.krzywa.pasZ.wyjazdy, p);
      Narzedzia.usunZTablicy(p.krzywa.pasDo.rezerwacje, p);
      if (p.krzywa.rondo) Narzedzia.usunZTablicy(p.krzywa.wezel.rondoPojazdy, p);
    } else if (p.pas) {
      Narzedzia.usunZTablicy(p.pas.pojazdy, p);
    }
  }

  usunPojazd(p) {
    Narzedzia.usunZTablicy(this.pojazdy, p);
    if (!p.stalaPozycja) this.odlaczPojazd(p);
    p.usuniety = true;
  }

  przesunPojazd(p, dt) {
    p.predkosc = Math.max(0, p.predkosc + p.przysp * dt);
    const ds = p.predkosc * dt;
    p.s += ds;
    p.przebytaDroga += ds;
    if (p.krzywa) {
      if (p.s >= p.krzywa.dlugosc) this._zjedzZeSkrzyzowania(p);
      return 'ok';
    }
    const pas = p.pas;
    if (p.s >= pas.dlugosc) {
      if (p.czyOstatniOdcinek()) return 'dotarl';
      if (p.mozeWjechac && p.nastepnyPas) this._wjedzNaSkrzyzowanie(p);
      else { p.s = pas.dlugosc; p.predkosc = 0; }
    }
    return 'ok';
  }

  zatrzymajPojazd(p) { p.predkosc = 0; p.przysp = 0; }

  _wjedzNaSkrzyzowanie(p) {
    const pas = p.pas, kr = this.krzywa(pas, p.nastepnyPas);
    p.s -= pas.dlugosc;
    Narzedzia.usunZTablicy(pas.pojazdy, p);
    pas.wyjazdy.push(p);
    kr.pojazdy.push(p);
    p.nastepnyPas.rezerwacje.push(p);
    if (kr.rondo) kr.wezel.rondoPojazdy.push(p);
    p.krzywa = kr;
    p.zobowiazany = false;
    p.czekalNaSkret = false;
    p.objazdy = [];
  }

  _zjedzZeSkrzyzowania(p) {
    const kr = p.krzywa;
    p.s -= kr.dlugosc;
    Narzedzia.usunZTablicy(kr.pojazdy, p);
    Narzedzia.usunZTablicy(kr.pasZ.wyjazdy, p);
    Narzedzia.usunZTablicy(kr.pasDo.rezerwacje, p);
    if (kr.rondo) Narzedzia.usunZTablicy(kr.wezel.rondoPojazdy, p);
    p.pas = kr.pasDo;
    p.pas.pojazdy.push(p);
    p.idDrogi = p.pas.idDrogi;
    p.poprzedniaKrzywa = kr;
    p.krzywa = null;
    p.indeks++;
    p.nastepnyPas = null;
    p._nowyPas = true;
  }

  /** Przeniesienie pojazdu na sąsiedni pas (zmiana pasa). */
  zmienPas(p, nowy) {
    const stary = p.pas;
    Narzedzia.usunZTablicy(stary.pojazdy, p);
    nowy.pojazdy.push(p);
    nowy.pojazdy.sort((a, b) => b.s - a.s);
    p.pas = nowy;
    p.offsetBoczny += (stary.indeksWKierunku - nowy.indeksWKierunku) * KONFIG.szerokoscPasa;
    p.nastepnyPas = null;
    p.zobowiazany = false;
    p.poprzedniaKrzywa = null;
  }

  /* --- zapis / odczyt --- */
  eksportuj() {
    const z = Narzedzia.zaokraglij;
    const czysc = (o) => { const w = {}; for (const k in o) if (!k.startsWith('__')) w[k] = o[k]; return w; };
    const dek = {};
    for (const k of Object.keys(this.dekoracje)) dek[k] = this.dekoracje[k].map(czysc);
    return {
      format: KONFIG.formatZapisu,
      wersja: KONFIG.wersjaZapisu,
      miasto: { id: this.id, nazwa: this.nazwa, szerokosc: z(this.szerokosc), wysokosc: z(this.wysokosc), dataUtworzenia: this.dataUtworzenia, ziarno: this.ziarno },
      skrzyzowania: this.skrzyzowania.map(s => ({
        id: s.id, idMiasta: s.idMiasta, pozycjaX: z(s.pozycjaX), pozycjaY: z(s.pozycjaY), typ: s.typ,
        sterowanie: s.sterowanie, osGlowna: s.osGlowna, promien: s.promien, atrakcyjnosc: z(s.atrakcyjnosc, 100), mieszkalnosc: z(s.mieszkalnosc, 100),
      })),
      drogi: this.drogi.map(d => ({
        id: d.id, idMiasta: d.idMiasta, idSkrzyzowaniaA: d.idSkrzyzowaniaA, idSkrzyzowaniaB: d.idSkrzyzowaniaB,
        dlugosc: z(d.dlugosc), liczbaPasow: d.liczbaPasow, predkoscMaksymalna: z(d.predkoscMaksymalna, 1000), typDrogi: d.typDrogi,
        zamknieta: d.zamknieta || undefined, limitBudowy: d.limitBudowy || undefined,
      })),
      pasy: this.pasy.map(p => ({
        id: p.id, idDrogi: p.idDrogi, numerPasa: p.numerPasa, kierunekRuchu: p.kierunekRuchu,
        zSkrzyzowania: p.zSkrzyzowania, doSkrzyzowania: p.doSkrzyzowania, indeksWKierunku: p.indeksWKierunku,
      })),
      sygnalizacje: this.sygnalizacje.map(s => ({
        id: s.id, idSkrzyzowania: s.idSkrzyzowania, idDrogi: s.idDrogi, grupa: s.grupa, stan: s.stan,
        czasZielonego: s.czasZielonego, czasCzerwonego: s.czasCzerwonego, czasZoltego: s.czasZoltego, przesuniecie: z(s.przesuniecie),
      })),
      stacje: this.stacje.map(czysc),
      budowy: this.budowy.map(b => czysc(Object.assign({}, b, { przeszkoda: undefined }))),
      remonty: this.remonty.map(r => ({ id: r.id, typ: r.typ, idDrogi: r.idDrogi, idPasa: r.idPasa, s0: r.s0, s1: r.s1, pozostalo: r.pozostalo, losowy: r.losowy })),
      dekoracje: dek,
    };
  }

  static zDanych(d) {
    const m = new Miasto(d.miasto);
    (d.skrzyzowania || []).forEach(s => m.dodajSkrzyzowanie(new Skrzyzowanie(s)));
    (d.drogi || []).forEach(x => m.dodajDroge(new Droga(x)));
    m.pasy = (d.pasy || []).map(p => new PasDrogi(p));
    (d.sygnalizacje || []).forEach(s => m.dodajSygnalizacje(new SygnalizacjaSwietlna(s)));
    m.dekoracje = Object.assign({ obszary: [], budynki: [], drzewa: [], parkingi: [], stawy: [] }, d.dekoracje || {});
    m.stacje = (d.stacje || []).map(s => Object.assign({}, s));
    m.budowy = (d.budowy || []).map(b => Object.assign({}, b));
    m._remontyDoOdtworzenia = d.remonty || [];
    m.zbudujStrukture();
    return m;
  }
}

/* ===================== SYMULACJA ===================== */
class Symulacja {
  constructor(d) {
    this.id = d.id;
    this.idMiasta = d.idMiasta;
    this.aktualnyCzas = 0;
    this.predkoscCzasu = d.predkoscCzasu || 1;
    this.status = 'przygotowana';
    this.dataRozpoczecia = null;
  }
}

/* ===================== HISTORIA_SYMULACJI ===================== */
class HistoriaSymulacji {
  constructor(idSymulacji) {
    this.idSymulacji = idSymulacji;
    this.zdarzenia = [];
    this._nastepneId = 1;
    this.limit = 600;
    this.wersja = 0;
  }
  dodaj(typZdarzenia, opis, czasWystapienia, dane = null) {
    const z = { idZdarzenia: this._nastepneId++, idSymulacji: this.idSymulacji, typZdarzenia, opis, czasWystapienia, dane };
    this.zdarzenia.push(z);
    if (this.zdarzenia.length > this.limit) this.zdarzenia.shift();
    this.wersja++;
    return z;
  }
}
