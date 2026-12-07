'use strict';
/**
 * SilnikSymulacji – pętla symulacji (diagram sekwencji):
 *   aktualizujStan() świateł → pobierzPojazdy() → sprawdzMozliwoscRuchu() → przesunPojazd()/zatrzymajPojazd() → aktualizujWidok().
 * Model jazdy: IDM + typ kierowcy + pogoda w miejscu pojazdu; zmiany pasa; ustępowanie służbom;
 * pierwszeństwo, ronda, światła, policjant; objazdy przeszkód; kolizje i losowe wypadki.
 */
const czyStacjonarny = (q) => q.przeszkoda || q.rozbity || q.zaparkowany;

class SilnikSymulacji {
  constructor(miasto, generatorPojazdow, symulacja, historia, o = {}) {
    this.miasto = miasto;
    this.generatorPojazdow = generatorPojazdow;
    this.symulacja = symulacja;
    this.historia = historia;
    this.zegar = o.zegar || new ZegarDobowy();
    this.pogoda = o.pogoda || new SystemPogody();
    this.opcje = Object.assign({ ryzyko: 1, losoweRemonty: true, piesi: 1, natezenie: 1, pijani: 1 }, o.ustawienia || {});
    this.nastepneIdPojazdu = 1;
    this.statystyki = { dotarlo: 0, sumaCzasuPodrozy: 0, wygenerowane: 0, usuniete: 0 };
    this._pasyObjazdu = []; this._pasyObjPoprz = [];
    this._alarmWezly = [];
    this._tGestosci = 0;
    this._krok = 0;
    this.zdarzenia = new SystemZdarzen(this);
    this.piesiSys = new SystemPieszych(this);
  }

  get czas() { return this.symulacja.aktualnyCzas; }

  /* ---------- sterowanie ---------- */
  rozpocznij() {
    if (this.symulacja.status !== 'przygotowana') return false;
    this.symulacja.status = 'trwa';
    this.symulacja.dataRozpoczecia = new Date().toISOString();
    this.historia.dodaj('START', `Rozpoczęto symulację (godz. ${Narzedzia.formatGodziny(this.zegar.sekunda)})`, this.czas);
    return true;
  }
  zatrzymaj() {
    if (this.symulacja.status !== 'trwa') return false;
    this.symulacja.status = 'pauza';
    this.historia.dodaj('PAUZA', 'Wstrzymano symulację', this.czas);
    return true;
  }
  wznow() {
    if (this.symulacja.status !== 'pauza') return false;
    this.symulacja.status = 'trwa';
    this.historia.dodaj('WZNOWIENIE', 'Wznowiono symulację', this.czas);
    return true;
  }
  ustawPredkoscCzasu(x) {
    if (this.symulacja.predkoscCzasu === x) return;
    this.symulacja.predkoscCzasu = x;
    this.historia.dodaj('PREDKOSC', `Zmieniono prędkość czasu na ×${x}`, this.czas);
  }
  zakoncz() {
    for (const p of this.miasto.pojazdy) this.miasto.zatrzymajPojazd(p);
    this.symulacja.status = 'zakonczona';
    this.historia.dodaj('KONIEC', `Zakończono symulację. Do celu dotarło ${this.statystyki.dotarlo} pojazdów, wypadków: ${this.zdarzenia.statystyki.wypadki}`, this.czas);
  }

  umiescPojazd(p, pas, s) {
    p.pas = pas; p.s = s; p.idDrogi = pas.idDrogi;
    pas.pojazdy.push(p);
    pas.pojazdy.sort((a, b) => b.s - a.s);
    p.pogoda = this.pogoda.wPunkcie(pas.x0, pas.y0);
    p.aktualizujPozycje();
    this.miasto.dodajPojazd(p);
  }

  liczbaZwyklych() {
    let n = 0;
    for (const p of this.miasto.pojazdy) if (!p.uprzywilejowany && !p.rozbity) n++;
    return n;
  }

