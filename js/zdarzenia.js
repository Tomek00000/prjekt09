'use strict';
/**
 * SystemZdarzen – wypadki, wysyłanie służb (karetka, policja, straż), policjant kierujący ruchem,
 * remonty dróg (zamknięcia i zwężenia) oraz budowy budynków z dostawami blokującymi pas.
 */
class SystemZdarzen {
  constructor(silnik) {
    this.silnik = silnik;
    this.miasto = silnik.miasto;
    this.wypadki = [];
    this.zakonczone = [];
    this.nastIdWypadku = 1;
    this.nastIdRemontu = 1;
    this.oczekujaceJednostki = [];
    this.statystyki = { wypadki: 0, interwencje: 0, ranni: 0 };
    for (const r of this.miasto._remontyDoOdtworzenia || []) {
      const d = this.miasto.pobierzDroge(r.idDrogi);
      if (d) this.dodajRemont(d, r.typ, { pozostalo: r.pozostalo ?? Infinity, losowy: r.losowy, idPasa: r.idPasa, s0: r.s0, s1: r.s1, cicho: true });
    }
    this.miasto._remontyDoOdtworzenia = [];
    for (const b of this.miasto.budowy) b.__dostawa = 20 + Math.random() * 60;
  }

  get czas() { return this.silnik.czas; }
  get aktywne() { return this.wypadki.filter(w => w.stan !== 'zakonczony'); }
  log(typ, opis, dane) { this.silnik.historia.dodaj(typ, opis, this.czas, dane); }

  /* =================== WYPADKI =================== */
  /** Wywołuje wypadek z udziałem pojazdu p (dobór drugiego uczestnika wg sytuacji). */
  wywolajWypadek(p, przyczyna = null, wymus = false) {
    if (p.stacjonarny || p.uprzywilejowany || p.usuniety || p.stalaPozycja) return null;
    if (!wymus && this.aktywne.length >= KONFIG.ryzyko.maksWypadkow) return null;
    const m = this.miasto;
    let uczestnicy = [p], typ = 'poslizg';
    if (p.krzywa) {
      const wezel = p.krzywa.wezel;
      p.aktualizujPozycje();
      let najl = null, min = p.wjechalNaCzerwonym > 0 ? 15 : 8;
      for (const pas of m.pasyDo(wezel.id)) for (const q of pas.wyjazdy) {
        if (q === p || q.krzywa === p.krzywa || q.uprzywilejowany || q.stacjonarny) continue;
        q.aktualizujPozycje();
        const d = Math.hypot(q.pozycjaX - p.pozycjaX, q.pozycjaY - p.pozycjaY);
        if (d < min) { min = d; najl = q; }
      }
      if (najl) { uczestnicy.push(najl); typ = 'zderzenie_boczne'; } else typ = 'poslizg';
    } else {
      const arr = p.pas.pojazdy, i = arr.indexOf(p);
      const q = i > 0 ? arr[i - 1] : null;
      if (q && !q.przeszkoda && !q.uprzywilejowany && q.s - q.dlugosc - p.s < Math.max(7, p.predkosc)) {
        p.s = q.s - q.dlugosc - 0.15;
        uczestnicy.push(q); typ = 'najechanie';
      } else if (p.pas.sasiednie.length) {
        for (const sas of p.pas.sasiednie) {
          const q2 = sas.pojazdy.find(x => !x.przeszkoda && !x.stacjonarny && !x.uprzywilejowany && Math.abs(x.s - p.s) < p.dlugosc);
          if (q2) { uczestnicy.push(q2); typ = 'zderzenie_boczne'; break; }
        }
      }
    }
    return this.utworzWypadek(uczestnicy, wymus ? 'kolizja_uzytkownika' : (przyczyna || typ));
  }

