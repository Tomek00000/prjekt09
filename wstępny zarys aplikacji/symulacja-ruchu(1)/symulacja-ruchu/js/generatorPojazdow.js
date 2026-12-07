'use strict';
/**
 * GENERATOR_POJAZDOW – pojazdy pojawiające się losowo, z losowym celem i losowym typem kierowcy.
 * Liczba pojazdów zależy od pory dnia (godziny szczytu), a skąd/dokąd jadą – od popularności dzielnic.
 * maksymalnaLiczbaPojazdow – limit w szczycie, prawdopodobienstwoGenerowania – szansa na próbę co 0,25 s.
 */
class GeneratorPojazdow {
  constructor(d = {}) {
    this.id = d.id || 1;
    this.idMiasta = d.idMiasta || null;
    this.maksymalnaLiczbaPojazdow = d.maksymalnaLiczbaPojazdow ?? 200;
    this.prawdopodobienstwoGenerowania = d.prawdopodobienstwoGenerowania ?? 0.7;
    const typy = Object.keys(KONFIG.typyPojazdow).filter(t => !KONFIG.typyPojazdow[t].sluzby);
    this.aktywneTypy = new Set((d.aktywneTypy || typy).filter(t => typy.includes(t)));
    this.udzialZewnetrzny = 0.12;
    this._licznik = 0;
    this._cache = null;
  }

  /** Docelowa liczba pojazdów o danej porze. */
  cel(silnik) {
    return Math.round(this.maksymalnaLiczbaPojazdow * silnik.zegar.popyt() * (silnik.opcje.natezenie ?? 1));
  }

  _przygotuj(miasto) {
    if (this._cache && this._cache.m === miasto) return this._cache;
    const wezly = miasto.skrzyzowania.filter(s => s.sterowanie !== 'brzeg' && s.typ !== 'wezel_autostradowy' && miasto.pasyZ(s.id).length);
    const brzegi = miasto.skrzyzowania.filter(s => s.sterowanie === 'brzeg');
    this._cache = { m: miasto, wezly, brzegi };
    return this._cache;
  }

  _waga(s, tryb, rola) {
    // rola: 'start' | 'cel'
    const dom = s.mieszkalnosc, praca = s.atrakcyjnosc;
    if (tryb === 'do_centrum') return rola === 'start' ? dom * 1.5 + praca * 0.2 : praca * 1.6 + dom * 0.15;
    if (tryb === 'z_centrum') return rola === 'start' ? praca * 1.6 + dom * 0.15 : dom * 1.5 + praca * 0.2;
    return dom * 0.6 + praca * 0.6;
  }

  generujPojazdy(silnik) {
    const miasto = silnik.miasto;
    if (!miasto.pobierzDrogi().length) return 0;
    const cel = this.cel(silnik);
    let n = 0, proby = 0;
    while (miasto.pojazdy.length < cel && proby < cel * 4 + 20) {
      proby++;
      if (this.dodajPojazd(silnik)) n++;
    }
    return n;
  }

  aktualizuj(dt, silnik) {
    this._licznik += dt;
    while (this._licznik >= KONFIG.interwalGenerowania) {
      this._licznik -= KONFIG.interwalGenerowania;
      const zwykle = silnik.liczbaZwyklych();
      const cel = this.cel(silnik);
      if (zwykle < cel && Math.random() < this.prawdopodobienstwoGenerowania) {
        this.dodajPojazd(silnik);
        if (zwykle < cel * 0.6) this.dodajPojazd(silnik);
      }
    }
  }

  losujTyp(silnik) {
    const h = silnik.zegar.godzina;
    const akt = [...this.aktywneTypy].filter(t => !(t === 'autobus' && (h < 5 || h > 23)));
    if (!akt.length) return null;
    return Narzedzia.wybierzWazone(Math.random, akt, t => {
      let w = KONFIG.typyPojazdow[t].waga;
      if (t === 'ciezarowka' && (h < 6 || h > 19)) w *= 0.3;
      return w;
    });
  }

