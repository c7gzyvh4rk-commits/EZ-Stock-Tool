# Vorher/Nachher: Methodik-Umstellung Dezember 2026

Dieser Bericht vergleicht die Bewertung von 14 Testunternehmen vor und nach der Umstellung. Damit nur die Methodik den Unterschied macht, nutzen beide Läufe dasselbe:

- **Fixtures:** `tests/fixtures/*.json`, SEC Company Facts und Submissions, Yahoo-Monatskurse
- **Kurse und Bewertungsstichtage:** Schlusskurse vom 4.12.2026 aus den Fixtures
- **Risikofreier Zins:** 5,07 % (`tests/fixtures/DGS10.csv`)

Es unterscheidet sich nur `public/index.html`:

- **Vorher:** Stand vor der Umstellung, `git show f46a332:public/index.html`
- **Nachher:** aktueller Stand mit Damodaran-Snapshot (Betas Stand 5.1.2026, ERP Stand 1.12.2026)

Erzeugt mit:

```bash
node tools/report.mjs --html alt.html --methods   # vorher
node tools/report.mjs --methods                   # nachher
```

## Was sich methodisch geändert hat

| | Vorher | Nachher |
|---|---|---|
| Beta | Regression 5J monatlich, Blume-adjustiert | Bottom-up: Damodaran-Branchenbeta (unverschuldet, cash-bereinigt), neu verschuldet zu Marktwerten; Banken/Versicherer/REITs: verschuldetes Branchenbeta |
| Marktrisikoprämie | 5 % fest | Damodarans implizite ERP (3,97 %), manuell überschreibbar |
| Kappung | CAPM 7–14 %, WACC 6–14 % | keine; nur Hinweis außerhalb 5–16 % |
| Diskontsatz im DCF | konstant | Wachstumstypen: Jahre 1–5 r, 6–10 linear auf den Reife-WACC rT (βT = 1, Branchen-Verschuldung), Endwert mit rT; reife Typen: konstant |
| Brücke Eigenkapital-DCF | Nettoverschuldung abgezogen (Schulden doppelt: schon in den Zinsen) | Cash + Wertpapiere addiert |
| Finanzwerte | jede SIC 6000–6499/6700–6799 → Buchwert-Ansatz | nach Geschäftsmodell: Bank/Versicherer/bilanzintensiv → Buchwert; kapitalarm → operatives Unternehmen |
| Holdings, Finanzierungstöchter, fehlende Aktienanzahl | still bewertet oder „–“ | ausdrücklich „Nicht (belastbar) bewertbar“, Konfidenz niedrig |
| Hist. Multiples bei Strukturbruch | erzeugen „Widersprüchlich“ | als „eingeschränkt vergleichbar“ markiert, nur Kontext |

## Ergebnisse

Innerer Wert und Multiples sind jeweils pessimistisch–Basis–optimistisch je Aktie in US-Dollar. β ist das verwendete Beta, r der Diskontsatz der Jahre 1–5 (→ rT ab der Reifephase).

