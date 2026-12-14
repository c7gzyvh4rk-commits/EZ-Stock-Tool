# Vorher/Nachher: Audit-Korrekturen 2A (Dezember 2026)

Dieser Bericht zeigt, wie die Korrekturen der Audit-Befunde F1, F1b, F2, F3, F4, T1 und T2 Werte und Urteile der 15 Testunternehmen ändern. Damit nur die Methodik den Unterschied macht, nutzen beide Läufe dasselbe:

- **Fixtures:** `tests/fixtures/*.json` unverändert (keine neuen Tags)
- **Kurse:** Schlusskurse vom 4.12.2026 aus den Fixtures
- **Risikofreier Zins:** 5,07 % (`tests/fixtures/DGS10.csv`), Damodaran-Snapshot wie in `public/index.html`

Es unterscheidet sich nur `public/index.html`:

| Stand | Commit | Inhalt |
|---|---|---|
| vorher | `f05f7af` | Stand des Abschlussaudits |
| nachher | dieser Commit | Zinsaufwand nach Quellenreihenfolge (F1, F1b, T2), Vorsteuergewinn mit Prüfwert (F2, T2), Endwert-Marge ohne Erträge addierter Bestände (F3), Aktienbasis mit aktienbasierten Ansprüchen (F4) |

T1 (SEC-Begrenzung im Worker) hat keine Wirkung auf Werte.

Reproduzieren:

```bash
git show f05f7af:public/index.html > /tmp/alt.html
node tools/report.mjs --html /tmp/alt.html --sources --methods
node tools/report.mjs --sources --methods       # aktueller Stand
```

Rohwerte: [vergleich-2026-12-korrektur-2a-vorher.json](vergleich-2026-12-korrektur-2a-vorher.json), [vergleich-2026-12-korrektur-2a-nachher.json](vergleich-2026-12-korrektur-2a-nachher.json).

## Innerer Wert je Aktie (US-Dollar), Urteil, Konfidenz

Fett = Änderung des Basiswerts über 3 %.

| Ticker | Kurs | vorher (pess.–Basis–opt.) | nachher (pess.–Basis–opt.) | Basis | Urteil vorher → nachher | Konfidenz vorher → nachher |
|---|---|---|---|---|---|---|
| NVDA | 138,81 | 86–139–186 | 86–138–185 | −0,4 % | Fair bewertet | mittel → mittel |
| KO | 95,72 | 36–50–61 | 36–50–61 | −0,3 % | Deutlich teuer | mittel → mittel |
| HLNE | 87,52 | – | – | – | Nicht bewertbar | niedrig → niedrig |
| TDG | 1.216,82 | 272–735–1.131 | 517–1.077–1.553 | **+46,6 %** | Teuer → **Fair bewertet** | hoch → **mittel** |
| BRK-B | 581,95 | – | – | – | Nicht bewertbar | niedrig → niedrig |
| INTU | 276,65 | 323–472–594 | 325–474–598 | +0,5 % | Günstig | mittel → mittel |
| DECK | 80,31 | 109–154–190 | 117–166–206 | **+7,7 %** | Deutlich günstig | hoch → **mittel** |
| F | 11,98 | 26–32–36 | 23–28–31 | **−13,5 %** | Nicht belastbar bewertbar | niedrig → niedrig |
| JPM | 317,85 | 298–364–430 | 295–361–426 | −0,9 % | Fair bewertet | hoch → hoch |
| O | 60,25 | 72–94–132 | 72–93–132 | −0,2 % | Deutlich günstig | hoch → hoch |
| INTC | 58,51 | 11–15–18 | 10–15–18 | −1,2 % | Deutlich teuer | hoch → hoch |
| PLTR | 177,92 | 30–50–69 | 27–45–61 | **−10,6 %** | Deutlich teuer | niedrig → niedrig |
| AAPL | 345,87 | 84–111–131 | 85–112–132 | +1,1 % | Deutlich teuer | mittel → mittel |
| XOM | 162,30 | 60–85–104 | 60–84–103 | −0,7 % | Deutlich teuer | hoch → **mittel** |
| MCD | 284,64 | 116–173–217 | 130–191–239 | **+10,2 %** | Widersprüchlich | mittel → mittel |

