# Vorher/Nachher: Audit-Korrekturen 2A (Dezember 2026)

Dieser Bericht zeigt, wie die Korrekturen der Audit-Befunde F1, F1b, F2, F3, F4, T1 und T2 Werte und Urteile der 15 Testunternehmen ändern. Damit nur die Methodik den Unterschied macht, nutzen beide Läufe dasselbe:

- **Fixtures:** `tests/fixtures/*.json`, ergänzt um die Tags, die der Engine fehlten (`node tools/make-fixture.mjs --add-tags --from <ordner>`, siehe unten). Übernommen wurden nur Einträge, die bis zum Abrufdatum der Fixtures (06.12.2026) eingereicht waren. Stichtage, Kurse, Einreichungen und vorhandene Fakten sind unverändert. Der Vorher-Lauf ergibt auf den alten und den ergänzten Fixtures byte-gleiche Rohwerte; der Stand `f05f7af` liest die neuen Tags nicht.
- **Kurse:** Schlusskurse vom 4.12.2026 aus den Fixtures
- **Risikofreier Zins:** 5,07 % (`tests/fixtures/DGS10.csv`), Damodaran-Snapshot wie in `public/index.html`

Es unterscheidet sich nur `public/index.html`:

| Stand | Commit | Inhalt |
|---|---|---|
| vorher | `f05f7af` | Stand des Abschlussaudits |
| 2A, erster Stand | `d7267bc`, `d4b319e` | Zinsaufwand nach Quellenreihenfolge (F1, F1b, T2), Vorsteuergewinn mit Prüfwert (F2, T2), Endwert-Marge ohne Erträge addierter Bestände (F3), Aktienbasis mit aktienbasierten Ansprüchen (F4), SEC-Begrenzung (T1) |
| nachher | dieser Commit | wie oben, zusätzlich an den vollständigen Company Facts geprüft: gemeldeter Nettozinsaufwand (TDG), Ersatz-Tags und gemeinsamer Stichtag der Anhangangaben zur Vergütung, Zusatzaktien aus Termingeschäften und Optionsscheinen, Zusatzaktien-Tags auch nur aus Quartalen |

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
| TDG | 1.216,82 | 272–735–1.131 | 515–1.075–1.550 | **+46,3 %** | Teuer → **Fair bewertet** | hoch → hoch |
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
| MCD | 284,64 | 116–173–217 | 129–191–238 | **+10,0 %** | Widersprüchlich | mittel → mittel |

| Ticker | Hist. Multiples (Basis) vorher → nachher | eingepreist vorher → nachher | impl. Kapitalkosten vorher → nachher | Endwert-Anteil vorher → nachher |
|---|---|---|---|---|
| NVDA | 286 → 285 | 12,1 % → 12,1 % | 9,8 % → 9,8 % | 56 % → 56 % |
| KO | 83 → 83 | 12,3 % → 12,3 % | 4,3 % → 4,3 % | 61 % → 61 % |
| TDG | 1.215 → 1.196 | 13,4 % → 10,7 % | 6,7 % → 7,7 % | 70 % → 56 % |
| INTU | 903 → 900 | 2,1 % → 2,0 % | 15,5 % → 15,5 % | 39 % → 40 % |
| DECK | 119 → 118 | −0,5 % → −1,3 % | 17,3 % → 17,9 % | 48 % → 52 % |
| F | 4 → 4 | nicht lösbar → −21,8 % | nicht lösbar → 72,9 % | 21 % → 15 % |
| JPM | 264 → 263 | ROE 15,2 % → ROE 15,3 % | 8,8 % → 8,8 % | – |
| O | 72 → 72 | 2,2 % → 2,2 % | – | – |
| INTC | 29 → 29 | 17,1 % → 17,3 % | 3,5 % → 3,5 % | 47 % → 47 % |
| PLTR | 63 → **59** | 32,9 % → 34,7 % | 3,1 % → 2,8 % | 60 % → 58 % |
| AAPL | 235 → 234 | 18,9 % → 18,8 % | 3,6 % → 3,7 % | 47 % → 46 % |
| XOM | 80 → 79 | 9,9 % → 10,0 % | 4,6 % → 4,6 % | 55 % → 55 % |
| MCD | 327 → 326 | 9,6 % → 8,6 % | 5,4 % → 5,9 % | 54 % → 57 % |

