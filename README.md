# EZ Stock Tool

Bewertet US-Aktien auf **einer HTML-Seite**: Ticker eingeben, fertig. Das Tool holt alle Daten automatisch und kostenlos (ohne API-Key) aus dem Netz:

| Quelle | Wofür |
|---|---|
| **SEC EDGAR** (XBRL Company Facts, Submissions) | 10+ Jahre Fundamentaldaten aus den Pflichtberichten 10-K/10-Q, Branche (SIC-Code) |
| **Yahoo Finance** Chart-API | Kurs, 15 Jahre Monatskurse, Splits, SPY für das Regressionsbeta (Vergleichswert) |
| **FRED** (DGS10) | Rendite 10-jähriger US-Staatsanleihen → risikofreier Zins |
| **Aswath Damodaran** (NYU Stern) | Branchen-Betas, implizite Marktrisikoprämie, Branchenzuordnung – als geprüfter Snapshot in der Seite, monatlich per GitHub Action aktualisiert |

Ergebnis: Einstufung **günstig / fair / teuer / widersprüchlich** oder ausdrücklich **nicht (belastbar) bewertbar**. Der innere Wert (DCF) und die historische relative Bewertung werden getrennt ausgewiesen. Dazu kommen ein Reverse-DCF („welches Wachstum ist eingepreist?“), ein Reverse-WACC („welche Kapitalkosten sind eingepreist?“), Sensitivitätstabellen, evidenzbasierte Kennzahlen mit Ampeln und Quellenangaben sowie die größten Risiken und Chancen.

> Keine Anlageberatung. Automatisierte, regelbasierte Auswertung von Rohdaten.

---

## Warum ein Cloudflare Worker?

Browser dürfen SEC- und Yahoo-Daten nicht direkt abrufen (CORS), und die SEC verlangt einen User-Agent mit Kontaktangabe. Der Worker (`worker.js`) ist ein kleiner Proxy mit fester Host-Allowlist und Cache. Er liefert auch die Seite aus. Der kostenlose Cloudflare-Tarif (100.000 Anfragen/Tag) reicht weit; eine Analyse braucht ca. 6 Anfragen.

Der Endpunkt `/api` ist öffentlich. Deshalb gilt:

- **Globale SEC-Grenze:** Alle Nutzer teilen sich den User-Agent aus `SEC_UA` und damit das Kontingent der SEC (höchstens 10 Anfragen/s je Absender). Ein Durable Object (`SecGate`, Binding `SEC_GATE`, in `wrangler.toml` eingerichtet, auch im kostenlosen Tarif) begrenzt weltweit mit einem **gleitenden Fenster**: höchstens 10 Freigaben je 1.000 ms (mit 50 ms Sicherheitsabstand für den Weg von der Freigabe zum Abruf). Nur Abrufe, die nicht aus dem Cache kommen, zählen. Wer darüber liegt, wartet bis 1,5 s; danach antwortet der Worker mit **429** und `Retry-After`, und die Seite versucht es bis zu zweimal erneut.
- **Fail-closed:** Fehlt das Binding `SEC_GATE`, ist das Durable Object nicht erreichbar oder antwortet es fehlerhaft, ruft der Worker die SEC **nicht** ab. Er antwortet mit **503**, `Retry-After` und einem Einrichtungshinweis. Kurse (Yahoo, Stooq) und Zinsen (FRED) funktionieren weiter. Eine Begrenzung je Worker-Instanz als Rückfall gibt es nicht mehr: Sie hielt die Grenze bei mehreren Instanzen nicht ein.
- **Herkunftsprüfung:** Browser-Anfragen fremder Websites werden abgewiesen (403). Erlaubt sind die eigene Seite und lokal geöffnete Dateien (`Origin: null`, Variante B2). Andere Seiten gibt die Variable `ALLOWED_ORIGINS` frei (kommagetrennt, z. B. `https://meine-seite.example,null`; `self` = nur die eigene Seite). Skripte ohne Browser-Header lassen sich so nicht aussperren; für sie gilt die SEC-Grenze.

## Einrichtung (einmalig, ca. 5 Minuten)

> **Immer nötig: das Secret `SEC_UA`.** Die SEC verlangt, dass automatische Abrufe Namen und Kontakt-E-Mail mitsenden, z. B. `EZ-Stock-Tool max@example.com`. Der Wert wird als **Secret** in Cloudflare gespeichert, nicht im Code. So landet die E-Mail nicht im Git-Repo und wird bei Deploys nicht überschrieben. Fehlt das Secret, zeigt die Seite einen entsprechenden Hinweis.
>
> Setzen: Cloudflare-Dashboard → **Workers & Pages → ez-stock-tool → Settings → Variables and Secrets → Add** → Typ **Secret**, Name `SEC_UA`, Wert eintragen → **Deploy**.

### Variante A: Cloudflare mit GitHub verbinden (automatisches Deployment, empfohlen)

1. Kostenloses Konto auf <https://dash.cloudflare.com/sign-up> anlegen.
2. **Workers & Pages → Create → Import a repository**, dieses GitHub-Repo und den gewünschten Branch auswählen. Build-Befehl leer lassen, Deploy-Befehl `npx wrangler deploy`.
3. Nach dem ersten Build das Secret `SEC_UA` setzen (siehe oben).
4. Die URL `https://ez-stock-tool.<konto>.workers.dev` öffnen und einen Ticker eingeben.

Danach gilt laut Cloudflare-Doku ([Builds](https://developers.cloudflare.com/workers/ci-cd/builds/), [Konfiguration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)): Ein Push auf den eingestellten **Produktionsbranch** geht automatisch live. Pushes auf andere Branches bauen eine Vorschau, sofern Builds für sie aktiviert sind. Welcher Branch als Produktionsbranch eingetragen ist, steht nur im Dashboard: **Workers & Pages → ez-stock-tool → Settings → Build**. Vor einem Push dort prüfen; aus dem Repo lässt es sich nicht ablesen.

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

> **Variante B2 braucht eine zentrale Begrenzung.** Ein nur im Dashboard eingefügter Worker hat kein Durable Object `SEC_GATE`. Ohne diese zentrale Begrenzung ruft der Worker keine SEC-Daten ab (503 mit Einrichtungshinweis), denn eine Grenze je Worker-Instanz hält das gemeinsame SEC-Kontingent nicht ein. Kurse und Zinsen funktionieren weiter. Abhilfe: den Worker einmal mit der `wrangler.toml` aus diesem Repository deployen (Variante A oder B). Das legt das Durable Object an, und die lokal geöffnete Seite (`Origin: null`) kann den Worker danach wie hier beschrieben nutzen.

### Variante C: ganz ohne Cloudflare (lokal)

Node.js ≥ 18 reicht:

```bash
SEC_UA="EZ-Stock-Tool deine@email.de" node tools/dev-server.mjs --dev-local-gate
```

Dann <http://localhost:8787> öffnen. Lokal gibt es kein Durable Object. Der ausdrückliche Dev-Schalter `--dev-local-gate` (oder `EZ_DEV_LOCAL_GATE=1`; `npm run dev` setzt ihn) begrenzt die SEC-Abrufe dieses Prozesses mit demselben gleitenden Fenster. Ohne Schalter weist der Dev-Server SEC-Abrufe wie der produktive Worker ohne Binding mit 503 ab. Im produktiven Worker ist dieser Weg nicht erreichbar. Hinter einem Firmen-Proxy zusätzlich `NODE_USE_ENV_PROXY=1` setzen (Node ≥ 22.21).

Direktlink auf eine Aktie: `…/#NVDA`.

---

## Methodik

Grundsatz: Probleme werden nur über **allgemeine Regeln** gelöst, nie über Sonderfälle je Ticker. Parameter werden nicht auf „plausible“ Kursziele abgestimmt. Lässt sich ein Unternehmen mit den verfügbaren Daten nicht belastbar bewerten, sagt das Tool das ausdrücklich („Nicht bewertbar“ bzw. „Nicht belastbar bewertbar“, Konfidenz niedrig). Die Kennzahlen bleiben trotzdem sichtbar.

### 1. Typ-Erkennung (bestimmt die Bewertungsmethode)

| Typ | Regel | Bewertung über |
|---|---|---|
| **REIT** | SIC 6798 | zweistufiges Dividendenmodell (Wachstum läuft auf 2,5 % aus), P/FFO- und Dividendenrendite-Historie (siehe 3b.) |
| **Finanzwert (bilanzintensiv)** | Bank, Versicherer, bilanzintensiver Broker/Finanzierer (siehe unten) | Residualgewinnmodell mit Persistenzszenarien, KBV- und KGV-Historie (siehe 3a.) |
| **Unprofitabel** | TTM-Verlust ohne positiven FCF | Umsatz-DCF mit Zielmarge, EV/Umsatz-Historie |
| **Zykliker** | zyklische Branche laut SIC und ≥ 1 statistisches Signal, sonst ≥ 2 Signale (Umsatzeinbruch ≥ 10 %, EBIT-Einbruch ≥ 40 %, Margen-Variationskoeffizient > 0,35) | DCF auf **normalisiertem** FCF (Median-Marge 10J, NOPAT-Pfad mit 10J-Median der operativen Marge), KGV und EV/EBIT auf beiden Seiten gleich normalisiert (CAPE-Logik, siehe 5.) |
| **Zyklisches Wachstum** | Zykliker mit Umsatz-CAGR ≥ 12 % über 3 **und** 5 Jahre | Umsatz-DCF mit Zielmarge zwischen aktueller und 5J-Median-Marge (symmetrische Regel, siehe 3.), normalisierte Multiples |
| **Wachstum** | Umsatz-CAGR 3J ≥ 15 % oder 5J ≥ 12 % | Umsatz-DCF mit auslaufendem Wachstum und derselben Zielmarge-Regel, KGV-, FCF-Rendite- und EV/Umsatz-Historie |
| **Qualität** | ROIC (Median 5J) > 15 %, stabile Marge, keine Verlustjahre | DCF auf FCF nach SBC, KGV-, EV/EBIT- und FCF-Rendite-Historie |
| **Reifer Wert** | Rest | wie Qualität |

**Finanzwerte nach Geschäftsmodell.** SIC 6000–6499/6700–6799 oder eine Finanzbranche laut Damodaran-Zuordnung reicht nicht mehr für den Buchwertansatz. Entscheidend sind Bilanzmerkmale:

| Untertyp | Erkennung | Bewertung |
|---|---|---|
| Bank | Branche „Bank…“, Einlagen > 20 % der Verbindlichkeiten oder SIC 6020–6099 | Buchwert/ROE, Eigenkapitalebene |
| Versicherer | Branche beginnt mit „Insurance“ oder „Reinsurance“ („Financial Svcs. (Non-bank & Insurance)“ zählt nicht, Audit 2F), Versicherungsreserven > 20 % der Verbindlichkeiten oder SIC 6300–6411 | Buchwert/ROE |
| Broker/Finanzierer (bilanzintensiv) | Bilanzsumme/Eigenkapital ≥ 3 | Buchwert/ROE |
| Vermögensverwalter, Broker (kapitalarm), Börsen/Finanzdaten, sonstige Finanzdienstleister | Hebel < 3, keine Einlagen/Reserven; Untertyp über Branche bzw. SIC (6282/6722/6726, 6211, 6200/6231) | wie ein operatives Unternehmen: FCFF-DCF mit WACC, abzüglich Nettoverschuldung, plus Multiples. Je Untertyp ein Hinweis auf typische Verzerrungen (Performance Fees, Kundengelder, Clearing-Sicherheiten) |

Bei Schwellen dieser Art gibt es keinen „richtigen“ Wert. Ein Hebel von 3 trennt Firmen, deren Bilanz das Geschäft *ist* (Kredite, Wertpapierbestände), von Gebührenmodellen, bei denen die Bilanz nebensächlich ist.

**Weitere Regeln (gelten für alle Typen):**

- **Beteiligungsgewinne:** Wo `EquitySecuritiesFvNi(Unrealized)GainLoss` gemeldet wird und mehr als 5 % des Nettogewinns ausmacht, wird der Gewinn um die Wertänderung nach Steuern (21 %) bereinigt (KGV, EPS, EBIT aus Vorsteuergewinn). Die Bereinigung ist idempotent und wird angezeigt. Das Beteiligungsvermögen selbst wird **nicht** zum DCF-Wert addiert (sonst würde es bei Holdings doppelt zählen). Ist es wesentlich (> 5 % des Börsenwerts), erscheint ein Hinweis.
- **Beteiligungsholding/Mischkonzern:** Beteiligungen > 25 % der Bilanzsumme (Branche „Diversified“: > 10 %) → **keine belastbare Standardbewertung**. Eine Sum-of-the-Parts-Bewertung wäre nötig; dafür reichen die SEC-Standarddaten nicht.
- **Finanzierungstochter:** Kundenkredite > 20 % der Bilanzsumme bei einem Nicht-Finanzwert (z. B. Ford Credit) → keine belastbare Standardbewertung, weil Industrie- und Finanzierungsgeschäft in den Konzernzahlen vermischt sind. Beta ohne Neuverschuldung mit Konzernschulden.
- **Fehlende Aktienanzahl** (z. B. mehrere Aktiengattungen, firmeneigene Tags) → „Nicht bewertbar“.
- **Vorsteuergewinn mit Prüfwert:** Verwendet werden nur Tags für den Vorsteuergewinn des Konzerns. `…BeforeIncomeTaxesForeign` und `…Domestic` sind laut SEC-Definition nur der Auslands- bzw. Inlandsanteil und werden nie verwendet. Prüfwert = Gewinn inkl. Minderheiten (`ProfitLoss`, sonst `NetIncomeLoss` + Minderheitenanteil) − Ergebnis aufgegebener Geschäftsbereiche + Steuern; beim Tag ohne at-equity-Ergebnis wird dieses abgezogen. Alle Teile müssen dieselbe Periode abdecken (im TTM bis zum TTM-Ende). Fehlt der Tag, gilt der Prüfwert. Weicht der gemeldete Wert um mehr als 10 % ab (Bezug: Prüfwert, mindestens 1 % des Umsatzes) oder stammt er aus einer anderen Periode, gilt ebenfalls der Prüfwert, mit Hinweis. Der Status erscheint in der Datentabelle („Prüfwert“) und im Datenstand.
- **Zinsaufwand nach fester Quellenreihenfolge** (je Geschäftsjahr und TTM; die verwendete Stufe wird in Datentabelle, Kapitalkosten, Kennzahl „Zinsdeckung“, Datenstand und Bericht ausgewiesen):
  1. *Gemeldet:* Jahreswert der Periode, auch aus einem anderen Zins-Tag.
  2. *Gemeldet, zusammengesetzt:* TTM aus Jahreswert + laufendem YTD − Vorjahres-YTD, oder gemeldete Quartals-/YTD-Werte eines Tags, die den Zeitraum lückenlos abdecken.
     *Gemeldet, netto (gekennzeichnet):* Fehlt ein Brutto-Zinsaufwand, gilt das gemeldete Zinsergebnis der Periode (`InterestIncomeExpenseNet`, `InterestIncomeExpenseNonoperatingNet`), wenn es ein Nettoaufwand ist (< 0). Bedingungen: Zinserträge sind nicht gesondert gemeldet, und der Wert ist plausibel wie Stufe 3. Die Zinserträge sind darin verrechnet und fallen mit dem Zurückaddieren der Zinsen aus dem FCFF heraus; eine zweite Zinsertrags-Bereinigung entfällt. Der Wert ist eine Untergrenze des Brutto-Zinsaufwands. Er gilt als gemeldet: Hinweis ohne Konfidenzabzug. Beispiel: TDG meldet „Interest expense – net“ im 10-K nur so. Ein positives Zinsergebnis (Zinsüberschuss von Banken) ist kein Zinsaufwand.
  3. *Geschätzt (gekennzeichnet):* a) operatives Ergebnis − Vorsteuergewinn, nur wenn plausibel: Satz auf die durchschnittlichen Finanzschulden 1–15 % und vereinbar mit den gemeldeten Quartalszinsen der Periode (mindestens 90 % ihrer Summe, höchstens 125 % ihres Jahreswerts); b) sonst der zuletzt gemeldete Zinssatz (Stufe 1/2, höchstens 3 Jahre alt) × durchschnittliche Finanzschulden.
  4. *Annualisiert (gekennzeichnet, nie als gemeldet):* gemeldete Quartalszinsen der Periode × 4/n, z. B. „annualisiert aus 3 Quartalen (01.10.2025–27.06.2026)“.

  Schätzungen kosten Konfidenz (Stufe 3: 0,5; Stufe 4: 0,75), wo der Zinsaufwand in die Bewertung eingeht (FCFF/WACC). Sind die Finanzschulden größer als 5 % des Unternehmenswerts und lässt sich kein Zinsaufwand ermitteln, ist das eine Datenlücke (Vorbehalt, Abzug 1,0); der Fremdkapitalzins ist dann rf + 1,5 %.
