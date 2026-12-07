'use strict';
/**
 * MagazynMiast – zapisywanie wygenerowanych miast:
 *  - w pamięci przeglądarki (localStorage),
 *  - do pliku JSON (eksport / import).
 */
class MagazynMiast {
  constructor() {
    this.prefiks = 'symulacja-ruchu:';
    this.kluczIndeksu = this.prefiks + 'indeks';
    this.dostepny = this._sprawdz();
  }

  _sprawdz() {
    try {
      const k = this.prefiks + 'test';
      localStorage.setItem(k, '1');
      localStorage.removeItem(k);
      return true;
    } catch (e) { return false; }
  }

  lista() {
    if (!this.dostepny) return [];
    try { return JSON.parse(localStorage.getItem(this.kluczIndeksu)) || []; }
    catch (e) { return []; }
  }

  zapisz(dane) {
    if (!this.dostepny) throw new Error('Pamięć przeglądarki jest niedostępna. Użyj eksportu do pliku JSON.');
    const id = dane.miasto.id;
    try {
      localStorage.setItem(this.prefiks + 'miasto:' + id, JSON.stringify(dane));
      const indeks = this.lista().filter(e => e.id !== id);
      const gm = dane.generatorMiasta || {};
      indeks.unshift({
        id, nazwa: dane.miasto.nazwa, zapisano: dane.zapisano,
        kolumny: gm.kolumny, wiersze: gm.wiersze,
        liczbaSkrzyzowan: dane.skrzyzowania.length, liczbaDrog: dane.drogi.length,
      });
      localStorage.setItem(this.kluczIndeksu, JSON.stringify(indeks));
    } catch (e) {
      throw new Error('Brak miejsca w pamięci przeglądarki. Usuń stare zapisy lub wyeksportuj miasto do pliku.');
    }
  }

  wczytaj(id) {
    const t = this.dostepny ? localStorage.getItem(this.prefiks + 'miasto:' + id) : null;
    if (!t) throw new Error('Nie znaleziono zapisanego miasta.');
    const d = JSON.parse(t);
    MagazynMiast.waliduj(d);
    return d;
  }

  usun(id) {
    if (!this.dostepny) return;
    localStorage.removeItem(this.prefiks + 'miasto:' + id);
    localStorage.setItem(this.kluczIndeksu, JSON.stringify(this.lista().filter(e => e.id !== id)));
  }

  eksportujDoPliku(dane) {
    const nazwa = (dane.miasto.nazwa || 'miasto').toLowerCase()
      .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'miasto';
    const blob = new Blob([JSON.stringify(dane)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `miasto-${nazwa}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  importujZPliku(plik) {
    return new Promise((ok, blad) => {
      const r = new FileReader();
      r.onload = () => {
        try {
          const d = JSON.parse(r.result);
          MagazynMiast.waliduj(d);
          ok(d);
        } catch (e) {
          blad(e instanceof SyntaxError ? new Error('Plik nie zawiera poprawnego JSON.') : e);
        }
      };
      r.onerror = () => blad(new Error('Nie udało się odczytać pliku.'));
      r.readAsText(plik);
    });
  }

  static waliduj(d) {
    if (!d || d.format !== KONFIG.formatZapisu) throw new Error('Nieprawidłowy format pliku miasta.');
    if (!d.miasto || !Array.isArray(d.skrzyzowania) || !Array.isArray(d.drogi) || !d.drogi.length)
      throw new Error('Plik nie zawiera kompletnych danych miasta.');
    const ids = new Set(d.skrzyzowania.map(s => s.id));
    for (const dr of d.drogi) {
      if (!ids.has(dr.idSkrzyzowaniaA) || !ids.has(dr.idSkrzyzowaniaB))
        throw new Error('Plik jest uszkodzony: droga odwołuje się do nieistniejącego skrzyżowania.');
    }
  }
}
