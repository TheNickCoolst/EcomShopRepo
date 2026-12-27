package main

import (
	"bufio"
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	_ "embed"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"math"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/signal"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
	_ "time/tzdata"
)

//go:embed data.json
var rawDataJSON []byte

var (
	berlinLoc *time.Location
	reHost    = regexp.MustCompile(`^[a-zA-Z0-9.-]+(:\d{1,5})?$`)
	reDigits  = regexp.MustCompile(`^\d{1,16}$`)
)

var staticFiles = map[string][2]string{
	"/umfrage.css":          {"umfrage.css", "text/css; charset=utf-8"},
	"/umfrage.js":           {"umfrage.js", "text/javascript; charset=utf-8"},
	"/logik.js":             {"logik.js", "text/javascript; charset=utf-8"},
	"/zentrum.css":          {"zentrum.css", "text/css; charset=utf-8"},
	"/zentrum.js":           {"zentrum.js", "text/javascript; charset=utf-8"},
	"/logo-lootlager.png":   {"logo-lootlager.png", "image/png"},
	"/hero-truhe.webp":      {"hero-truhe.webp", "image/webp"},
	"/favicon.png":          {"favicon.png", "image/png"},
	"/apple-touch-icon.png": {"apple-touch-icon.png", "image/png"},
}

type rateEntry struct {
	start int64
	count int
}

type rateLimiter struct {
	mu       sync.Mutex
	windowMs int64
	limit    int
	entries  map[string]*rateEntry
}

func newRateLimiter(windowMs int64, limit int) *rateLimiter {
	return &rateLimiter{windowMs: windowMs, limit: limit, entries: make(map[string]*rateEntry)}
}

func (rl *rateLimiter) tooMany(key string) bool {
	rl.mu.Lock()
	defer rl.mu.Unlock()
	e := rl.entries[key]
	return e != nil && time.Now().UnixMilli()-e.start <= rl.windowMs && e.count >= rl.limit
}

func (rl *rateLimiter) hit(key string) {
	rl.mu.Lock()
	defer rl.mu.Unlock()
	now := time.Now().UnixMilli()
	e := rl.entries[key]
	if e == nil || now-e.start > rl.windowMs {
		if len(rl.entries) > 5000 {
			clear(rl.entries)
		}
		rl.entries[key] = &rateEntry{start: now, count: 1}
	} else {
		e.count++
	}
}

type App struct {
	data       *EmbeddedData
	publicDir  string
	dataDir    string
	noVolume   bool
	sessionKey []byte
	indexHTML  string
	writeMu    sync.Mutex
	simMu      sync.Mutex
	simCache   map[string]SimSummary

	answerLim *rateLimiter
	failLim   *rateLimiter
	failAll   *rateLimiter
}

func (a *App) applySecurity(w http.ResponseWriter) {
	h := w.Header()
	h.Set("Content-Security-Policy", "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'")
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Referrer-Policy", "same-origin")
	h.Set("X-Robots-Tag", "noindex, nofollow")
	h.Set("Cache-Control", "no-store")
}

func (a *App) versionByID(id string) (Version, bool) {
	for _, v := range a.data.Versionen {
		if v.ID == id {
			return v, true
		}
	}
	return Version{}, false
}

func (a *App) zentrumByID(id string) (Version, bool) {
	if id == a.data.Team.ID {
		return a.data.Team, true
	}
	return a.versionByID(id)
}

func passwordFor(z Version) string {
	if z.Team {
		return os.Getenv("ADMIN_PASSWORT")
	}
	if p := os.Getenv(passwortVariable(z)); p != "" {
		return p
	}
	return os.Getenv("ADMIN_PASSWORT")
}

func checkPassword(input string, z Version) bool {
	pw := passwordFor(z)
	if pw == "" {
		return false
	}
	h1 := sha256.Sum256([]byte(input))
	h2 := sha256.Sum256([]byte(pw))
	return subtle.ConstantTimeCompare(h1[:], h2[:]) == 1
}

func (a *App) signSession(payload string) []byte {
	h := hmac.New(sha256.New, a.sessionKey)
	_, _ = h.Write([]byte(payload))
	return h.Sum(nil)
}