„Eingepreist“ ist die 10-Jahres-CAGR des Reverse-DCF (Umsatz bzw. Cashflow), bei Banken die eingepreiste dauerhafte Eigenkapitalrendite. Reverse-DCF, Reverse-WACC und Banken-Rückrechnung nutzen dieselbe Aktienbasis, dieselben Ansprüche und dasselbe Modell wie die Vorwärtsrechnung. Die Rundreise trifft den Kurs bei allen DCF-Firmen und bei JPM auf 0,1 %: in `tests/audit-regression.test.mjs` und in der Browserprüfung (Abweichung jeweils unter 0,0001 %).

## Datenquellen je Firma (TTM)

| Ticker | Zinsaufwand (Mio. $) | Stufe | Zinsquelle | Vorsteuergewinn vorher → nachher (Mio. $) | Status | Aktienbasis vorher → nachher (Mio.) | Basis-Art |
|---|---|---|---|---|---|---|---|
| NVDA | 464 | 2 | gemeldet, TTM aus Jahres- und Quartals-/YTD-Werten | 229.743 | gemeldet | 24.100,0 → 24.195,0 | TSM |
| KO | 1.529 | 2 | dto. | 17.881 | gemeldet | 4.301,9 → 4.312,9 | TSM |
| HLNE | – | – | nicht gemeldet | 578 | gemeldet | – | keine Aktienzahl |
| TDG | – → **2.008** | **2 (netto)** | gemeldet als Nettozinsaufwand (`InterestIncomeExpenseNet`, Zinserträge darin verrechnet) | 2.764 | gemeldet | 54,6 → 55,9 | TSM (+1,3 Mio. erdiente, nicht ausgegebene Aktien) |
| BRK-B | 5.293 | 2 | dto. (zusammengesetzt) | 95.984 | gemeldet | – | keine Aktienzahl (Deckblatt veraltet, 2011) |
| INTU | 270 | 2 | dto. | 6.017 → 6.422 | Prüfwert (Periode) | 264,0 → 265,0 | TSM |
| DECK | 5 | 2 | dto. | **242 → 1.373** | Prüfwert (Tag fehlt) | 133,5 → 133,7 | TSM |
| F | 1.440 | 2 | dto. | −11.785 | gemeldet | **3.727,3 → 4.076,0** | verwässerte Zahl (Deckblatt veraltet, 2011) |
| JPM | – | – | nicht gemeldet (Bank: KBV-Modell, der Zinsaufwand geht nicht in die Bewertung ein; `InterestIncomeExpenseNet` ist hier der Zinsüberschuss) | 85.289 | gemeldet | 2.655,6 → 2.680,4 | TSM |
| O | – → 1.135 | 3 | geschätzt: zuletzt gemeldeter Zinssatz 4,1 % (GJ 2023) × Ø-Finanzschulden | 1.523 | gemeldet | 951,0 → 952,9 | TSM (davon 1,2 Mio. aus Termingeschäften) |
| INTC | 1.191 | 2 | dto. | −10.445 | gemeldet | 5.315,0 → 5.378,0 | TSM |
| PLTR | – | – | nicht gemeldet (keine Finanzschulden in der Bewertung, daher keine Lücke nach T2) | 3.739 | gemeldet | **2.409,2 → 2.577,4** | TSM (+168 Mio.) |
| AAPL | – → 3.042 | 3 | geschätzt: zuletzt gemeldeter Zinssatz 3,4 % (GJ 2023) × Ø-Finanzschulden | 159.237 | gemeldet | 14.532,2 → 14.590,6 | TSM |
| XOM | 693 | 2 | dto. | 36.635 | gemeldet | 4.144,9 → 4.167,9 | nur unverwässert gemeldet, SBC nicht gemeldet (+23 Mio. erdiente, nicht ausgegebene Aktien) |
| MCD | 1.627 | 2 | dto. | **7.606 → 11.424** | Prüfwert (Tag fehlt) | 705,8 → 705,8 | **Detailmodus:** Optionen und RSUs als Anspruch (652 Mio. $) |

