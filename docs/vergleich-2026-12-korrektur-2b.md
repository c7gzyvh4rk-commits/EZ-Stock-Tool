# Vorher/Nachher: Audit 2B – DCF-Methodik und Endwert (Dezember 2026)

Dieser Bericht zeigt, wie die Überarbeitung des DCF für die Audit-Befunde M1, M2, M6 und M8 Werte und Urteile der 15 Testunternehmen ändert. Damit nur die Methodik den Unterschied macht, nutzen alle Läufe dasselbe:

- **Fixtures:** `tests/fixtures/*.json` (Stand nach 2A, unverändert)
- **Kurse:** Schlusskurse vom 4.12.2026 aus den Fixtures
- **Risikofreier Zins:** 5,07 % (`tests/fixtures/DGS10.csv`), Damodaran-Snapshot wie in `public/index.html`

Es unterscheidet sich nur die Engine in `public/index.html`:

| Stand | Commit | Inhalt |
|---|---|---|
| Audit | `f05f7af` | Stand des Abschlussaudits |
| 2A | `094ba9f` | Korrekturen F1, F1b, F2, F3, F4, T1, T2 (siehe [vergleich-2026-12-korrektur-2a.md](vergleich-2026-12-korrektur-2a.md)) |
| nur M2 | Zwischenstand, nicht committet | NOPAT-Pfad wie 2B, Steuersatz durchgehend effektiv (TTM), Zielmarge nach der alten Regel auf der operativen Marge |
| M2 + M1 | Zwischenstand, nicht committet | wie „nur M2“, Steuersatz in den Jahren 6–10 auf den Grenzsteuersatz |
| 2B | dieser Commit | wie „M2 + M1“, Zielmarge nach der symmetrischen Regel (M6); Bewertungsstichtag ausgewiesen (M8, ohne Wertwirkung) |

Die Zwischenstände dienen nur der Zerlegung. Sie entstehen aus der 2B-Engine durch zwei Textersetzungen: alte Margenregel (`growth`: max(aktuell, 5J-Median), `cyclical_growth`: Mittel aus 5J-Median und max(aktuell, 5J-Median)) statt `targetMargin`, für „nur M2“ zusätzlich `taxT: tax0` statt `taxT: tM`. Die Reihenfolge M2 → M1 → M6 legt fest, welchem Befund Wechselwirkungen zugerechnet werden.

Reproduzieren:

```bash
git show f05f7af:public/index.html > /tmp/f05.html
git show 094ba9f:public/index.html > /tmp/2a.html
node tools/report.mjs --html /tmp/f05.html
node tools/report.mjs --html /tmp/2a.html
node tools/report.mjs --dcf        # aktueller Stand mit DCF-Pfad
```

Rohwerte: [vergleich-2026-12-korrektur-2b-f05f7af.json](vergleich-2026-12-korrektur-2b-f05f7af.json), [vergleich-2026-12-korrektur-2b-vorher.json](vergleich-2026-12-korrektur-2b-vorher.json) (2A), [vergleich-2026-12-korrektur-2b-nachher.json](vergleich-2026-12-korrektur-2b-nachher.json) (2B).

## Innerer Wert je Aktie (US-Dollar), Urteil, Konfidenz

Format: pessimistisch–Basis–optimistisch · Urteil · Konfidenz.