  /* =================== KROK =================== */
  krok(dt) {
    const m = this.miasto, sym = this.symulacja;
    sym.aktualnyCzas += dt;
    this._krok++;
    this.zegar.aktualizuj(dt);
    this.pogoda.czasAnimacji += dt;

    for (const sg of m.sygnalizacje) sg.aktualizujStan(sym.aktualnyCzas);

    // bufor stref objazdu z poprzedniego kroku
    for (const pas of this._pasyObjPoprz) { pas.objezdzajacy = 0; pas.strefaObjazdu = null; }
    for (const pas of this._pasyObjazdu) {
      pas.objezdzajacy = pas._objNowy; pas.strefaObjazdu = pas._strefaNowa;
      pas._objNowy = 0; pas._strefaNowa = null; pas._flagaObj = 0;
    }
    this._pasyObjPoprz = this._pasyObjazdu; this._pasyObjazdu = [];

    this._sygnalyAlarmowe();
    this.generatorPojazdow.aktualizuj(dt, this);
    this.piesiSys.aktualizuj(dt);

    const pojazdy = m.pobierzPojazdy();
    const odswiezPogode = this._krok % 15 === 0;
    for (const p of pojazdy) {
      if (czyStacjonarny(p) || p.stalaPozycja) continue;
      if (odswiezPogode) p.pogoda = this.pogoda.wPunkcie(p.pozycjaX, p.pozycjaY);
      this.sprawdzMozliwoscRuchu(p, dt);
    }
    for (const p of pojazdy) {
      if (czyStacjonarny(p) || p.stalaPozycja || p.krzywa) continue;
      p.cooldownPasa -= dt;
      if (p.cooldownPasa <= 0) this.rozwazZmianePasa(p);
    }

    const doUsuniecia = [];
    for (const p of pojazdy) {
      if (czyStacjonarny(p) || p.stalaPozycja) { p.wiek += dt; continue; }
      p.czasPodrozy += dt; p.wiek += dt;
      p._tPas = (p._pasRef === p.pas ? (p._tPas || 0) + dt : 0); p._pasRef = p.pas;
      if (p.pijany) p._fazaPijany += dt;
      if (p.ustepuje > 0) p.ustepuje -= dt;
      if (p.wjechalNaCzerwonym > 0) p.wjechalNaCzerwonym -= dt;
      if (p._ryzykoPasa > 0) p._ryzykoPasa -= dt;

      let wynik = 'ok';
      if (p.predkosc + p.przysp * dt <= 0) this.miasto.zatrzymajPojazd(p);
      else wynik = m.przesunPojazd(p, dt);

      this._aktualizujOffset(p, dt);
      if (p._nowyPas) { p._nowyPas = false; if (p.wersjaTrasy !== m.wersjaSieci) this.przeplanuj(p); }

      if (p.predkosc < 0.3) p.czasPostoju += dt; else p.czasPostoju = 0;

      if (p.misja && p.misja.etap === 'dojazd') {
        if (wynik === 'dotarl' || (!p.krzywa && p.pas === p.misja.celPas && p.s >= p.misja.celS - 0.5) || p.czasPostoju > 90) {
          if (p.krzywa) continue;
          this.zaparkuj(p);
        }
        continue;
      }
      if (wynik === 'dotarl') doUsuniecia.push([p, p.misja ? 'baza' : 'dotarl']);
      else if (p.czasPostoju > KONFIG.maksCzasPostoju) doUsuniecia.push([p, 'zablokowany']);
    }

    for (const [p, powod] of doUsuniecia) {
      m.usunPojazd(p);
      if (powod === 'dotarl') {
        this.statystyki.dotarlo++;
        this.statystyki.sumaCzasuPodrozy += p.czasPodrozy;
      } else if (powod === 'zablokowany') {
        this.statystyki.usuniete++;
      }
    }

    this._kolizjeIRyzyko(dt);
    for (const pas of m.pasy) if (pas.pojazdy.length > 1) pas.pojazdy.sort((a, b) => b.s - a.s);
    this.zdarzenia.aktualizuj(dt);

    this._tGestosci += dt;
    if (this._tGestosci > 1) { this._tGestosci = 0; this._aktualizujGestosc(); }
  }

  _aktualizujGestosc() {
    for (const d of this.miasto.drogi) {
      let suma = 0;
      for (const pas of d.pasy) {
        let n = 0;
        for (const q of pas.pojazdy) if (!q.przeszkoda) n++;
        const g = (n * 1000) / pas.dlugosc;
        pas.gestosc = pas.gestosc * 0.85 + g * 0.15;
        suma += pas.gestosc;
      }
      d.obciazenie = suma / Math.max(1, d.pasy.length);
    }
  }

  /* =================== SŁUŻBY =================== */
  _sygnalyAlarmowe() {
    for (const N of this._alarmWezly) N._alarmPas = null;
    this._alarmWezly = [];
    for (const p of this.miasto.pojazdy) {
      if (!p.uprzywilejowany || !p.sygnal || p.zaparkowany || p.krzywa || !p.pas) continue;
      const pas = p.pas;
      for (const q of pas.pojazdy) {
        if (q === p || q.przeszkoda || q.uprzywilejowany || czyStacjonarny(q)) continue;
        if (q.s > p.s && q.s - p.s < 90) q.ustepuje = 1.0;
      }
      if (pas.dlugosc - p.s < 90 && !p.czyOstatniOdcinek()) {
        const N = this.miasto.pobierzSkrzyzowanie(pas.doSkrzyzowania);
        if (!N._alarmPas) { N._alarmPas = pas; this._alarmWezly.push(N); }
      }
    }
  }

  zaparkuj(p) {
    p.zaparkowany = true; p.predkosc = 0; p.przysp = 0;
    p.misja.etap = 'na_miejscu';
    p.objazdy = [];
  }