func (a *App) makeCookieValue(z Version) string {
	exp := time.Now().UnixMilli() + 12*60*60*1000
	payload := fmt.Sprintf("%s.%d", z.ID, exp)
	return payload + "." + base64.RawURLEncoding.EncodeToString(a.signSession(payload))
}

func (a *App) isAuthed(r *http.Request, z Version) bool {
	c, err := r.Cookie("lootlager_" + z.ID)
	if err != nil {
		return false
	}
	parts := strings.Split(c.Value, ".")
	if len(parts) != 3 || parts[0] != z.ID || !reDigits.MatchString(parts[1]) || parts[2] == "" {
		return false
	}
	exp, err := strconv.ParseInt(parts[1], 10, 64)
	if err != nil || exp <= time.Now().UnixMilli() {
		return false
	}
	got, err := base64.RawURLEncoding.DecodeString(parts[2])
	if err != nil {
		return false
	}
	want := a.signSession(parts[0] + "." + parts[1])
	return len(got) == len(want) && subtle.ConstantTimeCompare(got, want) == 1
}

func isHTTPS(r *http.Request) bool {
	return strings.TrimSpace(strings.Split(r.Header.Get("X-Forwarded-Proto"), ",")[0]) == "https"
}

func setSessionCookie(w http.ResponseWriter, r *http.Request, z Version, val string, maxAge int) {
	sec := ""
	if isHTTPS(r) {
		sec = "; Secure"
	}
	w.Header().Set("Set-Cookie", fmt.Sprintf("lootlager_%s=%s; Path=/%s/auswertung; Max-Age=%d; HttpOnly; SameSite=Lax%s", z.ID, val, z.ID, maxAge, sec))
}

func clientIP(r *http.Request) string {
	if ip := r.Header.Get("X-Real-IP"); ip != "" {
		return strings.TrimSpace(strings.Split(ip, ",")[0])
	}
	if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
		return strings.TrimSpace(strings.Split(xff, ",")[0])
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err == nil {
		return host
	}
	return r.RemoteAddr
}

func foreignOrigin(r *http.Request) bool {
	origin := r.Header.Get("Origin")
	if origin == "" {
		return false
	}
	u, err := url.Parse(origin)
	if err != nil {
		return true
	}
	xfh := strings.TrimSpace(strings.Split(r.Header.Get("X-Forwarded-Host"), ",")[0])
	return u.Host != r.Host && (xfh == "" || u.Host != xfh)
}

func baseURL(r *http.Request) string {
	host := strings.TrimSpace(strings.Split(r.Header.Get("X-Forwarded-Host"), ",")[0])
	if host == "" {
		host = r.Host
	}
	if !reHost.MatchString(host) {
		host = "localhost"
	}
	scheme := "http"
	if isHTTPS(r) {
		scheme = "https"
	}
	return scheme + "://" + host
}

func (a *App) answerFile(v Version) string {
	return filepath.Join(a.dataDir, "antworten-"+v.ID+".jsonl")
}

func (a *App) saveAnswer(v Version, s AntwortSatz) error {
	a.writeMu.Lock()
	defer a.writeMu.Unlock()
	if err := os.MkdirAll(a.dataDir, 0o755); err != nil {
		return err
	}
	line, err := json.Marshal(s)
	if err != nil {
		return err
	}
	f, err := os.OpenFile(a.answerFile(v), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	defer f.Close()
	_, err = f.Write(append(line, '\n'))
	return err
}

func (a *App) readVersionAnswers(v Version) ([]AntwortSatz, error) {
	f, err := os.Open(a.answerFile(v))
	if err != nil {
		if os.IsNotExist(err) {
			return nil, nil
		}
		return nil, err
	}
	defer f.Close()
	var out []AntwortSatz
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 0, 16*1024), 1024*1024)
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if line == "" {
			continue
		}
		var s AntwortSatz
		if err := json.Unmarshal([]byte(line), &s); err == nil {
			s.Version = v.ID
			out = append(out, s)
		}
	}
	return out, sc.Err()
}

