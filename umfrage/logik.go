package main

import (
	"fmt"
	"math"
	"regexp"
	"strings"
)

type Bedingung struct {
	Alle       []Bedingung `json:"alle,omitempty"`
	Eine       []Bedingung `json:"eine,omitempty"`
	Frage      string      `json:"frage,omitempty"`
	Ist        []string    `json:"ist,omitempty"`
	Nicht      []string    `json:"nicht,omitempty"`
	Kleiner    any         `json:"kleiner,omitempty"`
	Mindestens any         `json:"mindestens,omitempty"`
}

type PreiseDef struct {
	Je    string             `json:"je"`
	Werte map[string]float64 `json:"werte"`
}

type TextWenn struct {
	Wenn      Bedingung         `json:"wenn"`
	Text      string            `json:"text"`
	Varianten map[string]string `json:"varianten,omitempty"`
}

type Platzhalter struct {
	Frage  any                          `json:"frage"`
	Werte  map[string]map[string]any    `json:"werte"`
	Betrag string                       `json:"betrag,omitempty"`
}

type Frage struct {
	ID             string               `json:"id"`
	Typ            string               `json:"typ"`
	Pseudo         bool                 `json:"pseudo,omitempty"`
	Archiv         bool                 `json:"archiv,omitempty"`
	Kurz           string               `json:"kurz,omitempty"`
	Text           string               `json:"text"`
	Vorlage        string               `json:"vorlage,omitempty"`
	Hinweis        string               `json:"hinweis,omitempty"`
	Gefragt        string               `json:"gefragt,omitempty"`
	Min            any                  `json:"min,omitempty"`
	Max            any                  `json:"max,omitempty"`
	MaxLaenge      int                  `json:"maxLaenge,omitempty"`
	Optionen       []string             `json:"optionen,omitempty"`
	Ausgeblendet   []string             `json:"ausgeblendet,omitempty"`
	OptionenAus    string               `json:"optionenAus,omitempty"`
	OptionWenn     map[string]Bedingung `json:"optionWenn,omitempty"`
	Wenn           *Bedingung           `json:"wenn,omitempty"`
	TextWenn       []TextWenn           `json:"textWenn,omitempty"`
	Automatisch    bool                 `json:"automatisch,omitempty"`
	Exklusiv       string               `json:"exklusiv,omitempty"`
	Richtig        string               `json:"richtig,omitempty"`
	Preise         *PreiseDef           `json:"preise,omitempty"`
	Sekundaer      string               `json:"sekundaer,omitempty"`
	Betrag         string               `json:"betrag,omitempty"`
	Platzhalter    *Platzhalter         `json:"platzhalter,omitempty"`
}

type Version struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Port int    `json:"port,omitempty"`
	Team bool   `json:"team,omitempty"`
}

type Produkt struct {
	UmfrageOption string  `json:"umfrageOption"`
	UnserPreis    float64 `json:"unserPreis"`
}

type MarktHinweis struct {
	Zahl string `json:"zahl"`
	Text string `json:"text"`
	Jahr string `json:"jahr"`
}

type EmbeddedData struct {
	Stand                       string           `json:"stand"`
	Team                        Version          `json:"team"`
	Versionen                   []Version        `json:"versionen"`
	Produkte                    []Produkt        `json:"produkte"`
	MarktHinweise               []MarktHinweis   `json:"marktHinweise"`
	Fragen                      []Frage          `json:"fragen"`
	OeffentlicheFragenByVersion map[string][]any `json:"oeffentlicheFragenByVersion"`
	OeffentlichParsed           map[string][]Frage `json:"-"`
}

func formatEuro(v float64) string {
	neg := v < 0
	if neg {
		v = -v
	}
	var s string
	if math.Trunc(v) == v {
		s = fmt.Sprintf("%.0f", v)
	} else {
		s = strings.ReplaceAll(fmt.Sprintf("%.2f", v), ".", ",")
	}
	// Insert German thousands separator for integer part if needed
	parts := strings.SplitN(s, ",", 2)
	intPart := parts[0]
	var out strings.Builder
	for i, ch := range intPart {
		if i > 0 && (len(intPart)-i)%3 == 0 {
			out.WriteByte('.')
		}
		out.WriteRune(ch)
	}
	if len(parts) == 2 {
		out.WriteByte(',')
		out.WriteString(parts[1])
	}
	if neg {
		return "-" + out.String() + "\u00a0€"
	}
	return out.String() + "\u00a0€"
}