| Ticker | Typ | Kurs | f05f7af | 2A (094ba9f) | 2B | Basis 2B ggü. 2A |
|---|---|---:|---|---|---|---:|
| NVDA | Zyklisches Wachstum | 138,81 | 86–139–186 · Fair bewertet · mittel | 86–138–185 · Fair bewertet · mittel | 80–131–177 · Fair bewertet · mittel | −5,2 % |
| KO | Qualität / Compounder | 95,72 | 36–50–61 · Deutlich teuer · mittel | 36–50–61 · Deutlich teuer · mittel | 32–45–55 · Deutlich teuer · mittel | −9,5 % |
| HLNE | Wachstum (Growth) | 87,52 | – · Nicht bewertbar · niedrig | – · Nicht bewertbar · niedrig | – · Nicht bewertbar · niedrig | – |
| TDG | Wachstum (Growth) | 1216,82 | 272–735–1131 · Teuer · hoch | 515–1075–1550 · Fair bewertet · hoch | 458–992–1446 · Fair bewertet · hoch | −7,7 % |
| BRK-B | Finanzwert | 581,95 | – · Nicht bewertbar · niedrig | – · Nicht bewertbar · niedrig | – · Nicht bewertbar · niedrig | – |
| INTU | Wachstum (Growth) | 276,65 | 323–472–594 · Günstig · mittel | 325–474–598 · Günstig · mittel | 279–395–489 · Günstig · mittel | −16,8 % |
| DECK | Wachstum (Growth) | 80,31 | 109–154–190 · Deutlich günstig · hoch | 117–166–206 · Deutlich günstig · mittel | 107–151–188 · Deutlich günstig · hoch | −8,6 % |
| F | Zykliker | 11,98 | 26–32–36 · Nicht belastbar bewertbar · niedrig | 23–28–31 · Nicht belastbar bewertbar · niedrig | 20–24–27 · Nicht belastbar bewertbar · niedrig | −13,0 % |
| JPM | Finanzwert | 317,85 | 298–364–430 · Fair bewertet · hoch | 295–361–426 · Fair bewertet · hoch | 295–361–426 · Fair bewertet · hoch | 0,0 % |
| O | REIT (Immobilien) | 60,25 | 72–94–132 · Deutlich günstig · hoch | 72–93–132 · Deutlich günstig · hoch | 72–93–132 · Deutlich günstig · hoch | 0,0 % |
| INTC | Zykliker | 58,51 | 11–15–18 · Deutlich teuer · hoch | 10–15–18 · Deutlich teuer · hoch | 10–14–18 · Deutlich teuer · hoch | −2,4 % |
| PLTR | Wachstum (Growth) | 177,92 | 30–50–69 · Deutlich teuer · niedrig | 27–45–61 · Deutlich teuer · niedrig | 15–23–30 · Deutlich teuer · niedrig | −49,0 % |
| AAPL | Qualität / Compounder | 345,87 | 84–111–131 · Deutlich teuer · mittel | 85–112–132 · Deutlich teuer · mittel | 80–104–123 · Deutlich teuer · mittel | −6,8 % |
| XOM | Zykliker | 162,30 | 60–85–104 · Deutlich teuer · hoch | 60–84–103 · Deutlich teuer · mittel | 61–85–104 · Deutlich teuer · mittel | +0,9 % |
| MCD | Qualität / Compounder | 284,64 | 116–173–217 · Widersprüchlich · mittel | 129–191–238 · Widersprüchlich · mittel | 120–178–223 · Widersprüchlich · mittel | −6,5 % |

**Urteile:** Gegenüber 2A ändert sich kein Urteil. Gegenüber f05f7af ändert sich nur TDG (Teuer → Fair bewertet), und zwar schon mit 2A (F1). Die Audit-Orientierung erwartete für INTU „Günstig → Deutlich günstig“ (M1 allein auf f05f7af). Das tritt nicht ein: Der effektive Steuersatz von INTU liegt nach 2A bei 25,0 % (Vorsteuergewinn mit Prüfwert, vorher 26,7 %), M1 wirkt also nicht mehr. M2 und M6 senken den Wert, und der Kurs liegt über 0,85 × pessimistischem Wert (237 $).

**Konfidenz:** DECK steigt von „mittel“ auf „hoch“. Der Abzug für die Streuung der Methoden entfällt, weil der DCF-Wert (151 $) näher an den historischen Multiples (118 $) liegt als in 2A (166 $).