  utworzWypadek(pojazdy, typ) {
    const m = this.miasto;
    const vMax = Math.max(...pojazdy.map(p => p.predkosc));
    const pogoda = pojazdy[0].pogoda;
    const ciezkosc = vMax > 13 || pojazdy.length > 2 ? 'ciezka' : vMax > 6 || pojazdy.length > 1 ? 'powazna' : 'lekka';
    const w = {
      id: this.nastIdWypadku++, typ, ciezkosc, pojazdy: [], czas: 0, stan: 'zgloszony',
      opoznienie: 4 + Math.random() * 8, zabezpieczony: false, jednostki: [], wymagane: ['policja'],
      czasAkcji: 0, czasWymagany: { lekka: 40, powazna: 70, ciezka: 110 }[ciezkosc] + Math.random() * 30,
      wezel: null, pas: null, x: 0, y: 0, pogoda,
      sprawcy: pojazdy.map(p => p.pijany ? 'pijany' : p.kierowca),
    };
    if (ciezkosc !== 'lekka') w.wymagane.push('karetka');
    if (ciezkosc === 'ciezka' || Math.random() < 0.15) w.wymagane.push('straz');
    w.ranni = ciezkosc === 'lekka' ? 0 : Narzedzia.calkowita(Math.random, 1, pojazdy.length + 1);

    for (const p of pojazdy) {
      p.aktualizujPozycje();
      p.rozbity = true; p.predkosc = 0; p.przysp = 0; p.wypadekRef = w;
      p.katUszkodzenia = (Math.random() - 0.5) * (typ === 'poslizg' ? 1.4 : 0.8);
      p.objazdy = []; p.misja = null; p.zaparkowany = false;
      w.pojazdy.push(p);
    }
    const p0 = pojazdy[0];
    w.x = pojazdy.reduce((s, p) => s + p.pozycjaX, 0) / pojazdy.length;
    w.y = pojazdy.reduce((s, p) => s + p.pozycjaY, 0) / pojazdy.length;
    if (pojazdy.some(p => p.krzywa)) {
      const wezel = pojazdy.find(p => p.krzywa).krzywa.wezel;
      w.wezel = wezel; wezel.wypadek = w;
      m.karaWezlow.set(wezel.id, 300);
    } else {
      w.pas = p0.pas;
      w.droga = p0.pas.droga;
      m.karaDrogi.set(w.droga.id, w.pas.sasiednie.length ? 40 : 200);
    }
    m.zmienSiec();
    this.wypadki.push(w);
    this.statystyki.wypadki++;
    this.statystyki.ranni += w.ranni;
    const opisTypu = { najechanie: 'najechanie na tył', zderzenie_boczne: 'zderzenie boczne', poslizg: 'utrata panowania (poślizg)', kolizja_uzytkownika: 'kolizja wywołana ręcznie' }[typ] || typ;
    const sprawca = pojazdy[0].pijany ? 'pijany kierowca' : 'kierowca ' + KONFIG.typyKierowcow[pojazdy[0].kierowca].nazwa.toLowerCase();
    const gdzie = w.wezel ? `na skrzyżowaniu #${w.wezel.id}` : `na drodze #${w.droga.id}`;
    w.opis = `${opisTypu} ${gdzie}, ${sprawca}, pogoda: ${KONFIG.pogoda[pogoda].nazwa.toLowerCase()}`;
    this.log('WYPADEK', `Wypadek #${w.id} (${w.ciezkosc}): ${w.opis}`, { wypadek: w.id, x: w.x, y: w.y });
    return w;
  }

  _stacjaDla(typ) {
    const m = this.miasto;
    const map = { karetka: 'szpital', policja: 'policja', straz: 'straz' };
    const st = m.stacje.find(s => s.typ === map[typ]);
    if (st && m.pobierzSkrzyzowanie(st.idSkrzyzowania)) return st.idSkrzyzowania;
    const brzegi = m.skrzyzowania.filter(s => s.sterowanie === 'brzeg');
    const pula = brzegi.length ? brzegi : m.skrzyzowania.filter(s => s.stopien >= 2);
    return pula[Math.floor(Math.random() * pula.length)].id;
  }

