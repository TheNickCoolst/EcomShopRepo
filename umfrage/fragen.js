// Alle Fragen der Umfrage stehen hier. Wer hier etwas ändert, ändert Umfrage UND Auswertung.
//
// Fragetypen:
//   einfach   – genau eine Antwort (Tippen geht direkt zur nächsten Frage)
//   mehrfach  – mehrere Antworten; "exklusiv" ist die Antwort, die alle anderen abwählt (z. B. "Keins davon")
//   skala     – 1 bis 5, mit Beschriftung links (min) und rechts (max)
//   kontrolle – Aufmerksamkeits-Check: wer nicht "richtig" wählt, zählt in der Auswertung nicht mit
//   text      – offene Frage, freiwillig
//   zahl      – Betrag in Euro zum Eintippen (zwischen min und max)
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
//               auf die genannte Frage. Im Text stehen dafür {produkt}, {markt}, {lootlager}, {quellen}, {stand}
//   betrag      zusätzlich {betrag} (eingetippter Betrag der genannten Frage) und {differenz} (Abstand zu unserem Preis)
//   sekundaerKonkurrenz  Preis oder Kundenbewertungen zum selben Angebot aus sekundaer.js,
//               passend zu Lieblingsprodukt und Art des Vergleichs ("konkurrent").
//   gefragt     kurze Erklärung fürs Auswertungszentrum, wer die Frage bekommt
//   archiv      Frage aus einer früheren Fassung: wird nicht mehr gestellt, alte Antworten bleiben auswertbar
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
// Unser Preis je Produkt (aus sekundaer.js). Damit vergleicht die Umfrage den eingetippten Betrag.
const unserPreis = { je: 'favorit', werte: Object.fromEntries(marktProdukte.map((p) => [p.umfrageOption, p.unserPreis])) };
const budgetPasst = { frage: 'zahlung', mindestens: unserPreis };
const budgetZuKlein = { frage: 'zahlung', kleiner: unserPreis };
const kaufenNein = { frage: 'vergleich', ist: ['Eher nicht', 'Nein'] };
const kaufenJa = { frage: 'vergleich', ist: ['Ja, sicher', 'Eher ja'] };

// Konkurrenz-Check: Mit welcher Art Mitbewerber wird verglichen?
// Wem Qualität oder Design am wichtigsten ist, bekommt ein Produkt OHNE eigenes Design (z. B. Razer),
// allen anderen einen günstigeren Anbieter MIT eigenem Design (z. B. Amazon). Hat das Lieblingsprodukt
// nur eine der beiden Arten in sekundaer.js, kommt diese.
const GUENSTIG = 'Günstigerer Anbieter mit eigenem Design';
const OHNE_DESIGN = 'Anbieter ohne eigenes Design';
const artName = { guenstig: GUENSTIG, ohneDesign: OHNE_DESIGN };
const produkteMit = (art) => marktProdukte.filter((p) => p.umfrage?.konkurrenz?.some((k) => k.art === art)).map((p) => p.umfrageOption);
const qualitaetOderDesign = ['Gute Qualität', 'Cooles Design'];
const konkurrentWenn = {
  [GUENSTIG]: { alle: [
    { frage: 'favorit', ist: produkteMit('guenstig') },
    { eine: [{ frage: 'kaufgrund', nicht: qualitaetOderDesign }, { frage: 'favorit', nicht: produkteMit('ohneDesign') }] },
  ] },
  [OHNE_DESIGN]: { alle: [
    { frage: 'favorit', ist: produkteMit('ohneDesign') },
    { eine: [{ frage: 'kaufgrund', ist: qualitaetOderDesign }, { frage: 'favorit', nicht: produkteMit('guenstig') }] },
  ] },
};