  odeslijJednostke(u) {
    const m = this.miasto;
    u.zaparkowany = false; u.sygnal = false;
    if (!u.misja) u.misja = {};
    u.misja.etap = 'powrot';
    if (!u.pas) { m.usunPojazd(u); return; }
    const start = u.pas.doSkrzyzowania;
    let sc = Nawigacja.znajdzTrase(m, start, u.misja.stacja, { zakazanySasiad: u.pas.zSkrzyzowania }) || [start];
    u.trasa = [u.pas.zSkrzyzowania, ...sc];
    u.indeks = 0; u.cel = u.trasa[u.trasa.length - 1]; u.nastepnyPas = null; u.wersjaTrasy = m.wersjaSieci;
  }

  /* =================== TRASY =================== */
  przeplanuj(p) {
    const m = this.miasto;
    p.wersjaTrasy = m.wersjaSieci;
    if (!p.pas) return;
    if (p.misja && p.misja.etap === 'dojazd') {
      if (p.pas === p.misja.celPas || !p.misja.wypadek) return;
      const plan = this.zdarzenia.planujMisje(p.pas.doSkrzyzowania, p.misja.wypadek, p.misja.k);
      if (plan) {
        p.trasa = [p.pas.zSkrzyzowania, ...plan.trasa]; p.indeks = 0; p.nastepnyPas = null;
        p.misja.celPas = plan.celPas; p.misja.celS = plan.celS; p.cel = p.trasa[p.trasa.length - 1];
      }
      return;
    }
    if (p.czyOstatniOdcinek()) return;
    const start = p.pas.doSkrzyzowania;
    let sc = Nawigacja.znajdzTrase(m, start, p.cel, { zakazanySasiad: p.pas.zSkrzyzowania });
    for (let i = 0; !sc && i < 5; i++) {
      const c = m.skrzyzowania[Math.floor(Math.random() * m.skrzyzowania.length)];
      if (c.id !== start) sc = Nawigacja.znajdzTrase(m, start, c.id, { zakazanySasiad: p.pas.zSkrzyzowania });
    }
    if (!sc) sc = [start];
    p.trasa = [p.pas.zSkrzyzowania, ...sc];
    p.indeks = 0; p.cel = p.trasa[p.trasa.length - 1]; p.nastepnyPas = null;
  }

  wybierzNastepnyPas(p) {
    const odW = p.trasa[p.indeks + 1], doW = p.trasa[p.indeks + 2];
    let kandydaci = this.miasto.pasyMiedzy(odW, doW);
    if (kandydaci.length && kandydaci[0].droga.zamknieta && !p.uprzywilejowany) {
      this.przeplanuj(p);
      if (p.czyOstatniOdcinek()) return null;
      kandydaci = this.miasto.pasyMiedzy(p.trasa[p.indeks + 1], p.trasa[p.indeks + 2]);
      if (kandydaci.length && kandydaci[0].droga.zamknieta) return null;
    }
    if (kandydaci.length <= 1) return kandydaci[0] || null;
    const pas = p.pas, k0 = kandydaci[0];
    const dot = pas.dx * k0.dx + pas.dy * k0.dy, cross = pas.dx * k0.dy - pas.dy * k0.dx;
    const wezel = this.miasto.pobierzSkrzyzowanie(odW);
    if (!wezel.czyRondo && dot < 0.7 && dot > -0.7) {
      const docelowy = cross > 0 ? kandydaci.length - 1 : 0;
      return kandydaci.find(k => k.indeksWKierunku === docelowy) || k0;
    }
    let najlepszy = k0, max = -Infinity;
    for (const k of kandydaci) {
      const w = this.wolneMiejsce(k) + (k.indeksWKierunku === pas.indeksWKierunku ? 10 : 0) + Math.random() * 4;
      if (w > max) { max = w; najlepszy = k; }
    }
    return najlepszy;
  }

  /* =================== DECYZJE KIEROWCY =================== */
  parametry(p) {
    const k = p.parKierowcy, w = KONFIG.pogoda[p.pogoda] || KONFIG.pogoda.slonecznie;
    let vF = k.predkosc * p.wspolczynnik * w.predkosc;
    if (p.pijany) vF *= 1 + 0.2 * Math.sin(p._fazaPijany * 0.35);
    if (p.uprzywilejowany && p.sygnal) vF = 1.35 * Math.max(0.6, w.predkosc);
    const par = p._par || (p._par = {});
    par.a = p.aBaz * k.przysp * w.przysp;
    par.b = p.bBaz * k.ham * (0.55 + 0.45 * w.hamowanie);
    par.bMax = KONFIG.idm.maksHamowanie * w.hamowanie;
    par.T = k.T * w.T;
    par.s0 = k.s0;
    par.vF = vF;
    par.widocznosc = w.widocznosc;
    par.wPogody = w.predkosc;
    return par;
  }

  idm(p, v0, luka, vL, par) {
    const v = p.predkosc;
    v0 = Math.max(v0, 0.3);
    let acc = par.a * (1 - Math.pow(v / v0, KONFIG.idm.wykladnik));
    if (luka < Infinity) {
      const sGw = par.s0 + Math.max(0, v * par.T + (v * (v - vL)) / (2 * Math.sqrt(par.a * par.b)));
      acc -= par.a * Math.pow(sGw / Math.max(luka, 0.05), 2);
    }
    return Narzedzia.ogranicz(acc, -par.bMax, par.a);
  }