  /** Planuje trasę jednostki do miejsca wypadku: lista węzłów + pas i pozycja postoju. */
  planujMisje(start, w, k) {
    const m = this.miasto;
    if (w.wezel) {
      const N = w.wezel;
      let najl = null;
      for (const { id: M, droga } of N.sasiedzi) {
        if (droga.zamknieta) continue;
        const pasy = m.pasyMiedzy(M, N.id);
        if (!pasy.length) continue;
        const sc = start === M ? [M] : Nawigacja.znajdzTrase(m, start, M, { zakazanaKrawedz: N.id + '>' + M });
        if (!sc) continue;
        if (!najl || sc.length < najl.sc.length) najl = { sc, M, pas: pasy[pasy.length - 1] };
      }
      if (!najl) return null;
      let trasa = [...najl.sc, N.id];
      if (trasa.length < 2) return null;
      return { trasa, celPas: najl.pas, celS: Math.max(4, najl.pas.dlugosc - 3 - k * 10) };
    }
    const L = w.pas;
    const wraki = w.pojazdy.filter(p => p.pas === L);
    const ogon = wraki.length ? Math.min(...wraki.map(p => p.s - p.dlugosc)) : L.dlugosc / 2;
    const czolo = wraki.length ? Math.max(...wraki.map(p => p.s)) : L.dlugosc / 2;
    const u = L.zSkrzyzowania, v = L.doSkrzyzowania;
    const opcje = [];
    // dojazd od tyłu, tym samym pasem
    {
      const sc = start === u ? [u] : Nawigacja.znajdzTrase(m, start, u, { zakazanaKrawedz: v + '>' + u });
      const celS = ogon - 4 - k * 9;
      if (sc) opcje.push({ trasa: [...sc, v], celPas: L, celS: Math.max(1, celS), ocena: celS < 4 ? -100 + celS : celS + (L.sasiednie.length ? 40 : 0) });
    }
    // dojazd z naprzeciwka, pasem przeciwnym
    const O = L.przeciwny;
    if (O) {
      const sc = start === v ? [v] : Nawigacja.znajdzTrase(m, start, v, { zakazanaKrawedz: u + '>' + v });
      const celS = L.dlugosc - czolo + 4 - k * 9;
      if (sc) opcje.push({ trasa: [...sc, u], celPas: O, celS: Narzedzia.ogranicz(celS, 1, O.dlugosc - 1), ocena: celS < 4 ? -100 + celS : celS });
    }
    if (!opcje.length) return null;
    opcje.sort((a, b) => b.ocena - a.ocena);
    const o = opcje[0];
    return { trasa: o.trasa, celPas: o.celPas, celS: o.celS };
  }

  _wyslijJednostke(typ, w, k) {
    const m = this.miasto, s = this.silnik;
    const stacja = this._stacjaDla(typ);
    const t = KONFIG.typyPojazdow[typ];
    const starty = [stacja, ...m.pobierzSkrzyzowanie(stacja).sasiedzi.map(x => x.id)];
    let plan = null, pas = null, start = stacja;
    for (const st of starty) {
      const pl = this.planujMisje(st, w, k);
      if (!pl || pl.trasa.length < 2) continue;
      const pasy = m.pasyMiedzy(pl.trasa[0], pl.trasa[1]);
      if (!pasy.length || pasy[0].droga.zamknieta) continue;
      const kand = pasy[pasy.length - 1];
      const o = s.ogon(kand);
      if (o && o.s - o.dlugosc < t.dlugosc + 2) continue;
      plan = pl; pas = kand; start = stacja; break;
    }
    if (!plan) return false;
    const trasa = plan.trasa;
    const p = new Pojazd({ id: s.nastepneIdPojazdu++, typ, kolor: t.kolory[0], trasa, kierowca: 'standardowy', wersjaTrasy: m.wersjaSieci });
    p.misja = { wypadek: w, etap: 'dojazd', celPas: plan.celPas, celS: plan.celS, stacja: start, k, start: this.czas };
    s.umiescPojazd(p, pas, Math.min(t.dlugosc + 0.5, pas.dlugosc));
    p.predkosc = 3;
    w.jednostki.push(p);
    this.statystyki.interwencje++;
    return true;
  }