// Preisvergleich aus der Sekundärforschung, je Produkt (Schlüssel = Antwort bei "produkte").
const euro = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const produktTexte = Object.fromEntries(marktProdukte.filter((p) => p.umfrage).map((p) => [p.umfrageOption, { produkt: p.umfrage.produkt }]));
export const marktVergleich = Object.fromEntries(marktProdukte.filter((p) => p.umfrage).map((p) => [p.umfrageOption, {
  produkt: p.umfrage.produkt,
  preisWert: p.unserPreis,
  markt: p.umfrage.markt,
  lootlager: p.umfrage.lootlager.replaceAll('{preis}', euro.format(p.unserPreis)),
  quellen: p.umfrage.quellen.join(', '),
  angebote: p.mitbewerber.filter((m) => p.umfrage.quellen.includes(m.anbieter)).map((m) => ({
    anbieter: m.anbieter, produkt: m.produkt, preis: m.preisText ?? (m.preis == null ? 'Preis unbekannt' : euro.format(m.preis)), quelle: m.quelle,
  })),
  stand,
}]));

// Konkurrenz-Check: Schlüssel „Produkt | Art des Vergleichs“. Der Preis kommt vom Mitbewerber-Eintrag in sekundaer.js.
export const konkurrenzVergleich = {};
const bewerteteVergleiche = [];
const kundenbewertungen = {};
for (const p of marktProdukte.filter((x) => x.umfrage?.konkurrenz)) {
  for (const k of p.umfrage.konkurrenz) {
    const treffer = p.mitbewerber.filter((m) => m.anbieter === k.anbieter && m.produkt === k.produkt);
    if (treffer.length !== 1 || typeof treffer[0].preis !== 'number') {
      throw new Error(`sekundaer.js: Für den Konkurrenz-Check bei ${p.name} gibt es „${k.anbieter}“ mit „${k.produkt}“ nicht genau einmal mit Preis.`);
    }
    const { preis, bewertung, quelle: url } = treffer[0];
    const schluessel = `${p.umfrageOption} | ${artName[k.art]}`;
    const quelle = `${k.anbieter}, ${k.produkt}`;
    konkurrenzVergleich[schluessel] = {
      satz: k.satz.replaceAll('{preis}', euro.format(preis)),
      // Unser Produkt ausdrücklich nennen („Bei LootLager bekommst du einen Headset-Halter …“), sonst klingt
      // „kostet er“ nach dem Produkt des Mitbewerbers. Steht der Satz schon so in sekundaer.js, diesen nehmen.
      lootlager: marktVergleich[p.umfrageOption].lootlager.startsWith('Bei LootLager bekommst du')
        ? marktVergleich[p.umfrageOption].lootlager
        : `Bei LootLager bekommst du ${p.umfrage.produkt} für ${euro.format(p.unserPreis)}`,
      schluss: preis < p.unserPreis ? 'Würdest du trotzdem bei uns kaufen?' : 'Würdest du eher bei uns kaufen?',
      quelle, url, stand,
    };
    if (bewertung) {
      kundenbewertungen[schluessel] = { anbieter: k.anbieter, bewertung, quelle, url, stand };
      bewerteteVergleiche.push({ alle: [
        { frage: 'favorit', ist: [p.umfrageOption] },
        { frage: 'konkurrent', ist: [artName[k.art]] },
      ] });
    }
  }
}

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
    id: 'design',
    kurz: 'Eigenes Design',
    typ: 'skala',
    wenn: zockt,
    gefragt: 'nur wer zockt. Steht vor den Produkten, damit die Produktfrage darauf eingehen kann',
    text: 'Wie wichtig ist dir ein eigenes Design bei Gaming-Zubehör?',
    varianten: {
      noah: 'Wie wichtig ist es dir, dass dein Gaming-Zubehör ein eigenes Design hat?',
      luca: 'Eigenes Design auf deinem Gaming-Zubehör: Wie wichtig ist dir das?',
    },
    min: 'egal',
    max: 'sehr wichtig',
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
    }, {
      wenn: { frage: 'design', kleiner: 3 },
      text: 'Eigenes Design ist dir nicht so wichtig. Würdest du dir trotzdem eins davon mit eigenem Design holen?',
      varianten: {
        noah: 'Design ist dir eher egal. Gibt es trotzdem etwas, das du mit eigenem Design kaufen würdest?',
        luca: 'Auch wenn dir Design nicht so wichtig ist: Wäre hier trotzdem etwas für dich dabei?',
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
    // Erste Fassung: Preisspannen nur zum Mauspad. Wird nicht mehr gefragt (jetzt "zahlung"),
    // bleibt aber für die alten Antworten im Auswertungszentrum und in der CSV.
    id: 'preis',
    kurz: 'Preis Mauspad (alt)',
    typ: 'einfach',
    archiv: true,
    gefragt: 'nur in der ersten Fassung der Umfrage (alte Antworten). Jetzt wird der Betrag eingetippt, siehe „Zahlungsbereitschaft“',
    text: 'Wie viel würdest du für ein XXL-Mauspad mit deinem eigenen Design zahlen?',
    optionen: ['bis 15 €', '16–25 €', '26–35 €', 'mehr als 35 €'],
  },
  {
    // Zahlungsbereitschaft zum Lieblingsprodukt, als Betrag zum Eintippen.
    // Kommt VOR dem Preisvergleich, damit die Antwort nicht von unseren Preisen beeinflusst ist.
    // Die Leitfrage danach rechnet mit diesem Betrag.
    id: 'zahlung',
    kurz: 'Zahlungsbereitschaft',
    typ: 'zahl',
    wenn: { frage: 'favorit', beantwortet: true },
    gefragt: 'nur wer ein Lieblingsprodukt hat. Der Betrag wird eingetippt, die Frage nennt das Lieblingsprodukt',
    text: 'Wie viel würdest du höchstens für dein Lieblingsprodukt zahlen? (Betrag in Euro)',
    vorlage: 'Wie viel würdest du höchstens für {produkt} zahlen?',
    varianten: {
      noah: 'Was wäre dir {produkt} höchstens wert?',
      luca: 'Wie viel würdest du maximal für {produkt} ausgeben?',
    },
    textWenn: [{
      wenn: zocktNicht,
      text: 'Wie viel würdest du als Geschenk höchstens für {produkt} ausgeben?',
      varianten: {
        noah: 'Was wäre dir {produkt} als Geschenk höchstens wert?',
        luca: 'Als Geschenk: Wie viel würdest du maximal für {produkt} ausgeben?',
      },
    }],
    sekundaer: 'favorit',
    hinweis: 'Betrag in Euro eintippen. Es gibt kein Richtig oder Falsch.',
    min: 0,
    max: 500,
    preise: unserPreis,
  },
  {
    // Leitfrage: Ist es sinnvoll, den Onlineshop so einzurichten?
    // Sekundärforschung in der Umfrage: Alle sehen die Preise der Mitbewerber zu ihrem Lieblingsprodukt
    // (aus sekundaer.js, Feld "umfrage") und unseren Preis, verglichen mit dem Betrag, der gerade eingetippt wurde.
    id: 'vergleich',
    kurz: 'Kaufabsicht',
    typ: 'einfach',
    wenn: { frage: 'favorit', beantwortet: true },
    gefragt: 'nur wer ein Lieblingsprodukt hat. Gezeigt werden die Preise der Mitbewerber zu diesem Produkt, unser Preis und ob er ins eingetippte Budget passt',
    text: 'Preise der Mitbewerber (Sekundärforschung), unser Preis und das eigene Budget: Würdest du bei LootLager bestellen?',
    vorlage: '{markt}. {lootlager}. Würdest du bei uns bestellen?',
    varianten: {
      noah: 'Kurzer Preisvergleich: {markt}. {lootlager}. Würdest du bei uns bestellen?',
      luca: 'Zum Vergleich: {markt}. {lootlager}. Würdest du bei uns bestellen?',
    },
    textWenn: [{
      wenn: budgetPasst,
      text: '{markt}. {lootlager}, das passt in dein Budget von {betrag}. Würdest du bei uns bestellen?',
      varianten: {
        noah: 'Kurzer Preisvergleich: {markt}. {lootlager}, also im Rahmen deiner {betrag}. Würdest du bei uns bestellen?',
        luca: 'Zum Vergleich: {markt}. {lootlager}, das liegt in deinem Budget von {betrag}. Würdest du bei uns bestellen?',
      },
    }, {
      wenn: budgetZuKlein,
      text: '{markt}. {lootlager}, also {differenz} mehr, als du zahlen würdest. Würdest du trotzdem bei uns bestellen?',
      varianten: {
        noah: 'Kurzer Preisvergleich: {markt}. {lootlager}, das sind {differenz} über deinem Budget. Würdest du trotzdem bei uns bestellen?',
        luca: 'Zum Vergleich: {markt}. {lootlager}, also {differenz} mehr als deine {betrag}. Würdest du trotzdem bei uns bestellen?',
      },
    }],
    sekundaer: 'favorit',
    betrag: 'zahlung',
    hinweis: 'Sekundärforschung · Suchergebnisse vom {stand}',
    optionen: ['Ja, sicher', 'Eher ja', 'Eher nicht', 'Nein'],
  },
  {
    id: 'hindernis',
    kurz: 'Grund dagegen',
    typ: 'einfach',
    wenn: kaufenNein,
    gefragt: 'nur wer bei der Kaufabsicht „Eher nicht“ oder „Nein“ gewählt hat. „Zu teuer“ steht nur da, wenn unser Preis über dem eingetippten Budget liegt',
    text: 'Was hält dich am ehesten davon ab?',
    varianten: {
      noah: 'Woran liegt es vor allem, dass du eher nicht bestellen würdest?',
      luca: 'Schade! Was ist der Hauptgrund?',
    },
    textWenn: [{
      wenn: budgetPasst,
      text: 'Der Preis passt in dein Budget. Was hält dich dann ab?',
      varianten: {
        noah: 'Am Preis liegt es nicht, der passt zu deinem Budget. Woran dann?',
        luca: 'Der Preis wäre okay für dich. Was ist dann der Hauptgrund?',
      },
    }],
    optionWenn: { 'Zu teuer': budgetZuKlein },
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
    textWenn: [{
      wenn: zocktNicht,
      text: 'Hast du schon mal Gaming-Zubehör gekauft, z. B. als Geschenk? Wenn ja, wo?',
      varianten: {
        noah: 'Wo hast du Gaming-Zubehör gekauft, z. B. als Geschenk?',
        luca: 'Schon mal Gaming-Zubehör verschenkt? Wo hast du es gekauft?',
      },
    }],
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
    // Wird nie angezeigt: bestimmt automatisch, mit welcher Art Mitbewerber der Konkurrenz-Check vergleicht
    // (die Bedingungen lassen immer genau eine Antwort übrig). Steht in den Antworten, damit man im Zentrum
    // die Ergebnisse nach Art des Vergleichs trennen kann.
    id: 'konkurrent',
    kurz: 'Verglichen mit',
    typ: 'einfach',
    wenn: { frage: 'favorit', beantwortet: true },
    gefragt: 'wird nicht gestellt, sondern automatisch bestimmt: wem Qualität oder Design am wichtigsten ist, ein Produkt ohne eigenes Design, sonst ein günstigerer Anbieter mit eigenem Design',
    text: 'Mit welcher Art Mitbewerber wurde im Konkurrenz-Check verglichen?',
    optionen: [GUENSTIG, OHNE_DESIGN],
    optionWenn: konkurrentWenn,
    automatisch: true,
  },
  {
    // Sekundärforschung in der Umfrage: ein echter Mitbewerber mit Preis aus sekundaer.js ("konkurrenz"),
    // passend zum Lieblingsprodukt und zu dem, was beim Kauf am wichtigsten ist.
    id: 'konkurrenz',
    kurz: 'Konkurrenz-Check',
    typ: 'einfach',
    wenn: { frage: 'konkurrent', beantwortet: true },
    gefragt: 'nur wer ein Lieblingsprodukt hat. Genannt wird ein echter Mitbewerber mit Preis aus der Sekundärforschung: wem Qualität oder Design am wichtigsten ist, ein Produkt ohne eigenes Design, sonst ein günstigerer Anbieter',
    text: 'Ein echter Mitbewerber (Sekundärforschung) mit Preis gegen LootLager: Würdest du bei uns kaufen?',
    vorlage: '{satz}. {lootlager}. {schluss}',
    varianten: {
      noah: 'Noch ein Vergleich: {satz}. {lootlager}. {schluss}',
      luca: 'Letzter Preis-Check: {satz}. {lootlager}. {schluss}',
    },
    textWenn: [
      { wenn: { frage: 'kaufgrund', ist: ['Niedriger Preis'] }, text: 'Dir ist ein niedriger Preis am wichtigsten. {satz}. {lootlager}. {schluss}' },
      { wenn: { frage: 'kaufgrund', ist: ['Gute Qualität'] }, text: 'Dir ist gute Qualität am wichtigsten. {satz}. {lootlager}. {schluss}' },
      { wenn: { frage: 'kaufgrund', ist: ['Cooles Design'] }, text: 'Dir ist cooles Design am wichtigsten. {satz}. {lootlager}. {schluss}' },
    ],
    sekundaerKonkurrenz: konkurrenzVergleich,
    hinweis: '{quelle} · Suchergebnis vom {stand}',
    optionen: ['Ja, sicher', 'Eher ja', 'Eher nicht', 'Nein'],
  },
  {
    id: 'bewertung',
    kurz: 'Einfluss der Bewertungen',
    typ: 'einfach',
    wenn: { eine: bewerteteVergleiche },
    gefragt: 'nur wenn zum gezeigten Konkurrenzangebot Kundenbewertungen vorliegen',
    text: 'Wie verändern die Kundenbewertungen des Konkurrenzangebots deine Kaufentscheidung?',
    vorlage: 'Wie verändern diese Bewertungen für das Angebot von {anbieter} deine Entscheidung?',
    varianten: {
      noah: 'Was ändern diese Bewertungen für das Angebot von {anbieter} an deiner Wahl?',
      luca: 'Wie beeinflussen diese Bewertungen für das Angebot von {anbieter} deine Kaufentscheidung?',
    },
    sekundaerKonkurrenz: kundenbewertungen,
    hinweis: '{quelle} · Suchergebnis vom {stand}',
    optionen: ['Ich tendiere jetzt eher zu LootLager', 'An meiner Entscheidung ändert sich nichts', 'Ich tendiere jetzt eher zum anderen Anbieter', 'Kann ich nicht einschätzen'],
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
    }, {
      wenn: { frage: 'hindernis', ist: ['Etwas anderes'] },
      text: 'Du hast „Etwas anderes“ gewählt: Was hält dich ab, und was müssten wir besser machen?',
      varianten: {
        noah: 'Was genau hält dich ab, und was könnten wir besser machen?',
        luca: 'Erzähl mal: Was hält dich ab, und was sollten wir ändern?',
      },
    }, {
      wenn: kaufenNein,
      text: 'Was müssten wir ändern, damit du doch bei LootLager bestellst?',
      varianten: {
        noah: 'Was müsste LootLager anders machen, damit du doch bestellst?',
        luca: 'Was würde dich doch noch überzeugen, bei uns zu bestellen?',
      },
    }, {
      wenn: kaufenJa,
      text: 'Was sollten wir noch bieten, damit du wirklich bei uns bestellst?',
      varianten: {
        noah: 'Was würde dich endgültig überzeugen, bei LootLager zu bestellen?',
        luca: 'Fast überzeugt? Was sollten wir noch bieten?',
      },
    }],
    hinweis: 'Freiwillig. Zum Beispiel ein Produkt, das dir fehlt, ein Rabatt oder etwas ganz anderes',
    maxLaenge: 500,
  },
];