  znajdzLidera(p, pas) {
    const arr = pas.pojazdy, idx = arr.indexOf(p);
    const E = p.uprzywilejowany && p.sygnal;
    p._wyprzedza = false;
    for (let i = idx - 1; i >= 0; i--) {
      const q = arr[i];
      const luka = q.s - q.dlugosc - p.s;
      if (czyStacjonarny(q)) {
        if (p.objazdy.includes(q)) continue;
        if (luka < 14 && this.czyObjazdMozliwy(p, q)) { p.objazdy.push(q); continue; }
        return { luka, v: 0, q, blokada: true };
      }
      if (E && q.ustepuje > 0 && q.predkosc < 4 && !q.uprzywilejowany) { p._wyprzedza = true; continue; }
      return { luka, v: q.predkosc, q, blokada: false };
    }
    return null;
  }

  czyObjazdMozliwy(p, st) {
    const dozw = st.przeszkoda ? st.objazd : st.objazdDozwolony;
    if (!dozw) return false;
    const pas = p.pas;
    const okno0 = st.s - st.dlugosc - 25, okno1 = st.s + 12;
    if (pas.sasiednie.length) {
      for (const sas of pas.sasiednie) {
        let wolny = true;
        for (const q of sas.pojazdy) {
          if (czyStacjonarny(q)) { if (q.s > okno0 && q.s - q.dlugosc < okno1) { wolny = false; break; } continue; }
          if (q.s + q.predkosc * 2 > okno0 - 10 && q.s - q.dlugosc < okno1 + 5) { wolny = false; break; }
        }
        if (wolny) return true;
      }
      return false;
    }
    const opp = pas.przeciwny;
    if (!opp || opp.objezdzajacy > 0) return false;
    const L = pas.dlugosc;
    for (const q of opp.pojazdy) {
      if (czyStacjonarny(q)) continue;
      const mojS = L - q.s;
      if (mojS + q.dlugosc > okno0 - 5 && mojS < okno1 + 10 + q.predkosc * 3) return false;
    }
    if (okno1 + 40 > L && opp.rezerwacje.length) return false;
    return true;
  }

  strefaKonfliktu(pas) {
    if (pas.sasiednie.length) {
      for (const sas of pas.sasiednie) if (sas.strefaObjazdu) return sas.strefaObjazdu;
      return null;
    }
    const o = pas.przeciwny;
    if (o && o.strefaObjazdu && !o.sasiednie.length) {
      const L = pas.dlugosc, [a, b] = o.strefaObjazdu;
      return [L - b, L - a];
    }
    return null;
  }