Stufe 4 (annualisierte Quartalszinsen) kommt in den Fixtures nicht vor. Sie ist mit TDG ohne Zinsergebnis und ohne operatives Ergebnis synthetisch getestet (1.473 × 4/3 ≈ 1.964 Mio. $).

## Ergänzte Tags in den Fixtures

`node tools/make-fixture.mjs --add-tags --from <ordner>` hat aus den vollständigen Company Facts (Einreichungen bis 06.12.2026) nur Tags übernommen, die die Engine liest und die der Fixture fehlten:

| Gruppe | Tags | Fixtures |
|---|---|---|
| Anhang zur aktienbasierten Vergütung (F4) | Optionen (Anzahl, Ø-Ausübungspreis, ausübbar), nicht erdiente RSUs/PSUs, UC, Ersatz-Tags `…OptionsVestedAndExpectedToVestExercisable…` und `…NonOptionEquityInstrumentsOutstandingNumber` | AAPL, DECK, F, HLNE, INTC, INTU, JPM, KO, MCD, NVDA, O, PLTR, TDG |
| Zusatzaktien (F4) | `IncrementalCommonSharesAttributableTo…` (Vergütung, Wandelanleihen, Termingeschäfte, Optionsscheine) | AAPL, DECK, F, INTC, INTU, MCD, NVDA, O, PLTR |
| Aufgegebene Geschäftsbereiche (T2) | `IncomeLossFromDiscontinuedOperationsNetOfTax…` | F, INTU, KO, MCD, O, TDG |
| Zinsergebnis (F1) | `InterestIncomeExpenseNet` | JPM, TDG |

BRK-B und XOM melden keinen dieser Tags. Die Ergänzung allein ändert keinen Wert des Vorher-Stands.

## Ursachen der Änderungen über 3 %

**TDG +46,3 % (F1, F4).** Vorher fehlte der Zinsaufwand im TTM ganz. TDG meldet die GuV-Zeile „Interest expense – net“ im 10-K nur als Zinsergebnis (`InterestIncomeExpenseNet`, −2.008 Mio. $ im GJ bis 30.09.2026). Das ist dieselbe Zeile wie die Quartalswerte im 10-Q (`InterestExpenseNonoperating`: 475 + 484 + 514 Mio. $; Q4 = 535). Der alte Stand las keinen der beiden Tags im TTM. Der FCFF war deshalb ein FCF nach Zinsen, der NOPAT im Endwert aber vor Zinsen. Gleichzeitig wurden die vollen Schulden von 33,9 Mrd. $ abgezogen. Die Lücke zwischen Cashflow und NOPAT erschien als Reinvestition von 52 % mit einer Rendite auf Neuinvestitionen von 4,8 %.
Jetzt gilt Stufe 2 netto: gemeldeter Nettozinsaufwand 2.008 Mio. $ (6,4 % auf die Ø-Finanzschulden), vereinbar mit den drei Quartalen. Zinserträge meldet TDG nicht gesondert. Sie sind im Nettowert verrechnet und fallen mit dem Zurückaddieren der Zinsen aus dem FCFF heraus. Der Wert ist eine Untergrenze des Brutto-Zinsaufwands und als „netto“ gekennzeichnet; er kostet keine Konfidenz, weil er gemeldet ist.
- FCFF TTM: 1.767 → 3.298 Mio. $ (Marge 16,7 % → 31,2 %).
- Die Reinvestition sinkt auf 10 %.
- Der Fremdkapitalzins (Zinsaufwand ÷ Finanzschulden am Stichtag, 33,9 Mrd. $) fällt vom Ersatzwert ohne Zinsangabe (rf + 1,5 % = 6,6 %) auf 5,9 %, der WACC von 8,2 % auf 8,05 %.
- Eigenkapitalwert: 40.120 → 60.055 Mio. $ (+49,7 %).

