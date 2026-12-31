# Vorher/Nachher: Audit 2D – Finanzschulden, Leasing, FFO, KBV-Grenzen (Dezember 2026)

Behoben sind die vier Befunde C1–C4 aus der Prüfung von Audit 2C. Ausgangsstand ist `ad1f613` (2C), zusätzlich wird mit `f05f7af` verglichen. Alle drei Stände rechnen mit denselben, unveränderten Fixtures (Datenstichtag 06.12.2026). Rohwerte: `vergleich-2026-12-korrektur-2d-f05f7af.json`, `…-vorher.json` (`ad1f613`), `…-nachher.json`.

Für Realty Income gibt es einen dritten Lauf mit ergänzten SEC-Tags (Abschnitt 9, Rohwerte: `vergleich-2026-12-korrektur-2d-O-ergaenzt.json`). Die ursprüngliche Fixture ist unverändert.

## 1. Reproduktion am Ausgangsstand

| Befund | Eingabe | Ergebnis `ad1f613` | Ergebnis 2D |
|---|---|---|---|
| C1 a | nur `LongTermNotesPayable` = 0 | belegte Null, FCFF/WACC | unbekannt, Eigenkapitalebene |
| C1 b | nur `DebtInstrumentCarryingAmount` = 0 | belegte Null, FCFF/WACC | unbekannt, Eigenkapitalebene |
| C1 c | `LongTermDebtNoncurrent` = 0, `LongTermDebt` = 5 Mrd. | belegte Null | 5 Mrd.; „gemeldet“ erst, wenn auch die kurzfristigen Kredite gemeldet sind |
| C1 d | nur `CommercialPaper` = 1 Mrd. | Gesamtverschuldung 1 Mrd. | mindestens 1 Mrd., unvollständig |
| C2 A | langfristig ohne, kurzfristig mit Leasing | 8,0 Mrd. | 7,5 Mrd. |
| C2 B | langfristig mit, kurzfristig ohne Leasing | 7,0 Mrd. | 7,5 Mrd. |
| C3 | Gewinn 100, Verkaufsgewinne 30, Wertminderung 12, keine Abschreibungen | FFO 82, „nareit“ | kein FFO |
| C4 | Markt-KBV 0,3 | ROE 2,02 % und EK-Kosten 64,5 % als Einzelwerte | ROE ≤ 2,0 %, kein Einzelwert |
| C4 | Markt-KBV 4,0 | je nach Rundung „außerhalb“ oder Einzelwert | ROE ≥ 23,4 %, kein Einzelwert |

## 2. Ursache und Regel

**C1.** Ein einzelner gefundener Schulden-Tag galt als vollständige Angabe. Jetzt zählt die Abdeckung: lang- **und** kurzfristiger Teil zum Bilanzstichtag. Instrument-Tags sind nur Mindestbeträge.

| Status | Bedingung | Bewertung |
|---|---|---|
| gemeldet / belegte Null | volle Abdeckung, kein Widerspruch | FCFF/WACC |
| Näherung | langfristiger Teil umfassend gemeldet, Rest fehlt, Lücke voraussichtlich unwesentlich | FCFF/WACC, gekennzeichnet |
| unvollständig / unbekannt | sonst | Eigenkapitalebene, kein Schuldenbetrag in WACC, EV, EV-Multiples, ROIC, Nettoverschuldung |

- P ist der geschätzte Fehlbetrag (Höchstwert der letzten 3 Jahre, **keine Obergrenze**), B die Obergrenze (kurzfristige Verbindlichkeiten − erfasste kurzfristige Schulden). Ohne frühere Angabe gilt P = B.
- Gemessen wird die Änderung des Eigenkapitalwerts bei Neuberechnung mit Schulden + P (Beta, WACC, Überleitung). Bis 5 %: Näherung. 5–10 %: nur mit Gegenbeleg. Darüber: unvollständig. Qualitative Widersprüche schließen die Näherung immer aus. Die Marken sind Heuristiken.
- Der pessimistische Wert ist der niedrigere aus beiden Rechnungen. Die Unsicherheit wird genau einmal von der Konfidenz abgezogen.
- Auf Eigenkapitalebene steht jetzt ausdrücklich: Cashflow nach Zinsen bei konstantem Schuldenstand, kein vollständiger FCFE. Ist die Nettokreditaufnahme wesentlich oder nicht eingrenzbar, gibt es keinen inneren Wert. Mittlerer Betrag und Schwankungsbreite werden ausgewiesen und mitgeprüft, sperren aber nicht allein.