| Ticker | Hist. Multiples (Basis) vorher → nachher | eingepreist vorher → nachher | impl. Kapitalkosten vorher → nachher | Endwert-Anteil vorher → nachher |
|---|---|---|---|---|
| NVDA | 286 → 285 | 12,1 % → 12,1 % | 9,8 % → 9,8 % | 56 % → 56 % |
| KO | 83 → 83 | 12,3 % → 12,3 % | 4,3 % → 4,3 % | 61 % → 61 % |
| TDG | 1.215 → 1.196 | 13,4 % → 10,7 % | 6,7 % → 7,7 % | 70 % → 56 % |
| INTU | 903 → 900 | 2,1 % → 2,0 % | 15,5 % → 15,5 % | 39 % → 40 % |
| DECK | 119 → 118 | −0,5 % → −1,3 % | 17,3 % → 17,9 % | 48 % → 52 % |
| F | 4 → 4 | nicht lösbar → −21,8 % | nicht lösbar → 72,9 % | 21 % → 15 % |
| JPM | 264 → 263 | ROE 15,2 % → 15,3 % | 8,8 % → 8,8 % | – |
| O | 72 → 72 | 2,2 % → 2,2 % | – | – |
| INTC | 29 → 29 | 17,1 % → 17,3 % | 3,5 % → 3,5 % | 47 % → 47 % |
| PLTR | 63 → **59** | 32,9 % → 34,7 % | 3,1 % → 2,8 % | 60 % → 58 % |
| AAPL | 235 → 234 | 18,9 % → 18,8 % | 3,6 % → 3,7 % | 47 % → 46 % |
| XOM | 80 → 79 | 9,9 % → 10,0 % | 4,6 % → 4,6 % | 55 % → 55 % |
| MCD | 327 → 326 | 9,6 % → 8,6 % | 5,4 % → 5,9 % | 54 % → 57 % |

„Eingepreist“ ist die 10-Jahres-CAGR des Reverse-DCF (Umsatz bzw. Cashflow), bei Banken die eingepreiste dauerhafte Eigenkapitalrendite. Reverse-DCF, Reverse-WACC und Banken-Rückrechnung nutzen dieselbe Aktienbasis, dieselben Ansprüche und dasselbe Modell wie die Vorwärtsrechnung; die Rundreise trifft den Kurs bei allen DCF-Firmen auf 0,1 % (`tests/audit-regression.test.mjs`).

## Datenquellen je Firma (TTM)

