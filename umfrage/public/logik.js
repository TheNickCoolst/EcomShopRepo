// Ablauf-Logik der Umfrage: Welche Fragen und Antworten jemand sieht, hängt von seinen bisherigen Antworten ab.
// Diese Datei läuft im Browser (umfrage.js) UND auf dem Server (fragen.js prüft damit jede eingesandte Antwort).
// So zeigt der Browser nie eine Frage, die der Server nicht erwartet, und umgekehrt.
//
// Bedingungen sind einfache Daten (kein Code), damit sie als JSON in den Browser kommen:
//   { frage: 'zocken', ist: ['Nie'] }          Antwort (oder bei Mehrfachauswahl eine der Antworten) ist eine von diesen
//   { frage: 'zocken', nicht: ['Nie'] }        Frage beantwortet und keine der Antworten ist eine von diesen
//   { frage: 'favorit', beantwortet: true }    Frage wurde gestellt und beantwortet
//   { frage: 'design', kleiner: 3 }            Zahl (oder Skala) ist kleiner als 3
//   { frage: 'zahlung', mindestens: 3 }        Zahl ist mindestens 3
//   Statt einer festen Zahl geht auch ein Preis je Produkt:
//   { frage: 'zahlung', kleiner: { je: 'favorit', werte: { 'XXL-Mauspad': 24.99, … } } }
//   = der eingetippte Betrag ist kleiner als unser Preis für das Produkt, das bei "favorit" gewählt wurde
//   { eine: [ ... ] }  /  { alle: [ ... ] }    oder / und
// Eine Frage, die übersprungen wurde, zählt immer als "nicht erfüllt".

// Betrag in Euro, wie man ihn liest: "25 €", "24,99 €"
export function euro(zahl) {
  return new Intl.NumberFormat('de-DE', {
    style: 'currency', currency: 'EUR', minimumFractionDigits: Number.isInteger(zahl) ? 0 : 2,
  }).format(zahl);
}

// Grenze einer Bedingung: feste Zahl oder Preis des Produkts, das bei einer anderen Frage gewählt wurde
function grenzeVon(grenze, antworten) {
  if (typeof grenze === 'number') return grenze;
  const zahl = grenze?.werte?.[antworten[grenze.je]];
  return typeof zahl === 'number' ? zahl : null;
}

export function erfuellt(bedingung, antworten) {
  if (!bedingung) return true;
  if (bedingung.alle) return bedingung.alle.every((b) => erfuellt(b, antworten));
  if (bedingung.eine) return bedingung.eine.some((b) => erfuellt(b, antworten));
  const wert = antworten[bedingung.frage];
  const liste = Array.isArray(wert) ? wert : wert == null || wert === '' ? [] : [wert];
  if (liste.length === 0) return false;
  if (bedingung.kleiner != null || bedingung.mindestens != null) {
    const grenze = grenzeVon(bedingung.kleiner ?? bedingung.mindestens, antworten);
    if (typeof wert !== 'number' || grenze == null) return false;
    return bedingung.kleiner != null ? wert < grenze : wert >= grenze;
  }
  if (bedingung.ist) return liste.some((w) => bedingung.ist.includes(w));
  if (bedingung.nicht) return !liste.some((w) => bedingung.nicht.includes(w));
  return true;
}

// Antworten, die bei dieser Frage gerade angezeigt werden.
//   ausgeblendet  alte Antworten, die nicht mehr angezeigt werden (bleiben für die Auswertung alter Daten)
//   optionenAus   nur die Antworten, die bei einer früheren Mehrfach-Frage gewählt wurden
//   optionWenn    { Antwort: Bedingung }: diese Antwort nur zeigen, wenn die Bedingung stimmt
export function sichtbareOptionen(frage, antworten) {
  if (!frage.optionen) return [];
  let optionen = frage.optionen.filter((o) => !frage.ausgeblendet?.includes(o));
  if (frage.optionenAus) {
    const gewaehlt = antworten[frage.optionenAus];
    optionen = optionen.filter((o) => Array.isArray(gewaehlt) && gewaehlt.includes(o));
  }
  if (frage.optionWenn) {
    optionen = optionen.filter((o) => !frage.optionWenn[o] || erfuellt(frage.optionWenn[o], antworten));
  }
  return optionen;
}

