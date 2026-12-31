# Vorher/Nachher: Audit 2E – Schuldensperre, Konfidenz, Periodenkonsistenz (Dezember 2026)

Umgesetzt sind die vier Auflagen des Abschlussaudits. Ausgangsstand ist `2397acc` (2D). Beide Stände rechnen mit denselben, unveränderten Fixtures (Datenstichtag 06.12.2026). Rohwerte: `vergleich-2026-12-korrektur-2e-vorher.json` und `…-nachher.json`.

Nicht geändert: RONIC, Marktrisikoprämie, Margen- und Wachstumsannahmen, Bewertungsstichtag-Konvention (M8). Keine Regel wurde an bisherige Ergebnisse angepasst.

## 1. Befunde und Regeln

| Befund | Stand 2D | Stand 2E |
|---|---|---|
| N3 | Sperrt eine Schuldenlücke den inneren Wert, entstand das Urteil allein aus den Multiples (INTU mit 13 statt 9,7 Mrd. $ kurzfristigen Verbindlichkeiten: „Deutlich günstig“) | „Nicht belastbar bewertbar“; Multiples nur als Kontext |
| N4 | Fehlende Daten konnten die Konfidenz erhöhen (MCD ohne Steuer-Quartale: 1,35 → 1,60, „niedrig“ → „mittel“) | nicht mehr messbare Bausteine zählen mit dem Höchstabzug |
| N2 | Größen verschiedener Perioden in einer Rechnung (O: KGV mit Gewinn 2025 und TTM-Kurs/-Aktien) | je Berechnung eine Periode; Konzerngewinn übergeleitet |
| N1 | `LongTermDebt` + `DebtCurrent`: kurzfristiges Finance Leasing doppelt (43 statt 42 Mrd. $ im Testfall) | nur das langfristige Finance Leasing wird addiert |
| N5 | „÷ NaN Mio. Aktien“ (HLNE) | „Aktienzahl nicht ermittelbar“ |

**N3.** Der Rechenweg zeigt die Rechnung ohne die fehlenden Schulden als „Hypothetisches Szenario ohne die fehlenden Schulden, übrige Modellannahmen unverändert – keine Ober- oder Untergrenze“. Sie erscheint nicht in Urteil, Risiken oder Chancen.

> **Berichtigung zum Abschlussaudit:** Der Bericht sagte, fehlende Schulden senkten den Wert. Das gilt nicht allgemein. Ein höherer Fremdkapitalanteil senkt den WACC, und das kann den Abzug der Schulden übertreffen. Gegenbeispiel NVDA bei 12 % des Kurses: Mit zusätzlichen Schulden von 20 % des Börsenwerts steigt der optimistische Wert von 178,1 auf 178,8 $ (als Test festgehalten). Eine Rechnung ohne die fehlenden Schulden ist deshalb keine Obergrenze.

**N4.** Fehlender Vergleich und gemessene Abweichung sind getrennte Posten. Jede Lücke zählt einmal:

- Schuldensperre: 0 Punkte, ein einziger Posten.
- Kein innerer Wert aus anderem Grund oder innerer Wert nur auf Geschäftsjahresbasis: 2,5 (Spannweite 1 + Endwertanteil 0,5 + Vergleich 1), dazu der Höchstabzug, den der fehlende Eingangswert sonst auslösen könnte.
- Vergleich mit den Multiples nicht möglich oder unvollständig: 1. Liegt es nur an unbekannten Schulden, zählt der größere der beiden Abzüge.
- Damit Datenverlust keine Abzüge löscht, zählt ein nicht prüfbarer Vorsteuergewinn wie ein Prüfwert (0,25), ebenso ein Gewinn aus einem Tag mit anderer Definition (0,25). Fehlender Zinsaufwand trotz Schulden zählt nie weniger als ein geschätzter (0,75). Nicht gemeldete SBC trotz verwässernder Instrumente zählt 1, Zusatzaktien aus einer früheren Periode 0,5.

Die Höchstabzüge sind eine **konservative, empirisch nicht validierte Heuristik**. Sie sind keine Trefferwahrscheinlichkeit und wurden nicht an Kursverläufen geprüft.