| Ticker | Endwert-Anteil 2A → 2B | eingepreiste CAGR 2A → 2B | implizites r 2A → 2B |
|---|---|---|---|
| NVDA | 55,8 % → 58,0 % | 12,1 % → 12,8 % | 9,8 % → 9,3 % |
| KO | 60,7 % → 60,2 % | 12,3 % → 13,4 % | 4,3 % → 3,8 % |
| TDG | 55,9 % → 57,3 % | 10,7 % → 11,4 % | 7,7 % → 7,3 % |
| INTU | 39,8 % → 42,6 % | 2,0 % → 4,2 % | 15,5 % → 13,2 % |
| DECK | 52,0 % → 53,3 % | −1,3 % → −0,2 % | 17,9 % → 16,9 % |
| F | 15,0 % → 15,1 % | −21,8 % → −20,6 % | 72,9 % → 71,3 % |
| JPM | – | ROE 15,3 % → 15,3 % | 8,8 % → 8,8 % |
| O | – | 2,2 % → 2,2 % | – |
| INTC | 47,4 % → 46,0 % | 17,3 % → 17,6 % | 3,5 % → 3,3 % |
| PLTR | 58,0 % → 53,0 % | 34,7 % → 47,3 % | 2,8 % → nicht lösbar |
| AAPL | 46,1 % → 44,9 % | 18,8 % → 20,0 % | 3,7 % → 3,2 % |
| XOM | 55,4 % → 57,6 % | 10,0 % → 9,9 % | 4,6 % → 4,5 % |
| MCD | 57,2 % → 57,4 % | 8,6 % → 9,3 % | 5,9 % → 5,6 % |

**PLTR, implizites r:** Mit RONIC = Kapitalkosten schafft Wachstum nach Jahr 10 keinen Wert, der Endwert ist NOPAT₁₁/rT und wächst nicht unbegrenzt, wenn r gegen g geht. Selbst bei Eigenkapitalkosten knapp über dem ewigen Wachstum (2,51 %) erreicht das Basisszenario etwa 84 $ je Aktie, der Kurs liegt bei 178 $. Die App zeigt dafür den Text „nicht lösbar: Selbst Eigenkapitalkosten knapp über dem ewigen Wachstum erreichen den aktuellen Börsenwert nicht“. Der Reverse-DCF bleibt lösbar (eingepreistes Startwachstum 98,5 %, CAGR 47,3 %).

## Zerlegung nach Befund (Basiswert, US-Dollar)

| Ticker | f05f7af | 2A | nur M2 | M2 + M1 | 2B (M2 + M1 + M6) | Anteil M2 | Anteil M1 | Anteil M6 | 2B ggü. 2A | 2B ggü. f05f7af |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| NVDA | 138,7 | 138,2 | 141,7 | 130,9 | 130,9 | +2,6 % | −7,6 % | 0,0 % | −5,2 % | −5,6 % |
| KO | 50,0 | 49,9 | 48,8 | 45,2 | 45,2 | −2,2 % | −7,4 % | 0,0 % | −9,5 % | −9,7 % |
| TDG | 734,9 | 1074,9 | 1027,8 | 1009,7 | 991,8 | −4,4 % | −1,8 % | −1,8 % | −7,7 % | +35,0 % |
| INTU | 471,6 | 474,2 | 429,6 | 429,7 | 394,5 | −9,4 % | 0,0 % | −8,2 % | −16,8 % | −16,3 % |
| DECK | 153,8 | 165,7 | 159,8 | 157,1 | 151,5 | −3,5 % | −1,7 % | −3,6 % | −8,6 % | −1,5 % |
| F | 31,8 | 27,5 | 24,1 | 23,9 | 23,9 | −12,5 % | −0,7 % | 0,0 % | −13,0 % | −24,8 % |
| JPM | 364,1 | 360,8 | 360,8 | 360,8 | 360,8 | 0,0 % | 0,0 % | 0,0 % | 0,0 % | −0,9 % |
| O | 93,7 | 93,5 | 93,5 | 93,5 | 93,5 | 0,0 % | 0,0 % | 0,0 % | 0,0 % | −0,2 % |
| INTC | 14,9 | 14,7 | 14,8 | 14,3 | 14,3 | +1,2 % | −3,5 % | 0,0 % | −2,4 % | −3,6 % |
| PLTR | 49,8 | 44,5 | 44,1 | 37,2 | 22,7 | −1,1 % | −15,5 % | −39,0 % | −49,0 % | −54,4 % |
| AAPL | 110,7 | 111,8 | 110,2 | 104,2 | 104,2 | −1,5 % | −5,5 % | 0,0 % | −6,8 % | −5,9 % |
| XOM | 85,0 | 84,4 | 82,2 | 85,2 | 85,2 | −2,7 % | +3,7 % | 0,0 % | +0,9 % | +0,3 % |
| MCD | 173,3 | 190,5 | 185,9 | 178,1 | 178,1 | −2,4 % | −4,2 % | 0,0 % | −6,5 % | +2,8 % |

