package main

import (
	"fmt"
	"html"
	"io"
	"math"
	"net/url"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

var (
	reCSVFormula = regexp.MustCompile(`^[=+\-@\t\r]`)
	reCSVQuote   = regexp.MustCompile(`[";\n\r]`)
	reFilter     = regexp.MustCompile(`^([a-z0-9_]+):(\d{1,2})$`)
	reTagFmt     = map[time.Weekday]string{
		time.Monday: "Mo.", time.Tuesday: "Di.", time.Wednesday: "Mi.",
		time.Thursday: "Do.", time.Friday: "Fr.", time.Saturday: "Sa.", time.Sunday: "So.",
	}
	svgIcons = map[string]string{
		"uebersicht": `<path d="M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-3H4zM14 7h6V4h-6z"/>`,
		"fragen":     `<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>`,
		"simulation": `<path d="M9 3h6M10 3v7L4 19a1.4 1.4 0 0 0 1 2h14a1.4 1.4 0 0 0 1-2l-6-9V3M8 14h8"/>`,
		"vergleich":  `<path d="M3 5h18v14H3zM3 10h18M9 5v14M15 5v14"/>`,
		"texte":      `<path d="M4 5h16v11H9l-5 4z"/>`,
		"antworten":  `<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>`,
		"export":     `<path d="M12 4v11M7 11l5 5 5-5M4 20h16"/>`,
		"ablauf":     `<path d="M6 3v12M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9c0 5-12 2-12 6"/>`,
	}
	navViews = []struct{ id, icon, name string }{
		{"", "uebersicht", "Übersicht"},
		{"fragen", "fragen", "Alle Fragen"},
		{"simulation", "simulation", "Simulation"},
		{"ablauf", "ablauf", "Fragen-Ablauf"},
		{"vergleich", "vergleich", "Vergleichen"},
		{"texte", "texte", "Offene Antworten"},
		{"antworten", "antworten", "Einzelne Antworten"},
		{"export", "export", "Export & Verwaltung"},
	}
	artText = map[string]string{
		"einfach": "eine Antwort", "mehrfach": "mehrere Antworten", "skala": "Skala 1 bis 5",
		"kontrolle": "wer falsch tippt, wird aussortiert", "text": "offen, freiwillig", "zahl": "Betrag zum Eintippen",
	}
	phLabels = map[string]string{
		"produkt": "Lieblingsprodukt", "markt": "Preise der Mitbewerber", "lootlager": "unser Preis",
		"quellen": "Quellen", "stand": "Datum der Recherche", "betrag": "eingetippter Betrag",
		"differenz": "Differenz zu unserem Preis", "satz": "Mitbewerber mit Preis",
		"schluss": "„Würdest du (trotzdem) bei uns kaufen?“", "quelle": "Quelle", "anbieter": "Anbieter des Vergleichsangebots",
	}
)

func esc(s string) string { return html.EscapeString(s) }

func fmtIntDE(n int) string {
	s := strconv.Itoa(n)
	if n < 1000 && n > -1000 {
		return s
	}
	neg := strings.HasPrefix(s, "-")
	if neg {
		s = s[1:]
	}
	var b strings.Builder
	if neg {
		b.WriteByte('-')
	}
	for i, c := range s {
		if i > 0 && (len(s)-i)%3 == 0 {
			b.WriteByte('.')
		}
		b.WriteRune(c)
	}
	return b.String()
}

func fmtPct(ratio float64) string {
	return fmt.Sprintf("%.0f\u00a0%%", math.Round(ratio*100))
}

func fmtKomma(v float64) string {
	r := math.Round(v*10) / 10
	if math.Trunc(r) == r {
		return fmt.Sprintf("%.0f", r)
	}
	return strings.ReplaceAll(fmt.Sprintf("%.1f", r), ".", ",")
}

func fmtEuroFull(v float64) string {
	neg := v < 0
	if neg {
		v = -v
	}
	s := strings.ReplaceAll(fmt.Sprintf("%.2f", v), ".", ",")
	parts := strings.SplitN(s, ",", 2)
	var b strings.Builder
	if neg {
		b.WriteByte('-')
	}
	for i, c := range parts[0] {
		if i > 0 && (len(parts[0])-i)%3 == 0 {
			b.WriteByte('.')
		}
		b.WriteRune(c)
	}
	b.WriteByte(',')
	b.WriteString(parts[1])
	b.WriteString("\u00a0€")
	return b.String()
}

func fmtMinuten(sec *float64) string {
	if sec == nil || math.IsNaN(*sec) {
		return "–"
	}
	s := int(math.Round(*sec))
	return fmt.Sprintf("%d:%02d min", s/60, s%60)
}

func fmtDatumZeit(iso string) string {
	if iso == "" {
		return ""
	}
	t, err := time.Parse(time.RFC3339Nano, iso)
	if err != nil {
		t, err = time.Parse(time.RFC3339, iso)
		if err != nil {
			return iso
		}
	}
	return t.In(berlinLoc).Format("02.01.06, 15:04")
}

func kurzname(f *Frage) string {
	if f.Kurz != "" {
		return f.Kurz
	}
	return f.Text
}

func istGeschlossen(f *Frage) bool {
	return f.Typ != "text" && f.Typ != "zahl"
}

func optionenVon(f *Frage) []string {
	if f.Typ == "skala" {
		return []string{"1", "2", "3", "4", "5"}
	}
	return f.Optionen
}

func fragenFuer(d *EmbeddedData, z Version) []*Frage {
	out := make([]*Frage, 0, len(d.Fragen)+1)
	if z.Team {
		opts := make([]string, len(d.Versionen))
		for i, v := range d.Versionen {
			opts[i] = v.Name
		}
		vf := &Frage{ID: "version", Typ: "einfach", Pseudo: true, Kurz: "Version", Text: "Über wessen Link kam die Antwort?", Optionen: opts}
		out = append(out, vf)
	}
	for i := range d.Fragen {
		out = append(out, &d.Fragen[i])
	}
	return out
}

func passwortVariable(z Version) string {
	if z.Team {
		return "ADMIN_PASSWORT"
	}
	return "PASSWORT_" + strings.ToUpper(z.ID)
}

func adresse(z Version, ansicht string, params map[string]string) string {
	q := url.Values{}
	for k, v := range params {
		if v != "" {
			q.Set(k, v)
		}
	}
	base := "/" + z.ID + "/auswertung"
	if ansicht != "" {
		base += "/" + ansicht
	}
	if enc := q.Encode(); enc != "" {
		base += "?" + enc
	}
	return base
}

func htmlHead(title, css string) string {
	return `<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <title>` + esc(title) + `</title>
  <link rel="icon" href="/favicon.png">
  <link rel="stylesheet" href="` + css + `">
</head>`
}

func csvCell(s string) string {
	if reCSVFormula.MatchString(s) {
		s = "'" + s
	}
	if reCSVQuote.MatchString(s) {
		return `"` + strings.ReplaceAll(s, `"`, `""`) + `"`
	}
	return s
}

func writeCSVHeader(d *EmbeddedData, w io.Writer, sim bool) error {
	first := "Nr"
	src := "Zeit"
	if sim {
		first = "Simulations-ID"
		src = "Datenquelle"
	}
	cols := make([]string, 0, 5+len(d.Fragen))
	cols = append(cols, first, "Version", src, "Dauer (Sekunden)", "Gültig")
	for i := range d.Fragen {
		cols = append(cols, d.Fragen[i].Text)
	}
	for i := range cols {
		cols[i] = csvCell(cols[i])
	}
	_, err := io.WriteString(w, "\xef\xbb\xbf"+strings.Join(cols, ";")+"\r\n")
	return err
}

func writeCSVRow(d *EmbeddedData, sb *strings.Builder, s *AntwortSatz, nr int, sim bool, vNames map[string]string) {
	if sim {
		sb.WriteString(csvCell(s.ID))
	} else {
		sb.WriteString(strconv.Itoa(nr))
	}
	sb.WriteByte(';')
	sb.WriteString(csvCell(vNames[s.Version]))
	sb.WriteByte(';')
	if sim {
		sb.WriteString(csvCell("Simulation – synthetische Testdaten"))
	} else {
		sb.WriteString(csvCell(fmtDatumZeit(s.Zeit)))
	}
	sb.WriteByte(';')
	if s.DauerSekunden != nil {
		sb.WriteString(strconv.Itoa(*s.DauerSekunden))
	}
	sb.WriteByte(';')
	if s.Gueltig {
		sb.WriteString("ja")
	} else {
		sb.WriteString("nein")
	}
	for i := range d.Fragen {
		sb.WriteByte(';')
		f := &d.Fragen[i]
		raw := s.Antworten[f.ID]
		if raw == nil {
			continue
		}
		if f.Typ == "zahl" {
			if fv, ok := toFloat(raw); ok {
				sb.WriteString(csvCell(strings.ReplaceAll(strconv.FormatFloat(fv, 'f', -1, 64), ".", ",")))
			}
		} else if sl := toStringSlice(raw); sl != nil {
			sb.WriteString(csvCell(strings.Join(sl, ", ")))
		} else if str, ok := raw.(string); ok {
			sb.WriteString(csvCell(str))
		} else if fv, ok := toFloat(raw); ok {
			sb.WriteString(csvCell(strconv.FormatFloat(fv, 'f', -1, 64)))
		}
	}
	sb.WriteString("\r\n")
}

func auswahlSeite(d *EmbeddedData) string {
	var opts strings.Builder
	for _, v := range d.Versionen {
		opts.WriteString(`<a class="option" href="/` + v.ID + `">` + esc(v.Name) + `</a>`)
	}
	return htmlHead("Kurze Umfrage · LootLager", "/umfrage.css") + `
<body data-zustand="start">
  <div class="seite">
    <aside class="buehne">
      <span class="buehne__logo"><img src="/logo-lootlager.png" alt="LootLager" width="160" height="44"></span>
      <div class="buehne__inhalt">
        <img class="buehne__truhe" src="/hero-truhe.webp" alt="" width="460" height="460">
        <p class="buehne__spruch">Level up <span>dein Setup.</span></p>
        <p class="buehne__text">Gaming-Zubehör mit deinem eigenen Design.</p>
      </div>
    </aside>
    <main class="arbeit">
      <section class="karte">
        <p class="marke">Unternehmen · E-Commerce</p>
        <h1>Von wem hast du den Link bekommen?</h1>
        <p>Unsere Umfrage dauert 2 Minuten und ist anonym. Tippe auf den Namen, dann geht es los.</p>
        <div class="optionen">` + opts.String() + `</div>
      </section>
    </main>
  </div>
</body>
</html>`
}

func anmeldeSeite(d *EmbeddedData, z Version, fehler string, gesperrt bool) string {
	var body strings.Builder
	if gesperrt {
		extra := " (oder <code>ADMIN_PASSWORT</code>)"
		if z.Team {
			extra = ""
		}
		body.WriteString(`<p class="warnung">Dieses Zentrum ist noch gesperrt: In Railway fehlt die Variable <code>` + esc(passwortVariable(z)) + `</code>` + extra + `. Die Anleitung steht in <code>umfrage/README.md</code>.</p>`)
	} else {
		body.WriteString(`<form method="post"><label for="passwort">Passwort</label><input id="passwort" name="passwort" type="password" autocomplete="current-password" required autofocus>`)
		if fehler != "" {
			body.WriteString(`<p class="fehler" role="alert">` + esc(fehler) + `</p>`)
		}
		body.WriteString(`<button class="knopf knopf--voll" type="submit">Anmelden</button></form>`)
	}
	var other []string
	allZ := append([]Version{d.Team}, d.Versionen...)
	for _, oz := range allZ {
		if oz.ID != z.ID {
			other = append(other, `<a href="`+adresse(oz, "", nil)+`">`+esc(oz.Name)+`</a>`)
		}
	}
	return htmlHead("Anmelden · Auswertungszentrum "+z.Name, "/zentrum.css") + `
<body class="anmeldung">
  <main class="anmeldung__karte">
    <img src="/logo-lootlager.png" alt="LootLager" width="190" height="52">
    <p class="anmeldung__marke">Auswertungszentrum</p>
    <h1>` + esc(z.Name) + `</h1>` + body.String() + `
    <p class="anmeldung__andere">Anderes Zentrum: ` + strings.Join(other, " · ") + `</p>
  </main>
</body>
</html>`
}

type filterSpec struct {
	frage      *Frage
	option     string
	schluessel string
}

func parseFilter(d *EmbeddedData, raw string, z Version) *filterSpec {
	m := reFilter.FindStringSubmatch(raw)
	if m == nil {
		return nil
	}
	idx, err := strconv.Atoi(m[2])
	if err != nil {
		return nil
	}
	for _, f := range fragenFuer(d, z) {
		if f.ID == m[1] && istGeschlossen(f) {
			opts := optionenVon(f)
			if idx >= 0 && idx < len(opts) {
				return &filterSpec{frage: f, option: opts[idx], schluessel: fmt.Sprintf("%s:%d", f.ID, idx)}
			}
		}
	}
	return nil
}

func wertVon(d *EmbeddedData, s *AntwortSatz, f *Frage) any {
	if f.Pseudo {
		for _, v := range d.Versionen {
			if v.ID == s.Version {
				return v.Name
			}
		}
		return nil
	}
	return s.Antworten[f.ID]
}

func waehlte(d *EmbeddedData, s *AntwortSatz, f *Frage, opt string) bool {
	w := wertVon(d, s, f)
	if sl := toStringSlice(w); sl != nil {
		return containsStr(sl, opt)
	}
	if f.Typ == "skala" {
		if fv, ok := toFloat(w); ok {
			return strconv.Itoa(int(fv)) == opt
		}
		return false
	}
	str, _ := w.(string)
	return str == opt
}

func hatAntwort(d *EmbeddedData, s *AntwortSatz, f *Frage) bool {
	w := wertVon(d, s, f)
	if sl := toStringSlice(w); sl != nil {
		return len(sl) > 0
	}
	if f.Typ == "skala" {
		fv, ok := toFloat(w)
		return ok && math.Trunc(fv) == fv
	}
	if f.Typ == "zahl" {
		_, ok := toFloat(w)
		return ok
	}
	str, ok := w.(string)
	return ok && str != ""
}

func evalAll(d *EmbeddedData, all, selected []AntwortSatz, z Version) (gesamt, gueltig, aussortiert int, dauerAvg, dauerMed *float64, erste, letzte string, ergebnisse []FrageErgebnis) {
	gesamt = len(all)
	durs := newZahlenSammler(nil)
	for _, s := range all {
		if s.Gueltig {
			gueltig++
		}
		if s.Zeit != "" {
			if erste == "" || s.Zeit < erste {
				erste = s.Zeit
			}
			if letzte == "" || s.Zeit > letzte {
				letzte = s.Zeit
			}
		}
	}
	aussortiert = gesamt - gueltig
	for _, s := range selected {
		if s.DauerSekunden != nil && *s.DauerSekunden > 0 {
			durs.add(float64(*s.DauerSekunden))
		}
	}
	ds := durs.finish()
	dauerAvg, dauerMed = ds.Schnitt, ds.Median

	fList := fragenFuer(d, z)
	ergebnisse = make([]FrageErgebnis, len(fList))
	for i, f := range fList {
		fe := FrageErgebnis{Frage: f}
		if f.Typ == "text" {
			for j := range selected {
				str, ok := wertVon(d, &selected[j], f).(string)
				if ok && strings.TrimSpace(str) != "" {
					fe.Texte = append(fe.Texte, TextItem{Satz: &selected[j], Text: str})
				}
			}
			fe.N = len(fe.Texte)
		} else if f.Typ == "zahl" {
			zs := newZahlenSammler(nil)
			var gruppen []simGruppeAcc
			gMap := map[string]*zahlenSammler{}
			if f.Preise != nil {
				for _, p := range d.Produkte {
					if pr, ok := f.Preise.Werte[p.UmfrageOption]; ok {
						pv := pr
						gs := newZahlenSammler(&pv)
						gruppen = append(gruppen, simGruppeAcc{produkt: p.UmfrageOption, s: gs})
						gMap[p.UmfrageOption] = gs
					}
				}
			}
			for j := range selected {
				if fv, ok := toFloat(wertVon(d, &selected[j], f)); ok {
					zs.add(fv)
					if f.Preise != nil {
						if pr, ok := selected[j].Antworten[f.Preise.Je].(string); ok && gMap[pr] != nil {
							gMap[pr].add(fv)
						}
					}
				}
			}
			fin := zs.finish()
			fe.Zahl = &fin
			fe.N = fin.N
			for _, g := range gruppen {
				gs := g.s.finish()
				fe.Gruppen = append(fe.Gruppen, GruppenStat{Produkt: g.produkt, ZahlStat: gs})
				if gs.AbPreis != nil {
					fe.AbPreis += *gs.AbPreis
				}
			}
		} else {
			opts := optionenVon(f)
			counts := make([]int, len(opts))
			sum := 0.0
			for j := range selected {
				if !hatAntwort(d, &selected[j], f) {
					continue
				}
				fe.N++
				if f.Typ == "skala" {
					if fv, ok := toFloat(wertVon(d, &selected[j], f)); ok {
						sum += fv
					}
				}
				for oi, opt := range opts {
					if waehlte(d, &selected[j], f, opt) {
						counts[oi]++
					}
				}
			}
			fe.Zeilen = make([]ZeileStat, len(opts))
			for oi, opt := range opts {
				fe.Zeilen[oi] = ZeileStat{Option: opt, Anzahl: counts[oi]}
			}
			if f.Typ == "skala" && fe.N > 0 {
				avg := sum / float64(fe.N)
				fe.Schnitt = &avg
			}
		}
		ergebnisse[i] = fe
	}
	return
}

type balkenZeile struct {
	name, zahl, tip, klasse string
	anteil                  float64
	anzahl                  int
}

func renderBalken(rows []balkenZeile, cls string) string {
	var b strings.Builder
	b.WriteString(`<ul class="balken ` + cls + `">`)
	for _, z := range rows {
		cl := ""
		if z.klasse != "" {
			cl = " " + z.klasse
		}
		tip := ""
		if z.tip != "" {
			tip = ` data-tip="` + esc(z.tip) + `"`
		}
		fill := ""
		if z.anzahl > 0 {
			fill = " hat-wert"
		}
		fmt.Fprintf(&b, `
    <li class="balken__zeile%s"%s>
      <span class="balken__name">%s</span>
      <span class="balken__spur"><span class="balken__fuellung%s" style="width:%.1f%%"></span></span>
      <span class="balken__zahl">%s</span>
    </li>`, cl, tip, z.name, fill, z.anteil*100, z.zahl)
	}
	b.WriteString(`</ul>`)
	return b.String()
}

func renderFrageBalken(fe *FrageErgebnis) string {
	maxC := 0
	for _, z := range fe.Zeilen {
		if z.Option != fe.Frage.Exklusiv && z.Anzahl > maxC {
			maxC = z.Anzahl
		}
	}
	rows := make([]balkenZeile, len(fe.Zeilen))
	for i, z := range fe.Zeilen {
		anteil := 0.0
		if fe.N > 0 {
			anteil = float64(z.Anzahl) / float64(fe.N)
		}
		richtig := fe.Frage.Typ == "kontrolle" && z.Option == fe.Frage.Richtig
		spitze := fe.Frage.Typ != "kontrolle" && z.Anzahl == maxC && maxC > 0 && z.Option != fe.Frage.Exklusiv
		name := esc(z.Option)
		if fe.Frage.Typ == "skala" && z.Option == "1" {
			minS, _ := fe.Frage.Min.(string)
			name = `1 <small>` + esc(minS) + `</small>`
		}
		if fe.Frage.Typ == "skala" && z.Option == "5" {
			maxS, _ := fe.Frage.Max.(string)
			name = `5 <small>` + esc(maxS) + `</small>`
		}
		if richtig {
			name += ` <small class="gut">✓ richtig</small>`
		}
		var cls []string
		if spitze {
			cls = append(cls, "ist-spitze")
		}
		if richtig {
			cls = append(cls, "ist-richtig")
		}
		if fe.Frage.Typ == "kontrolle" && !richtig {
			cls = append(cls, "ist-grau")
		}
		rows[i] = balkenZeile{
			name:   name,
			anteil: anteil,
			anzahl: z.Anzahl,
			zahl:   fmt.Sprintf("<strong>%s</strong><span>%d</span>", fmtPct(anteil), z.Anzahl),
			tip:    fmt.Sprintf("%s: %d von %d (%s)", z.Option, z.Anzahl, fe.N, fmtPct(anteil)),
			klasse: strings.Join(cls, " "),
		}
	}
	return renderBalken(rows, "")
}

func renderFrageInfo(fe *FrageErgebnis) string {
	unit := "Antworten"
	if fe.N == 1 {
		unit = "Antwort"
	}
	parts := []string{fmt.Sprintf("%d %s", fe.N, unit)}
	if fe.Frage.Typ == "mehrfach" {
		parts = append(parts, "Mehrfachauswahl, zusammen über 100 % möglich")
	}
	if fe.Frage.Typ == "skala" && fe.Schnitt != nil {
		parts = append(parts, "Durchschnitt "+fmtKomma(*fe.Schnitt)+" von 5")
	}
	if fe.Frage.Typ == "kontrolle" {
		parts = append(parts, "Kontrollfrage: Wer falsch tippt, wird aussortiert")
	}
	if fe.Frage.Typ == "text" {
		parts = append(parts, "freiwillig")
	}
	if fe.Frage.Typ == "zahl" {
		s := "Betrag zum Eintippen"
		if fe.Zahl != nil && fe.Zahl.Median != nil {
			s += ", Median " + fmtEuroFull(*fe.Zahl.Median)
		}
		parts = append(parts, s)
	}
	if fe.Frage.Gefragt != "" {
		parts = append(parts, "Gefragt: "+esc(fe.Frage.Gefragt))
	}
	return strings.Join(parts, " · ")
}

func renderBetragTabelle(fe *FrageErgebnis) string {
	if fe.N == 0 || fe.Zahl == nil {
		return `<p class="leise">Noch keine Beträge.</p>`
	}
	eur := func(p *float64) string {
		if p == nil {
			return "–"
		}
		return fmtEuroFull(*p)
	}
	row := func(name string, g ZahlStat, bold bool) string {
		cls := ""
		if bold {
			cls = ` class="ist-summe"`
		}
		ab := "–"
		if g.AbPreis != nil && g.N > 0 {
			ab = fmt.Sprintf("%s (%d)", fmtPct(float64(*g.AbPreis)/float64(g.N)), *g.AbPreis)
		}
		return fmt.Sprintf(`<tr%s><th scope="row">%s</th><td class="rechts">%d</td><td class="rechts">%s</td><td class="rechts">%s</td><td class="rechts">%s bis %s</td><td class="rechts">%s</td><td class="rechts">%s</td></tr>`,
			cls, esc(name), g.N, eur(g.Median), eur(g.Schnitt), eur(g.Min), eur(g.Max), eur(g.Preis), ab)
	}
	var active []GruppenStat
	for _, g := range fe.Gruppen {
		if g.N > 0 {
			active = append(active, g)
		}
	}
	var body strings.Builder
	for _, g := range active {
		body.WriteString(row(g.Produkt, g.ZahlStat, false))
	}
	if len(active) > 1 {
		ab := fe.AbPreis
		sumStat := *fe.Zahl
		sumStat.Preis = nil
		sumStat.AbPreis = &ab
		body.WriteString(row("Alle zusammen", sumStat, true))
	}
	return `<div class="rollen"><table class="tabelle tabelle--breit">
    <thead><tr><th scope="col">Lieblingsprodukt</th><th scope="col" class="rechts">Antworten</th><th scope="col" class="rechts">Median</th><th scope="col" class="rechts">Durchschnitt</th><th scope="col" class="rechts">von – bis</th><th scope="col" class="rechts">Unser Preis</th><th scope="col" class="rechts">zahlen mind. unseren Preis</th></tr></thead>
    <tbody>` + body.String() + `</tbody></table></div>
  <p class="leise">Median = der mittlere Betrag: Die Hälfte würde mehr zahlen, die Hälfte weniger. Für die Präsentation besser als der Durchschnitt, weil einzelne sehr hohe Beträge ihn nicht verzerren.</p>`
}

func renderSimulation(z Version, sim *SimSummary) string {
	var cards strings.Builder
	for i := range sim.FragenDaten {
		fe := &sim.FragenDaten[i]
		inner := renderFrageBalken(fe)
		if fe.Frage.Typ == "zahl" {
			inner = renderBetragTabelle(fe)
		}
		fmt.Fprintf(&cards, `<section class="karte"><h2>%s</h2><p class="leise">Simulation · %s</p>%s</section>`,
			esc(fe.Frage.Text), renderFrageInfo(fe), inner)
	}
	kauf := make([]balkenZeile, len(sim.Vergleich))
	for i, v := range sim.Vergleich {
		name := "Im Konkurrenz-Check"
		if v.ID == "vergleich" {
			name = "Nach Preisvergleich"
		}
		pct := "–"
		ant := 0.0
		if v.N > 0 {
			ant = float64(v.Ja) / float64(v.N)
			pct = fmtPct(ant)
		}
		kauf[i] = balkenZeile{name: name, anzahl: v.Ja, anteil: ant, zahl: fmt.Sprintf("<strong>%s</strong><span>%s</span>", pct, fmtIntDE(v.Ja))}
	}
	v0 := 0
	if len(sim.Vergleich) > 0 {
		v0 = sim.Vergleich[0].N
	}
	return `<section class="karte">
    <h2>Simulierte Umfrage · ` + esc(z.Name) + `</h2>
    <p class="hinweis-kasten"><strong>Fiktive Testpersonen.</strong> Die Verteilungen sind frei gewählt. Die Ergebnisse eignen sich zum Testen der Auswertung und erlauben keine Aussagen über echte Kunden.</p>
    <p class="knoepfe nicht-drucken">
      <a class="knopf knopf--voll" href="` + adresse(z, "simulation.csv", nil) + `">Alle ` + fmtIntDE(sim.Gesamt) + ` Testprofile als CSV</a>
      <button class="knopf" type="button" data-drucken>Simulation drucken</button>
    </p>
  </section>
  <section class="kacheln" aria-label="Simulierte Teilnahmen">
    <div class="kachel"><span class="kachel__name">Testprofile</span><strong class="kachel__wert">` + fmtIntDE(sim.Gesamt) + `</strong></div>
    <div class="kachel"><span class="kachel__name">Beide Kontrollen richtig</span><strong class="kachel__wert">` + fmtIntDE(sim.Gueltig) + `</strong></div>
    <div class="kachel"><span class="kachel__name">Aussortiert</span><strong class="kachel__wert">` + fmtIntDE(sim.Aussortiert) + `</strong></div>
    <div class="kachel"><span class="kachel__name">Dauer im Modell · Median</span><strong class="kachel__wert">` + fmtMinuten(sim.DauerMedian) + `</strong></div>
  </section>
  <section class="karte">
    <h2>Kaufabsicht in der Simulation</h2>
    <p>Von den ` + fmtIntDE(sim.Gueltig) + ` gültigen Testprofilen haben ` + fmtIntDE(v0) + ` ein Lieblingsprodukt. Der Balken zeigt, wie viele davon „Ja, sicher“ oder „Eher ja“ gewählt haben.</p>
    ` + renderBalken(kauf, "") + `
    <p class="leise">Pro Frage zählen nur gültige Profile mit einer Antwort. Alle Angaben beruhen auf demselben reproduzierbaren Testlauf.</p>
  </section>
  <div class="fragen">` + cards.String() + `</div>`
}

func renderLinkKarte(d *EmbeddedData, z Version, baseURL, ownPort string) string {
	list := []Version{z}
	if z.Team {
		list = d.Versionen
	}
	var items strings.Builder
	for _, v := range list {
		link := baseURL + "/" + v.ID
		if v.ID == ownPort {
			link = baseURL
		}
		label := "Dein Umfrage-Link"
		if z.Team {
			label = "Version " + esc(v.Name)
		}
		fmt.Fprintf(&items, `<li><span class="link-zeile__name">%s</span><code>%s</code><button class="knopf knopf--klein" type="button" data-kopieren="%s">Link kopieren</button></li>`, label, esc(link), esc(link))
	}
	title := "Diesen Link verteilst du"
	desc := `Alle Antworten über diesen Link landen nur in deinem Zentrum und zusätzlich im <a href="` + adresse(d.Team, "", nil) + `">Team-Zentrum</a>.`
	if z.Team {
		title = "Die Umfrage-Links"
		desc = "Jede Version sammelt ihre Antworten getrennt. Hier im Team-Zentrum seht ihr alle zusammen."
	}
	return `<section class="karte nicht-drucken"><h2>` + title + `</h2><ul class="link-zeilen">` + items.String() + `</ul><p class="leise">` + desc + `</p></section>`
}

func renderFilterLeiste(d *EmbeddedData, z Version, ansicht string, alle bool, filter *filterSpec, hidden map[string]string) string {
	var groups strings.Builder
	for _, f := range fragenFuer(d, z) {
		if !istGeschlossen(f) || f.Typ == "kontrolle" {
			continue
		}
		groups.WriteString(`<optgroup label="` + esc(kurzname(f)) + `">`)
		for i, opt := range optionenVon(f) {
			key := fmt.Sprintf("%s:%d", f.ID, i)
			sel := ""
			if filter != nil && filter.schluessel == key {
				sel = " selected"
			}
			groups.WriteString(`<option value="` + key + `"` + sel + `>` + esc(kurzname(f)) + `: ` + esc(opt) + `</option>`)
		}
		groups.WriteString(`</optgroup>`)
	}
	var hid strings.Builder
	for k, v := range hidden {
		if v != "" {
			hid.WriteString(`<input type="hidden" name="` + esc(k) + `" value="` + esc(v) + `">`)
		}
	}
	chk := ""
	if alle {
		chk = " checked"
	}
	reset := ""
	if filter != nil || alle {
		reset = `<a class="filter__weg" href="` + adresse(z, ansicht, hidden) + `">Filter zurücksetzen</a>`
	}
	return `<form class="filter" method="get" action="` + adresse(z, ansicht, nil) + `" data-sofort>` + hid.String() + `
    <label class="filter__feld"><span>Nur Befragte mit dieser Antwort</span><select name="filter"><option value="">Alle Befragten</option>` + groups.String() + `</select></label>
    <label class="filter__haken"><input type="checkbox" name="alle" value="1"` + chk + `> auch aussortierte zählen</label>
    <button class="knopf knopf--klein" type="submit">Anwenden</button>` + reset + `</form>`
}

func renderFrame(d *EmbeddedData, z Version, ansicht, titel, untertitel, inhalt string, zustand map[string]string, warnung, leiste string) string {
	var nav strings.Builder
	for _, a := range navViews {
		cls := ""
		if a.id == ansicht {
			cls = ` class="ist-aktiv" aria-current="page"`
		}
		nav.WriteString(`<a href="` + adresse(z, a.id, zustand) + `"` + cls + `><svg viewBox="0 0 24 24" aria-hidden="true">` + svgIcons[a.icon] + `</svg><span>` + a.name + `</span></a>`)
	}
	var other strings.Builder
	for _, oz := range append([]Version{d.Team}, d.Versionen...) {
		if oz.ID != z.ID {
			other.WriteString(`<a href="` + adresse(oz, "", nil) + `">` + esc(oz.Name) + `</a>`)
		}
	}
	surveyLink := ""
	if !z.Team {
		surveyLink = `<a class="leiste__link" href="/` + z.ID + `" target="_blank" rel="noopener">Zur Umfrage ↗</a>`
	}
	warnHTML := ""
	if warnung != "" {
		warnHTML = `<p class="warnung">` + warnung + `</p>`
	}
	return htmlHead(titel+" · Auswertungszentrum "+z.Name, "/zentrum.css") + `
<body>
  <a class="sprung" href="#inhalt">Zum Inhalt springen</a>
  <aside class="leiste">
    <a class="leiste__logo" href="` + adresse(z, "", nil) + `"><img src="/logo-lootlager.png" alt="LootLager" width="150" height="41"></a>
    <p class="leiste__titel"><span>Auswertungszentrum</span><strong>` + esc(z.Name) + `</strong></p>
    <nav class="leiste__menue" aria-label="Menü">` + nav.String() + `</nav>
    <div class="leiste__fuss">` + surveyLink + `<p class="leiste__andere"><span>Andere Zentren</span>` + other.String() + `</p>
      <form method="post" action="` + adresse(z, "abmelden", nil) + `"><button class="leiste__link" type="submit">Abmelden</button></form>
    </div>
  </aside>
  <main id="inhalt" class="inhalt">
    <header class="kopfzeile"><div><h1>` + esc(titel) + `</h1><p class="leise">` + untertitel + `</p></div>
      <a class="knopf knopf--klein nicht-drucken" href="` + adresse(z, ansicht, zustand) + `">Aktualisieren</a>
    </header>` + warnHTML + leiste + inhalt + `
  </main>
  <div class="tip" id="tip" role="status" hidden></div>
  <script src="/zentrum.js" defer></script>
</body>
</html>`
}

func renderAblauf(d *EmbeddedData) string {
	nameVon := func(id string) string {
		for i := range d.Fragen {
			if d.Fragen[i].ID == id {
				return "„" + kurzname(&d.Fragen[i]) + "“"
			}
		}
		return "„" + id + "“"
	}
	liste := func(vs []string) string {
		q := make([]string, len(vs))
		for i, v := range vs {
			q[i] = "„" + v + "“"
		}
		return strings.Join(q, " oder ")
	}
	var bedText func(Bedingung) string
	bedText = func(b Bedingung) string {
		if len(b.Alle) > 0 {
			parts := make([]string, len(b.Alle))
			for i, x := range b.Alle {
				parts[i] = bedText(x)
			}
			return strings.Join(parts, " und ")
		}
		if len(b.Eine) > 0 {
			parts := make([]string, len(b.Eine))
			for i, x := range b.Eine {
				parts[i] = bedText(x)
			}
			return strings.Join(parts, " oder ")
		}
		nm := nameVon(b.Frage)
		grenze := func(g any) string {
			if f, ok := toFloat(g); ok {
				return fmt.Sprintf("%g", f)
			}
			if m, ok := g.(map[string]any); ok {
				je, _ := m["je"].(string)
				return "unser Preis für das Produkt bei " + nameVon(je)
			}
			return ""
		}
		if b.Kleiner != nil {
			return nm + " kleiner als " + grenze(b.Kleiner) + " ist"
		}
		if b.Mindestens != nil {
			return nm + " mindestens so hoch wie " + grenze(b.Mindestens) + " ist"
		}
		if len(b.Ist) > 0 {
			return "bei " + nm + " " + liste(b.Ist) + " gewählt wurde"
		}
		if len(b.Nicht) > 0 {
			return "bei " + nm + " nicht " + liste(b.Nicht) + " gewählt wurde"
		}
		return nm + " beantwortet wurde"
	}
	lesbar := func(t string) string {
		return rePlaceholder.ReplaceAllStringFunc(esc(t), func(m string) string {
			k := m[1 : len(m)-1]
			lbl := phLabels[k]
			if lbl == "" {
				lbl = k
			}
			return `<span class="platzhalter">` + lbl + `</span>`
		})
	}
	pub := d.OeffentlichParsed["nick"]
	findPub := func(id string) *Frage {
		for i := range pub {
			if pub[i].ID == id {
				return &pub[i]
			}
		}
		return nil
	}
	beispiele := []struct {
		name string
		ans  map[string]any
	}{
		{"XXL-Mauspad, Budget 30 €, niedriger Preis am wichtigsten", map[string]any{"zocken": "Täglich", "plattform": []string{"PC", "PlayStation"}, "design": 4, "vergleich": "Nein", "kaufort": []string{"Amazon"}, "produkte": []string{"XXL-Mauspad"}, "zahlung": 30.0, "kaufgrund": "Niedriger Preis"}},
		{"Headset-Halter, Budget 20 €, Qualität am wichtigsten", map[string]any{"zocken": "Täglich", "plattform": []string{"PC", "PlayStation"}, "design": 4, "vergleich": "Nein", "kaufort": []string{"Amazon"}, "produkte": []string{"Headset-Halter"}, "zahlung": 20.0, "kaufgrund": "Gute Qualität"}},
	}

	var cards strings.Builder
	idx := 0
	for i := range d.Fragen {
		f := &d.Fragen[i]
		if f.Archiv {
			continue
		}
		idx++
		var rules []string
		if f.ID == "bewertung" {
			rules = append(rules, `<li><strong>Kommt nur, wenn</strong> zum Angebot aus dem Konkurrenz-Check eine Kundenbewertung vorliegt.</li>`)
		} else if f.Wenn != nil {
			rules = append(rules, `<li><strong>Kommt nur, wenn</strong> `+esc(bedText(*f.Wenn))+`.</li>`)
		}
		if f.OptionenAus != "" {
			extra := ""
			if f.Automatisch {
				extra = ", und zwar mindestens zwei. Bei genau einem wird es automatisch eingetragen und die Frage übersprungen"
			}
			rules = append(rules, `<li><strong>Kommt nur, wenn</strong> bei `+esc(nameVon(f.OptionenAus))+` etwas Passendes gewählt wurde`+extra+`. Zur Auswahl stehen nur die dort gewählten Antworten.</li>`)
		}
		if f.Wenn == nil && f.OptionenAus == "" {
			rules = append(rules, `<li><strong>Kommt immer.</strong></li>`)
		}
		if f.Automatisch && f.OptionenAus == "" {
			rules = append(rules, `<li><strong>Wird nicht angezeigt:</strong> Die Antwort wird nach den Regeln unten automatisch bestimmt, es bleibt immer genau eine übrig.</li>`)
		}
		for opt, b := range f.OptionWenn {
			rules = append(rules, `<li><strong>Antwort „`+esc(opt)+`“ nur, wenn</strong> `+esc(bedText(b))+`.</li>`)
		}
		for _, tw := range f.TextWenn {
			rules = append(rules, `<li><strong>Anderer Text, wenn</strong> `+esc(bedText(tw.Wenn))+`: <q>`+lesbar(tw.Text)+`</q></li>`)
		}
		if f.Betrag != "" {
			rules = append(rules, `<li><strong>Sekundärforschung:</strong> Die Frage nennt die Preise der Mitbewerber zum Lieblingsprodukt (aus <code>sekundaer.js</code>) und unseren Preis, und rechnet mit dem eingetippten Betrag `+esc(nameVon(f.Betrag))+`.</li>`)
		} else if f.ID == "konkurrenz" {
			rules = append(rules, `<li><strong>Sekundärforschung:</strong> Die Frage nennt einen echten Mitbewerber mit Preis (Feld „konkurrenz“ in <code>sekundaer.js</code>), passend zum Lieblingsprodukt und zu `+esc(nameVon("konkurrent"))+`. Ist der Mitbewerber günstiger, heißt es „Würdest du trotzdem bei uns kaufen?“.</li>`)
		} else if f.Sekundaer != "" {
			rules = append(rules, `<li><strong>Passt sich an:</strong> Die Frage nennt das Produkt, das bei `+esc(nameVon(f.Sekundaer))+` gewählt wurde.</li>`)
		}
		bspHTML := ""
		if pf := findPub(f.ID); pf != nil && pf.Platzhalter != nil {
			var bs strings.Builder
			for _, b := range beispiele {
				ans, _ := durchlaufen(pub, b.ans)
				if ans == nil {
					continue
				}
				dat := pf.Platzhalter.Werte[platzhalterSchluessel(pf.Platzhalter, ans)]
				if dat == nil {
					continue
				}
				bs.WriteString(`<p><span class="leise">` + esc(b.name) + `:</span> ` + esc(frageText(pf, ans)))
				if bw, ok := dat["bewertung"].(string); ok && bw != "" {
					bs.WriteString(` <strong>` + esc(bw) + `</strong>`)
				}
				if pf.Hinweis != "" {
					bs.WriteString(` <small>(` + esc(hinweisText(pf, ans)) + `)</small>`)
				}
				bs.WriteString(`</p>`)
			}
			if bs.Len() > 0 {
				bspHTML = `<div class="beispiele">` + bs.String() + `</div>`
			}
		}
		title := f.Text
		if f.Vorlage != "" {
			title = f.Vorlage
		}
		art := artText[f.Typ]
		if art == "" {
			art = f.Typ
		}
		fmt.Fprintf(&cards, `<section class="karte frage"><h2><span class="nr">%d</span>%s</h2><p class="leise">%s · %s</p><ul class="regeln">%s</ul>%s</section>`,
			idx, lesbar(title), esc(kurzname(f)), art, strings.Join(rules, ""), bspHTML)
	}
	return `<section class="karte"><h2>So passt sich die Umfrage an</h2>
      <p>Wer nicht zockt, überspringt „Worauf spielst du?“. Wer kein Produkt will, bekommt keine Preisfragen. Erst nach der eigenen Preisangabe zeigt die Leitfrage passende Angebote mit Quellen. Im Konkurrenz-Check folgt ein konkretes Angebot. Liegen dafür Kundenbewertungen vor, fragen wir anschließend, wie sie die Kaufentscheidung verändern. Die allgemeinen Marktzahlen erscheinen erst nach dem Absenden.</p>
    </section><div class="fragen">` + cards.String() + `</div>`
}

func renderZentrum(d *EmbeddedData, z Version, ansicht string, all []AntwortSatz, sim *SimSummary, q url.Values, baseURL, ownPort, warnung string) (string, bool) {
	found := false
	title := ""
	for _, a := range navViews {
		if a.id == ansicht {
			found = true
			title = a.name
			break
		}
	}
	if !found {
		return "", false
	}
	filter := parseFilter(d, q.Get("filter"), z)
	alle := q.Get("alle") == "1"
	zustand := map[string]string{}
	if alle {
		zustand["alle"] = "1"
	}
	if filter != nil {
		zustand["filter"] = filter.schluessel
	}
	var selected []AntwortSatz
	for _, s := range all {
		if !alle && !s.Gueltig {
			continue
		}
		if filter != nil && !waehlte(d, &s, filter.frage, filter.option) {
			continue
		}
		selected = append(selected, s)
	}
	stand := "Stand: " + esc(time.Now().In(berlinLoc).Format("02.01.06, 15:04")) + " Uhr"
	leiste := ""
	untertitel := stand
	var inhalt string

	switch ansicht {
	case "simulation":
		if sim == nil {
			return "", false
		}
		inhalt = renderSimulation(z, sim)
		untertitel = "Synthetische Daten · getrennt von echten Teilnahmen"
	case "ablauf":
		inhalt = renderAblauf(d)
		untertitel = "Welche Frage wer bekommt und wie sich die Texte anpassen"
	case "export":
		del := `<details class="karte gefahr"><summary>Alle Antworten dieser Version löschen (z. B. nach dem Testen)</summary>
      <p>Gelöscht werden nur die Antworten der Version „` + esc(z.Name) + `“. Sie werden nicht endgültig gelöscht, sondern in eine Sicherungsdatei verschoben. Die Auswertung startet danach bei 0.</p>
      <form method="post" action="` + adresse(z, "zuruecksetzen", nil) + `"><label>Zum Bestätigen <strong>LÖSCHEN</strong> eintippen:<input name="bestaetigung" autocomplete="off" required pattern="LÖSCHEN"></label><button type="submit">Antworten zurücksetzen</button></form></details>`
		if z.Team {
			del = `<section class="karte"><h2>Antworten löschen</h2><p>Im Team-Zentrum kann nichts gelöscht werden. Jede Version setzt ihre eigenen Antworten in ihrem eigenen Zentrum zurück.</p></section>`
		}
		inhalt = `<section class="karte"><h2>Antworten herunterladen</h2><p>Alle ` + strconv.Itoa(len(all)) + ` Antworten als CSV-Datei.</p><p class="knoepfe"><a class="knopf knopf--voll" href="` + adresse(z, "antworten.csv", nil) + `">CSV für Excel herunterladen</a></p></section>` +
			`<section class="karte"><h2>Ergebnisse als PDF oder für Folien</h2><p class="knoepfe"><a class="knopf" href="` + adresse(z, "", nil) + `">Übersicht öffnen</a><a class="knopf" href="` + adresse(z, "fragen", nil) + `">Alle Fragen öffnen</a><button class="knopf" type="button" data-drucken>Diese Seite drucken</button></p></section>` +
			renderLinkKarte(d, z, baseURL, ownPort) + del
	case "":
		gesamt, gueltig, aussortiert, dAvg, dMed, erste, letzte, ergs := evalAll(d, all, selected, z)
		leiste = renderFilterLeiste(d, z, ansicht, alle, filter, nil)
		var note string
		if filter != nil {
			note = fmt.Sprintf(`Filter aktiv: Gezählt werden nur die <strong>%d</strong> Befragten mit „%s: %s“.`, len(selected), esc(kurzname(filter.frage)), esc(filter.option))
		} else if alle {
			note = fmt.Sprintf(`Gezählt werden <strong>alle %d</strong> Antworten, auch die aussortierten.`, len(selected))
		} else {
			note = fmt.Sprintf(`Gezählt werden die <strong>%d gültigen</strong> Antworten.`, len(selected))
		}
		if len(selected) > 0 && len(selected) < 30 {
			note += " Bei weniger als 30 Antworten sind Prozentwerte nur eine grobe Tendenz."
		}
		var empty string
		if len(selected) == 0 {
			empty = `<section class="karte leer"><h2>Noch keine Antworten</h2><p>Sobald jemand die Umfrage abschickt, erscheinen hier die Ergebnisse.</p></section>`
		}
		var blick strings.Builder
		hasBlick := false
		var verBlock, dayBlock string
		for i := range ergs {
			fe := &ergs[i]
			if fe.Frage.Pseudo && fe.N > 0 {
				verBlock = `<section class="karte"><h2>Antworten pro Version</h2><p class="leise">Über wessen Link kamen die Antworten?</p>` + renderFrageBalken(fe) + `</section>`
				continue
			}
			if !istGeschlossen(fe.Frage) || fe.Frage.Typ == "kontrolle" || fe.N == 0 {
				continue
			}
			if fe.Frage.Typ == "skala" && fe.Schnitt != nil {
				hasBlick = true
				fmt.Fprintf(&blick, `<tr><th scope="row">%s</th><td>Durchschnitt %s von 5</td><td class="rechts"></td></tr>`, esc(kurzname(fe.Frage)), fmtKomma(*fe.Schnitt))
				continue
			}
			maxC := 0
			for _, row := range fe.Zeilen {
				if row.Option != fe.Frage.Exklusiv && row.Anzahl > maxC {
					maxC = row.Anzahl
				}
			}
			if maxC == 0 {
				continue
			}
			var top []string
			for _, row := range fe.Zeilen {
				if row.Option != fe.Frage.Exklusiv && row.Anzahl == maxC {
					top = append(top, row.Option)
				}
			}
			ant := float64(maxC) / float64(fe.N)
			hasBlick = true
			fmt.Fprintf(&blick, `<tr><th scope="row">%s</th><td>%s</td><td class="rechts"><span class="mini"><span style="width:%.1f%%"></span></span> %s</td></tr>`,
				esc(kurzname(fe.Frage)), esc(strings.Join(top, " und ")), ant*100, fmtPct(ant))
		}
		if len(selected) > 0 {
			type dayInfo struct {
				key, label string
				cnt        int
			}
			days := map[string]*dayInfo{}
			for _, s := range selected {
				t, err := time.Parse(time.RFC3339Nano, s.Zeit)
				if err != nil {
					t, err = time.Parse(time.RFC3339, s.Zeit)
				}
				if err != nil {
					continue
				}
				lt := t.In(berlinLoc)
				k := lt.Format("2006-01-02")
				di := days[k]
				if di == nil {
					di = &dayInfo{key: k, label: reTagFmt[lt.Weekday()] + ", " + lt.Format("02.01.")}
					days[k] = di
				}
				di.cnt++
			}
			if len(days) > 0 {
				dlist := make([]*dayInfo, 0, len(days))
				maxD := 1
				for _, di := range days {
					dlist = append(dlist, di)
					if di.cnt > maxD {
						maxD = di.cnt
					}
				}
				sort.Slice(dlist, func(a, b int) bool { return dlist[a].key < dlist[b].key })
				brows := make([]balkenZeile, len(dlist))
				for i, di := range dlist {
					brows[i] = balkenZeile{name: esc(di.label), anteil: float64(di.cnt) / float64(maxD), anzahl: di.cnt, zahl: fmt.Sprintf("<strong>%d</strong>", di.cnt)}
				}
				dayBlock = `<section class="karte"><h2>Teilnahmen pro Tag</h2>` + renderBalken(brows, "balken--anzahl") + `<p class="leise">Erste Antwort ` + esc(fmtDatumZeit(erste)) + ` Uhr, letzte ` + esc(fmtDatumZeit(letzte)) + ` Uhr.</p></section>`
			}
		}
		blickCard := ""
		if hasBlick {
			blickCard = `<section class="karte"><h2>Häufigste Antwort pro Frage</h2><table class="tabelle tabelle--blick"><thead><tr><th scope="col">Frage</th><th scope="col">Häufigste Antwort</th><th scope="col" class="rechts">Anteil</th></tr></thead><tbody>` + blick.String() + `</tbody></table><p><a class="textlink" href="` + adresse(z, "fragen", zustand) + `">Alle Fragen mit Balken ansehen →</a></p></section>`
		}
		inhalt = fmt.Sprintf(`<section class="kacheln" aria-label="Kennzahlen">
      <div class="kachel"><span class="kachel__name">Teilnahmen</span><strong class="kachel__wert">%d</strong></div>
      <div class="kachel"><span class="kachel__name">Gültig</span><strong class="kachel__wert">%d</strong><span class="kachel__info">Kontrollfragen richtig</span></div>
      <div class="kachel"><span class="kachel__name">Aussortiert</span><strong class="kachel__wert">%d</strong><span class="kachel__info">Kontrollfrage falsch</span></div>
      <div class="kachel"><span class="kachel__name">Typische Dauer</span><strong class="kachel__wert">%s</strong><span class="kachel__info">Median, Durchschnitt %s</span></div>
    </section><p class="leise">%s</p>%s<div class="spalten">%s<div class="stapel">%s%s%s</div></div>`,
			gesamt, gueltig, aussortiert, fmtMinuten(dMed), fmtMinuten(dAvg), note, empty, blickCard, verBlock, dayBlock, renderLinkKarte(d, z, baseURL, ownPort))
	case "fragen":
		_, _, _, _, _, _, _, ergs := evalAll(d, all, selected, z)
		leiste = renderFilterLeiste(d, z, ansicht, alle, filter, nil)
		var cards strings.Builder
		idx := 0
		for i := range ergs {
			fe := &ergs[i]
			if fe.Frage.Pseudo {
				continue
			}
			idx++
			var inner string
			if fe.Frage.Typ == "text" {
				inner = fmt.Sprintf(`<p><a class="textlink" href="%s">%d offene Antworten lesen →</a></p>`, adresse(z, "texte", zustand), fe.N)
			} else if fe.Frage.Typ == "zahl" {
				inner = renderBetragTabelle(fe)
			} else {
				inner = renderFrageBalken(fe)
			}
			fmt.Fprintf(&cards, `<section class="karte frage" id="frage-%s"><h2><span class="nr">%d</span>%s</h2><p class="leise">%s</p>%s</section>`,
				esc(fe.Frage.ID), idx, esc(fe.Frage.Text), renderFrageInfo(fe), inner)
		}
		inhalt = `<div class="fragen">` + cards.String() + `</div>`
	case "vergleich":
		var waehlbar []*Frage
		for _, f := range fragenFuer(d, z) {
			if istGeschlossen(f) && f.Typ != "kontrolle" {
				waehlbar = append(waehlbar, f)
			}
		}
		find := func(id, def string) *Frage {
			for _, f := range waehlbar {
				if f.ID == id {
					return f
				}
			}
			for _, f := range waehlbar {
				if f.ID == def {
					return f
				}
			}
			return waehlbar[0]
		}
		defB := "alter"
		if z.Team {
			defB = "version"
		}
		fA := find(q.Get("a"), "vergleich")
		fB := find(q.Get("b"), defB)
		if fB == fA && len(waehlbar) > 1 {
			fB = waehlbar[0]
			if fB == fA {
				fB = waehlbar[1]
			}
		}
		leiste = renderFilterLeiste(d, z, ansicht, alle, filter, map[string]string{"a": q.Get("a"), "b": q.Get("b")})
		untertitel = "Zwei Fragen miteinander vergleichen · " + stand
		selBox := func(name string, cur *Frage) string {
			var b strings.Builder
			b.WriteString(`<select name="` + name + `">`)
			for _, f := range waehlbar {
				s := ""
				if f == cur {
					s = " selected"
				}
				b.WriteString(`<option value="` + esc(f.ID) + `"` + s + `>` + esc(kurzname(f)) + `</option>`)
			}
			b.WriteString(`</select>`)
			return b.String()
		}
		var withA []AntwortSatz
		for _, s := range selected {
			if hatAntwort(d, &s, fA) {
				withA = append(withA, s)
			}
		}
		type grp struct {
			name string
			alle bool
			rows []AntwortSatz
		}
		grps := []grp{{name: "Alle", alle: true, rows: withA}}
		for _, opt := range optionenVon(fB) {
			var rs []AntwortSatz
			for _, s := range withA {
				if waehlte(d, &s, fB, opt) {
					rs = append(rs, s)
				}
			}
			grps = append(grps, grp{name: opt, rows: rs})
		}
		var th strings.Builder
		for _, g := range grps {
			cls := ""
			if g.alle {
				cls = ` class="kreuz__alle"`
			}
			fmt.Fprintf(&th, `<th scope="col"%s>%s<small>n = %d</small></th>`, cls, esc(g.name), len(g.rows))
		}
		var tb strings.Builder
		for _, opt := range optionenVon(fA) {
			tb.WriteString(`<tr><th scope="row">` + esc(opt) + `</th>`)
			for _, g := range grps {
				if len(g.rows) == 0 {
					tb.WriteString(`<td class="zelle zelle--leer">–</td>`)
					continue
				}
				cnt := 0
				for _, s := range g.rows {
					if waehlte(d, &s, fA, opt) {
						cnt++
					}
				}
				ant := float64(cnt) / float64(len(g.rows))
				lvl := 0
				if ant > 0 {
					lvl = int(math.Min(5, math.Ceil(ant*5)))
				}
				wen := ""
				if len(g.rows) < 5 {
					wen = " zelle--wenig"
				}
				fmt.Fprintf(&tb, `<td class="zelle stufe-%d%s" data-tip="%s">%s</td>`, lvl, wen, esc(fmt.Sprintf("%d von %d (%s)", cnt, len(g.rows), fmtPct(ant))), fmtPct(ant))
			}
			tb.WriteString(`</tr>`)
		}
		hidA, hidF := "", ""
		if alle {
			hidA = `<input type="hidden" name="alle" value="1">`
		}
		if filter != nil {
			hidF = `<input type="hidden" name="filter" value="` + esc(filter.schluessel) + `">`
		}
		tbl := `<p>Noch keine Antworten zum Vergleichen.</p>`
		if len(selected) > 0 {
			tbl = `<div class="rollen"><table class="kreuz"><thead><tr><th scope="col" class="kreuz__ecke">` + esc(kurzname(fA)) + `</th>` + th.String() + `</tr></thead><tbody>` + tb.String() + `</tbody></table></div>`
		}
		inhalt = `<section class="karte nicht-drucken"><form class="vergleich-form" method="get" action="` + adresse(z, "vergleich", nil) + `" data-sofort>` + hidA + hidF + `<label><span>Diese Frage</span>` + selBox("a", fA) + `</label><label><span>aufteilen nach</span>` + selBox("b", fB) + `</label><button class="knopf knopf--klein" type="submit">Vergleichen</button></form></section>` +
			`<section class="karte"><h2>` + esc(kurzname(fA)) + ` nach ` + esc(kurzname(fB)) + `</h2><p class="leise">` + esc(fA.Text) + ` Aufgeteilt nach: ` + esc(fB.Text) + `</p>` + tbl + `</section>`
	case "texte":
		_, _, _, _, _, _, _, ergs := evalAll(d, all, selected, z)
		leiste = renderFilterLeiste(d, z, ansicht, alle, filter, nil)
		var out strings.Builder
		for i := range ergs {
			fe := &ergs[i]
			if fe.Frage.Typ != "text" {
				continue
			}
			out.WriteString(`<section class="karte"><h2>` + esc(fe.Frage.Text) + `</h2><p class="leise">` + renderFrageInfo(fe) + ` · neueste zuerst</p>`)
			if len(fe.Texte) == 0 {
				out.WriteString(`<p>Noch keine Antworten auf die offene Frage.</p>`)
			} else {
				out.WriteString(`<ol class="zitate">`)
				for j := len(fe.Texte) - 1; j >= 0; j-- {
					t := fe.Texte[j]
					var badges strings.Builder
					for _, mf := range fragenFuer(d, z) {
						if mf.Pseudo || mf.ID == "alter" || mf.ID == "zocken" {
							if s, ok := wertVon(d, t.Satz, mf).(string); ok && s != "" {
								badges.WriteString(`<span class="marke">` + esc(s) + `</span>`)
							}
						}
					}
					fmt.Fprintf(&out, `<li><p>%s</p><p class="zitate__meta">%s<span class="leise">%s Uhr</span></p></li>`, esc(t.Text), badges.String(), esc(fmtDatumZeit(t.Satz.Zeit)))
				}
				out.WriteString(`</ol>`)
			}
			out.WriteString(`</section>`)
		}
		inhalt = out.String()
	case "antworten":
		leiste = renderFilterLeiste(d, z, ansicht, alle, filter, nil)
		cols := fragenFuer(d, z)
		var th strings.Builder
		for _, f := range cols {
			fmt.Fprintf(&th, `<th scope="col" title="%s">%s</th>`, esc(f.Text), esc(kurzname(f)))
		}
		var tb strings.Builder
		start := len(selected) - 1
		count := 0
		for i := start; i >= 0 && count < 300; i-- {
			s := &selected[i]
			count++
			cls := ""
			if !s.Gueltig {
				cls = ` class="ist-ungueltig"`
			}
			valide := "nein"
			if s.Gueltig {
				valide = "ja"
			}
			var df *float64
			if s.DauerSekunden != nil {
				v := float64(*s.DauerSekunden)
				df = &v
			}
			fmt.Fprintf(&tb, `<tr%s><td>%d</td><td>%s</td><td>%s</td><td>%s</td>`, cls, i+1, esc(fmtDatumZeit(s.Zeit)), fmtMinuten(df), valide)
			for _, f := range cols {
				w := wertVon(d, s, f)
				txt := ""
				if sl := toStringSlice(w); sl != nil {
					txt = strings.Join(sl, ", ")
				} else if f.Typ == "zahl" {
					if fv, ok := toFloat(w); ok {
						txt = fmtEuroFull(fv)
					}
				} else if str, ok := w.(string); ok {
					txt = str
				} else if fv, ok := toFloat(w); ok {
					txt = strconv.FormatFloat(fv, 'f', -1, 64)
				}
				if txt == "" {
					tb.WriteString(`<td class="leise">–</td>`)
				} else if f.Typ == "text" {
					tb.WriteString(`<td class="lang">` + esc(txt) + `</td>`)
				} else {
					tb.WriteString(`<td>` + esc(txt) + `</td>`)
				}
			}
			tb.WriteString(`</tr>`)
		}
		body := `<p>Noch keine Antworten.</p>`
		if count > 0 {
			body = `<div class="rollen"><table class="tabelle tabelle--breit"><thead><tr><th scope="col">Nr</th><th scope="col">Zeit</th><th scope="col">Dauer</th><th scope="col">Gültig</th>` + th.String() + `</tr></thead><tbody>` + tb.String() + `</tbody></table></div>`
		}
		inhalt = fmt.Sprintf(`<section class="karte"><h2>%d Antworten, neueste zuerst</h2>%s</section>`, len(selected), body)
	}

	return renderFrame(d, z, ansicht, title, untertitel, inhalt, zustand, warnung, leiste), true
}
