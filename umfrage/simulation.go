package main

import (
	"compress/gzip"
	"fmt"
	"io"
	"math"
	"sort"
	"strconv"
	"strings"
)

const (
	simProVersion = 25_000
	simSeed       = uint32(20261215)
)

type lcg struct {
	seed uint32
}

func (g *lcg) next() float64 {
	g.seed = uint32(uint64(g.seed)*1664525 + 1013904223)
	return float64(g.seed) / 4294967296.0
}

func (g *lcg) pickOne(list []string) string {
	return list[int(math.Floor(g.next()*float64(len(list))))]
}

func (g *lcg) pickWeightedStr(list []string, weights []float64) string {
	sum := 0.0
	for _, w := range weights {
		sum += w
	}
	rest := g.next() * sum
	for i, w := range weights {
		rest -= w
		if rest < 0 {
			return list[i]
		}
	}
	return list[len(list)-1]
}

func (g *lcg) pickWeightedInt(list []int, weights []float64) int {
	sum := 0.0
	for _, w := range weights {
		sum += w
	}
	rest := g.next() * sum
	for i, w := range weights {
		rest -= w
		if rest < 0 {
			return list[i]
		}
	}
	return list[len(list)-1]
}

func jsRound(x float64) float64 {
	return math.Floor(x + 0.5)
}

type AntwortSatz struct {
	ID            string         `json:"id"`
	Version       string         `json:"version,omitempty"`
	Zeit          string         `json:"zeit,omitempty"`
	DauerSekunden *int           `json:"dauerSekunden"`
	Gueltig       bool           `json:"gueltig"`
	Antworten     map[string]any `json:"antworten"`
}

type SimSummary struct {
	Gesamt      int
	Gueltig     int
	Aussortiert int
	DauerMedian *float64
	Vergleich   []VergleichStat
	FragenDaten []FrageErgebnis
}

type VergleichStat struct {
	ID string
	N  int
	Ja int
}

type ZahlStat struct {
	N       int
	Median  *float64
	Schnitt *float64
	Min     *float64
	Max     *float64
	Preis   *float64
	AbPreis *int
}

type GruppenStat struct {
	Produkt string
	ZahlStat
}

type ZeileStat struct {
	Option string
	Anzahl int
}

type FrageErgebnis struct {
	Frage   *Frage
	N       int
	Zeilen  []ZeileStat
	Schnitt *float64
	Zahl    *ZahlStat
	Gruppen []GruppenStat
	AbPreis int
	Texte   []TextItem
}

type TextItem struct {
	Satz *AntwortSatz
	Text string
}

type zahlenSammler struct {
	n       int
	sum     float64
	min     float64
	max     float64
	preis   *float64
	abPreis int
	freq    map[float64]int
}

func newZahlenSammler(preis *float64) *zahlenSammler {
	return &zahlenSammler{min: math.Inf(1), max: math.Inf(-1), preis: preis, freq: make(map[float64]int)}
}

func (z *zahlenSammler) add(v float64) {
	z.n++
	z.sum += v
	if v < z.min {
		z.min = v
	}
	if v > z.max {
		z.max = v
	}
	if z.preis != nil && v >= *z.preis {
		z.abPreis++
	}
	z.freq[v]++
}

func (z *zahlenSammler) median() *float64 {
	if z.n == 0 {
		return nil
	}
	keys := make([]float64, 0, len(z.freq))
	for k := range z.freq {
		keys = append(keys, k)
	}
	sort.Float64s(keys)
	mid := z.n / 2
	left := mid
	if z.n%2 == 0 {
		left = mid - 1
	}
	seen := 0
	var leftVal float64
	leftSet := false
	for _, k := range keys {
		seen += z.freq[k]
		if !leftSet && seen > left {
			leftVal = k
			leftSet = true
		}
		if seen > mid {
			var res float64
			if z.n%2 == 1 {
				res = k
			} else {
				res = (leftVal + k) / 2
			}
			return &res
		}
	}
	return nil
}

func (z *zahlenSammler) finish() ZahlStat {
	st := ZahlStat{N: z.n, Median: z.median(), Preis: z.preis}
	if z.n > 0 {
		avg := z.sum / float64(z.n)
		mn, mx := z.min, z.max
		st.Schnitt, st.Min, st.Max = &avg, &mn, &mx
	}
	if z.preis != nil {
		ab := z.abPreis
		st.AbPreis = &ab
	}
	return st
}

