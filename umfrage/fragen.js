// Alle Fragen der Umfrage stehen hier. Wer hier etwas ändert, ändert Umfrage UND Auswertung.
//
// Fragetypen:
//   einfach   – genau eine Antwort (Tippen geht direkt zur nächsten Frage)
//   mehrfach  – mehrere Antworten; "exklusiv" ist die Antwort, die alle anderen abwählt (z. B. "Keins davon")
//   skala     – 1 bis 5, mit Beschriftung links (min) und rechts (max)
//   kontrolle – Aufmerksamkeits-Check: wer nicht "richtig" wählt, zählt in der Auswertung nicht mit
//   text      – offene Frage, freiwillig
//
// "varianten": leicht andere Formulierung der Frage für einzelne Versionen (siehe versionen.js).
// Nur der Fragetext ändert sich. Die Antworten bleiben gleich, damit das Team-Zentrum alles zusammenzählen kann.
// "text" ist die Fassung von Nick und die, die im Auswertungszentrum steht.
// "kurz" ist die Kurzbezeichnung der Frage für Tabellen und Menüs im Auswertungszentrum.
//
// Die Fragen passen sich den Antworten an (Filterfragen). Die Regeln stehen als Daten bei der Frage,
// ausgewertet werden sie in public/logik.js (im Browser und auf dem Server gleich):
//   wenn        die Frage kommt nur, wenn die Bedingung stimmt, z. B. { frage: 'zocken', nicht: ['Nie'] }
//   optionWenn  einzelne Antworten nur zeigen, wenn die Bedingung stimmt
//   optionenAus nur die Antworten zeigen, die bei einer früheren Frage gewählt wurden
//   automatisch bleibt nur eine Antwort übrig, wird sie eingetragen und die Frage übersprungen
//   textWenn    anderer Fragetext, wenn die Bedingung stimmt: [{ wenn, text, varianten }]
//   sekundaer   die Frage bekommt die Preise der Mitbewerber aus sekundaer.js, passend zur Antwort
//               auf die genannte Frage. Im Text stehen dafür {markt}, {lootlager}, {quellen}, {stand}
//   gefragt     kurze Erklärung fürs Auswertungszentrum, wer die Frage bekommt
// Eine Bedingung darf sich nur auf Fragen beziehen, die weiter oben stehen.
//
// Achtung: Wenn die Umfrage schon läuft, keine Antworttexte mehr ändern.
// Die Auswertung zählt nach dem genauen Text, alte Antworten würden sonst nicht mehr passen.
import { durchlaufen } from './public/logik.js';
import { produkte as marktProdukte, stand } from './sekundaer.js';

const zocktNicht = { frage: 'zocken', ist: ['Nie'] };
const zockt = { frage: 'zocken', nicht: ['Nie'] };
// Mauspad und Keycaps braucht nur, wer am PC spielt. Controller-Skins gibt es nur für Konsolen.
// Wer selbst nicht zockt, sieht alle Produkte (als Geschenk).
const amPc = { eine: [zocktNicht, { frage: 'plattform', ist: ['PC'] }] };
const anKonsole = { eine: [zocktNicht, { frage: 'plattform', ist: ['PlayStation', 'Xbox', 'Nintendo Switch'] }] };
const favoritIst = (produkt) => ({ frage: 'favorit', ist: [produkt] });