- **Aktienbasis und aktienbasierte Vergütung** (Damodaran 2005, *Employee Stock Options (ESOPs) and Restricted Stock*; ASC 260): eine Aktienbasis für Wert je Aktie, Börsenwert, D/E, Reverse-DCF, Banken-Rückrechnung und Multiples. Jedes Instrument hat genau einen Erfassungsort:

  | Instrument | erfasst in |
  |---|---|
  | ausstehende Aktien (Deckblatt) | Aktienzahl |
  | ausübbare Optionen | Anspruch zum inneren Wert (Kurs − Ausübungspreis) |
  | nicht ausübbare Optionen, nicht erdiente RSUs/PSUs | Anspruch zum inneren Wert bzw. Kurs × Anzahl, abzüglich des noch nicht gebuchten Aufwands (UC) |
  | erdiente, noch nicht ausgegebene Aktien | Aktienzahl: Überschuss der unverwässerten Durchschnittszahl über die ausstehenden Aktien am Anfang und Ende der Periode (Untergrenze; ohne die ausübbaren Optionen, die bei der Zwei-Klassen-Methode dort stecken) |
  | künftige Zuteilungen und UC bestehender Zuteilungen | SBC-Abzug im Cashflow |
  | Termingeschäfte über eigene Aktien, Optionsscheine | Aktienzahl: gemeldete Zusatzaktien nach TSM (in jedem Modus; keine Vergütung, kein Bilanzanspruch) |
  | Wandelanleihen/-vorzugsaktien | Schulden bzw. Vorzugsaktien in der Überleitung |

  *Festlegung zum UC:* Der DCF zieht die aktienbasierte Vergütung (SBC) jedes Jahr vom Cashflow ab. Der UC bestehender Zuteilungen wird in den nächsten Jahren als SBC gebucht und steckt damit in diesem Abzug. Der Anspruch nicht erdienter Zuteilungen wird deshalb um den UC gekürzt, höchstens bis 0. Ohne SBC-Abzug entfällt die Kürzung. Optionen gehen mit dem inneren Wert ein, ohne Zeitwert: eine Untergrenze, die ohne Annahmen zu Volatilität und Laufzeit auskommt.
  *Angaben aus dem Anhang:* Optionen (`…OptionsOutstandingNumber`, `…OptionsOutstandingWeightedAverageExercisePrice`), ausübbare Optionen (`…OptionsExercisableNumber`/`…WeightedAverageExercisePrice`, ersatzweise `…OptionsVestedAndExpectedToVestExercisable…`), nicht erdiente RSUs/PSUs (`…EquityInstrumentsOtherThanOptionsNonvestedNumber`, ersatzweise `…NonOptionEquityInstrumentsOutstandingNumber`) und UC (`EmployeeServiceShareBasedCompensationNonvestedAwardsTotalCompensationCostNotYetRecognized`). Sie gelten bis 380 Tage vor dem Bilanzstichtag und zu einem gemeinsamen Stichtag: dem jüngsten Datum, zu dem jede gemeldete Angabe vorliegt. Beispiel: Anzahl nur im 10-K, UC auch im 10-Q. Nur wenn alle Angaben zu diesem Stichtag vorliegen, gilt der Detailmodus. In den Fixtures (Stand 06.12.2026) trifft das nur auf MCD zu.
  *Näherung:* Fehlen Anzahl und Ausübungspreis der Optionen, die nicht erdienten RSUs oder der UC, gilt die Treasury-Stock-Methode. Die Aktienbasis ist dann Deckblattzahl + Zusatzaktien + erdiente, nicht ausgegebene Aktien. Zusatzaktien sind der gemeldete Zuwachs aus aktienbasierter Vergütung plus gemeldete Zusatzaktien aus Termingeschäften und Optionsscheinen. Ersatzweise gilt verwässerte − unverwässerte Durchschnittszahl der jüngsten Periode, abzüglich gemeldeter Zusatzaktien aus Wandelanleihen. Nach ASC 260 zählt der UC dort zu den fiktiven Ausübungserlösen; die Zuordnung zum SBC-Abzug bleibt also dieselbe. Die Näherung ist gekennzeichnet; ab 2 % Zusatzaktien kostet sie 0,25 Konfidenz, ein Zuwachs aus einer Vorperiode (zuletzt Verlust, Optionen nicht verwässernd) 0,5. Ist gar keine verwässerte Zahl gemeldet und die aktienbasierte Vergütung gemeldet oder ebenfalls nicht gemeldet, ist die Verwässerung unbekannt (Abzug 0,5, keine stillschweigende Null). Eine Deckblatt-Aktienzahl, die mehr als 400 Tage vor dem Bilanzstichtag liegt, gilt als veraltet; dann gilt die Bilanzzahl, sonst die verwässerte Durchschnittszahl (gekennzeichnet, z. B. Ford: Deckblattangabe zuletzt April 2011). Historische Multiples rechnen je Jahr mit der verwässerten Durchschnittszahl, dem historischen Gegenstück der Aktienbasis.
- **Negatives Eigenkapital:** KBV/ROE-Methoden entfallen mit Begründung; Hinweis bei Risiken.

### 2. Kapitalkosten

- **Risikofreier Zins:** 10-jährige US-Staatsanleihe (FRED DGS10). Er passt zu Damodarans ERP, die auf dieselbe Laufzeit gerechnet ist. Weicht der aktuelle Zins um mehr als 0,75 Prozentpunkte vom T-Bond-Satz ab, den Damodaran für die ERP verwendet hat, erscheint ein Hinweis.
- **Marktrisikoprämie (ERP):** Damodarans **implizite ERP** (T12m, monatlich). Sie kann im ⚙-Dialog manuell überschrieben werden; Fallback ist 5 %. Die Quelle wird angezeigt.
- **Bottom-up-Beta** statt Regressionsbeta: Damodarans unverschuldetes, cash-bereinigtes Branchenbeta (US), neu verschuldet mit βL = βU × (1 + (1 − 25 %) × (D + L)/E) **zu Marktwerten**. L sind die Operating-Lease-Verbindlichkeiten: Damodaran entschuldet mit einem D/E einschließlich Leasing, also muss die Neuverschuldung dieselbe Größe verwenden. Leasing zählt nur hier, nicht im WACC-Gewicht und nicht in der Überleitung (siehe „Leasing“). Bei Branchen mit weniger als 20 Firmen ist der Jahreswert verrauscht. Dort wird Damodarans 5-Jahres-Mittel des unverschuldeten Betas verwendet (Beispiel: „Oil/Gas (Integrated)“ mit 4 Firmen).
  - Banken, Versicherer und REITs: verschuldetes Branchenbeta ohne Neuverschuldung (Damodaran-Praxis: Schulden sind dort Rohmaterial, nicht Finanzierung).
  - Finanzierungstochter oder unbekannte Schulden: ebenfalls verschuldetes Branchenbeta ohne Neuverschuldung.
  - Branchenzuordnung: zuerst über den Ticker (Damodarans Firmenliste), dann über eine andere Aktiengattung, sonst über den SIC-Code (häufigste Branche aller US-Firmen mit gleichem 4-, 3- oder 2-stelligem SIC). Die Zuordnung wird angezeigt.
  - Ohne Branche: Regressionsbeta (5J monatlich, Blume-adjustiert), als Datenproblem markiert.
  - Regressionsbeta, Branchenbeta, verwendetes Beta und Datenstand werden immer angezeigt.