func (a *App) readCenterAnswers(z Version) ([]AntwortSatz, error) {
	if !z.Team {
		return a.readVersionAnswers(z)
	}
	var all []AntwortSatz
	for _, v := range a.data.Versionen {
		part, err := a.readVersionAnswers(v)
		if err != nil {
			return nil, err
		}
		all = append(all, part...)
	}
	sort.Slice(all, func(i, j int) bool { return all[i].Zeit < all[j].Zeit })
	return all, nil
}

func (a *App) getSim(id string) SimSummary {
	a.simMu.Lock()
	defer a.simMu.Unlock()
	if a.simCache == nil {
		a.simCache = buildSimulation(a.data)
	}
	return a.simCache[id]
}

func newUUID() string {
	var b [16]byte
	_, _ = rand.Read(b[:])
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	return fmt.Sprintf("%x-%x-%x-%x-%x", b[0:4], b[4:6], b[6:8], b[8:10], b[10:16])
}

func writeHTML(w http.ResponseWriter, status int, body string) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(status)
	_, _ = io.WriteString(w, body)
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeText(w http.ResponseWriter, status int, body string) {
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.WriteHeader(status)
	_, _ = io.WriteString(w, body)
}

func (a *App) warnText() string {
	if !a.noVolume {
		return ""
	}
	return `<strong>Achtung: Kein Volume angehängt.</strong> Die Antworten gehen beim nächsten Deploy oder Neustart verloren. In Railway beim Dienst ein Volume mit dem Pfad <code>/daten</code> anlegen (Anleitung in umfrage/README.md).`
}