Die Aktienbasis steigt um 2,3 % (54,6 → 55,9 Mio.): 1,3 Mio. erdiente Optionen, die TDG nach der Zwei-Klassen-Methode in der unverwässerten Zahl führt. TDG meldet Anzahl und Ausübungspreis der Optionen nicht als XBRL-Tag (nur einen Ø-Ausübungspreis von 2013). Die Näherung ist deshalb wesentlich und kostet 0,25 Konfidenz. Ergebnis 735 → 1.075 $. Das Urteil ändert sich von „Teuer“ zu „Fair bewertet“ (Kurs 13 % über dem Basiswert). Die Konfidenz bleibt hoch (3 − 0,25). Der Abzug für die Abweichung der Methoden entfällt, weil DCF (1.075) und Multiples (1.196) jetzt nah beieinander liegen. Ohne das Zinsergebnis gälte Stufe 3 (operatives Ergebnis − Vorsteuergewinn = 2.047 Mio. $, Konfidenz mittel); das ist als Test abgesichert. Die alte Erklärung in [vergleich-2026-12-endwert.md](vergleich-2026-12-endwert.md) („Reinvestition 52 %, wertvernichtendes Wachstum“) ist dort korrigiert.

**MCD +10,0 % (F2, F4).**
- F2: Vorher stammte der Vorsteuergewinn aus `IncomeLossFromContinuingOperationsBeforeIncomeTaxesForeign`, also nur dem Auslandsanteil (7.606 Mio. $). Die Steuerquote lag deshalb bei 31,9 %. Jetzt gilt der Prüfwert Gewinn inkl. Minderheiten + Steuern = 8.995 + 2.429 = 11.424 Mio. $; die Steuerquote liegt bei 21,3 %. Die NOPAT-Marge im Endwert steigt von 32,0 % auf 37,0 %. Der WACC steigt leicht (7,8 % → 7,9 %), weil das Tax Shield kleiner ist. Eigenkapitalwert 122.289 → 135.110 Mio. $ (+10,5 %).
- F4: MCD meldet als einzige Firma alle Anhangangaben zum selben Stichtag (31.12.2025). Deshalb gilt der Detailmodus:
  - 6,3 Mio. ausübbare Optionen zu Ø 203,92 $: innerer Wert 509 Mio. $.
  - 2,5 Mio. nicht ausübbare Optionen zu Ø 289,35 $ (aus 8,8 Mio. zu Ø 228,19 $ abgeleitet): über dem Kurs, also 0.
  - 1,2 Mio. nicht erdiente RSUs: 342 Mio. $, gekürzt um den UC von 198 Mio. $.
  - Anspruch zusammen 652 Mio. $ (0,92 $ je Aktie). Die Aktienzahl bleibt die Deckblattzahl (705,8 Mio.), ohne die 1,7 Mio. TSM-Zusatzaktien des ersten 2A-Stands. Wirkung gegenüber der Näherung: −0,25 %.

Ergebnis 173 → 191 $ (Orientierung des Audits: 191 $).

**DECK +7,7 % (F2).** Gleicher Fehler: Der Auslandsanteil von 242 Mio. $ ergab mit 314 Mio. $ Steuern eine Steuerquote über 100 %, begrenzt auf 35 %. Mit dem Prüfwert von 1.060 + 314 = 1.373 Mio. $ liegt die Steuerquote bei 22,8 %. Die NOPAT-Marge im Endwert steigt von 15,3 % auf 18,2 %. Ergebnis 154 → 166 $ (Orientierung des Audits: 166 $). Die Konfidenz fällt von hoch auf mittel. Grund ist nicht die Datenlage: Der höhere DCF-Wert weicht stärker von den Multiples ab (Abzug 0,5 für die Abweichung der Methoden).

