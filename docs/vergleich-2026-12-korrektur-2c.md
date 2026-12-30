# Vorher/Nachher: Audit 2C – Sektormodelle, Multiples, Konfidenz, Kapitalkosten (Dezember 2026)

Der Bericht zeigt die Wirkung der Audit-Befunde M3, M4, M5, M7, M9, M9b und M10 sowie der Nachkorrekturen zu 2B auf die 15 Testunternehmen. Alle Läufe nutzen dieselben Fixtures (unverändert), Kurse vom 4.12.2026, einen risikofreien Zins von 5,07 % und dieselben Betas und dieselbe ERP. Neu im Damodaran-Snapshot ist nur der Leasinganteil der Branchen (`leaseeffect.xls`, Stand 05.01.2026).

| Stand | Commit |
|---|---|
| Audit | `f05f7af` |
| 2B | `b475426` |
| 2C | dieser Commit |

```bash
git show f05f7af:public/index.html > /tmp/f05.html
git show b475426:public/index.html > /tmp/2b.html
node tools/report.mjs --html /tmp/f05.html
node tools/report.mjs --html /tmp/2b.html
node tools/report.mjs --implied --capital --confidence --sector
```

Rohwerte: [f05f7af](vergleich-2026-12-korrektur-2c-f05f7af.json), [2B](vergleich-2026-12-korrektur-2c-vorher.json), [2C](vergleich-2026-12-korrektur-2c-nachher.json).

## Innerer Wert je Aktie (US-Dollar), Urteil, Konfidenz

| Ticker | Typ | Kurs | f05f7af | 2B (b475426) | 2C | Basis 2C ggü. 2B | ggü. f05f7af | Kurs zum Basiswert |
|---|---|---:|---|---|---|---:|---:|---:|
| NVDA | Zyklisches Wachstum | 138,81 | 86–139–186 · Fair bewertet · mittel | 80–131–177 · Fair bewertet · mittel | 80–131–177 · Fair bewertet · mittel | −0,1 % | −5,7 % | +6 % |
| KO | Qualität / Compounder | 95,72 | 36–50–61 · Deutlich teuer · mittel | 32–45–55 · Deutlich teuer · mittel | 32–45–55 · Deutlich teuer · mittel | +0,5 % | −9,3 % | +111 % |
| HLNE | Wachstum (Growth) | 87,52 | – · Nicht bewertbar · niedrig | – · Nicht bewertbar · niedrig | – · Nicht bewertbar · niedrig | – | – | – |
| TDG | Wachstum (Growth) | 1216,82 | 272–735–1131 · Teuer · hoch | 458–992–1446 · Fair bewertet · hoch | 457–990–1443 · Fair bewertet · mittel | −0,2 % | +34,7 % | +23 % |
| BRK-B | Finanzwert | 581,95 | – · Nicht bewertbar · niedrig | – · Nicht bewertbar · niedrig | – · Nicht bewertbar · niedrig | – | – | – |
| INTU | Wachstum (Growth) | 276,65 | 323–472–594 · Günstig · mittel | 279–395–489 · Günstig · mittel | 278–393–487 · Günstig · mittel | −0,4 % | −16,7 % | −30 % |
| DECK | Wachstum (Growth) | 80,31 | 109–154–190 · Deutlich günstig · hoch | 107–151–188 · Deutlich günstig · hoch | 109–153–190 · Deutlich günstig · mittel | +1,1 % | −0,4 % | −48 % |
| F | Zykliker | 11,98 | 26–32–36 · Nicht belastbar bewertbar · niedrig | 20–24–27 · Nicht belastbar bewertbar · niedrig | 20–24–27 · Nicht belastbar bewertbar · niedrig | 0,0 % | −24,8 % | – |
| JPM | Finanzwert | 317,85 | 298–364–430 · Fair bewertet · hoch | 295–361–426 · Fair bewertet · hoch | 177–279–380 · Fair bewertet · mittel | −22,7 % | −23,5 % | +14 % |
| O | REIT (Immobilien) | 60,25 | 72–94–132 · Deutlich günstig · hoch | 72–93–132 · Deutlich günstig · hoch | 54–72–86 · Fair bewertet · mittel | −23,3 % | −23,4 % | −16 % |
| INTC | Zykliker | 58,51 | 11–15–18 · Deutlich teuer · hoch | 10–14–18 · Deutlich teuer · hoch | 10–14–18 · Deutlich teuer · mittel | +0,3 % | −3,2 % | +307 % |
| PLTR | Wachstum (Growth) | 177,92 | 30–50–69 · Deutlich teuer · niedrig | 15–23–30 · Deutlich teuer · niedrig | 15–23–30 · Deutlich teuer · mittel | 0,0 % | −54,4 % | +684 % |
| AAPL | Qualität / Compounder | 345,87 | 84–111–131 · Deutlich teuer · mittel | 80–104–123 · Deutlich teuer · mittel | 80–104–123 · Deutlich teuer · niedrig | −0,1 % | −6,0 % | +232 % |
| XOM | Zykliker | 162,30 | 60–85–104 · Deutlich teuer · hoch | 61–85–104 · Deutlich teuer · mittel | 60–85–104 · Deutlich teuer · niedrig | −0,5 % | −0,2 % | +91 % |
| MCD | Qualität / Compounder | 284,64 | 116–173–217 · Widersprüchlich · mittel | 120–178–223 · Widersprüchlich · mittel | 115–172–217 · Widersprüchlich · niedrig | −3,2 % | −0,5 % | +65 % |