**C2.** Ein einziges Kennzeichen „enthält Leasing“ galt für alle Fristigkeiten. Jetzt wird je Fristigkeit nach Tag-Bezeichnung bzw. -Definition entschieden und nur der nicht enthaltene Teil addiert. Zahlengleichheit ist nur ein Hinweis. Fehlt die Aufteilung oder ist sie widersprüchlich, wird nichts addiert und der Höchstbetrag ausgewiesen.

**C3.** Zwei gemeldete Bereinigungen reichten für „nareit“, auch ohne Abschreibungen. Jetzt braucht der Status immobilienbezogene Tags für alle drei Bestandteile, dieselbe Periode und gemeldete Nullen für Beteiligungen, Minderheiten und Kontrollwechsel. Ohne Abschreibungen gibt es keinen FFO. Historien vergleichen nur Jahre mit gleicher Zusammensetzung.

Beim Abgleich mit der Überleitung von O fiel zusätzlich auf: Der TTM-FFO addierte den Gewinn des Geschäftsjahrs 2025 zu den Abschreibungen des TTM, weil `NetIncomeLoss` am 31.12.2025 endet. Jetzt gilt der Gewinn der Stammaktionäre derselben Periode.

Der Lauf mit ergänzten Tags deckte einen Fehler in der ersten Fassung dieser Regel auf (`daa7822`): Sie zog die Gebäudeabschreibung aus Schedule III (O, GJ 2025: 1.623,7 Mio. $) dem Gesamtbetrag (2.524,2) vor. Schedule III enthält aber keine Amortisation erworbener Mietverträge; die veröffentlichte Überleitung setzt 2.521,6 an. Jetzt zählt immer der Gesamtbetrag. Schedule III belegt nur den Immobilienbezug, wenn es ihn auf 0,5 % deckt.

**C4.** Das Modell-KBV ist auf 0,3–4 begrenzt; auf der Grenze ergeben viele Renditen denselben Wert. Jetzt erscheint dort eine Schranke. Die Zuordnung verwendet eine relative numerische Toleranz von 0,0001. Bei KBV > 1 ist die Lösung für die Eigenkapitalkosten eindeutig (Modellwert fällt streng). Bei KBV < 1 wird die Eindeutigkeit geprüft; mehrere oder nicht nachweisbar eindeutige Lösungen ergeben keinen Einzelwert.

## 3. Geänderte Codestellen

| Datei | Stellen |
|---|---|
| `public/index.html` | `FLOW`, `INST`, `DEBT_GAP`, `debtAt`, `flSplit`, `rec` (C1, C2); `netBorrowing`, `assessDebtGap`, `assessNka`, `setDebtPartial`, `valuation`, `analyze` (C1); `ffoOf`, `ffoCagr`, `ffoNote` (C3); `PB_TOL`, `pbStatus`, `solveImpliedRe`, Rückrechnung (C4); Anzeige |
| `tools/report.mjs` | Schuldenstatus mit Mindest-/Höchstbetrag, Schuldenlücke, Nettokreditaufnahme, ≥/≤, `--fixture` |
| `tools/make-fixture.mjs` | `--only`, `--out`; kein Abruf ohne `SEC_UA` |
| `README.md` | Methodik zu C1–C4 |

## 4. Tests

