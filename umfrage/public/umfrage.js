// Umfrage im Browser: eine Frage pro Bildschirm, Antippen geht direkt weiter.
// Welche Fragen kommen, hängt von den Antworten ab. Die Regeln stehen in fragen.js,
// ausgewertet werden sie in logik.js, genau wie auf dem Server.
import { durchlaufen, sichtbareOptionen, frageText, hinweisText, wertPruefen, platzhalterSchluessel } from '/logik.js';

const SCHON_DABEI = 'lootlager-umfrage-erledigt';
// Welche Version der Umfrage das ist (nick, noah, luca), steht im <html>-Tag.
const VERSION = document.documentElement.dataset.version;
const app = document.getElementById('app');
const startKarte = document.getElementById('start');
const losKnopf = document.getElementById('los');

let fragen = [];
let aktuelle = null; // id der Frage, die gerade angezeigt wird
let startZeit = 0;
// Alles, was angetippt wurde. Was nach einer geänderten Antwort nicht mehr passt, filtert durchlaufen() heraus.
const antworten = {};

// Manche Fragen beziehen sich auf frühere Antworten (Lieblingsprodukt, eingetippter Betrag).
// Hier steht, worauf sich eine Antwort bezog, als sie gegeben wurde. Ändert sich das später
// (z. B. anderes Lieblingsprodukt nach "Zurück"), gilt die Antwort nicht mehr und wird neu gefragt.
const bezugBeim = {};
const bezugVon = (frage, bisher) => (frage.platzhalter
  ? JSON.stringify([platzhalterSchluessel(frage.platzhalter, bisher), bisher[frage.platzhalter.betrag] ?? null])
  : '');

// Der Weg durch die Umfrage, so wie er mit den bisherigen Antworten aussieht.
function stand() {
  for (let runde = 0; runde < 5; runde += 1) {
    const ergebnis = durchlaufen(fragen, antworten);
    const veraltet = ergebnis.ablauf.filter((f) => f.id in antworten && (bezugBeim[f.id] ?? '') !== bezugVon(f, ergebnis.antworten));
    if (veraltet.length === 0) return ergebnis;
    for (const f of veraltet) delete antworten[f.id];
  }
  return durchlaufen(fragen, antworten);
}

function speicherLesen(schluessel) {
  try { return localStorage.getItem(schluessel); } catch { return null; }
}
function speicherSchreiben(schluessel, wert) {
  try {
    if (wert == null) localStorage.removeItem(schluessel);
    else localStorage.setItem(schluessel, wert);
  } catch { /* privater Modus: egal */ }
}

function el(tag, klasse, text) {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text != null) e.textContent = text;
  return e;
}

// Kleine Tasten-Anzeige neben einer Antwort (nur am PC sichtbar): Zifferntaste wählt die Antwort.
function taste(nummer) {
  const t = el('span', 'taste', String(nummer));
  t.setAttribute('aria-hidden', 'true');
  return t;
}

// Liest einen eingetippten Betrag: "25", "24,99", "24.99 €". Gibt eine Zahl zurück oder null.
function betragLesen(text) {
  const sauber = String(text).replace(/€|\s/g, '').replace(',', '.');
  return /^\d{1,4}(\.\d{1,2})?$/.test(sauber) ? Number(sauber) : null;
}

function knopf(text, klasse = 'knopf') {
  const b = el('button', klasse, text);
  b.type = 'button';
  return b;
}