## Urteilswechsel gegenüber 2B

Es wechselt **ein** Urteil:

- **O: Deutlich günstig → Fair bewertet** (M3). Vorher wuchs die Dividende im Modell ewig mit dem gekürzten FFO-Wachstum, im optimistischen Fall deutlich über 2,5 %. Jetzt läuft das Wachstum von 4,9 % in 10 Jahren auf 2,5 % aus. Der Basiswert sinkt von 93,5 auf 71,7 $, die Spanne von 72–132 auf 54–86 $. Der Kurs (60,25 $) liegt damit in der Spanne, 16 % unter dem Basiswert. Er setzt ein Dividendenwachstum von 1,7 % p.a. über 10 Jahre voraus (Basisszenario 3,7 %); als konstantes ewiges Wachstum sind das 2,15 % (Audit-Referenz 2,14 %).

Gegenüber f05f7af kommt TDG (Teuer → Fair bewertet) hinzu; das stammt aus 2A (Zinsaufwand, F1).

## Innerer Wert, zerlegt nach Befund (Basiswert, US-Dollar)

Die Zwischenstände (Reihenfolge M10 → M9 → M9b → M3 → M4 → M5 → M7) sind nicht committet. Die Prozentwerte gelten jeweils gegenüber dem vorigen Schritt. M5 und M7 ändern den inneren Wert nicht.