  _zabezpiecz(w) {
    w.zabezpieczony = true;
    const m = this.miasto;
    if (w.wezel) {
      const N = w.wezel;
      N.policjant = { faza: 0, t: 0, kat: 0 };
      // wraki zepchnięte na pobocze, aby policjant mógł kierować ruchem
      w.pojazdy.forEach((p, i) => {
        if (p.usuniety) return;
        p.aktualizujPozycje();
        const ang = Math.PI / 4 + (i % 4) * Math.PI / 2;
        const R = (N.czyRondo ? N.promienZewn : N.rozmiar / 2) + 1.5;
        const x = N.pozycjaX + Math.cos(ang) * R, y = N.pozycjaY + Math.sin(ang) * R;
        m.odlaczPojazd(p);
        p.stalaPozycja = { x, y, kat: ang + Math.PI / 2 + (p.katUszkodzenia || 0) };
        p.pas = null; p.krzywa = null;
      });
      w.policjantPoz = { x: N.pozycjaX, y: N.pozycjaY };
    } else {
      const L = w.pas, p0 = w.pojazdy[0];
      const s = p0.s - p0.dlugosc / 2;
      const off = L.droga.szerokosc / 2 + 0.6;
      w.policjantPoz = { x: L.x0 + L.dx * s - L.nx * 0 + L.nx * (off - (L.indeksWKierunku + 0.5) * KONFIG.szerokoscPasa), y: L.y0 + L.dy * s + L.ny * (off - (L.indeksWKierunku + 0.5) * KONFIG.szerokoscPasa) };
    }
    this.log('POLICJA', `Wypadek #${w.id}: miejsce zabezpieczone, policjant kieruje ruchem`, { wypadek: w.id, x: w.x, y: w.y });
  }

  _uprzatnij(w) {
    const m = this.miasto;
    for (const p of w.pojazdy) if (!p.usuniety) m.usunPojazd(p);
    if (w.wezel) { w.wezel.wypadek = null; w.wezel.policjant = null; m.karaWezlow.delete(w.wezel.id); }
    if (w.droga && !this.aktywne.some(x => x !== w && x.droga === w.droga)) m.karaDrogi.delete(w.droga.id);
    m.zmienSiec();
    for (const u of w.jednostki) if (!u.usuniety) this.silnik.odeslijJednostke(u);
    w.stan = 'zakonczony';
    w.czasZakonczenia = this.czas;
    this.log('USUNIETO', `Wypadek #${w.id} usunięty po ${Narzedzia.formatCzasu(w.czas)} – ruch przywrócony`, { wypadek: w.id, x: w.x, y: w.y });
    Narzedzia.usunZTablicy(this.wypadki, w);
    this.zakonczone.unshift(w);
    if (this.zakonczone.length > 20) this.zakonczone.pop();
  }

  _aktualizujWypadki(dt) {
    for (const w of [...this.wypadki]) {
      w.czas += dt;
      if (w.stan === 'zgloszony' && w.czas >= w.opoznienie) {
        w.stan = 'dojazd';
        w.doWyslania = w.wymagane.map((typ, k) => ({ typ, k }));
        const nazwy = { policja: 'policja', karetka: 'karetka', straz: 'straż pożarna' };
        this.log('SLUZBY', `Wypadek #${w.id}: wysłano ${w.wymagane.map(t => nazwy[t]).join(', ')}`, { wypadek: w.id, x: w.x, y: w.y });
      }
      if (w.doWyslania && w.doWyslania.length) {
        w.doWyslania = w.doWyslania.filter(j => !this._wyslijJednostke(j.typ, w, j.k));
      }
      if (w.stan === 'dojazd' || w.stan === 'akcja') {
        const naMiejscu = (u) => u.misja && u.misja.etap === 'na_miejscu';
        const policja = w.jednostki.some(u => u.typPojazdu === 'policja' && naMiejscu(u));
        if (!w.zabezpieczony && (policja || w.czas > w.opoznienie + 220)) this._zabezpiecz(w);
        const wszyscy = (!w.doWyslania || !w.doWyslania.length) && w.jednostki.every(u => u.usuniety || naMiejscu(u));
        if (w.zabezpieczony && (wszyscy || w.czas > w.opoznienie + 300)) {
          w.stan = 'akcja';
          w.czasAkcji += dt;
          if (w.czasAkcji >= w.czasWymagany) this._uprzatnij(w);
        }
      }
    }
    // fazy policjanta
    for (const N of this.miasto.skrzyzowania) {
      const pol = N.policjant;
      if (!pol) continue;
      pol.t += dt;
      const G = KONFIG.policjant.zielone, P = KONFIG.policjant.przerwa, c = 2 * (G + P);
      const f = pol.t % c;
      pol.faza = f < G ? 0 : f < G + P ? -1 : f < 2 * G + P ? 1 : -1;
    }
  }

  /* =================== REMONTY =================== */
  remontNaDrodze(droga) { return this.miasto.remonty.find(r => r.idDrogi === droga.id); }

