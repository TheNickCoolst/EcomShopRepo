# LootLager-Umfrage (Marktforschung)

Unsere **Primärforschung**: eine kurze Online-Umfrage, die auf **Railway** läuft.

- **9 bis 17 Fragen, je nach Antworten, ca. 2 bis 3 Minuten** (Vorgabe: höchstens 3 Minuten)
- **Fragen passen sich den Antworten an** (Filterfragen): Wer nicht zockt, bekommt „Worauf spielst du?“ gar nicht erst. Wer nur an der Konsole spielt, sieht kein Mauspad. Wer „Keins davon“ wählt, bekommt keine Preisfragen. Details unten bei „Wie sich die Fragen anpassen“
- **Preis selbst eintippen**: Bei der Zahlungsbereitschaft wird der Höchstbetrag fürs Lieblingsprodukt eingetippt. Die Leitfrage danach rechnet damit („24,99 €, das passt in dein Budget von 30 €“ oder „also 5 € mehr, als du zahlen würdest. Würdest du trotzdem …?“)
- **Sekundärforschung** aus [`sekundaer.js`](sekundaer.js) erscheint erst nach der eigenen Preisangabe. Beim Preisvergleich lassen sich die Angebote mit Quellen aufklappen. Anbieternamen und Recherchedatum erscheinen als Text ohne externe Links. Nach dem Konkurrenz-Check folgt eine Frage zu den Kundenbewertungen desselben Angebots, sofern welche vorliegen. Nach dem Absenden können alle die Marktzahlen mit Quellen ansehen. Die Werte stammen aus Suchergebnissen und sind noch ungeprüft.
- fast nur **geschlossene Fragen** zum Antippen, **1 Betrag zum Eintippen**, **2 Kontrollfragen** („Bitte tippe auf Lila“ und „Wie viele Beine hat eine Katze?“) und **1 offene Frage** (freiwillig)
- **handytauglich**: eine Frage pro Bildschirm, große Knöpfe, Fortschrittsbalken
- **am PC genauso**: links die Bühne mit der Truhe, rechts die Frage. Mit den Zifferntasten wählt man eine Antwort, mit Enter geht es weiter
- **schnell auswertbar**: Im **Auswertungszentrum** stehen sofort alle Ergebnisse (siehe unten), dazu gibt es einen CSV-Download für Excel
- **anonym**: keine Namen, keine E-Mail, keine IP-Adressen

## Drei Versionen: Nick, Noah und Luca

Die Umfrage gibt es dreimal. Jeder verteilt seinen eigenen Link, die Antworten werden getrennt gespeichert und jeder hat sein eigenes Auswertungszentrum mit eigenem Passwort. Alles läuft in **einem** Railway-Projekt, aber jede Version auf einem **eigenen Port**. So bekommt jede Version ihre eigene Domain.

| Wer | Port | Umfrage | Auswertungszentrum | Passwort-Variable in Railway |
|---|---|---|---|---|
| Nick | 8080 | eigene Domain | eigene Domain + `/auswertung` | `PASSWORT_NICK` |
| Noah | 8081 | eigene Domain | eigene Domain + `/auswertung` | `PASSWORT_NOAH` |
| Luca | 8082 | eigene Domain | eigene Domain + `/auswertung` | `PASSWORT_LUCA` |
| Team (alle zusammen) | jeder | – | jede Domain + `/team/auswertung` | `ADMIN_PASSWORT` |

- **Die Fragen sind je Version leicht anders formuliert** (z. B. „Wie alt bist du?“ bei Nick, „Zu welcher Altersgruppe gehörst du?“ bei Noah). Die Antworten zum Antippen sind überall gleich, damit das Team-Zentrum alles zusammenzählen kann. Die Formulierungen stehen in [`fragen.js`](fragen.js) unter `varianten`. Im Auswertungszentrum steht immer die Fassung von Nick.
- Auf jeder Domain funktionieren zusätzlich die Adressen `/nick`, `/noah` und `/luca`.

- Das **Team-Zentrum** zeigt alle Antworten zusammen. Dort kann man zusätzlich nach Version filtern und die Versionen vergleichen. Für die Präsentation nehmt ihr am besten diese Zahlen, weil es mehr Antworten sind.
- Hat eine Version kein eigenes Passwort, gilt für sie `ADMIN_PASSWORT`.
- Namen, Ports ändern oder eine Version ergänzen: in [`versionen.js`](versionen.js).

