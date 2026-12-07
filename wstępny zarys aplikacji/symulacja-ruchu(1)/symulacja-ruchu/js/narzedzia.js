'use strict';
/** Funkcje pomocnicze: losowość z ziarnem, kopiec, ścieżki, indeks przestrzenny, kolory. */

function utworzRng(ziarno) {
  let a = ziarno >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const Narzedzia = {
  zakres(rng, a, b) { return a + (b - a) * rng(); },
  calkowita(rng, a, b) { return Math.floor(a + (b - a + 1) * rng()); },
  wybierz(rng, tab) { return tab[Math.floor(rng() * tab.length)]; },
  wybierzWazone(rng, pozycje, waga) {
    let suma = 0;
    for (const p of pozycje) suma += waga(p);
    if (suma <= 0) return pozycje.length ? pozycje[Math.floor(rng() * pozycje.length)] : null;
    let x = rng() * suma;
    for (const p of pozycje) { x -= waga(p); if (x <= 0) return p; }
    return pozycje[pozycje.length - 1];
  },
  tasuj(rng, tab) {
    for (let i = tab.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [tab[i], tab[j]] = [tab[j], tab[i]];
    }
    return tab;
  },
  ogranicz(v, a, b) { return Math.max(a, Math.min(b, v)); },
  zaokraglij(v, m = 10) { return Math.round(v * m) / m; },
  kmh(v) { return v * 3.6; },
  lerp(a, b, t) { return a + (b - a) * t; },

  formatCzasu(sek) {
    const s = Math.floor(sek);
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    return [h, m, x].map(v => String(v).padStart(2, '0')).join(':');
  },
  formatGodziny(sekDoby) {
    const s = ((Math.floor(sekDoby) % 86400) + 86400) % 86400;
    return String(Math.floor(s / 3600)).padStart(2, '0') + ':' + String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  },

  kierunekKompasu(dx, dy) {
    if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'wschod' : 'zachod';
    return dy >= 0 ? 'poludnie' : 'polnoc';
  },

  nowyIdentyfikator(prefiks) {
    return prefiks + '-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e8).toString(36);
  },

  hashTekstu(t) {
    let h = 0x811c9dc5;
    for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return h >>> 0;
  },

  usunZTablicy(tab, el) {
    const i = tab.indexOf(el);
    if (i >= 0) tab.splice(i, 1);
  },

  rgb(hex) {
    const h = hex.replace('#', '');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  },
  hex(r, g, b) {
    return '#' + [r, g, b].map(v => Math.round(Narzedzia.ogranicz(v, 0, 255)).toString(16).padStart(2, '0')).join('');
  },
  rozjasnij(hex, f) { const [r, g, b] = this.rgb(hex); return this.hex(r + (255 - r) * f, g + (255 - g) * f, b + (255 - b) * f); },
  przyciemnij(hex, f) { const [r, g, b] = this.rgb(hex); return this.hex(r * (1 - f), g * (1 - f), b * (1 - f)); },
  mieszaj(hexA, hexB, t) {
    const a = this.rgb(hexA), b = this.rgb(hexB);
    return this.hex(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
  },

  zabezpieczHtml(t) {
    return String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  },

  /** Najbliższy punkt odcinka AB do P oraz parametr t. */
  rzutNaOdcinek(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
    const t = Narzedzia.ogranicz(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1);
    const x = ax + dx * t, y = ay + dy * t;
    return { x, y, t, d: Math.hypot(px - x, py - y) };
  },
};

class KopiecMin {
  constructor() { this.dane = []; }
  get rozmiar() { return this.dane.length; }
  dodaj(p, v) {
    const d = this.dane; d.push([p, v]);
    let i = d.length - 1;
    while (i > 0) {
      const r = (i - 1) >> 1;
      if (d[r][0] <= d[i][0]) break;
      [d[r], d[i]] = [d[i], d[r]]; i = r;
    }
  }
  pobierz() {
    const d = this.dane; const wierzch = d[0]; const ost = d.pop();
    if (d.length) {
      d[0] = ost; let i = 0;
      for (;;) {
        const l = 2 * i + 1, p = l + 1; let m = i;
        if (l < d.length && d[l][0] < d[m][0]) m = l;
        if (p < d.length && d[p][0] < d[m][0]) m = p;
        if (m === i) break;
        [d[m], d[i]] = [d[i], d[m]]; i = m;
      }
    }
    return wierzch;
  }
}

/** Próbkowanie krzywej Béziera 3. stopnia. */
function probkujBeziera(p0, p1, p2, p3, n = 16, pomijajPierwszy = false) {
  const wyn = [];
  for (let i = pomijajPierwszy ? 1 : 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    wyn.push({
      x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
      y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
    });
  }
  return wyn;
}

/** Łamana z parametryzacją po długości (tor przejazdu przez skrzyżowanie lub trasa pieszego). */
class Sciezka {
  constructor(punkty) {
    // usuń punkty zdublowane
    this.punkty = [];
    for (const p of punkty) {
      const o = this.punkty[this.punkty.length - 1];
      if (!o || Math.hypot(p.x - o.x, p.y - o.y) > 1e-3) this.punkty.push({ x: p.x, y: p.y });
    }
    if (this.punkty.length === 1) this.punkty.push({ x: this.punkty[0].x + 0.01, y: this.punkty[0].y });
    this.dlugosci = [0];
    for (let i = 1; i < this.punkty.length; i++) {
      const a = this.punkty[i - 1], b = this.punkty[i];
      this.dlugosci.push(this.dlugosci[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
    }
    this.dlugosc = this.dlugosci[this.dlugosci.length - 1];
    const P = this.punkty, n = P.length;
    const nor = (ax, ay) => { const l = Math.hypot(ax, ay) || 1; return { x: ax / l, y: ay / l }; };
    this.kPocz = nor(P[1].x - P[0].x, P[1].y - P[0].y);
    this.kKon = nor(P[n - 1].x - P[n - 2].x, P[n - 1].y - P[n - 2].y);
  }

  punkt(s) {
    const P = this.punkty;
    if (s <= 0) return { x: P[0].x + this.kPocz.x * s, y: P[0].y + this.kPocz.y * s, kat: Math.atan2(this.kPocz.y, this.kPocz.x) };
    if (s >= this.dlugosc) {
      const e = P[P.length - 1], r = s - this.dlugosc;
      return { x: e.x + this.kKon.x * r, y: e.y + this.kKon.y * r, kat: Math.atan2(this.kKon.y, this.kKon.x) };
    }
    const L = this.dlugosci;
    let lo = 0, hi = L.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (L[m] <= s) lo = m; else hi = m; }
    const f = (s - L[lo]) / ((L[hi] - L[lo]) || 1);
    const a = P[lo], b = P[hi];
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, kat: Math.atan2(b.y - a.y, b.x - a.x) };
  }
}

/** Prosty indeks przestrzenny (siatka kubełków) dla obiektów prostokątnych. */
class SiatkaPrzestrzenna {
  constructor(rozmiar = 64) { this.r = rozmiar; this.kubly = new Map(); this._znacznik = 0; }
  dodaj(obj, x, y, w, h) {
    const r = this.r;
    const x0 = Math.floor(x / r), x1 = Math.floor((x + w) / r), y0 = Math.floor(y / r), y1 = Math.floor((y + h) / r);
    for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) {
      const k = i * 100003 + j;
      let b = this.kubly.get(k);
      if (!b) { b = []; this.kubly.set(k, b); }
      b.push(obj);
    }
  }
  zapytaj(x0, y0, x1, y1) {
    const r = this.r, wyn = [], z = ++this._znacznik;
    for (let i = Math.floor(x0 / r); i <= Math.floor(x1 / r); i++) {
      for (let j = Math.floor(y0 / r); j <= Math.floor(y1 / r); j++) {
        const b = this.kubly.get(i * 100003 + j);
        if (!b) continue;
        for (const o of b) { if (o.__z !== z) { o.__z = z; wyn.push(o); } }
      }
    }
    return wyn;
  }
}