func (a *App) handleCenter(w http.ResponseWriter, r *http.Request, z Version, ansicht, ownPortID string) {
	ziel := ""
	if ansicht == "simulation" || (ansicht == "anmelden" && r.URL.Query().Get("ziel") == "simulation") {
		ziel = "simulation"
	}
	loginURL := adresse(z, "anmelden", map[string]string{"ziel": ziel})
	locked := passwordFor(z) == ""

	if ansicht == "anmelden" {
		if r.Method == http.MethodGet {
			if !locked && a.isAuthed(r, z) {
				http.Redirect(w, r, adresse(z, ziel, nil), http.StatusSeeOther)
				return
			}
			st := http.StatusOK
			if locked {
				st = http.StatusServiceUnavailable
			}
			writeHTML(w, st, anmeldeSeite(a.data, z, "", locked))
			return
		}
		if r.Method == http.MethodPost {
			if locked {
				writeHTML(w, http.StatusServiceUnavailable, anmeldeSeite(a.data, z, "", true))
				return
			}
			if foreignOrigin(r) {
				writeText(w, http.StatusForbidden, "Nicht erlaubt.")
				return
			}
			ip := clientIP(r)
			if a.failLim.tooMany(ip) || a.failAll.tooMany("alle") {
				writeHTML(w, http.StatusTooManyRequests, anmeldeSeite(a.data, z, "Zu viele falsche Versuche. Bitte in 10 Minuten noch einmal probieren.", false))
				return
			}
			raw, _ := io.ReadAll(io.LimitReader(r.Body, 4096))
			vals, _ := url.ParseQuery(string(raw))
			if !checkPassword(vals.Get("passwort"), z) {
				a.failLim.hit(ip)
				a.failAll.hit("alle")
				time.Sleep(400 * time.Millisecond)
				writeHTML(w, http.StatusUnauthorized, anmeldeSeite(a.data, z, "Das Passwort stimmt nicht.", false))
				return
			}
			setSessionCookie(w, r, z, a.makeCookieValue(z), 12*60*60)
			http.Redirect(w, r, adresse(z, ziel, nil), http.StatusSeeOther)
			return
		}
		writeText(w, http.StatusMethodNotAllowed, "Nicht erlaubt.")
		return
	}

	if ansicht == "abmelden" && r.Method == http.MethodPost {
		setSessionCookie(w, r, z, "weg", 0)
		http.Redirect(w, r, loginURL, http.StatusSeeOther)
		return
	}

	if locked || !a.isAuthed(r, z) {
		if r.Method == http.MethodGet {
			http.Redirect(w, r, loginURL, http.StatusSeeOther)
			return
		}
		writeText(w, http.StatusUnauthorized, "Bitte zuerst anmelden.")
		return
	}

	if r.Method == http.MethodGet && ansicht == "simulation.csv" {
		total := simProVersion
		if z.Team {
			total = simProVersion * len(a.data.Versionen)
		}
		w.Header().Set("Content-Type", "text/csv; charset=utf-8")
		w.Header().Set("Content-Encoding", "gzip")
		w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="lootlager-simulation-%s-%d.csv"`, z.ID, total))
		_ = writeSimulationCSV(a.data, w, z)
		return
	}

	if r.Method == http.MethodGet && ansicht == "antworten.csv" {
		all, err := a.readCenterAnswers(z)
		if err != nil {
			writeText(w, http.StatusInternalServerError, "Serverfehler")
			return
		}
		tag := time.Now().UTC().Format("2006-01-02")
		w.Header().Set("Content-Type", "text/csv; charset=utf-8")
		w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="lootlager-umfrage-%s-%s.csv"`, z.ID, tag))
		_ = writeCSVHeader(a.data, w, false)
		vNames := make(map[string]string, len(a.data.Versionen))
		for _, v := range a.data.Versionen {
			vNames[v.ID] = v.Name
		}
		var sb strings.Builder
		for i := range all {
			sb.Reset()
			writeCSVRow(a.data, &sb, &all[i], i+1, false, vNames)
			_, _ = io.WriteString(w, sb.String())
		}
		return
	}

	if r.Method == http.MethodPost && ansicht == "zuruecksetzen" {
		if foreignOrigin(r) {
			writeText(w, http.StatusForbidden, "Nicht erlaubt.")
			return
		}
		if z.Team {
			writeText(w, http.StatusBadRequest, "Im Team-Zentrum kann nichts gelöscht werden. Bitte im Zentrum der einzelnen Version zurücksetzen.")
			return
		}
		raw, _ := io.ReadAll(io.LimitReader(r.Body, 16*1024))
		vals, _ := url.ParseQuery(string(raw))
		if vals.Get("bestaetigung") != "LÖSCHEN" {
			writeText(w, http.StatusBadRequest, "Zum Löschen bitte genau LÖSCHEN eintippen.")
			return
		}
		stamp := time.Now().UTC().Format("2006-01-02T15-04-05")
		a.writeMu.Lock()
		err := os.Rename(a.answerFile(z), filepath.Join(a.dataDir, fmt.Sprintf("sicherung-%s-%s.jsonl", z.ID, stamp)))
		a.writeMu.Unlock()
		if err != nil && !os.IsNotExist(err) {
			writeText(w, http.StatusInternalServerError, "Serverfehler")
			return
		}
		http.Redirect(w, r, adresse(z, "", nil), http.StatusSeeOther)
		return
	}

	if r.Method == http.MethodGet {
		var sim *SimSummary
		var all []AntwortSatz
		var err error
		if ansicht == "simulation" {
			s := a.getSim(z.ID)
			sim = &s
		} else {
			all, err = a.readCenterAnswers(z)
			if err != nil {
				writeText(w, http.StatusInternalServerError, "Serverfehler")
				return
			}
		}
		page, ok := renderZentrum(a.data, z, ansicht, all, sim, r.URL.Query(), baseURL(r), ownPortID, a.warnText())
		if ok {
			writeHTML(w, http.StatusOK, page)
			return
		}
	}
	writeText(w, http.StatusNotFound, "Diese Ansicht gibt es nicht.")
}