func newSimPersonGen(d *EmbeddedData) func(Version, int) AntwortSatz {
	g := &lcg{seed: simSeed}
	fMap := make(map[string]*Frage, len(d.Fragen))
	for i := range d.Fragen {
		fMap[d.Fragen[i].ID] = &d.Fragen[i]
	}
	preise := make(map[string]float64, len(d.Produkte))
	for _, p := range d.Produkte {
		preise[p.UmfrageOption] = p.UnserPreis
	}
	aus := func(id string, weights []float64) string {
		return g.pickWeightedStr(fMap[id].Optionen, weights)
	}
	kontrolle := func(f *Frage) string {
		if g.next() < 0.02 {
			wrong := make([]string, 0, len(f.Optionen)-1)
			for _, o := range f.Optionen {
				if o != f.Richtig {
					wrong = append(wrong, o)
				}
			}
			return g.pickOne(wrong)
		}
		return f.Richtig
	}
	wPreis := []float64{38, 40, 16, 6}
	wNoPreis := []float64{4, 17, 43, 36}
	return func(version Version, nr int) AntwortSatz {
		alter := aus("alter", []float64{12, 31, 24, 15, 18})
		jung := false
		for idx, opt := range fMap["alter"].Optionen {
			if opt == alter {
				jung = idx < 2
				break
			}
		}
		var zocken string
		if jung {
			zocken = aus("zocken", []float64{40, 30, 12, 10, 8})
		} else {
			zocken = aus("zocken", []float64{24, 28, 17, 15, 16})
		}
		spielt := zocken != "Nie"
		a := map[string]any{"alter": alter, "zocken": zocken}
		design := 0
		if spielt {
			geraete := sichtbareOptionen(fMap["plattform"], a)
			probs := []float64{0.55, 0.31, 0.16, 0.2, 0.42}
			var pl []string
			for i, gr := range geraete {
				if g.next() < probs[i] {
					pl = append(pl, gr)
				}
			}
			if len(pl) == 0 {
				pl = []string{g.pickOne(geraete)}
			}
			a["plattform"] = pl
			design = g.pickWeightedInt([]int{1, 2, 3, 4, 5}, []float64{12, 17, 28, 26, 17})
			a["design"] = design
		}
		interesse := 0.37
		if spielt {
			interesse = 0.15 + float64(design)*0.19
		}
		fProd := fMap["produkte"]
		passend := sichtbareOptionen(fProd, a)
		prodFactors := []float64{0.62, 0.48, 0.36, 0.33, 0.35}
		var prodSel []string
		for _, o := range passend {
			if o == fProd.Exklusiv {
				continue
			}
			idx := 0
			for j, po := range fProd.Optionen {
				if po == o {
					idx = j
					break
				}
			}
			if g.next() < interesse*prodFactors[idx] {
				prodSel = append(prodSel, o)
			}
		}
		a["produkte"] = prodSel
		kaufgrund := aus("kaufgrund", []float64{34, 32, 18, 7, 9})
		a["kaufgrund"] = kaufgrund
		favorit := ""
		if len(prodSel) > 0 {
			favorit = g.pickOne(prodSel)
			a["favorit"] = favorit
			preis := preise[favorit]
			mult := 1.0
			if jung {
				mult = 0.86
			}
			faktor := mult * (0.32 + g.next()*0.8 + g.next()*0.65)
			zahlung := jsRound(preis * faktor)
			a["zahlung"] = zahlung
			passt := zahlung >= preis
			var vergleich string
			if passt {
				vergleich = aus("vergleich", wPreis)
			} else {
				vergleich = aus("vergleich", wNoPreis)
			}
			a["vergleich"] = vergleich
			ja := vergleich == "Ja, sicher" || vergleich == "Eher ja"
			if !ja {
				p0 := 65.0
				if passt {
					p0 = 0.0
				}
				a["hindernis"] = aus("hindernis", []float64{p0, 15, 10, 7, 3})
			}
			if ja {
				if kaufgrund == "Niedriger Preis" {
					a["konkurrenz"] = aus("konkurrenz", []float64{10, 29, 38, 23})
				} else {
					a["konkurrenz"] = aus("konkurrenz", []float64{30, 43, 20, 7})
				}
			} else {
				a["konkurrenz"] = aus("konkurrenz", []float64{3, 9, 33, 55})
			}
			if kaufgrund == "Gute Bewertungen" {
				a["bewertung"] = aus("bewertung", []float64{6, 25, 59, 10})
			} else {
				a["bewertung"] = aus("bewertung", []float64{8, 53, 26, 13})
			}
		} else {
			a["produkte"] = []string{fProd.Exklusiv}
		}
		a["kontrolle"] = kontrolle(fMap["kontrolle"])
		a["kontrolle2"] = kontrolle(fMap["kontrolle2"])
		if spielt {
			a["kaufort"] = []string{aus("kaufort", []float64{46, 22, 16, 10, 6})}
		} else {
			a["kaufort"] = []string{aus("kaufort", []float64{19, 13, 4, 6, 58})}
		}
		if jung {
			a["kanal"] = aus("kanal", []float64{32, 20, 21, 12, 12, 3})
		} else {
			a["kanal"] = aus("kanal", []float64{10, 18, 23, 8, 24, 17})
		}
		if g.next() < 0.15 {
			if favorit != "" {
				a["wunsch"] = g.pickOne([]string{"Versandkosten vorab anzeigen", "Vorschau des eigenen Designs", "Rabatt für Sets", "Fotos vom fertigen Produkt"})
			} else {
				a["wunsch"] = g.pickOne([]string{"Handyhülle", "Laptop-Tasche", "Gaming-Stuhl"})
			}
		}
		clean, errMsg := durchlaufen(d.Fragen, a)
		if errMsg != "" {
			panic(fmt.Sprintf("Simulation %d: %s", nr, errMsg))
		}
		base := 45.0
		if favorit != "" {
			base = 78.0
		}
		dur := int(jsRound(base + 55*g.next() + 45*g.next()))
		return AntwortSatz{
			ID:            "SIM-" + strconv.Itoa(nr),
			Version:       version.ID,
			DauerSekunden: &dur,
			Gueltig:       istGueltig(d.Fragen, clean),
			Antworten:     clean,
		}
	}
}