**N2, Überleitung.** Bei O endet `NetIncomeLoss` am 31.12.2025. Der Konzerngewinn folgt jetzt aus `ProfitLoss` − Ergebnisanteil der Minderheiten (9 Monate 2026: 1.123,6 − 63,9 = 1.059,7 Mio. $). Alle Perioden stimmen überein, und die Gleichung geht in jedem prüfbaren Geschäftsjahr auf. Der Gewinn der Stammaktionäre wäre kein zulässiger Ersatz: 2024 wich er wegen der Vorzugsdividenden ab (847,9 statt 860,8 Mio. $).

**N2, Periodenbasis.** Reicht eine Größe nicht bis zum TTM-Ende, rechnet nur die betroffene Berechnung mit dem letzten Geschäftsjahr. Beim DCF gehören dann Cashflow, Cash, Schulden, Ansprüche, Prognosebeginn und Abzinsung zum Geschäftsjahresende.

- Die Schulden werden zuerst am neuesten Bilanzstichtag geprüft. Sind sie dort unbekannt, bleibt es dabei, auch wenn der Jahresabschluss vollständig ist.
- Nettoverschuldung, Ansprüche und Aktienzahl werden mit der neuesten Bilanz verglichen und beziffert. Über 10 % (vorhandene Schwelle `DEBT_GAP.max`) oder wenn der Vergleich nicht möglich ist, steht der Hinweis beim Urteil.

## 2. Vergleich der Fixtures

Alle inneren Werte, Spannen, Multiples und Urteile der 15 Fixtures und von `O-ergaenzt` sind unverändert, weil in ihnen keine DCF-Größe periodenfremd ist und keine Schuldensperre ohne weiteren Blocker vorliegt. Das ist ein Ergebnis, keine Vorgabe. Geändert haben sich:

| Ticker | Größe | vorher | nachher | Regel |
|---|---|---|---|---|
| O, O-ergaenzt | Nettogewinn TTM | 1.058,6 Mio. $ | 1.355,7 Mio. $ | N2 Überleitung |
| O, O-ergaenzt | KGV (TTM) | 54,2 | 42,3 | N2 Überleitung |
| O, O-ergaenzt | KGV gegen die eigene Historie | Risiko „oberer Rand“ | Chance „unterer Rand“ | N2 Überleitung |
| DECK | Konfidenz | 2,02 mittel | 1,56 mittel | N4: EV/Umsatz fehlt wegen unbekannter Schulden |
| PLTR | Konfidenz | 1,62 mittel | 1,37 niedrig | N4: EV/Umsatz fehlt wegen unbekannter Schulden |
| PLTR | Shareholder Yield | 0,02 % (gemischt) | 0,02 % (GJ 2025) | N2: Rückkäufe enden 2025 |
| INTC | Shareholder Yield | gemischt | GJ 2025 | N2: Dividenden enden 2025 |
| INTC | Dividendenrendite | 0 % | nicht ermittelbar | N2: nach dem Geschäftsjahr 2025 keine Angabe gemeldet, keine stillschweigende 0 |
| HLNE | Zeile „Wert je Aktie“ | „÷ NaN Mio. Aktien“ | „Aktienzahl nicht ermittelbar“ | N5 |

Das KGV von O ist trotz der Berichtigung nur bedingt aussagekräftig: Abschreibungen auf Immobilien drücken den Gewinn, maßgeblich ist P/FFO.

## 3. Tests

- `tests/audit-2e.test.mjs`: 23 neue Tests. An der Engine von `2397acc` schlagen 22 fehl. Einer besteht dort: das NVDA-Gegenbeispiel, denn es belegt eine Eigenschaft des unveränderten Modells. Ein Teil der übrigen scheitert dort schon daran, dass neue Felder fehlen.
- `npm test`: 229 von 229 bestanden (vorher 206 von 206).

Angepasste ältere Testaussagen:

