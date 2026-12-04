# EZ Stock Tool

Bewertet US-Aktien auf **einer HTML-Seite**: Ticker eingeben, fertig. Das Tool holt alle Daten automatisch und kostenlos (ohne API-Key) aus dem Netz:

| Quelle | Wofür |
|---|---|
| **SEC EDGAR** (XBRL Company Facts, Submissions) | 10+ Jahre Fundamentaldaten aus den Pflichtberichten 10-K/10-Q, Branche (SIC-Code) |
| **Yahoo Finance** Chart-API | Kurs, 15 Jahre Monatskurse, Splits, SPY für das Beta |
| **FRED** (DGS10) | Rendite 10-jähriger US-Staatsanleihen → Diskontsatz |

Ergebnis: Einstufung **günstig / fair / teuer / widersprüchlich**. Der innere Wert (DCF) und die historische relative Bewertung werden getrennt ausgewiesen. Dazu kommen ein Reverse-DCF („welches Wachstum ist eingepreist?“), eine Sensitivitätstabelle, evidenzbasierte Kennzahlen mit Ampeln und Quellenangaben sowie die größten Risiken und Chancen.

> Keine Anlageberatung. Automatisierte, regelbasierte Auswertung von Rohdaten.

---

## Warum ein Cloudflare Worker?

Browser dürfen SEC- und Yahoo-Daten nicht direkt abrufen (CORS), und die SEC verlangt einen User-Agent mit Kontaktangabe. Der Worker (`worker.js`, ca. 100 Zeilen) ist ein kleiner Proxy mit fester Host-Allowlist und Cache. Er liefert auch die Seite aus. Der kostenlose Cloudflare-Tarif (100.000 Anfragen/Tag) reicht weit; eine Analyse braucht ca. 6 Anfragen.

## Einrichtung (einmalig, ca. 5 Minuten)

> **Immer nötig: das Secret `SEC_UA`.** Die SEC verlangt, dass automatische Abrufe Namen und Kontakt-E-Mail mitsenden, z. B. `EZ-Stock-Tool max@example.com`. Der Wert wird als **Secret** in Cloudflare gespeichert, nicht im Code. So landet die E-Mail nicht im Git-Repo und wird bei Deploys nicht überschrieben. Fehlt das Secret, zeigt die Seite einen entsprechenden Hinweis.
>
> Setzen: Cloudflare-Dashboard → **Workers & Pages → ez-stock-tool → Settings → Variables and Secrets → Add** → Typ **Secret**, Name `SEC_UA`, Wert eintragen → **Deploy**.

### Variante A: Cloudflare mit GitHub verbinden (automatisches Deployment, empfohlen)

1. Kostenloses Konto auf <https://dash.cloudflare.com/sign-up> anlegen.
2. **Workers & Pages → Create → Import a repository**, dieses GitHub-Repo und den gewünschten Branch auswählen. Build-Befehl leer lassen, Deploy-Befehl `npx wrangler deploy`.
3. Nach dem ersten Build das Secret `SEC_UA` setzen (siehe oben).
4. Die URL `https://ez-stock-tool.<konto>.workers.dev` öffnen und einen Ticker eingeben.

Jeder Push auf den Branch löst danach automatisch ein neues Deployment aus.

### Variante B: mit `wrangler` von der Kommandozeile

```bash
npx wrangler login
```
```bash
npx wrangler deploy
```
```bash
npx wrangler secret put SEC_UA
```
Beim letzten Befehl fragt `wrangler` nach dem Wert, z. B. `EZ-Stock-Tool max@example.com`.

### Variante B2: nur im Browser (Dashboard, ohne Git)

1. Im Cloudflare-Dashboard: **Workers & Pages → Create → Worker**, Namen vergeben, „Deploy“.
2. „Edit code“: den Inhalt von `worker.js` einfügen und speichern.
3. Secret `SEC_UA` setzen (siehe oben).
4. `public/index.html` lokal im Browser öffnen, über ⚙ die Worker-URL eintragen. Die URL wird im Browser gespeichert.

### Variante C: ganz ohne Cloudflare (lokal)

Node.js ≥ 18 reicht:

```bash
SEC_UA="EZ-Stock-Tool deine@email.de" node tools/dev-server.mjs
```

Dann <http://localhost:8787> öffnen. Hinter einem Firmen-Proxy zusätzlich `NODE_USE_ENV_PROXY=1` setzen (Node ≥ 22.21).

Direktlink auf eine Aktie: `…/#NVDA`.

---

## Methodik

### 1. Typ-Erkennung (bestimmt die Bewertungsmethode)