function quelle(text, url) {
  const link = el('a', 'quelle', text);
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

function rechercheHinweis(frage, bisher) {
  const { platzhalter } = frage;
  const daten = platzhalter?.werte[platzhalterSchluessel(platzhalter, bisher)];
  const box = el('div', platzhalter ? 'hinweis hinweis--quelle' : 'hinweis');
  if (daten?.bewertung) box.append(el('strong', 'bewertung', daten.bewertung));
  const text = hinweisText(frage, bisher);
  box.append(daten?.url ? quelle(text, daten.url) : text);
  if (daten?.angebote?.length) {
    const details = el('details', 'recherche');
    details.append(el('summary', '', 'Angebote und Quellen ansehen'));
    for (const angebot of daten.angebote) {
      const zeile = el('p');
      zeile.append(quelle(angebot.anbieter, angebot.quelle), ' · ', el('strong', '', angebot.preis), el('br'), angebot.produkt);
      details.append(zeile);
    }
    box.append(details);
  }
  return box;
}

// zustand: "start" (Startseite), "frage" oder "ende". Davon hängt ab, wie groß die Bühne auf dem Handy ist.
function zeigen(karte, zustand) {
  document.body.dataset.zustand = zustand;
  app.replaceChildren(karte);
  const titel = karte.querySelector('h1, h2');
  if (titel) {
    titel.tabIndex = -1;
    titel.focus({ preventScroll: true });
  }
  window.scrollTo({ top: 0 });
}

function weiter() {
  const { ablauf } = stand();
  const nr = ablauf.findIndex((f) => f.id === aktuelle);
  if (nr < ablauf.length - 1) {
    aktuelle = ablauf[nr + 1].id;
    frageZeigen();
  } else {
    absenden();
  }
}

function zurueck() {
  const { ablauf } = stand();
  const nr = ablauf.findIndex((f) => f.id === aktuelle);
  if (nr > 0) {
    aktuelle = ablauf[nr - 1].id;
    frageZeigen();
  } else {
    zeigen(startKarte, 'start');
  }
}

function frageZeigen() {
  const { ablauf, antworten: bisher } = stand();
  let schritt = ablauf.findIndex((f) => f.id === aktuelle);
  if (schritt < 0) schritt = 0; // sollte nicht vorkommen: dann vorne anfangen
  const frage = ablauf[schritt];
  aktuelle = frage.id;
  const letzte = schritt === ablauf.length - 1;
  const optionen = sichtbareOptionen(frage, bisher);
  const bezug = bezugVon(frage, bisher);
  const setzen = (wert) => {
    antworten[frage.id] = wert;
    bezugBeim[frage.id] = bezug;
  };
  const karte = el('section', 'karte');

  // Fortschritt. Wie viele Fragen noch kommen, hängt von den Antworten ab. Deshalb steht keine Gesamtzahl da,
  // und der Balken richtet sich nach der Stelle in der Liste aller Fragen (so läuft er nie rückwärts).
  const leiste = el('div', 'fortschritt');
  const anteil = Math.round((fragen.indexOf(frage) / fragen.length) * 100);
  const navi = el('div', 'fortschritt__zeile');
  const zurueckKnopf = knopf('‹ Zurück', 'link');
  zurueckKnopf.addEventListener('click', zurueck);
  const zaehler = el('span', 'fortschritt__text', letzte ? 'Letzte Frage' : `Frage ${schritt + 1}`);
  navi.append(zurueckKnopf, zaehler);
  const spur = el('div', 'fortschritt__spur');
  const fuellung = el('div', 'fortschritt__fuellung');
  fuellung.style.width = `${anteil}%`;
  spur.append(fuellung);
  spur.setAttribute('role', 'progressbar');
  spur.setAttribute('aria-valuemin', '0');
  spur.setAttribute('aria-valuemax', '100');
  spur.setAttribute('aria-valuenow', String(anteil));
  leiste.append(navi, spur);

  const titel = el('h2', 'frage', frageText(frage, bisher));
  // Lange Fragen (z. B. der Preisvergleich) etwas kleiner, damit die Antworten auf dem Handy sichtbar bleiben
  if (titel.textContent.length > 110) titel.classList.add('frage--lang');
  karte.append(leiste, titel);
  if (frage.hinweis) karte.append(rechercheHinweis(frage, bisher));

  const fertigKnopf = knopf(letzte ? 'Absenden' : 'Weiter', 'knopf knopf--gross');
  fertigKnopf.addEventListener('click', weiter);

  if (frage.typ === 'einfach' || frage.typ === 'kontrolle') {
    const liste = el('div', 'optionen');
    optionen.forEach((option, nr) => {
      const b = knopf(option, 'option');
      b.append(taste(nr + 1));
      b.setAttribute('aria-pressed', String(bisher[frage.id] === option));
      b.addEventListener('click', () => {
        setzen(option);
        liste.querySelectorAll('.option').forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
        liste.classList.add('gesperrt');
        setTimeout(weiter, 220);
      });
      liste.append(b);
    });
    karte.append(liste);
  }

  if (frage.typ === 'mehrfach') {
    const gewaehlt = new Set(bisher[frage.id] || []);
    const liste = el('div', 'optionen');
    const aktualisieren = () => {
      setzen(optionen.filter((o) => gewaehlt.has(o)));
      liste.querySelectorAll('.option').forEach((o) => o.setAttribute('aria-pressed', String(gewaehlt.has(o.dataset.wert))));
      fertigKnopf.disabled = gewaehlt.size === 0;
    };
    optionen.forEach((option, nr) => {
      const b = knopf(option, 'option option--mehrfach');
      b.append(taste(nr + 1));
      b.dataset.wert = option;
      b.addEventListener('click', () => {
        if (gewaehlt.has(option)) {
          gewaehlt.delete(option);
        } else if (option === frage.exklusiv) {
          gewaehlt.clear();
          gewaehlt.add(option);
        } else {
          gewaehlt.delete(frage.exklusiv);
          gewaehlt.add(option);
        }
        aktualisieren();
      });
      liste.append(b);
    });
    karte.append(liste, fertigKnopf);
    aktualisieren();
  }

  if (frage.typ === 'skala') {
    const reihe = el('div', 'skala');
    for (let stufe = 1; stufe <= 5; stufe += 1) {
      const b = knopf(String(stufe), 'option option--skala');
      b.setAttribute('aria-pressed', String(bisher[frage.id] === stufe));
      if (stufe === 1) b.setAttribute('aria-label', `1, ${frage.min}`);
      if (stufe === 5) b.setAttribute('aria-label', `5, ${frage.max}`);
      b.addEventListener('click', () => {
        setzen(stufe);
        reihe.querySelectorAll('.option').forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
        reihe.classList.add('gesperrt');
        setTimeout(weiter, 220);
      });
      reihe.append(b);
    }
    const legende = el('div', 'skala__legende');
    legende.setAttribute('aria-hidden', 'true');
    legende.append(el('span', '', `1 = ${frage.min}`), el('span', '', `5 = ${frage.max}`));
    karte.append(reihe, legende);
  }

  if (frage.typ === 'text') {
    const max = frage.maxLaenge || 500;
    const feld = el('textarea', 'textfeld');
    feld.rows = 4;
    feld.maxLength = max;
    feld.placeholder = 'Deine Antwort (freiwillig)';
    feld.setAttribute('aria-label', titel.textContent);
    feld.value = antworten[frage.id] || '';
    const rest = el('p', 'zeichen', '');
    const zaehlen = () => {
      setzen(feld.value);
      rest.textContent = `${feld.value.length} / ${max} Zeichen`;
    };
    feld.addEventListener('input', zaehlen);
    zaehlen();
    karte.append(feld, rest, fertigKnopf);
  }

  if (frage.typ === 'zahl') {
    const zeile = el('div', 'betrag');
    const feld = el('input', 'betrag__feld');
    feld.type = 'text';
    feld.inputMode = 'decimal';
    feld.autocomplete = 'off';
    feld.enterKeyHint = letzte ? 'send' : 'next';
    feld.placeholder = '0';
    feld.setAttribute('aria-label', `${titel.textContent} (Betrag in Euro)`);
    if (typeof bisher[frage.id] === 'number') feld.value = String(bisher[frage.id]).replace('.', ',');
    zeile.append(feld, el('span', 'betrag__einheit', '€'));
    const meldung = el('p', 'betrag__meldung', '');
    meldung.setAttribute('aria-live', 'polite');
    const pruefen = (laut) => {
      const zahl = betragLesen(feld.value);
      const ok = zahl != null && !wertPruefen(frage, zahl, []).fehler;
      if (ok) setzen(zahl);
      else delete antworten[frage.id];
      fertigKnopf.disabled = !ok;
      meldung.textContent = laut && feld.value.trim() && !ok ? `Bitte nur einen Betrag zwischen ${frage.min ?? 0} und ${frage.max ?? 1000} € eintippen, z. B. 20 oder 19,99.` : '';
      return ok;
    };
    feld.addEventListener('input', () => pruefen(false));
    feld.addEventListener('blur', () => pruefen(true));
    feld.addEventListener('keydown', (ereignis) => {
      if (ereignis.key !== 'Enter') return;
      ereignis.preventDefault();
      if (pruefen(true)) weiter();
    });
    karte.append(zeile, meldung, fertigKnopf);
    pruefen(false);
    // Am PC gleich ins Feld springen. Am Handy nicht, sonst verdeckt die Tastatur die Frage.
    if (window.matchMedia?.('(pointer: fine)').matches) setTimeout(() => feld.focus({ preventScroll: true }), 0);
  }

  // Wer mit "Zurück" auf eine schon beantwortete Frage kommt, kann auch ohne neues Antippen weiter
  if ((frage.typ === 'einfach' || frage.typ === 'kontrolle' || frage.typ === 'skala') && bisher[frage.id] != null) {
    karte.append(fertigKnopf);
  }

  zeigen(karte, 'frage');
}

async function absenden() {
  const karte = el('section', 'karte karte--mitte');
  karte.append(el('h2', '', 'Wird gesendet …'));
  zeigen(karte, 'frage');

  // Nur die Antworten, die zum Weg durch die Umfrage passen. Fehlt noch etwas, dorthin springen.
  const { antworten: fertig, probleme } = stand();
  if (probleme.length) {
    aktuelle = probleme[0].frage.id;
    frageZeigen();
    return;
  }

  try {
    const antwort = await fetch('/api/antwort', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ version: VERSION, antworten: fertig, dauerSekunden: Math.round((Date.now() - startZeit) / 1000) }),
    });
    const daten = await antwort.json().catch(() => ({}));
    if (!antwort.ok) throw new Error(daten.fehler || `Fehler ${antwort.status}`);
    speicherSchreiben(SCHON_DABEI, new Date().toISOString());
    dankeZeigen(daten.marktdaten, daten.stand);
  } catch (fehler) {
    const fehlerKarte = el('section', 'karte karte--mitte');
    fehlerKarte.append(
      el('h2', '', 'Das hat leider nicht geklappt'),
      el('p', 'fehler', String(fehler.message || fehler)),
      el('p', '', 'Deine Antworten sind noch da. Prüf kurz dein Internet und versuch es noch einmal.'),
    );
    const nochmal = knopf('Noch einmal senden', 'knopf knopf--gross');
    nochmal.addEventListener('click', absenden);
    fehlerKarte.append(nochmal);
    zeigen(fehlerKarte, 'frage');
  }
}