| Ticker | f05f7af | 2B | M10 | M9 | M9b | M3 | M4 | 2C | 2C ggü. 2B | 2C ggü. f05f7af |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| NVDA | 138,7 | 130,9 | 0,0 % | −0,1 % | 0,0 % | 0,0 % | 0,0 % | 130,9 | −0,1 % | −5,7 % |
| KO | 50,0 | 45,2 | +0,6 % | −0,1 % | 0,0 % | 0,0 % | 0,0 % | 45,4 | +0,5 % | −9,3 % |
| TDG | 734,9 | 991,8 | +0,2 % | −0,4 % | 0,0 % | 0,0 % | 0,0 % | 990,2 | −0,2 % | +34,7 % |
| INTU | 471,6 | 394,5 | 0,0 % | −0,4 % | 0,0 % | 0,0 % | 0,0 % | 393,0 | −0,4 % | −16,7 % |
| DECK | 153,8 | 151,5 | 0,0 % | −1,6 % | +2,8 % | 0,0 % | 0,0 % | 153,1 | +1,1 % | −0,4 % |
| F | 31,8 | 23,9 | 0,0 % | 0,0 % | 0,0 % | 0,0 % | 0,0 % | 23,9 | 0,0 % | −24,8 % |
| JPM | 364,1 | 360,8 | 0,0 % | 0,0 % | 0,0 % | 0,0 % | −22,7 % | 278,7 | −22,7 % | −23,5 % |
| O | 93,7 | 93,5 | 0,0 % | 0,0 % | 0,0 % | −23,3 % | 0,0 % | 71,7 | −23,3 % | −23,4 % |
| INTC | 14,9 | 14,3 | +0,3 % | 0,0 % | 0,0 % | 0,0 % | 0,0 % | 14,4 | +0,3 % | −3,2 % |
| PLTR | 49,8 | 22,7 | 0,0 % | 0,0 % | 0,0 % | 0,0 % | 0,0 % | 22,7 | 0,0 % | −54,4 % |
| AAPL | 110,7 | 104,2 | +0,1 % | −0,2 % | 0,0 % | 0,0 % | 0,0 % | 104,1 | −0,1 % | −6,0 % |
| XOM | 85,0 | 85,2 | −0,2 % | −0,3 % | 0,0 % | 0,0 % | 0,0 % | 84,8 | −0,5 % | −0,2 % |
| MCD | 173,3 | 178,1 | +0,6 % | −3,7 % | 0,0 % | 0,0 % | 0,0 % | 172,4 | −3,2 % | −0,5 % |

Änderungen über 3 % gegenüber 2B:

- **JPM −22,7 % (M4).** Die heutige Überrendite (ROE 17,0 % gegen 8,1 % Eigenkapitalkosten) gilt nicht mehr als ewig. Szenarien: verschwindet in 10 Jahren 177 $, zur Hälfte 279 $, bleibt 380 $; bei 20 Jahren Anpassung 222/319/415 $. Audit-Referenz mit g = 3 %: 181 $ (10 Jahre auf r), 216 $ (20 Jahre), 242 $ (r + 3 Prozentpunkte). Der Kurs entspricht einem ROE von 14,3 % nach 10 Jahren, also 69 % der heutigen Überrendite. Das Urteil bleibt „Fair bewertet“, der Kurs liegt aber jetzt 14 % über statt 12 % unter dem Basiswert.
- **O −23,3 % (M3).** Siehe Urteilswechsel.
- **MCD −3,2 % (M9 −3,7 %, M10 +0,6 %).** Zwei Ursachen: Operating Leases von 12,4 Mrd. $ erhöhen das Beta, und Finance Leases von 2,4 Mrd. $ sind jetzt Finanzschuld. Der Audit-Richtwert für Variante (a) war −2,6 %; die Finance Leases waren dort vermutlich nicht eingerechnet (sie machen hier rund 1,8 Prozentpunkte aus). Diese steckten bisher weder im Schulden-Tag noch als Tilgung im Cashflow.

Gegenüber f05f7af stammen die übrigen Änderungen über 3 % aus 2A und 2B: NVDA, KO, INTU, F, INTC, PLTR, AAPL (Grenzsteuersatz, NOPAT-Pfad, Margen-Normalisierung) und TDG (Zinsaufwand); Einzelheiten in [vergleich-2026-12-korrektur-2b.md](vergleich-2026-12-korrektur-2b.md).

DECK (+1,1 %) verdeckt zwei gegenläufige Wirkungen: Der Leasinganteil in den Reifegewichten und im Beta senkt den Wert um 1,6 %. Der Wechsel auf die Eigenkapitalebene (Schulden unbekannt, M9b) hebt ihn um 2,8 %, weil dort das verschuldete Branchenbeta gilt (r 9,1 % statt 10,1 %).

## Historische Multiples (Mittelwert, US-Dollar)