## Das Auswertungszentrum

Nach der Anmeldung gibt es links (am Handy oben) ein Menü:

| Menüpunkt | Was ist da? |
|---|---|
| **Übersicht** | Teilnahmen, gültige und aussortierte Antworten, typische Dauer, **Kernaussagen für die Präsentation**, häufigste Antwort pro Frage, Teilnahmen pro Tag, euer Umfrage-Link zum Kopieren |
| **Alle Fragen** | jede Frage mit Balken, Prozent und Anzahl. Beim eingetippten Betrag eine Tabelle je Lieblingsprodukt: Median, Durchschnitt, unser Preis und wie viele mindestens unseren Preis zahlen würden |
| **Simulation** | Getrennte Auswertung von 25.000 synthetischen Testprofilen pro Version, 75.000 im Team. Eigener CSV-Download mit Kennzeichnung in jeder Zeile. |
| **Fragen-Ablauf** | welche Frage wer bekommt und wie sich die Texte anpassen, mit Beispielen. Wird automatisch aus den Regeln erzeugt, gut zum Zeigen im Unterricht |
| **Vergleichen** | zwei Fragen gegeneinander, z. B. „Preis nach Alter“ oder „Produkte nach Plattform“ (Kreuztabelle) |
| **Offene Antworten** | alle Texte aus der offenen Frage |
| **Einzelne Antworten** | eine Zeile pro Teilnahme |
| **Export & Verwaltung** | CSV für Excel, Drucken als PDF, Testantworten löschen |

Oben auf den Seiten steht ein **Filter**: Damit zählt ihr nur Befragte mit einer bestimmten Antwort, z. B. nur die 16- bis 20-Jährigen. Mit dem Häkchen „auch aussortierte zählen“ kommen die Antworten mit falscher Kontrollfrage dazu.

### Simulation

Unter `/team/auswertung/simulation` und in den drei persönlichen Zentren gibt es eine passwortgeschützte Testauswertung. [`simulation.js`](simulation.js) erzeugt sie beim ersten Aufruf mit einem festen Startwert. Die frei gewählten Gewichte berücksichtigen zum Beispiel Spielplattform, Designinteresse und Budget. Rund zwei Prozent Fehler pro Kontrollfrage sind eingeplant. Die Antworten durchlaufen dieselben Regeln wie normale Einsendungen.

Die Simulation schreibt nichts in die Antwortdateien. Der normale CSV-Export und die Ergebnisse der echten Befragung bleiben getrennt. Für die Simulation gelten keine Filter aus der echten Befragung. Die Testdaten eignen sich zum Ausprobieren der Auswertung und erlauben keine Rückschlüsse auf den Markt.

## Die Fragen