  losujKierowce(silnik) {
    const noc = silnik.zegar.noc;
    const szansa = noc ? KONFIG.szansaPijanego.noc : KONFIG.szansaPijanego.dzien;
    if (Math.random() < szansa * (silnik.opcje.pijani ?? 1)) return { kierowca: 'standardowy', pijany: true };
    const typy = Object.keys(KONFIG.typyKierowcow);
    return { kierowca: Narzedzia.wybierzWazone(Math.random, typy, k => KONFIG.typyKierowcow[k].waga), pijany: false };
  }

  /** Dodaje pojazd. Zwraca pojazd lub null. */
  dodajPojazd(silnik, typ = null, opcje = {}) {
    const miasto = silnik.miasto;
    typ = typ || this.losujTyp(silnik);
    if (!typ) return null;
    const t = KONFIG.typyPojazdow[typ];
    const c = this._przygotuj(miasto);
    if (!c.wezly.length) return null;
    const tryb = silnik.zegar.kierunek;

    for (let proba = 0; proba < 12; proba++) {
      let pas, s;
      const zewnetrzny = c.brzegi.length && Math.random() < this.udzialZewnetrzny;
      if (zewnetrzny) {
        const b = c.brzegi[Math.floor(Math.random() * c.brzegi.length)];
        pas = miasto.pasyZ(b.id)[Math.floor(Math.random() * miasto.pasyZ(b.id).length)];
        if (!pas) continue;
        s = t.dlugosc + 1;
      } else {
        const start = Narzedzia.wybierzWazone(Math.random, c.wezly, w => this._waga(w, tryb, 'start'));
        const wyj = miasto.pasyZ(start.id).filter(p => !p.droga.zamknieta && p.droga.typDrogi !== 'autostrada');
        if (!wyj.length) continue;
        pas = wyj[Math.floor(Math.random() * wyj.length)];
        s = Math.max(t.dlugosc + 1, pas.dlugosc * (0.15 + Math.random() * 0.55));
      }
      if (pas.droga.zamknieta || pas.dlugosc < t.dlugosc + 8) continue;
      let wolne = true;
      for (const q of pas.pojazdy) {
        if (!(q.s - q.dlugosc > s + 6 || q.s < s - t.dlugosc - 6)) { wolne = false; break; }
      }
      if (!wolne) continue;
      if (pas.rezerwacje.length && s - t.dlugosc < 15) continue;

      const start = pas.doSkrzyzowania;
      let cel;
      if (opcje.cel != null) cel = opcje.cel;
      else if (c.brzegi.length && !zewnetrzny && Math.random() < this.udzialZewnetrzny) cel = c.brzegi[Math.floor(Math.random() * c.brzegi.length)].id;
      else cel = Narzedzia.wybierzWazone(Math.random, c.wezly, w => this._waga(w, tryb, 'cel')).id;
      if (cel === start || cel === pas.zSkrzyzowania) continue;
      const sciezka = Nawigacja.znajdzTrase(miasto, start, cel, { zakazanySasiad: pas.zSkrzyzowania });
      if (!sciezka) continue;

      const kier = opcje.kierowca ? { kierowca: opcje.kierowca, pijany: !!opcje.pijany } : this.losujKierowce(silnik);
      const p = new Pojazd({
        id: silnik.nastepneIdPojazdu++, typ,
        kolor: t.kolory[Math.floor(Math.random() * t.kolory.length)],
        wspolczynnik: 0.92 + Math.random() * 0.16,
        trasa: [pas.zSkrzyzowania, ...sciezka],
        kierowca: kier.kierowca, pijany: kier.pijany,
        wersjaTrasy: miasto.wersjaSieci,
      });
      silnik.umiescPojazd(p, pas, s);
      p.predkosc = Math.min(p.maksymalnaPredkosc, pas.vmax) * 0.4;
      silnik.statystyki.wygenerowane++;
      if (p.pijany) silnik.historia.dodaj('PIJANY', `Na drogach pojawił się pijany kierowca (#${p.id})`, silnik.czas, { pojazd: p.id });
      return p;
    }
    return null;
  }

  eksportuj() {
    return {
      id: this.id, idMiasta: this.idMiasta,
      maksymalnaLiczbaPojazdow: this.maksymalnaLiczbaPojazdow,
      prawdopodobienstwoGenerowania: this.prawdopodobienstwoGenerowania,
      aktywneTypy: [...this.aktywneTypy],
    };
  }
}