| Ticker | f05f7af | 2B | M9 | M9b | M3 | M5 | 2C | 2C ggü. 2B | 2C ggü. f05f7af |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| NVDA | 286,0 | 284,9 | 0,0 % | 0,0 % | 0,0 % | +10,2 % | 313,9 | +10,2 % | +9,8 % |
| KO | 83,5 | 83,3 | 0,0 % | 0,0 % | 0,0 % | +0,2 % | 83,5 | +0,2 % | 0,0 % |
| TDG | 1215,1 | 1196,3 | 0,0 % | 0,0 % | 0,0 % | 0,0 % | 1196,1 | 0,0 % | −1,6 % |
| INTU | 902,6 | 900,2 | 0,0 % | 0,0 % | 0,0 % | −0,3 % | 897,4 | −0,3 % | −0,6 % |
| DECK | 118,6 | 118,4 | 0,0 % | +9,2 % | 0,0 % | +7,3 % | 138,7 | +17,1 % | +16,9 % |
| F | 3,8 | 3,8 | 0,0 % | +62,5 % | 0,0 % | +29,9 % | 8,0 | +111,2 % | +107,6 % |
| JPM | 263,7 | 262,6 | 0,0 % | 0,0 % | 0,0 % | −1,1 % | 259,7 | −1,1 % | −1,5 % |
| O | 71,7 | 71,6 | 0,0 % | 0,0 % | +0,5 % | 0,0 % | 71,9 | +0,5 % | +0,3 % |
| INTC | 29,3 | 29,1 | 0,0 % | 0,0 % | 0,0 % | −2,1 % | 28,5 | −2,1 % | −2,8 % |
| PLTR | 63,1 | 58,9 | 0,0 % | – | – | – | – | – | – |
| AAPL | 235,1 | 234,5 | 0,0 % | 0,0 % | 0,0 % | −0,2 % | 234,1 | −0,2 % | −0,4 % |
| XOM | 79,6 | 79,3 | 0,0 % | 0,0 % | 0,0 % | +50,6 % | 119,4 | +50,6 % | +50,1 % |
| MCD | 326,7 | 326,1 | 0,0 % | 0,0 % | 0,0 % | 0,0 % | 326,1 | 0,0 % | −0,2 % |

Änderungen über 3 % gegenüber 2B:

- **XOM +50,6 % (M5).** KGV-Methode 72,1 → 113,9 $ (Quartile 20,3/22,1/23,1; Audit-Referenz 113,9 $), EV/EBIT 86,6 → 125,0 $. Vorher traf ein Stichtags-KGV aus Hochgewinnjahren auf einen Durchschnittsgewinn. Das Urteil bleibt „Deutlich teuer“.
- **F +111 % (M9b +62,5 %, M5 +29,9 %).** Das EV-Multiple entfällt, weil die Schulden unbekannt sind; der Rest ist die gleiche Normalisierung samt Verlustjahren (Audit-Richtwert +29,9 %). F bleibt „Nicht belastbar bewertbar“.
- **DECK +17,1 % (M9b +9,2 %, M5 +7,3 %).** Das EV/Umsatz-Multiple entfällt; ein Jahr mit einem KGV von 338 zählt jetzt als niedrige Gewinnrendite, statt durch die frühere Obergrenze von 150 herauszufallen.
- **NVDA +10,2 % (M5).** Normalisierte Gewinne früherer Jahre lagen unter dem Stichtagsgewinn, die Multiples sind höher und stoßen an die Obergrenzen (KGV 60, EV/EBIT 50). Wegen Strukturbruch nur eingeschränkt vergleichbar.
- **PLTR: keine Multiples mehr (M9b).** EV/Umsatz braucht eine bekannte Schuldenhöhe.
- **INTC −2,1 % (M5).** Unter 3 %, aber aus gegenläufigen Teilen: KGV +16,6 % (Audit-Richtwert +16,4 %), EV/EBIT −17,6 %, weil das normalisierte EBIT früherer Jahre höher lag als das der Verlustjahre.

## Konfidenz