- Ausgangsstand `ad1f613`: 171 von 171 bestanden.
- `tests/audit-2d.test.mjs`: 35 neue Tests. An der Engine von `ad1f613` schlagen 33 fehl; 2 bestehen dort (Rundreise, Werkzeugtest). Ein Teil davon scheitert dort schon daran, dass neue Funktionen oder Felder fehlen.
- Nachher: 206 von 206 bestanden.

Geänderte Erwartungen in bestehenden Tests:

| Test | Änderung | Grund |
|---|---|---|
| 2B Abdeckung, M1, M2 | F entfällt | kein innerer Wert mehr (Nettokreditaufnahme wesentlich) |
| 2B nicht positive Cashflows; T2 Zinsaufwand | `ShortTermBorrowings` = 0 ergänzt | Die Fälle prüfen anderes und brauchen vollständig bekannte Schulden |
| M3 FFO | „nareit“ → „approx“ bei allgemeinen Abschreibungen | C3; die Beträge sind unverändert |
| M7 Spannweite | ohne geschätzte Schuldenlücke gemessen | keine doppelte Unsicherheit |
| M9b belegte Null | verlangt auch den kurzfristigen Teil; ein Instrument-Tag ist Teilbetrag | C1 |
| M9b PLTR, Ford | Obergrenze steht getrennt, `debt` ist unbekannt | Eine Obergrenze ist kein Schuldenbetrag |
| Überleitung | EV nur bei bekannten Schulden | C1 |
| Rangfolge der Vorbehalte | neuer Vorbehalt „teilweise geschätzt“ auf dem letzten Rang | unwesentliche Lücke |

## 5. Vergleich der 15 Fixtures

Pessimistisch–Basis–optimistisch in US-Dollar je Aktie · Urteil · Konfidenz (Punkte).

| Ticker | `f05f7af` | `ad1f613` (2C) | 2D |
|---|---|---|---|
| NVDA | 86–139–186 · Fair bewertet · mittel (1.50) | 80–131–177 · Fair bewertet · mittel (1.72) | 80–131–177 · Fair bewertet · mittel (1.72) |
| KO | 36–50–61 · Deutlich teuer · mittel (2.00) | 32–45–55 · Deutlich teuer · mittel (1.73) | 31–45–55 · Deutlich teuer · mittel (1.60) |
| HLNE | – · Nicht bewertbar · niedrig (0.00) | – · Nicht bewertbar · niedrig (0.00) | – · Nicht bewertbar · niedrig (0.00) |
| TDG | 272–735–1131 · Teuer · hoch (2.50) | 457–990–1443 · Fair bewertet · mittel (1.69) | 414–990–1443 · Fair bewertet · niedrig (1.48) |
| BRK-B | – · Nicht bewertbar · niedrig (0.00) | – · Nicht bewertbar · niedrig (0.00) | – · Nicht bewertbar · niedrig (0.00) |
| INTU | 323–472–594 · Günstig · mittel (1.50) | 278–393–487 · Günstig · mittel (1.58) | 247–393–487 · Fair bewertet · niedrig (1.20) |
| DECK | 109–154–190 · Deutlich günstig · hoch (2.50) | 109–153–190 · Deutlich günstig · mittel (2.02) | 109–153–190 · Deutlich günstig · mittel (2.02) |
| F | 26–32–36 · Nicht belastbar bewertbar · niedrig (0.00) | 20–24–27 · Nicht belastbar bewertbar · niedrig (0.00) | – · Nicht belastbar bewertbar · niedrig (0.00) |
| JPM | 298–364–430 · Fair bewertet · hoch (2.50) | 177–279–380 · Fair bewertet · mittel (2.44) | 177–279–380 · Fair bewertet · mittel (2.44) |
| O | 72–94–132 · Deutlich günstig · hoch (2.50) | 54–72–86 · Fair bewertet · mittel (2.03) | 54–72–86 · Fair bewertet · mittel (1.55) |
| INTC | 11–15–18 · Deutlich teuer · hoch (2.50) | 10–14–18 · Deutlich teuer · mittel (2.35) | 10–14–18 · Deutlich teuer · mittel (2.35) |
| PLTR | 30–50–69 · Deutlich teuer · niedrig (1.00) | 15–23–30 · Deutlich teuer · mittel (1.62) | 15–23–30 · Deutlich teuer · mittel (1.62) |
| AAPL | 84–111–131 · Deutlich teuer · mittel (2.00) | 80–104–123 · Deutlich teuer · niedrig (1.48) | 79–104–123 · Deutlich teuer · niedrig (1.46) |
| XOM | 60–85–104 · Deutlich teuer · hoch (2.50) | 60–85–104 · Deutlich teuer · niedrig (1.42) | 60–85–104 · Deutlich teuer · niedrig (1.42) |
| MCD | 116–173–217 · Widersprüchlich · mittel (1.50) | 115–172–217 · Widersprüchlich · niedrig (1.42) | 112–172–217 · Widersprüchlich · niedrig (1.35) |