| Ticker | Kurs | Urteil vorher | Urteil nachher | Innerer Wert vorher | Innerer Wert nachher | Multiples | β vorher → nachher | r vorher → nachher |
|---|---|---|---|---|---|---|---|---|
| NVDA | 138,81 | Widersprüchlich (niedrig) | **Fair bewertet** (mittel) | 59–93–122 | 96–156–209 | 219–286–324 | 1,88 → 1,52 | 13,9 % → 11,0 % → 8,9 % |
| KO | 95,72 | Deutlich teuer (hoch) | Deutlich teuer (hoch) | 44–62–75 | 45–63–76 | 77–83–94 | 0,51 → 0,62 | 7,3 % → 7,2 % |
| HLNE | 87,52 | – (mittel) | **Nicht bewertbar** (niedrig) | – | – | – | 1,09 → 0,59 | – |
| TDG | 1216,82 | Deutlich teuer (mittel) | Deutlich teuer (mittel) | 109–473–783 | 91–444–745 | 1000–1215–1436 | 0,97 → 1,20 | 8,2 % → 8,2 % → 8,5 % |
| BRK-B | 581,95 | – (mittel) | **Nicht bewertbar** (niedrig) | – | – | – | 0,70 → 0,88 | – |
| INTU | 276,65 | Deutlich günstig (hoch) | Deutlich günstig (hoch) | 448–666–847 | 472–704–896 | 727–903–1031 | 0,99 → 1,34 | 9,5 % → 9,8 % → 8,8 % |
| DECK | 80,31 | Deutlich günstig (mittel) | Deutlich günstig (mittel) | 121–171–212 | 144–206–257 | 100–119–165 | 1,06 → 1,23 | 10,4 % → 10,0 % → 8,6 % |
| F | 11,98 | Deutlich teuer (niedrig) | **Nicht belastbar bewertbar** (niedrig) | – | (37–46–53, nur rechnerisch) | 3–6–9 | 1,59 → 1,46 | 13,0 % → 10,9 % |
| JPM | 317,85 | Teuer (hoch) | **Fair bewertet** (hoch) | 209–256–304 | 295–361–428 | 223–254–283 | 1,02 → 0,76 | 10,2 % → 8,1 % |
| O | 60,25 | Fair bewertet (hoch) | **Deutlich günstig** (hoch) | 56–69–88 | 72–94–132 | 58–72–76 | 0,75 → 0,62 | 8,8 % → 7,5 % |
| INTC | 58,51 | Deutlich teuer (mittel) | Deutlich teuer (hoch) | 11–15–17 | 14–18–21 | 26–31–39 | 1,96 → 1,69 | 12,6 % → 10,7 % |
| PLTR | 177,92 | Deutlich teuer (niedrig) | Deutlich teuer (niedrig) | 25–39–54 | 33–56–78 | 53–63–68 | 1,42 → 1,28 | 12,2 % → 10,1 % → 9,0 % |
| AAPL | 345,87 | Deutlich teuer (mittel) | Deutlich teuer (mittel) | 84–112–133 | 83–110–132 | 173–237–299 | 1,05 → 1,34 | 10,2 % → 10,3 % |
| XOM | 162,30 | Teuer (mittel) | **Deutlich teuer** (hoch) | 85–117–142 | 74–102–124 | 67–78–116 | 0,47 → 0,75 | 7,2 % → 7,8 % |

Neu ausgewiesen werden auch der eingepreiste Wachstumspfad (Reverse-DCF), die eingepreisten Kapitalkosten (Reverse-WACC, „impl. r“) und der Endwert-Anteil:

| Ticker | eingepr. Umsatz-/CF-CAGR 10J vorher → nachher | impl. r (konstant) | Endwert-Anteil |
|---|---|---|---|
| NVDA | 17,7 % → 10,6 % | 10,4 % (Modell äquivalent 9,6 %) | 60 % |
| KO | 9,9 % → 9,8 % | 5,7 % | 65 % |
| TDG | 16,3 % → 16,7 % | 6,0 % | 62 % |
| INTU | −1,6 % → −2,1 % | 17,7 % | 59 % |
| DECK | −1,7 % → −3,7 % | 19,1 % | 60 % |
| JPM | 3,0 % → −0,7 % | – (Buchwert-Ansatz) | – |
| O | 4,9 % → 2,2 % | – (FFO/Dividende) | – |
| INTC | 20,1 % → 16,7 % | 4,9 % | 45 % |
| PLTR | 37,3 % → 31,1 % | 4,8 % | 61 % |
| AAPL | 18,3 % → 18,4 % | 5,1 % | 49 % |
| XOM | 6,5 % → 8,0 % | 5,9 % | 61 % |

## Woher die Änderungen kommen

Zur Zerlegung wurde die neue Engine zusätzlich mit der alten ERP von 5 % gerechnet (manuelle Vorgabe). Die Zeile „ohne Reifephase“ der Sensitivität zeigt den Effekt des Zinspfads.

