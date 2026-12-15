// Reproduzierbares Testszenario. Die Gewichte sind frei gewählt und keine Marktdaten.
// Der Worker liest und schreibt keine Antwortdateien und verschickt keine Teilnahmen.
import { parentPort } from 'node:worker_threads';
import { gzipSync } from 'node:zlib';
import { fragen, istGueltig, pruefeAntworten } from './fragen.js';
import { sichtbareOptionen } from './public/logik.js';
import { produkte } from './sekundaer.js';
import { auswahl, auswerten, alsCsv } from './auswertung.js';
import { versionen, TEAM } from './versionen.js';

const proVersion = 25_000;
const frage = Object.fromEntries(fragen.map((f) => [f.id, f]));
const preise = Object.fromEntries(produkte.map((p) => [p.umfrageOption, p.unserPreis]));

// Gleicher Startwert liefert auf dem Server und beim lokalen Export dieselben Testpersonen.
function modell(startwert) {
  let seed = startwert;
  function zufall() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  }
  const eins = (liste) => liste[Math.floor(zufall() * liste.length)];
  function gewichtet(liste, gewichte) {
    let rest = zufall() * gewichte.reduce((a, b) => a + b, 0);
    return liste.find((_, i) => (rest -= gewichte[i]) < 0);
  }
  const aus = (id, gewichte) => gewichtet(frage[id].optionen, gewichte);
  const kontrolle = (f) => zufall() < 0.02 ? eins(f.optionen.filter((o) => o !== f.richtig)) : f.richtig;
  return (version, nr) => {
    const alter = aus('alter', [12, 31, 24, 15, 18]);
    const jung = frage.alter.optionen.indexOf(alter) < 2;
    const zocken = aus('zocken', jung ? [40, 30, 12, 10, 8] : [24, 28, 17, 15, 16]);
    const spielt = zocken !== 'Nie';
    const a = { alter, zocken };
    if (spielt) {
      const geraete = sichtbareOptionen(frage.plattform, a);
      a.plattform = geraete.filter((_, i) => zufall() < [0.55, 0.31, 0.16, 0.2, 0.42][i]);
      if (!a.plattform.length) a.plattform = [eins(geraete)];
      a.design = gewichtet([1, 2, 3, 4, 5], [12, 17, 28, 26, 17]);
    }
    const interesse = spielt ? 0.15 + a.design * 0.19 : 0.37;
    const passend = sichtbareOptionen(frage.produkte, a).filter((o) => o !== frage.produkte.exklusiv);
    a.produkte = passend.filter((o) => {
      const index = frage.produkte.optionen.indexOf(o);
      return zufall() < interesse * [0.62, 0.48, 0.36, 0.33, 0.35][index];
    });
    a.kaufgrund = aus('kaufgrund', [34, 32, 18, 7, 9]);
    if (a.produkte.length) {
      a.favorit = eins(a.produkte);
      const preis = preise[a.favorit];
      const faktor = (jung ? 0.86 : 1) * (0.32 + zufall() * 0.8 + zufall() * 0.65);
      a.zahlung = Math.round(preis * faktor);
      const passt = a.zahlung >= preis;
      a.vergleich = aus('vergleich', passt ? [38, 40, 16, 6] : [4, 17, 43, 36]);
      const ja = ['Ja, sicher', 'Eher ja'].includes(a.vergleich);
      if (!ja) a.hindernis = aus('hindernis', [passt ? 0 : 65, 15, 10, 7, 3]);
      const preissensibel = a.kaufgrund === 'Niedriger Preis';
      a.konkurrenz = aus('konkurrenz', ja ? (preissensibel ? [10, 29, 38, 23] : [30, 43, 20, 7]) : [3, 9, 33, 55]);
      a.bewertung = aus('bewertung', a.kaufgrund === 'Gute Bewertungen' ? [6, 25, 59, 10] : [8, 53, 26, 13]);
    } else {
      a.produkte = [frage.produkte.exklusiv];
    }
    a.kontrolle = kontrolle(frage.kontrolle);
    a.kontrolle2 = kontrolle(frage.kontrolle2);
    a.kaufort = [aus('kaufort', spielt ? [46, 22, 16, 10, 6] : [19, 13, 4, 6, 58])];
    a.kanal = aus('kanal', jung ? [32, 20, 21, 12, 12, 3] : [10, 18, 23, 8, 24, 17]);
    if (zufall() < 0.15) a.wunsch = eins(a.favorit
      ? ['Versandkosten vorab anzeigen', 'Vorschau des eigenen Designs', 'Rabatt für Sets', 'Fotos vom fertigen Produkt']
      : ['Handyhülle', 'Laptop-Tasche', 'Gaming-Stuhl']);
    const { antworten, fehler } = pruefeAntworten(a);
    if (fehler) throw new Error(`Simulation ${nr}: ${fehler}`);
    const dauerSekunden = Math.round((a.favorit ? 78 : 45) + 55 * zufall() + 45 * zufall());
    return { id: `SIM-${nr}`, version: version.id, dauerSekunden, antworten, gueltig: istGueltig(antworten) };
  };
}

// Kurze Blöcke vermeiden eine zweite vollständige Tabelle mit 75.000 Zeilen im Speicher.
function csvKomprimieren(saetze) {
  const teile = [];
  for (let i = 0; i < saetze.length; i += 1000) {
    teile.push(Buffer.from(alsCsv(saetze.slice(i, i + 1000), { simulation: true, mitKopf: i === 0 })));
  }
  return gzipSync(Buffer.concat(teile), { level: 1 });
}

function zusammenfassen(saetze, zentrum) {
  const { saetze: gezaehlt, ergebnisse, ...zahlen } = auswerten(saetze, auswahl(saetze), zentrum);
  const fragenDaten = ergebnisse.filter((r) => !r.frage.archiv).map(({ frage, texte, ...werte }) => {
    if (texte) {
      const anzahl = new Map();
      for (const { text } of texte) anzahl.set(text, (anzahl.get(text) ?? 0) + 1);
      werte.zeilen = Array.from(anzahl, ([option, anzahl]) => ({ option, anzahl })).sort((a, b) => b.anzahl - a.anzahl);
    }
    return { id: frage.id, ...werte };
  });
  const vergleich = ['vergleich', 'konkurrenz'].map((id) => {
    const gruppe = gezaehlt.filter((s) => s.antworten[id]);
    return { id, n: gruppe.length, ja: gruppe.filter((s) => ['Ja, sicher', 'Eher ja'].includes(s.antworten[id])).length };
  });
  return { ...zahlen, fragenDaten, vergleich, csv: csvKomprimieren(saetze) };
}

export function simulationErstellen() {
  const person = modell(20261215);
  const ergebnis = {};
  const alle = [];
  for (const version of versionen) {
    const gruppe = Array.from({ length: proVersion }, (_, i) => person(version, alle.length + i + 1));
    ergebnis[version.id] = zusammenfassen(gruppe, version);
    alle.push(...gruppe);
  }
  ergebnis[TEAM.id] = zusammenfassen(alle, TEAM);
  return ergebnis;
}

if (parentPort) parentPort.postMessage(simulationErstellen());