// Prüft eine Antwort auf eine Frage. Gibt { wert } zurück oder { fehler }.
// Bei Mehrfachauswahl fallen Antworten weg, die gerade nicht angezeigt werden
// (z. B. „XXL-Mauspad“, wenn jemand zurückgeht und bei „Worauf spielst du?“ den PC abwählt).
export function wertPruefen(frage, wert, optionen) {
  switch (frage.typ) {
    case 'einfach':
    case 'kontrolle':
      if (wert == null) return { fehler: 'fehlt' };
      return optionen.includes(wert) ? { wert } : { fehler: 'hat eine Antwort, die hier nicht passt' };
    case 'mehrfach': {
      if (!Array.isArray(wert)) return { fehler: 'fehlt' };
      const auswahl = optionen.filter((o) => wert.includes(o));
      if (auswahl.length === 0) return { fehler: 'fehlt' };
      if (frage.exklusiv && auswahl.includes(frage.exklusiv) && auswahl.length > 1) {
        return { fehler: `hat „${frage.exklusiv}“ zusammen mit anderen Antworten` };
      }
      return { wert: auswahl };
    }
    case 'skala':
      return Number.isInteger(wert) && wert >= 1 && wert <= 5 ? { wert } : { fehler: 'fehlt' };
    case 'zahl': {
      // Betrag in Euro, auf Cent gerundet, zwischen min und max
      if (typeof wert !== 'number' || !Number.isFinite(wert)) return { fehler: 'fehlt' };
      const betrag = Math.round(wert * 100) / 100;
      if (betrag < (frage.min ?? 0) || betrag > (frage.max ?? 1000)) return { fehler: 'liegt außerhalb des erlaubten Bereichs' };
      return { wert: betrag };
    }
    case 'text':
      return { wert: typeof wert === 'string' ? wert.trim().slice(0, frage.maxLaenge ?? 500) : '' };
    default:
      return { fehler: `hat den unbekannten Fragetyp „${frage.typ}“` };
  }
}

// Geht alle Fragen der Reihe nach durch, so wie die befragte Person sie erlebt.
//   antworten  nur die Antworten, die zum Ablauf passen (übersprungene Fragen fallen weg)
//   ablauf     die Fragen, die diese Person zu sehen bekommt, in der richtigen Reihenfolge
//   probleme   Fragen im Ablauf, die noch fehlen oder falsch beantwortet sind
// "automatisch": Bleibt bei einer Frage nur eine Antwort übrig, wird sie nicht gestellt, sondern gleich eingetragen.
export function durchlaufen(fragen, eingabe = {}) {
  const antworten = {};
  const ablauf = [];
  const probleme = [];
  for (const frage of fragen) {
    if (frage.archiv) continue; // nur noch für alte Antworten im Auswertungszentrum
    if (frage.wenn && !erfuellt(frage.wenn, antworten)) continue;
    const optionen = sichtbareOptionen(frage, antworten);
    if (frage.optionen && optionen.length === 0) continue;
    if (frage.automatisch && optionen.length === 1) {
      antworten[frage.id] = optionen[0];
      continue;
    }
    ablauf.push(frage);
    const { wert, fehler } = wertPruefen(frage, eingabe[frage.id], optionen);
    if (fehler) probleme.push({ frage, fehler });
    else antworten[frage.id] = wert;
  }
  return { antworten, ablauf, probleme };
}

// Fragetext passend zu den bisherigen Antworten.
//   textWenn     [{ wenn: Bedingung, text }]: der erste passende Text ersetzt den normalen
//   platzhalter  { frage, werte: { Antwort: { markt: '…', … } } }: füllt {markt} usw. passend zur Antwort
//                auf die genannte Frage (so kommen die Preise der Sekundärforschung zum Lieblingsprodukt in die Frage)
//                "frage" kann auch eine Liste sein, z. B. ['favorit', 'konkurrent']: Dann heißt der Schlüssel
//                in "werte" „XXL-Mauspad | Anbieter ohne eigenes Design“ (Antworten mit " | " verbunden)
//                Mit betrag: 'zahlung' gibt es zusätzlich {betrag} (der eingetippte Betrag) und
//                {differenz} (Abstand zwischen diesem Betrag und unserem Preis, Feld "preisWert")
export function platzhalterSchluessel(platzhalter, antworten) {
  return [].concat(platzhalter.frage).map((id) => antworten[id]).join(' | ');
}

function fuellen(text, frage, antworten) {
  if (!text || !frage.platzhalter) return text;
  const { platzhalter } = frage;
  const werte = { ...(platzhalter.werte[platzhalterSchluessel(platzhalter, antworten)] ?? {}) };
  const betrag = antworten[platzhalter.betrag];
  if (typeof betrag === 'number') {
    werte.betrag = euro(betrag);
    if (typeof werte.preisWert === 'number') werte.differenz = euro(Math.round(Math.abs(werte.preisWert - betrag) * 100) / 100);
  }
  return text.replace(/\{(\w+)\}/g, (ganz, name) => (typeof werte[name] === 'string' ? werte[name] : ganz));
}

export function frageText(frage, antworten) {
  const passend = frage.textWenn?.find((t) => erfuellt(t.wenn, antworten));
  return fuellen(passend?.text ?? frage.text, frage, antworten);
}

export function hinweisText(frage, antworten) {
  return fuellen(frage.hinweis, frage, antworten);
}