- **WACC** mit Marktwert-Gewichten (Börsenwert der Aktienbasis, siehe oben). Fremdkapitalzins = Zinsaufwand (nach der Quellenreihenfolge oben)/Finanzschulden, begrenzt auf rf … rf + 4 %. Die Grenze fängt Datenrauschen ab (Zinsen und Schulden zu verschiedenen Stichtagen) und kappt nicht das Ergebnis. Der **Steuervorteil der Zinsen** rechnet mit dem Grenzsteuersatz, nicht mit dem effektiven Satz (Audit 2C, M10; Damodaran: „Interest saves you taxes at the margin“). Nur das Zurückaddieren der gezahlten Zinsen zum heutigen Cashflow (FCFF) bleibt beim effektiven Satz, weil es die tatsächliche Steuerzahlung des Jahres umkehrt; der DCF-Pfad selbst rechnet über NOPAT.
- **Leasing** (Audit 2C, M9). Gewählt ist Variante (a): *Operating Leases sind operativer Aufwand.* Nach ASC 842 steckt die Miete vollständig im EBIT und im operativen Cashflow, historische und heutige Zahlen bleiben vergleichbar, und die für eine volle Kapitalisierung nötigen Angaben (Leasingzins, neue Leasingverträge als Investition) fehlen in den SEC-Standarddaten oft. Variante (b), volle Kapitalisierung, ergibt bei konsistenten Annahmen denselben Eigenkapitalwert (synthetischer Test in `tests/audit-2c.test.mjs`). Quellen: Damodaran, *Dealing with Operating Leases in Valuation*; Koller/Goedhart/Wessels, *Valuation*, 7. Aufl.; ASC 842.

  | Stelle | Operating Leases | Finance Leases |
  |---|---|---|
  | Neuverschuldung des Betas, aktuell und Reifephase | enthalten: (D + L)/E bzw. Branchen-D/E laut `betas.xls` (inkl. Leasing) | enthalten (in D) |
  | WACC-Gewichte und Fremdkapitalkosten, aktuell und Reifephase | nicht enthalten; Reifephase: Branchen-D/E × (1 − Leasinganteil an den Branchenschulden aus `leaseeffect.xls`) | enthalten |
  | operativer Cashflow | Miete mindert EBIT und Cashflow | nur der Zinsanteil; die Tilgung steht im Finanzierungs-Cashflow |
  | Überleitung zum Eigenkapital | nur angezeigt („im Cashflow“), kein Abzug | als Finanzschuld abgezogen: je Fristigkeit (kurz-/langfristig) im Schulden-Tag enthalten oder gesondert addiert, nie beides (Audit 2D, C2) |

  Leasingangaben gelten bis 380 Tage vor dem Bilanzstichtag (viele Firmen melden sie nur im 10-K). Ältere Werte (z. B. INTC, zuletzt Dezember 2021) werden **nicht verwendet**, sondern als Datenlücke ausgewiesen. Damodarans Spalte „Market Debt to Capital without leases“ wird nicht verwendet, weil sie Leasing teilweise noch enthält; der Leasinganteil („Lease Debt as % of Total Debt“) ist je Branche eindeutig. Fehlt er, bleibt das Branchen-D/E einschließlich Leasing und wird so gekennzeichnet.

  Ob ein Schulden-Tag Finance Leases enthält, folgt aus seiner Bezeichnung bzw. Definition, nicht aus passenden Summen: Zahlengleichheit ist nur ein Hinweis. Fehlt die Aufteilung nach Fristigkeit oder widersprechen sich Definition und Summe (TDG), wird nichts addiert und der Höchstbetrag ausgewiesen. Die Zuordnung zum Bilanzposten steht nicht in den Company Facts.
- **Schuldenstatus** (Audit 2C M9b, Audit 2D C1): Fehlende Schulden-Tags, ein fehlender Zinsaufwand oder die Null eines Teil-Tags belegen **keine** Schuldenfreiheit. Entscheidend ist, ob lang- **und** kurzfristige Finanzschulden zum Bilanzstichtag abgedeckt sind.

  | Status | Bedingung | Bewertung |
  |---|---|---|
  | gemeldet / belegte Null | lang- und kurzfristiger Teil abgedeckt, kein Widerspruch | FCFF/WACC |
  | Näherung | langfristiger Teil umfassend gemeldet, der Rest fehlt, die Lücke ist voraussichtlich unwesentlich | FCFF/WACC, gekennzeichnet (≈), mit Konfidenzabzug |
  | unvollständig | nur einzelne Instrumente bzw. Teile, ein Widerspruch oder eine wesentliche Lücke | Eigenkapitalebene |
  | unbekannt | keine aussagekräftige Angabe zum Stichtag | Eigenkapitalebene |

  - **Größe der Lücke:** P = Höchstwert des fehlenden Teils in den letzten 3 Jahren (eine *Schätzgröße, keine Obergrenze*), ohne solche Angaben P = B. Obergrenze B = kurzfristige Verbindlichkeiten − erfasste kurzfristige Schulden. Mit Schulden + P werden Beta, WACC und Überleitung neu gerechnet. Bis 5 % Wirkung auf den Eigenkapitalwert: Näherung; 5–10 %: nur mit Gegenbeleg (letzte Angabe 0 und passender Bruttobetrag); darüber: unvollständig. Ein qualitativer Widerspruch (Tags, Bruttoschulden, Zinsaufwand, starke Veränderung) schließt die Näherung auf jeder Stufe aus. Beide Marken sind Heuristiken, keine Norm.
  - Bei einer Näherung gilt im pessimistischen Szenario der niedrigere Wert aus beiden Rechnungen; Basiswert und Rückrechnung verwenden den belegten Betrag. Die Unsicherheit kostet einmal Konfidenz (die Spannweite wird ohne P gemessen).
  - **Unvollständig/unbekannt:** kein Schuldenbetrag in WACC, EV, EV-Multiples, ROIC oder Nettoverschuldung; ausgewiesen werden Mindest- und Höchstbetrag (alle Verbindlichkeiten ohne Operating Leases). Der Cashflow nach Zinsen ist nur bei konstantem Schuldenstand ein FCFE (Damodaran: FCFE = operativer Cashflow − Capex + Nettokreditaufnahme). Diese Annahme steht in der Ansicht. Ist die Nettokreditaufnahme wesentlich oder nicht eingrenzbar (Mittel der letzten 3 Jahre bzw. Rückzahlung der Obergrenze, dieselben Marken; mittlerer Betrag und Schwankungsbreite werden mitgeprüft, sperren aber nicht allein), gibt es **keinen inneren Wert** (z. B. F).
- **Keine Kappung** der Eigenkapitalkosten oder des WACC mehr (früher 7–14 %). Außerhalb von 5–16 % erscheint ein Hinweis.

### 3. DCF mit Reifephase (Terminal-WACC)

- Nur **Wachstumstypen** (Wachstum, zyklisches Wachstum, unprofitabel) gleiten in die Reifephase: Jahre 1–5 mit r, Jahre 6–10 linear auf rT, Endwert mit rT. Reife Typen behalten rT = r. So wird für bereits reife Unternehmen weder ein Rückgang noch ein Anstieg erzwungen.
- **rT ist ein echter WACC:** rT = (1 − wD) × (rf + βT × ERP) + wD × rd × (1 − 25 %), mit Zielverschuldung = D/E der Branche ohne Leasing (Damodaran, siehe „Leasing“). βT = 1 als Standard (konfigurierbar), alternativ das langfristige Branchenbeta (βU der Branche, neu verschuldet mit Branchen-D/E). Bei Bewertung auf Eigenkapitalebene ist rT = rf + βT × ERP. Je nach Ausgangslage kann rT unter **oder über** r liegen.
- **Abzinsung** mit dem kumulierten Produkt der Jahresfaktoren ∏(1 + r_t). Bei konstantem Satz ergibt das exakt die klassische Formel (Regressionstest).
- **Bewertungsstichtag und Konvention:** Alle Barwerte gelten zum **TTM-Ende** (Ende des letzten berichteten Quartals). Jahr 1 umfasst die zwölf Monate danach; sein Cashflow wird nachschüssig ein volles Jahr abgezinst, der Endwert am Ende von Jahr 10. Cash, Schulden und alle Posten der Überleitung stammen vom Bilanzstichtag (in den Fixtures gleich dem TTM-Ende). Anzeige (Kapitalkosten-Tabelle „Bewertungsstichtag“, Datenstand) und Bericht (`tools/report.mjs`, Spalten „Stichtag“ und „Kurs vom“) weisen TTM-Ende, Bilanzstichtag, Kursdatum und den Abstand aus. Der Wert wird **nicht** auf das Kursdatum fortgeschrieben, weil die Mittelzu- und -abflüsse zwischen TTM-Ende und Kursdatum (operativer Cashflow, Dividenden, Rückkäufe, neue Schulden) erst mit der nächsten Einreichung bekannt sind. Eine reine Aufzinsung ohne sie würde die Ausschüttungen der Zwischenzeit doppelt zählen (im Barwert und im Kurs bereits abgeflossen). Zur Größenordnung: Die reine Aufzinsung (1 + r)^Abstand läge in den Fixtures zwischen +0,9 % (INTU, 1 Monat) und +5,2 % (XOM, 8 Monate, älteste Einreichung); siehe `docs/vergleich-2026-12-korrektur-2b.md`.
- **Schutzregel:** Nur der Terminal-Satz muss über dem ewigen Wachstum (2,5 %) liegen. Ist rT ≤ gT, gibt es keinen Endwert und damit **keinen DCF**. Der Satz wird nicht angehoben, und die Begründung steht auf der Seite. Liegt rT weniger als 2 Prozentpunkte über gT, erscheint eine deutliche Sensitivitätswarnung und die Konfidenz sinkt. Für den Satz der expliziten Phase gibt es keine Einschränkung.
- **Überleitung zum Wert je Stammaktie, ohne Doppelzählung:** FCFF (vor Zinsen) mit WACC → minus Nettoverschuldung (Schulden − Cash − Wertpapiere). Cashflow nach Zinsen mit Eigenkapitalkosten (Finanzwerte, REITs, geschätzte Schulden, Finanzierungstochter) → plus Cash und Wertpapiere; die Schulden sind dort über die Zinsen schon berücksichtigt. In beiden Fällen werden außerdem abgezogen:
  - **Minderheitsanteile** (Gesamtwert, sonst Minderheiten + kündbare Minderheiten). Fehlt der Tag, folgen die Minderheiten aus der Definition der beiden Eigenkapital-Tags zum selben Stichtag (Eigenkapital inkl. Minderheiten − Eigenkapital der Aktionäre), sofern diese Gleichung an allen prüfbaren Stichtagen des Unternehmens aufgeht,
  - **Vorzugsaktien zum Bilanzbuchwert** (die Liquidationspräferenz wird nur angezeigt),
  - **Pensionsdefizit nach Steuern** (aus dem Finanzierungsstatus, sonst der Pensionsverbindlichkeit). Nicht abgezogen, wo die Schulden über die langfristigen Verbindlichkeiten genähert sind: Dort steckt die Pension schon drin.
  - **At-equity-Beteiligungen** werden nur addiert, wenn ihre Ausschüttungen gemeldet sind; diese Ausschüttungen werden dann aus der Cashflow-Basis herausgerechnet. Ebenso die **Zinserträge** (nach Steuern), weil Cash und Wertpapiere addiert werden.
  - **Prüfregel je Posten:** nur USD; Stichtag ±10 Tage zum Bilanzstichtag (Pensionen als Jahreswert höchstens 380 Tage alt); ein älterer Wert ≠ 0 wird nur gemeldet, nicht übernommen; Überlappungen und bereits im Cashflow enthaltene Erträge werden ausgeschlossen. Die Tabelle „Überleitung“ nennt je Zeile Tag und Stichtag.
- **Endwert-Anteil** am operativen Wert wird angezeigt. Er kann bei negativen Cashflows in der expliziten Phase über 100 % liegen; bei einem operativen Wert von 0 ist er nicht definiert („–“). Über 80 % erscheint ein Risiko-Hinweis.
- **Cashflow-Pfad = NOPAT − Reinvestition** (Audit 2B, M2; Damodaran, *Damodaran on Valuation*, 2. Aufl. 2006, Kap. 12: „Reinvestment Rate in stable growth = Stable growth rate / ROC_n“). Jahr für Jahr:
  - Umsatz_t = Umsatz_0 × ∏(1 + g_s), Wachstum linear vom Startwachstum auf 2,5 %.
  - Marge_t: operative Marge (FCFF-Ebene: EBIT-Marge; Eigenkapitalebene: Vorsteuer-Marge) von heute auf die Zielmarge in den ersten 5 Jahren (unprofitabel: 7). Niveau-Typen (Qualität, Wert, Zykliker) halten die Marge konstant (TTM bzw. 5J-Median; Zykliker 10J-Median).
  - NOPAT_t = Umsatz_t × Marge_t × (1 − Steuersatz_t); Verluste ohne Steuergutschrift.
  - Reinvestition_t = Umsatz_t × Reinvestition je Umsatz-Dollar: in den Jahren 1–5 der heutige Wert (NOPAT-Marge − Cashflow-Marge; bei Niveau-Typen aus dem normalisierten Start-Cashflow, die Jahre 1–5 sind damit identisch mit dem bisherigen Cashflow-Pfad), in den Jahren 6–10 linear auf NOPAT-Marge × g/RONIC.
  - Cashflow_t = NOPAT_t − Reinvestition_t. In Jahr 10 beträgt die Reinvestitionsquote genau g/RONIC mit RONIC = rT.

  Damit gilt Cashflow₁₀ × (1 + g) = Endwert-Cashflow: Zwischen Jahr 10 und Endwert gibt es **keinen Sprung** mehr (Test für alle DCF-Firmen und ein Raster synthetischer Pfade). Vorher (Stand 2A) sprang der Cashflow beim Übergang bei INTU um −54 %, DECK −26 %, TDG −22 %, XOM −20 %, KO −18 %, INTC +9 %, weil der heutige Cashflow (z. B. INTU: 33 % Cashflow-Marge bei 21 % NOPAT-Marge, also negative Reinvestition) bis Jahr 10 fortgeschrieben wurde, der Endwert aber mit NOPAT × (1 − g/RONIC) rechnete. Die Reinvestition läuft je Umsatz-Dollar linear aus (nicht als Quote), damit der Pfad auch bei Verlusten und Margenrampen definiert bleibt.
