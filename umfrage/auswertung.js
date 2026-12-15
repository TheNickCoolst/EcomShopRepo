// Auswertung: zählt die Antworten aus (Häufigkeiten, Kreuztabelle, Kernaussagen) und baut die CSV-Datei.
// Die Seiten des Auswertungszentrums stehen in seiten.js.
import { fragen, kontrollfrage } from './fragen.js';
import { versionen } from './versionen.js';

export const prozent = new Intl.NumberFormat('de-DE', { style: 'percent', maximumFractionDigits: 0 });
export const komma = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
export const datumZeit = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'short',
});
const tagSchluessel = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', dateStyle: 'short' });
const tagText = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin', weekday: 'short', day: '2-digit', month: '2-digit',
});

export function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

export function minuten(sekunden) {
  if (sekunden == null || Number.isNaN(sekunden)) return '–';
  const s = Math.round(sekunden);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min`;
}

function median(zahlen) {
  if (zahlen.length === 0) return null;
  const sortiert = [...zahlen].sort((a, b) => a - b);
  const mitte = Math.floor(sortiert.length / 2);
  return sortiert.length % 2 ? sortiert[mitte] : (sortiert[mitte - 1] + sortiert[mitte]) / 2;
}

// Im Team-Zentrum gibt es zusätzlich die "Frage", über wessen Link eine Antwort kam.
// So lässt sich nach Version filtern und vergleichen.
export const versionsFrage = {
  id: 'version',
  typ: 'einfach',
  pseudo: true,
  kurz: 'Version',
  text: 'Über wessen Link kam die Antwort?',
  optionen: versionen.map((v) => v.name),
};

export const kurzname = (frage) => frage.kurz ?? frage.text;

// Alle Fragen eines Zentrums, im Team-Zentrum mit der Versions-Frage vorneweg.
export function fragenFuer(zentrum) {
  return zentrum.team ? [versionsFrage, ...fragen] : fragen;
}

// Fragen mit festen Antworten (nicht die offenen Fragen und nicht die Beträge). Nur die kann man filtern und vergleichen.
export const istGeschlossen = (frage) => frage.typ !== 'text' && frage.typ !== 'zahl';

export const euroFormat = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });

export function wert(satz, frage) {
  if (frage.pseudo) return versionen.find((v) => v.id === satz.version)?.name ?? null;
  return satz.antworten?.[frage.id];
}

export function optionenVon(frage) {
  if (frage.typ === 'skala') return ['1', '2', '3', '4', '5'];
  return frage.optionen ?? [];
}

export function waehlte(satz, frage, option) {
  const w = wert(satz, frage);
  if (Array.isArray(w)) return w.includes(option);
  if (frage.typ === 'skala') return String(w) === option;
  return w === option;
}

export function hatAntwort(satz, frage) {
  const w = wert(satz, frage);
  if (Array.isArray(w)) return w.length > 0;
  if (frage.typ === 'skala') return Number.isInteger(w);
  if (frage.typ === 'zahl') return Number.isFinite(w);
  return w != null && w !== '';
}

// Liest den Filter aus der Adresse, z. B. "alter:1" = zweite Antwort der Frage "alter".
export function filterLesen(text, zentrum) {
  const treffer = /^([a-z0-9_]+):(\d{1,2})$/.exec(text || '');
  if (!treffer) return null;
  const frage = fragenFuer(zentrum).find((f) => f.id === treffer[1] && istGeschlossen(f));
  const option = frage && optionenVon(frage)[Number(treffer[2])];
  return option == null ? null : { frage, option, schluessel: `${frage.id}:${Number(treffer[2])}` };
}

// Welche Antworten gezählt werden: nur gültige (Kontrollfrage richtig), außer man will alle,
// und auf Wunsch nur die Befragten, die eine bestimmte Antwort gegeben haben.
export function auswahl(alleSaetze, { auchUngueltige = false, filter = null } = {}) {
  let saetze = auchUngueltige ? alleSaetze : alleSaetze.filter((s) => s.gueltig);
  if (filter) saetze = saetze.filter((s) => waehlte(s, filter.frage, filter.option));
  return saetze;
}

// Zählt eine Frage aus.
export function frageAuswerten(saetze, frage) {
  if (frage.typ === 'text') {
    const texte = saetze
      .map((s) => ({ satz: s, text: wert(s, frage) }))
      .filter((t) => typeof t.text === 'string' && t.text.trim() !== '');
    return { frage, texte, n: texte.length };
  }
  if (frage.typ === 'zahl') return betraegeAuswerten(saetze, frage);
  const beantwortet = saetze.filter((s) => hatAntwort(s, frage));
  const zeilen = optionenVon(frage).map((option) => ({
    option,
    anzahl: beantwortet.filter((s) => waehlte(s, frage, option)).length,
  }));
  const ergebnis = { frage, zeilen, n: beantwortet.length };
  if (frage.typ === 'skala') {
    const zahlen = beantwortet.map((s) => wert(s, frage));
    ergebnis.schnitt = zahlen.length ? zahlen.reduce((a, b) => a + b, 0) / zahlen.length : null;
  }
  return ergebnis;
}

// Eingetippte Beträge. Mit "preise" (je Produkt unser Preis) wird nach dem Produkt aufgeteilt,
// denn 20 € für einen Skin heißen etwas anderes als 20 € für ein LED-Schild.
function betraegeAuswerten(saetze, frage) {
  const beantwortet = saetze.filter((s) => hatAntwort(s, frage));
  const kennzahlen = (gruppe, preis) => {
    const zahlen = gruppe.map((s) => wert(s, frage));
    return {
      n: zahlen.length,
      median: median(zahlen),
      schnitt: zahlen.length ? zahlen.reduce((a, b) => a + b, 0) / zahlen.length : null,
      min: zahlen.length ? Math.min(...zahlen) : null,
      max: zahlen.length ? Math.max(...zahlen) : null,
      preis,
      abPreis: preis == null ? null : zahlen.filter((z) => z >= preis).length,
    };
  };
  const gruppen = frage.preise
    ? Object.entries(frage.preise.werte).map(([produkt, preis]) => ({
      produkt, ...kennzahlen(beantwortet.filter((s) => s.antworten?.[frage.preise.je] === produkt), preis),
    }))
    : [];
  const abPreis = gruppen.reduce((summe, g) => summe + (g.abPreis ?? 0), 0);
  return { ...kennzahlen(beantwortet, null), frage, gruppen, abPreis };
}

// Kennzahlen und alle Fragen. "alleSaetze" = alles im Zentrum, "saetze" = was nach Filter gezählt wird.
export function auswerten(alleSaetze, saetze, zentrum) {
  const gueltige = alleSaetze.filter((s) => s.gueltig);
  const dauer = saetze.map((s) => s.dauerSekunden).filter((d) => Number.isFinite(d) && d > 0);
  const zeiten = alleSaetze.map((s) => s.zeit).filter(Boolean).sort();
  return {
    gesamt: alleSaetze.length,
    gueltig: gueltige.length,
    aussortiert: alleSaetze.length - gueltige.length,
    gezaehlt: saetze.length,
    dauerSchnitt: dauer.length ? dauer.reduce((a, b) => a + b, 0) / dauer.length : null,
    dauerMedian: median(dauer),
    erste: zeiten[0],
    letzte: zeiten.at(-1),
    saetze,
    ergebnisse: fragenFuer(zentrum).map((frage) => frageAuswerten(saetze, frage)),
  };
}

// Die häufigste Antwort einer Frage (bei Gleichstand mehrere).
export function spitzenreiter(ergebnis) {
  const { frage, zeilen, n } = ergebnis;
  if (!zeilen || n === 0) return null;
  if (frage.typ === 'skala') {
    return { text: `Durchschnitt ${komma.format(ergebnis.schnitt)} von 5`, anteil: (ergebnis.schnitt - 1) / 4, skala: true };
  }
  const kandidaten = zeilen.filter((z) => z.option !== frage.exklusiv);
  const max = Math.max(...kandidaten.map((z) => z.anzahl));
  if (max === 0) return null;
  const vorne = kandidaten.filter((z) => z.anzahl === max).map((z) => z.option);
  return { text: vorne.join(' und '), anteil: max / n };
}

// Teilnahmen pro Tag (deutsche Zeit), ältester Tag zuerst.
export function proTag(saetze) {
  const tage = new Map();
  for (const s of saetze) {
    const zeit = new Date(s.zeit);
    if (Number.isNaN(zeit.getTime())) continue;
    const schluessel = tagSchluessel.format(zeit);
    const eintrag = tage.get(schluessel) ?? { text: tagText.format(zeit), anzahl: 0 };
    eintrag.anzahl += 1;
    tage.set(schluessel, eintrag);
  }
  return [...tage.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, eintrag]) => eintrag);
}

// Kreuztabelle: Wie haben die Gruppen von Frage B (Spalten) auf Frage A (Zeilen) geantwortet?
// Jede Zelle: Anteil der Gruppe, der diese Antwort gewählt hat.
export function kreuztabelle(saetze, frageA, frageB) {
  const mitA = saetze.filter((s) => hatAntwort(s, frageA));
  const gruppen = [
    { name: 'Alle', alle: true, saetze: mitA },
    ...optionenVon(frageB).map((option) => ({
      name: option,
      saetze: mitA.filter((s) => waehlte(s, frageB, option)),
    })),
  ];
  const zeilen = optionenVon(frageA).map((option) => ({
    option,
    zellen: gruppen.map((g) => {
      const anzahl = g.saetze.filter((s) => waehlte(s, frageA, option)).length;
      return { anzahl, n: g.saetze.length, anteil: g.saetze.length ? anzahl / g.saetze.length : null };
    }),
  }));
  let schnitt = null;
  if (frageA.typ === 'skala') {
    schnitt = gruppen.map((g) => {
      const zahlen = g.saetze.map((s) => wert(s, frageA));
      return zahlen.length ? zahlen.reduce((a, b) => a + b, 0) / zahlen.length : null;
    });
  }
  return { gruppen: gruppen.map((g) => ({ name: g.name, alle: Boolean(g.alle), n: g.saetze.length })), zeilen, schnitt };
}

// Kernaussagen für die Präsentation. Jede Aussage gibt es nur, wenn die passende Frage
// noch so in fragen.js steht. Fehlt sie, fällt die Aussage einfach weg.
// Manche Fragen bekommt nur ein Teil der Befragten (Filterfragen). Dann sagt der Text, auf wen sich die Zahl bezieht.
export function kernaussagen(a) {
  const finde = (id) => a.ergebnisse.find((e) => e.frage.id === id && e.n > 0);
  const anteil = (ergebnis, optionen) => {
    const zeilen = ergebnis.zeilen.filter((z) => optionen.includes(z.option));
    if (zeilen.length !== optionen.length) return null;
    return zeilen.reduce((summe, z) => summe + z.anzahl, 0) / ergebnis.n;
  };
  const aussagen = [];

  // Leitfrage: Ist es sinnvoll, den Onlineshop so einzurichten?
  // Gefragt wird nur, wer mindestens eins unserer Produkte will. Deshalb zusätzlich: auf alle Befragten gerechnet.
  const vergleich = finde('vergleich');
  const kaufen = vergleich && anteil(vergleich, ['Ja, sicher', 'Eher ja']);
  if (kaufen != null) {
    const aufAlle = a.gezaehlt ? (kaufen * vergleich.n) / a.gezaehlt : kaufen;
    aussagen.push({
      wert: prozent.format(kaufen),
      text: `von ${vergleich.n} Befragten, die eins unserer Produkte wollen, würden bei LootLager bestellen, nachdem sie unseren Preis mit den Preisen der Mitbewerber verglichen haben (sicher oder eher ja). Auf alle ${a.gezaehlt} Befragten gerechnet: ${prozent.format(aufAlle)}. Das beantwortet unsere Leitfrage.`,
    });
  }

  const alter = finde('alter');
  const zielgruppe = alter && anteil(alter, ['16–20', '21–25', '26–30']);
  if (zielgruppe != null) {
    aussagen.push({ wert: prozent.format(zielgruppe), text: 'sind 16 bis 30 Jahre alt. Das ist unsere Zielgruppe.' });
  }

  const produkte = finde('produkte');
  const lieblingsprodukt = produkte && spitzenreiter(produkte);
  if (lieblingsprodukt) {
    aussagen.push({
      wert: prozent.format(lieblingsprodukt.anteil),
      text: `würden sich ${lieblingsprodukt.text} mit eigenem Design holen. Das ist unser gefragtestes Produkt.`,
    });
  }

  const design = finde('design');
  const designWichtig = design && anteil(design, ['4', '5']);
  if (designWichtig != null) {
    aussagen.push({
      wert: prozent.format(designWichtig),
      text: `der Befragten, die zocken, ist ein eigenes Design wichtig (4 oder 5 von 5). Durchschnitt: ${komma.format(design.schnitt)}.`,
    });
  }

  // Zahlungsbereitschaft: eingetippter Höchstbetrag für das Lieblingsprodukt, verglichen mit unserem Preis
  const zahlung = finde('zahlung');
  if (zahlung?.gruppen?.length) {
    const beliebt = [...zahlung.gruppen].sort((x, y) => y.n - x.n)[0];
    aussagen.push({
      wert: prozent.format(zahlung.abPreis / zahlung.n),
      text: `würden für ihr Lieblingsprodukt mindestens unseren Preis zahlen (eingetippter Höchstbetrag, ${zahlung.n} Befragte). `
        + `Beim häufigsten Lieblingsprodukt ${beliebt.produkt} liegt der Median bei ${euroFormat.format(beliebt.median)}, unser Preis bei ${euroFormat.format(beliebt.preis)}.`,
    });
  }

  // Konkurrenz-Check: echter Mitbewerber aus der Sekundärforschung, getrennt nach Art des Vergleichs
  const konkurrent = fragen.find((f) => f.id === 'konkurrent');
  if (finde('konkurrenz') && konkurrent) {
    const ja = ['Ja, sicher', 'Eher ja'];
    const teile = konkurrent.optionen.map((art) => {
      const gruppe = a.saetze.filter((s) => s.antworten?.konkurrent === art && s.antworten?.konkurrenz);
      return { art, n: gruppe.length, ja: gruppe.filter((s) => ja.includes(s.antworten.konkurrenz)).length };
    }).filter((t) => t.n > 0);
    const n = teile.reduce((summe, t) => summe + t.n, 0);
    const jaGesamt = teile.reduce((summe, t) => summe + t.ja, 0);
    if (n > 0) {
      aussagen.push({
        wert: prozent.format(jaGesamt / n),
        text: `würden auch im direkten Vergleich mit einem echten Mitbewerber aus unserer Sekundärforschung bei uns kaufen (sicher oder eher ja, ${n} Befragte). `
          + teile.map((t) => `${t.art}: ${prozent.format(t.ja / t.n)} von ${t.n}`).join('. ') + '.',
      });
    }
  }

  for (const [id, satz] of [
    ['hindernis', (t) => `derer, die eher nicht bei uns bestellen würden, nennen als Hauptgrund: ${t}.`],
    ['kaufgrund', (t) => `ist „${t}“ beim Kauf am wichtigsten. Damit sollten wir werben.`],
    ['kaufort', (t) => `kaufen Gaming-Zubehör meistens hier: ${t}. Das ist unser stärkster Mitbewerber.`],
    ['kanal', (t) => `würden über ${t} von einem neuen Shop erfahren. Dort lohnt sich Werbung.`],
  ]) {
    const ergebnis = finde(id);
    const vorne = ergebnis && spitzenreiter(ergebnis);
    if (vorne) aussagen.push({ wert: prozent.format(vorne.anteil), text: satz(vorne.text) });
  }
  return aussagen;
}

// CSV mit Semikolon und BOM, damit Excel (deutsch) Umlaute und Spalten richtig erkennt.
export function alsCsv(alleSaetze, { simulation = false, mitKopf = true } = {}) {
  const zelle = (inhalt) => {
    let text = inhalt == null ? '' : String(inhalt);
    // Schutz vor Formeln in Excel (z. B. wenn jemand "=..." in die offene Frage schreibt)
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[";\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  const kopf = [simulation ? 'Simulations-ID' : 'Nr', 'Version', simulation ? 'Datenquelle' : 'Zeit', 'Dauer (Sekunden)', 'Gültig', ...fragen.map((f) => f.text)];
  const zeilen = alleSaetze.map((s, i) => [
    simulation ? s.id : i + 1,
    wert(s, versionsFrage) ?? '',
    simulation ? 'Simulation – synthetische Testdaten' : datumZeit.format(new Date(s.zeit)),
    s.dauerSekunden ?? '',
    s.gueltig ? 'ja' : 'nein',
    ...fragen.map((f) => {
      const w = s.antworten?.[f.id];
      if (f.typ === 'zahl' && Number.isFinite(w)) return String(w).replace('.', ','); // Komma für Excel (deutsch)
      return Array.isArray(w) ? w.join(', ') : w;
    }),
  ]);
  const anfang = mitKopf ? '\uFEFF' + kopf.map(zelle).join(';') + '\r\n' : '';
  return anfang + zeilen.map((z) => z.map(zelle).join(';') + '\r\n').join('');
}

export { kontrollfrage };