  sprawdzMozliwoscRuchu(p, dt) {
    const par = this.parametry(p);
    const E = p.uprzywilejowany && p.sygnal;
    let luka = Infinity, vL = 0, v0;
    p._kontekst = 0;

    if (p.krzywa) {
      const kr = p.krzywa;
      v0 = Math.min(p.maksymalnaPredkosc, kr.vmax * (E ? 1.2 : 1) * Math.max(0.6, par.wPogody));
      if (kr.wezel.policjant || kr.wezel.wypadek) v0 = Math.min(v0, 4);
      for (const q of kr.pojazdy) {
        if (q !== p && q.s > p.s) {
          const g = q.s - q.dlugosc - p.s;
          if (g < luka) { luka = g; vL = q.predkosc; }
        }
      }
      const o = this.ogon(kr.pasDo, p);
      if (o) {
        const g = kr.dlugosc - p.s + o.s - o.dlugosc;
        if (g < luka) { luka = g; vL = czyStacjonarny(o) ? 0 : o.predkosc; }
      }
      if (kr.rondo) {
        const N = kr.wezel, cx = N.pozycjaX, cy = N.pozycjaY;
        const pt = kr.sciezka.punkt(p.s), fi = Math.atan2(pt.y - cy, pt.x - cx);
        for (const o2 of N.rondoPojazdy) {
          if (o2 === p || o2.krzywa === kr || !o2.krzywa) continue;
          const pt2 = o2.krzywa.sciezka.punkt(o2.s), fi2 = Math.atan2(pt2.y - cy, pt2.x - cx);
          const da = (((fi - fi2) % TAU) + TAU) % TAU;
          if (da > 0.02 && da < 0.9) {
            const g = N.promien * da - o2.dlugosc;
            if (g < luka) { luka = g; vL = o2.predkosc; }
          }
        }
      }
      p._kontekst += 0.3;
    } else {
      const pas = p.pas, doKonca = pas.dlugosc - p.s;
      v0 = Math.min(p.maksymalnaPredkosc, pas.vmax * par.vF);
      if (par.widocznosc < 1) v0 = Math.min(v0, Math.sqrt(2 * par.b * 240 * par.widocznosc));
      if (p.predkosc > pas.vmax * 1.12) p._kontekst += 1;

      const L = this.znajdzLidera(p, pas);
      if (L) {
        luka = L.luka; vL = L.v;
        if (!L.blokada && luka < p.predkosc * 0.6 && p.predkosc > 5) p._kontekst += 1;
      }
      p._blokada = L && L.blokada ? L.luka : Infinity;

      p.objazdy = p.objazdy.filter(st => pas.pojazdy.includes(st) && p.s - p.dlugosc < st.s + 2.5);
      p.objezdza = p.objazdy.some(st => p.s > st.s - st.dlugosc - 7);
      if (p.objezdza) {
        v0 = Math.min(v0, E ? 5 : 2.8);
        if (pas._flagaObj !== this._krok) { pas._flagaObj = this._krok; pas._objNowy = 0; pas._strefaNowa = null; this._pasyObjazdu.push(pas); }
        pas._objNowy++;
        for (const st of p.objazdy) {
          const a = st.s - st.dlugosc - 8, b = st.s + 3;
          pas._strefaNowa = pas._strefaNowa ? [Math.min(pas._strefaNowa[0], a), Math.max(pas._strefaNowa[1], b)] : [a, b];
        }
      } else if (p.objazdy.length) v0 = Math.min(v0, 4);
      if (p.ustepuje > 0) v0 = Math.min(v0, 1.2);

      const z = this.strefaKonfliktu(pas);
      if (z && !p.objezdza && p.s < z[0] - 3 && p.s > z[0] - 80) {
        const g = z[0] - 3 - p.s;
        if (g < luka) { luka = g; vL = 0; }
      }
      if (this.miasto.karaDrogi.has(pas.idDrogi) && !E) v0 = Math.min(v0, 9);

      if (p.misja && p.misja.etap === 'dojazd' && pas === p.misja.celPas) {
        const g = p.misja.celS - p.s + 2;
        if (g < luka) { luka = g; vL = 0; }
      }

      p.mozeWjechac = false;
      if (!p.czyOstatniOdcinek()) {
        if (!p.nastepnyPas) p.nastepnyPas = this.wybierzNastepnyPas(p);
        if (!p.nastepnyPas) {
          if (!p.czyOstatniOdcinek()) { p.trasa = p.trasa.slice(0, p.indeks + 2); p.cel = p.trasa[p.trasa.length - 1]; }
        } else {
          const kr = this.miasto.krzywa(pas, p.nastepnyPas);
          const N = kr.wezel;
          for (const q of pas.wyjazdy) {
            const g = doKonca + q.s - q.dlugosc;
            if (g < luka) { luka = g; vL = q.predkosc; }
          }
          if (this.czyMoznaWjechac(p, pas, p.nastepnyPas, kr, doKonca, N, par)) {
            p.mozeWjechac = true;
            v0 = Math.min(v0, Math.sqrt(kr.vmax * kr.vmax + par.b * Math.max(0, doKonca)));
            if (E) { const st = this.stanWlotu(N, pas); if (st && st !== 'zielone') v0 = Math.min(v0, Math.sqrt(36 + par.b * doKonca)); }
            const o = this.ogon(p.nastepnyPas, p);
            if (o) {
              const g = doKonca + kr.dlugosc + o.s - o.dlugosc;
              if (g < luka) { luka = g; vL = czyStacjonarny(o) ? 0 : o.predkosc; }
            }
          } else {
            const g = doKonca + 1.5;
            if (g < luka) { luka = g; vL = 0; }
          }
          if (!E && (N.czyRondo || (N.sterowanie === 'pierwszenstwo' && !this.czyGlownyWlot(N, pas)))) {
            v0 = Math.min(v0, Math.sqrt(16 + par.b * Math.max(0, doKonca - 2)));
          }
        }
      }
    }

    let acc = this.idm(p, v0, luka, vL, par);
    p._v0 = v0;
    // opóźniona reakcja (rozkojarzeni, pijani, niepewni)
    const reakcja = p.parKierowcy.reakcja;
    if (reakcja > 0) {
      const n = Math.max(1, Math.round(reakcja / dt));
      p._bufor.push(acc);
      acc = p._bufor.length > n ? p._bufor.shift() : p._bufor[0];
    }
    // odruch – gwałtowne hamowanie tuż przed przeszkodą
    if (luka < Math.max(1.2, p.predkosc * 0.35) && p.predkosc > vL + 0.3) acc = Math.min(acc, -par.bMax);
    // opóźnione ruszanie
    if (p.predkosc < 0.1 && acc > 0.15) {
      p._czekaStart += dt;
      if (p._czekaStart < p.parKierowcy.ruszanie) acc = 0;
    } else if (p.predkosc >= 0.1) p._czekaStart = 0;
    p.przysp = acc;
  }

  stanWlotu(N, pas) {
    if (N.policjant) {
      const g = N.grupaDrogi(pas.idDrogi);
      return N.policjant.faza === g ? 'zielone' : 'czerwone';
    }
    const sg = N.sygnalizacjaDla(pas.idDrogi);
    return sg ? sg.stan : null;
  }

