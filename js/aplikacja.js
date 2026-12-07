'use strict';
/**
 * Aplikacja – warstwa interfejsu (uczestnik "Aplikacja" z diagramu sekwencji).
 * Menu, generowanie/wczytywanie miasta, sterowanie czasem, narzędzia mapy (remonty, strefy pogody, kolizje, widok 3D),
 * zakładki panelu, karta informacji i zapis.
 */
class Aplikacja {
  constructor() {
    const $ = (id) => document.getElementById(id);
    this.$ = $;
    this.el = {
      mapa: $('mapa'), plotno: $('plotno'), btnStart: $('btnStart'), predkosci: $('predkosci'), statusSym: $('statusSym'),
      godzina: $('godzina'), poraDnia: $('poraDnia'), ikonaPogody: $('ikonaPogody'), nazwaMiasta: $('nazwaMiasta'),
      btnZapisz: $('btnZapisz'), btnEksport: $('btnEksport'), btn3D: $('btn3D'), btnMenu: $('btnMenu'), btnZakoncz: $('btnZakoncz'),
      statystyki: $('statystyki'), typyPojazdow: $('typyPojazdow'), listaKierowcow: $('listaKierowcow'), wykresDoby: $('wykresDoby'),
      dziennik: $('dziennik'), menu: $('menu'), formMiasto: $('formMiasto'), listaZapisanych: $('listaZapisanych'), brakZapisow: $('brakZapisow'),
      plikImport: $('plikImport'), mKontynuuj: $('mKontynuuj'), mRestart: $('mRestart'), btnZamknijMenu: $('btnZamknijMenu'),
      powiadomienia: $('powiadomienia'), pauzaNakladka: $('pauzaNakladka'), legenda: $('legenda'), podpowiedz: $('podpowiedz'),
      kartaInfo: $('kartaInfo'), kartaTytul: $('kartaTytul'), kartaTresc: $('kartaTresc'), kartaAkcje: $('kartaAkcje'),
      listaWypadkow: $('listaWypadkow'), listaRemontow: $('listaRemontow'), listaBudow: $('listaBudow'), listaStref: $('listaStref'),
      licznikZdarzen: $('licznikZdarzen'), tabelaPogody: $('tabelaPogody'), legendaDrog: $('legendaDrog'),
    };

    this.renderer = new Renderer(this.el.plotno);
    this.widok3d = new Widok3D();
    this.magazyn = new MagazynMiast();

    this.miasto = null; this.symulacja = null; this.historia = null; this.silnik = null;
    this.generatorPojazdow = null; this.daneGeneratoraMiasta = null; this.zegar = null; this.pogoda = null;
    this.licznikSymulacji = 0;
    this.aktywneTypy = new Set(Object.keys(KONFIG.typyPojazdow).filter(t => !KONFIG.typyPojazdow[t].sluzby));
    this.ustawienia = { ryzyko: 1, losoweRemonty: true, piesi: 1, natezenie: 1, pijani: 1 };
    this.opcjeWidoku = { pokazCele: false, pokazKierowcow: false, mapaRuchu: false };

    this.wybrany = null; this.wybranyWypadek = null; this.sledz = false;
    this.narzedzie = 'wybor'; this.trybRemontu = 'zamkniecie'; this.typStrefy = 'deszcz';
    this.zaznaczenie = null; this.podswietlonaDroga = null;
    this.zakladka = 'ruch';
    this.akumulator = 0; this.ostatniCzas = performance.now(); this.ostatnieOdswiezenie = 0;
    this.wersjaDziennika = -1; this.ostatnieZdarzenie = 0; this._kolko = 0;
    this.pauzaPrzezMenu = false;

    this.zbudujPrzyciskiPredkosci();
    this.zbudujTypyPojazdow();
    this.zbudujPogode();
    this.zbudujLegendeDrog();
    this.podepnijZdarzenia();
    this.aktualizujInterfejs();
    this.wyswietlMenuGlowne();
    requestAnimationFrame((t) => this.petla(t));
  }

  /* ===================== menu ===================== */
  wyswietlMenuGlowne(widok = 'glowne') {
    if (this.widok3d.aktywny) this.wyjdz3D();
    this.el.menu.hidden = false;
    for (const w of this.el.menu.querySelectorAll('.widok')) w.hidden = w.dataset.widok !== widok;
    this.el.mKontynuuj.hidden = !(this.silnik && this.symulacja.status !== 'zakonczona');
    this.el.mRestart.hidden = !this.miasto;
    this.el.btnZamknijMenu.hidden = !this.miasto;
    if (widok === 'zapisane') this.odswiezListeZapisanych();
    if (widok === 'nowe') {
      const f = this.$('fNazwa');
      if (!f.value) f.value = Narzedzia.wybierz(Math.random, KONFIG.nazwyMiast);
      setTimeout(() => f.focus(), 0);
    }
  }

  ukryjMenu() {
    if (!this.miasto) return;
    this.el.menu.hidden = true;
    if (this.pauzaPrzezMenu && this.silnik) { this.silnik.wznow(); this.pauzaPrzezMenu = false; }
    this.aktualizujInterfejs();
  }

  otworzMenuZSymulacji() {
    if (this.silnik && this.symulacja.status === 'trwa') { this.silnik.zatrzymaj(); this.pauzaPrzezMenu = true; }
    this.aktualizujInterfejs();
    this.wyswietlMenuGlowne('glowne');
  }

  odswiezListeZapisanych() {
    const lista = this.magazyn.lista(), ul = this.el.listaZapisanych;
    ul.innerHTML = '';
    this.el.brakZapisow.hidden = lista.length > 0;
    if (!this.magazyn.dostepny) this.el.brakZapisow.textContent = 'Pamięć przeglądarki jest niedostępna. Użyj eksportu i importu plików JSON.';
    for (const e of lista) {
      const li = document.createElement('li');
      const data = e.zapisano ? new Date(e.zapisano).toLocaleString('pl-PL') : '';
      const rozm = e.kolumny ? `${e.kolumny}×${e.wiersze} · ` : '';
      li.innerHTML = `<div class="info"><strong>${Narzedzia.zabezpieczHtml(e.nazwa)}</strong><small>${rozm}${e.liczbaSkrzyzowan} skrzyżowań · ${e.liczbaDrog} dróg · ${data}</small></div>`;
      const btn = (tekst, klasa, fn) => { const b = document.createElement('button'); b.className = 'przycisk ' + klasa; b.type = 'button'; b.textContent = tekst; b.addEventListener('click', fn); li.appendChild(b); return b; };
      btn('Wczytaj', 'glowny', () => { try { this.zaladujZDanych(this.magazyn.wczytaj(e.id)); } catch (err) { this.powiadom(err.message, 'blad'); } });
      btn('⬇', '', () => { try { this.magazyn.eksportujDoPliku(this.magazyn.wczytaj(e.id)); } catch (err) { this.powiadom(err.message, 'blad'); } }).title = 'Eksportuj do pliku JSON';
      const usun = btn('Usuń', 'ostrzezenie', () => {
        if (usun.dataset.potwierdz) { this.magazyn.usun(e.id); this.odswiezListeZapisanych(); this.powiadom('Usunięto zapis.'); }
        else { usun.dataset.potwierdz = '1'; usun.textContent = 'Na pewno?'; setTimeout(() => { usun.textContent = 'Usuń'; delete usun.dataset.potwierdz; }, 3000); }
      });
      ul.appendChild(li);
    }
  }

