# Vorher/Nachher: Überleitung, Endwert, Banken-Rückrechnung (Dezember 2026)

Dieser Bericht zeigt je Schritt, wie sich Werte und Urteile der 15 Testunternehmen ändern. Damit nur die Methodik den Unterschied macht, nutzen alle Läufe dasselbe:

- **Fixtures:** `tests/fixtures/*.json` im Stand von `98fe079` (um die Tags für Überleitung und Endwert ergänzt)
- **Kurse:** Schlusskurse vom 4.12.2026 aus den Fixtures
- **Risikofreier Zins:** 5,07 % (`tests/fixtures/DGS10.csv`), Damodaran-Snapshot wie in `public/index.html`

Es unterscheidet sich nur `public/index.html`:

| Stand | Commit | Inhalt |
|---|---|---|
| Ausgang | `39f8d31` | vor den Korrekturen |
| 1a | `821fadb` | langfristige Wertpapiere als Liquidität statt als Beteiligung |
| 1b | `3dce758` | Capex-Schutz: unbekannt, geschätzt und gemeldete 0 unterscheiden |
| 2 | `c706bf6` | Überleitung je Stammaktie: Minderheiten, Vorzugsaktien, Pensionen, Zinserträge, at-equity |
| 3 | `f232a1d` | Endwert nach der Werttreiber-Formel mit RONIC = terminale Kapitalkosten |
| 4 | `2ab0e50` | Banken-Rückrechnung, Urteil mit Abstand, Konfidenz-Hinweis, Größen-Check |
| 5, 6 | `6cae304`, `082fc15` | Worker, Hauptansicht (keine Wirkung auf Werte) |

Reproduzieren:

```bash
git show 39f8d31:public/index.html > /tmp/ausgang.html
node tools/report.mjs --html /tmp/ausgang.html --methods
node tools/report.mjs --methods                 # aktueller Stand
```

## Innerer Wert je Aktie (Basisszenario, US-Dollar)

Fett = Änderung gegenüber der Spalte davor. Die Schritte 4–6 ändern keinen Wert.

| Ticker | Kurs | Ausgang | 1a Wertpapiere | 1b Capex | 2 Überleitung | 3 Endwert | Ergebnis (pess.–Basis–opt.) |
|---|---|---|---|---|---|---|---|
| NVDA | 138,81 | 156 | 156 | 156 | **152** | **139** | 86–139–186 |
| KO | 95,72 | 63 | 63 | 63 | **58** | **50** | 36–50–61 |
| HLNE | 87,52 | – | – | – | – | – | – |
| TDG | 1.216,82 | 444 | 444 | 444 | **442** | **735** | 272–735–1.131 |
| BRK-B | 581,95 | – | – | – | – | – | – |
| INTU | 276,65 | 704 | 704 | 704 | 704 | **472** | 323–472–594 |
| DECK | 80,31 | 206 | 206 | 206 | **196** | **154** | 109–154–190 |
| F | 11,98 | 46 | 46 | 46 | **42** | **32** | 26–32–36 (nicht belastbar) |
| JPM | 317,85 | 361 | 361 | 361 | **364** | 364 | 298–364–430 |
| O | 60,25 | 94 | 94 | 94 | 94 | 94 | 72–94–132 |
| INTC | 58,51 | 18 | 18 | 18 | **14** | **15** | 11–15–18 |
| PLTR | 177,92 | 56 | 56 | 56 | **51** | **50** | 30–50–69 |
| AAPL | 345,87 | 110 | **116** | 116 | 116 | **111** | 84–111–131 |
| XOM | 162,30 | 102 | 102 | 102 | **99** | **85** | 60–85–104 |
| MCD | 284,64 | 219 | 219 | 219 | 219 | **173** | 116–173–217 |

## Urteil, Konfidenz, Multiples, eingepreiste Erwartung