| Ticker | 2B | 2C | Punkte 2B → 2C | Abzüge 2C |
|---|---|---|---|---|
| NVDA | mittel | mittel | 1,50 → 1,72 | Spannweite der Szenarien 0,43; Gewicht des Endwerts 0,1; Streuung bzw. Abweichung der Methoden 0,5; neue Quartalszahlen noch nicht enthalten 0,25 |
| KO | mittel | mittel | 2,00 → 1,73 | Spannweite der Szenarien 0,14; Gewicht des Endwerts 0,13; Streuung bzw. Abweichung der Methoden 1 |
| HLNE | niedrig | niedrig | 0,00 → 0,00 | Blocker (keine belastbare Bewertung) 3 |
| TDG | hoch | mittel | 2,75 → 1,69 | Spannweite der Szenarien 0,75; Gewicht des Endwerts 0,09; Streuung bzw. Abweichung der Methoden 0,22; Aktienbasis (Verwässerung) 0,25 |
| BRK-B | niedrig | niedrig | 0,00 → 0,00 | Blocker (keine belastbare Bewertung) 3 |
| INTU | mittel | mittel | 1,50 → 1,58 | Spannweite der Szenarien 0,16; Streuung bzw. Abweichung der Methoden 1; Zinserträge evtl. doppelt gezählt 0,01; Vorsteuergewinn aus Prüfwert 0,25 |
| DECK | hoch | mittel | 2,50 → 2,02 | Spannweite der Szenarien 0,16; Gewicht des Endwerts 0,03; Streuung bzw. Abweichung der Methoden 0,1; Finanzschulden unbekannt 0,44; Vorsteuergewinn aus Prüfwert 0,25 |
| F | niedrig | niedrig | 0,00 → 0,00 | Blocker (keine belastbare Bewertung) 3 |
| JPM | hoch | mittel | 2,50 → 2,44 | Spannweite der Szenarien 0,41; Streuung bzw. Abweichung der Methoden 0,15 |
| O | hoch | mittel | 2,50 → 2,03 | Spannweite der Szenarien 0,06; Gewicht des Endwerts 0,16; Streuung bzw. Abweichung der Methoden 0,5; FFO nur näherungsweise nach Nareit 0,25 |
| INTC | hoch | mittel | 2,50 → 2,35 | Spannweite der Szenarien 0,15; Streuung bzw. Abweichung der Methoden 0,5 |
| PLTR | niedrig | mittel | 0,75 → 1,62 | Spannweite der Szenarien 0,34; Gewicht des Endwerts 0,04; Finanzschulden unbekannt 0,25; nur eine Bewertungsmethode 0,5; Aktienbasis (Verwässerung) 0,25 |
| AAPL | mittel | niedrig | 1,50 → 1,48 | Spannweite der Szenarien 0,02; Streuung bzw. Abweichung der Methoden 1; Zinsaufwand geschätzt 0,5 |
| XOM | mittel | niedrig | 2,00 → 1,42 | Spannweite der Szenarien 0,14; Gewicht des Endwerts 0,09; Streuung bzw. Abweichung der Methoden 0,6; SEC-Daten veraltet 0,25; Aktienbasis (Verwässerung) 0,5 |
| MCD | mittel | niedrig | 1,50 → 1,42 | Spannweite der Szenarien 0,24; Gewicht des Endwerts 0,09; Streuung bzw. Abweichung der Methoden 1; Vorsteuergewinn aus Prüfwert 0,25 |

Zu den Wechseln gegenüber 2B:

- **TDG hoch → mittel:** Die Spanne reicht von −54 % bis +46 % um den Basiswert (Abzug 0,75).
- **JPM hoch → mittel:** Die Spanne der Persistenzszenarien beträgt ±36 % (0,41).
- **O hoch → mittel:** P/FFO nur eingeschränkt vergleichbar (0,5, Strukturbruch), FFO nur genähert (0,25).
- **INTC hoch → mittel:** Spannweite 0,15 zusätzlich zum bisherigen Abzug von 0,5 wegen Strukturbruch.
- **DECK hoch → mittel:** Schulden unbekannt (0,44), Vorsteuergewinn aus Prüfwert (0,25). Der Sprung an der alten Schwelle 0,3 der Methodenstreuung entfällt.
- **PLTR niedrig → mittel:** Die unbekannten Schulden zählen nach Wesentlichkeit. Selbst alle Verbindlichkeiten zusammen sind klein gegen den Börsenwert (0,25 statt pauschal 1). Mit 1,62 liegt PLTR knapp über der Schwelle.
- **AAPL, XOM, MCD mittel → niedrig:** AAPL (1,48) und MCD (1,42) liegen knapp unter der Schwelle 1,5. Bei allen dreien weichen innerer Wert und Multiples stark voneinander ab; dazu kommen geschätzter Zins (AAPL), Vorsteuer-Prüfwert (MCD) bzw. alte Daten und genäherte Aktienbasis (XOM).