  czyGlownyWlot(N, pas) { return N.grupaDrogi(pas.idDrogi) === N.osGlowna; }

  czyMoznaWjechac(p, pas, nast, kr, doKonca, N, par) {
    const E = p.uprzywilejowany && p.sygnal;
    if (nast.droga.zamknieta && !E) return false;
    if (N.maPrzejscia) {
      const a = N.przejscia.get(pas.idDrogi), b = N.przejscia.get(nast.idDrogi);
      if ((a && a.size) || (b && b.size)) return false;
    }
    if (p.zobowiazany) return true;
    if (N.wypadek && !N.policjant && !E) return false;
    if (!E && N._alarmPas && N._alarmPas !== pas) return false;

    const v = p.predkosc, drogaHam = (v * v) / (2 * par.b);
    const k = p.parKierowcy;
    const stan = this.stanWlotu(N, pas);
    let czerwone = false;
    if (stan && !E) {
      if (stan === 'czerwone') {
        if (p._decyzjaPas !== pas.id && v > 6 && doKonca < drogaHam + 10) {
          p._decyzjaPas = pas.id;
          p._naCzerwonym = Math.random() < k.czerwone && !N.policjant;
        }
        if (!(p._decyzjaPas === pas.id && p._naCzerwonym && doKonca < drogaHam * 1.3 + 3 && v > 3)) return false;
        czerwone = true;
      } else if (stan === 'zolte') {
        const nieZdazy = v > 1 && doKonca < drogaHam;
        const przyspieszy = k.czerwone >= 0.2 && v > 4 && doKonca < drogaHam * 1.8 + 5;
        const lewoskret = kr.typ === 'lewo' && p.czekalNaSkret && v < 1 && doKonca < 2;
        if (!nieZdazy && !przyspieszy && !lewoskret) return false;
        if (przyspieszy && !nieZdazy) czerwone = true;
      }
    }
    if (!E && !stan) {
      if (N.czyRondo) { if (this.ustapRondo(N, kr)) return false; }
      else if (N.sterowanie === 'pierwszenstwo' && !this.czyGlownyWlot(N, pas)) { if (this.ustapPierwszenstwa(N, pas, p)) return false; }
    }
    if (!E && N.sterowanie === 'rondo_sygnalizacja' && this.ustapRondo(N, kr)) return false;

    const wolne = this.wolneMiejsce(nast);
    if (wolne < p.dlugosc + 2.5 && !(E && wolne > 1)) return false;
    if (!E && !kr.rondo && this.czyUstapic(pas, kr)) {
      if (doKonca < 3) p.czekalNaSkret = true;
      return false;
    }
    if (doKonca < drogaHam + 1) {
      p.zobowiazany = true;
      if (czerwone) p.wjechalNaCzerwonym = 4;
    }
    return true;
  }

  ustapRondo(N, kr) {
    const cx = N.pozycjaX, cy = N.pozycjaY;
    const th = kr.rondo ? kr.thetaIn : Math.atan2(kr.pasZ.y1 - cy, kr.pasZ.x1 - cx);
    let ruchome = 0;
    for (const q of N.rondoPojazdy) if (!(q.predkosc < 0.3 && q.czasPostoju > 5)) ruchome++;
    if (ruchome >= Math.floor((TAU * N.promien) / 8)) return true;
    for (const q of N.rondoPojazdy) {
      if (!q.krzywa || (q.predkosc < 0.3 && q.czasPostoju > 5) || q.rozbity) continue;
      const pt = q.krzywa.sciezka.punkt(q.s), fi = Math.atan2(pt.y - cy, pt.x - cx);
      const d = (((fi - th) % TAU) + TAU) % TAU;
      if (d < 1.25 || d > TAU - 0.3) {
        const rem = (((fi - q.krzywa.thetaOut) % TAU) + TAU) % TAU;
        if (d < TAU - 0.3 && rem < d - 0.15) continue;
        return true;
      }
    }
    return false;
  }

  ustapPierwszenstwa(N, pas, p) {
    const prog = Math.max(2.2, 5 - (p ? p.czasPostoju : 0) / 12);
    for (const L of this.miasto.pasyDo(N.id)) {
      if (L.idDrogi === pas.idDrogi || N.grupaDrogi(L.idDrogi) !== N.osGlowna) continue;
      for (const q of L.wyjazdy) if (q.krzywa && !q.rozbity && q.s < q.krzywa.dlugosc * 0.85 && !(q.predkosc < 0.3 && q.czasPostoju > 4)) return true;
      for (const q of L.pojazdy) {
        if (czyStacjonarny(q)) continue;
        const d = L.dlugosc - q.s;
        if (d > Math.max(45, q.predkosc * 5.5)) break;
        const czeka = q.predkosc < 0.5 && !q.mozeWjechac;
        if (!czeka && (q.predkosc > 0.5 || d < 6) && d / Math.max(q.predkosc, 1) < prog) return true;
        break;
      }
    }
    return false;
  }