HLNE und BRK-B haben keine verwendbare Aktienzahl („Nicht bewertbar“). JPM (gerechtfertigtes KBV) und O (FFO-Modell) nutzen kein Unternehmens-DCF und sind unverändert. M8 ändert keinen Wert.

## DCF-Pfad je Firma (2B, Basisszenario)

Ausgabe von `node tools/report.mjs --dcf`. „Marge“ ist die EBIT-Marge (FCFF-Ebene) bzw. die Vorsteuer-Marge (Eigenkapitalebene: F, PLTR), jeweils ohne Erträge der in der Überleitung addierten Bestände. „Reinvestition“ ist der Anteil am NOPAT (heute: 1 − Cashflow-Marge/NOPAT-Marge).

| Ticker | Pfad | Marge heute → Ziel (5J-Median, λ) | Steuer effektiv → Grenzsteuersatz | NOPAT-Marge heute → Endwert | Cashflow-Marge heute | Reinvestition heute → g/RONIC | Sprung Jahr 10 → Endwert |
|---|---|---|---|---|---|---|---|
| NVDA | Marge | 65,2 % → 59,7 % (54,1 %, 0,5) | 16,0 % → 25 % | 54,8 % → 44,8 % | 39,0 % | 29 % → 28 % | 0,00 % |
| KO | Niveau | 30,0 % | 17,4 % → 25 % | 24,8 % → 22,5 % | 19,9 % | 20 % → 35 % | 0,00 % |
| HLNE | Marge | 66,3 % → 58,9 % (51,5 %, 0,5) | 16,9 % → 25 % | 55,1 % → 44,2 % | 25,2 % | 54 % → 31 % | 0,00 % |
| TDG | Marge | 45,6 % → 45,0 % (44,5 %, 0,5) | 23,7 % → 25 % | 34,8 % → 33,8 % | 31,2 % | 10 % → 30 % | 0,00 % |
| INTU | Marge | 28,4 % → 25,3 % (22,3 %, 0,5) | 25,0 % → 25 % | 21,3 % → 19,0 % | 33,1 % | −55 % → 29 % | 0,00 % |
| DECK | Marge | 23,6 % → 22,6 % (21,6 %, 0,5) | 22,8 % → 25 % | 18,2 % → 17,0 % | 17,3 % | 5 % → 29 % | 0,00 % |
| F | Niveau | 1,7 % (10J-Median) | 21,0 % → 25 % | 1,3 % → 1,3 % | 5,6 % | −325 % → 23 % | 0,00 % |
| INTC | Niveau | 23,4 % (10J-Median) | 21,0 % → 25 % | 18,5 % → 17,5 % | 13,0 % | 30 % → 23 % | 0,00 % |
| PLTR | Marge | 47,3 % → 26,0 % (4,7 %, 0,5) | 1,4 % → 25 % | 46,6 % → 19,5 % | 38,1 % | 18 % → 28 % | 0,00 % |
| AAPL | Niveau | 33,0 % | 17,0 % → 25 % | 27,4 % → 24,8 % | 23,5 % | 14 % → 24 % | 0,00 % |
| XOM | Niveau | 11,1 % (10J-Median) | 28,5 % → 25 % | 7,9 % → 8,3 % | 6,7 % | 15 % → 32 % | 0,00 % |
| MCD | Niveau | 46,9 % | 21,3 % → 25 % | 37,0 % → 35,2 % | 30,2 % | 18 % → 32 % | 0,00 % |