| Ticker | Zinsaufwand (Mio. $) | Stufe | Zinsquelle | Vorsteuergewinn vorher → nachher (Mio. $) | Status | Aktienbasis vorher → nachher (Mio.) | Basis-Art |
|---|---|---|---|---|---|---|---|
| NVDA | 464 | 2 | gemeldet, TTM aus Jahres- und Quartals-/YTD-Werten | 229.743 | gemeldet | 24.100,0 → 24.195,0 | TSM |
| KO | 1.529 | 2 | dto. | 17.881 | gemeldet | 4.301,9 → 4.312,9 | TSM |
| HLNE | – | – | nicht gemeldet | 578 | gemeldet | – | keine Aktienzahl |
| TDG | – → **2.047** | **3** | geschätzt: operatives Ergebnis − Vorsteuergewinn (6,5 % auf die Ø-Finanzschulden), vereinbar mit 3 gemeldeten Quartalen | 2.764 | gemeldet | 54,6 → 55,9 | TSM (+1,3 Mio. erdiente, nicht ausgegebene Aktien) |
| BRK-B | 5.293 | 2 | gemeldet, zusammengesetzt | 95.984 | gemeldet | – | keine Aktienzahl (Deckblatt veraltet, 2011) |
| INTU | 270 | 2 | dto. | 6.017 → 6.422 | Prüfwert (Periode) | 264,0 → 265,0 | TSM |
| DECK | 5 | 2 | dto. | **242 → 1.373** | Prüfwert (Tag fehlt) | 133,5 → 133,7 | TSM |
| F | 1.440 | 2 | dto. | −11.785 | gemeldet | **3.727,3 → 4.076,0** | verwässerte Zahl (Deckblatt veraltet, 2011) |
| JPM | – | – | nicht gemeldet (Bank: KBV-Modell, der Zinsaufwand geht nicht in die Bewertung ein) | 85.289 | gemeldet | 2.655,6 → 2.680,4 | TSM |
| O | – → 1.135 | 3 | geschätzt: zuletzt gemeldeter Zinssatz 4,1 % (GJ 2023) × Ø-Finanzschulden | 1.523 | gemeldet | 951,0 → 952,9 | TSM |
| INTC | 1.191 | 2 | dto. | −10.445 | gemeldet | 5.315,0 → 5.378,0 | TSM |
| PLTR | – | – | nicht gemeldet (keine Finanzschulden in der Bewertung, daher keine Lücke nach T2) | 3.739 | gemeldet | **2.409,2 → 2.577,4** | TSM (+168 Mio.) |
| AAPL | – → 3.042 | 3 | geschätzt: zuletzt gemeldeter Zinssatz 3,4 % (GJ 2023) × Ø-Finanzschulden | 159.237 | gemeldet | 14.532,2 → 14.590,6 | TSM |
| XOM | 693 | 2 | dto. | 36.635 | gemeldet | 4.144,9 → 4.167,9 | nur unverwässert gemeldet, SBC nicht gemeldet (+23 Mio. erdiente, nicht ausgegebene Aktien) |
| MCD | 1.627 | 2 | dto. | **7.606 → 11.424** | Prüfwert (Tag fehlt) | 705,8 → 707,5 | TSM |

Stufe 4 (annualisierte Quartalszinsen) kommt in den Fixtures nicht vor. Sie ist mit TDG ohne operatives Ergebnis synthetisch getestet (1.473 × 4/3 ≈ 1.964 Mio. $).

## Ursachen der Änderungen über 3 %

**TDG +46,6 % (F1, F4).** TDG meldet den Zinsaufwand nur als Quartalswerte. Vorher fehlte er im TTM ganz. Der FCFF war deshalb ein FCF nach Zinsen (Cashflow-Basis 1.730 Mio. $), der NOPAT im Endwert aber vor Zinsen. Gleichzeitig wurden die vollen Schulden von 33,9 Mrd. $ abgezogen. Die Lücke zwischen Cashflow und NOPAT erschien als Reinvestition von 52 % mit einer Rendite auf Neuinvestitionen von 4,8 %.
Jetzt gilt Stufe 3: operatives Ergebnis − Vorsteuergewinn = 4.811 − 2.764 = 2.047 Mio. $. Das entspricht 6,5 % auf die Ø-Finanzschulden und ist vereinbar mit den drei gemeldeten Quartalen (1.473 Mio. $). Der Wert ist als Schätzung gekennzeichnet und kostet 0,5 Konfidenz.
- Die Cashflow-Basis steigt um die Zinsen nach Steuern auf 3.102 Mio. $ (FCFF-Marge 16,7 % → 31,5 %).
- Die Reinvestition sinkt auf 9 %.
- Der Fremdkapitalzins fällt vom Ersatzwert ohne Zinsangabe (rf + 1,5 % = 6,6 %) auf 6,0 %, der WACC von 8,2 % auf 8,1 %.
- Eigenkapitalwert: +50,0 %.

Die Aktienbasis steigt um 2,3 % (54,6 → 55,9 Mio.): TSM-Zusatzaktien und 1,3 Mio. erdiente Optionen, die TDG nach der Zwei-Klassen-Methode in der unverwässerten Zahl führt. Ergebnis 735 → 1.077 $. Das Urteil ändert sich von „Teuer“ zu „Fair bewertet“ (Kurs 13 % über dem Basiswert). Die Konfidenz sinkt von hoch auf mittel: Abzüge für den geschätzten Zinsaufwand (0,5) und die genäherte Aktienbasis (0,25). Der Abzug für die Abweichung der Methoden entfällt, weil DCF (1.077) und Multiples (1.196) jetzt nah beieinander liegen. Die alte Erklärung in [vergleich-2026-12-endwert.md](vergleich-2026-12-endwert.md) („Reinvestition 52 %, wertvernichtendes Wachstum“) ist dort korrigiert.