**PLTR −10,6 % (F3, F4).**
- F3: Die Endwert-Gewinnmarge enthielt die Zinserträge auf Cash und Wertpapiere, die die Überleitung zusätzlich addiert. Ohne sie sinkt die Marge von 50,3 % auf 46,3 %; Eigenkapitalwert −4,4 % (Orientierung des Audits: −4,4 %).
- F4: Vorher galten die 2.409 Mio. ausstehenden Aktien laut Bilanz. Jetzt kommen 168 Mio. Zusatzaktien nach der Treasury-Stock-Methode hinzu (gemeldeter Zuwachs aus Vergütung), also +7,0 %. PLTR meldet Optionen (152,2 Mio. zu Ø 9,98 $, davon 72,6 Mio. ausübbar) und den UC (406 Mio. $), aber keine Anzahl nicht erdienter RSUs. Deshalb bleibt es bei der gekennzeichneten Näherung (Abzug 0,25).

Ergebnis 50 → 45 $. Die historischen Multiples sinken mit derselben Aktienbasis von 63 auf 59 $ (−6,5 %).

**F −13,5 % (F3, F4; Urteil weiter gesperrt).**
- F4: Die Deckblatt-Aktienzahl stammte vom 28.04.2011 (3.727 Mio.). Ford meldet sie seither nur je Aktiengattung, und die Company Facts enthalten sie nicht. Die alte Plausibilitätsprüfung gegen die verwässerte Zahl ließ den 15 Jahre alten Wert durch. Jetzt gilt eine Deckblattangabe, die mehr als 400 Tage vor dem Bilanzstichtag liegt, als veraltet. Es gilt die verwässerte Durchschnittszahl der jüngsten Periode (4.076 Mio.), gekennzeichnet. Das ergibt −8,6 %.
- F3: Die Überleitung addiert den at-equity-Buchwert. Das at-equity-Ergebnis fällt deshalb aus der Endwert-Gewinnmarge (10J-Median 2,4 % → 1,5 %), Eigenkapitalwert −5,4 %.

Ergebnis 32 → 28 $. Ford bleibt „Nicht belastbar bewertbar“ (Captive-Finanzierung). Der Reverse-DCF ist jetzt lösbar, weil der höhere Börsenwert der Aktienbasis knapp im Suchbereich liegt. Die eingepreisten Werte (−21,8 %, 72,9 %) gehen wegen der Sperre in kein Urteil ein.

**Kleinere Änderungen (unter 3 %).**
- Aktienbasis nach TSM: NVDA, KO, INTU, JPM, O, INTC, AAPL −0,2 bis −1,2 %.
- O −0,2 %: Die Aktienbasis enthält neben 0,7 Mio. Zusatzaktien aus Vergütung 1,2 Mio. aus Termingeschäften über eigene Aktien (Forward-Verkäufe). Diese sind keine Vergütung und kein Bilanzanspruch und gehören deshalb in jedem Modus zur Aktienzahl.
- XOM −0,7 %: 23 Mio. erdiente, nicht ausgegebene Aktien (unverwässerte Durchschnittszahl über den ausstehenden Aktien). XOM meldet in den Company Facts weder eine verwässerte Aktienzahl noch die aktienbasierte Vergütung (SBC). Vorher zählten beide stillschweigend als 0. Jetzt ist die Verwässerung als unbekannt gekennzeichnet (Abzug 0,5, Vorbehalt), die Konfidenz fällt von hoch auf mittel. Der fehlende SBC-Abzug im Cashflow ist im Hinweis genannt.
- AAPL +1,1 %: Zinsaufwand nach Stufe 3, zuletzt gemeldeter Satz 3,4 % × Ø-Schulden = 3.042 Mio. $ statt fehlend. Der FCFF enthält die Zinsen nicht mehr als Abfluss. Konfidenzabzug 0,5, AAPL bleibt „mittel“ (Punkte 2,0 → 1,5).
- O: Zinsaufwand ebenfalls geschätzt (4,1 %), ohne Wirkung auf den FFO-Wert und ohne Abzug.
- INTU: Der gemeldete Vorsteuergewinn im TTM stammt aus einer anderen Periode als Gewinn und Steuern. Es gilt der Prüfwert (6.422 statt 6.017 Mio. $), mit Hinweis ohne Abzug.

## Prüfung an den vollständigen Company Facts

### F4: Aktienbasis an echten Daten