func (a *App) makeHandler(ownVer *Version) http.Handler {
	ownPortID := ""
	if ownVer != nil {
		ownPortID = ownVer.ID
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		a.applySecurity(w)
		weg := r.URL.Path
		if len(weg) > 1 {
			weg = strings.TrimRight(weg, "/")
		}
		if ownVer != nil && weg == "/" {
			weg = "/" + ownVer.ID
		}
		if ownVer != nil && r.Method == http.MethodGet && (weg == "/auswertung" || strings.HasPrefix(weg, "/auswertung/")) {
			dst := "/" + ownVer.ID + weg
			if r.URL.RawQuery != "" {
				dst += "?" + r.URL.RawQuery
			}
			http.Redirect(w, r, dst, http.StatusSeeOther)
			return
		}

		if r.Method == http.MethodGet {
			if spec, ok := staticFiles[weg]; ok {
				fp := filepath.Join(a.publicDir, spec[0])
				if strings.HasPrefix(spec[1], "image/") {
					w.Header().Set("Cache-Control", "public, max-age=86400")
				}
				w.Header().Set("Content-Type", spec[1])
				http.ServeFile(w, r, fp)
				return
			}
			if weg == "/" {
				writeHTML(w, http.StatusOK, auswahlSeite(a.data))
				return
			}
			if weg == "/gesund" {
				writeText(w, http.StatusOK, "ok")
				return
			}
			if weg == "/api/fragen" {
				vid := r.URL.Query().Get("version")
				q := a.data.OeffentlicheFragenByVersion[vid]
				if q == nil {
					q = a.data.OeffentlicheFragenByVersion[a.data.Versionen[0].ID]
				}
				writeJSON(w, http.StatusOK, q)
				return
			}
		}

		if r.Method == http.MethodPost && weg == "/api/antwort" {
			ip := clientIP(r)
			if a.answerLim.tooMany(ip) {
				writeJSON(w, http.StatusTooManyRequests, map[string]string{"fehler": "Zu viele Antworten von diesem Gerät. Bitte später noch einmal."})
				return
			}
			raw, err := io.ReadAll(io.LimitReader(r.Body, 16*1024+1))
			if err != nil || len(raw) > 16*1024 {
				writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"fehler": "Die Antwort konnte nicht gelesen werden."})
				return
			}
			var in struct {
				Version       string         `json:"version"`
				Antworten     map[string]any `json:"antworten"`
				DauerSekunden float64        `json:"dauerSekunden"`
			}
			if err := json.Unmarshal(raw, &in); err != nil {
				writeJSON(w, http.StatusBadRequest, map[string]string{"fehler": "Die Antwort konnte nicht gelesen werden."})
				return
			}
			v, ok := a.versionByID(in.Version)
			if !ok {
				writeJSON(w, http.StatusBadRequest, map[string]string{"fehler": "Diese Version der Umfrage gibt es nicht. Bitte den Link noch einmal öffnen."})
				return
			}
			if in.Antworten == nil {
				writeJSON(w, http.StatusBadRequest, map[string]string{"fehler": "Antworten fehlen"})
				return
			}
			clean, errMsg := durchlaufen(a.data.Fragen, in.Antworten)
			if errMsg != "" {
				writeJSON(w, http.StatusBadRequest, map[string]string{"fehler": errMsg})
				return
			}
			a.answerLim.hit(ip)
			var dur *int
			if !math.IsNaN(in.DauerSekunden) && !math.IsInf(in.DauerSekunden, 0) && in.DauerSekunden > 0 {
				d := int(jsRound(in.DauerSekunden))
				if d > 3600 {
					d = 3600
				}
				dur = &d
			}
			sat := AntwortSatz{
				ID:            newUUID(),
				Zeit:          time.Now().UTC().Format("2006-01-02T15:04:05.000Z"),
				DauerSekunden: dur,
				Gueltig:       istGueltig(a.data.Fragen, clean),
				Antworten:     clean,
			}
			if err := a.saveAnswer(v, sat); err != nil {
				log.Printf("save error: %v", err)
				writeText(w, http.StatusInternalServerError, "Serverfehler")
				return
			}
			writeJSON(w, http.StatusCreated, map[string]any{"ok": true, "marktdaten": a.data.MarktHinweise, "stand": a.data.Stand})
			return
		}

		parts := strings.Split(strings.TrimPrefix(weg, "/"), "/")
		if weg == "/" {
			parts = nil
		}
		if r.Method == http.MethodGet && len(parts) > 0 && parts[0] == "auswertung" {
			http.Redirect(w, r, adresse(a.data.Team, "", nil), http.StatusSeeOther)
			return
		}
		if r.Method == http.MethodGet && len(parts) == 1 {
			if v, ok := a.versionByID(parts[0]); ok {
				page := strings.ReplaceAll(a.indexHTML, "{{VERSION}}", esc(v.ID))
				page = strings.ReplaceAll(page, "{{NAME}}", esc(v.Name))
				writeHTML(w, http.StatusOK, page)
				return
			}
		}
		if len(parts) >= 2 && len(parts) <= 3 && parts[1] == "auswertung" {
			if z, ok := a.zentrumByID(parts[0]); ok {
				ans := ""
				if len(parts) == 3 {
					ans = parts[2]
				}
				a.handleCenter(w, r, z, ans, ownPortID)
				return
			}
		}
		writeText(w, http.StatusNotFound, "Nicht gefunden: "+weg)
	})
}