| Typ | Regel | Bewertung über |
|---|---|---|
| **REIT** | SIC 6798 | P/FFO-Historie, Dividendenrendite-Historie, Gordon-Dividendenmodell |
| **Finanzwert** | SIC 6000–6499, 6700–6799 | gerechtfertigtes KBV (ROE − g)/(r − g), KBV- und KGV-Historie |
| **Unprofitabel** | TTM-Verlust ohne positiven FCF | Umsatz-DCF mit Zielmarge, EV/Umsatz-Historie |
| **Zykliker** | zyklische Branche laut SIC und ≥ 1 statistisches Signal, sonst ≥ 2 Signale (Umsatzeinbruch ≥ 10 %, EBIT-Einbruch ≥ 40 %, Margen-Variationskoeffizient > 0,35) | DCF auf **normalisiertem** FCF (Median-Marge 10J), KGV auf Ø-EPS 10J (CAPE-Logik), EV/EBIT auf Median-Marge |
| **Zyklisches Wachstum** | Zykliker mit Umsatz-CAGR ≥ 12 % über 3 **und** 5 Jahre | Umsatz-DCF mit Zielmarge zwischen aktueller und 5J-Median-Marge, normalisierte Multiples |
| **Wachstum** | Umsatz-CAGR 3J ≥ 15 % oder 5J ≥ 12 % | Umsatz-DCF mit auslaufendem Wachstum, KGV-, FCF-Rendite- und EV/Umsatz-Historie |
| **Qualität** | ROIC (Median 5J) > 15 %, stabile Marge, keine Verlustjahre | DCF auf FCF nach SBC, KGV-, EV/EBIT- und FCF-Rendite-Historie |
| **Reifer Wert** | Rest | wie Qualität |

### 2. Fair Value

- **Eigenkapitalkosten (CAPM):** 10J-Rendite (FRED) + Beta (5J, Blume-adjustiert) × 5 % Marktrisikoprämie, begrenzt auf 7–14 %. Der ungekappte CAPM-Wert wird immer mit angezeigt. Ewiges Wachstum 2,5 %.
- **DCF** über 10 Jahre in drei Szenarien (pessimistisch/Basis/optimistisch). Diskontiert wird der **FCFF**: freier Cashflow nach Abzug der aktienbasierten Vergütung (SBC, verwässert Aktionäre real) plus Zinsen nach Steuern. Abgezinst wird mit dem **WACC** (Marktwert-Gewichte, Fremdkapitalzins = Zinsaufwand/Schulden, begrenzt auf rf … rf + 4 %). Danach wird die Nettoverschuldung abgezogen. So zählen die Schulden nicht doppelt. Ausnahmen: Finanzwerte und REITs werden auf Eigenkapitalebene mit den Eigenkapitalkosten bewertet, ebenso Firmen mit nur geschätzten Schulden.
- **Sensitivität:** Wert je Aktie bei Diskontsatz −1/0/+1 Prozentpunkt × pessimistischem/Basis-/optimistischem Szenario.
- **Historische Multiples:** 25./50./75. Perzentil der eigenen Bewertung an den letzten bis zu 10 Geschäftsjahresenden, angewendet auf aktuelle bzw. normalisierte Größen. Sie zeigen, wie der Markt das Unternehmen früher bewertet hat. Ein innerer Wert ist das nicht: Sie setzen voraus, dass die frühere Bewertungsprämie weiter gerechtfertigt ist.
- **Urteil:** Innerer Wert (DCF, gerechtfertigtes KBV, Dividendenmodell) und relative Bewertung (historische Multiples) werden getrennt berechnet. Das Urteil folgt dem inneren Wert: Kurs unter der Spanne → günstig (≤ 85 % der Untergrenze: deutlich günstig), in der Spanne → fair, darüber → teuer. Zeigen innerer Wert und Multiples in entgegengesetzte Richtungen, lautet das Urteil **widersprüchlich**. Der gewichtete Mix aller Methoden steht nur noch zur Information in der Tabelle.
- **Reverse-DCF:** löst nach dem Startwachstum auf, das der aktuelle Kurs im selben Modell voraussetzt. Angezeigt werden das Startwachstum, der 10-Jahres-CAGR des abklingenden Pfads und der dafür nötige Umsatz bzw. Cashflow in Jahr 10. Verglichen wird mit dem Basisszenario des eigenen Modells (gleicher Horizont), nicht mit dem Vergangenheitswachstum. Bei mehr als 50 Mrd. $ Umsatz und über 10 % p.a. erscheint ein Hinweis auf Basisraten (Mauboussin & Callahan 2016).
- **Konfidenz:** sinkt bei Datenlücken, bei großen Abweichungen zwischen innerem Wert und Multiples sowie bei unsicheren Schulden- oder Cash-Angaben.

### 3. Kennzahlen (Auswahl, mit Evidenz)