  dodajRemont(droga, typ, o = {}) {
    const m = this.miasto;
    if (this.remontNaDrodze(droga)) return null;
    const r = { id: this.nastIdRemontu++, typ, idDrogi: droga.id, pozostalo: o.pozostalo ?? Infinity, losowy: !!o.losowy };
    if (typ === 'zamkniecie') {
      droga.zamknieta = true;
      m.zmienSiec();
    } else {
      const pasy = droga.pasy;
      let pas = o.idPasa ? pasy.find(p => p.id === o.idPasa) : null;
      if (!pas) {
        const kand = pasy.filter(p => p.indeksWKierunku === droga.pasyNaKierunek - 1);
        pas = kand[Math.floor(Math.random() * kand.length)];
      }
      if (!pas || pas.dlugosc < 30) return null;
      const dl = Math.min(40, pas.dlugosc * 0.4);
      r.idPasa = pas.id;
      r.s0 = o.s0 ?? Narzedzia.zaokraglij((pas.dlugosc - dl) / 2);
      r.s1 = o.s1 ?? Narzedzia.zaokraglij(r.s0 + dl);
      r.__przeszkoda = { przeszkoda: true, typ: 'roboty', s: r.s1, dlugosc: r.s1 - r.s0, predkosc: 0, objazd: !pas.sasiednie.length, remont: r };
      r.__pas = pas;
      r.oczekuje = true;
      m.karaDrogi.set(droga.id, (m.karaDrogi.get(droga.id) || 0) + 25);
      m.zmienSiec();
    }
    m.remonty.push(r);
    if (!o.cicho) this.log('REMONT', `${typ === 'zamkniecie' ? 'Zamknięto drogę' : 'Zwężenie (remont pasa) na drodze'} #${droga.id} (${droga.nazwaTypu})${r.losowy ? '' : ' – decyzja zarządcy'}`, { droga: droga.id });
    return r;
  }

  usunRemont(r) {
    const m = this.miasto;
    const d = m.pobierzDroge(r.idDrogi);
    if (r.typ === 'zamkniecie') d.zamknieta = false;
    else {
      if (r.__pas) Narzedzia.usunZTablicy(r.__pas.pojazdy, r.__przeszkoda);
      m.karaDrogi.delete(d.id);
    }
    Narzedzia.usunZTablicy(m.remonty, r);
    m.zmienSiec();
    this.log('REMONT', `Zakończono remont drogi #${d.id}`, { droga: d.id });
  }

  przelaczRemont(droga, typ) {
    const r = this.remontNaDrodze(droga);
    if (r) { this.usunRemont(r); return null; }
    if (typ === 'zwezenie' || droga.typDrogi === 'autostrada') return this.dodajRemont(droga, 'zwezenie');
    return this.dodajRemont(droga, 'zamkniecie');
  }

  /** Wstawia przeszkodę na pas, gdy jej obszar jest wolny od pojazdów. */
  _wstawPrzeszkode(pas, prz) {
    const s0 = prz.s - prz.dlugosc - 2, s1 = prz.s + 2;
    for (const q of pas.pojazdy) if (q.s > s0 && q.s - q.dlugosc < s1) return false;
    pas.pojazdy.push(prz);
    pas.pojazdy.sort((a, b) => b.s - a.s);
    return true;
  }

  _aktualizujRemonty(dt) {
    const m = this.miasto;
    for (const r of [...m.remonty]) {
      if (r.oczekuje && this._wstawPrzeszkode(r.__pas, r.__przeszkoda)) r.oczekuje = false;
      if (r.pozostalo !== Infinity) {
        r.pozostalo -= dt;
        if (r.pozostalo <= 0) this.usunRemont(r);
      }
    }
    if (!this.silnik.opcje.losoweRemonty) return;
    const losowe = m.remonty.filter(r => r.losowy).length;
    if (losowe < 3 && Math.random() < dt / 420) {
      const d = m.drogi[Math.floor(Math.random() * m.drogi.length)];
      const A = m.pobierzSkrzyzowanie(d.idSkrzyzowaniaA), B = m.pobierzSkrzyzowanie(d.idSkrzyzowaniaB);
      if (this.remontNaDrodze(d) || A.sterowanie === 'brzeg' || B.sterowanie === 'brzeg' || d.typDrogi === 'zjazd') return;
      const czas = 500 + Math.random() * 900;
      if (d.pasyNaKierunek > 1 || Math.random() < 0.45 || !Nawigacja.czySpojna(m, d)) this.dodajRemont(d, 'zwezenie', { pozostalo: czas, losowy: true });
      else this.dodajRemont(d, 'zamkniecie', { pozostalo: czas, losowy: true });
    }
  }