Detailmodus nur, wenn Optionen (Anzahl, Ø-Ausübungspreis, davon ausübbar), nicht erdiente RSUs/PSUs und UC zum selben Stichtag gemeldet sind, höchstens 380 Tage vor dem Bilanzstichtag. Das trifft nur auf MCD zu. Bei allen anderen gilt die gekennzeichnete Näherung; die fehlenden Bausteine nennen Hinweis und Instrumententabelle.

| Ticker | Modus | Zusatzaktien | fehlt in den Company Facts | gemeldet (Stichtag) |
|---|---|---|---|---|
| NVDA | TSM | 0,4 % | Optionen (Anzahl zuletzt 2018, Preis zuletzt 2023) | RSUs/PSUs 189 Mio. (Ersatz-Tag), UC 14,8 Mrd. $ (25.01.2026) |
| KO | TSM | 0,3 % | RSUs/PSUs | Optionen 27 Mio. zu Ø 55,74 $, davon 20 Mio. ausübbar; UC 236 Mio. $ (31.12.2025) |
| TDG | TSM | 2,3 % (erdiente Optionen) | Optionen (nur Ø-Preis von 2013), RSUs (zuletzt 2020: 0) | UC 265 Mio. $ (30.09.2026) |
| INTU | TSM | 0,4 % | UC | Optionen 1,13 Mio., davon 0,73 Mio. ausübbar; RSUs 12,1 Mio. (31.10.2026) |
| DECK | TSM | 0,2 % | RSUs/PSUs | keine Optionen; UC 51,7 Mio. $ (31.03.2026) |
| F | verwässerte Zahl | – | Ø-Ausübungspreis, ausübbare Optionen, RSUs, UC | Optionen 4,2 Mio. (31.12.2025) |
| JPM | TSM | 0,9 % | Optionen, RSUs | UC 1,0 Mrd. $ (31.12.2025) |
| O | TSM | 0,2 % (davon 0,1 % Termingeschäfte) | Optionen, RSUs, UC | – |
| INTC | TSM | 1,2 % | Optionen (zuletzt 2016), RSUs (zuletzt 2015), UC | – |
| PLTR | TSM | 7,0 % | RSUs/PSUs | Optionen 152,2 Mio. zu Ø 9,98 $, davon 72,6 Mio. ausübbar (Ersatz-Tag); UC 406 Mio. $ (31.12.2025) |
| AAPL | TSM | 0,4 % | Optionen (zuletzt 2016), RSUs (zuletzt 2014), UC (zuletzt 2023) | – |
| XOM | nur unverwässert | 0,6 % (erdiente) | verwässerte Zahl, SBC, alle Anhangangaben | – |
| MCD | **Detailmodus** | – | – | Optionen 8,8 Mio. zu Ø 228,19 $, davon 6,3 Mio. zu Ø 203,92 $ ausübbar; RSUs 1,2 Mio.; UC 198 Mio. $ (31.12.2025) |

HLNE und BRK-B haben keine verwendbare Aktienzahl („Nicht bewertbar“).

Geprüft und mit allgemeinen Regeln korrigiert (je mit Test):