  /* ===================== generowanie / wczytywanie ===================== */
  generujMiasto() {
    const v = (id) => this.$(id).value;
    const zt = v('fZiarno').trim();
    const ziarno = !zt ? Math.floor(Math.random() * 1e9) : /^\d+$/.test(zt) ? Number(zt) >>> 0 : Narzedzia.hashTekstu(zt);
    const gm = new GeneratorMiasta({
      nazwa: v('fNazwa'), kolumny: +v('fKolumny'), wiersze: +v('fWiersze'), gestosc: +v('fGestosc') / 100,
      udzialRond: +v('fRonda') / 100, liczbaBudow: +v('fBudowy'), autostrada: this.$('fAutostrada').checked, wjazdy: this.$('fWjazdy').checked, ziarno,
    });
    const t0 = performance.now();
    const miasto = gm.generujMiasto();
    this.zaladujMiasto(miasto, gm.eksportuj(), {
      maksymalnaLiczbaPojazdow: +v('fMaksPoj'), prawdopodobienstwoGenerowania: 0.7, aktywneTypy: [...this.aktywneTypy],
    }, { zegar: { godzina: +v('fGodzina'), tempo: KONFIG.doba.tempo } });
    this.powiadom(`Wygenerowano „${miasto.nazwa}” w ${Math.round(performance.now() - t0)} ms (ziarno ${ziarno}). Naciśnij Start.`, 'sukces');
  }

  zaladujZDanych(dane) {
    try {
      MagazynMiast.waliduj(dane);
      const miasto = Miasto.zDanych(dane);
      this.zaladujMiasto(miasto, dane.generatorMiasta || null, dane.generatorPojazdow || {}, { pogoda: dane.pogoda, zegar: dane.zegar, ustawienia: dane.ustawienia });
      this.powiadom(`Wczytano miasto „${miasto.nazwa}”. Naciśnij Start.`, 'sukces');
    } catch (e) {
      console.error(e);
      this.powiadom('Nie udało się wczytać miasta: ' + e.message, 'blad');
    }
  }

  zaladujMiasto(miasto, daneGM, ustPoj, extra = {}) {
    if (this.silnik && this.symulacja.status !== 'zakonczona') this.silnik.zakoncz();
    if (this.widok3d.aktywny) this.wyjdz3D();
    this.miasto = miasto;
    this.daneGeneratoraMiasta = daneGM;
    this.zegar = new ZegarDobowy(extra.zegar || {});
    this.pogoda = new SystemPogody(extra.pogoda || {});
    Object.assign(this.ustawienia, extra.ustawienia || {});
    this.symulacja = new Symulacja({ id: ++this.licznikSymulacji, idMiasta: miasto.id, predkoscCzasu: 1 });
    this.historia = new HistoriaSymulacji(this.symulacja.id);
    this.generatorPojazdow = new GeneratorPojazdow({ ...ustPoj, idMiasta: miasto.id });
    this.aktywneTypy = this.generatorPojazdow.aktywneTypy;
    this.silnik = new SilnikSymulacji(miasto, this.generatorPojazdow, this.symulacja, this.historia, { zegar: this.zegar, pogoda: this.pogoda, ustawienia: this.ustawienia });
    this.silnik.opcje = this.ustawienia;

    const ster = {};
    for (const s of miasto.skrzyzowania) ster[s.sterowanie] = (ster[s.sterowanie] || 0) + 1;
    this.historia.dodaj('MIASTO', `Miasto „${miasto.nazwa}”: ${miasto.skrzyzowania.length} węzłów (sygnalizacja ${ster.sygnalizacja || 0}, ronda ${(ster.rondo || 0) + (ster.rondo_sygnalizacja || 0)}, pierwszeństwo ${ster.pierwszenstwo || 0}), ${miasto.drogi.length} dróg`, 0);
    for (const sg of miasto.sygnalizacje) sg.aktualizujStan(0);
    const n = this.generatorPojazdow.generujPojazdy(this.silnik);
    this.silnik.piesiSys.wypelnij();
    this.historia.dodaj('POJAZDY', `Wygenerowano ${n} pojazdów i ${miasto.piesi.length} pieszych (godz. ${Narzedzia.formatGodziny(this.zegar.sekunda)})`, 0);
    this.ostatnieZdarzenie = this.historia.wersja;

    this.renderer.ustawMiasto(miasto);
    this.renderer.dopasuj();
    this.wybrany = null; this.wybranyWypadek = null; this.sledz = false;
    this.akumulator = 0; this.pauzaPrzezMenu = false;
    this.synchronizujKontrolki();
    this.odswiezTypy();
    this.el.menu.hidden = true;
    this.ustawNarzedzie('wybor');
    this.aktualizujInterfejs();
    this.odswiezPanel(true);
  }

  restartBiezacegoMiasta() {
    if (!this.miasto) return;
    this.zaladujZDanych(this.daneDoZapisu());
  }

  synchronizujKontrolki() {
    const $ = this.$, g = this.generatorPojazdow, u = this.ustawienia;
    const ust = (id, v) => { $(id).value = v; $(id).dispatchEvent(new Event('input')); };
    ust('gMaksPoj', g.maksymalnaLiczbaPojazdow);
    ust('gPrawd', Math.round(g.prawdopodobienstwoGenerowania * 100));
    ust('gRyzyko', u.ryzyko); ust('gNatezenie', u.natezenie); ust('gPiesi', u.piesi); ust('gPijani', u.pijani);
    $('gLosoweRemonty').checked = u.losoweRemonty;
    $('gTempo').value = String(this.zegar.tempo);
    if (!$('gTempo').value) $('gTempo').value = '20';
    $('gGodzina').value = Math.floor(this.zegar.godzina * 4) / 4;
    $('oGodzina').textContent = Narzedzia.formatGodziny(this.zegar.sekunda);
    this.odswiezPogode();
  }

  /* ===================== sterowanie ===================== */
  przelaczStart() {
    if (!this.silnik) return;
    const st = this.symulacja.status;
    if (st === 'przygotowana') this.silnik.rozpocznij();
    else if (st === 'trwa') this.silnik.zatrzymaj();
    else if (st === 'pauza') this.silnik.wznow();
    this.pauzaPrzezMenu = false;
    this.aktualizujInterfejs();
  }
  ustawPredkosc(x) { if (!this.silnik) return; this.silnik.ustawPredkoscCzasu(x); this.aktualizujInterfejs(); }
  zakonczSymulacje() {
    if (!this.silnik || this.symulacja.status === 'zakonczona') return;
    this.silnik.zakoncz();
    this.pauzaPrzezMenu = false;
    this.aktualizujInterfejs();
    this.odswiezPanel(true);
    this.powiadom(`Symulacja zakończona. Do celu dotarło ${this.silnik.statystyki.dotarlo} pojazdów.`);
    this.wyswietlMenuGlowne('glowne');
  }

  ustawNarzedzie(n) {
    this.narzedzie = n;
    this.el.mapa.dataset.narzedzie = n;
    for (const b of this.$('narzedzia').querySelectorAll('[data-narzedzie]')) b.classList.toggle('aktywny', b.dataset.narzedzie === n);
    const pod = {
      wybor: 'Przeciągnij – przesuwanie · Kółko – zoom (maksymalne zbliżenie → widok 3D) · Klik – wybór pojazdu lub wypadku · Spacja – pauza',
      remont: `Kliknij drogę: ${this.trybRemontu === 'zamkniecie' ? 'zamknięcie' : 'zwężenie jednego pasa'} (ponowne kliknięcie usuwa remont) · Esc – koniec`,
      pogoda: `Przeciągnij prostokąt, aby ustawić strefę: ${KONFIG.pogoda[this.typStrefy].ikona} ${KONFIG.pogoda[this.typStrefy].nazwa} · Esc – koniec`,
      kolizja: 'Kliknij jadący pojazd, aby spowodować kolizję · Esc – koniec',
      pieszy: 'Kliknij miejsce na mapie, aby stanąć tam jako pieszy (widok 3D) · Esc – koniec',
    };
    this.el.podpowiedz.textContent = pod[n];
    if (n !== 'remont') this.podswietlonaDroga = null;
  }