**MCD +10,2 % (F2).** Vorher stammte der Vorsteuergewinn aus `IncomeLossFromContinuingOperationsBeforeIncomeTaxesForeign`, also nur dem Auslandsanteil (7.606 Mio. $). Die Steuerquote lag deshalb bei 31,9 %. Jetzt gilt der Prüfwert Gewinn inkl. Minderheiten + Steuern = 8.995 + 2.429 = 11.424 Mio. $; die Steuerquote liegt bei 21,3 %. Die NOPAT-Marge im Endwert steigt von 32,0 % auf 37,0 %. Der WACC steigt leicht (7,8 % → 7,9 %), weil das Tax Shield kleiner ist. Eigenkapitalwert +10,5 %, Aktienbasis +0,2 %. Ergebnis 173 → 191 $ (Orientierung des Audits: 191 $).

**DECK +7,7 % (F2).** Gleicher Fehler: Der Auslandsanteil von 242 Mio. $ ergab mit 314 Mio. $ Steuern eine Steuerquote über 100 %, begrenzt auf 35 %. Mit dem Prüfwert von 1.060 + 314 = 1.373 Mio. $ liegt die Steuerquote bei 22,8 %. Die NOPAT-Marge im Endwert steigt von 15,3 % auf 18,2 %. Ergebnis 154 → 166 $ (Orientierung des Audits: 166 $). Die Konfidenz fällt von hoch auf mittel. Grund ist nicht die Datenlage: Der höhere DCF-Wert weicht stärker von den Multiples ab (Abzug 0,5 für die Abweichung der Methoden).

**PLTR −10,6 % (F3, F4).**
- F3: Die Endwert-Gewinnmarge enthielt die Zinserträge auf Cash und Wertpapiere, die die Überleitung zusätzlich addiert. Ohne sie sinkt die Marge von 50,3 % auf 46,3 %; Eigenkapitalwert −4,4 % (Orientierung des Audits: −4,4 %).
- F4: Vorher galten die 2.409 Mio. ausstehenden Aktien laut Bilanz. Jetzt kommen 168 Mio. Zusatzaktien nach der Treasury-Stock-Methode hinzu (verwässerte − unverwässerte Durchschnittszahl), also +7,0 %. Optionen und RSUs sind in den Fixtures nicht einzeln gemeldet; die Näherung ist gekennzeichnet und kostet 0,25 Konfidenz.

Ergebnis 50 → 45 $. Die historischen Multiples sinken mit derselben Aktienbasis von 63 auf 59 $ (−6,5 %).

**F −13,5 % (F3, F4; Urteil weiter gesperrt).**
- F4: Die Deckblatt-Aktienzahl stammte vom 28.04.2011 (3.727 Mio.). Ford meldet sie seither nur je Aktiengattung, und die Company Facts enthalten sie nicht. Die alte Plausibilitätsprüfung gegen die verwässerte Zahl ließ den 15 Jahre alten Wert durch. Jetzt gilt eine Deckblattangabe, die mehr als 400 Tage vor dem Bilanzstichtag liegt, als veraltet. Es gilt die verwässerte Durchschnittszahl der jüngsten Periode (4.076 Mio.), gekennzeichnet. Das ergibt −8,6 %.
- F3: Die Überleitung addiert den at-equity-Buchwert. Das at-equity-Ergebnis fällt deshalb aus der Endwert-Gewinnmarge (10J-Median 2,4 % → 1,5 %), Eigenkapitalwert −5,4 %.