| Ticker | Innerer Wert nachher | … mit ERP 5 % | … ohne Reifephase (rT = r) |
|---|---|---|---|
| NVDA | 156 | 129 (r 12,6 %) | 128 |
| KO | 63 | 55 (r 7,8 %) | – (reif) |
| TDG | 444 | 305 (r 9,0 %) | 480 |
| INTU | 704 | 593 (r 11,1 %) | 632 |
| DECK | 206 | 176 (r 11,2 %) | 180 |
| JPM | 361 | 313 (r 8,9 %) | – |
| O | 94 | 79 (r 8,2 %) | – |
| INTC | 18 | 15 (r 12,2 %) | – |
| PLTR | 56 | 48 (r 11,5 %) | 51 |
| AAPL | 110 | 93 (r 11,7 %) | – |
| XOM | 102 | 88 (r 8,5 %) | – |

Die niedrigere ERP (3,97 % statt 5 %) hebt alle inneren Werte. Bei den meisten Unternehmen wird das teilweise durch höhere Bottom-up-Betas ausgeglichen (KO, TDG, INTU, DECK, AAPL, XOM). Der Zinspfad wirkt nur bei Wachstumstypen und kann den Wert senken (TDG, siehe unten) wie heben.

## Erklärung der wesentlichen Änderungen

**NVDA: Widersprüchlich → Fair bewertet (innerer Wert 93 → 156 $).** Drei Effekte:

1. **Beta 1,88 → 1,52.** Das Regressionsbeta der letzten fünf Jahre spiegelt die Kursrallye wider. Das Branchenbeta „Semiconductor“ (66 Firmen, βU 1,50, kaum Schulden) ist robuster.
2. **ERP 5 % → 3,97 %, keine Kappung mehr.** Vorher ergab CAPM 14,5 %, gekappt auf 14 %, WACC 13,9 %; jetzt WACC 11,0 %. Beta und ERP zusammen heben den Wert von 93 auf 128 $.
3. **Reifephase.** Ab Jahr 6 gleitet der Satz auf 8,9 % (βT = 1); das hebt den Wert von 128 auf 156 $.

„Widersprüchlich“ entfällt aus einem anderen Grund: Die Multiples-Historie stammt aus einer Zeit mit 1/14 des heutigen Umsatzes und halber Marge (Strukturbruch). Sie wird nur noch als Kontext gezeigt.

Reverse-WACC: Der Kurs rechtfertigt konstant 10,4 %, das Modell entspricht konstant 9,6 %. Der Markt ist also etwas skeptischer als das Basisszenario.

**KO: unverändert „Deutlich teuer“ (62 → 63 $).** Das Bottom-up-Beta (Beverage (Soft), 0,62) liegt über dem Regressionsbeta (0,51). Das gleicht die niedrigere ERP fast genau aus (r 7,3 % → 7,2 %). Der Kurs setzt konstant 5,7 % Kapitalkosten voraus, nur 3,2 Prozentpunkte über dem ewigen Wachstum, oder rund 9,8 % Cashflow-Wachstum p.a. über 10 Jahre.

**HLNE: „–“ → Nicht bewertbar.** Vorher fiel Hamilton Lane über SIC 6282 in den Bank-Buchwertansatz, und es war keine Methode anwendbar. Jetzt wird es als kapitalarmer Vermögensverwalter erkannt (Bilanzsumme/Eigenkapital 2,7, keine Einlagen) und würde wie ein operatives Unternehmen bewertet. Die SEC-Standarddaten enthalten aber keine Aktienanzahl (mehrere Aktiengattungen). Das Tool sagt das jetzt ausdrücklich, statt still nichts anzuzeigen.

**TDG: „Deutlich teuer“, innerer Wert 473 → 444 $.**