Der Schritt von `f05f7af` zu `ad1f613` enthält die Audits 2B und 2C und ist in deren Berichten zerlegt. **Alle Basis- und optimistischen Werte sind gegenüber `ad1f613` unverändert, außer bei F (entfällt).**

## 6. Begründungen

**Schuldenlücken (Näherung oder nicht):**

| Ticker | Schulden (Mrd. $) | P | B | Wirkung | pauschal | pess. ohne → mit P | Ergebnis |
|---|---|---|---|---|---|---|---|
| KO | 41,5 | 5,7 (29.03.2024) | 19,3 | 2,6 % | 2,9 % | 32,3 → 31,1 | Näherung |
| TDG | 33,9 | 2,5 (= B) | 2,5 | 4,3 % | 4,5 % | 456,8 → 413,5 | Näherung |
| INTU | 6,9 | 9,2 (= B) | 9,2 | 7,6 % | 8,9 % | 278,2 → 246,7 | Näherung mit Gegenbeleg |
| AAPL | 81,6 | 8,0 (28.09.2024) | 158,0 | 0,5 % | 0,5 % | 79,5 → 79,0 | Näherung |
| MCD | 42,2 | 2,2 (31.12.2023) | 3,8 | 1,5 % | 1,8 % | 114,8 → 112,1 | Näherung |
| HLNE | mind. 0,27 | 0,4 (= B) | 0,4 | 5,4 % | 5,4 % | – | unvollständig, kein Gegenbeleg |

**Wertänderungen über 3 % gegenüber `ad1f613`:**

| Ticker | Größe | Änderung | Grund |
|---|---|---|---|
| KO | pessimistisch | −3,7 % | Neuberechnung mit P |
| TDG | pessimistisch | −9,5 % | Neuberechnung mit P; hohe Verschuldung verstärkt die Wirkung |
| INTU | pessimistisch | −11,4 % | Neuberechnung mit P |
| INTU | Multiples, unterer Rand | 725 → 760 | Das Geschäftsjahr 2026 entfällt in der EV/Umsatz-Historie, weil die Schulden zum 31.07.2026 unvollständig sind |
| F | innerer Wert | 24 → entfällt | Nettokreditaufnahme im Mittel 80 % des Cashflows nach Zinsen |
| O | Multiples | 72 → 75 | P/FFO 73 → 79 durch den periodengleichen Gewinn |

**Urteilswechsel:** nur INTU, Günstig → Fair bewertet. Der Kurs liegt jetzt über dem pessimistischen Wert; der Basiswert ist gleich.

INTU ist der **Grenzfall** der Regel. Der Gegenbeleg ist die letzte Angabe zu kurzfristigen Krediten (0, aber vom 31.07.2021) und ein passender Bruttobetrag. Ohne die Näherung im Bereich 5–10 % gäbe es für INTU keinen inneren Wert: Eine Rückzahlung der Obergrenze entspräche 15,7 % des Eigenkapitalwerts. Das Urteil stützte sich dann nur auf die historischen Multiples („Deutlich günstig“, Konfidenz niedrig, 1,47).