export const kontrollfragen = fragen.filter((f) => f.typ === 'kontrolle');
export const kontrollfrage = kontrollfragen[0];

// Fassung für den Browser: ohne die richtige Antwort der Kontrollfrage und ohne Notizen fürs Zentrum,
// mit der Formulierung der jeweiligen Version und den Preisen aus der Sekundärforschung.
export function oeffentlicheFragen(versionId) {
  return fragen.filter((f) => !f.archiv).map(({ richtig, kurz, varianten, vorlage, gefragt, preise, sekundaer, sekundaerKonkurrenz, betrag, textWenn, ...rest }) => ({
    ...rest,
    text: varianten?.[versionId] ?? vorlage ?? rest.text,
    ...(textWenn && { textWenn: textWenn.map((t) => ({ wenn: t.wenn, text: t.varianten?.[versionId] ?? t.text })) }),
    ...(sekundaer && { platzhalter: { frage: sekundaer, werte: betrag ? marktVergleich : produktTexte, ...(betrag && { betrag }) } }),
    ...(sekundaerKonkurrenz && { platzhalter: { frage: ['favorit', 'konkurrent'], werte: sekundaerKonkurrenz } }),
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
    if (!ziel || ziel.archiv) fehler(`${wo} bezieht sich auf „${b.frage}“, die Frage gibt es weiter oben nicht.`);
    const erlaubt = ziel.typ === 'skala' ? [1, 2, 3, 4, 5] : ziel.optionen ?? [];
    for (const option of [...(b.ist ?? []), ...(b.nicht ?? [])]) {
      if (!erlaubt.includes(option)) fehler(`${wo}: „${option}“ ist keine Antwort von „${b.frage}“.`);
    }
    for (const grenze of [b.kleiner, b.mindestens].filter((g) => g != null)) {
      if (!['skala', 'zahl'].includes(ziel.typ)) fehler(`${wo}: „${b.frage}“ hat keine Zahl als Antwort.`);
      if (typeof grenze === 'object') {
        const je = bekannt.get(grenze.je);
        if (!je) fehler(`${wo}: „${grenze.je}“ steht nicht weiter oben.`);
        for (const option of je.optionen) if (typeof grenze.werte[option] !== 'number') fehler(`${wo}: Preis für „${option}“ fehlt.`);
      }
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
    if (f.betrag && bekannt.get(f.betrag)?.typ !== 'zahl') fehler(`„${f.id}“ (betrag): „${f.betrag}“ ist keine Zahl-Frage weiter oben.`);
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
  for (const p of marktProdukte.filter((x) => x.umfrage)) {
    if (!p.umfrage.konkurrenz?.length) fehler(`sekundaer.js: Bei ${p.name} fehlt umfrage.konkurrenz.`);
    for (const k of p.umfrage.konkurrenz ?? []) if (!artName[k.art]) fehler(`sekundaer.js: unbekannte Art „${k.art}“ bei ${p.name}.`);
  }
  for (const p of marktProdukte.filter((x) => x.umfrage && !x.umfrage.produkt)) fehler(`sekundaer.js: Bei ${p.name} fehlt umfrage.produkt.`);
  if (fragen.at(-1).wenn) fehler('Die letzte Frage muss immer kommen, dort steht der Knopf „Absenden“.');
  for (const p of marktProdukte.filter((x) => x.umfrage)) {
    for (const name of p.umfrage.quellen) {
      if (!p.mitbewerber.some((m) => m.anbieter === name)) fehler(`sekundaer.js: „${name}“ steht bei ${p.name} nicht unter den Mitbewerbern.`);
    }
  }
})();