- **Ersatz-Tags.** NVDA meldet nicht erdiente RSUs/PSUs nur als `…NonOptionEquityInstrumentsOutstandingNumber`. PLTR meldet ausübbare Optionen nur als `…OptionsVestedAndExpectedToVestExercisable…` (ASC 718-10-50-2(e)(2): „davon derzeit ausübbar“). Beide gelten jetzt als Ersatz, nachrangig zum Standard-Tag. Am Modus ändern sie nichts (NVDA fehlen Optionen, PLTR fehlen RSUs). Sie machen aber die Liste der fehlenden Angaben genau.
- **Gemeinsamer Stichtag.** Vorher galt je Angabe der jüngste Wert. NVDA meldet den UC quartalsweise, die Anzahlen nur im 10-K; so hätten die Angaben nie einen gemeinsamen Stichtag gehabt. Jetzt gilt das jüngste Datum, zu dem alle gemeldeten Angaben vorliegen. Bei NVDA ist das der 25.01.2026: UC 14,8 Mrd. $ statt 19,4 Mrd. $ zum 26.07.2026.
- **Termingeschäfte und Optionsscheine.** Wer den Zuwachs aus Vergütung gesondert meldet, dessen übrige Zusatzaktien fielen bisher heraus. O verlor so 1,2 Mio. Aktien aus Forward-Verkäufen. Sie zählen jetzt in jedem Modus, auch im Detailmodus, weil die Anhangangaben sie nicht erfassen.
- **Zusatzaktien nur aus Quartalen.** Zusatzaktien-Tags, die nur in 10-Q-Quartalen vorkommen, wurden übersehen, weil die Zeitreihen nur Tags mit Jahreswerten führen. Sie werden jetzt aus allen Einträgen gelesen. Ohne Wirkung auf die 15 Fixtures; gefunden mit dem neuen Test für Wandelanleihen.
- **Wandelanleihen.** Keine Fixture meldet aktuell Zusatzaktien aus Wandlung (INTC und NVDA zuletzt 2020/2021 mit 0). Die Regel (aus der Differenz herausrechnen, die Anleihe ist Schuld) ist synthetisch getestet.
- **Verwässerung und SBC-Doppelzählung.** Bei MCD stecken die 1,7 Mio. TSM-Zusatzaktien nicht zusätzlich in der Aktienzahl. Der UC kürzt nur den Anspruch nicht erdienter Instrumente: Er wird künftig als SBC gebucht und steckt im SBC-Abzug des Cashflows. Ausübbare Optionen werden nicht gekürzt. In der Näherung ist der UC nach ASC 260 Teil der fiktiven Ausübungserlöse, also dieselbe Zuordnung.

### F1/F1b: Zinsaufwand von TDG und AAPL

- **TDG:** Das Zinsergebnis `InterestIncomeExpenseNet` liegt für alle Jahre und das TTM vor (Nettoaufwand). Neue Regel „Stufe 2 netto“ (README): nur bei Nettoaufwand, nur ohne Brutto-Zinsaufwand der Periode, nur ohne gesondert gemeldete Zinserträge, plausibel wie Stufe 3. Der Brutto-Zinsaufwand hat weiter Vorrang. Positive Werte (Zinsüberschuss von Banken, JPM) werden nicht verwendet. Zinserträge sind im Nettowert verrechnet; die Zinsertrags-Bereinigung der Überleitung entfällt dann („im Cashflow“), damit nichts doppelt gezählt wird.
- **AAPL:** Seit GJ 2023 meldet Apple unter keinem Tag Zinsdaten: `InterestExpense`, `InterestPaidNet` und `InterestCostsIncurred` enden am 30.09.2023, ein Zinsergebnis gibt es nicht. Die Schätzung nach Stufe 3 (zuletzt gemeldeter Satz) bleibt; keine Regel kann sie ersetzen.

### T2: INTU 2016

Der Prüfwert wich um 12,6 % ab, weil das Ergebnis aufgegebener Geschäftsbereiche in der Fixture fehlte. Mit dem ergänzten Tag (`IncomeLossFromDiscontinuedOperationsNetOfTax`, 173 Mio. $) stimmen gemeldeter Wert und Prüfwert überein (Abweichung 0,0 %). Eine Regeländerung war nicht nötig. In keinem Jahr einer Fixture weicht der Vorsteuergewinn noch über 10 % vom Prüfwert ab (Test).

## Geänderte Testerwartungen