**Konfidenzwechsel der Stufe:** TDG 1,69 → 1,48 und INTU 1,58 → 1,20, jeweils mittel → niedrig, durch den Abzug für die Schuldenlücke (0,21 bzw. 0,38). Ohne Stufenwechsel: KO −0,13, MCD −0,07, AAPL −0,02, O −0,48 (Finanzschulden unvollständig: mindestens 28,1 Mrd., höchstens 34,9 Mrd. $).

**HLNE und BRK-B** waren und bleiben nicht bewertbar.

## 7. Konsistenz vorwärts/rückwärts

- Kurs = Modellwert ergibt das Basisszenario bzw. den Markt-Zielwert auf 0,1 % für KO, TDG, INTU, AAPL, MCD, NVDA, DECK, PLTR (Wachstum und Kapitalkosten).
- Basiswert und Rückrechnung verwenden denselben belegten Schuldenbetrag; P wirkt nur im pessimistischen Szenario.
- JPM: Rundreise beim aktuellen KBV 2,43 sowie bei 3,99 und 0,31 auf 0,1 %. Bei 4,0 und 0,3 ergeben mehrere Renditen denselben Modellwert.
- `solveImpliedRe` wurde gegen eine unabhängige Rastersuche geprüft, auch in Fällen mit zwei Lösungen.

## 8. Browserprüfung

Chromium mit `tools/dev-server.mjs`, Datenabrufe aus den Fixtures beantwortet, alle 15 Firmen bei 1280 px, KO und TDG zusätzlich bei 390 px, JPM mit KBV 0,3, 4,0 und 4,01, O zusätzlich mit ergänzter Fixture:

- keine Konsolenfehler, kein waagerechter Überlauf der Seite; Urteil und Konfidenz stimmen mit dem Bericht überein,
- Schuldenlücke, unvollständige Schulden, fehlender EV, Nettokreditaufnahme und die Schranken ≥/≤ werden angezeigt,
- dabei behoben: Der neue Zusatz zu „Nettoverschuldung/EBITDA“ schob den Wert aus der Karte.
- **Nicht behoben, schon in `ad1f613` vorhanden:** HLNE zeigt im Rechenweg „÷ NaN Mio. Aktien“. HLNE ist gesperrt; das Urteil ist nicht betroffen.

## 9. Verbleibende Datenlücken und Einschränkungen

**Realty Income:**

| Lauf | FFO TTM (Mio. $) | Status | Innerer Wert | Multiples |
|---|---|---|---|---|
| alte Engine, ursprüngliche Fixture | 3.616,5 | approx | 54–72–86 | 58–72–76 |
| neue Engine, ursprüngliche Fixture | 3.913,7 | approx | 54–72–86 | 61–75–80 |
| neue Engine, ergänzte Fixture | 4.070,8 | partial | 54–73–87 | 62–76–82 |