export const fragen = [
  {
    id: 'alter',
    kurz: 'Alter',
    typ: 'einfach',
    text: 'Wie alt bist du?',
    varianten: {
      noah: 'Zu welcher Altersgruppe gehörst du?',
      luca: 'Zuerst kurz zu dir: Wie alt bist du?',
    },
    optionen: ['unter 16', '16–20', '21–25', '26–30', 'über 30'],
  },
  {
    id: 'zocken',
    kurz: 'Zocken',
    typ: 'einfach',
    text: 'Wie oft zockst du?',
    varianten: {
      noah: 'Wie häufig spielst du Videospiele?',
      luca: 'Wie oft sitzt du in einer normalen Woche am Zocken?',
    },
    optionen: ['Täglich', 'Mehrmals pro Woche', 'Etwa einmal pro Woche', 'Seltener', 'Nie'],
  },
  {
    id: 'plattform',
    kurz: 'Plattform',
    typ: 'mehrfach',
    wenn: zockt,
    gefragt: 'nur wer zockt',
    text: 'Worauf spielst du?',
    varianten: {
      noah: 'Auf welchen Geräten spielst du?',
      luca: 'Womit zockst du?',
    },
    hinweis: 'Mehrere Antworten möglich',
    // "Gar nicht" gab es in der ersten Fassung. Wer nicht zockt, bekommt die Frage jetzt gar nicht erst.
    optionen: ['PC', 'PlayStation', 'Xbox', 'Nintendo Switch', 'Handy', 'Gar nicht'],
    ausgeblendet: ['Gar nicht'],
    exklusiv: 'Gar nicht',
  },
  {
    id: 'produkte',
    kurz: 'Produkte',
    typ: 'mehrfach',
    gefragt: 'alle, aber nur die Produkte, die zur Plattform passen (Mauspad und Keycaps nur mit PC, Controller-Skin nur mit Konsole). Wer nicht zockt, sieht alle und wird nach einem Geschenk gefragt',
    text: 'Welche Produkte würdest du dir mit eigenem Design holen?',
    varianten: {
      noah: 'Welche dieser Produkte würdest du mit deinem eigenen Design kaufen?',
      luca: 'Stell dir vor, du kannst das Design selbst bestimmen: Was davon würdest du bestellen?',
    },
    textWenn: [{
      wenn: zocktNicht,
      text: 'Du zockst selbst nicht. Würdest du eins davon mit eigenem Design verschenken?',
      varianten: {
        noah: 'Auch ohne selbst zu spielen: Welches dieser Produkte mit eigenem Design würdest du verschenken?',
        luca: 'Du zockst nicht, aber vielleicht jemand, den du kennst: Was davon würdest du verschenken?',
      },
    }],
    hinweis: 'Mehrere Antworten möglich',
    optionen: [
      'XXL-Mauspad',
      'Controller-Skin',
      'Custom Keycaps',
      'LED-Schild mit Namen',
      'Headset-Halter',
      'Keins davon',
    ],
    optionWenn: {
      'XXL-Mauspad': amPc,
      'Custom Keycaps': amPc,
      'Controller-Skin': anKonsole,
    },
    exklusiv: 'Keins davon',
  },
  {
    // Wer mehrere Produkte will, sagt hier, welches zuerst. Danach geht es nur noch um dieses Produkt.
    // Wer nur eins gewählt hat, bekommt die Frage nicht, das Produkt wird automatisch eingetragen.
    id: 'favorit',
    kurz: 'Lieblingsprodukt',
    typ: 'einfach',
    gefragt: 'nur wer mindestens ein Produkt will. Bei genau einem Produkt wird es automatisch eingetragen',
    text: 'Welches davon würdest du dir als Erstes holen?',
    varianten: {
      noah: 'Welches dieser Produkte würdest du zuerst kaufen?',
      luca: 'Und wenn du nur eins davon nehmen dürftest?',
    },
    textWenn: [{
      wenn: zocktNicht,
      text: 'Welches davon würdest du am ehesten verschenken?',
      varianten: {
        noah: 'Welches dieser Produkte würdest du am liebsten verschenken?',
        luca: 'Und wenn du nur eins davon verschenken dürftest?',
      },
    }],
    optionen: ['XXL-Mauspad', 'Controller-Skin', 'Custom Keycaps', 'LED-Schild mit Namen', 'Headset-Halter'],
    optionenAus: 'produkte',
    automatisch: true,
  },
  {
    id: 'design',
    kurz: 'Eigenes Design',
    typ: 'skala',
    wenn: zockt,
    gefragt: 'nur wer zockt',
    text: 'Wie wichtig ist dir ein eigenes Design bei Gaming-Zubehör?',
    varianten: {
      noah: 'Wie wichtig ist es dir, dass dein Gaming-Zubehör ein eigenes Design hat?',
      luca: 'Eigenes Design auf deinem Gaming-Zubehör: Wie wichtig ist dir das?',
    },
    min: 'egal',
    max: 'sehr wichtig',
  },
  // Zahlungsbereitschaft: Jeder bekommt nur die Preisfrage zu seinem Lieblingsprodukt.
  // "unsereSpanne" ist die Antwort, in der unser Preis liegt (für die Kernaussage im Auswertungszentrum).
  {
    id: 'preis',
    kurz: 'Preis Mauspad',
    typ: 'einfach',
    wenn: favoritIst('XXL-Mauspad'),
    gefragt: 'nur wer als Erstes ein XXL-Mauspad will',
    text: 'Wie viel würdest du für ein XXL-Mauspad mit deinem eigenen Design zahlen?',
    varianten: {
      noah: 'Was wäre dir ein XXL-Mauspad mit deinem eigenen Design wert?',
      luca: 'Ein XXL-Mauspad mit deinem eigenen Motiv: Wie viel würdest du höchstens ausgeben?',
    },
    optionen: ['bis 15 €', '16–25 €', '26–35 €', 'mehr als 35 €'],
    unsereSpanne: '16–25 €',
  },
  {
    id: 'preis_skin',
    kurz: 'Preis Controller-Skin',
    typ: 'einfach',
    wenn: favoritIst('Controller-Skin'),
    gefragt: 'nur wer als Erstes einen Controller-Skin will',
    text: 'Wie viel würdest du für einen Controller-Skin mit deinem eigenen Design zahlen?',
    varianten: {
      noah: 'Was wäre dir ein Controller-Skin mit deinem eigenen Design wert?',
      luca: 'Ein Controller-Skin mit deinem eigenen Motiv: Wie viel würdest du höchstens ausgeben?',
    },
    optionen: ['bis 10 €', '11–15 €', '16–20 €', 'mehr als 20 €'],
    unsereSpanne: '11–15 €',
  },
  {
    id: 'preis_keycaps',
    kurz: 'Preis Keycaps',
    typ: 'einfach',
    wenn: favoritIst('Custom Keycaps'),
    gefragt: 'nur wer als Erstes Custom Keycaps will',
    text: 'Wie viel würdest du für 4 Keycaps mit deinem Gamertag oder Logo zahlen?',
    varianten: {
      noah: 'Was wären dir 4 Keycaps mit deinem Gamertag oder Logo wert?',
      luca: '4 Keycaps mit deinem Gamertag oder Logo: Wie viel würdest du höchstens ausgeben?',
    },
    optionen: ['bis 10 €', '11–20 €', '21–30 €', 'mehr als 30 €'],
    unsereSpanne: '11–20 €',
  },
  {
    id: 'preis_led',
    kurz: 'Preis LED-Schild',
    typ: 'einfach',
    wenn: favoritIst('LED-Schild mit Namen'),
    gefragt: 'nur wer als Erstes ein LED-Schild will',
    text: 'Wie viel würdest du für ein LED-Schild mit deinem Namen zahlen?',
    varianten: {
      noah: 'Was wäre dir ein LED-Schild mit deinem Namen wert?',
      luca: 'Ein LED-Schild mit deinem Namen: Wie viel würdest du höchstens ausgeben?',
    },
    optionen: ['bis 25 €', '26–50 €', '51–100 €', 'mehr als 100 €'],
    unsereSpanne: '26–50 €',
  },
  {
    id: 'preis_halter',
    kurz: 'Preis Headset-Halter',
    typ: 'einfach',
    wenn: favoritIst('Headset-Halter'),
    gefragt: 'nur wer als Erstes einen Headset-Halter will',
    text: 'Wie viel würdest du für einen Headset-Halter mit deinem Gamertag zahlen?',
    varianten: {
      noah: 'Was wäre dir ein Headset-Halter mit deinem Gamertag wert?',
      luca: 'Ein Headset-Halter mit deinem Gamertag: Wie viel würdest du höchstens ausgeben?',
    },
    optionen: ['bis 20 €', '21–30 €', '31–40 €', 'mehr als 40 €'],
    unsereSpanne: '21–30 €',
  },
  {
    // Leitfrage: Ist es sinnvoll, den Onlineshop so einzurichten?
    // Sekundärforschung in der Umfrage: Jeder sieht die Preise der Mitbewerber zu seinem Lieblingsprodukt
    // (aus sekundaer.js, Feld "umfrage") und unseren Preis. Erst danach, damit die Preisfrage davor unbeeinflusst bleibt.
    id: 'vergleich',
    kurz: 'Kaufabsicht',
    typ: 'einfach',
    wenn: { frage: 'favorit', beantwortet: true },
    gefragt: 'nur wer mindestens ein Produkt will. Gezeigt werden die Preise der Mitbewerber zum Lieblingsprodukt',
    text: 'Preise der Mitbewerber (Sekundärforschung) und unser Preis für das Lieblingsprodukt: Würdest du bei LootLager bestellen?',
    vorlage: '{markt}. {lootlager}. Würdest du bei uns bestellen?',
    varianten: {
      noah: 'Kurzer Preisvergleich: {markt}. {lootlager}. Würdest du bei uns bestellen?',
      luca: 'Zum Vergleich: {markt}. {lootlager}. Würdest du bei uns bestellen?',
    },
    sekundaer: 'favorit',
    hinweis: 'Preise aus unserer Recherche, Stand {stand}: {quellen}',
    optionen: ['Ja, sicher', 'Eher ja', 'Eher nicht', 'Nein'],
  },
  {
    id: 'hindernis',
    kurz: 'Grund dagegen',
    typ: 'einfach',
    wenn: { frage: 'vergleich', ist: ['Eher nicht', 'Nein'] },
    gefragt: 'nur wer bei der Kaufabsicht „Eher nicht“ oder „Nein“ gewählt hat',
    text: 'Was hält dich am ehesten davon ab?',
    varianten: {
      noah: 'Woran liegt es vor allem, dass du eher nicht bestellen würdest?',
      luca: 'Schade! Was ist der Hauptgrund?',
    },
    optionen: ['Zu teuer', 'Ich kenne den Shop nicht', 'Brauche ich nicht wirklich', 'Ich kaufe lieber bei Amazon & Co.', 'Etwas anderes'],
  },
  {
    id: 'kontrolle',
    kurz: 'Kontrollfrage',
    typ: 'kontrolle',
    text: 'Kurzer Aufmerksamkeits-Check: Bitte tippe auf „Lila“.',
    varianten: {
      noah: 'Kleiner Test, ob du noch dabei bist: Wähle bitte „Lila“.',
      luca: 'Nur zur Kontrolle: Tippe hier bitte auf „Lila“.',
    },
    optionen: ['Rot', 'Grün', 'Lila', 'Blau'],
    richtig: 'Lila',
  },
  {
    id: 'kaufort',
    kurz: 'Kaufort',
    typ: 'mehrfach',
    text: 'Wo kaufst du Gaming-Zubehör meistens?',
    varianten: {
      noah: 'Wo bestellst oder kaufst du dein Gaming-Zubehör normalerweise?',
      luca: 'Wo holst du dir dein Gaming-Zubehör am häufigsten?',
    },
    hinweis: 'Mehrere Antworten möglich',
    optionen: [
      'Amazon',
      'MediaMarkt oder Saturn',
      'Direkt bei Marken (z. B. Logitech, Razer)',
      'Etsy oder kleine Online-Shops',
      'Noch nie welches gekauft',
    ],
    exklusiv: 'Noch nie welches gekauft',
  },
  {
    // Steht nach "kaufort", damit die Frage zu jemandem passt, der noch nie Gaming-Zubehör gekauft hat.
    id: 'kaufgrund',
    kurz: 'Kaufgrund',
    typ: 'einfach',
    text: 'Was ist dir beim Kauf von Gaming-Zubehör am wichtigsten?',
    varianten: {
      noah: 'Worauf achtest du beim Kauf von Gaming-Zubehör am meisten?',
      luca: 'Wenn du Gaming-Zubehör kaufst: Was zählt für dich am meisten?',
    },
    textWenn: [{
      wenn: { frage: 'kaufort', ist: ['Noch nie welches gekauft'] },
      text: 'Und wenn du mal Gaming-Zubehör kaufst: Was wäre dir am wichtigsten?',
      varianten: {
        noah: 'Worauf würdest du beim ersten Kauf von Gaming-Zubehör am meisten achten?',
        luca: 'Falls du mal Gaming-Zubehör kaufst: Was würde für dich am meisten zählen?',
      },
    }],
    optionen: ['Niedriger Preis', 'Gute Qualität', 'Cooles Design', 'Schnelle Lieferung', 'Gute Bewertungen'],
  },
  {
    id: 'kontrolle2',
    kurz: 'Kontrollfrage 2',
    typ: 'kontrolle',
    text: 'Noch ein kurzer Check: Wie viele Beine hat eine Katze?',
    varianten: {
      noah: 'Zweiter Test, ob du noch dabei bist: Wie viele Beine hat eine Katze?',
      luca: 'Fast geschafft. Nur zur Kontrolle: Wie viele Beine hat eine Katze?',
    },
    optionen: ['2', '3', '4', '6'],
    richtig: '4',
  },
  {
    id: 'kanal',
    kurz: 'Werbekanal',
    typ: 'einfach',
    text: 'Wo würdest du am ehesten von einem neuen Gaming-Shop erfahren?',
    varianten: {
      noah: 'Über welchen Kanal würdest du einen neuen Gaming-Shop am ehesten entdecken?',
      luca: 'Wo müsste ein neuer Gaming-Shop auftauchen, damit du ihn bemerkst?',
    },
    optionen: ['TikTok', 'Instagram', 'YouTube', 'Twitch', 'Freunde', 'Google-Suche'],
  },
  {
    // Muss die letzte Frage bleiben und immer kommen (dort steht der Knopf "Absenden").
    id: 'wunsch',
    kurz: 'Wunsch',
    typ: 'text',
    text: 'Was müsste ein neuer Gaming-Shop bieten, damit du dort bestellst?',
    varianten: {
      noah: 'Was würde dich überzeugen, bei einem neuen Gaming-Shop zu bestellen?',
      luca: 'Was fehlt dir bei den Gaming-Shops, die du kennst?',
    },
    textWenn: [{
      wenn: { frage: 'produkte', ist: ['Keins davon'] },
      text: 'Keins unserer Produkte war dabei. Was für Gaming-Zubehör mit eigenem Design würdest du dir stattdessen holen?',
      varianten: {
        noah: 'Keins unserer Produkte hat gepasst. Welches Gaming-Zubehör mit eigenem Design hättest du gern?',
        luca: 'Nichts dabei für dich? Was sollten wir stattdessen mit eigenem Design anbieten?',
      },
    }],
    hinweis: 'Freiwillig. Zum Beispiel ein Produkt, das dir fehlt, ein Rabatt oder etwas ganz anderes',
    maxLaenge: 500,
  },
];