| Ticker | Urteil vorher | Urteil nachher | Konfidenz vorher → nachher | Hist. Multiples (Basis) vorher → nachher | eingepreist vorher → nachher |
|---|---|---|---|---|---|
| NVDA | Fair bewertet | Fair bewertet | mittel → mittel | 286 → 286 | 10,6 % → 12,1 % |
| KO | Deutlich teuer | Deutlich teuer | hoch → mittel | 83 → 83 | 9,8 % → 12,3 % |
| HLNE | Nicht bewertbar | Nicht bewertbar | niedrig → niedrig | – | – |
| TDG | Deutlich teuer | **Teuer** | mittel → hoch | 1.215 → 1.215 | 16,7 % → 13,4 % |
| BRK-B | Nicht bewertbar | Nicht bewertbar | niedrig → niedrig | – | – |
| INTU | Deutlich günstig | **Günstig** | hoch → mittel | 903 → 903 | −2,1 % → 2,1 % |
| DECK | Deutlich günstig | Deutlich günstig | mittel → hoch | 119 → 119 | −3,7 % → −0,5 % |
| F | Nicht belastbar bewertbar | Nicht belastbar bewertbar | niedrig → niedrig | 6 → 4 | – |
| JPM | Fair bewertet | Fair bewertet | hoch → hoch | 254 → 264 | Gewinn-DCF −0,7 % → ROE 15,2 % |
| O | Deutlich günstig | Deutlich günstig | hoch → hoch | 72 → 72 | 2,2 % → 2,2 % |
| INTC | Deutlich teuer | Deutlich teuer | hoch → hoch | 31 → 29 | 16,7 % → 17,1 % |
| PLTR | Deutlich teuer | Deutlich teuer | niedrig → niedrig | 63 → 63 | 31,1 % → 32,9 % |
| AAPL | Deutlich teuer | Deutlich teuer | mittel → mittel | 237 → 235 | 18,4 % → 18,9 % |
| XOM | Deutlich teuer | Deutlich teuer | hoch → hoch | 78 → 80 | 8,0 % → 9,9 % |
| MCD | Widersprüchlich | Widersprüchlich | mittel → mittel | 327 → 327 | 7,3 % → 9,6 % |

„Eingepreist“ ist die 10-Jahres-CAGR des Reverse-DCF (Umsatz bzw. Cashflow), bei Banken nach Schritt 4 die eingepreiste dauerhafte Eigenkapitalrendite.

## Was die Schritte bewirken

**1a Wertpapiere.** AAPL meldet 80,2 Mrd. $ langfristige marktgängige Wertpapiere (überwiegend Anleihen). Sie zählten als Beteiligung und blieben außerhalb des Werts. Jetzt zählen sie zur Liquidität: Nettoverschuldung −56,8 statt +23,4 Mrd. $, Wert 110 → 116 $.

**1b Capex.** Mit den aktuellen Fixtures ohne Wirkung, weil alle Firmen Capex im TTM melden. Die Wirkung zeigt sich, wenn die Capex-Tags fehlen (Szenario aus `tests/engine.test.mjs`):

| | Ausgang | ab 1b |
|---|---|---|
| INTU ohne Capex-Tags | Wert 724 $ (statt 704 $), Konfidenz hoch, kein Hinweis | kein DCF, Urteil nur über Multiples, Konfidenz mittel, Datenlücke angezeigt |
| KO ohne Capex-Tags | Wert 75 $ (statt 63 $), Urteil „Teuer“ statt „Deutlich teuer“, Konfidenz hoch | kein DCF, Urteil nur über Multiples, Konfidenz mittel, Datenlücke angezeigt |

**2 Überleitung je Stammaktie.** Abgezogen werden jetzt Minderheiten, Vorzugsaktien zum Bilanzbuchwert und das Pensionsdefizit nach Steuern; Zinserträge auf addiertes Cash werden aus der Cashflow-Basis herausgerechnet. Größte Effekte:
- INTC 18 → 14 $: Minderheiten 16,6 Mrd. $.
- XOM 102 → 99 $: Minderheiten und Pensionen 13,3 Mrd. $.
- KO 63 → 58 $: Minderheiten 2,2 Mrd. $ und Zinserträge (0,7 Mrd. $ nach Steuern aus der Cashflow-Basis).
- DECK 206 → 196 $: Zinserträge (39 Mio. $ nach Steuern, rund 4 % der Cashflow-Basis).
- JPM 361 → 364 $: Buchwert und ROE der Stammaktionäre (Vorzugsaktien 21,0 Mrd. $ zum Buchwert; die Liquidationspräferenz von 21,2 Mrd. $ ist nur eine Angabe).
- Die Multiples-Methoden auf EV-Basis ziehen dieselben Ansprüche ab (INTC 31 → 29 $, F 6 → 4 $).

