// Reproduzierbares Testszenario. Die Gewichte sind frei gewählt und keine Marktdaten.
// Arbeitet im Strom mit konstantem Speicher (kein Array mit 75.000 Objekten, keine gepufferten CSV-Dateien).
import { Readable } from 'node:stream';
import { createGzip } from 'node:zlib';
import { fragen, istGueltig, pruefeAntworten } from './fragen.js';
import { sichtbareOptionen } from './public/logik.js';
import { produkte } from './sekundaer.js';
import { alsCsv, fragenFuer, optionenVon, versionsFrage } from './auswertung.js';
import { versionen, TEAM } from './versionen.js';

export const proVersion = 25_000;
const SEED = 20261215;
const frage = Object.fromEntries(fragen.map((f) => [f.id, f]));
const preise = Object.fromEntries(produkte.map((p) => [p.umfrageOption, p.unserPreis]));
const JA_OPTIONEN = new Set(['Ja, sicher', 'Eher ja']);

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
      const ja = JA_OPTIONEN.has(a.vergleich);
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

// Exakter Median über Häufigkeiten (wenige hundert verschiedene Ganzzahlen statt 75.000-Element-Array).
function zahlenSammler(preis = null) {
  let n = 0;
  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  let abPreis = 0;
  const haeufigkeit = new Map();
  return {
    add(v) {
      n += 1;
      sum += v;
      if (v < min) min = v;
      if (v > max) max = v;
      if (preis != null && v >= preis) abPreis += 1;
      haeufigkeit.set(v, (haeufigkeit.get(v) ?? 0) + 1);
    },
    median() {
      if (n === 0) return null;
      const werte = [...haeufigkeit.keys()].sort((a, b) => a - b);
      const mitte = Math.floor(n / 2);
      const links = n % 2 ? mitte : mitte - 1;
      let gesehen = 0;
      let wertLinks = null;
      for (const w of werte) {
        gesehen += haeufigkeit.get(w);
        if (wertLinks === null && gesehen > links) wertLinks = w;
        if (gesehen > mitte) return n % 2 ? w : (wertLinks + w) / 2;
      }
      return null;
    },
    ergebnis() {
      return {
        n,
        median: this.median(),
        schnitt: n ? sum / n : null,
        min: n ? min : null,
        max: n ? max : null,
        preis,
        abPreis: preis == null ? null : abPreis,
      };
    },
  };
}