| Nr | Frage | Art | Wer bekommt sie? | Wozu? |
|---|---|---|---|---|
| 1 | Wie alt bist du? | eine Antwort | alle | Passt die Zielgruppe 16–30? |
| 2 | Wie oft zockst du? | eine Antwort | alle | **Filterfrage**: Wie aktiv sind die Befragten? Bei „Nie“ fallen die Gamer-Fragen weg |
| 3 | Worauf spielst du? | mehrere | nur wer zockt | Welche Produkte passen überhaupt? |
| 4 | Wie wichtig ist dir ein eigenes Design? | Skala 1–5 | nur wer zockt | Kommt unsere Geschäftsidee an? Steht vor den Produkten, damit die nächste Frage darauf eingehen kann |
| 5 | Welche Produkte würdest du dir mit eigenem Design holen? | mehrere | alle, aber nur passende Produkte: Mauspad und Keycaps nur mit PC, Controller-Skin nur mit Konsole. Wer nicht zockt, wird nach einem Geschenk gefragt. Wer Design unwichtig findet (1 oder 2), bekommt „… trotzdem eins davon?“ | Welche unserer 5 Produkte sind gefragt? |
| 6 | Welches davon würdest du dir als Erstes holen? | eine Antwort | nur wer 2 oder mehr Produkte gewählt hat. Bei genau einem wird es automatisch eingetragen | Lieblingsprodukt. Ab hier geht es nur noch um dieses Produkt |
| 7 | Wie viel würdest du höchstens für [Lieblingsprodukt] zahlen? | **Betrag eintippen** (0 bis 500 €) | nur wer ein Lieblingsprodukt hat. Die Frage nennt das Produkt | Passt unser Preis? Kommt **vor** dem Preisvergleich, damit die Antwort unbeeinflusst ist |
| 8 | Preisvergleich, z. B. „Ein XXL-Mauspad mit eigenem Design kostet in Spezial-Shops ca. 40 bis 50 €. Bei LootLager kostet es 24,99 €, das passt in dein Budget von 30 €. Würdest du bei uns bestellen?“ | eine Antwort | nur wer ein Lieblingsprodukt hat. Preise passen zum Produkt, der Text zum eingetippten Betrag (liegt er unter unserem Preis: „… also 5 € mehr, als du zahlen würdest. Würdest du trotzdem …?“) | **Leitfrage**: Ist es sinnvoll, den Shop so einzurichten? Die Preise kommen aus der Sekundärforschung |
| 9 | Was hält dich am ehesten davon ab? | eine Antwort | nur wer bei 8 „Eher nicht“ oder „Nein“ gewählt hat. „Zu teuer“ steht nur da, wenn unser Preis über dem eingetippten Betrag liegt. Sonst: „Der Preis passt in dein Budget. Was hält dich dann ab?“ | Woran müssen wir arbeiten? |
| 10 | **Kontrollfrage 1**: Bitte tippe auf „Lila“ | eine Antwort | alle | Wer falsch tippt, hat nicht gelesen und wird aussortiert |
| 11 | Wo kaufst du Gaming-Zubehör meistens? | mehrere | alle. Wer nicht zockt: „… z. B. als Geschenk?“ | Wer sind unsere Mitbewerber? |
| 12 | Was ist dir beim Kauf am wichtigsten? | eine Antwort | alle. Wer noch nie Gaming-Zubehör gekauft hat, bekommt „Was wäre dir … am wichtigsten?“ | Womit sollen wir werben? |
| 13 | **Konkurrenz-Check**, z. B. „Dir ist ein niedriger Preis am wichtigsten. Bei Amazon gibt es ein XXL-Mauspad mit deinem Foto und Text schon ab 20,99 €. Bei LootLager bekommst du ein XXL-Mauspad mit deinem eigenen Design für 24,99 €. Würdest du trotzdem bei uns kaufen?“ | eine Antwort | nur wer ein Lieblingsprodukt hat. Der Mitbewerber passt zu Lieblingsprodukt und Frage 12: Wem Qualität oder Design am wichtigsten ist, bekommt einen Markenhersteller **ohne** eigenes Design (z. B. Razer, Corsair), sonst einen **günstigeren** Anbieter **mit** eigenem Design (z. B. Amazon). Ist der Mitbewerber teurer: „Würdest du eher bei uns kaufen?“ | **Sekundärforschung in der Frage**: Kaufen sie bei uns, auch wenn sie einen echten Mitbewerber mit Preis vor Augen haben? Anbieter, Produkt und Stand stehen unter der Frage |
| 14 | Wie verändern die Bewertungen für das Vergleichsangebot deine Entscheidung? | eine Antwort | nur bei einem Angebot mit Kundenbewertungen in der Recherche | Zeigt, ob die Befragten nach der Bewertung eher zu LootLager oder zur Konkurrenz tendieren, ihre Entscheidung gleich bleibt oder sie den Einfluss nicht einschätzen können |
| 15 | **Kontrollfrage 2**: Wie viele Beine hat eine Katze? | eine Antwort | alle | Zweiter Check, wer bei einer der beiden falsch liegt, wird aussortiert |
| 16 | Wo würdest du von einem neuen Gaming-Shop erfahren? | eine Antwort | alle | Wo machen wir Werbung? |
| 17 | Was müsste ein neuer Gaming-Shop bieten, damit du dort bestellst? | **offen**, freiwillig | alle, Text passend zu den Antworten: „Keins davon“ → Wunschprodukt, Kaufabsicht Nein → „Was müssten wir ändern?“, Ja → „Was sollten wir noch bieten?“ | Ideen, an die wir nicht gedacht haben |

Welcher Mitbewerber gezeigt wurde, speichert die Umfrage unsichtbar mit („Verglichen mit“). So zeigen Kernaussage und „Vergleichen“, wie viele trotz günstigerem Anbieter oder trotz Markenhersteller bei uns kaufen würden.

In der ersten Fassung gab es eine Preisfrage mit festen Spannen nur zum Mauspad (`preis`). Sie wird nicht mehr gestellt, die alten Antworten stehen aber weiter im Zentrum („Preis Mauspad (alt)“) und in der CSV.