  /* ===================== widok 3D ===================== */
  wejdz3D(x, y) {
    if (!this.miasto) return;
    this.widok3d.wejdz(this.renderer, this.miasto, x, y);
    this.el.mapa.classList.add('tryb3d');
    this.el.btn3D.textContent = '🗺 Widok z góry';
    this.el.plotno.focus();
    this.ustawNarzedzie('wybor');
  }
  wyjdz3D() {
    if (!this.widok3d.aktywny) return;
    this.widok3d.wyjdz();
    this.el.mapa.classList.remove('tryb3d');
    this.el.btn3D.textContent = '👁 Widok 3D';
    const k = this.renderer.kamera;
    k.x = this.widok3d.obs.x; k.y = this.widok3d.obs.y; k.zoom = this.renderer.zoomMaks * 0.6;
    this._kolko = 0;
  }

  /* ===================== zapis ===================== */
  daneDoZapisu() {
    const d = this.miasto.eksportuj();
    d.generatorMiasta = this.daneGeneratoraMiasta;
    d.generatorPojazdow = this.generatorPojazdow.eksportuj();
    d.pogoda = this.pogoda.eksportuj();
    d.zegar = this.zegar.eksportuj();
    d.ustawienia = Object.assign({}, this.ustawienia);
    d.zapisano = new Date().toISOString();
    return d;
  }
  zapiszMiasto() {
    if (!this.miasto) return;
    try {
      this.magazyn.zapisz(this.daneDoZapisu());
      this.historia.dodaj('ZAPIS', 'Zapisano miasto w pamięci przeglądarki', this.symulacja.aktualnyCzas);
      this.powiadom(`Zapisano miasto „${this.miasto.nazwa}”.`, 'sukces');
    } catch (e) { this.powiadom(e.message, 'blad'); }
  }
  eksportujMiasto() {
    if (!this.miasto) return;
    this.magazyn.eksportujDoPliku(this.daneDoZapisu());
    this.historia.dodaj('EKSPORT', 'Wyeksportowano miasto do pliku JSON', this.symulacja.aktualnyCzas);
  }

  /* ===================== pętla ===================== */
  petla(t) {
    const dt = Math.min(0.1, (t - this.ostatniCzas) / 1000);
    this.ostatniCzas = t;
    if (this.silnik && this.symulacja.status === 'trwa') {
      this.akumulator += dt * this.symulacja.predkoscCzasu;
      const krok = KONFIG.krokSymulacji;
      let n = 0;
      const t0 = performance.now();
      while (this.akumulator >= krok && n < KONFIG.maksKrokowNaKlatke) {
        this.silnik.krok(krok);
        this.akumulator -= krok;
        n++;
        if (performance.now() - t0 > 40) { this.akumulator = 0; break; }
      }
      if (n >= KONFIG.maksKrokowNaKlatke) this.akumulator = 0;
    }
    if (this.wybrany && this.wybrany.usuniety) {
      this.powiadom(this.wybrany.uprzywilejowany ? `${KONFIG.typyPojazdow[this.wybrany.typPojazdu].nazwa} wróciła do bazy.` : this.wybrany.rozbity ? 'Wrak został usunięty.' : `Pojazd #${this.wybrany.id} dotarł do celu.`);
      this.wybierzPojazd(null);
    }
    if (this.wybranyWypadek && this.wybranyWypadek.stan === 'zakonczony') { this.powiadom(`Wypadek #${this.wybranyWypadek.id} usunięty – ruch przywrócony.`, 'sukces'); this.wybranyWypadek = null; this.odswiezKarte(); }
    if (this.sledz && this.wybrany && !this.widok3d.aktywny) { this.renderer.kamera.x = this.wybrany.pozycjaX; this.renderer.kamera.y = this.wybrany.pozycjaY; }
    this.aktualizujWidok(dt, t / 1000);
    if (t - this.ostatnieOdswiezenie > 250) { this.ostatnieOdswiezenie = t; this.odswiezPanel(); }
    requestAnimationFrame((x) => this.petla(x));
  }

  aktualizujWidok(dt, czas) {
    const opcje = {
      wybrany: this.wybrany, pokazCele: this.opcjeWidoku.pokazCele, pokazKierowcow: this.opcjeWidoku.pokazKierowcow, mapaRuchu: this.opcjeWidoku.mapaRuchu,
      pogoda: this.pogoda, zegar: this.zegar, czas, zdarzenia: this.silnik ? this.silnik.zdarzenia : null,
      zaznaczenie: this.zaznaczenie, podswietlonaDroga: this.podswietlonaDroga, pokazStrefy: this.zakladka === 'pogoda' || this.narzedzie === 'pogoda',
    };
    if (this.widok3d.aktywny && this.miasto) {
      this.widok3d.aktualizuj(dt, this.miasto);
      for (const p of this.miasto.pojazdy) p.aktualizujPozycje();
      const r = this.renderer;
      this.widok3d.rysuj(r.ctx, r.szer, r.wys, r.dpr, this.miasto, opcje);
    } else {
      this.renderer.rysuj(this.miasto, opcje);
    }
  }

  /* ===================== interfejs ===================== */
  aktualizujInterfejs() {
    const e = this.el, s = this.symulacja, st = s ? s.status : null;
    e.nazwaMiasta.textContent = this.miasto ? `${this.miasto.nazwa} · ${this.miasto.skrzyzowania.length} węzłów · ${(this.miasto.dlugoscSieci / 1000).toFixed(1)} km dróg` : 'Brak miasta';
    e.btnStart.disabled = !s || st === 'zakonczona';
    e.btnStart.textContent = st === 'trwa' ? '❚❚ Pauza' : st === 'pauza' ? '▶ Wznów' : '▶ Start';
    e.btnStart.classList.toggle('glowny', st !== 'trwa');
    e.btnStart.classList.toggle('pulsuje', st === 'przygotowana');
    e.btnZapisz.disabled = e.btnEksport.disabled = e.btn3D.disabled = !this.miasto;
    e.btnZakoncz.disabled = !s || st === 'zakonczona';
    const nazwy = { przygotowana: 'Gotowa', trwa: 'Trwa', pauza: 'Pauza', zakonczona: 'Zakończona' };
    e.statusSym.textContent = st ? nazwy[st] : '—';
    e.statusSym.className = 'znacznik ' + (st || '');
    e.pauzaNakladka.hidden = st !== 'pauza';
    for (const b of e.predkosci.children) {
      b.disabled = !s || st === 'zakonczona';
      b.classList.toggle('aktywny', !!s && +b.dataset.predkosc === s.predkoscCzasu);
    }
    for (const b of e.typyPojazdow.querySelectorAll('.dodaj')) b.disabled = !this.silnik || st === 'zakonczona';
  }

  zbudujPrzyciskiPredkosci() {
    for (const x of KONFIG.predkosciCzasu) {
      const b = document.createElement('button');
      b.type = 'button'; b.dataset.predkosc = x; b.textContent = (x < 1 ? '½' : x) + '×'; b.title = `Prędkość czasu ×${x}`;
      b.addEventListener('click', () => this.ustawPredkosc(x));
      this.el.predkosci.appendChild(b);
    }
  }