F und INTC haben im TTM einen Vorsteuerverlust; ihr effektiver Satz ist deshalb der bestehende Rückfall 21 % aus der Datenaufbereitung (unverändert seit vor 2A).

**Übergang Jahr 10 → Endwert, vorher (2A):** INTU −54 %, DECK −26 %, TDG −22 %, XOM −20 %, KO −18 %, MCD −16 %, NVDA −15 %, AAPL −12 %, PLTR −12 %, INTC +9 %, F −79 %. **Nachher:** 0,00 % bei allen Firmen. Die Werte von f05f7af laut Audit (INTU −55 %, DECK −38 %, MCD −27 %, TDG +46 % als F1-Artefakt) weichen ab, weil 2A die Margen und den Zinsaufwand korrigiert hat.

## Ursachen der Änderungen über 3 %

### Gegenüber 2A

- **INTU −16,8 %:** M2 −9,4 %. Der heutige FCFF nach SBC (7.245 Mio. $, 33,1 % des Umsatzes) liegt deutlich über dem NOPAT (21,3 % des Umsatzes); rechnerisch ist die Reinvestition negativ (−55 %). Bisher lief diese Cashflow-Marge bis Jahr 10 weiter; jetzt läuft die Reinvestition in den Jahren 6–10 auf g/RONIC = 29 %, der Cashflow in Jahr 10 sinkt auf 13,5 % des Umsatzes. M6 −8,2 %: Die alte Regel für Wachstum ließ die Marge nie unter die aktuelle fallen (max(28,4 %, 22,3 %) = 28,4 %); jetzt Ziel 25,3 %. M1 0,0 %: effektiver Satz 25,0 % = Grenzsteuersatz.
- **KO −9,5 %:** M1 −7,4 % (effektiver Satz 17,4 % → 25 % in Jahr 10 und im Endwert). M2 −2,2 % (Reinvestition 20 % → 35 %).
- **TDG −7,7 %:** M2 −4,4 % (Reinvestition 10 % → 30 %). M1 −1,8 % (23,7 % → 25 %). M6 −1,8 % (Ziel 45,0 % statt max(45,6 %, 44,5 %)).
- **DECK −8,6 %:** M2 −3,5 % (Reinvestition 5 % → 29 %), M1 −1,7 % (22,8 % → 25 %), M6 −3,6 % (Ziel 22,6 % statt 23,6 %).
- **F −13,0 %:** M2 −12,5 %. Der normalisierte Cashflow (5,6 % des Umsatzes) liegt weit über dem normalisierten NOPAT (1,3 %, 10J-Median der Vorsteuer-Marge ohne Zinserträge); die Differenz läuft in den Jahren 6–10 aus. Der Endwert-Anteil ist klein (15 %), das Urteil bleibt wegen der Captive-Finanzierung gesperrt.
- **PLTR −49,0 %:** M6 −39,0 %. Die TTM-Vorsteuer-Marge (47,3 %) liegt weit über dem 5J-Median (4,7 %); die alte Regel schrieb die aktuelle Marge fort, jetzt Ziel 26,0 %. M1 −15,5 %: Der effektive Satz ist 1,4 % (Verlustvorträge); er galt bisher dauerhaft im Endwert, jetzt läuft er auf 25 %. M2 −1,1 %.
- **NVDA −5,2 %:** M1 −7,6 % (16,0 % → 25 %). M2 +2,6 %: In 2A rechnete der Endwert mit dem vollen 5J-Median der Marge, die explizite Phase nur mit dem halben Weg dorthin. Jetzt teilen Jahr 10 und Endwert dieselbe Zielmarge (NOPAT-Definition angeglichen); das hebt den Endwert stärker, als die höhere Reinvestition den Pfad senkt. M6 0,0 %: NVDA liegt über dem Median, wo die alte Regel schon den halben Weg ging.
- **AAPL −6,8 %:** M1 −5,5 % (17,0 % → 25 %), M2 −1,5 % (14 % → 24 %).
- **MCD −6,5 %:** M1 −4,2 % (21,3 % → 25 %), M2 −2,4 % (18 % → 32 %).
- **XOM +0,9 %** (unter 3 %): M1 +3,7 % (28,5 % → 25 %), M2 −2,7 % (15 % → 32 %).
- **INTC −2,4 %** (unter 3 %): M1 −3,5 % (21 % → 25 %), M2 +1,2 % (Reinvestition 30 % → 23 %; der Endwert lag in 2A 9 % über dem fortgeschriebenen Cashflow).