- **NOPAT-Definition in expliziter Phase und Endwert gleich: EBIT, nicht EBITA.** Akquisitionen zählen nicht als Reinvestition (FCF = operativer Cashflow − Capex). Deshalb bleiben die Abschreibungen auf erworbene Immaterielle im NOPAT (EBIT). EBITA wäre nur mit Akquisitionsausgaben als Reinvestition konsistent; beide Angaben fehlen in den SEC-Standarddaten oft oder sind unvollständig (`AmortizationOfIntangibleAssets` in den Fixtures: KO nur bis 2023, MCD und XOM gar nicht, AAPL nicht nur erworbene Immaterielle; Akquisitionsauszahlungen nicht enthalten). Das Zurückaddieren dieser Abschreibungen im heutigen Cashflow läuft mit der Reinvestition in den Jahren 6–10 aus.
- **Steuersatz** (Audit 2B, M1; Damodaran 2006, Kap. 10: „It is critical that the tax rate used in perpetuity to compute the terminal value be the marginal tax rate.“): effektiver TTM-Satz (Steueraufwand/Vorsteuergewinn, begrenzt auf 0–35 %; fehlt er oder ist der Vorsteuergewinn ≤ 0, wie bisher 21 %, z. B. F und INTC) in den Jahren 1–5, linear auf den **Grenzsteuersatz** in den Jahren 6–10; Endwert mit dem Grenzsteuersatz. Der Grenzsteuersatz stammt aus Damodarans `betas.xls` („If marginal tax rate, enter the marginal tax rate to use“, US: 25 %, Stand 05.01.2026); derselbe Satz gilt für die Neuverschuldung des Betas, den Reife-WACC und das Pensionsdefizit. **Rückfall** 25 % (21 % Bund + Bundesstaaten) nur ohne Damodaran-Daten; fehlt die Zeile in der Datei, meldet das Update-Skript eine Warnung, und die App kennzeichnet den Satz als Rückfall. Anzeige: Kapitalkosten-Tabelle („Steuersatz im DCF“) mit Quelle und Stand.
- **Margen-Normalisierung** (Audit 2B, M6) für Wachstum und zyklisches Wachstum: Zielmarge = aktuelle Marge + λ × (5J-Median − aktuelle Marge), im Hoch und im Tief gleich. λ = 0,5 als Standard, einstellbar im ⚙-Dialog (0 = aktuelle Marge fortschreiben, 1 = voll auf den Median). Vorher normalisierte zyklisches Wachstum im Hoch nur zur Hälfte, im Tief voll, und Wachstum nie unter die aktuelle Marge (max(aktuell, Median)). Begründung: Rentabilität kehrt zum Mittel zurück (Fama/French 2000, *Forecasting Profitability and Earnings*, J. Business 73(2): rund 38 % Annäherung pro Jahr im Partial-Adjustment-Modell, schneller unterhalb des Mittels und bei großem Abstand); langfristige Gewinnwachstumsraten sind kaum persistent (Chan/Karceski/Lakonishok 2003, *The Level and Persistence of Growth Rates*, J. Finance 58(2)). λ = 0,5 ist **keine geschätzte Basisrate**, sondern der bisher für zyklisches Wachstum im Hoch verwendete Anteil, jetzt symmetrisch. Die nichtlineare Rückkehr aus Fama/French wird nicht nachgebildet. Unprofitable: Zielmarge nach Steuern 30 % der Bruttomarge (5–25 %), mit dem Grenzsteuersatz vor Steuern umgerechnet.
- **Endwert nach der Werttreiber-Formel:** Endwert = NOPAT im Jahr 11 × (1 − g/RONIC)/(rT − g) mit NOPAT₁₁ = Umsatz₁₀ × (1 + g) × Zielmarge × (1 − Grenzsteuersatz). Basis ist **RONIC = rT** (Rendite auf Neuinvestitionen = Kapitalkosten): Wachstum nach Jahr 10 schafft dann keinen zusätzlichen Wert, der Endwert ist NOPAT₁₁/rT. Auf Eigenkapitalebene ist die Marge (Vorsteuergewinn − Zinserträge − at-equity-Ergebnis, soweit der Buchwert addiert wird und der Vorsteuer-Tag es enthält)/Umsatz × (1 − Grenzsteuersatz). Beide Margen enthalten keine Erträge der Bestände, die die Überleitung addiert (Zinserträge auf Cash und Wertpapiere, at-equity-Ergebnis); wird das EBIT aus dem Vorsteuergewinn abgeleitet, fehlen dort die Zinserträge. Explizite Phase, Endwert und Überleitung behandeln die Bestände damit gleich. Ohne ermittelbare operative Marge gilt die bisherige Rechnung (Cashflow-Pfad, Endwert Cashflow × (1 + g)/(r − g)); deren implizite RONIC wird angezeigt.

### 3a. Banken, Versicherer: Residualgewinnmodell mit Persistenzszenarien (Audit 2C, M4)

Wert = Buchwert der Stammaktionäre + Σ (ROE_t − r) × Buchwert_{t−1}/(1 + r)^t + Endwert (Ohlson 1995; Penman 2013; Damodaran 2009, *Valuing Financial Service Firms*). Das frühere gerechtfertigte KBV (ROE − g)/(r − g) unterstellte, dass die heutige Überrendite ewig anhält. Wie lange Überrenditen halten, lässt sich nicht sicher vorhersagen. Deshalb gibt es keine einzelne Konvergenzannahme, sondern drei ausgewiesene Szenarien, die die Spanne bilden:

| Szenario | ROE nach 10 Jahren und danach |
|---|---|
| Überrendite verschwindet | Eigenkapitalkosten r |
| Basis: die Hälfte bleibt | r + 0,5 × (ROE − r) |
| Überrendite bleibt dauerhaft | heutiger ROE (Median 5J) |

- Bei einer Überrendite ist „verschwindet“ der pessimistische Fall, bei einer Unterrendite „bleibt“. Die Hälfte im Basisfall ist eine **dokumentierte Setzung**, keine geschätzte Basisrate. Die Tabelle „Persistenz“ zeigt zusätzlich eine Anpassung über 20 statt 10 Jahre.
- **Wachstum und Ausschüttung passen zusammen:** Das Buchwertwachstum startet bei (1 − Ausschüttung inkl. Rückkäufen, Summe der letzten 5 Jahre) × ROE und läuft auf dasselbe ewige Wachstum von 2,5 % wie in allen Modellen; danach ist die Ausschüttungsquote 1 − g/ROE. Der Barwert der so entstehenden Ausschüttungen ergibt denselben Wert (Kontrollrechnung im Test). Wird negativ ausgeschüttet (Kapitalbedarf), erscheint ein Hinweis.
- **Rückrechnung:** dasselbe Modell rückwärts nach dem ROE, der nach 10 Jahren bleiben muss, ausgedrückt auch als Anteil der heutigen Überrendite (Persistenz), dazu die impliziten Eigenkapitalkosten bei der Persistenz des Basisszenarios. Liegt das Markt-KBV außerhalb der Modellgrenzen 0,3–4, gibt es keine Rückrechnung. Genau auf einer Grenze (relative numerische Toleranz 0,0001) ergeben viele Renditen dasselbe Modell-KBV; dann steht dort eine Schranke (≥ bzw. ≤) statt eines Einzelwerts. Implizite Eigenkapitalkosten erscheinen nur, wenn die Lösung nachweislich eindeutig ist (KBV > 1 immer; darunter wird geprüft) (Audit 2D, C4).

### 3b. REITs: zweistufiges Dividendenmodell (Audit 2C, M3)

- Die gezahlte Dividende wächst zunächst mit dem FFO je Aktie (CAGR 5J, begrenzt auf −2 … 12 %), das Wachstum läuft über 10 Jahre linear auf 2,5 % aus; Endwert = Dividende₁₁/(r − 2,5 %). Das ewige Wachstum ist damit nie höher als in den anderen Modellen. Vorher galt das (gekürzte) FFO-Wachstum ewig.
- **Rückrechnung:** dasselbe Modell nach dem Startwachstum der Dividende. Zur Orientierung steht dabei das konstante ewige Wachstum, das der Kurs im einstufigen Modell voraussetzt.
- **FFO nach Nareit** (Audit 2D, C3): Gewinn der Stammaktionäre + Abschreibungen auf Immobilien − Veräußerungsgewinne aus Immobilien + Wertminderungen auf Immobilien, alle für dieselbe Periode. „Nach Nareit“ heißt der FFO nur, wenn alle Bestandteile mit immobilienbezogenen Tags gemeldet sind (auch 0) und die Bereinigungen für nicht konsolidierte Beteiligungen, Minderheiten und Kontrollwechsel nachweislich nicht einschlägig sind (gemeldete 0). Sonst heißt er „teilweise nach Nareit“ oder „grobe Näherung“, die fehlenden Bestandteile werden genannt und kosten Konfidenz. Die Gebäudeabschreibung laut Schedule III enthält keine Amortisation erworbener Mietverträge; sie ersetzt den Gesamtbetrag der Abschreibungen nie, sondern belegt nur dessen Immobilienbezug, wenn sie ihn deckt. Ohne Abschreibungen gibt es keinen FFO. Historisches P/FFO und FFO-Wachstum vergleichen nur Jahre mit denselben Bestandteilen. O ist in der Fixture eine grobe Näherung, mit den ergänzten SEC-Tags (`tests/fixtures/O-ergaenzt.json`) „teilweise nach Nareit“. AFFO und verwässernde Kapitalerhöhungen werden nicht modelliert.

### 4. Sensitivität, Reverse-DCF, Reverse-WACC

- **Sensitivität A:** r und rT parallel −2 … +2 Prozentpunkte × pessimistisches/Basis-/optimistisches Szenario, dazu eine Zeile „ohne Reifephase (rT = r)“. Zellen mit rT ≤ gT zeigen „n. d.“, knappe Zellen ⚠.
- **Sensitivität B:** Zielmarge (EBIT- bzw. Vorsteuer-Marge; wirkt auch im Endwert) bzw. Cashflow-Niveau × 0,85/1/1,1 × Startwachstum der Szenarien.
- **Sensitivität C:** ewiges Wachstum (1,5/2,5/3,5 %) × Endwert-Annahme: RONIC = Kapitalkosten (Basis), RONIC = historischer ROIC bzw. ROE, bisherige Formel Cashflow₁₀ × (1 + g)/(rT − g), jeweils mit unverändertem Pfad der Jahre 1–10; dazu „Pfadende = g“, in der Wachstum und Reinvestition des Pfads bei g bzw. g/RONIC enden. Beim Basis-g stimmt die bisherige Formel mit der Basis überein, weil die Reinvestition in Jahr 10 schon g/RONIC beträgt. Dazu die Zerlegung in Barwert der Jahre 1–10 und Endwert.
- **Reverse-DCF:** löst mit demselben Modell (NOPAT-Pfad, Steuer- und Reinvestitionsübergang) und **demselben Zinspfad** nach dem Startwachstum auf, das der Kurs voraussetzt. Umsatz und Cashflow in Jahr 10 stammen aus diesem Pfad. Ist er nicht lösbar, steht das als Text da (kein NaN).
  - Zwei Wachstumsraten werden getrennt ausgewiesen: das **Umsatzwachstum** (der Modelltreiber: Startwachstum und CAGR über 10 Jahre) und das **Cashflow-Wachstum** (CF₁₀/CF₀)^(1/10) − 1. Sie unterscheiden sich, weil Marge, Steuersatz und Reinvestitionsquote im Pfad gleiten. Wachstumsfirmen werden am Umsatz verglichen, Qualitäts-, Wert- und Zyklikerfirmen am Cashflow; der Wert des Basisszenarios steht immer auf derselben Größe. Ist CF₀ oder CF₁₀ nicht positiv, wird keine Cashflow-CAGR ausgewiesen, sondern der Grund genannt.