type simAcc struct {
	gesamt    int
	gueltig   int
	dauer     *zahlenSammler
	vNames    map[string]string
	fragen    []simFrageAcc
	vergleich []VergleichStat
}

type simFrageAcc struct {
	f       *Frage
	n       int
	opts    []string
	counts  []int
	idxMap  map[string]int
	skalaS  float64
	texte   map[string]int
	zGesamt *zahlenSammler
	gruppen []simGruppeAcc
	gMap    map[string]*zahlenSammler
}

type simGruppeAcc struct {
	produkt string
	s       *zahlenSammler
}

func newSimAcc(d *EmbeddedData, z Version) *simAcc {
	all := fragenFuer(d, z)
	vNames := make(map[string]string, len(d.Versionen))
	for _, v := range d.Versionen {
		vNames[v.ID] = v.Name
	}
	accs := make([]simFrageAcc, 0, len(all))
	for i := range all {
		f := all[i]
		if f.Archiv {
			continue
		}
		a := simFrageAcc{f: f}
		switch f.Typ {
		case "text":
			a.texte = make(map[string]int)
		case "zahl":
			a.zGesamt = newZahlenSammler(nil)
			a.gMap = make(map[string]*zahlenSammler)
			if f.Preise != nil {
				for _, prod := range d.Produkte {
					if pr, ok := f.Preise.Werte[prod.UmfrageOption]; ok {
						p := pr
						zs := newZahlenSammler(&p)
						a.gruppen = append(a.gruppen, simGruppeAcc{produkt: prod.UmfrageOption, s: zs})
						a.gMap[prod.UmfrageOption] = zs
					}
				}
			}
		default:
			a.opts = optionenVon(f)
			a.counts = make([]int, len(a.opts))
			a.idxMap = make(map[string]int, len(a.opts))
			for idx, o := range a.opts {
				a.idxMap[o] = idx
			}
		}
		accs = append(accs, a)
	}
	return &simAcc{
		dauer:     newZahlenSammler(nil),
		vNames:    vNames,
		fragen:    accs,
		vergleich: []VergleichStat{{ID: "vergleich"}, {ID: "konkurrenz"}},
	}
}

func (acc *simAcc) add(s *AntwortSatz) {
	acc.gesamt++
	if !s.Gueltig {
		return
	}
	acc.gueltig++
	if s.DauerSekunden != nil && *s.DauerSekunden > 0 {
		acc.dauer.add(float64(*s.DauerSekunden))
	}
	for i := range acc.fragen {
		fa := &acc.fragen[i]
		var w any
		if fa.f.Pseudo {
			w = acc.vNames[s.Version]
		} else {
			w = s.Antworten[fa.f.ID]
		}
		switch fa.f.Typ {
		case "text":
			if str, ok := w.(string); ok && strings.TrimSpace(str) != "" {
				fa.n++
				fa.texte[str]++
			}
		case "zahl":
			if fv, ok := toFloat(w); ok {
				fa.zGesamt.add(fv)
				if fa.f.Preise != nil {
					if prod, ok := s.Antworten[fa.f.Preise.Je].(string); ok {
						if g := fa.gMap[prod]; g != nil {
							g.add(fv)
						}
					}
				}
			}
		case "skala":
			if fv, ok := toFloat(w); ok && math.Trunc(fv) == fv {
				fa.n++
				fa.skalaS += fv
				if idx, ok := fa.idxMap[strconv.Itoa(int(fv))]; ok {
					fa.counts[idx]++
				}
			}
		case "mehrfach":
			sl := toStringSlice(w)
			if len(sl) == 0 {
				continue
			}
			fa.n++
			for _, o := range sl {
				if idx, ok := fa.idxMap[o]; ok {
					fa.counts[idx]++
				}
			}
		default:
			if str, ok := w.(string); ok && str != "" {
				fa.n++
				if idx, ok := fa.idxMap[str]; ok {
					fa.counts[idx]++
				}
			}
		}
	}
	for i := range acc.vergleich {
		if str, ok := s.Antworten[acc.vergleich[i].ID].(string); ok && str != "" {
			acc.vergleich[i].N++
			if str == "Ja, sicher" || str == "Eher ja" {
				acc.vergleich[i].Ja++
			}
		}
	}
}