Kein Testunternehmen erreicht derzeit „hoch“. Die Schwellen wurden nicht nachträglich angepasst, um eine bestimmte Verteilung zu erreichen.

## Nachkorrekturen 2B (Darstellung, ohne Wertwirkung)

Die Rückrechnung zeigt Umsatz- und Cashflow-Wachstum getrennt. Vorher war die Umsatz-CAGR als Cashflow-Wachstum beschriftet:

| Ticker | angezeigt (Umsatz-CAGR) | tatsächliche Cashflow-CAGR |
|---|---:|---:|
| KO | 13,45 % | 10,11 % |
| AAPL | 20,00 % | 17,33 % |
| MCD | 9,29 % | 6,83 % |
| XOM | 9,91 % | 7,97 % |
| INTC | 17,60 % | 17,97 % |

Die Werte gelten für den Stand 2B; durch M9 und M10 verschieben sie sich leicht (`--implied`). Die Reverse-WACC-Texte nennen jetzt, dass Umsatz und Margen fest bleiben, die langfristige Reinvestition g/RONIC aber mit dem gesuchten Satz mitläuft.

## Geänderte Erwartungen in bestehenden Tests

| Test | Grund |
|---|---|
| Bottom-up-Beta (KO), Reifephase | D/E ist jetzt nach Verwendung getrennt: mit Leasing für das Beta, ohne für die Gewichte (M9) |
| Leasingverbindlichkeiten zählen nicht als Finanzschulden | gilt weiter für Schulden, WACC-Gewicht und Überleitung; das Beta steigt jetzt mit dem Leasing (M9) |
| Wertpapiere (AAPL) | Nettoliquidität 55,3 statt 56,8 Mrd. $: Finance Leases sind Finanzschuld (M9) |
| Firmen auf Eigenkapitalebene | DECK kommt hinzu (M9b) |
| Wichtigster Vorbehalt | PLTR ohne EV-Multiple, damit kein Strukturbruch-Hinweis mehr (M9b) |
| Banken-Rückrechnung (2 Tests) | gleiche Rundreise, jetzt auf dem Residualgewinnmodell (M4) |
| Abstand „unter dem Basiswert“ | Beispiel INTU statt JPM; JPM liegt jetzt über dem Basiswert (M4) |

F4 (Aktienbasis) und F1b (AAPL-Zins) brauchten am Ende keine neue Erwartung: `de` bezeichnet weiter das D/E ohne Leasing, und der Zinssatz bezieht sich weiter auf die Schulden ohne gesondert addierte Finance Leases.

## Offene Punkte

- **FFO nach Nareit:** eingebaut und synthetisch getestet. In der Fixture von O fehlen die Tags für Veräußerungsgewinne und Wertminderungen, deshalb gilt dort die gekennzeichnete Näherung. Nachladen: `make-fixture.mjs --add-tags` mit `SEC_UA`.
- **Basisszenario der Bankenpersistenz (50 %), Konfidenzschwellen, Fensterlängen** sind Setzungen ohne empirische Kalibrierung.
- **Zyklikerfenster:** nur 7 historische Stichtage mit 5 bis 10 Jahren Gewinnhistorie.
- **FCF-Rendite-Historie** lässt Jahre mit negativem FCF weiterhin aus (nicht Teil von M5).
- **Schuldenstatus** von PLTR, DECK und F bleibt eine Datenlücke.