- Das Bottom-up-Beta (Aerospace/Defense βU 0,87, neu verschuldet mit TDGs Markt-D/E von 0,51) liegt mit 1,20 über dem Regressionsbeta von 0,97. r bleibt bei 8,2 %.
- Die Reifephase **erhöht** hier den Satz auf 8,5 %: Ziel-D/E der Branche 0,16 statt 0,51 heißt weniger Steuervorteil aus Schulden. Das kostet 36 $ (ohne Reifephase 480 $). Es ist die gewollte Folge der Regel „rT ist ein echter WACC mit Zielverschuldung“, nicht ein erzwungener Rückgang.
- Negatives Eigenkapital wird jetzt ausgewiesen; Buchwert-Methoden entfallen.
- TDG reagiert extrem auf die ERP (bei 5 %: 305 $).

**BRK-B: „–“ → Nicht bewertbar.**

- Zwei Blocker: keine Aktienanzahl in den Standarddaten (A- und B-Aktien) und Beteiligungsholding (Beteiligungen 27 % der Bilanzsumme).
- Der Untertyp „Versicherer“ ist richtig erkannt.
- 34,5 Mrd. $ Wertänderungen von Aktienbeteiligungen (nach Steuern) werden aus dem Gewinn herausgerechnet und angezeigt.

**INTU und DECK: weiterhin „Deutlich günstig“, innere Werte steigen (666 → 704 $, 171 → 206 $).**

- Höhere Bottom-up-Betas (Software 1,34; Shoe 1,23, 5-Jahres-Mittel, weil nur 11 Firmen) werden von niedrigerer ERP und Reifephase überkompensiert.
- Bei beiden setzt der Kurs **schrumpfende** Umsätze voraus (−2,1 % bzw. −3,7 % p.a.) oder Kapitalkosten von 17,7 % bzw. 19,1 %. Multiples und innerer Wert zeigen in dieselbe Richtung. Das Urteil ist also kein Methodenartefakt; der Markt erwartet offenbar einen Bruch, den die Vergangenheitszahlen nicht zeigen.
- Bei INTU weist das Tool zusätzlich darauf hin, dass die Endwert-Marge (FCFF 33 %) über der NOPAT-Marge (21 %) liegt. Der Endwert unterstellt also Wachstum ohne Reinvestition; das ist bei Abschreibungen auf erworbene immaterielle Werte erklärbar, aber zu prüfen.

**F: Deutlich teuer → Nicht belastbar bewertbar.**

- Ford Credit wird jetzt als Finanzierungstochter erkannt (Kundenkredite 36 % der Bilanzsumme). Industrie- und Finanzierungsgeschäft sind in den Konzernzahlen vermischt.
- Vorher fehlte der innere Wert, weil das Eigenkapital-DCF die genäherten Schulden (143,6 Mrd. $) abzog, obwohl sie über die Zinsen schon im Cashflow stecken (Doppelzählung). Jetzt werden Cash und Wertpapiere addiert. Der rechnerische Wert von 46 $ wird angezeigt, aber ausdrücklich als „nur rechnerisch – nicht belastbar“, weil der Cashflow das Kreditgeschäft enthält.

**JPM: Teuer → Fair bewertet (gerechtfertigtes KBV 256 → 361 $).**

- Das verschuldete Branchenbeta „Bank (Money Center)“ (0,76) ersetzt das Regressionsbeta 1,02; mit der niedrigeren ERP fällt r von 10,2 % auf 8,1 %.
- (ROE − g)/(r − g) reagiert stark auf r: Allein die ERP-Änderung macht rund 50 $ aus.

**O: Fair → Deutlich günstig (Dividendenmodell 69 → 94 $).**

- r fällt von 8,8 % auf 7,5 % (Branchenbeta Retail (REITs) 0,62 statt 0,75; ERP).
- Das Gordon-Modell rechnet mit 4,0 % Dividendenwachstum. Bei nur 3,5 Prozentpunkten Abstand zwischen r und g ist es sehr zinsempfindlich.
- Der innere Wert beruht bei REITs auf diesem einen Modell. P/FFO- und Dividendenrendite-Historie liegen bei 70–73 $, sind aber nach der Spirit-Übernahme (Umsatz 3,3× des Medians) als eingeschränkt vergleichbar markiert.
- **Beobachten:** Das Urteil hängt an einem einzigen, zinsempfindlichen Modell. Die Konfidenz „hoch“ bildet das nicht ab, weil sie vor allem Datenqualität misst.