  zbudujTypyPojazdow() {
    const kont = this.el.typyPojazdow;
    for (const [klucz, t] of Object.entries(KONFIG.typyPojazdow)) {
      if (t.sluzby) continue;
      const div = document.createElement('div');
      div.className = 'typ'; div.dataset.typ = klucz;
      div.title = `${t.nazwa}: maks. ${Math.round(t.predkoscMaks * 3.6)} km/h, długość ${t.dlugosc} m`;
      const c = document.createElement('canvas'); c.width = 160; c.height = 68;
      const ctx = c.getContext('2d');
      const skala = Math.min(120 / t.dlugosc, 26);
      ctx.translate(80, 34); ctx.scale(skala, skala);
      Renderer.rysujKsztaltPojazdu(ctx, klucz, t.kolory[0], t.dlugosc, t.szerokosc, {}, true);
      const nazwa = document.createElement('div'); nazwa.className = 'nazwa'; nazwa.textContent = t.nazwa;
      const dodaj = document.createElement('button'); dodaj.className = 'dodaj'; dodaj.type = 'button'; dodaj.textContent = '+'; dodaj.title = `Dodaj pojazd: ${t.nazwa}`;
      dodaj.addEventListener('click', (ev) => { ev.stopPropagation(); this.dodajPojazdRecznie(klucz); });
      div.append(c, nazwa, dodaj);
      div.addEventListener('click', () => {
        if (this.aktywneTypy.has(klucz)) this.aktywneTypy.delete(klucz); else this.aktywneTypy.add(klucz);
        this.odswiezTypy();
      });
      kont.appendChild(div);
    }
    this.odswiezTypy();
  }
  odswiezTypy() { for (const d of this.el.typyPojazdow.children) d.classList.toggle('wylaczony', !this.aktywneTypy.has(d.dataset.typ)); }

  dodajPojazdRecznie(typ) {
    if (!this.silnik || this.symulacja.status === 'zakonczona') return;
    const p = this.generatorPojazdow.dodajPojazd(this.silnik, typ);
    if (p) {
      this.historia.dodaj('POJAZD', `Dodano ręcznie: ${KONFIG.typyPojazdow[typ].nazwa} #${p.id} (${p.nazwaKierowcy.toLowerCase()}) → skrzyżowanie #${p.cel}`, this.symulacja.aktualnyCzas);
      this.wybierzPojazd(p);
    } else this.powiadom('Brak wolnego miejsca na drogach – spróbuj ponownie.', 'blad');
  }

  zbudujPogode() {
    const typy = Object.entries(KONFIG.pogoda);
    const mk = (kont, fn) => {
      for (const [k, p] of typy) {
        const b = document.createElement('button'); b.type = 'button'; b.dataset.typ = k;
        b.innerHTML = `<span>${p.ikona}</span>${p.nazwa}`;
        b.addEventListener('click', () => fn(k));
        kont.appendChild(b);
      }
    };
    mk(this.$('pogodaGlobalna'), (k) => {
      if (!this.pogoda) return;
      this.pogoda.ustawGlobalna(k);
      this.historia.dodaj('POGODA', `Pogoda na całej mapie: ${KONFIG.pogoda[k].nazwa}`, this.symulacja.aktualnyCzas);
      this.odswiezPogode();
    });
    mk(this.$('pogodaStrefy'), (k) => { this.typStrefy = k; this.odswiezPogode(); if (this.narzedzie === 'pogoda') this.ustawNarzedzie('pogoda'); });
    const T = this.el.tabelaPogody;
    T.innerHTML = '<tr><th>Pogoda</th><th>Prędkość</th><th>Hamowanie</th><th>Widoczność</th><th>Ryzyko</th></tr>' +
      typy.map(([k, p]) => `<tr data-typ="${k}"><td>${p.ikona} ${p.nazwa}</td><td>${Math.round(p.predkosc * 100)}%</td><td>${Math.round(p.hamowanie * 100)}%</td><td>${Math.round(p.widocznosc * 100)}%</td><td>×${p.ryzyko}</td></tr>`).join('');
  }

  odswiezPogode() {
    if (!this.pogoda) return;
    for (const b of this.$('pogodaGlobalna').children) b.classList.toggle('aktywny', b.dataset.typ === this.pogoda.globalna);
    for (const b of this.$('pogodaStrefy').children) b.classList.toggle('aktywny', b.dataset.typ === this.typStrefy);
    for (const r of this.el.tabelaPogody.querySelectorAll('tr[data-typ]')) r.classList.toggle('aktywny', r.dataset.typ === this.pogoda.globalna);
    const ul = this.el.listaStref;
    ul.innerHTML = '';
    if (!this.pogoda.strefy.length) ul.innerHTML = '<li class="pusto">Brak stref – pogoda jest taka sama na całej mapie.</li>';
    for (const s of this.pogoda.strefy) {
      const li = document.createElement('li'); li.className = 'element';
      li.innerHTML = `<span style="font-size:20px">${KONFIG.pogoda[s.typ].ikona}</span><div class="info"><strong>${KONFIG.pogoda[s.typ].nazwa}</strong><small>${Math.round(s.w)} × ${Math.round(s.h)} m</small></div>`;
      const pok = document.createElement('button'); pok.textContent = '🔍'; pok.title = 'Pokaż na mapie';
      pok.addEventListener('click', () => this.pokazObszar(s.x + s.w / 2, s.y + s.h / 2, Math.max(s.w, s.h)));
      const us = document.createElement('button'); us.textContent = '✕'; us.title = 'Usuń strefę';
      us.addEventListener('click', () => { this.pogoda.usunStrefe(s.id); this.odswiezPogode(); });
      li.append(pok, us); ul.appendChild(li);
    }
    this.$('btnUsunStrefy').hidden = !this.pogoda.strefy.length;
    const ik = KONFIG.pogoda[this.pogoda.globalna].ikona;
    this.el.ikonaPogody.textContent = ik + (this.pogoda.strefy.length ? '⁺' : '');
    this.el.ikonaPogody.title = `Pogoda: ${KONFIG.pogoda[this.pogoda.globalna].nazwa}` + (this.pogoda.strefy.length ? ` (+${this.pogoda.strefy.length} stref)` : '');
  }

  zbudujLegendeDrog() {
    const ul = this.el.legendaDrog;
    ul.innerHTML = Object.values(KONFIG.typyDrog).map(t => `<li><i style="background:${t.kolor}"></i>${t.nazwa} – ${Math.round(t.predkoscMaks * 3.6)} km/h, ${t.pasyNaKierunek} ${t.pasyNaKierunek > 1 ? 'pasy' : 'pas'} w każdą stronę</li>`).join('') +
      '<li>🔁 Ronda (z sygnalizacją i bez), 🚦 sygnalizacja, ▽ pierwszeństwo przejazdu (ustąp)</li>';
  }

  pokazObszar(x, y, rozm = 80) {
    if (this.widok3d.aktywny) this.wyjdz3D();
    const k = this.renderer.kamera;
    k.x = x; k.y = y;
    k.zoom = Narzedzia.ogranicz(Math.min(this.renderer.szer, this.renderer.wys) / (rozm * 1.6), 0.3, 6);
  }

  wybierzPojazd(p) {
    this.wybrany = p;
    if (p) this.wybranyWypadek = null;
    if (!p) this.sledz = false;
    this.odswiezKarte();
  }
  wybierzWypadek(w) {
    this.wybranyWypadek = w; this.wybrany = null; this.sledz = false;
    this.odswiezKarte();
  }