function teilenKnopf() {
  const b = knopf('Umfrage mit Freunden teilen', 'knopf knopf--hell');
  b.addEventListener('click', async () => {
    const daten = { title: 'LootLager-Umfrage', text: 'Hast du 2 Minuten für unser Unternehmen LootLager?', url: location.origin + location.pathname };
    try {
      if (navigator.share) {
        await navigator.share(daten);
      } else {
        await navigator.clipboard.writeText(daten.url);
        b.textContent = 'Link kopiert ✓';
      }
    } catch { /* abgebrochen */ }
  });
  return b;
}

function dankeZeigen(marktdaten, stand) {
  const karte = el('section', 'karte karte--mitte');
  karte.append(
    el('p', 'gross', '🎉'),
    el('h2', '', 'Danke, das war’s schon!'),
    el('p', '', 'Deine Antworten sind gespeichert und helfen unserem Unternehmen sehr.'),
    teilenKnopf(),
  );
  // Erst nach dem Absenden, damit die Marktstatistiken keine Antworten beeinflussen.
  if (marktdaten?.length) {
    const details = el('details', 'recherche recherche--markt');
    details.append(el('summary', '', 'Sekundärforschung zum Gaming-Markt'),
      el('p', 'kleingedruckt', `Suchergebnisse vom ${stand}. Die Angaben sind noch ungeprüft.`));
    for (const eintrag of marktdaten) {
      const zeile = el('p');
      zeile.append(el('strong', '', eintrag.zahl), ' ', eintrag.text, el('br'), quelle(eintrag.jahr, eintrag.quelle));
      details.append(zeile);
    }
    karte.append(details);
  }
  zeigen(karte, 'ende');
}