**INTC: weiterhin „Deutlich teuer“ (15 → 18 $), Konfidenz mittel → hoch.**

- Beta 1,96 → 1,69 (Semiconductor) und die ERP senken r von 12,6 % auf 10,7 %.
- Die Multiples (26–39 $) sind wegen des Margeneinbruchs (2,9 % statt 23,4 % im Median) eingeschränkt vergleichbar. Ihre große Abweichung senkt die Konfidenz daher nicht mehr voll, sondern nur noch um den neuen pauschalen Abzug von 0,5 für den fehlenden Quervergleich.
- Weitere Abzüge gibt es nicht (keine Datenlücken). Damit ergibt sich „hoch“. Diese Stufe spiegelt die Datenqualität wider, nicht die Unsicherheit der Normalisierung auf historische Margen.

**PLTR: weiterhin „Deutlich teuer“ (39 → 56 $).**

- r 12,2 % → 10,1 % (Software-Branchenbeta ohne Neuverschuldung, weil die Schulden nur genähert sind), Reifephase 9,0 %.
- Der Kurs setzt 31 % p.a. Umsatzwachstum über 10 Jahre voraus oder Kapitalkosten von 4,8 %, nur 2,3 Prozentpunkte über dem ewigen Wachstum.

**AAPL: unverändert „Deutlich teuer“ (112 → 110 $).** Das Branchenbeta Computers/Peripherals (1,34) liegt deutlich über dem Regressionsbeta (1,05) und hebt die ERP-Senkung auf. Damodarans Branchenmittel enthält riskantere Hardwarefirmen; eine firmenspezifische Anpassung des Geschäftsrisikos gibt es bewusst nicht (siehe README, Grenzen). Mit dem Regressionsbeta läge r bei etwa 9,2 %.

**XOM: Teuer → Deutlich teuer (117 → 102 $).**

- Die Branche Oil/Gas (Integrated) hat nur 4 Firmen. Ihr Jahresbeta (βU 0,28) wäre unbrauchbar, deshalb gilt die allgemeine Regel „< 20 Firmen → 5-Jahres-Mittel“ (βU 0,72). Das Beta steigt von 0,47 auf 0,75, r von 7,2 % auf 7,8 %.
- Der Kurs liegt jetzt mehr als 15 % über der Obergrenze von 124 $.
- Hinweis: Die SEC ordnet den Ticker XOM inzwischen einer neuen Holding-CIK ohne Historie zu. Die Fixture nutzt die alte CIK 34088; ihre Daten enden am 31.03.2026, was das Tool als veraltet meldet.

## Fazit

- Kein Unternehmen wurde gezielt „günstiger gemacht“. Die Richtung der Änderungen folgt aus allgemeinen Regeln: Das verwendete Beta steigt bei 7 und fällt bei 7 der 14 Unternehmen. Der Diskontsatz der Jahre 1–5 sinkt bei 8, steigt bei 3 (INTU, AAPL, XOM) und bleibt bei 2 gleich (TDG, BRK-B); den Ausschlag gibt meist die niedrigere ERP.
- Die größte Einzeländerung (NVDA) geht auf die Abschaffung der Kappung, das Branchenbeta und die Reifephase zurück. Das Urteil wechselt, weil die strukturell nicht mehr vergleichbaren Multiples kein „Widersprüchlich“ mehr erzeugen.
- Drei Fälle (HLNE, BRK-B, F) werden jetzt ausdrücklich als nicht (belastbar) bewertbar ausgewiesen statt still oder mit verzerrten Zahlen.
- Offene Schwächen, die eine Folgephase adressieren sollte:
  - Konfidenz misst vor allem Datenqualität, nicht Modellunsicherheit (O, INTC).
  - Branchenbetas ohne firmenspezifische Anpassung (AAPL).
  - Endwert ohne Reinvestitionslogik (INTU).
  - Wachstumsannahmen ohne Basisraten.
