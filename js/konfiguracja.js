'use strict';
/**
 * Konfiguracja symulacji – wszystkie stałe w jednym miejscu.
 * Jednostki: metry, sekundy, m/s.
 */
const KONFIG = {
  wersjaZapisu: 2,
  formatZapisu: 'symulacja-ruchu-miasto',

  krokSymulacji: 1 / 30,
  predkosciCzasu: [0.5, 1, 2, 4, 8],
  maksKrokowNaKlatke: 300,

  szerokoscPasa: 3.5,
  szerokoscChodnika: 2.5,
  odstepPrzejscia: 4,           // miejsce na przejście dla pieszych przed skrzyżowaniem
  pasRozdzielczyAutostrady: 1.2, // połowa szerokości pasa zieleni/bariery na autostradzie
  promienRonda: { maly: 11, duzy: 15 },

  typyDrog: {
    autostrada: { nazwa: 'Autostrada', pasyNaKierunek: 2, predkoscMaks: 120 / 3.6, chodnik: false, kolor: '#4a63c9' },
    glowna:     { nazwa: 'Aleja główna', pasyNaKierunek: 2, predkoscMaks: 60 / 3.6, chodnik: true, kolor: '#e0a020' },
    zbiorcza:   { nazwa: 'Ulica zbiorcza', pasyNaKierunek: 1, predkoscMaks: 50 / 3.6, chodnik: true, kolor: '#8f6fd6' },
    lokalna:    { nazwa: 'Ulica lokalna', pasyNaKierunek: 1, predkoscMaks: 40 / 3.6, chodnik: true, kolor: '#9a98a8' },
    osiedlowa:  { nazwa: 'Strefa osiedlowa', pasyNaKierunek: 1, predkoscMaks: 30 / 3.6, chodnik: true, kolor: '#6fbf73' },
    zjazd:      { nazwa: 'Łącznik autostrady', pasyNaKierunek: 1, predkoscMaks: 60 / 3.6, chodnik: false, kolor: '#5a8ad8' },
  },

  sterowanieSkrzyzowan: {
    sygnalizacja: 'Sygnalizacja świetlna',
    pierwszenstwo: 'Pierwszeństwo przejazdu',
    rondo: 'Rondo',
    rondo_sygnalizacja: 'Rondo z sygnalizacją',
    brzeg: 'Wjazd do miasta',
    brak: 'Bez sterowania',
  },

  typyPojazdow: {
    osobowy:   { nazwa: 'Osobowy', dlugosc: 4.4, szerokosc: 1.8, wysokosc: 1.45, predkoscMaks: 150 / 3.6, przyspieszenie: 2.2, hamowanie: 3.2, waga: 46,
      kolory: ['#f4efe4', '#e6e9ef', '#c9ccd6', '#e94f4f', '#5fbf77', '#2d2d36', '#8a9bb0'] },
    sportowy:  { nazwa: 'Sportowy', dlugosc: 4.3, szerokosc: 1.85, wysokosc: 1.2, predkoscMaks: 220 / 3.6, przyspieszenie: 3.6, hamowanie: 4.5, waga: 12,
      kolory: ['#f28ab2', '#ff6f91', '#ffcc33', '#e0457b', '#ff7a1a'] },
    suv:       { nazwa: 'SUV', dlugosc: 4.9, szerokosc: 2.0, wysokosc: 1.75, predkoscMaks: 170 / 3.6, przyspieszenie: 2.0, hamowanie: 3.0, waga: 26,
      kolory: ['#3d7be0', '#2c4fa8', '#4a5560', '#2f6e5a', '#6b4f3a'] },
    ciezarowka:{ nazwa: 'Dostawczy', dlugosc: 7.5, szerokosc: 2.3, wysokosc: 3.0, predkoscMaks: 90 / 3.6, przyspieszenie: 1.3, hamowanie: 2.6, waga: 7,
      kolory: ['#ffffff', '#d9dce3', '#3f78c9'] },
    autobus:   { nazwa: 'Autobus', dlugosc: 12.0, szerokosc: 2.5, wysokosc: 3.1, predkoscMaks: 80 / 3.6, przyspieszenie: 1.2, hamowanie: 2.5, waga: 7,
      kolory: ['#f0b429', '#e8553d'] },
    karetka:   { nazwa: 'Karetka', dlugosc: 6.0, szerokosc: 2.1, wysokosc: 2.6, predkoscMaks: 140 / 3.6, przyspieszenie: 2.4, hamowanie: 3.6, waga: 0, sluzby: true,
      kolory: ['#fbfbf5'] },
    policja:   { nazwa: 'Policja', dlugosc: 4.7, szerokosc: 1.85, wysokosc: 1.5, predkoscMaks: 180 / 3.6, przyspieszenie: 3.0, hamowanie: 4.0, waga: 0, sluzby: true,
      kolory: ['#1f3d8a'] },
    straz:     { nazwa: 'Straż pożarna', dlugosc: 9.5, szerokosc: 2.5, wysokosc: 3.2, predkoscMaks: 110 / 3.6, przyspieszenie: 1.5, hamowanie: 2.8, waga: 0, sluzby: true,
      kolory: ['#d62828'] },
  },

  /**
   * Typy kierowców – losowane przy generowaniu pojazdu.
   * predkosc – mnożnik prędkości docelowej (>1 = przekracza ograniczenia), T – odstęp czasowy [s],
   * reakcja – opóźnienie reakcji [s], ruszanie – opóźnienie ruszania [s], zmianaPasa – próg korzyści (mniej = częściej),
   * ryzyko – mnożnik ryzyka wypadku, czerwone – szansa przejazdu na wczesnym czerwonym.
   */
  typyKierowcow: {
    standardowy:  { nazwa: 'Standardowy',  opis: 'Przestrzega przepisów', waga: 45, predkosc: 1.0, T: 1.3, s0: 2.0, przysp: 1.0, ham: 1.0, reakcja: 0, ruszanie: 0.35, zmianaPasa: 0.6, ryzyko: 1, czerwone: 0, kolor: '#43a047' },
    spokojny:     { nazwa: 'Spokojny',     opis: 'Jedzie wolniej, zachowuje duży odstęp', waga: 20, predkosc: 0.85, T: 2.0, s0: 3.2, przysp: 0.75, ham: 0.85, reakcja: 0, ruszanie: 0.6, zmianaPasa: 2.5, ryzyko: 0.5, czerwone: 0, kolor: '#1e88e5' },
    agresywny:    { nazwa: 'Agresywny',    opis: 'Szybko przyspiesza, często zmienia pas, przekracza prędkość', waga: 15, predkosc: 1.28, T: 0.7, s0: 1.2, przysp: 1.55, ham: 1.35, reakcja: 0, ruszanie: 0.1, zmianaPasa: 0.12, ryzyko: 3, czerwone: 0.3, kolor: '#e53935' },
    niepewny:     { nazwa: 'Niepewny',     opis: 'Hamuje wcześniej, wolniej rusza', waga: 10, predkosc: 0.88, T: 1.8, s0: 2.6, przysp: 0.65, ham: 0.6, reakcja: 0.25, ruszanie: 1.5, zmianaPasa: 4, ryzyko: 1.4, czerwone: 0, kolor: '#fdd835' },
    rozkojarzony: { nazwa: 'Rozkojarzony', opis: 'Ma opóźnioną reakcję', waga: 10, predkosc: 1.0, T: 1.2, s0: 2.0, przysp: 1.0, ham: 1.0, reakcja: 0.9, ruszanie: 2.0, zmianaPasa: 1.2, ryzyko: 2.5, czerwone: 0.05, kolor: '#8e24aa' },
  },
  kierowcaPijany: { nazwa: 'Pijany', opis: 'Jedzie nierówno, reaguje z opóźnieniem, ignoruje światła', predkosc: 1.15, T: 0.9, s0: 1.5, przysp: 1.3, ham: 1.0, reakcja: 1.1, ruszanie: 1.0, zmianaPasa: 0.25, ryzyko: 7, czerwone: 0.4, kolor: '#6d4c41' },
  kierowcaSluzb: { nazwa: 'Kierowca służb', opis: 'Pojazd uprzywilejowany', predkosc: 1.3, T: 0.9, s0: 1.5, przysp: 1.3, ham: 1.2, reakcja: 0, ruszanie: 0.1, zmianaPasa: 0.2, ryzyko: 0, czerwone: 0, kolor: '#ffffff' },
  szansaPijanego: { dzien: 0.012, noc: 0.06 },

  idm: { maksHamowanie: 9, wykladnik: 4 },

  predkoscNaZakrecie: { prawo: 4.5, lewo: 6.5, zawracanie: 3, rondo: 7 },
  sygnalizacja: { zielone: [9, 16], zolte: 3, wszystkieCzerwone: 1.5 },
  policjant: { zielone: 11, przerwa: 3 },

  pogoda: {
    slonecznie: { nazwa: 'Słonecznie', ikona: '☀️', predkosc: 1.0,  hamowanie: 1.0,  przysp: 1.0, T: 1.0, ryzyko: 1.0, piesi: 1.0, widocznosc: 1.0 },
    deszcz:     { nazwa: 'Deszcz',     ikona: '🌧️', predkosc: 0.85, hamowanie: 0.7,  przysp: 0.9, T: 1.3, ryzyko: 2.2, piesi: 0.5, widocznosc: 0.7 },
    snieg:      { nazwa: 'Śnieg',      ikona: '❄️', predkosc: 0.65, hamowanie: 0.5,  przysp: 0.6, T: 1.6, ryzyko: 3.5, piesi: 0.45, widocznosc: 0.5 },
    oblodzenie: { nazwa: 'Oblodzenie', ikona: '🧊', predkosc: 0.5,  hamowanie: 0.32, przysp: 0.4, T: 2.0, ryzyko: 6.0, piesi: 0.35, widocznosc: 0.9 },
    mgla:       { nazwa: 'Mgła',       ikona: '🌫️', predkosc: 0.7,  hamowanie: 0.95, przysp: 1.0, T: 1.5, ryzyko: 2.8, piesi: 0.8, widocznosc: 0.22 },
  },

  ryzyko: { bazowe: 7.5e-5, maksWypadkow: 6 },

  // Doba: ile sekund zegara dobowego mija w 1 sekundzie symulacji
  doba: {
    tempo: 20,
    profil: [0.12, 0.08, 0.06, 0.06, 0.1, 0.25, 0.55, 0.95, 1.0, 0.75, 0.55, 0.55, 0.6, 0.6, 0.62, 0.72, 0.92, 1.0, 0.9, 0.65, 0.45, 0.35, 0.25, 0.18],
  },

  piesi: { maks: 160, predkosc: [1.1, 1.6] },

  interwalGenerowania: 0.25,
  maksCzasPostoju: 150,

  nazwyMiast: [
    'Lawendowo', 'Zielony Gród', 'Nowa Wola', 'Słoneczne Wzgórza', 'Kwiatkowo',
    'Brzozowo', 'Jasna Dolina', 'Rzeczna Przystań', 'Kasztanowo', 'Fiołkowo',
  ],
};