function zentrumSammler(zentrum) {
  const dauer = zahlenSammler(null);
  const liste = fragenFuer(zentrum).filter((f) => !f.archiv);
  const fragenZustand = liste.map((f) => {
    if (f.typ === 'text') return { f, n: 0, texte: new Map() };
    if (f.typ === 'zahl') {
      return {
        f,
        gesamt: zahlenSammler(null),
        gruppen: f.preise
          ? Object.entries(f.preise.werte).map(([produkt, preis]) => ({ produkt, s: zahlenSammler(preis) }))
          : [],
        gruppenMap: null,
      };
    }
    const opts = optionenVon(f);
    return {
      f,
      n: 0,
      skalaSum: 0,
      opts,
      counts: new Map(opts.map((o) => [o, 0])),
    };
  });
  for (const st of fragenZustand) {
    if (st.f.typ === 'zahl') {
      st.gruppenMap = new Map(st.gruppen.map((g) => [g.produkt, g.s]));
    }
  }
  const vergleich = ['vergleich', 'konkurrenz'].map((id) => ({ id, n: 0, ja: 0 }));
  const versionName = new Map(versionen.map((v) => [v.id, v.name]));
  let gesamt = 0;
  let gueltig = 0;

  return {
    add(satz) {
      gesamt += 1;
      if (!satz.gueltig) return;
      gueltig += 1;
      if (Number.isFinite(satz.dauerSekunden) && satz.dauerSekunden > 0) dauer.add(satz.dauerSekunden);

      for (const st of fragenZustand) {
        const f = st.f;
        const w = f.pseudo ? (versionName.get(satz.version) ?? null) : satz.antworten[f.id];
        if (f.typ === 'text') {
          if (typeof w === 'string' && w.trim() !== '') {
            st.n += 1;
            st.texte.set(w, (st.texte.get(w) ?? 0) + 1);
          }
          continue;
        }
        if (f.typ === 'zahl') {
          if (Number.isFinite(w)) {
            st.gesamt.add(w);
            const g = st.gruppenMap.get(satz.antworten?.[f.preise?.je]);
            if (g) g.add(w);
          }
          continue;
        }
        if (Array.isArray(w)) {
          if (w.length === 0) continue;
          st.n += 1;
          for (const opt of st.opts) if (w.includes(opt)) st.counts.set(opt, st.counts.get(opt) + 1);
        } else if (f.typ === 'skala') {
          if (!Number.isInteger(w)) continue;
          st.n += 1;
          st.skalaSum += w;
          const k = String(w);
          if (st.counts.has(k)) st.counts.set(k, st.counts.get(k) + 1);
        } else if (w != null && w !== '') {
          st.n += 1;
          if (st.counts.has(w)) st.counts.set(w, st.counts.get(w) + 1);
        }
      }

      for (const v of vergleich) {
        const w = satz.antworten[v.id];
        if (w) {
          v.n += 1;
          if (JA_OPTIONEN.has(w)) v.ja += 1;
        }
      }
    },
    finish() {
      const d = dauer.ergebnis();
      const fragenDaten = fragenZustand.map((st) => {
        const f = st.f;
        if (f.typ === 'text') {
          const zeilen = Array.from(st.texte, ([option, anzahl]) => ({ option, anzahl }))
            .sort((a, b) => b.anzahl - a.anzahl);
          return { id: f.id, n: st.n, zeilen };
        }
        if (f.typ === 'zahl') {
          const gruppen = st.gruppen.map(({ produkt, s }) => ({ produkt, ...s.ergebnis() }));
          const abPreis = gruppen.reduce((sum, g) => sum + (g.abPreis ?? 0), 0);
          return { id: f.id, ...st.gesamt.ergebnis(), gruppen, abPreis };
        }
        const out = {
          id: f.id,
          zeilen: st.opts.map((option) => ({ option, anzahl: st.counts.get(option) ?? 0 })),
          n: st.n,
        };
        if (f.typ === 'skala') out.schnitt = st.n ? st.skalaSum / st.n : null;
        return out;
      });
      return {
        gesamt,
        gueltig,
        aussortiert: gesamt - gueltig,
        gezaehlt: gueltig,
        dauerSchnitt: d.schnitt,
        dauerMedian: d.median,
        erste: undefined,
        letzte: undefined,
        fragenDaten,
        vergleich,
      };
    },
  };
}

const yieldTick = () => new Promise((resolve) => setImmediate(resolve));

export async function simulationErstellen() {
  const person = modell(SEED);
  const team = zentrumSammler(TEAM);
  const ergebnis = {};
  let nr = 0;
  for (const version of versionen) {
    const z = zentrumSammler(version);
    for (let i = 0; i < proVersion; i++) {
      const satz = person(version, ++nr);
      z.add(satz);
      team.add(satz);
      if ((i + 1) % 2500 === 0) await yieldTick();
    }
    ergebnis[version.id] = z.finish();
  }
  ergebnis[TEAM.id] = team.finish();
  return ergebnis;
}

// Komprimiert die CSV auf Abruf direkt als Strom – keine dauerhaften CSV-Puffer im RAM.
export function simulationCsvStream(zentrum) {
  const person = modell(SEED);
  const chunkSize = 500;
  const quelle = Readable.from((async function* () {
    let nr = 0;
    let kopf = true;
    for (const version of versionen) {
      const behalten = zentrum.team || zentrum.id === version.id;
      let puffer = [];
      for (let i = 0; i < proVersion; i++) {
        const satz = person(version, ++nr);
        if (!behalten) continue;
        puffer.push(satz);
        if (puffer.length >= chunkSize) {
          yield alsCsv(puffer, { simulation: true, mitKopf: kopf });
          kopf = false;
          puffer = [];
          await yieldTick();
        }
      }
      if (puffer.length) {
        yield alsCsv(puffer, { simulation: true, mitKopf: kopf });
        kopf = false;
      }
    }
  })());
  const gzip = createGzip({ level: 1 });
  quelle.on('error', (err) => gzip.destroy(err));
  quelle.pipe(gzip);
  return gzip;
}

export { versionsFrage };