### Gegenüber f05f7af (zusätzlich zu den Ursachen oben)

Ursachen der 2A-Schritte laut [vergleich-2026-12-korrektur-2a.md](vergleich-2026-12-korrektur-2a.md):

- **TDG +35,0 %:** 2A +46,3 % (F1: Zinsaufwand fehlte im TTM; F4: Aktienbasis), danach 2B −7,7 %.
- **F −24,8 %:** 2A −13,5 % (F4: veraltete Deckblatt-Aktienzahl; F3: at-equity-Ergebnis aus der Endwert-Marge), danach 2B −13,0 %.
- **MCD +2,8 %, DECK −1,5 %:** 2A +10,0 % bzw. +7,7 % (F2: Vorsteuergewinn aus dem Auslandsanteil, effektiver Satz 31,9 % bzw. 35 % statt 21,3 % bzw. 22,8 %; MCD zusätzlich F4), danach 2B −6,5 % bzw. −8,6 %.
- **PLTR −54,4 %:** 2A −10,6 % (F3: Endwert-Marge ohne Zinserträge auf das addierte Cash; F4: Aktienbasis), danach 2B −49,0 %.
- **NVDA, KO, INTU, AAPL, INTC:** 2A unter 1 %, die Änderung stammt aus 2B.

## Abgleich mit der Audit-Orientierung

| Ticker | M1 laut Audit (f05f7af, nur Endwert) | M1 hier (Anteil) | M2 laut Audit (einfache Variante) | M2 hier (Anteil) |
|---|---:|---:|---:|---:|
| NVDA | −5,9 % | −7,6 % | −7,1 % | +2,6 % |
| KO | −6,3 % | −7,4 % | −4,0 % | −2,2 % |
| AAPL | −4,3 % | −5,5 % | – | −1,5 % |
| PLTR | −16,2 % | −15,5 % | −7,2 % | −1,1 % |
| INTC | −2,8 % | −3,5 % | – | +1,2 % |
| TDG | −2,1 % | −1,8 % | – | −4,4 % |
| XOM | +3,1 % | +3,7 % | – | −2,7 % |
| INTU | +0,9 % | 0,0 % | −12,2 % | −9,4 % |
| DECK | – | −1,7 % | −7,9 % | −3,5 % |
| MCD | – | −4,2 % | −5,9 % | −2,4 % |

- **M1** liegt nahe an der Orientierung. Etwas größer, weil der Grenzsteuersatz schon in den Jahren 6–10 einläuft und nicht nur im Endwert gilt. INTU ohne Wirkung, weil der effektive Satz nach 2A 25,0 % beträgt.
- **M2** ist kleiner als die einfache Variante des Audits (Cashflow der Jahre 6–10 linear auf das Endwert-Niveau, Endwert unverändert). Hier sinkt nicht nur der Pfad auf das Endwert-Niveau, sondern Pfad und Endwert verwenden dieselbe Zielmarge. Bei NVDA lag der Endwert in 2A auf dem vollen 5J-Median, bei PLTR auf der Gewinnmarge nach dem TTM-Steuersatz; die Angleichung hebt dort den Endwert. Die Audit-Werte waren ausdrücklich nur Größenordnung.

## M6: Wirkung des Parameters λ (Basiswert, US-Dollar)