  czyUstapic(pas, kr) {
    if (kr.typ !== 'lewo') return false;
    for (const q2 of this.miasto.pasyDo(pas.doSkrzyzowania)) {
      if (q2.dx * pas.dx + q2.dy * pas.dy > -0.7) continue;
      for (const q of q2.pojazdy) {
        if (czyStacjonarny(q) || !q.mozeWjechac || !q.nastepnyPas || q.czyOstatniOdcinek()) continue;
        if (q2.dlugosc - q.s > 35) continue;
        if (this.miasto.krzywa(q2, q.nastepnyPas).typ !== 'lewo') return true;
      }
      for (const q of q2.wyjazdy) {
        if (q.krzywa && q.krzywa.typ !== 'lewo' && q.s < q.krzywa.dlugosc * 0.8) return true;
      }
    }
    return false;
  }

  /* =================== ZMIANA PASA =================== */
  rozwazZmianePasa(p) {
    const pas = p.pas;
    if (!pas || !pas.sasiednie.length || p.objezdza || p.objazdy.length || p.misja && p.misja.etap === 'na_miejscu') { p.cooldownPasa = 1; return; }
    if (p.s < 8 || pas.dlugosc - p.s < 30) { p.cooldownPasa = 0.5; return; }
    const par = p._par;
    if (!par) return;
    const obowiazkowa = p._blokada < 80;
    const aCur = p.przysp;
    for (const N of pas.sasiednie) {
      let ld = null, fl = null;
      for (const q of N.pojazdy) {
        if (q.s >= p.s) ld = q; else { fl = q; break; }
      }
      const gA = ld ? ld.s - ld.dlugosc - p.s : Infinity;
      const gB = fl ? p.s - p.dlugosc - fl.s : Infinity;
      if (gA < 1.5 || gB < 2) continue;
      if (ld && czyStacjonarny(ld) && gA < 70) continue;
      if (fl && !czyStacjonarny(fl) && fl._par) {
        const aF = this.idm(fl, fl._v0 || 10, gB, p.predkosc, fl._par);
        if (aF < -3.5 * (p.kierowca === 'agresywny' || p.pijany ? 1.6 : 1)) continue;
      }
      const aNew = this.idm(p, p._v0 || 10, gA, ld ? (czyStacjonarny(ld) ? 0 : ld.predkosc) : 0, par);
      const wPrawo = N.indeksWKierunku > pas.indeksWKierunku && p.kierowca !== 'agresywny' ? 0.15 : 0;
      const korzysc = aNew - aCur + (obowiazkowa ? 6 : 0) + wPrawo;
      if (korzysc > p.parKierowcy.zmianaPasa) {
        this.miasto.zmienPas(p, N);
        p.cooldownPasa = p.kierowca === 'agresywny' || p.pijany ? 1.5 : 4;
        p._ryzykoPasa = 1.5;
        return;
      }
    }
    p.cooldownPasa = 0.6;
  }

  _aktualizujOffset(p, dt) {
    let cel = 0;
    const w = KONFIG.szerokoscPasa;
    if (p.objezdza && p.pas) {
      cel = p.pas.sasiednie.length
        ? (p.pas.sasiednie[0].indeksWKierunku - p.pas.indeksWKierunku) * w * 0.85
        : -(p.pas.indeksWKierunku + 1) * w * 0.9 - 2 * p.pas.droga.polSrodka;
    } else if (p.ustepuje > 0) cel = 1.1;
    else if (p._wyprzedza) cel = -1.4;
    p.offsetBoczny += (cel - p.offsetBoczny) * Math.min(1, 2.2 * dt);
    if (cel === 0 && Math.abs(p.offsetBoczny) < 0.01) p.offsetBoczny = 0;
  }

  /* =================== KOLIZJE I RYZYKO =================== */
  _kolizjeIRyzyko(dt) {
    const m = this.miasto, Z = this.zdarzenia;
    const mozna = Z.aktywne.length < KONFIG.ryzyko.maksWypadkow;
    for (const pas of m.pasy) {
      const arr = pas.pojazdy;
      for (let i = 1; i < arr.length; i++) {
        const f = arr[i], l = arr[i - 1];
        if (czyStacjonarny(f) || f.usuniety) continue;
        const nakl = f.s - (l.s - l.dlugosc);
        if (nakl <= 0.15) continue;
        if (f.objezdza || f.uprzywilejowany || l.uprzywilejowany || f.ustepuje > 0 || l.ustepuje > 0 || l.objezdza || f._wyprzedza) continue;
        const dv = f.predkosc - (l.predkosc || 0);
        const szansa = Math.min(0.9, 0.12 * f.parKierowcy.ryzyko * (KONFIG.pogoda[f.pogoda] || KONFIG.pogoda.slonecznie).ryzyko * this.opcje.ryzyko);
        const ustaleni = (f._tPas || 0) > 2 && (l.przeszkoda || czyStacjonarny(l) || (l._tPas || 0) > 2);
        if (mozna && dv > 2.5 && !l.przeszkoda && ustaleni && Math.random() < szansa) {
          Z.wywolajWypadek(f, 'najechanie');
        } else {
          f.s = l.s - l.dlugosc - 0.2;
          f.predkosc = Math.min(f.predkosc, l.predkosc || 0);
        }
      }
    }
    if (!mozna || this.opcje.ryzyko <= 0) return;
    const baza = KONFIG.ryzyko.bazowe * this.opcje.ryzyko * (this.zegar.noc ? 1.3 : 1);
    for (const p of m.pojazdy) {
      if (czyStacjonarny(p) || p.uprzywilejowany || p.stalaPozycja || p.predkosc < 2) continue;
      let k = 0.15 + p._kontekst;
      if (p.wjechalNaCzerwonym > 0) k += 3;
      if (p._ryzykoPasa > 0) k += 1;
      const lam = baza * k * p.parKierowcy.ryzyko * (KONFIG.pogoda[p.pogoda] || KONFIG.pogoda.slonecznie).ryzyko * (0.5 + 0.5 * Math.min(1.4, p.predkosc / 8));
      if (Math.random() < lam * dt) {
        Z.wywolajWypadek(p);
        if (Z.aktywne.length >= KONFIG.ryzyko.maksWypadkow) return;
      }
    }
  }