  odswiezKarte() {
    const e = this.el, Z = Narzedzia;
    const p = this.wybrany, w = this.wybranyWypadek;
    if (!p && !w) { e.kartaInfo.hidden = true; return; }
    e.kartaInfo.hidden = false;
    const wiersze = [];
    const akcje = [];
    if (p && !p.usuniety) {
      const t = KONFIG.typyPojazdow[p.typPojazdu];
      const d = this.miasto.pobierzDroge(p.idDrogi);
      e.kartaTytul.textContent = `${t.nazwa} #${p.id}`;
      const k = p.parKierowcy;
      wiersze.push(['Kierowca', `<span style="color:${k.kolor === '#ffffff' ? '#1e5bd6' : k.kolor}">●</span> ${k.nazwa}`]);
      if (!p.uprzywilejowany) wiersze.push(['', `<small>${k.opis}</small>`]);
      if (p.pijany) wiersze.push(['Uwaga', '<span class="uwaga">kierowca pod wpływem alkoholu</span>']);
      wiersze.push(['Stan', this.silnik.stanPojazdu(p)]);
      wiersze.push(['Prędkość', `${Z.kmh(p.predkosc).toFixed(0)} km/h`]);
      if (d) wiersze.push(['Droga', `#${d.id} ${d.nazwaTypu} (${Math.round(d.predkoscMaksymalna * 3.6)}${d.limitBudowy ? ' → 30 budowa' : ''} km/h)`]);
      wiersze.push(['Pogoda', `${KONFIG.pogoda[p.pogoda].ikona} ${KONFIG.pogoda[p.pogoda].nazwa}`]);
      if (p.misja && p.misja.wypadek) wiersze.push(['Misja', `wypadek #${p.misja.wypadek.id} – ${{ dojazd: 'dojazd na sygnale', na_miejscu: 'na miejscu', powrot: 'powrót do bazy' }[p.misja.etap]}`]);
      else if (!p.rozbity) {
        const cel = this.miasto.pobierzSkrzyzowanie(p.cel);
        wiersze.push(['Cel podróży', `${cel && cel.sterowanie === 'brzeg' ? 'wyjazd z miasta' : 'skrzyżowanie'} #${p.cel}`]);
        wiersze.push(['Pozostało węzłów', Math.max(0, p.trasa.length - 2 - p.indeks)]);
      }
      wiersze.push(['Czas w podróży', Z.formatCzasu(p.czasPodrozy)]);
      wiersze.push(['Przejechano', `${(p.przebytaDroga / 1000).toFixed(2)} km`]);
      akcje.push(['🎯 ' + (this.sledz ? 'Nie śledź' : 'Śledź'), () => { this.sledz = !this.sledz; this.odswiezKarte(); }]);
      akcje.push(['👁 Widok 3D obok', () => this.wejdz3D(p.pozycjaX, p.pozycjaY)]);
      if (!p.stacjonarny && !p.uprzywilejowany) akcje.push(['💥 Kolizja', () => this.spowodujKolizje(p)]);
      if (p.rozbity && p.wypadekRef) akcje.push(['🚨 Wypadek', () => this.wybierzWypadek(p.wypadekRef)]);
    } else if (w) {
      const nazwyT = { najechanie: 'Najechanie na tył', zderzenie_boczne: 'Zderzenie boczne', poslizg: 'Poślizg / utrata panowania', kolizja_uzytkownika: 'Kolizja wywołana ręcznie' };
      e.kartaTytul.textContent = `🚨 Wypadek #${w.id}`;
      wiersze.push(['Rodzaj', nazwyT[w.typ] || w.typ]);
      wiersze.push(['Ciężkość', { lekka: 'lekka (stłuczka)', powazna: 'poważna', ciezka: '<span class="uwaga">ciężka</span>' }[w.ciezkosc]]);
      wiersze.push(['Uczestnicy', w.pojazdy.map(q => `${KONFIG.typyPojazdow[q.typPojazdu].nazwa} (${q.nazwaKierowcy.toLowerCase()})`).join(', ')]);
      wiersze.push(['Ranni', w.ranni]);
      wiersze.push(['Pogoda', `${KONFIG.pogoda[w.pogoda].ikona} ${KONFIG.pogoda[w.pogoda].nazwa}`]);
      wiersze.push(['Miejsce', w.wezel ? `skrzyżowanie #${w.wezel.id} (zablokowane${w.wezel.policjant ? ', kieruje policjant' : ''})` : `droga #${w.droga.id} – ${w.zabezpieczony ? 'ruch wahadłowy/objazd' : 'pas zablokowany'}`]);
      const stan = { zgloszony: 'zgłoszenie przyjęte', dojazd: 'służby w drodze', akcja: `akcja ratunkowa (${Math.round((w.czasAkcji / w.czasWymagany) * 100)}%)`, zakonczony: 'zakończony' }[w.stan];
      wiersze.push(['Status', stan]);
      const nazwyJ = { policja: '🚓 policja', karetka: '🚑 karetka', straz: '🚒 straż' };
      wiersze.push(['Służby', w.wymagane.map(t => { const u = w.jednostki.find(x => x.typPojazdu === t); return `${nazwyJ[t]}: ${!u ? 'wysyłanie' : u.misja.etap === 'na_miejscu' ? 'na miejscu' : 'w drodze'}`; }).join('<br>')]);
      wiersze.push(['Czas od zdarzenia', Z.formatCzasu(w.czas)]);
      akcje.push(['🔍 Pokaż', () => this.pokazObszar(w.x, w.y, 60)]);
      akcje.push(['👁 Widok 3D', () => this.wejdz3D(w.x, w.y)]);
    }
    e.kartaTresc.innerHTML = wiersze.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
    e.kartaAkcje.innerHTML = '';
    for (const [t, fn] of akcje) { const b = document.createElement('button'); b.className = 'przycisk'; b.textContent = t; b.addEventListener('click', fn); e.kartaAkcje.appendChild(b); }
  }

  spowodujKolizje(p) {
    if (!this.silnik || !p || p.stacjonarny || p.uprzywilejowany) { this.powiadom('Wybierz jadący pojazd.', 'blad'); return; }
    const w = this.silnik.zdarzenia.wywolajWypadek(p, null, true);
    if (w) this.wybierzWypadek(w);
  }

  odswiezPanel(wymus = false) {
    const e = this.el, Z = Narzedzia;
    if (!this.silnik) { e.statystyki.innerHTML = '<dt>Brak miasta</dt><dd>—</dd>'; return; }
    const z = this.zegar;
    e.godzina.textContent = Z.formatGodziny(z.sekunda);
    e.poraDnia.textContent = `Dzień ${z.dzien} · ${z.opisPory}`;
    if (document.activeElement !== this.$('gGodzina')) { this.$('gGodzina').value = Math.floor(z.godzina * 4) / 4; this.$('oGodzina').textContent = Z.formatGodziny(z.sekunda); }
    if (this.pogoda.wersja !== this._wersjaPogody) { this._wersjaPogody = this.pogoda.wersja; this.odswiezPogode(); }
    const s = this.silnik.podsumowanie();
    const akt = this.silnik.zdarzenia.aktywne;
    e.licznikZdarzen.hidden = !akt.length; e.licznikZdarzen.textContent = akt.length;

    // powiadomienia o nowych wypadkach
    if (this.historia.wersja !== this.ostatnieZdarzenie) {
      const nowe = this.historia.zdarzenia.filter(x => x.idZdarzenia > this.ostatnieZdarzenie && x.typZdarzenia === 'WYPADEK');
      this.ostatnieZdarzenie = this.historia.zdarzenia.length ? this.historia.zdarzenia[this.historia.zdarzenia.length - 1].idZdarzenia : 0;
      for (const n of nowe.slice(-2)) this.powiadom('🚨 ' + n.opis, 'alarm');
    }

    if (this.zakladka === 'ruch' || wymus) {
      const wiersze = [
        ['Pojazdy na drogach', `${s.liczba} / cel ${s.cel}`],
        ['Służby w akcji', s.sluzby],
        ['Średnia prędkość', `${Z.kmh(s.sredniaPredkosc).toFixed(1)} km/h`],
        ['Stojące (korki)', `${s.stoi} (${s.liczba ? Math.round((s.stoi / s.liczba) * 100) : 0}%)`],
        ['Dotarło do celu', s.dotarlo],
        ['Średni czas podróży', s.dotarlo ? Z.formatCzasu(s.sredniCzasPodrozy) : '—'],
        ['Piesi', s.piesi],
        ['Wypadki (aktywne)', `${s.wypadki} (${s.aktywneWypadki})`],
        ['Remonty', s.remonty],
        ['Czas symulacji', Z.formatCzasu(this.symulacja.aktualnyCzas)],
      ];
      e.statystyki.innerHTML = wiersze.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
      this.rysujWykresDoby(s);
      const typy = [...Object.entries(KONFIG.typyKierowcow), ['pijany', KONFIG.kierowcaPijany]];
      e.listaKierowcow.innerHTML = typy.map(([k, t]) => `<li><i style="background:${t.kolor}"></i><span>${t.nazwa}<small>${t.opis}</small></span><b>${s.kierowcy[k] || 0}</b></li>`).join('');
    }
    if (this.zakladka === 'zdarzenia' || wymus) this.odswiezZdarzenia();
    if (this.wybrany || this.wybranyWypadek) this.odswiezKarte();
    this.odswiezLegende();
  }