  /* =================== BUDOWY =================== */
  _aktualizujBudowy(dt) {
    const m = this.miasto, zeg = this.silnik.zegar;
    for (const b of [...m.budowy]) {
      b.postep = Math.min(1, b.postep + dt * zeg.tempo / (3 * 86400));
      b.katDzwigu = (b.katDzwigu + dt * 0.08) % TAU;
      const pas = b.idPasa ? m.pasy.find(p => p.id === b.idPasa) : null;
      if (b.__dostawaAkt) {
        b.__dostawaAkt.czas -= dt;
        if (b.__dostawaAkt.wstawiona && b.__dostawaAkt.czas <= 0) {
          Narzedzia.usunZTablicy(pas.pojazdy, b.__dostawaAkt);
          b.__dostawaAkt = null;
          b.__dostawa = 60 + Math.random() * 120;
        } else if (!b.__dostawaAkt.wstawiona) {
          b.__dostawaAkt.wstawiona = this._wstawPrzeszkode(pas, b.__dostawaAkt);
          if (!b.__dostawaAkt.wstawiona && b.__dostawaAkt.czas < 0) b.__dostawaAkt = null;
        }
      } else if (pas) {
        b.__dostawa = (b.__dostawa ?? 30) - dt;
        const h = zeg.godzina;
        if (b.__dostawa <= 0 && h > 6.5 && h < 18) {
          const sr = pas.dlugosc / 2 + 4.5;
          b.__dostawaAkt = { przeszkoda: true, typ: 'dostawa', s: sr, dlugosc: 9, predkosc: 0, objazd: true, czas: 30 + Math.random() * 40, budowa: b, wstawiona: false };
          b.__dostawaAkt.wstawiona = this._wstawPrzeszkode(pas, b.__dostawaAkt);
          if (b.__dostawaAkt.wstawiona) this.log('BUDOWA', `Dostawa materiałów na budowę #${b.id} blokuje pas drogi #${b.idDrogi}`, { x: b.x + b.w / 2, y: b.y + b.h / 2 });
        }
      }
      if (b.postep >= 1) this._zakonczBudowe(b, pas);
    }
  }

  _zakonczBudowe(b, pas) {
    const m = this.miasto;
    if (b.__dostawaAkt && pas) Narzedzia.usunZTablicy(pas.pojazdy, b.__dostawaAkt);
    const n = Math.max(1, Math.floor(b.w / 24)), dl = b.w / n;
    for (let i = 0; i < n; i++) {
      m.dekoracje.budynki.push({
        x: Narzedzia.zaokraglij(b.x + i * dl + 1.5), y: Narzedzia.zaokraglij(b.y + 1.5), w: Narzedzia.zaokraglij(dl - 3), h: Narzedzia.zaokraglij(b.h - 3),
        typ: 'blok', kolor: b.kolor, dach: Narzedzia.rozjasnij(b.kolor, 0.25), h3: b.pietra * 3.1, wys: Math.min(8, 1 + b.pietra * 0.8), ziarno: Math.floor(Math.random() * 1e6),
      });
    }
    const ob = m.dekoracje.obszary.find(o => Math.abs(o.x - b.x) < 1 && Math.abs(o.y - b.y) < 1);
    if (ob) ob.typ = 'bloki';
    Narzedzia.usunZTablicy(m.budowy, b);
    if (b.idDrogi && !m.budowy.some(x => x.idDrogi === b.idDrogi)) { const d = m.pobierzDroge(b.idDrogi); if (d) d.limitBudowy = 0; }
    m.wersjaStatyczna++;
    this.log('BUDOWA', `Zakończono budowę #${b.id} – nowy budynek ma ${b.pietra} pięter`, { x: b.x + b.w / 2, y: b.y + b.h / 2 });
  }

  aktualizuj(dt) {
    this._aktualizujWypadki(dt);
    this._aktualizujRemonty(dt);
    this._aktualizujBudowy(dt);
  }
}