export const kontrollfragen = fragen.filter((f) => f.typ === 'kontrolle');
export const kontrollfrage = kontrollfragen[0];

// Preisvergleich aus der Sekundärforschung, je Produkt (Schlüssel = Antwort bei "produkte").
const euro = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
export const marktVergleich = Object.fromEntries(marktProdukte.filter((p) => p.umfrage).map((p) => [p.umfrageOption, {
  markt: p.umfrage.markt,
  lootlager: p.umfrage.lootlager.replaceAll('{preis}', euro.format(p.unserPreis)),
  quellen: p.umfrage.quellen.join(', '),
  stand,
}]));

// Fassung für den Browser: ohne die richtige Antwort der Kontrollfrage und ohne Notizen fürs Zentrum,
// mit der Formulierung der jeweiligen Version und den Preisen aus der Sekundärforschung.
export function oeffentlicheFragen(versionId) {
  return fragen.map(({ richtig, kurz, varianten, vorlage, gefragt, unsereSpanne, sekundaer, textWenn, ...rest }) => ({
    ...rest,
    text: varianten?.[versionId] ?? vorlage ?? rest.text,
    ...(textWenn && { textWenn: textWenn.map((t) => ({ wenn: t.wenn, text: t.varianten?.[versionId] ?? t.text })) }),
    ...(sekundaer && { platzhalter: { frage: sekundaer, werte: marktVergleich } }),
  }));
}