| Ticker | Marge heute | 5J-Median | λ = 0 | λ = 0,5 (Standard) | λ = 1 | Urteil bei λ = 0 / 0,5 / 1 |
|---|---:|---:|---:|---:|---:|---|
| NVDA | 65,2 % | 54,1 % | 143 | 131 | 119 | Fair / Fair / Fair |
| TDG | 45,6 % | 44,5 % | 1010 | 992 | 974 | Fair / Fair / Fair |
| INTU | 28,4 % | 22,3 % | 430 | 395 | 359 | Günstig / Günstig / Fair bewertet |
| DECK | 23,6 % | 21,6 % | 157 | 151 | 146 | Deutlich günstig (alle) |
| PLTR | 47,3 % | 4,7 % | 37 | 23 | 8 | Deutlich teuer (alle) |

In den Fixtures liegt jede Firma mit Margenpfad über ihrem 5J-Median. Die Symmetrie (gleiche Korrektur im Tief) ist deshalb synthetisch getestet (`tests/audit-2b.test.mjs`). λ = 0,5 ist keine geschätzte Basisrate. Begründung und Grenzen stehen im README (Methodik 3).

## M8: Bewertungsstichtag und Größenordnung einer Fortschreibung

Alle Barwerte gelten zum TTM-Ende (nachschüssige Abzinsung, erster Cashflow ein volles Jahr später). Die folgende Spalte „reine Aufzinsung“ zeigt nur zur Größenordnung, um wie viel (1 + r)^Abstand den Wert erhöhen würde. Übernommen wird sie nicht: Ohne die Mittelzu- und -abflüsse der Zwischenzeit (Cashflow, Dividenden, Rückkäufe) zählte sie die bereits ausgeschütteten Beträge doppelt. Die nächste Einreichung liefert diese Zahlen, und der Bilanzstichtag rückt dann mit.

| Ticker | TTM-Ende = Bewertungsstichtag | Bilanzstichtag | Abstand zum Kurs (4.12.2026), Jahre | r (Jahr 1) | reine Aufzinsung |
|---|---|---|---:|---:|---:|
| NVDA | 2026-07-26 | 2026-07-26 | 0,36 | 11,0 % | +3,8 % |
| KO | 2026-10-02 | 2026-10-02 | 0,17 | 7,2 % | +1,2 % |
| TDG | 2026-09-30 | 2026-09-30 | 0,18 | 8,1 % | +1,4 % |
| INTU | 2026-10-31 | 2026-10-31 | 0,09 | 9,8 % | +0,9 % |
| DECK | 2026-09-30 | 2026-09-30 | 0,18 | 10,0 % | +1,7 % |
| F | 2026-09-30 | 2026-09-30 | 0,18 | 10,9 % | +1,9 % |
| INTC | 2026-09-26 | 2026-09-26 | 0,19 | 10,7 % | +1,9 % |
| PLTR | 2026-09-30 | 2026-09-30 | 0,18 | 10,1 % | +1,7 % |
| AAPL | 2026-09-26 | 2026-09-26 | 0,19 | 10,3 % | +1,9 % |
| XOM | 2026-03-31 | 2026-03-31 | 0,68 | 7,8 % | +5,2 % |
| MCD | 2026-09-30 | 2026-09-30 | 0,18 | 7,9 % | +1,4 % |

Der pauschale Faktor aus dem Audit, (1 + r)^(0,5 + Abstand), enthält zusätzlich eine Halbjahres-Konvention (Cashflows im Jahresmittel). Das ist eine andere Konventionsentscheidung, die nicht zu den Befunden gehört; sie wird nicht übernommen.

## Geänderte Testerwartungen