Veröffentlicht sind für dieselben zwölf Monate 4.017,1 Mio. $ (GJ 2025 3.860,3 + 9M 2026 3.031,2 − 9M 2025 2.874,5; [8-K vom 24.02.2026](https://www.sec.gov/Archives/edgar/data/726728/000072672826000009/o-991q42025.htm), [8-K zu Q3 2026](https://www.sec.gov/Archives/edgar/data/726728/000072672826000056/o-991q32026.htm)). Die alte Engine liegt 10,0 % darunter, die neue 2,6 % darunter und mit ergänzten Tags 1,3 % darüber. Ohne ergänzte Tags fehlen im TTM: Wertminderungen +375,4, Verkaufsgewinne −255,2, nicht konsolidierte Unternehmen +40,8, Minderheiten −54,4, Möbel und Ausstattung −3,2. Die veröffentlichten Werte dienen nur dem Vergleich. O wird auch mit ergänzten Tags nicht „nareit“, solange die Anteile von Beteiligungen und Minderheiten nicht als Standard-Tag vorliegen.

Mit ergänzten Tags je Bestandteil (Mio. $):

| Bestandteil | GJ 2025 Engine | veröffentlicht | TTM Engine | veröffentlicht | Q3 2026 Rohwerte | veröffentlicht |
|---|---|---|---|---|---|---|
| Gewinn der Stammaktionäre | 1.058,6 | 1.058,6 | 1.355,7 | 1.355,7 | 403,9 | 403,9 |
| Abschreibungen | 2.524,2 | 2.521,6 (ohne Möbel u. Ä.) | 2.557,9 | 2.554,8 | 647,6 | 646,7 |
| Verkaufsgewinne | −177,6 | −177,6 | −255,2 | −255,2 | −113,9 | −113,9 |
| Wertminderungen | 471,3 | 434,5 | 412,3 | 375,4 | 111,6 | 111,6 |
| nicht konsolidierte Unternehmen | offen | 33,3 | offen | 40,8 | offen | 13,3 |
| Minderheiten | offen | −10,0 | offen | −54,4 | offen | −20,7 |
| **FFO** | **3.876,5** | **3.860,3** | **4.070,8** | **4.017,1** | **1.049,3** | **1.041,0** |
| Abweichung | +0,4 % | | +1,3 % | | +0,8 % | |

- **Wertminderungen:** Der Tag `ImpairmentOfRealEstate` meldet für das GJ 2025 36,8 Mio. $ mehr als die Überleitung. Die Neunmonatswerte 2025 wurden in der Einreichung vom 03.11.2026 von 346,9 auf 315,1 Mio. $ gesenkt, der Jahreswert noch nicht. Das TTM verbindet deshalb zwei Abgrenzungen. Die Ursache der Umstellung ist nicht geprüft; die Engine kann sie nicht erkennen.
- **Wertwirkung:** Der Basiswert steigt von 71,7 auf 72,7 $ (FFO-Wachstum 5,2 statt 4,9 %), die Multiples von 75,3 auf 76,4 $. Urteil (Fair bewertet) und Konfidenzstufe (mittel, 1,67 statt 1,55) bleiben.

**Weitere Einschränkungen:**

- **Gewinn im TTM bei O außerhalb des FFO:** Gewinn je Aktie, KGV und ROE verwenden weiterhin den Gewinn des Geschäftsjahrs 2025 (1.058,6 statt 1.355,7 Mio. $). Das liegt außerhalb von C1–C4 und ist nicht geändert. Unter den 15 Fixtures ist nur O betroffen.
- **Tag-Definitionen:** An SEC-Einreichungen belegt sind `LongTermDebt`, `LongTermDebtNoncurrent` (ohne Leasing) und `DebtCurrent` (mit Leasing). Bei den übrigen Schulden-Tags folgt die Zuordnung der Bezeichnung. Die FASB-Taxonomie war aus der Arbeitsumgebung nicht erreichbar.
- **Neue FFO-Tags:** O meldet beide Schedule-III-Tags. Für `DeconsolidationGainOrLossAmount` ist nur belegt, dass REITs ihn verwenden; `BusinessCombinationStepAcquisitionEquityInterestInAcquireeRemeasurementGain` ist nicht geprüft. Das Nareit-White-Paper wurde nicht im Original geprüft.
- **TDG:** Laut [Anhang](https://www.sec.gov/Archives/edgar/data/1260221/000126022126000077/R99.htm) stecken die Finance Leases (344 Mio. $) in den Schuldenposten. Die Engine kann diese Zuordnung nicht aus den Company Facts lesen. Sie addiert nichts und weist die Unsicherheit aus.
- **Schwellen** (5 %/10 %, 3 Jahre, Konfidenzrampe) sind Setzungen ohne Kalibrierung.

## 10. Status je Befund

| Befund | Status |
|---|---|
| C1 Vollständigkeit der Finanzschulden | behoben |
| C2 Finance Leases je Fristigkeit | behoben |
| C3 FFO nach Nareit | behoben; Zusatzlauf für O erledigt, O bleibt „teilweise nach Nareit“ |
| C4 KBV-Grenzen | behoben |