| Test | Anpassung | Grund |
|---|---|---|
| 2D, C3 (O) | Gewinn endet 2026-09-30 statt 2025-12-31 | Die alte Aussage hielt den Befund N2 fest |
| 2D, `noDebtNumber`; 2C, M9b | auch der Posten „Wesentliche Schuldenlücke“ gilt als Schuldenabzug | N4: Die Sperre ist der einzige Posten |
| 2C, M7 (PLTR) | der Abzug der Lücke selbst bleibt 0,25, der Posten beträgt 1 | N4: Der Vergleich über EV/Umsatz fehlt |
| Engine, „Bereits im Cashflow“ (KO) | erfundene Ausschüttungen auch unterjährig | N2: Nur mit Jahreswerten rechnet das DCF auf Geschäftsjahresbasis |

## 4. Weitere Prüfungen

| Prüfung | 2D | 2E |
|---|---|---|
| Gegentests des Audits | 30 von 31 | 31 von 31 (Nr. 19: Suchmuster um den neuen Postennamen ergänzt) |
| 4.000 zufällige Schuldenstrukturen: doppelt gezähltes Leasing bei Status „gemeldet“ | 35 | 0 |
| dieselben: Leasing ohne Kennzeichen falsch | 49 | 14 |
| 77 historische Bilanzstände: Urteil aus Multiples trotz Schuldensperre | 8 | 0 |
| 1.245 Datenverluste (jeder Tag einzeln, ganz oder nur neuere Quartale): Konfidenz steigt | 56, davon 12 mit Stufenwechsel | 15, kein Stufenwechsel |
| 140 Fälle „neuere Quartale einer Stromgröße fehlen“: Konfidenz steigt | 13 | 0 |
| Konsistenz und Rückrechnung | 69 von 69 | 69 von 69 |
| Browser: 16 Fixture-Läufe, Anzeige gegen Rechenkern | 853 Abgleiche, 0 Abweichungen | 859 Abgleiche, 0 Abweichungen, kein „NaN“, keine Konsolenfehler |
| Browser: 9 Szenarien mit fehlenden Daten (u. a. INTU, MCD, PLTR) | – | kein „NaN“, keine Konsolenfehler |

Die 77 Bilanzstände messen nur den Mechanismus. Sie sind kein Backtest und keine Validierung der Urteile.

## 5. Verbleibende Einschränkungen

- **Spurlos fehlende Tags.** Fehlt ein Tag in allen Jahren, sieht das Unternehmen aus wie eines ohne diesen Posten. In 14 der 1.245 Fälle steigt die Konfidenz dadurch leicht, höchstens um 0,12 Punkte und ohne Stufenwechsel: KO (CommercialPaper +0,12; Minderheiten, operatives Ergebnis, Zinserträge), INTC (Minderheiten +0,12; Wertpapiere, alter Umsatz-Tag), XOM (Minderheiten, Pensionen je +0,07), JPM (Vorzugsaktien, Vorzugsdividenden), NVDA, TDG und MCD (je +0,01). Die Vorgabe „Datenverlust erhöht nie die Punkte“ ist hier nicht vollständig erfüllt.
- **XOM ohne die Quartalswerte der durchschnittlichen Aktienzahl:** +0,01 Punkte. Der Höchstabzug für die Aktienbasis gilt dort schon; der Rest kommt aus der etwas anderen Aktienzahl.
- **Geschäftsjahresbasis ist älter.** Bei schnellem Wachstum kann sich das Urteil ändern: NVDA ohne Umsatz-Quartale ergibt 94 statt 131 $ und „Teuer“ statt „Fair bewertet“. Die Konfidenz ist dann immer „niedrig“, und der Vorbehalt steht direkt beim Urteil.
- **Strengere Folge bei INTU:** Fehlen dort neuere Quartale von DCF-Größen, sperrt die Schuldenlücke den inneren Wert. Die Schulden zum Geschäftsjahresende 2026 sind für sich nicht vollständig bekannt, und ohne DCF-Bezug misst die Prüfung am niedrigeren Börsenwert.
- **14 von 4.000 Zufallsfällen:** Wird nur ein Teil des Finance Leasings gemeldet, fehlt der andere ohne Kennzeichen. In 8 weiteren Fällen mit Status „Näherung“ wird Leasing doppelt gezählt. Beides bestand schon vorher.
- **Höchstabzüge** sind Setzungen, siehe Abschnitt 1.
- Auflagen 5 und 6 des Abschlussaudits sind nicht Teil dieser Änderung.