| Kennzahl | Beleg |
|---|---|
| Gewinnrendite/KGV, KBV | Basu (1977); Fama & French (1992) |
| EV/EBIT | Greenblatt (2005); Loughran & Wellman (2011); Gray & Carlisle (2012) |
| FCF-Rendite (nach SBC) | Value-Faktor auf Cashflow-Basis |
| Shareholder Yield | Boudoukh, Michaely, Richardson & Roberts (2007) |
| Bruttoprofitabilität (GP/Assets) | Novy-Marx (2013) |
| ROIC / Qualität | Asness, Frazzini & Pedersen (2019); Fama & French (2015) |
| Piotroski-F-Score | Piotroski (2000), nicht für Finanzwerte; bei Wachstumswerten ohne Ampel (für Value-Aktien entwickelt) |
| Accruals | Sloan (1996) |
| Bilanzwachstum | Cooper, Gulen & Schill (2008) |
| Netto-Aktienausgabe | Pontiff & Woodgate (2008); Daniel & Titman (2006) |
| Altman-Z / Z'' | Altman (1968, 1995); Werte über 10 werden nur als „> 10“ angezeigt |
| Momentum 12-1 | Jegadeesh & Titman (1993); Asness, Moskowitz & Pedersen (2013) |
| Nähe zum 52W-Hoch | George & Hwang (2004) |
| Niedrige Volatilität | Ang et al. (2006); Frazzini & Pedersen (2014) |

Die Rule of 40 bekommt nur bei Software (SIC 737x) eine Ampel. Jede Kennzahl hat auf der Seite einen Tooltip mit Erklärung und Ampel-Schwellen.

### 4. Datenaufbereitung

- Jahreswerte werden über die **Periodendauer** (340–390 Tage) erkannt, nicht über das unzuverlässige `fy`-Feld der SEC.
- **TTM** = letztes Geschäftsjahr + laufendes YTD − YTD des Vorjahres.
- Je Kennzahl gibt es eine Liste von US-GAAP-Tags. Aktuelle Tags haben Vorrang, ältere füllen Lücken. Fehlende Capex werden über die Capex-Quote geschätzt (mit Angabe der betroffenen Jahre), fehlende Schulden-Tags konservativ über langfristige Verbindlichkeiten genähert. Beides wird auf der Seite angezeigt.
- Meldet ein Unternehmen seine Wertpapiere nicht mehr unter einem Standard-Tag (z. B. NVIDIA seit Ende 2025), fehlen sie im Cash. Die Nettoverschuldung ist dann zu hoch. Das wird erkannt und angezeigt.
- **Aktualität:** Aus den SEC-Submissions wird geprüft, ob nach dem letzten 10-Q/10-K schon neue Quartalszahlen per 8-K (Item 2.02) veröffentlicht wurden oder ob die geladenen XBRL-Daten älter sind als der letzte Bericht. Dann erscheint ein Warnhinweis.
- Aktiensplits werden je Wert über das Einreichungsdatum und die Split-Historie von Yahoo bereinigt.

## Grenzen

- Nur Unternehmen mit US-GAAP-Berichten bei der SEC. ADRs und ausländische Emittenten (20-F/IFRS) werden nicht unterstützt.
- Keine Analystenschätzungen (dafür gibt es keine verlässliche kostenlose Quelle). Die Bewertung basiert auf berichteten Zahlen.
- Sondereffekte (Abschreibungen, Steuereffekte, Desinvestitionen, Gewinne aus Beteiligungen) werden nicht bereinigt. Hohe Accruals können daher auch unrealisierte Beteiligungsgewinne oder den Aufbau von Working Capital widerspiegeln.
- Firmeneigene XBRL-Tags (Erweiterungen) sind in den Company Facts nicht enthalten. Werte, die nur dort stehen, fehlen.
- Firmen mit Finanzierungstochter (z. B. Ford Credit) oder firmeneigenen XBRL-Tags können verzerrte EV-Kennzahlen haben. Die Konfidenz-Anzeige weist darauf hin.
- Yahoos inoffizielle Chart-API kann sich ändern. Stooq ist als Kurs-Fallback eingebaut, verlangt aber teils eine Browser-Prüfung.

## Entwicklung

```bash
npm test
```

Die Tests (`tests/engine.test.mjs`) laufen ohne Abhängigkeiten. Sie prüfen die Rechen-Engine aus `public/index.html` (`<script id="engine">`) gegen echte, gekürzte SEC- und Yahoo-Daten in `tests/fixtures/` (AAPL, NVDA, XOM, JPM, KO, O, F).

```
public/index.html      Die komplette App (UI + Engine), eine Datei
worker.js              Cloudflare-Worker-Proxy
wrangler.toml          Deploy-Konfiguration
tools/dev-server.mjs   Lokaler Server ohne Cloudflare
tests/                 Tests + Fixtures
```