func (acc *simAcc) finish() SimSummary {
	res := make([]FrageErgebnis, len(acc.fragen))
	for i := range acc.fragen {
		fa := &acc.fragen[i]
		fe := FrageErgebnis{Frage: fa.f, N: fa.n}
		switch fa.f.Typ {
		case "text":
			fe.Zeilen = make([]ZeileStat, 0, len(fa.texte))
			for opt, cnt := range fa.texte {
				fe.Zeilen = append(fe.Zeilen, ZeileStat{Option: opt, Anzahl: cnt})
			}
			sort.Slice(fe.Zeilen, func(a, b int) bool {
				if fe.Zeilen[a].Anzahl != fe.Zeilen[b].Anzahl {
					return fe.Zeilen[a].Anzahl > fe.Zeilen[b].Anzahl
				}
				return fe.Zeilen[a].Option < fe.Zeilen[b].Option
			})
		case "zahl":
			zs := fa.zGesamt.finish()
			fe.Zahl = &zs
			fe.N = zs.N
			fe.Gruppen = make([]GruppenStat, len(fa.gruppen))
			for j, g := range fa.gruppen {
				gs := g.s.finish()
				fe.Gruppen[j] = GruppenStat{Produkt: g.produkt, ZahlStat: gs}
				if gs.AbPreis != nil {
					fe.AbPreis += *gs.AbPreis
				}
			}
		default:
			fe.Zeilen = make([]ZeileStat, len(fa.opts))
			for j, o := range fa.opts {
				fe.Zeilen[j] = ZeileStat{Option: o, Anzahl: fa.counts[j]}
			}
			if fa.f.Typ == "skala" && fa.n > 0 {
				avg := fa.skalaS / float64(fa.n)
				fe.Schnitt = &avg
			}
		}
		res[i] = fe
	}
	return SimSummary{
		Gesamt:      acc.gesamt,
		Gueltig:     acc.gueltig,
		Aussortiert: acc.gesamt - acc.gueltig,
		DauerMedian: acc.dauer.median(),
		Vergleich:   acc.vergleich,
		FragenDaten: res,
	}
}

func buildSimulation(d *EmbeddedData) map[string]SimSummary {
	person := newSimPersonGen(d)
	team := newSimAcc(d, d.Team)
	out := make(map[string]SimSummary, len(d.Versionen)+1)
	nr := 0
	for _, v := range d.Versionen {
		acc := newSimAcc(d, v)
		for i := 0; i < simProVersion; i++ {
			nr++
			s := person(v, nr)
			acc.add(&s)
			team.add(&s)
		}
		out[v.ID] = acc.finish()
	}
	out[d.Team.ID] = team.finish()
	return out
}

func writeSimulationCSV(d *EmbeddedData, w io.Writer, z Version) error {
	gw, err := gzip.NewWriterLevel(w, gzip.BestSpeed)
	if err != nil {
		return err
	}
	defer gw.Close()
	if err := writeCSVHeader(d, gw, true); err != nil {
		return err
	}
	person := newSimPersonGen(d)
	vNames := make(map[string]string, len(d.Versionen))
	for _, v := range d.Versionen {
		vNames[v.ID] = v.Name
	}
	var sb strings.Builder
	nr := 0
	for _, v := range d.Versionen {
		keep := z.Team || z.ID == v.ID
		for i := 0; i < simProVersion; i++ {
			nr++
			s := person(v, nr)
			if !keep {
				continue
			}
			sb.Reset()
			writeCSVRow(d, &sb, &s, 0, true, vNames)
			if _, err := io.WriteString(gw, sb.String()); err != nil {
				return err
			}
		}
	}
	return gw.Close()
}