  odswiezZdarzenia() {
    const e = this.el, Z = Narzedzia, zd = this.silnik.zdarzenia, m = this.miasto;
    const wyp = [...zd.wypadki, ...zd.zakonczone.slice(0, 4)];
    e.listaWypadkow.innerHTML = wyp.length ? '' : '<li class="pusto">Brak wypadków.</li>';
    for (const w of wyp) {
      const li = document.createElement('li'); li.className = 'element' + (w.ciezkosc === 'ciezka' ? ' wypadek-ciezka' : '');
      const stan = w.stan === 'zakonczony' ? '✔ usunięty' : w.stan === 'akcja' ? '🚑 akcja służb' : w.stan === 'dojazd' ? '🚨 służby w drodze' : '📞 zgłoszony';
      li.innerHTML = `<div class="info"><strong>#${w.id} · ${w.ciezkosc}</strong><small>${stan} · ${Z.formatCzasu(w.czas)}<br>${Z.zabezpieczHtml(w.opis)}</small></div>`;
      if (w.stan !== 'zakonczony') { const b = document.createElement('button'); b.textContent = '🔍'; b.addEventListener('click', () => { this.wybierzWypadek(w); this.pokazObszar(w.x, w.y, 60); }); li.appendChild(b); }
      e.listaWypadkow.appendChild(li);
    }
    e.listaRemontow.innerHTML = m.remonty.length ? '' : '<li class="pusto">Brak remontów.</li>';
    for (const r of m.remonty) {
      const d = m.pobierzDroge(r.idDrogi);
      const li = document.createElement('li'); li.className = 'element';
      li.innerHTML = `<span>🚧</span><div class="info"><strong>${r.typ === 'zamkniecie' ? 'Zamknięcie' : 'Zwężenie'} · droga #${d.id}</strong><small>${d.nazwaTypu} · ${r.pozostalo === Infinity ? 'do odwołania' : 'jeszcze ' + Z.formatCzasu(r.pozostalo)}${r.losowy ? ' · losowy' : ''}</small></div>`;
      const pok = document.createElement('button'); pok.textContent = '🔍';
      const A = m.pobierzSkrzyzowanie(d.idSkrzyzowaniaA), B = m.pobierzSkrzyzowanie(d.idSkrzyzowaniaB);
      pok.addEventListener('click', () => this.pokazObszar((A.pozycjaX + B.pozycjaX) / 2, (A.pozycjaY + B.pozycjaY) / 2, d.dlugosc));
      const us = document.createElement('button'); us.textContent = '✕'; us.title = 'Zakończ remont';
      us.addEventListener('click', () => { zd.usunRemont(r); this.odswiezZdarzenia(); });
      li.append(pok, us); e.listaRemontow.appendChild(li);
    }
    e.listaBudow.innerHTML = m.budowy.length ? '' : '<li class="pusto">Brak budów.</li>';
    for (const b of m.budowy) {
      const li = document.createElement('li'); li.className = 'element';
      li.innerHTML = `<span>🏗️</span><div class="info"><strong>Budowa #${b.id} · ${b.pietra} pięter</strong><small>${Math.round(b.postep * 100)}%${b.__dostawaAkt && b.__dostawaAkt.wstawiona ? ' · trwa dostawa (blokada pasa)' : ''}</small><div class="pasek-postepu"><i style="width:${Math.round(b.postep * 100)}%"></i></div></div>`;
      const pok = document.createElement('button'); pok.textContent = '🔍'; pok.addEventListener('click', () => this.pokazObszar(b.x + b.w / 2, b.y + b.h / 2, Math.max(b.w, b.h) * 1.4));
      li.appendChild(pok); e.listaBudow.appendChild(li);
    }
    if (this.historia.wersja !== this.wersjaDziennika) {
      this.wersjaDziennika = this.historia.wersja;
      const ost = this.historia.zdarzenia.slice(-60).reverse();
      e.dziennik.innerHTML = ost.map(z => `<li class="${z.typZdarzenia}${z.dane && z.dane.x != null ? ' klik' : ''}" data-x="${z.dane && z.dane.x != null ? z.dane.x : ''}" data-y="${z.dane && z.dane.y != null ? z.dane.y : ''}"><time>${Z.formatCzasu(z.czasWystapienia)}</time><span>${Z.zabezpieczHtml(z.opis)}</span></li>`).join('');
    }
  }

  odswiezLegende() {
    const L = this.el.legenda;
    let html;
    if (this.opcjeWidoku.pokazKierowcow) html = [...Object.values(KONFIG.typyKierowcow), KONFIG.kierowcaPijany].map(k => `<span><i style="background:${k.kolor}"></i>${k.nazwa}</span>`).join('');
    else if (this.opcjeWidoku.mapaRuchu) html = '<span><i style="background:#2ecc71"></i>płynnie</span><span><i style="background:#f1c40f"></i>gęsto</span><span><i style="background:#e74c3c"></i>korek</span>';
    else html = '<span>🚑🚓🚒 służby</span><span>⚠️ wypadek</span><span>🚧 remont</span><span>🏗️ budowa</span>';
    if (L._html !== html) { L.innerHTML = html; L._html = html; }
  }

  rysujWykresDoby(s) {
    const c = this.el.wykresDoby, ctx = c.getContext('2d'), W = c.width, H = c.height;
    ctx.clearRect(0, 0, W, H);
    const P = KONFIG.doba.profil, maks = this.generatorPojazdow.maksymalnaLiczbaPojazdow * (this.ustawienia.natezenie || 1);
    const bw = W / 24, hNow = this.zegar.godzina;
    for (let h = 0; h < 24; h++) {
      const v = P[h], bh = v * (H - 28);
      const szczyt = v >= 0.85;
      ctx.fillStyle = Math.floor(hNow) === h ? '#5b3fa0' : szczyt ? '#f29d6b' : '#c9bdf0';
      ctx.fillRect(h * bw + 2, H - 18 - bh, bw - 4, bh);
    }
    ctx.fillStyle = '#6d6688'; ctx.font = '18px system-ui, sans-serif'; ctx.textAlign = 'center';
    for (const h of [0, 6, 12, 18]) ctx.fillText(h + ':00', h * bw + bw / 2, H - 2);
    const x = (hNow / 24) * W;
    ctx.strokeStyle = '#d9445a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H - 18); ctx.stroke();
    ctx.fillStyle = '#2a2440'; ctx.textAlign = x > W * 0.7 ? 'right' : 'left'; ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText(`${s.liczba} poj. (cel ${s.cel} z maks. ${Math.round(maks)})`, x + (x > W * 0.7 ? -8 : 8), 22);
  }