export function istGueltig(antworten) {
  return kontrollfragen.every((f) => antworten[f.id] === f.richtig);
}

// Prüft eine eingesandte Antwort. Gibt { antworten } zurück oder { fehler }.
// Fragen, die diese Person nach ihren Antworten nicht bekommen hat, fallen weg.
export function pruefeAntworten(eingang) {
  if (!eingang || typeof eingang !== 'object' || Array.isArray(eingang)) {
    return { fehler: 'Antworten fehlen' };
  }
  const { antworten, probleme } = durchlaufen(fragen, eingang);
  if (probleme.length) return { fehler: `Frage „${probleme[0].frage.id}“ ${probleme[0].fehler}` };
  return { antworten };
}

// --- Prüfung beim Start: Tippfehler in den Regeln fallen sofort auf, nicht erst bei einer Antwort ----------
(function regelnPruefen() {
  const fehler = (text) => { throw new Error(`fragen.js: ${text}`); };
  const bekannt = new Map();
  const bedingungPruefen = (b, wo) => {
    if (b.alle || b.eine) return (b.alle ?? b.eine).forEach((x) => bedingungPruefen(x, wo));
    const ziel = bekannt.get(b.frage);
    if (!ziel) fehler(`${wo} bezieht sich auf „${b.frage}“, die Frage gibt es weiter oben nicht.`);
    for (const option of [...(b.ist ?? []), ...(b.nicht ?? [])]) {
      if (!ziel.optionen?.includes(option)) fehler(`${wo}: „${option}“ ist keine Antwort von „${b.frage}“.`);
    }
    return undefined;
  };
  for (const f of fragen) {
    if (bekannt.has(f.id)) fehler(`Die id „${f.id}“ gibt es zweimal.`);
    if (f.wenn) bedingungPruefen(f.wenn, `„${f.id}“ (wenn)`);
    for (const t of f.textWenn ?? []) bedingungPruefen(t.wenn, `„${f.id}“ (textWenn)`);
    for (const [option, b] of Object.entries(f.optionWenn ?? {})) {
      if (!f.optionen.includes(option)) fehler(`„${f.id}“ (optionWenn): „${option}“ ist keine Antwort der Frage.`);
      bedingungPruefen(b, `„${f.id}“ (optionWenn)`);
    }
    if (f.optionenAus && !bekannt.has(f.optionenAus)) fehler(`„${f.id}“ (optionenAus): „${f.optionenAus}“ steht nicht weiter oben.`);
    if (f.unsereSpanne && !f.optionen.includes(f.unsereSpanne)) fehler(`„${f.id}“: unsereSpanne „${f.unsereSpanne}“ ist keine Antwort.`);
    if (f.sekundaer) {
      const quelle = bekannt.get(f.sekundaer);
      if (!quelle) fehler(`„${f.id}“ (sekundaer): „${f.sekundaer}“ steht nicht weiter oben.`);
      for (const option of quelle.optionen) {
        if (!marktVergleich[option]) fehler(`sekundaer.js: Beim Produkt „${option}“ fehlt das Feld "umfrage".`);
      }
    }
    if (f.typ === 'kontrolle' && (f.wenn || f.optionWenn)) fehler(`Die Kontrollfrage „${f.id}“ muss immer kommen.`);
    bekannt.set(f.id, f);
  }
  if (fragen.at(-1).wenn) fehler('Die letzte Frage muss immer kommen, dort steht der Knopf „Absenden“.');
  for (const p of marktProdukte.filter((x) => x.umfrage)) {
    for (const name of p.umfrage.quellen) {
      if (!p.mitbewerber.some((m) => m.anbieter === name)) fehler(`sekundaer.js: „${name}“ steht bei ${p.name} nicht unter den Mitbewerbern.`);
    }
  }
})();