- **Reverse-WACC:** Welcher *konstante* Kapitalkostensatz rechtfertigt den Kurs bei **unveränderten Umsatz- und Margenannahmen** des Basisszenarios? Nicht fest bleibt die langfristige Reinvestition: Sie beträgt g/RONIC mit RONIC = Kapitalkosten und passt sich in den Jahren 6–10 und im Endwert modellbedingt dem gesuchten Satz an. Verglichen wird mit dem **äquivalenten konstanten Satz** des Modells, also dem konstanten Satz mit demselben Wert wie der Zinspfad. Der Lösungsbereich liegt über gT. Status bei Nichtlösbarkeit: Kurs zu hoch für jeden Satz über gT, Kurs zu niedrig selbst bei 100 %, oder Zielwert ≤ 0. Das ist eine abgeleitete Größe, keine Renditeprognose.

### 5. Urteil und relative Bewertung

- **Innerer Wert** (DCF, Residualgewinnmodell, Dividendenmodell) und **relative Bewertung** (eigene historische Multiples: 25./50./75. Perzentil der letzten bis zu 10 Geschäftsjahresenden) werden getrennt berechnet. Das Urteil folgt dem inneren Wert: Kurs unter der Spanne → günstig (≤ 85 % der Untergrenze: deutlich günstig), in der Spanne → fair, darüber → teuer (> 115 % der Obergrenze: deutlich teuer). Die Multiples sind Kontext; sie setzen voraus, dass die frühere Bewertungsprämie weiter gilt.
- **KGV und EV/EBIT, beide Seiten gleich normalisiert** (Audit 2C, M5): Das Multiple wird nie auf einer anderen Gewinngröße gebildet als der, auf die es angewendet wird.
  - *Zykliker:* historisch Kurs/Ø-EPS der bis zu 10 Jahre bis zum jeweiligen Stichtag, heute × Ø-EPS (Campbell/Shiller 1998). EV/EBIT mit normalisiertem EBIT = Median-Marge derselben Jahre × Mittel aus Umsatz und 5J-Ø-Umsatz. *Zyklisches Wachstum:* Median-Marge der letzten 5 Jahre × Umsatz des Jahres. *Übrige:* Stichtagsgewinn × TTM-Gewinn.
  - Ein Stichtag zählt ab 5 Jahren im Fenster (die SEC-Daten beginnen um 2009, volle 10 Jahre gibt es nur für die jüngsten Stichtage). Bei weniger als 4 solchen Stichtagen gilt auf beiden Seiten der Stichtagswert, mit Hinweis.
  - *Verlustjahre zählen mit:* Quartile werden auf den Renditen (Gewinn/Kurs, EBIT/EV, auch negativ) gebildet und erst dann in Multiples umgerechnet (KGV begrenzt auf 5–60, EV/EBIT auf 4–50). Ist schon der Median ≤ 0, entfällt die Methode.
- **Strukturbruch:** Liegt der Umsatz heute beim ≥ 3-fachen (oder ≤ einem Drittel) des Medians der Vergleichsjahre oder weicht die operative Marge um mehr als 15 Prozentpunkte vom Median ab, gelten die historischen Multiples als **eingeschränkt vergleichbar**. Sie erzeugen dann kein „Widersprüchlich“ mehr und fließen nicht in die Streuungs-Konfidenz ein. Pauschale Abschläge gibt es nicht. Die Schwellen sind Offenlegungsschwellen: Ab dieser Größenordnung beschreiben die alten Multiples ein anderes Unternehmen.
- **Hauptansicht:** nur Urteil mit Abstand zum Basiswert und Spanne, die eingepreiste Erwartung in einem Satz und der wichtigste Vorbehalt. Rangfolge der Vorbehalte: Blocker > kein Endwert > wesentliche Schuldenlücke > Geschäftsjahresbasis > Datenlücke > knapper Abstand rT − gT > Widerspruch bzw. Strukturbruch > Endwertanteil über 80 %. Alles andere (Kursverlauf, Kennzahlen, Risiken und Chancen, Rechenweg, Historie, Datenstand) ist aufklappbar.
- **Kein Urteil bei wesentlicher Schuldenlücke** (Audit 2E, N3): Entfällt der innere Wert, weil Finanzschulden oder Nettokreditaufnahme wesentlich und nicht eingrenzbar offen sind, lautet das Ergebnis „Nicht belastbar bewertbar“. Die Multiples ersetzen es nicht: Sie enthalten dieselbe Lücke (EV) oder blenden sie aus (KGV, FCF-Rendite). Sie bleiben als Kontext sichtbar. Der Rechenweg zeigt ein **hypothetisches Szenario ohne die fehlenden Schulden, übrige Modellannahmen unverändert**. Es ist weder Ober- noch Untergrenze, denn mehr Schulden können den Modellwert über einen niedrigeren WACC auch erhöhen. Fehlt der innere Wert aus einem anderen Grund (z. B. Capex unbekannt), stützt sich das Urteil wie bisher auf die Multiples, mit entsprechend niedriger Konfidenz.
- **Kein Urteil aus einem überholten Geschäftsjahreswert** (Audit 2E, Restprüfung): Rechnet das Modell für den inneren Wert (DCF, Residualgewinn-, Dividendenmodell) nur auf Geschäftsjahresbasis und ist seither eine wesentliche Veränderung **nachgewiesen** oder die Entwicklung **nicht belastbar beurteilbar**, lautet das Ergebnis „Nicht belastbar bewertbar“. Auch hier ersetzen die Multiples das Urteil nicht. Wert und Spanne bleiben als „Historischer Wert zum …“ mit Datenalter und bekannten Veränderungen sichtbar, ohne Kursabstand und ohne Risiken oder Chancen daraus.
  - *Kerngrößen:* Umsatz, operatives Ergebnis (ersatzweise Vorsteuergewinn), Konzerngewinn, operativer Cashflow (TTM gegen Geschäftsjahr, gleicher Tag oder gültige Überleitung), Nettoverschuldung mit Ansprüchen, Aktienzahl. Banken: Gewinn, Eigenkapital, Aktienzahl. REITs zusätzlich FFO und Dividende. Größen, die das Unternehmen auch in den Geschäftsjahren nicht meldet, zählen nicht.
  - *Wesentlich* ist eine Änderung über 10 % des Geschäftsjahreswerts, bei Nettoverschuldung und Ansprüchen über 10 % des Eigenkapitalwerts. Ist ein Wert negativ oder nahe null (unter der Hälfte der üblichen Größenordnung, Median der Beträge aus bis zu 5 Geschäftsjahren), gibt es keinen Prozentsatz; dann zählt die absolute Änderung gegen 10 % dieser Größenordnung. Ein Vorzeichenwechsel wird genannt, sperrt aber nur bei Wesentlichkeit. Plus und Minus zählen gleich.
  - *Fehlende Vergleichbarkeit ist kein Nachweis von Stabilität:* Fehlt eine Kerngröße oder die ganze neueste Einreichung, gibt es kein Urteil. Fehlen nur Nebengrößen (SBC, Capex, Steuern, Zinsen) und sind alle Kerngrößen stabil, bleibt das Urteil mit Vorbehalt und Konfidenz „niedrig“.
  - Die 10-%-Schwelle und die Hälfte-Regel sind eine **dokumentierte, empirisch nicht validierte Heuristik**.
- **Kein Urteil aus einer Modellgrenze** (Audit 2G, Nr. 3): Das Residualgewinnmodell begrenzt das Modell-KBV auf 0,3–4. Liegen **alle drei** Szenarien unbegrenzt außerhalb (oben, unten oder gemischt; z. B. Mastercard mit 6,4 / 14,8 / 23,2), käme der Wert nur aus der Grenze: kein innerer Wert, kein Ersatzurteil aus Multiples. Sind ein oder zwei Szenarien begrenzt, steht ein Hinweis am Wert, und für den Konfidenzabzug zählt die Spanne der unbegrenzten Werte. Ist der unbegrenzte Basiswert nicht endlich, ≤ 0 oder unter 0,3 × Buchwert, gilt der Höchstabzug für die Spannweite.
- **Schuldenlücke ohne DCF** (Audit 2G, Nr. 8): Gibt es keinen DCF (z. B. Oracle, negativer Cashflow) und sind die Schulden unbekannt oder unvollständig, wird die mögliche Schuld am Börsenwert gemessen, mit denselben Marken wie sonst (bis 5 % unwesentlich, über 10 % wesentlich, dazwischen nach Belegen). Eine wesentliche Lücke sperrt auch das Urteil aus den Multiples.
- **Widersprüchlich** lautet das Urteil nur, wenn innerer Wert und vergleichbare Multiples in entgegengesetzte Richtungen zeigen.
- **Konfidenz** (Audit 2C, M7): Heuristik aus 3 Punkten abzüglich Abzügen nach **Wesentlichkeit**, nicht nach der Zahl der Hinweise; hoch ≥ 2,5, mittel ≥ 1,5; bei Blockern immer „niedrig“. Die Abzüge steigen stetig (linear zwischen zwei Schwellen), damit kleine Änderungen keine Stufe überspringen. Tooltip, Datenstand und Bericht (`--confidence`) zeigen jeden Abzug.

  | Abzug | Messgröße | kein Abzug bis | voller Abzug ab | höchstens |
  |---|---|---|---|---|
  | Spannweite der Szenarien | halbe Spanne/Basiswert | 20 % | 60 % | 1 |
  | Endwertanteil | Barwert des Endwerts/Wert | 50 % | 90 % | 0,5 |
  | Methodenstreuung | größerer Wert aus Streuung und Abweichung innerer Wert/Multiples | 10 % | 50 % | 1 (nur eingeschränkt vergleichbare Multiples: mindestens 0,5) |
  | veraltete oder fehlende Beträge (Wertpapiere, Ansprüche, Zinserträge, SBC) | Betrag/Börsenwert (SBC: /Cashflow) | 2 % | 20 % | 1 |
  | Finanzschulden unbekannt/unvollständig bzw. Nettokreditaufnahme (nur der größere Abzug) | offener Betrag/(Börsenwert + offener Betrag) | 2 % (Sockel 0,25) | 30 % | 1 |
  | Finanzschulden teilweise geschätzt | Wirkung der Neuberechnung mit P | 0 % | 10 % | 0,5 |
  | Leasingverbindlichkeit veraltet | letzter Wert/Börsenwert | 2 % | 20 % | 0,25 |

  Feste Abzüge: Zinsaufwand geschätzt 0,5 / annualisiert 0,75 / fehlt trotz Schulden 0,75, bei Schulden über 5 % des Unternehmenswerts 1; Vorsteuergewinn aus Prüfwert, nicht prüfbar oder nicht ermittelbar 0,25; Gewinn nur aus einem Tag mit anderer Definition 0,25; aktienbasierte Vergütung nicht gemeldet trotz verwässernder Instrumente 1; Aktienbasis genähert 0,25 / unsicher 0,5; Capex der Basis geschätzt oder unbekannt 0,5–1, nur einzelne Vorjahre anteilig bis 0,5; Verlustphase 1; knapper Abstand rT − gT 0,5; weniger als 6 Geschäftsjahre 0,5; Standardwerte für Zins oder Beta je 0,5, für die ERP 0,25; keine Branche 0,5, Branche nur über SIC 0,25; Splits heuristisch 0,25; neue Quartalszahlen fehlen 0,25; veraltete SEC-Daten 0,25 je Quartal bis 1; FFO teilweise nach Nareit 0,125 / grobe Näherung 0,25 / nicht ermittelbar 0,5. Hinweise ohne Wertwirkung (z. B. korrigierte Größenordnung der Aktienzahl) kosten nichts.

  **Fehlende Vergleichbarkeit** (Audit 2E, N4): Eine gemessene Abweichung und ein nicht möglicher Vergleich sind getrennte Posten. Ein Baustein, der durch eine Datenlücke nicht mehr messbar ist, zählt mit seinem Höchstabzug und ersetzt die Einzelabzüge, die er enthält. Jede Lücke zählt einmal.

  | Fall | Posten | ersetzt |
  |---|---|---|
  | wesentliche Schuldenlücke, kein innerer Wert | 0 Punkte, „niedrig“, ein einziger Posten | alle übrigen |
  | kein innerer Wert aus anderem Grund | 2,5 (bei unbekanntem Capex 3) | Spannweite, Endwertanteil, Methodenvergleich, Capex |
  | innerer Wert nur auf Geschäftsjahresbasis | 2,5 + Höchstabzug der fehlenden Eingangswerte (Vorsteuergewinn/Steuern 0,25, Zinsaufwand 0,75, Capex 0,5, SBC 1, Zinserträge 1) | wie oben |
  | Vergleich mit den eigenen Multiples nicht möglich oder durch eine Datenlücke unvollständig | 1 | Methodenstreuung |
  | derselbe Fall, nur wegen unbekannter Schulden | der größere der beiden Abzüge | Methodenstreuung, Schuldenabzug |

  Wirtschaftliche Gründe (Verlust, negativer Cashflow) gelten nicht als Datenlücke. Die Höchstabzüge sind eine **konservative, empirisch nicht validierte Heuristik**. Sie sollen verhindern, dass fehlende Daten die Konfidenz verbessern; wie viel unsicherer ein Urteil dadurch wirklich ist, messen sie nicht.

  **Belegte Datenlücken** (Audit 2E, Restprüfung): Zeigen andere gemeldete Größen, dass ein Posten fehlt, wird das gekennzeichnet und nach denselben Mustern abgezogen, aber nichts geschätzt: Rest der Bilanzgleichung, Vorzugsaktien ohne Buchwert, hergeleitete Vorzugsdividenden (0,25), aus dem Vorsteuergewinn hergeleitetes operatives Ergebnis (0,25), Geschäftsjahre mit Gewinn, aber ohne Umsatz (anteilig bis 0,5), unvollständig gemeldete Finance Leases. **Zinserträge:** ausdrücklich 0 gemeldet → kein Abzug; nicht gemeldet und Bestand bis 5 % des Börsenwerts → unwesentlich, kein Abzug; darüber Abzug nach der möglichen, nicht nachgewiesenen Doppelzählung. Grenze: Fehlt ein Tag in allen Jahren und belegt ihn auch keine andere Größe, sieht das Unternehmen aus wie eines ohne diesen Posten.

  Alle Schwellen sind Setzungen. **Die Konfidenz ist keine Trefferwahrscheinlichkeit** und wurde nicht an Börsenkursen kalibriert; auch „hoch“ sagt nur, dass Daten, Methoden und Spanne wenig Unsicherheit zeigen, nicht, dass das Urteil eintrifft.
