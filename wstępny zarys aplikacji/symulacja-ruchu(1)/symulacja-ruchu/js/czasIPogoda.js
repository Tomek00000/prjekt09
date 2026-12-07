'use strict';
/**
 * ZegarDobowy – 24-godzinny cykl dnia: natężenie ruchu (godziny szczytu), oświetlenie, kierunek podróży.
 * SystemPogody – pogoda globalna oraz strefy pogody na wybranych obszarach mapy.
 */
class ZegarDobowy {
  constructor(d = {}) {
    this.sekunda = (d.godzina ?? 7.5) * 3600;
    this.tempo = d.tempo ?? KONFIG.doba.tempo;
    this.dzien = d.dzien || 1;
  }
  aktualizuj(dt) {
    this.sekunda += dt * this.tempo;
    while (this.sekunda >= 86400) { this.sekunda -= 86400; this.dzien++; }
  }
  get godzina() { return this.sekunda / 3600; }
  ustawGodzine(h) { this.sekunda = Narzedzia.ogranicz(h, 0, 23.999) * 3600; }

  /** Względne natężenie ruchu 0..1 dla godziny (interpolacja profilu dobowego). */
  popyt(h = this.godzina) {
    const P = KONFIG.doba.profil;
    const a = Math.floor(h) % 24, b = (a + 1) % 24, f = h - Math.floor(h);
    return P[a] + (P[b] - P[a]) * f;
  }

  /** Poziom światła dziennego 0 (noc) .. 1 (dzień). */
  get swiatlo() {
    const h = this.godzina;
    if (h < 5.5 || h > 20.5) return 0;
    if (h < 7.5) return (h - 5.5) / 2;
    if (h > 18.5) return (20.5 - h) / 2;
    return 1;
  }
  get noc() { return this.swiatlo < 0.4; }
  /** Kierunek dominujących podróży: rano do centrum (praca), po południu do domu. */
  get kierunek() {
    const h = this.godzina;
    if (h >= 5.5 && h < 10) return 'do_centrum';
    if (h >= 14.5 && h < 19.5) return 'z_centrum';
    return 'mieszany';
  }
  get opisPory() {
    const h = this.godzina, p = this.popyt();
    if (p >= 0.85) return h < 12 ? 'Poranny szczyt' : 'Popołudniowy szczyt';
    if (h < 5 || h >= 22) return 'Noc';
    if (h < 7) return 'Świt';
    if (h >= 19.5) return 'Wieczór';
    return 'Dzień';
  }
  eksportuj() { return { godzina: Narzedzia.zaokraglij(this.godzina, 1000), tempo: this.tempo, dzien: this.dzien }; }
}

class SystemPogody {
  constructor(d = {}) {
    this.globalna = d.globalna || 'slonecznie';
    this.strefy = (d.strefy || []).map(s => Object.assign({}, s));
    this._nastId = this.strefy.reduce((m, s) => Math.max(m, s.id), 0) + 1;
    this.wersja = 1;
    this.czasAnimacji = 0;
  }
  wPunkcie(x, y) {
    for (let i = this.strefy.length - 1; i >= 0; i--) {
      const s = this.strefy[i];
      if (x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h) return s.typ;
    }
    return this.globalna;
  }
  efekt(typ) { return KONFIG.pogoda[typ] || KONFIG.pogoda.slonecznie; }
  ustawGlobalna(typ) { if (KONFIG.pogoda[typ]) { this.globalna = typ; this.wersja++; } }
  dodajStrefe(typ, x0, y0, x1, y1) {
    const s = { id: this._nastId++, typ, x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) };
    if (s.w < 10 || s.h < 10) return null;
    this.strefy.push(s);
    this.wersja++;
    return s;
  }
  usunStrefe(id) { this.strefy = this.strefy.filter(s => s.id !== id); this.wersja++; }
  wyczysc() { this.strefy = []; this.wersja++; }
  /** Wszystkie obszary do narysowania: najpierw cała mapa, potem strefy. */
  obszary(miasto) {
    return [{ id: 0, typ: this.globalna, x: 0, y: 0, w: miasto.szerokosc, h: miasto.wysokosc, cala: true }, ...this.strefy];
  }
  eksportuj() { return { globalna: this.globalna, strefy: this.strefy.map(s => Object.assign({}, s)) }; }
}
