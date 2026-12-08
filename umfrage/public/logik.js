// Ablauf-Logik der Umfrage: Welche Fragen und Antworten jemand sieht, hängt von seinen bisherigen Antworten ab.
// Diese Datei läuft im Browser (umfrage.js) UND auf dem Server (fragen.js prüft damit jede eingesandte Antwort).
// So zeigt der Browser nie eine Frage, die der Server nicht erwartet, und umgekehrt.
//
// Bedingungen sind einfache Daten (kein Code), damit sie als JSON in den Browser kommen:
//   { frage: 'zocken', ist: ['Nie'] }          Antwort (oder bei Mehrfachauswahl eine der Antworten) ist eine von diesen
//   { frage: 'zocken', nicht: ['Nie'] }        Frage beantwortet und keine der Antworten ist eine von diesen
//   { frage: 'favorit', beantwortet: true }    Frage wurde gestellt und beantwortet
//   { eine: [ ... ] }  /  { alle: [ ... ] }    oder / und
// Eine Frage, die übersprungen wurde, zählt immer als "nicht erfüllt".

export function erfuellt(bedingung, antworten) {
  if (!bedingung) return true;
  if (bedingung.alle) return bedingung.alle.every((b) => erfuellt(b, antworten));
  if (bedingung.eine) return bedingung.eine.some((b) => erfuellt(b, antworten));
  const wert = antworten[bedingung.frage];
  const liste = Array.isArray(wert) ? wert : wert == null || wert === '' ? [] : [wert];
  if (liste.length === 0) return false;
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
function fuellen(text, frage, antworten) {
  if (!text || !frage.platzhalter) return text;
  const werte = frage.platzhalter.werte[antworten[frage.platzhalter.frage]] ?? {};
  return text.replace(/\{(\w+)\}/g, (ganz, name) => werte[name] ?? ganz);
}

export function frageText(frage, antworten) {
  const passend = frage.textWenn?.find((t) => erfuellt(t.wenn, antworten));
  return fuellen(passend?.text ?? frage.text, frage, antworten);
}

export function hinweisText(frage, antworten) {
  return fuellen(frage.hinweis, frage, antworten);
}