- **Urteil:** „Fair bewertet“ heißt, der Kurs liegt zwischen pessimistischem und optimistischem Szenario, nicht am Basiswert. „Günstig“/„Teuer“ = bis 15 % unter/über dieser Spanne, „deutlich“ = weiter entfernt. Direkt neben dem Urteil steht deshalb die Lage zum Basiswert (z. B. TDG: „Fair bewertet · Kurs 23 % über Basiswert“), darunter Basiswert und Spanne.
- **Größen-Check:** nur, wenn der Reverse-DCF eine 10-Jahres-Umsatz-CAGR liefert (gleiche Messgröße und Laufzeit). Er ist eine Faustregel (> 10 % p.a. bei > 50 Mrd. $ Umsatz), im Tool nicht mit Basisraten belegt.

### 6. Kennzahlen (Auswahl, mit Evidenz)

| Kennzahl | Beleg |
|---|---|
| Gewinnrendite/KGV, KBV | Basu (1977); Fama & French (1992) – Querschnitt zwischen Aktien. Die KGV-Ampel ist ein **Vergleich mit der Anleihe** (Faustregel; zur Kritik am Fed-Modell: Asness 2003) |
| EV/EBIT | Greenblatt (2005); Loughran & Wellman (2011); Gray & Carlisle (2012) |
| FCF-Rendite (nach SBC) | Value-Faktor auf Cashflow-Basis |
| Shareholder Yield | Boudoukh, Michaely, Richardson & Roberts (2007) |
| Bruttoprofitabilität (GP/Assets) | Novy-Marx (2013) |
| ROIC / Qualität | Asness, Frazzini & Pedersen (2019); Fama & French (2015) |
| Piotroski-F-Score | Piotroski (2000), nicht für Finanzwerte; bei Wachstumswerten ohne Ampel (für Value-Aktien entwickelt) |
| Accruals | Sloan (1996); Cashflow-Variante: Hribar & Collins (2002); Effekt seit Veröffentlichung deutlich schwächer: Green, Hand & Soliman (2011) |
| Bilanzwachstum | Cooper, Gulen & Schill (2008) |
| Netto-Aktienausgabe | Pontiff & Woodgate (2008); Daniel & Titman (2006) |
| Altman-Z / Z'' | Altman (1968, 1995); Werte über 10 werden nur als „> 10“ angezeigt |
| Momentum 12-1 | Jegadeesh & Titman (1993); Asness, Moskowitz & Pedersen (2013) |
| Nähe zum 52W-Hoch | George & Hwang (2004) |
| Niedrige Volatilität | Ang et al. (2006, idiosynkratische Volatilität); Frazzini & Pedersen (2014, Beta) – Portfolio-Effekte, keine Prognose für die einzelne Aktie |

Die Rule of 40 bekommt nur bei Software (SIC 737x) eine Ampel. Jede Kennzahl hat auf der Seite einen Tooltip mit Erklärung und Ampel-Schwellen.

### 7. Datenaufbereitung

- Jahreswerte werden über die **Periodendauer** (340–390 Tage) erkannt, nicht über das unzuverlässige `fy`-Feld der SEC. Sie kommen nur aus Jahresberichten: Rollierende 12-Monats-Werte in 10-Q und 10-Q/A (z. B. Amazon) sind keine Geschäftsjahre; 10-K/A zählt, die spätere Einreichung hat Vorrang (Audit 2F).
- **TTM** = letztes Geschäftsjahr + laufendes YTD − YTD des Vorjahres. Das TTM endet mit der jüngsten Periode von Umsatz, Gewinn oder operativem Cashflow.
- **Eine Periode je Berechnung** (Audit 2E, N2): Reicht eine Stromgröße nicht bis zum TTM-Ende (Quartal fehlt, Tag gewechselt), steht sie nicht im TTM. Jede Berechnung, die sie braucht, nutzt dann vollständig das letzte Geschäftsjahr und sagt das („GJ 2025“); alle anderen bleiben beim TTM. Gruppen: DCF; Gewinn (KGV); EV/EBIT; EV/Umsatz; Marge; FCF-Rendite; EBITDA; Zinsdeckung; FFO; Dividende; Shareholder Yield; SBC-Quoten.
  - *DCF auf Geschäftsjahresbasis:* Cashflow, Cash, Schulden, Ansprüche, Beginn der Prognose und Abzinsung gehören alle zum Geschäftsjahresende, weil die Cashflows der Zwischenzeit sonst doppelt zählten. Die Konvention (nachschüssig, Jahr 1 = 12 Monate nach dem Stichtag, keine Fortschreibung auf das Kursdatum) bleibt gleich.
  - *Was seither bekannt ist, geht nicht unter:* Umsatz, Ergebnisgrößen, Cashflow, Nettoverschuldung, Ansprüche und Aktienzahl werden verglichen und beziffert. Bei wesentlicher Veränderung oder fehlender Vergleichbarkeit gibt es kein Urteil (siehe „Kein Urteil aus einem überholten Geschäftsjahreswert“). Schulden werden zuerst am neuesten Stichtag geprüft; ein vollständiger älterer Jahresabschluss hebt eine Sperre nicht auf.
- **Überleitung des Konzerngewinns** (Audit 2E, N2): Endet `NetIncomeLoss` vor dem TTM-Ende, wird er hergeleitet, nicht durch einen anderen Tag ersetzt: `ProfitLoss` − Ergebnisanteil der Minderheiten oder Gewinn der Stammaktionäre + Vorzugsdividenden. Alle Bestandteile müssen für Geschäftsjahr, laufendes YTD und Vorjahres-YTD periodengleich gemeldet sein, und die Gleichung muss in jedem prüfbaren Geschäftsjahr auf 0,5 % aufgehen. Gleiche Zahlen allein genügen nicht; ein fehlender Bestandteil gilt nicht als 0.
- **Gewechselter Umsatz-Tag** (Audit 2F): Hat der Tag des Geschäftsjahres keine neueren Quartale, ein anderer Umsatz-Tag aber schon (z. B. AbbVie), kommt das ganze TTM (Geschäftsjahr, laufender Zeitraum, Vorjahreszeitraum) aus dem anderen Tag. Bedingung: beide in USD und in allen gemeinsamen der letzten fünf Geschäftsjahre (mindestens zwei, darunter das letzte) gleich, Rundung bis 0,05 %. Widersprechen sich mehrere Ersatz-Tags, gilt keiner. Der Tag steht im Datenstand.
- **Vorsteuergewinn** (Audit 2F): Endet der gemeldete Tag vor der Periode (z. B. Micron), gilt der Prüfwert aus Gewinn und Steuern inklusive at-equity-Ergebnis. Dass dieses Ergebnis für die Periode nicht gesondert gemeldet ist, verhindert ihn nicht mehr.
- **Widersprüche bei Finanzschulden** (Audit 2F):
  - `DebtCurrent` kleiner als seine Bestandteile (fälliger Teil + kurzfristige Kredite) ist ein Widerspruch: unvollständig, bis 2 % der Schulden gilt der höhere Betrag.
  - Weicht `ShortTermBorrowings` höchstens **2 %** von `DebtCurrent` ab (gemessen am größeren Betrag), gilt es als dieselbe Bilanzzeile und nicht als weiterer Bestandteil; es zählt der höhere Betrag. Voraussetzung sind derselbe tatsächliche Stichtag und dieselbe Einheit, sonst zählen beide als Teile. Das ist eine **heuristische, empirisch nicht validierte Annahme**: Aus den Tags lässt sie sich nicht beweisen. Die Marke lässt Rundungen zu (Johnson & Johnson meldet `DebtCurrent` auf 0,1 Mrd. $ gerundet), ist aber nicht daran kalibriert. Jede Zusammenfassung neben einem fälligen Teil steht mit den ursprünglichen Beträgen, Stichtag und Abweichung in `debtNotes`; für den aktuellen Stand zeigt sie die Seite in der Überleitung bei den Finanzschulden.
  - Finance Leasing zählt auch bei gemischten Tags (mit/ohne Leasing) nur einmal. Lässt es sich nicht zuordnen, wird nichts addiert und die Lücke ausgewiesen.
  - Fehlen kurzfristige Kredite im Gesamt-Tag (z. B. Qualcomm), zählen sie nur, wenn sie bestätigt sind: durch einen gemeldeten Bestand (Vorrang) oder durch die vollständige Fortschreibung des Commercial Paper (Bestand am Vortag + Ausgabe − Rückzahlung, exakt gleicher Zeitraum bis zum Stichtag). Ein nicht gemeldeter Fluss ist nie 0. Toleranz 2 % des Überschusses. Die Rechnung steht im Datenstand.