func toFloat(v any) (float64, bool) {
	switch x := v.(type) {
	case float64:
		if math.IsNaN(x) || math.IsInf(x, 0) {
			return 0, false
		}
		return x, true
	case int:
		return float64(x), true
	case int64:
		return float64(x), true
	default:
		return 0, false
	}
}

func toStringSlice(v any) []string {
	switch x := v.(type) {
	case []string:
		return x
	case []any:
		res := make([]string, 0, len(x))
		for _, item := range x {
			if s, ok := item.(string); ok {
				res = append(res, s)
			}
		}
		return res
	default:
		return nil
	}
}

func grenzeVon(g any, antworten map[string]any) (float64, bool) {
	if f, ok := toFloat(g); ok {
		return f, true
	}
	m, ok := g.(map[string]any)
	if !ok {
		return 0, false
	}
	je, _ := m["je"].(string)
	werte, ok := m["werte"].(map[string]any)
	if !ok {
		return 0, false
	}
	key, _ := antworten[je].(string)
	return toFloat(werte[key])
}

func containsStr(slice []string, target string) bool {
	for _, s := range slice {
		if s == target {
			return true
		}
	}
	return false
}

func erfuellt(b Bedingung, antworten map[string]any) bool {
	if len(b.Alle) > 0 {
		for _, sub := range b.Alle {
			if !erfuellt(sub, antworten) {
				return false
			}
		}
		return true
	}
	if len(b.Eine) > 0 {
		for _, sub := range b.Eine {
			if erfuellt(sub, antworten) {
				return true
			}
		}
		return false
	}
	if b.Frage == "" {
		return true
	}
	raw, exists := antworten[b.Frage]
	if !exists || raw == nil {
		return false
	}
	var liste []string
	switch v := raw.(type) {
	case []string:
		liste = v
	case []any:
		liste = toStringSlice(v)
	case string:
		if v == "" {
			return false
		}
		liste = []string{v}
	case float64:
		liste = []string{fmt.Sprintf("%g", v)}
	case int:
		liste = []string{fmt.Sprintf("%d", v)}
	}
	if len(liste) == 0 {
		return false
	}
	if b.Kleiner != nil || b.Mindestens != nil {
		gRaw := b.Kleiner
		if gRaw == nil {
			gRaw = b.Mindestens
		}
		grenze, ok := grenzeVon(gRaw, antworten)
		numVal, numOk := toFloat(raw)
		if !ok || !numOk {
			return false
		}
		if b.Kleiner != nil {
			return numVal < grenze
		}
		return numVal >= grenze
	}
	if len(b.Ist) > 0 {
		for _, w := range liste {
			if containsStr(b.Ist, w) {
				return true
			}
		}
		return false
	}
	if len(b.Nicht) > 0 {
		for _, w := range liste {
			if containsStr(b.Nicht, w) {
				return false
			}
		}
		return true
	}
	return true
}

func sichtbareOptionen(f *Frage, antworten map[string]any) []string {
	if len(f.Optionen) == 0 {
		return nil
	}
	out := make([]string, 0, len(f.Optionen))
	var aus []string
	if f.OptionenAus != "" {
		aus = toStringSlice(antworten[f.OptionenAus])
	}
	for _, opt := range f.Optionen {
		if containsStr(f.Ausgeblendet, opt) {
			continue
		}
		if f.OptionenAus != "" && !containsStr(aus, opt) {
			continue
		}
		if cond, has := f.OptionWenn[opt]; has && !erfuellt(cond, antworten) {
			continue
		}
		out = append(out, opt)
	}
	return out
}