  /* =================== POMOCNICZE =================== */
  ogon(pas, dla = null) {
    const arr = pas.pojazdy;
    for (let i = arr.length - 1; i >= 0; i--) {
      const q = arr[i];
      if (dla && dla.uprzywilejowany && dla.sygnal && q.ustepuje > 0 && q.predkosc < 4) continue;
      return q;
    }
    return null;
  }

  wolneMiejsce(pas) {
    let wolne = pas.dlugosc;
    const o = this.ogon(pas);
    if (o) wolne = o.s - o.dlugosc;
    for (const q of pas.rezerwacje) wolne -= q.dlugosc + 2;
    return wolne;
  }

  stanPojazdu(p) {
    if (p.rozbity) return p.wypadekRef && p.wypadekRef.zabezpieczony ? 'Rozbity – trwa akcja służb' : 'Rozbity – czeka na służby';
    if (p.misja) {
      if (p.misja.etap === 'dojazd') return 'Jedzie na sygnale do wypadku';
      if (p.misja.etap === 'na_miejscu') return 'Na miejscu wypadku';
      return 'Wraca do bazy';
    }
    if (p.ustepuje > 0) return 'Ustępuje pojazdowi uprzywilejowanemu';
    if (p.objezdza) return 'Objeżdża przeszkodę';
    if (p.predkosc >= 0.5) return p.krzywa ? (p.krzywa.rondo ? 'Jedzie przez rondo' : 'Przejeżdża przez skrzyżowanie') : 'W ruchu';
    if (!p.krzywa && p.pas) {
      const N = this.miasto.pobierzSkrzyzowanie(p.pas.doSkrzyzowania);
      const pierwszy = p.pas.pojazdy.find(q => !czyStacjonarny(q)) === p;
      const st = this.stanWlotu(N, p.pas);
      if (pierwszy && N.wypadek && !N.policjant) return 'Skrzyżowanie zablokowane wypadkiem';
      if (pierwszy && st && st !== 'zielone') return N.policjant ? 'Czeka na sygnał policjanta' : 'Czeka na zielone światło';
      if (pierwszy && N.maPrzejscia && [...N.przejscia.values()].some(s => s.size)) return 'Przepuszcza pieszych';
      if (pierwszy && p.czekalNaSkret) return 'Ustępuje pierwszeństwa';
      if (pierwszy && (N.czyRondo || N.sterowanie === 'pierwszenstwo')) return 'Ustępuje pierwszeństwa';
      if (p._blokada < 20) return 'Stoi przed przeszkodą';
    }
    return 'Stoi w korku';
  }

  podsumowanie() {
    const pj = this.miasto.pojazdy;
    let suma = 0, stoi = 0, n = 0, sluzby = 0, rozbite = 0;
    const kierowcy = {};
    for (const p of pj) {
      if (p.uprzywilejowany) { sluzby++; continue; }
      if (p.rozbity) { rozbite++; continue; }
      n++;
      suma += p.predkosc;
      if (p.predkosc < 0.5) stoi++;
      const k = p.pijany ? 'pijany' : p.kierowca;
      kierowcy[k] = (kierowcy[k] || 0) + 1;
    }
    const st = this.statystyki;
    return {
      liczba: n, sluzby, rozbite, kierowcy,
      cel: this.generatorPojazdow.cel(this),
      sredniaPredkosc: n ? suma / n : 0,
      stoi, dotarlo: st.dotarlo,
      sredniCzasPodrozy: st.dotarlo ? st.sumaCzasuPodrozy / st.dotarlo : 0,
      wygenerowane: st.wygenerowane, usuniete: st.usuniete,
      piesi: this.miasto.piesi.length,
      wypadki: this.zdarzenia.statystyki.wypadki,
      aktywneWypadki: this.zdarzenia.aktywne.length,
      remonty: this.miasto.remonty.length,
    };
  }
}