- **Ausländische Emittenten und Währung** (Audit 2F): Keine Bewertung, sondern eine klare Meldung bei IFRS, bei einem 20-F/40-F als jüngstem Jahresbericht, bei einer anderen Berichtswährung als USD (jüngste Bilanzsumme, jüngster Gewinn) und bei einem Kurs in anderer Währung. Nennt die Quelle keine Kurswährung (immer bei Stooq), gilt USD nur, wenn die SEC für genau den bewerteten Ticker eindeutig eine US-Börse führt (abgeleitet, Hinweis, Abzug 0,25). Die Börse eines anderen Tickers oder einer anderen Gattung zählt nicht, ebenso wenig fehlende, ungleich lange oder widersprüchliche Listen (Audit 2I). Sonst gibt es kein aktuelles Urteil. Die Börse in der Kopfzeile folgt derselben Zuordnung.
- **Einzelne Angaben in Fremdwährung** (Audit 2I): Berichtet das Unternehmen in USD, nennt für einen Posten aber nur einen Betrag in anderer Währung, wird dieser nie als Dollarbetrag verwendet und nicht umgerechnet. Er belegt nur, dass es den Posten gibt: Er widerlegt eine Null, sonst wirkt er nicht. Liegt für denselben Tag und Stichtag ein Dollarwert vor (auch 0), gilt dieser.
  - *Finanzschulden:* Der Posten gilt als fehlend, mit den Regeln für Schuldenlücken. Ein positiver Kredit in Fremdwährung verhindert „schuldenfrei“ und eine auf 0 geschätzte Lücke. Der Betrag steht mit seiner Währung im Datenstand.
  - *Finance Leases:* „vorhanden, Höhe in US-Dollar unbekannt“ statt „keine gemeldet“. Nichts wird addiert; es gilt die Regel für unvollständig gemeldete Leases.
  - *Cash und Wertpapiere:* Der Bestand ist offen statt 0. Für die mögliche Höhe gibt es zwei Größen: eine **Schätzung** (höchste Dollarangabe der letzten drei Jahre, keine Obergrenze; fehlt sie, gilt die Obergrenze) für den Konfidenzabzug und die Frage, ob EV-Multiples und ROIC des Stichtags entfallen, und die **bilanzielle Obergrenze** (Umlaufvermögen, bei langfristigen Wertpapieren Bilanzsumme, vom selben Stichtag, abzüglich nur der Liquidität, die sicher darin steckt). „Nettoverschuldung höchstens“ steht nur da, wenn die Schulden vollständig bekannt sind.
  - *Urteil bei offener Liquidität:* Das vollständige Modell wird ohne den Bestand, mit der Obergrenze und an jedem Umschaltpunkt dazwischen neu gerechnet (unter, auf und über der Schwelle). Ein solcher Punkt ist die 10-%-Grenze der Zinserträge: Dort sinkt der Wert, obwohl der Bestand steigt. Ändert sich die Richtung (günstig / fair / teuer), gibt es kein Urteil, auch bei kleiner Wirkung. Ohne Obergrenze bleibt nur ein günstiges Urteil, das auch hinter jedem Umschaltpunkt günstig ist. Die eigenen Multiples ersetzen das Urteil nicht, wenn der Bestand sie verändert. Der Modellwert bleibt sichtbar, gekennzeichnet als „ohne Liquidität in Fremdwährung“.
- **Ersatzkurse** (Audit 2F): Fehlt der aktuelle Kurs, dient der letzte Monatsbalken als Ersatz, mit seinem eigenen Zeitpunkt statt der Marktzeit der Quelle. Kennt die Quelle nur den Monat, steht „Monatskurs MM/JJJJ“ da, und als spätestmöglicher Zeitpunkt gilt das Monatsende. Liegt selbst dieser mehr als **10 Kalendertage** vor dem Abruf, ist der Kurs veraltet: kein aktuelles Urteil, auch nicht aus Multiples; der innere Wert bleibt sichtbar. *Begründung:* Wochenenden und Feiertage überbrücken an US-Börsen üblicherweise höchstens 4–5 Tage; das Doppelte trifft nur eindeutige Fälle. Das ist eine dokumentierte, **empirisch nicht validierte** Setzung. Die 45 Tage bei historischen Kursen dienen nur der Zuordnung zu Stichtagen.
- Je Kennzahl gibt es eine Liste von US-GAAP-Tags. Aktuelle Tags haben Vorrang, ältere füllen Lücken. Fehlende Capex werden über die Capex-Quote geschätzt (mit Angabe der betroffenen Jahre), fehlende Schulden-Tags gelten als Datenlücke (Schuldenstatus, siehe 2.). Beides wird auf der Seite angezeigt.
- **Nicht mehr gemeldete Wertpapiere** (Tag endet 200–730 Tage vor dem Bilanzstichtag): Der Basisfall rechnet ohne sie, weil ihr Bestand unbekannt ist. Der letzte bekannte Wert erscheint nur als gekennzeichnetes **Alternativszenario** („falls Bestand unverändert: + x $ je Aktie“), ausdrücklich nicht als Ober- oder Untergrenze. EV-Kennzahlen werden als „eingeschränkt“ markiert, die Konfidenz sinkt.
- **Aktualität:** Aus den SEC-Submissions wird geprüft, ob nach dem letzten 10-Q/10-K schon neue Quartalszahlen per 8-K (Item 2.02) veröffentlicht wurden oder ob die geladenen XBRL-Daten älter sind als der letzte Bericht. Dann erscheint ein Warnhinweis.
- Aktiensplits werden je Wert über das Einreichungsdatum und die Split-Historie von Yahoo bereinigt.

## Datenquellen und Aktualisierung

| Daten | Quelle | Rhythmus |
|---|---|---|
| Finanzdaten | SEC XBRL Company Facts + Submissions (live über den Worker) | bei jedem Abruf |
| Kurse | Yahoo Chart-API, Fallback Stooq (live) | bei jedem Abruf |
| Risikofreier Zins | FRED DGS10, Fallback Yahoo ^TNX (live), sonst Standardwert 4,25 %. Gültig sind nur Werte über 0 und unter 15 %; ein ungültiger Wert gilt wie ein fehlender, dann folgt die nächste Quelle (Audit 2I). Die Seite nennt die verwendete Quelle | bei jedem Abruf |
| Branchen-Betas (US) | Damodaran `betas.xls` | jährlich (Januar) |
| Leasinganteil an den Branchenschulden (US) | Damodaran `leaseeffect.xls` | jährlich mit den Betas |
| Implizite ERP | Damodaran `ERPbymonth.xlsx` | monatlich |
| Branchenzuordnung | Damodaran `indname.xlsx` (Ticker, SIC) | jährlich mit den Betas |

Die Damodaran-Daten liegen als **Snapshot** im Block `<script id="damodaran" type="application/json">` in `public/index.html`. Die Seite bleibt so eine einzige Datei und funktioniert auch per `file://`. Datenstand (Bezugsdatum), Abrufdatum und Originalquelle stehen auf der Seite. Ist die ERP älter als 45 Tage oder sind die Betas älter als 13 Monate, erscheint eine Warnung.

**Aktualisierung:** einmalig `npm run setup:xlsx`, dann `npm run update:damodaran` (bzw. `node tools/update-damodaran.mjs`, offline mit `--from <ordner>`). Die GitHub Action `.github/workflows/update-damodaran.yml` läuft am 4. jedes Monats und kann manuell gestartet werden. Ablauf: Abruf der Excel-Dateien (kein HTML-Parsing), Einlesen mit SheetJS, Prüfung, `npm test`, Commit. SheetJS steht bewusst nicht in `package.json`: App und Cloudflare-Build bleiben ohne Abhängigkeiten. `tools/install-xlsx.mjs` installiert eine feste Version und prüft vorher die SHA-256-Prüfsumme des Pakets.

- **Harte Fehler** (fehlende Spalten oder Pflichtzeilen, nicht numerische Werte, < 80 Branchen, älterer Datenstand, ERP ≤ 0 % oder ≥ 20 %) → der betroffene Teil wird nicht übernommen, der letzte gültige Snapshot bleibt, und der Lauf schlägt fehl (GitHub benachrichtigt).
- **Auffälligkeiten** (ungewöhnliche, aber ökonomisch mögliche Werte: Beta außerhalb 0,2–3, D/E > 5, ERP außerhalb 2–9 %, ERP-Sprung > 1,5 Prozentpunkte, starke Änderung der Branchenzahl) → Übernahme mit Warnung im Log, im Snapshot und auf der Seite.
- Betas und Zuordnung werden nur bei neuem Datenstand übernommen; die ERP monatlich.
- **Historie für Backtests:** `data/damodaran/history/erp-JJJJ-MM.json` (inkl. ganzer Monatsreihe), `betas-JJJJ-MM.json` und `leases-JJJJ-MM.json`.
- Zeitgesteuerte Actions laufen nur auf dem Default-Branch, also erst nach dem Merge. Ist dieser Branch bei Cloudflare als Produktionsbranch eingestellt, geht ein Commit der Action dort auch live.

## Grenzen

- Nur Unternehmen mit US-GAAP-Berichten bei der SEC. ADRs und ausländische Emittenten (20-F/40-F/IFRS) werden nicht unterstützt und mit einer Meldung abgelehnt (Audit 2F). Keine Währungsumrechnung, keine ADR-Verhältnisse.
- Keine Analystenschätzungen (dafür gibt es keine verlässliche kostenlose Quelle). Die Bewertung basiert auf berichteten Zahlen.
- Sondereffekte (Abschreibungen, Steuereffekte, Desinvestitionen) werden nicht bereinigt; nur Wertänderungen von Aktienbeteiligungen werden herausgerechnet. Hohe Accruals können auch den Aufbau von Working Capital widerspiegeln.
- Firmeneigene XBRL-Tags (Erweiterungen) sind in den Company Facts nicht enthalten. Werte, die nur dort stehen, fehlen. Bei Firmen mit mehreren Aktiengattungen (z. B. Berkshire Hathaway, Hamilton Lane) fehlt deshalb oft die Aktienanzahl → „Nicht bewertbar“.
- **Ticker-Zuordnung der SEC:** Nach Umstrukturierungen kann `company_tickers.json` einen Ticker einer neuen Holding-CIK ohne Historie zuordnen. Beispiel Dez. 2026: XOM zeigt auf eine neue CIK mit nur wenigen Werten; die Historie liegt unter CIK 34088. Die App lädt dann die kurze Historie. Die Test-Fixture nutzt die alte CIK (`node tools/make-fixture.mjs XOM=34088`).
- Damodarans Branchenwerte sind US-Durchschnitte. Eine Firma, die nicht zum Durchschnitt ihrer Branche passt, wird über die eigene Verschuldung, aber nicht über ihr Geschäftsrisiko angepasst. Bei Banken (verschuldetes Beta) wird das 5-Jahres-Mittel für kleine Branchen nicht verwendet, weil Damodaran es nur unverschuldet ausweist.
- **DCF-Methodik (Audit 2B):** NOPAT auf EBIT-Basis, Akquisitionen nicht als Reinvestition (siehe 3.). Die Margen-Normalisierung λ ist eine dokumentierte Annahme, keine aus Originaldaten geschätzte Basisrate. Der Grenzsteuersatz ist Damodarans US-Satz für alle Firmen, auch mit hohem Auslandsanteil. Der Bewertungsstichtag ist das TTM-Ende; der Abstand zum Kursdatum (in den Fixtures 1–8 Monate) wird ausgewiesen, aber nicht fortgeschrieben.
- **Sektormodelle und Konfidenz (Audit 2C):** Die Persistenz der Überrendite (Basis 50 % nach 10 Jahren), die Konfidenzschwellen und die Mindestlänge der Zyklikerfenster sind dokumentierte Setzungen ohne empirische Kalibrierung. Historisch normalisierte Multiples beruhen in den Fixtures auf 7 Stichtagen mit Fenstern von 5 bis 10 Jahren. Die FCF-Rendite-Historie berücksichtigt Jahre mit negativem FCF weiterhin nicht. Beim FFO fehlen in den Fixtures die Nareit-Bereinigungen.
- **Finanzschulden, zwei bekannte Fälle (Audit 2F):** (1) Tragen `ShortTermBorrowings` und `DebtCurrent` bis auf 2 % denselben Betrag, gelten sie als eine Bilanzzeile (Annahme, z. B. Geschäftsjahre von PepsiCo und Johnson & Johnson). Meldet ein Unternehmen `DebtCurrent` tatsächlich zu niedrig und zufällig gleich `ShortTermBorrowings`, fällt das nicht auf, und die Schulden sind um den fälligen Teil zu niedrig. (2) Gleicht der Gesamt-Tag dem langfristigen Teil, hält die Regel zur Umklassifizierung (ASC 470-10-45-14) die kurzfristigen Schulden für schon enthalten. Meldet das Unternehmen Teile mit und ohne Leasing gemischt, kann diese Gleichheit Zufall sein, und die Schulden sind dann zu niedrig.
- **Fremdwährung (Audit 2I):** Die Obergrenze einer offenen Liquidität ist grob, weil im Umlaufvermögen auch Forderungen und Vorräte stecken; sie kann mehr Urteile sperren als nötig. Noch nicht behandelt sind Eigenkapital und Zinsaufwand, die nur in Fremdwährung gemeldet sind (sie gehen weiter als Dollar ein), und Operating Leases in Fremdwährung (sie erscheinen als „nicht gemeldet“).
- Yahoos inoffizielle Chart-API kann sich ändern. Stooq ist als Kurs-Fallback eingebaut, verlangt aber teils eine Browser-Prüfung.

## Nächste Schritte