  powiadom(tekst, typ = '') {
    const d = document.createElement('div');
    d.className = 'powiadomienie ' + typ; d.textContent = tekst;
    this.el.powiadomienia.appendChild(d);
    setTimeout(() => d.remove(), typ === 'blad' || typ === 'alarm' ? 5000 : 3200);
    while (this.el.powiadomienia.children.length > 4) this.el.powiadomienia.firstChild.remove();
  }

  /* ===================== zdarzenia DOM ===================== */
  podepnijZdarzenia() {
    const e = this.el, $ = this.$;
    e.btnStart.addEventListener('click', () => this.przelaczStart());
    e.btnZapisz.addEventListener('click', () => this.zapiszMiasto());
    e.btnEksport.addEventListener('click', () => this.eksportujMiasto());
    e.btnMenu.addEventListener('click', () => this.otworzMenuZSymulacji());
    e.btnZakoncz.addEventListener('click', () => this.zakonczSymulacje());
    e.btn3D.addEventListener('click', () => {
      if (this.widok3d.aktywny) this.wyjdz3D();
      else { const k = this.renderer.kamera; this.wejdz3D(k.x, k.y); }
    });
    $('btnZamknijInfo').addEventListener('click', () => { this.wybierzPojazd(null); this.wybranyWypadek = null; this.odswiezKarte(); });
    $('btnPrzybliz').addEventListener('click', () => this.renderer.przybliz(1.3));
    $('btnOddal').addEventListener('click', () => this.renderer.przybliz(1 / 1.3));
    $('btnDopasuj').addEventListener('click', () => this.renderer.dopasuj());
    for (const b of $('narzedzia').querySelectorAll('[data-narzedzie]')) b.addEventListener('click', () => this.ustawNarzedzie(b.dataset.narzedzie));
    for (const b of document.querySelectorAll('[data-wlacz-narzedzie]')) b.addEventListener('click', () => this.ustawNarzedzie(b.dataset.wlaczNarzedzie));
    $('btnZaznaczStrefe').addEventListener('click', () => this.ustawNarzedzie('pogoda'));
    $('btnUsunStrefy').addEventListener('click', () => { this.pogoda.wyczysc(); this.odswiezPogode(); });
    for (const b of $('trybRemontu').children) b.addEventListener('click', () => {
      this.trybRemontu = b.dataset.tryb;
      for (const x of $('trybRemontu').children) x.classList.toggle('aktywny', x === b);
      this.ustawNarzedzie('remont');
    });

    // zakładki
    for (const b of document.querySelectorAll('.zakladki button')) b.addEventListener('click', () => {
      this.zakladka = b.dataset.zakladka;
      for (const x of document.querySelectorAll('.zakladki button')) x.classList.toggle('aktywna', x === b);
      for (const t of document.querySelectorAll('.tresc-zakladki')) t.hidden = t.dataset.tresc !== this.zakladka;
      if (this.silnik) this.odswiezPanel(true);
    });

    // suwaki ustawień
    const suwak = (id, out, fmt, fn) => {
      const inp = $(id), o = $(out);
      inp.addEventListener('input', () => { o.textContent = fmt(+inp.value); fn(+inp.value); });
    };
    suwak('gMaksPoj', 'oMaksPoj', v => v, v => { if (this.generatorPojazdow) this.generatorPojazdow.maksymalnaLiczbaPojazdow = v; });
    suwak('gPrawd', 'oPrawd', v => v + '%', v => { if (this.generatorPojazdow) this.generatorPojazdow.prawdopodobienstwoGenerowania = v / 100; });
    suwak('gRyzyko', 'oRyzyko', v => '×' + v, v => { this.ustawienia.ryzyko = v; });
    suwak('gNatezenie', 'oNatezenie', v => '×' + v.toFixed(1), v => { this.ustawienia.natezenie = v; });
    suwak('gPiesi', 'oPiesi', v => '×' + v.toFixed(1), v => { this.ustawienia.piesi = v; });
    suwak('gPijani', 'oPijani', v => '×' + v, v => { this.ustawienia.pijani = v; });
    suwak('gGodzina', 'oGodzina', v => Narzedzia.formatGodziny(v * 3600), v => { if (this.zegar) this.zegar.ustawGodzine(v); });
    $('gGodzina').addEventListener('change', () => { if (this.historia) this.historia.dodaj('DOBA', `Ustawiono godzinę ${Narzedzia.formatGodziny(this.zegar.sekunda)}`, this.symulacja.aktualnyCzas); });
    $('gTempo').addEventListener('change', () => { if (this.zegar) this.zegar.tempo = +$('gTempo').value; });
    $('gLosoweRemonty').addEventListener('change', () => { this.ustawienia.losoweRemonty = $('gLosoweRemonty').checked; });
    $('gCele').addEventListener('change', () => { this.opcjeWidoku.pokazCele = $('gCele').checked; });
    $('gKierowcy').addEventListener('change', () => { this.opcjeWidoku.pokazKierowcow = $('gKierowcy').checked; });
    $('gMapaRuchu').addEventListener('change', () => { this.opcjeWidoku.mapaRuchu = $('gMapaRuchu').checked; });
    e.dziennik.addEventListener('click', (ev) => {
      const li = ev.target.closest('li.klik');
      if (li && li.dataset.x) this.pokazObszar(+li.dataset.x, +li.dataset.y, 60);
    });

    // menu
    $('mGeneruj').addEventListener('click', () => this.wyswietlMenuGlowne('nowe'));
    $('mZapisane').addEventListener('click', () => this.wyswietlMenuGlowne('zapisane'));
    $('mImport').addEventListener('click', () => e.plikImport.click());
    e.mKontynuuj.addEventListener('click', () => this.ukryjMenu());
    e.mRestart.addEventListener('click', () => this.restartBiezacegoMiasta());
    e.btnZamknijMenu.addEventListener('click', () => this.ukryjMenu());
    for (const b of e.menu.querySelectorAll('[data-wstecz]')) b.addEventListener('click', () => this.wyswietlMenuGlowne('glowne'));
    e.formMiasto.addEventListener('submit', (ev) => {
      ev.preventDefault();
      try { this.generujMiasto(); } catch (err) { console.error(err); this.powiadom('Błąd generowania: ' + err.message, 'blad'); }
    });
    for (const o of e.formMiasto.querySelectorAll('output[data-dla]')) {
      const inp = $(o.dataset.dla);
      const odswiez = () => { o.textContent = inp.value + (o.dataset.format || ''); };
      inp.addEventListener('input', odswiez); odswiez();
    }
    for (const b of $('fRozmiar').children) b.addEventListener('click', () => {
      for (const x of $('fRozmiar').children) x.classList.toggle('aktywny', x === b);
      $('fKolumny').value = b.dataset.k; $('fWiersze').value = b.dataset.w;
      $('fKolumny').dispatchEvent(new Event('input')); $('fWiersze').dispatchEvent(new Event('input'));
      const maks = { 6: 90, 10: 200, 16: 400, 22: 600 }[b.dataset.k] || 200;
      $('fMaksPoj').value = maks; $('fMaksPoj').dispatchEvent(new Event('input'));
    });
    $('btnLosujZiarno').addEventListener('click', () => { $('fZiarno').value = Math.floor(Math.random() * 1e9); });
    e.plikImport.addEventListener('change', async () => {
      const plik = e.plikImport.files[0];
      e.plikImport.value = '';
      if (!plik) return;
      try { this.zaladujZDanych(await this.magazyn.importujZPliku(plik)); } catch (err) { this.powiadom(err.message, 'blad'); }
    });

    this.podepnijMape();
    this.podepnijKlawiature();
  }