Ergebnis 32 → 28 $. Ford bleibt „Nicht belastbar bewertbar“ (Captive-Finanzierung). Der Reverse-DCF ist jetzt lösbar, weil der höhere Börsenwert der Aktienbasis knapp im Suchbereich liegt. Die eingepreisten Werte (−21,8 %, 72,9 %) gehen wegen der Sperre in kein Urteil ein.

**Kleinere Änderungen (unter 3 %).**
- Aktienbasis nach TSM: NVDA, KO, INTU, JPM, O, INTC, AAPL, MCD −0,2 bis −1,2 %.
- XOM −0,7 %: 23 Mio. erdiente, nicht ausgegebene Aktien (unverwässerte Durchschnittszahl über den ausstehenden Aktien). XOM meldet in den Company Facts weder eine verwässerte Aktienzahl noch die aktienbasierte Vergütung (SBC). Vorher zählten beide stillschweigend als 0. Jetzt ist die Verwässerung als unbekannt gekennzeichnet (Abzug 0,5, Vorbehalt), die Konfidenz fällt von hoch auf mittel. Der fehlende SBC-Abzug im Cashflow ist im Hinweis genannt.
- AAPL +1,1 %: Zinsaufwand nach Stufe 3, zuletzt gemeldeter Satz 3,4 % × Ø-Schulden = 3.042 Mio. $ statt fehlend. Der FCFF enthält die Zinsen nicht mehr als Abfluss. Konfidenzabzug 0,5, AAPL bleibt „mittel“ (Punkte 2,0 → 1,5).
- O: Zinsaufwand ebenfalls geschätzt (4,1 %), ohne Wirkung auf den FFO-Wert und ohne Abzug.
- INTU: Der gemeldete Vorsteuergewinn im TTM stammt aus einer anderen Periode als Gewinn und Steuern. Es gilt der Prüfwert (6.422 statt 6.017 Mio. $), mit Hinweis ohne Abzug.

## Geänderte Testerwartungen

| Test | vorher | nachher | Begründung |
|---|---|---|---|
| `engine.test.mjs`: TDG-Urteil | „Teuer“, Kurs > 50 % über dem Wert | „Fair bewertet“, Abstand 0–30 % | F1: Der Zinsaufwand fehlte. Die alte Erwartung beruhte auf dem Artefakt (FCF nach Zinsen bei vollem Schuldenabzug). |
| `engine.test.mjs`: MCD-Aktienzahl | 705,8 Mio. (Deckblatt) | Deckblatt 705,8 Mio., Aktienbasis 707,5 Mio. | F4: Zusatzaktien nach TSM (+1,7 Mio.) gehören zur Aktienbasis. |
| `engine.test.mjs`: Endwert-Marge KO/XOM/PLTR | TTM- bzw. Median-Marge | Marge ohne Zinserträge auf addiertes Cash und ohne at-equity-Ergebnis | F3: Die Überleitung addiert diese Bestände bereits. |

## Grenzen dieses Vergleichs

- Optionen, RSUs und der noch nicht gebuchte Vergütungsaufwand (UC) sind in keiner Fixture als XBRL-Tag enthalten. Der Detailmodus (Ansprüche zum inneren Wert, UC-Kürzung) ist deshalb nur synthetisch getestet. Bei allen Firmen gilt die gekennzeichnete TSM-Näherung. Die Tags lassen sich mit `node tools/make-fixture.mjs --add-tags` ergänzen; dafür ist ein `SEC_UA` mit Kontaktangabe nötig.
- Optionen gehen zum inneren Wert ein, ohne Zeitwert. Das ist eine Untergrenze des Anspruchs.
- INTU 2016: Der Prüfwert weicht um 12,6 % ab, weil das Ergebnis aufgegebener Geschäftsbereiche (rund 173 Mio. $) in der Fixture fehlt. Das Jahr liegt außerhalb der letzten drei Jahre, deshalb erscheint kein Hinweis. Die Ergänzung braucht ebenfalls `--add-tags`.
- Alle Zahlen sind Modellwerte zu einem Stichtag, ohne Point-in-Time-Backtest; über künftige Renditen sagen sie nichts. Die Konfidenz ist eine Heuristik, keine Trefferwahrscheinlichkeit.
