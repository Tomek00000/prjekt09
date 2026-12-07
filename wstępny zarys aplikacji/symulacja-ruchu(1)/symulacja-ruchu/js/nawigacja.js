'use strict';
/** Wyznaczanie tras (Dijkstra, koszt = czas przejazdu + kary za wypadki i sterowanie). */
const Nawigacja = {
  koszt(miasto, droga, docelowe) {
    let k = droga.dlugosc / droga.predkoscMaksymalna;
    if (docelowe.maSygnalizacje) k += 5;
    else if (docelowe.czyRondo) k += 3;
    else if (docelowe.sterowanie === 'pierwszenstwo') k += 2;
    k += (miasto.karaDrogi.get(droga.id) || 0) + (miasto.karaWezlow.get(docelowe.id) || 0);
    return k;
  },

  /**
   * Zwraca listę id skrzyżowań [start, ..., cel] lub null.
   * opcje.zakazanySasiad – nie zawracaj od razu do tego skrzyżowania,
   * opcje.zakazanaKrawedz – 'a>b' – zakazany przejazd z a do b,
   * opcje.przezWezly – czy wolno przejeżdżać przez węzły "brzeg" (nie).
   */
  znajdzTrase(miasto, start, cel, opcje = {}) {
    if (start === cel) return [start];
    const { zakazanySasiad = null, zakazanaKrawedz = null } = opcje;
    const dist = new Map([[start, 0]]);
    const poprz = new Map();
    const kopiec = new KopiecMin();
    kopiec.dodaj(0, start);
    while (kopiec.rozmiar) {
      const [d, u] = kopiec.pobierz();
      if (d > dist.get(u)) continue;
      if (u === cel) break;
      const su = miasto.pobierzSkrzyzowanie(u);
      if (u !== start && su.sterowanie === 'brzeg') continue;   // przez wjazd do miasta się nie przejeżdża
      for (const { id: w, droga } of su.sasiedzi) {
        if (droga.zamknieta) continue;
        if (u === start && w === zakazanySasiad && su.stopien > 1) continue;
        if (zakazanaKrawedz && zakazanaKrawedz === u + '>' + w) continue;
        const nd = d + this.koszt(miasto, droga, miasto.pobierzSkrzyzowanie(w));
        if (nd < (dist.has(w) ? dist.get(w) : Infinity)) {
          dist.set(w, nd); poprz.set(w, u); kopiec.dodaj(nd, w);
        }
      }
    }
    if (!dist.has(cel)) return null;
    const sciezka = [cel];
    let x = cel;
    while (x !== start) { x = poprz.get(x); sciezka.push(x); }
    return sciezka.reverse();
  },

  /** Czy sieć (bez zamkniętych dróg) pozostaje spójna. */
  czySpojna(miasto, dodatkowoZamknieta = null) {
    const s = miasto.skrzyzowania;
    if (!s.length) return true;
    const odw = new Set([s[0].id]);
    const st = [s[0].id];
    while (st.length) {
      const u = st.pop();
      for (const { id: w, droga } of miasto.pobierzSkrzyzowanie(u).sasiedzi) {
        if (droga.zamknieta || droga === dodatkowoZamknieta || odw.has(w)) continue;
        odw.add(w); st.push(w);
      }
    }
    return odw.size === s.length;
  },
};