| Test | vorher | nachher | Begründung |
|---|---|---|---|
| `engine.test.mjs` und `audit-regression.test.mjs`: Hilfsfunktion `pvOf` der Rundreisen | Cashflow-Pfad mit Endwert-Option | `dcfNopat` mit den veröffentlichten Pfad-Annahmen (`assumptions.path`) | M2: Die Rundreisen prüfen weiterhin dasselbe Modell wie die Vorwärtsrechnung, jetzt den NOPAT-Pfad. |
| `audit-regression.test.mjs`: TDG-Wert nach F1 | 1.000–1.200 $ | 930–1.050 $ | 2A 1.075 $ → 2B 992 $ (M2 −4,4 %, M1 −1,8 %, M6 −1,8 %). Die F1-Aussage (Basiswert > +45 % ggü. f05f7af, „Fair bewertet“) bleibt. |
| `audit-regression.test.mjs`: DECK/MCD nach F2 | 160–172 $ / 185–197 $ | 145–158 $ / 172–184 $ | 2A 166/191 $ → 2B 151/178 $. Die F2-Aussage (Steuersatz 22,8 %/21,3 % statt 35 %/31,9 %) bleibt. |
| `audit-regression.test.mjs`: F3 an PLTR | Endwert-Marge = Gewinnmarge ohne Zinserträge (46,3 %) | Gewinnmarge ohne Zinserträge weiter 46,3 %; Endwert-Marge = (Vorsteuer − Zinserträge)/Umsatz × (1 − Grenzsteuersatz) auf die Zielmarge | M1: Auf Eigenkapitalebene setzt der Endwert den Grenzsteuersatz an; die Zinserträge fehlen weiterhin (F3). |
| `engine.test.mjs`: Endwert in der Bewertung | INTU ≈ 472 $; Margen × (1 − effektiver Satz) | INTU ≈ 395 $; Margen × (1 − Grenzsteuersatz), Quelle Damodaran | M1, M2, M6 (siehe INTU oben). |
| `engine.test.mjs`: bisherige Formel als Vergleich | `dcfFcf` vor der Werttreiber-Formel | `dcfNopat` mit `ronic: "legacy"` auf demselben Pfad, gleich dem DCF-Wert | M2: Bei g = Pfadende beträgt die Reinvestition in Jahr 10 schon g/RONIC; die bisherige Formel ergibt dann denselben Endwert. |
| `engine.test.mjs`: Sensitivität C „Pfadende = g“ | Barwert der Jahre 1–10 steigt mit g | Barwert der Jahre 1–10 sinkt mit g, Endwert steigt; Gesamtwert näher an der Basis als die bisherige Formel | M2: Mehr Wachstum kostet auch im Pfad mehr Reinvestition. |

## Konsistenz

- **Rundreisen** (Reverse-DCF, Reverse-WACC, Banken-Rückrechnung, 0,1 %) für alle DCF-Firmen: unverändert bestanden. Reverse-DCF und Reverse-WACC rufen dieselbe Funktion `primary.raw` auf wie die Vorwärtsrechnung. Umsatz und Cashflow in Jahr 10 des Reverse-DCF stammen aus dem Pfad (Test).
- **Überleitung:** Barwert Jahre 1–10 + Endwert − Brücke − Anspruch = DCF-Wert je Aktie: unverändert bestanden.
- **Sensitivitäts-Basiszellen** (A, B, C) = Basiswert: unverändert bestanden.
- **Anzeige = Rechenkern:** Endwert-Anteil, Steuersatz (effektiv → Grenzsteuersatz, Quelle), Zielmarge mit λ, Reinvestition und Stichtag kommen aus denselben Feldern (`assumptions.tv`, `assumptions.path`, `assumptions.valDate`). Im Browser gegengeprüft: INTU 43 %, PLTR 53 %, KO 60 %, NVDA 58 % Endwert-Anteil wie im Rechenkern.

## Offene Punkte

- **M8, stichtagsgerechte Abzinsung:** offen (Begründung oben). Nur Ausweis von Stichtag, Bilanzstichtag, Kursdatum und Abstand.
- **EBITA statt EBIT:** nicht umgesetzt, weil Akquisitionsausgaben und reine Abschreibungen auf erworbene Immaterielle in den Standarddaten fehlen bzw. unvollständig sind (README, Methodik 3).
- **λ:** dokumentierte Annahme, keine empirische Schätzung (Regel 9: keine Basisraten ohne Originaldaten).
- **Grenzsteuersatz:** US-Satz für alle Firmen, auch bei hohem Auslandsanteil.
- **Effektiver Satz bei Vorsteuerverlust:** bestehender Rückfall 21 % (F, INTC) wirkt in den Jahren 1–5; der Endwert ist davon unabhängig.