func wertPruefen(f *Frage, raw any, optionen []string) (any, string) {
	switch f.Typ {
	case "einfach", "kontrolle":
		s, ok := raw.(string)
		if !ok {
			return nil, "fehlt"
		}
		if containsStr(optionen, s) {
			return s, ""
		}
		return nil, "hat eine Antwort, die hier nicht passt"
	case "mehrfach":
		inSlice := toStringSlice(raw)
		if inSlice == nil {
			return nil, "fehlt"
		}
		var auswahl []string
		for _, opt := range optionen {
			if containsStr(inSlice, opt) {
				auswahl = append(auswahl, opt)
			}
		}
		if len(auswahl) == 0 {
			return nil, "fehlt"
		}
		if f.Exklusiv != "" && containsStr(auswahl, f.Exklusiv) && len(auswahl) > 1 {
			return nil, fmt.Sprintf("hat „%s“ zusammen mit anderen Antworten", f.Exklusiv)
		}
		return auswahl, ""
	case "skala":
		fv, ok := toFloat(raw)
		if !ok || math.Trunc(fv) != fv || fv < 1 || fv > 5 {
			return nil, "fehlt"
		}
		return int(fv), ""
	case "zahl":
		fv, ok := toFloat(raw)
		if !ok {
			return nil, "fehlt"
		}
		betrag := math.Round(fv*100) / 100
		minV := 0.0
		if mv, ok := toFloat(f.Min); ok {
			minV = mv
		}
		maxV := 1000.0
		if mv, ok := toFloat(f.Max); ok {
			maxV = mv
		}
		if betrag < minV || betrag > maxV {
			return nil, "liegt außerhalb des erlaubten Bereichs"
		}
		return betrag, ""
	case "text":
		s, ok := raw.(string)
		if !ok {
			return "", ""
		}
		s = strings.TrimSpace(s)
		maxL := f.MaxLaenge
		if maxL == 0 {
			maxL = 500
		}
		runes := []rune(s)
		if len(runes) > maxL {
			s = string(runes[:maxL])
		}
		return s, ""
	default:
		return nil, fmt.Sprintf("hat den unbekannten Fragetyp „%s“", f.Typ)
	}
}

func durchlaufen(fragen []Frage, eingabe map[string]any) (map[string]any, string) {
	antworten := make(map[string]any, len(fragen))
	for i := range fragen {
		f := &fragen[i]
		if f.Archiv {
			continue
		}
		if f.Wenn != nil && !erfuellt(*f.Wenn, antworten) {
			continue
		}
		opts := sichtbareOptionen(f, antworten)
		if len(f.Optionen) > 0 && len(opts) == 0 {
			continue
		}
		if f.Automatisch && len(opts) == 1 {
			antworten[f.ID] = opts[0]
			continue
		}
		val, errMsg := wertPruefen(f, eingabe[f.ID], opts)
		if errMsg != "" {
			return nil, fmt.Sprintf("Frage „%s“ %s", f.ID, errMsg)
		}
		antworten[f.ID] = val
	}
	return antworten, ""
}

func istGueltig(fragen []Frage, antworten map[string]any) bool {
	for i := range fragen {
		if fragen[i].Typ == "kontrolle" {
			v, _ := antworten[fragen[i].ID].(string)
			if v != fragen[i].Richtig {
				return false
			}
		}
	}
	return true
}

func platzhalterSchluessel(ph *Platzhalter, antworten map[string]any) string {
	switch q := ph.Frage.(type) {
	case string:
		v, _ := antworten[q].(string)
		return v
	case []any:
		parts := make([]string, len(q))
		for i, item := range q {
			id, _ := item.(string)
			parts[i], _ = antworten[id].(string)
		}
		return strings.Join(parts, " | ")
	default:
		return ""
	}
}

var rePlaceholder = regexp.MustCompile(`\{(\w+)\}`)

func fuellen(text string, f *Frage, antworten map[string]any) string {
	if text == "" || f.Platzhalter == nil {
		return text
	}
	key := platzhalterSchluessel(f.Platzhalter, antworten)
	werte := make(map[string]any)
	for k, v := range f.Platzhalter.Werte[key] {
		werte[k] = v
	}
	if f.Platzhalter.Betrag != "" {
		if b, ok := toFloat(antworten[f.Platzhalter.Betrag]); ok {
			werte["betrag"] = formatEuro(b)
			if pw, ok := toFloat(werte["preisWert"]); ok {
				diff := math.Round(math.Abs(pw-b)*100) / 100
				werte["differenz"] = formatEuro(diff)
			}
		}
	}
	return rePlaceholder.ReplaceAllStringFunc(text, func(match string) string {
		name := match[1 : len(match)-1]
		if s, ok := werte[name].(string); ok {
			return s
		}
		return match
	})
}

func frageText(f *Frage, antworten map[string]any) string {
	for _, tw := range f.TextWenn {
		if erfuellt(tw.Wenn, antworten) {
			return fuellen(tw.Text, f, antworten)
		}
	}
	return fuellen(f.Text, f, antworten)
}

func hinweisText(f *Frage, antworten map[string]any) string {
	return fuellen(f.Hinweis, f, antworten)
}