Ändern könnt ihr die Fragen in [`fragen.js`](fragen.js). Umfrage und Auswertung passen sich automatisch an. **Wenn die Umfrage schon läuft, keine Antworttexte mehr ändern**, sonst passen die alten Antworten nicht mehr.

### Wie sich die Fragen anpassen

Die Regeln stehen in [`fragen.js`](fragen.js) direkt bei jeder Frage (`wenn`, `optionWenn`, `optionenAus`, `textWenn`, oben in der Datei erklärt). Ausgewertet werden sie in [`public/logik.js`](public/logik.js), und zwar **im Browser und auf dem Server mit derselben Datei**. Der Server prüft also jede Antwort nach denselben Regeln: Fehlt eine Frage, die jemand hätte bekommen müssen, lehnt er ab. Antworten auf Fragen, die jemand nach seinen Antworten gar nicht bekommen hätte, wirft er weg. Geht jemand mit „Zurück“ und ändert eine Antwort, passt sich der Rest an: Das Mauspad verschwindet, wenn man den PC abwählt, und wer ein anderes Lieblingsprodukt nimmt oder einen anderen Betrag eintippt, wird bei Preis und Leitfrage neu gefragt, statt dass die alte Antwort stehen bleibt. Tippfehler in den Regeln fallen schon beim Start des Servers auf.

Im Zentrum zeigt **„Fragen-Ablauf“** alle Regeln als Sätze („Kommt nur, wenn bei „Zocken“ nicht „Nie“ gewählt wurde“) und Beispiele, wie die Leitfrage bei verschiedenen Produkten und Beträgen aussieht. Die Seite entsteht automatisch aus `fragen.js` und stimmt deshalb immer mit der Umfrage überein.

Im Auswertungszentrum steht unter jeder Frage, wer sie bekommen hat („Gefragt: nur wer zockt“). **Wichtig für die Präsentation:** Bei diesen Fragen sind die Prozente auf die Befragten bezogen, die die Frage bekommen haben, nicht auf alle. Die Kernaussage zur Leitfrage nennt deshalb beide Zahlen.

Antworten aus der ersten Fassung (ohne Anpassung) bleiben gültig und werden mitgezählt. Wer eine saubere Auswertung will, löscht vor dem Verteilen die alten Testantworten (siehe unten).

## Auf Railway online stellen (ca. 10 Minuten)