func main() {
	var err error
	berlinLoc, err = time.LoadLocation("Europe/Berlin")
	if err != nil {
		berlinLoc = time.FixedZone("CET", 3600)
	}
	var data EmbeddedData
	if err := json.Unmarshal(rawDataJSON, &data); err != nil {
		log.Fatalf("decode embedded data: %v", err)
	}
	data.OeffentlichParsed = make(map[string][]Frage, len(data.OeffentlicheFragenByVersion))
	for k, v := range data.OeffentlicheFragenByVersion {
		b, _ := json.Marshal(v)
		var parsed []Frage
		_ = json.Unmarshal(b, &parsed)
		data.OeffentlichParsed[k] = parsed
	}
	here, err := os.Getwd()
	if err != nil {
		log.Fatalf("cwd: %v", err)
	}
	publicDir := filepath.Join(here, "public")
	idxBytes, err := os.ReadFile(filepath.Join(publicDir, "index.html"))
	if err != nil {
		log.Fatalf("read public/index.html: %v", err)
	}
	dataDir := os.Getenv("DATEN_ORDNER")
	if dataDir == "" {
		dataDir = os.Getenv("RAILWAY_VOLUME_MOUNT_PATH")
	}
	if dataDir == "" {
		dataDir = filepath.Join(here, "daten")
	}
	onRailway := os.Getenv("RAILWAY_ENVIRONMENT_NAME") != "" || os.Getenv("RAILWAY_PROJECT_ID") != ""
	noVol := onRailway && os.Getenv("RAILWAY_VOLUME_MOUNT_PATH") == "" && os.Getenv("DATEN_ORDNER") == ""
	sk := make([]byte, 32)
	_, _ = rand.Read(sk)

	app := &App{
		data:       &data,
		publicDir:  publicDir,
		dataDir:    dataDir,
		noVolume:   noVol,
		sessionKey: sk,
		indexHTML:  string(idxBytes),
		answerLim:  newRateLimiter(10*60*1000, 20),
		failLim:    newRateLimiter(10*60*1000, 8),
		failAll:    newRateLimiter(10*60*1000, 60),
	}

	portSet := map[int]bool{}
	var ports []int
	for _, v := range data.Versionen {
		if v.Port > 0 && !portSet[v.Port] {
			portSet[v.Port] = true
			ports = append(ports, v.Port)
		}
	}
	if envP, err := strconv.Atoi(os.Getenv("PORT")); err == nil && envP > 0 && !portSet[envP] {
		ports = append(ports, envP)
	}

	var servers []*http.Server
	for _, port := range ports {
		var own *Version
		for i := range data.Versionen {
			if data.Versionen[i].Port == port {
				own = &data.Versionen[i]
				break
			}
		}
		srv := &http.Server{
			Addr:              ":" + strconv.Itoa(port),
			Handler:           app.makeHandler(own),
			ReadHeaderTimeout: 15 * time.Second,
			IdleTimeout:       60 * time.Second,
		}
		servers = append(servers, srv)
		go func(p int, ov *Version, s *http.Server) {
			if ov != nil {
				log.Printf("Port %d: Umfrage von %s, Auswertungszentrum unter /auswertung", p, ov.Name)
			} else {
				log.Printf("Port %d: Auswahlseite", p)
			}
			if err := s.ListenAndServe(); err != nil && err != http.ErrServerClosed {
				log.Fatalf("Port %d lässt sich nicht öffnen: %v", p, err)
			}
		}(port, own, srv)
	}

	log.Printf("Antworten liegen in: %s", dataDir)
	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGTERM, syscall.SIGINT)
	<-stop
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	for _, s := range servers {
		_ = s.Shutdown(ctx)
	}
}