function schonDabeiZeigen() {
  const karte = el('section', 'karte karte--mitte');
  karte.append(
    el('p', 'gross', '✅'),
    el('h2', '', 'Du hast schon mitgemacht. Danke!'),
    el('p', '', 'Pro Person bitte nur einmal ausfüllen, sonst stimmt unsere Auswertung nicht.'),
    teilenKnopf(),
  );
  const neu = knopf('Jemand anderes nutzt dieses Handy und will auch mitmachen', 'link link--klein');
  neu.addEventListener('click', () => {
    speicherSchreiben(SCHON_DABEI, null);
    location.reload();
  });
  karte.append(neu);
  zeigen(karte, 'ende');
}

async function laden() {
  if (speicherLesen(SCHON_DABEI)) {
    schonDabeiZeigen();
    return;
  }
  try {
    const antwort = await fetch(`/api/fragen?version=${encodeURIComponent(VERSION)}`);
    if (!antwort.ok) throw new Error();
    fragen = await antwort.json();
  } catch {
    startKarte.append(el('p', 'fehler', 'Die Fragen konnten nicht geladen werden. Bitte lade die Seite neu.'));
    return;
  }
  losKnopf.disabled = false;
  losKnopf.addEventListener('click', () => {
    if (!startZeit) startZeit = Date.now();
    aktuelle = null;
    frageZeigen();
  });
}

// Am PC geht es auch mit der Tastatur: Ziffern wählen eine Antwort, Enter geht weiter.
document.addEventListener('keydown', (ereignis) => {
  if (ereignis.altKey || ereignis.ctrlKey || ereignis.metaKey || ereignis.repeat) return;
  const ziel = ereignis.target;
  if (ziel instanceof HTMLTextAreaElement || ziel instanceof HTMLInputElement || ziel.closest('details')) return;
  if (/^[1-9]$/.test(ereignis.key)) {
    const antwort = app.querySelectorAll('.option')[Number(ereignis.key) - 1];
    if (antwort && !antwort.closest('.gesperrt')) {
      ereignis.preventDefault();
      antwort.click();
    }
  } else if (ereignis.key === 'Enter' && !(ziel instanceof HTMLButtonElement) && !(ziel instanceof HTMLAnchorElement)) {
    const fertig = app.querySelector('.knopf--gross:not(:disabled)');
    if (fertig) {
      ereignis.preventDefault();
      fertig.click();
    }
  }
});

laden();