1. Auf [railway.com](https://railway.com) mit GitHub anmelden.
2. **New Project** → **Deploy from GitHub repo** → `EcomShopRepo` auswählen. Falls das Repo nicht in der Liste steht: Railway auf GitHub den Zugriff auf das Repo erlauben.
3. Den neuen Dienst anklicken → **Settings** → **Source**:
   - **Root Directory**: `/umfrage` (wichtig, sonst findet Railway die App nicht)
   - **Branch**: der Standard-Branch des Repos (dort landet der Ordner `umfrage` nach dem Mergen)
   - **Config File** (Settings → Config-as-code): `/umfrage/railway.json`. Die Datei setzt Startbefehl, Healthcheck (`/gesund`) und sorgt dafür, dass Railway nur bei Änderungen im Ordner `umfrage` neu baut. Railway sucht die Datei nicht automatisch im Root Directory, deshalb den vollen Pfad eintragen.
4. **Variables** → **New Variable**, vier Stück anlegen: `ADMIN_PASSWORT` (Team-Zentrum), `PASSWORT_NICK`, `PASSWORT_NOAH` und `PASSWORT_LUCA`. Jeder denkt sich sein eigenes Passwort aus, am besten mindestens 12 Zeichen.
5. **Volume anlegen**, damit die Antworten nicht verloren gehen: Rechtsklick auf den Dienst (oder `Strg+K` bzw. `Cmd+K` → „Volume“) → **Attach Volume** → Mount Path: `/daten`.
   Ohne Volume löscht Railway die Antworten bei jedem neuen Deploy. Das Auswertungszentrum zeigt dann eine rote Warnung.
6. **Settings** → **Networking** → **Generate Domain**, und zwar **dreimal**. Railway fragt jedes Mal nach dem Port (Target Port): einmal `8080` (Nick), einmal `8081` (Noah), einmal `8082` (Luca). Ihr bekommt drei Adressen wie `irgendwas.up.railway.app`. Jede ist der Umfrage-Link einer Version. Eigene Domains (Custom Domain) lassen sich genauso je Port anlegen. Den Namen vor `.up.railway.app` könnt ihr per Stift-Symbol ändern, z. B. `lootlager-nick`. Steht der Port einer bestehenden Domain falsch, ebenfalls über das Stift-Symbol ändern.
7. Falls Railway eine **Region** anbietet (Settings → Deploy): eine in Europa wählen, z. B. EU West (Amsterdam). Dann liegen die Antworten in der EU.

**Testen, bevor ihr den Link teilt (jeder für seine Version):**
1. Eigene Domain auf dem Handy öffnen und die Umfrage einmal komplett ausfüllen.
2. Eigene Domain mit `/auswertung` dahinter öffnen und mit dem eigenen Passwort anmelden. Die Testantwort muss dort stehen. Die Anmeldung gilt 12 Stunden. Nach 8 falschen Versuchen ist die Anmeldung für dieses Gerät 10 Minuten gesperrt.
3. Im Menü „Export & Verwaltung“ ganz unten „Alle Antworten dieser Version löschen“ aufklappen, `LÖSCHEN` eintippen und bestätigen. Jetzt steht alles auf 0 und die echte Umfrage kann losgehen.
4. Wer einmal mitgemacht hat, sieht beim nächsten Öffnen „Du hast schon mitgemacht“, auch bei den Links der anderen. Zum erneuten Testen unten auf „Jemand anderes nutzt dieses Handy …“ tippen.

**Link verteilen:** Den eigenen Link findet jeder in seinem Zentrum auf der Übersicht („Link kopieren“). In Gruppen schicken oder einen QR-Code erstellen (z. B. in PowerPoint oder mit einem QR-Code-Generator) und auf eine Folie oder ein Plakat setzen.

## Kosten

Railway gibt neuen Konten einmalig ein **Testguthaben von 5 $** ([Railway-Doku](https://docs.railway.com/pricing/plans.md), Stand November 2026). Diese kleine App braucht für ein paar Tage nur wenige Cent davon. Danach kostet der Hobby-Tarif ca. 5 $ im Monat. Deshalb:

**Nach dem Projekt:** CSV herunterladen und das Projekt in Railway löschen (Settings → Danger → Delete Project). Dann entstehen keine Kosten mehr und die Antworten sind gelöscht, so wie es auf der Startseite der Umfrage versprochen wird.

## Auf dem eigenen Rechner ausprobieren

Nötig ist nur [Node.js](https://nodejs.org) ab Version 20, weitere Pakete braucht die App nicht.

```bash
cd umfrage
ADMIN_PASSWORT=test PASSWORT_NICK=nick npm start
```

Dann im Browser öffnen: `http://localhost:8080` (Nick), `http://localhost:8081` (Noah), `http://localhost:8082` (Luca). Das Zentrum liegt jeweils unter `/auswertung` (Passwort für Nick: `nick`, sonst `test`), das Team-Zentrum unter `http://localhost:8080/team/auswertung` (Passwort `test`). Die Antworten landen lokal in `umfrage/daten/`. Dieser Ordner wird nicht mit hochgeladen.

## Dateien

| Datei | Inhalt |
|---|---|
| [`fragen.js`](fragen.js) | alle Fragen und die Prüfung der Antworten |
| [`versionen.js`](versionen.js) | die drei Versionen (Nick, Noah, Luca) |
| [`sekundaer.js`](sekundaer.js) | Quellen und Stand der Recherche. `umfrage.quellen` bestimmt die Angebote im Preisvergleich. `umfrage.konkurrenz` verweist über Anbieter und Produkt auf Preis und ggf. Bewertung. Einkaufspreise und interne Fazits bleiben auf dem Server. |
| [`public/logik.js`](public/logik.js) | welche Fragen und Antworten jemand sieht (läuft im Browser und auf dem Server) |
| [`server.js`](server.js) | der Webserver: Umfrage ausliefern, Antworten speichern, Anmeldung im Auswertungszentrum |
| [`auswertung.js`](auswertung.js) | zählt die Antworten aus und baut die CSV-Datei |
| [`seiten.js`](seiten.js) | die Seiten des Auswertungszentrums |
| [`public/`](public/) | Startseite, Aussehen (CSS), Ablauf der Umfrage im Browser, Bilder |