- **Basisraten in den Annahmen**, nicht nur als Hinweis: Mauboussin & Callahan, [„Bayes and Base Rates 2.0“](https://www.morganstanley.com/im/en-gb/institutional-investor/insights/consilient-observer/bayes-and-base-rates-2.html) (Consilient Observer, 13.05.2026). Startwachstum und Margenpfad an Verteilungen nach Größe und Branche ausrichten. Nominal und real trennen. 10-Jahres-CAGRs nicht als Startwachstum verwenden. Vergleiche nur bei gleicher Messgröße und Laufzeit (z. B. eingepreiste 10J-Umsatz-CAGR gegen die 10J-Umsatz-Basisrate derselben Größenklasse). Die Website der Quelle lässt automatisierte Abrufe nicht zu; die Zahlen müssen aus dem PDF übernommen werden. Bis dahin ist der Größen-Check eine gekennzeichnete Faustregel ohne Zahlenangabe.
- **Nareit-Bereinigung für O:** Verkaufsgewinne und Wertminderungen liegen als ergänzte Fixture vor. Offen bleiben die Anteile von Beteiligungen und Minderheiten sowie Abschreibungen auf Nicht-Immobilien; dafür gibt es keine Standard-Tags.
- **At-equity-Beteiligungen ohne gemeldete Ausschüttungen** (z. B. KO, XOM) bewerten statt nur anzeigen.
- **ROIC** auf das konsolidierte Kapital (inkl. Minderheiten) beziehen, passend zum konsolidierten NOPAT.
- **Sondereffekte in der TTM-Marge** erkennen (z. B. einmalige Steuererträge), bevor sie in die Endwert-Marge eingehen.
- **Stichtagsgerechte Abzinsung:** Wert auf das Kursdatum fortschreiben, sobald die Zwischenperiode konsistent abgebildet ist (Cashflow und Ausschüttungen seit TTM-Ende aus der nächsten Einreichung, Bilanzposten zum selben Stichtag). Bis dahin nur Ausweis.
- **EBITA-Variante** mit Akquisitionen als Reinvestition, wo Abschreibungen auf erworbene Immaterielle und Akquisitionsauszahlungen vollständig gemeldet sind.
- **Margen-Normalisierung aus Originaldaten** (Rückkehrgeschwindigkeit nach Ausgangsniveau und Abstand, Fama/French 2000), statt des festen λ.
- **Fehlende Nebengrößen beim Rückfall auf das Geschäftsjahr schätzen** (Audit 2E, Variante C): Fehlen neuere Quartale nur für Nebengrößen wie SBC oder Capex, ließen sie sich aus Geschäftsjahresquote × aktuellem Umsatz schätzen, statt auf das Geschäftsjahr zurückzufallen. Das wäre eine neue Modellannahme und müsste eigens begründet und geprüft werden.
- **Qualitätszusammenfassung** (Bilanz, Kapitalrendite, Gewinnqualität) als eigene Kachel.
- **Point-in-Time-Backtest** mit den historischen Damodaran-Snapshots und Einreichungsdaten der SEC.

## Entwicklung

```bash
npm test
```

Auf GitHub laufen sie bei jedem Push und Pull Request (`.github/workflows/test.yml`, nur Leserechte). Die Tests laufen ohne Netz:

- `tests/engine.test.mjs` prüft die Rechen-Engine aus `public/index.html` (`<script id="engine">`) mit dem eingebetteten Damodaran-Snapshot gegen echte, gekürzte SEC- und Yahoo-Daten von 15 Unternehmen in `tests/fixtures/` (NVDA, KO, HLNE, TDG, BRK-B, INTU, DECK, F, JPM, O, INTC, PLTR, AAPL, XOM, MCD). Die Prüfungen gelten der ökonomischen Eignung (Typ, Methoden, Doppelzählungen, fehlende Daten, Rundreisen, Schutzregel), nicht Kurszielen.
- `tests/damodaran.test.mjs` prüft Parser und Validierung der Damodaran-Dateien mit synthetischen Tabellen.
- `tests/worker.test.mjs` prüft die SEC-Grenze ohne Netzwerk: gleitendes Fenster (30 gleichzeitige Anfragen nach Ruhephase und Dauerlast: nie mehr als 10 je 1.000 ms), 429/Retry-After, Fail-closed (fehlendes Binding, DO-Fehler, fehlerhafte Antwort → 503 ohne SEC-Abruf), den Dev-Weg, Herkunftsprüfung (auch `Origin: null`) und Host-Allowlist.
- `tests/audit-2b.test.mjs` prüft die DCF-Methodik aus Audit 2B: Grenzsteuersatz mit Quelle und Rückfall (M1), Cashflow = NOPAT − Reinvestition ohne Sprung zum Endwert (M2), symmetrische Margen-Normalisierung mit einstellbarem λ (M6) sowie Bewertungsstichtag und Abzinsungskonvention (M8).
- `tests/audit-2c.test.mjs` prüft Audit 2C: Darstellung der Rückrechnung (Umsatz/Cashflow, Reverse-WACC), REIT- und Bankenmodell samt Rundreise auf 0,1 % (M3, M4), gleich normalisierte Multiples und Verlustjahre (M5), Konfidenz nach Wesentlichkeit (M7), Leasing einmal erfasst und Äquivalenz beider Varianten (M9), Schuldenstatus (M9b) und Steuersatz im WACC (M10).
- `tests/audit-2d.test.mjs` prüft Audit 2D: Vollständigkeit der Finanzschulden (C1), Finance Leases je Fristigkeit (C2), FFO-Einstufung (C3) und die KBV-Grenzen der Rückrechnung (C4).
- `tests/audit-2e.test.mjs` prüft Audit 2E: kein Urteil bei wesentlicher Schuldenlücke (N3), Konfidenz steigt bei fehlenden Daten nicht (N4, alle Fixtures), Gewinnüberleitung und eine Periode je Berechnung (N2), Finance Leases bei `DebtCurrent` (N1), Anzeige ohne Aktienzahl (N5). Restprüfung: unvollständig gemeldetes Finance Leasing, belegte Datenlücken, Zinserträge, kein Urteil aus überholten Geschäftsjahreswerten samt schrittweisem Datenverlust in allen Kombinationen.
- `tests/audit-2f.test.mjs` prüft Audit 2F (Datenintegrität): Geschäftsjahre, Versicherer, Schulden-Widersprüche und Leasing, Vorsteuergewinn, Umsatz-Tag, ausländische Emittenten, Währung und Ersatzkurse. Reale Fälle liegen reduziert in `tests/fixtures/faelle/` (erzeugt mit `tools/make-fixture.mjs --reduce`).
- `tests/audit-2g.test.mjs` prüft Audit 2G (Bewertungslogik): KBV-Grenzen oben, unten, gemischt und teilweise samt Konfidenz, wesentliche Schuldenlücke ohne DCF, KGV nach Vorzugsdividenden und Aktienzahl p. a. mit ihrem Stichtag.
- `tests/audit-2h.test.mjs` prüft Audit 2H: angezeigte Zinsquelle, Grund bei fehlendem Urteil, eingestelltes λ in der Beschreibung, `no-store` bei Fehlerantworten des Workers.
- `tests/audit-2i.test.mjs` prüft Audit 2I: Schulden, Liquidität und Finance Leases nur in Fremdwährung, Urteil bei offener Liquidität samt Umschaltpunkten, Gültigkeit und Quelle des risikofreien Zinses, Kurswährung und angezeigte Börse nur über den eigenen Ticker.
- `tests/schulden-zufall.test.mjs` prüft die Schuldenermittlung an je 6.000 nachweislich verschiedenen Zufallsfällen (einheitliche Tags, gemischte Leasing-Abgrenzung, widersprüchliches `DebtCurrent`, jeweils auch mit 30 % der Tags nur in EUR): keine Doppelzählung, keine Lücke ohne Kennzeichen (`SCHULDEN_N`, `SCHULDEN_SEED` für andere Läufe).
- `tests/audit-regression.test.mjs` überführt die Nachweistests des Audits (Stand f05f7af) in Regressionstests mit umgekehrter Aussage (F1, F1b, F2, F3, F4, T1, T2) und prüft die Rundreisen Reverse-DCF, Reverse-WACC und Banken-Rückrechnung für alle DCF-Firmen auf 0,1 %.

Werkzeuge:

```bash
node tools/make-fixture.mjs NVDA KO XOM=34088   # Fixtures neu erzeugen (SEC_UA setzen)
node tools/make-fixture.mjs --add-tags          # fehlende Tags ergänzen, nur Einträge bis zum Abrufdatum der Fixture (SEC_UA setzen)
node tools/make-fixture.mjs --add-tags --from <ordner>   # dasselbe offline aus vorher geladenen Company Facts (<ordner>/<TICKER>.json)
node tools/make-fixture.mjs --add-tags --only TAG1,TAG2 --out <datei> TICKER   # nur diese Tags, Ergebnis in eigener Datei
node tools/report.mjs                           # Bewertungsübersicht aller Fixtures
node tools/report.mjs --html alt.html           # dieselbe Übersicht mit einem älteren Stand der Engine
node tools/report.mjs --dcf                     # zusätzlich DCF-Pfad: Margen, Steuersatz, Reinvestition, Übergang zum Endwert
node tools/report.mjs --implied                 # zusätzlich eingepreiste Erwartung: Größe, Umsatz- und Cashflow-Wachstum
node tools/report.mjs --capital                 # zusätzlich Schuldenstatus, Leasing, Verschuldung für Beta und WACC
node tools/report.mjs --confidence              # zusätzlich Konfidenzpunkte mit allen Abzügen
node tools/report.mjs --periods                 # zusätzlich Periodenbasis je Berechnung, Veränderung seit dem Geschäftsjahr, Gewinnüberleitung, fehlende Vergleichsmethoden
node tools/report.mjs --sector                  # zusätzlich Banken-Persistenzszenarien und REIT-Dividendenmodell
```

`docs/vergleich-2026-12-korrektur-2i.md` zeigt Audit 2I (Fremdwährung, Zinsquelle, Börsenzuordnung) an Reproduktionen und 24 Fixtures. `docs/vergleich-2026-12-korrektur-2f-2h.md` zeigt Audit 2F bis 2H an 74 Unternehmen mit gespeicherten Live-Daten; jede Abweichung ist einem Punkt zugeordnet. `docs/vergleich-2026-12-korrektur-2e.md` zeigt Audit 2E (Schuldensperre, Konfidenz bei Datenlücken, Periodenkonsistenz). `docs/vergleich-2026-12-korrektur-2d.md` zeigt Audit 2D (Finanzschulden, Leasing, FFO, KBV-Grenzen). `docs/vergleich-2026-12-korrektur-2c.md` zeigt die Wirkung von Audit 2C (Banken, REITs, Zykliker-Multiples, Konfidenz, Leasing, Schuldenstatus, Steuersatz im WACC), zerlegt nach Befund. `docs/vergleich-2026-12-korrektur-2b.md` zeigt die Wirkung der DCF-Methodik aus Audit 2B (Grenzsteuersatz, NOPAT-Pfad, Margen-Normalisierung, Stichtag), zerlegt nach Befund. `docs/vergleich-2026-12-korrektur-2a.md` zeigt die Wirkung der Audit-Korrekturen (Zinsaufwand, Vorsteuergewinn, Zinserträge im Endwert, Aktienbasis, SEC-Begrenzung) für alle 15 Fixtures. `docs/vergleich-2026-12.md` enthält den Vorher/Nachher-Vergleich der Methodik-Umstellung vom Dezember 2026. `docs/vergleich-2026-12-endwert.md` zeigt je Schritt die Wirkung der Korrekturen an Wertpapieren, Capex, Überleitung, Endwert und Banken-Rückrechnung.

```
public/index.html            Die komplette App (UI + Engine + Damodaran-Snapshot), eine Datei
worker.js                    Cloudflare-Worker-Proxy
wrangler.toml                Deploy-Konfiguration
tools/dev-server.mjs         Lokaler Server ohne Cloudflare
tools/update-damodaran.mjs   Damodaran-Snapshot aktualisieren (Skript + GitHub Action)
tools/damodaran-lib.mjs      Parser und Prüfregeln dafür
tools/install-xlsx.mjs       SheetJS für das Update-Skript installieren (Prüfsumme geprüft)
tools/make-fixture.mjs       Test-Fixtures erzeugen
tools/report.mjs             Bewertungsübersicht / Vorher-Nachher
data/damodaran/history/      Historische Snapshots
tests/                       Tests + Fixtures
docs/                        Vergleichsberichte
```