**3 Endwert.** Die bisherige Formel Cashflow × (1 + g)/(r − g) unterstellte je nach Firma eine beliebige Rendite auf Neuinvestitionen. Jetzt gilt NOPAT₁₁ × (1 − g/RONIC)/(rT − g) mit RONIC = rT.
- Niedriger, wo die alte Formel eine Rendite auf Neuinvestitionen über den Kapitalkosten unterstellte. Implizite RONIC der alten Formel: INTU und DECK unbegrenzt (Cashflow im Endwert über dem NOPAT, Wachstum ohne Reinvestition), MCD 34 %, XOM 16 %, NVDA 16 %, KO 13 %. Werte: INTU 704 → 472 $, MCD 219 → 173 $, DECK 196 → 154 $, XOM 99 → 85 $, KO 58 → 50 $, NVDA 152 → 139 $.
- Höher bei TDG 442 → 735 $: Der Cashflow im Endwert lag bei knapp der Hälfte des NOPAT (rechnerische Reinvestition 52 %). Die alte Formel unterstellte damit eine Rendite auf Neuinvestitionen von 5 %, unter den Kapitalkosten von 8,5 %. Urteil „Deutlich teuer“ → „Teuer“; der Kurs lag 66 % über dem Basiswert.
  - **Korrektur (Audit F1, Dez. 2026):** Die Erklärung „Reinvestition 52 %, wertvernichtendes Wachstum“ war falsch. Sie ist ein Artefakt fehlender Zinsen. TDG meldet den Jahres-Zinsaufwand nur als Zinsergebnis (`InterestIncomeExpenseNet`, netto), das die Engine damals nicht las; brutto gibt es nur Quartalswerte. Der FCFF enthielt deshalb die Zinszahlungen von rund 2 Mrd. $ als Abfluss (FCFF = FCF nach Zinsen), während der NOPAT vor Zinsen gerechnet war. Die Lücke zwischen beiden erschien als „Reinvestition“, gleichzeitig wurden die vollen Schulden von 33,9 Mrd. $ abgezogen. Mit dem Zinsaufwand nach der Quellenreihenfolge (Stufe 2 netto: gemeldetes Zinsergebnis 2.008 Mio. $; ohne diesen Tag Stufe 3: operatives Ergebnis − Vorsteuergewinn = 2.047 Mio. $) liegt die Reinvestition bei 10 %, der Basiswert bei 1.075 $ und das Urteil bei „Fair bewertet“ (Kurs 13 % über dem Basiswert). Siehe [vergleich-2026-12-korrektur-2a.md](vergleich-2026-12-korrektur-2a.md).
- Die eingepreisten Wachstumsraten ändern sich mit, weil der Reverse-DCF dasselbe Endwertmodell nutzt.

**4 Banken, Urteil, Konfidenz, Größen-Check.**
- Bei Banken rechnet die Rückrechnung jetzt das KBV-Modell rückwärts statt eines Gewinn-DCF. JPM: Markt-KBV 2,40 → eingepreist dauerhaft 15,2 % ROE (5J-Median 17,0 %, „im Rahmen“); bei ROE = 5J-Median rechtfertigen Eigenkapitalkosten von 8,8 % den Kurs (Modell 8,1 %).
- Der Größen-Check (> 10 % p.a. bei > 50 Mrd. $ Umsatz) gilt nur noch für eingepreiste Umsatz-CAGRs. Vorher markiert: NVDA, KO, INTC, AAPL; jetzt nur NVDA. Bei KO, INTC und AAPL war eine Cashflow-CAGR mit einer Umsatz-Faustregel verglichen worden.
- Urteile nennen jetzt Abstand und Spanne, z. B. TDG „Kurs 66 % über dem Basiswert von $735, Spanne $272–$1.131“ (Stand dieses Vergleichs; nach der Zinskorrektur F1: „Kurs 13 % über dem Basiswert von $1.077“).

## Konfidenz

Die Konfidenz ändert sich bei KO, TDG, INTU und DECK, obwohl sich deren Daten nicht ändern. Ursache ist allein die Abweichung zwischen innerem Wert und historischen Multiples, die mit dem neuen Endwert anders ausfällt:

| Ticker | Abweichung vorher → nachher | Konfidenz |
|---|---|---|
| TDG | 0,93 → 0,49 | mittel → hoch |
| DECK | 0,54 → 0,26 | mittel → hoch |
| KO | 0,29 → 0,50 | hoch → mittel |
| INTU | 0,25 → 0,63 (dazu Hinweis auf nicht gemeldete Zinserträge) | hoch → mittel |

TDG springt knapp unter die Schwelle von 0,5. Das zeigt, was die Konfidenz ist: eine Heuristik aus Datenlage und Übereinstimmung der Methoden, **keine Trefferwahrscheinlichkeit**. Sie ist nicht an historischen Kursverläufen geprüft.

## Grenzen dieses Vergleichs

- Alle Zahlen sind Modellwerte zu einem Stichtag. Ein Backtest mit dem damaligen Datenstand (point-in-time) fehlt; über künftige Renditen sagen sie nichts.
- PLTR: Die TTM-Gewinnmarge von 50 % geht unbereinigt in die Endwert-Marge ein. Eine neue Margenregel wurde bewusst nicht eingeführt.
- At-equity-Beteiligungen ohne gemeldete Ausschüttungen (KO 20,7 Mrd. $, XOM 33,7 Mrd. $) sind nur ausgewiesen, nicht im Wert enthalten.
- Zinserträge ohne Standard-Tag (AAPL, INTU, TDG, MCD, XOM) können doppelt zählen. Bei wesentlicher Liquidität erscheint ein Datenhinweis.