| Test | vorher | nachher | Begründung |
|---|---|---|---|
| `engine.test.mjs`: TDG-Urteil | „Teuer“, Kurs > 50 % über dem Wert | „Fair bewertet“, Abstand 0–30 % | F1: Der Zinsaufwand fehlte. Die alte Erwartung beruhte auf dem Artefakt (FCF nach Zinsen bei vollem Schuldenabzug). |
| `engine.test.mjs`: MCD-Aktienzahl | 705,8 Mio. (Deckblatt) | Aktienbasis 705,8 Mio. im Detailmodus, Anspruch 0,5–0,8 Mrd. $ | F4: MCD meldet alle Anhangangaben; Optionen und RSUs gehen als Anspruch ein, nicht als TSM-Zusatzaktien (erster 2A-Stand: 707,5 Mio.). |
| `engine.test.mjs`: Überleitungssumme | Summe der Zeilen ÷ Aktien = DCF-Wert | (Summe − Anspruch aus Optionen/RSUs) ÷ Aktien = DCF-Wert | F4: Der Anspruch steht als eigene Zeile nach dem Eigenkapitalwert. Der Test nahm an, dass er in keiner Fixture vorkommt. |
| `engine.test.mjs`: Endwert-Marge KO/XOM/PLTR | TTM- bzw. Median-Marge | Marge ohne Zinserträge auf addiertes Cash und ohne at-equity-Ergebnis | F3: Die Überleitung addiert diese Bestände bereits. |
| `audit-regression.test.mjs`: TDG-Zinsaufwand | Stufe 3 (geschätzt, 2.047 Mio. $), Konfidenz nicht „hoch“ | Stufe 2 netto (gemeldet, 2.008 Mio. $), ohne Abzug; ohne Zinsergebnis weiter Stufe 3 mit Abzug | F1: Die vollständigen Company Facts enthalten den gemeldeten Nettozinsaufwand. Die Schätzung ist nur noch der Rückfall. |
| `audit-regression.test.mjs`: Zinsstufen 2–4 und T2 an TDG | TDG-Fixture | TDG-Fixture ohne Zinsergebnis | Mit dem Zinsergebnis gilt Stufe 2 netto; die Tests der unteren Stufen brauchen dessen Fehlen. |
| `audit-regression.test.mjs`: KO ohne UC | UC nicht synthetisch gesetzt | UC entfernt (auch der echte Wert) | Die KO-Fixture enthält jetzt den echten UC; „fehlt“ heißt im Test jetzt „entfernt“. |

## Verbleibende Datenlücken

- **Anhangangaben zur Vergütung:** Bei 12 der 13 Firmen mit Aktienzahl fehlt mindestens eine Angabe als Standard-Tag ohne Dimension (Tabelle oben). Meist sind sie nur nach Instrumentenart aufgeschlüsselt getaggt, und solche Fakten liefern die Company Facts nicht. Es gilt die gekennzeichnete TSM-Näherung. Wesentlich (≥ 2 %, Konfidenzabzug) ist sie bei TDG und PLTR.
- **Veraltete Anhangangaben:** Auch im Detailmodus gelten Anzahlen zum letzten 10-K (MCD: 31.12.2025, neun Monate vor dem Bilanzstichtag). Seither ausgeübte Optionen stecken dann in der Aktienzahl und im Anspruch. Bei MCD liegt das in der Größenordnung von 0,1 % des Werts (2025 wurden 1,7 Mio. Optionen ausgeübt).
- **Optionen zum inneren Wert:** ohne Zeitwert, eine Untergrenze des Anspruchs.
- **Zinsaufwand geschätzt:** AAPL (seit GJ 2023 keine Zinsdaten) und O (Stufe 3, ohne Wirkung auf den FFO-Wert). TDG: Nettozinsaufwand als Untergrenze des Brutto-Zinsaufwands.
- **XOM:** In den Company Facts der alten CIK fehlen eine verwässerte Aktienzahl und die SBC (Abzug 0,5, Vorbehalt). Der Datenstand endet im 1. Quartal 2026 (Holding-Umgründung, neue CIK mit kurzer Historie).
- **F:** Deckblatt-Aktienzahl nur je Aktiengattung, daher verwässerte Durchschnittszahl (Abzug 0,25). Das Urteil bleibt wegen der Captive-Finanzierung gesperrt.
- **HLNE, BRK-B:** keine verwendbare Aktienzahl in den Company Facts („Nicht bewertbar“).
- **INTU TTM:** Der Vorsteuergewinn ist nur bis zum Geschäftsjahresende gemeldet; es gilt der Prüfwert (Hinweis ohne Abzug).
- Alle Zahlen sind Modellwerte zu einem Stichtag, ohne Point-in-Time-Backtest; über künftige Renditen sagen sie nichts. Die Konfidenz ist eine Heuristik, keine Trefferwahrscheinlichkeit.