  podepnijMape() {
    const c = this.el.plotno, R = this.renderer;
    c.tabIndex = 0;
    let drag = null;
    const poz = (ev) => { const r = c.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; };
    c.addEventListener('pointerdown', (ev) => {
      const p = poz(ev);
      drag = { x: p.x, y: p.y, sx: p.x, sy: p.y, ruch: 0 };
      c.setPointerCapture(ev.pointerId);
      if (!this.widok3d.aktywny && this.narzedzie === 'pogoda' && this.miasto) {
        const w = R.ekranNaSwiat(p.x, p.y);
        this.zaznaczenie = { x0: w.x, y0: w.y, x1: w.x, y1: w.y };
      }
    });
    c.addEventListener('pointermove', (ev) => {
      const p = poz(ev);
      if (!drag) {
        if (this.narzedzie === 'remont' && this.miasto && !this.widok3d.aktywny) this.podswietlonaDroga = R.znajdzDroge(p.x, p.y);
        return;
      }
      const dx = p.x - drag.x, dy = p.y - drag.y;
      drag.ruch += Math.abs(dx) + Math.abs(dy);
      drag.x = p.x; drag.y = p.y;
      if (this.widok3d.aktywny) { this.widok3d.obroc(dx, dy); return; }
      if (this.zaznaczenie) { const w = R.ekranNaSwiat(p.x, p.y); this.zaznaczenie.x1 = w.x; this.zaznaczenie.y1 = w.y; return; }
      if (drag.ruch > 4) { c.classList.add('przeciaganie'); R.przesun(dx, dy); this.sledz = false; }
    });
    c.addEventListener('pointerup', (ev) => {
      const p = poz(ev);
      if (this.zaznaczenie) {
        const z = this.zaznaczenie; this.zaznaczenie = null;
        const s = this.pogoda && this.pogoda.dodajStrefe(this.typStrefy, z.x0, z.y0, z.x1, z.y1);
        if (s) {
          this.historia.dodaj('POGODA', `Strefa pogody: ${KONFIG.pogoda[s.typ].nazwa} (${Math.round(s.w)}×${Math.round(s.h)} m)`, this.symulacja.aktualnyCzas, { x: s.x + s.w / 2, y: s.y + s.h / 2 });
          this.powiadom(`${KONFIG.pogoda[s.typ].ikona} Dodano strefę: ${KONFIG.pogoda[s.typ].nazwa}`, 'sukces');
          this.odswiezPogode();
        } else this.powiadom('Zaznacz większy obszar (przeciągnij myszą).', 'blad');
      } else if (drag && drag.ruch <= 4 && !this.widok3d.aktywny) this.klikNaMapie(p.x, p.y);
      drag = null;
      c.classList.remove('przeciaganie');
    });
    c.addEventListener('wheel', (ev) => {
      ev.preventDefault();
      if (this.widok3d.aktywny) {
        if (ev.deltaY > 0) { this._kolko += ev.deltaY; if (this._kolko > 150) this.wyjdz3D(); }
        else this._kolko = 0;
        return;
      }
      if (!this.miasto) return;
      const p = poz(ev);
      if (R.kamera.zoom >= R.zoomMaks * 0.98 && ev.deltaY < 0) {
        this._kolko += -ev.deltaY;
        this.el.podpowiedz.textContent = 'Przewijaj dalej, aby wejść do widoku 3D (perspektywa pieszego)…';
        if (this._kolko > 260) { const w = R.ekranNaSwiat(p.x, p.y); this.wejdz3D(w.x, w.y); }
        return;
      }
      this._kolko = 0;
      R.przybliz(Math.exp(-ev.deltaY * 0.0015), p.x, p.y);
    }, { passive: false });
  }

  klikNaMapie(sx, sy) {
    if (!this.miasto) return;
    const R = this.renderer, w = R.ekranNaSwiat(sx, sy);
    if (this.narzedzie === 'remont') {
      const d = R.znajdzDroge(sx, sy);
      if (!d) { this.powiadom('Kliknij bliżej środka drogi.', 'blad'); return; }
      const A = this.miasto.pobierzSkrzyzowanie(d.idSkrzyzowaniaA), B = this.miasto.pobierzSkrzyzowanie(d.idSkrzyzowaniaB);
      if (A.sterowanie === 'brzeg' || B.sterowanie === 'brzeg') { this.powiadom('Tej drogi (wjazdu do miasta) nie można remontować.', 'blad'); return; }
      const r = this.silnik.zdarzenia.przelaczRemont(d, this.trybRemontu);
      this.powiadom(r ? `🚧 ${r.typ === 'zamkniecie' ? 'Zamknięto' : 'Zwężono'} drogę #${d.id}` : `Zakończono remont drogi #${d.id}`, r ? '' : 'sukces');
      this.odswiezPanel(true);
      return;
    }
    if (this.narzedzie === 'pieszy') { this.wejdz3D(w.x, w.y); return; }
    const p = R.znajdzPojazd(sx, sy);
    if (this.narzedzie === 'kolizja') { if (p) this.spowodujKolizje(p); else this.powiadom('Kliknij pojazd.', 'blad'); return; }
    if (p) { this.wybierzPojazd(p); return; }
    const prog = Math.max(10, 30 / R.kamera.zoom);
    const wyp = this.silnik.zdarzenia.wypadki.find(x => Math.hypot(x.x - w.x, x.y - w.y) < prog || Math.hypot(x.x - w.x, x.y - 26 / R.kamera.zoom - w.y) < prog);
    if (wyp) { this.wybierzWypadek(wyp); return; }
    this.wybierzPojazd(null); this.wybranyWypadek = null; this.odswiezKarte();
  }

  podepnijKlawiature() {
    const norm = (k) => (k.length === 1 ? k.toLowerCase() : k);
    window.addEventListener('keydown', (ev) => {
      const tag = (ev.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      const e = this.el;
      if (ev.key === 'Escape') {
        if (!e.menu.hidden) { this.ukryjMenu(); return; }
        if (this.widok3d.aktywny) { this.wyjdz3D(); return; }
        if (this.narzedzie !== 'wybor') { this.ustawNarzedzie('wybor'); this.zaznaczenie = null; return; }
        this.wybierzPojazd(null); this.wybranyWypadek = null; this.odswiezKarte();
        return;
      }
      if (!e.menu.hidden) return;
      if (ev.code === 'Space') { ev.preventDefault(); this.przelaczStart(); return; }
      if (/^[1-5]$/.test(ev.key)) { this.ustawPredkosc(KONFIG.predkosciCzasu[+ev.key - 1]); return; }
      if (this.widok3d.aktywny) {
        const k = norm(ev.key);
        if (['w', 'a', 's', 'd', 'q', 'e', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Shift'].includes(k)) { ev.preventDefault(); this.widok3d.klawisze.add(k); }
        if (k === 'v') this.wyjdz3D();
        return;
      }
      if (ev.key === '+' || ev.key === '=') this.renderer.przybliz(1.3);
      else if (ev.key === '-') this.renderer.przybliz(1 / 1.3);
      else if (ev.key === 'f' || ev.key === 'F') this.renderer.dopasuj();
      else if ((ev.key === 'v' || ev.key === 'V') && this.miasto) { const k = this.renderer.kamera; this.wejdz3D(k.x, k.y); }
    });
    window.addEventListener('keyup', (ev) => { this.widok3d.klawisze.delete(norm(ev.key)); if (ev.key === 'Shift') this.widok3d.klawisze.delete('Shift'); });
    window.addEventListener('blur', () => this.widok3d.klawisze.clear());
  }
}

window.addEventListener('DOMContentLoaded', () => { window.aplikacja = new Aplikacja(); });
