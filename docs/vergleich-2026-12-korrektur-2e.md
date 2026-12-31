# Vorher/Nachher: Audit 2E – Schuldensperre, Konfidenz, Periodenkonsistenz (Dezember 2026)

Umgesetzt sind die vier Auflagen des Abschlussaudits. Ausgangsstand ist `2397acc` (2D). Beide Stände rechnen mit denselben, unveränderten Fixtures (Datenstichtag 06.12.2026). Rohwerte: `vergleich-2026-12-korrektur-2e-vorher.json` und `…-nachher.json`.

Nicht geändert: RONIC, Marktrisikoprämie, Margen- und Wachstumsannahmen, Bewertungsstichtag-Konvention (M8). Keine Regel wurde an bisherige Ergebnisse angepasst.

Die Umsetzung besteht aus zwei Schritten: den vier Auflagen (`0f79a66`, Abschnitte 1 bis 4) und der **Restprüfung** (Abschnitt 5). Die Restprüfung berichtigt drei Aussagen des ersten Schritts. Die betroffenen Stellen sind gekennzeichnet.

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
- Nettoverschuldung, Ansprüche und Aktienzahl werden mit der neuesten Bilanz verglichen und beziffert. *Überholt durch die Restprüfung:* Bei wesentlicher Veränderung oder fehlender Vergleichbarkeit gibt es kein Urteil mehr, und der Vergleich umfasst auch Umsatz, Ergebnis und Cashflow (Abschnitt 5.3).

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
| XOM | Konfidenz | 1,42 niedrig | 1,17 niedrig | Restprüfung: operatives Ergebnis nie gemeldet, aus dem Vorsteuergewinn hergeleitet (0,25) |
| HLNE | Zeile „Wert je Aktie“ | „÷ NaN Mio. Aktien“ | „Aktienzahl nicht ermittelbar“ | N5 |

Das KGV von O ist trotz der Berichtigung nur bedingt aussagekräftig: Abschreibungen auf Immobilien drücken den Gewinn, maßgeblich ist P/FFO.

## 3. Tests

- `tests/audit-2e.test.mjs`, erster Schritt: 23 neue Tests. An der Engine von `2397acc` schlagen 22 fehl. Einer besteht dort: das NVDA-Gegenbeispiel, denn es belegt eine Eigenschaft des unveränderten Modells. Ein Teil der übrigen scheitert dort schon daran, dass neue Felder fehlen.
- `npm test`: nach dem ersten Schritt 229 von 229 (vorher 206 von 206), nach der Restprüfung 245 von 245.
- Restprüfung: 15 weitere Tests in `tests/audit-2e.test.mjs` und ein Zufallstest in `tests/schulden-zufall.test.mjs`. An der Engine von `0f79a66` schlagen 14 der 16 fehl. Die übrigen sind Gegenproben: Fehlende Nebengrößen sperren das Urteil auch jetzt nicht, und die Texte von README und Doku werden dort nicht geprüft.

Angepasste ältere Testaussagen:

| Test | Anpassung | Grund |
|---|---|---|
| 2D, C3 (O) | Gewinn endet 2026-09-30 statt 2025-12-31 | Die alte Aussage hielt den Befund N2 fest |
| 2D, `noDebtNumber`; 2C, M9b | auch der Posten „Wesentliche Schuldenlücke“ gilt als Schuldenabzug | N4: Die Sperre ist der einzige Posten |
| 2C, M7 (PLTR) | der Abzug der Lücke selbst bleibt 0,25, der Posten beträgt 1 | N4: Der Vergleich über EV/Umsatz fehlt |
| 2E, DCF auf Geschäftsjahresbasis (KO) | Urteilstext „Innerer Wert nur zum 31.12.2025 berechenbar“ | Restprüfung: KO ist seither wesentlich verändert, also kein Urteil |
| 2E, neue Verschuldung seit dem Geschäftsjahr | MCD statt KO | Restprüfung: KO ist schon ohne neue Schulden wesentlich verändert (Gewinn +12 %) und taugt nicht mehr als stabiler Ausgangsfall |
| Engine, Einheit/Stichtag (INTC, Minderheiten) | Eigenkapital-Tag inkl. Minderheiten zusätzlich entfernt | Restprüfung: Die Minderheiten folgen sonst aus den Eigenkapital-Tags |
| Engine, „Bereits im Cashflow“ (KO) | erfundene Ausschüttungen auch unterjährig | N2: Nur mit Jahreswerten rechnet das DCF auf Geschäftsjahresbasis |

## 4. Weitere Prüfungen

| Prüfung | 2D | `0f79a66` | nach der Restprüfung |
|---|---|---|---|
| Gegentests des Audits | 30 von 31 | 31 von 31 | 31 von 31 |
| 6.000 verschiedene zufällige Schuldenstrukturen: Schulden doppelt gezählt | 88 | 10 | 0 |
| dieselben: Leasing ohne Kennzeichen falsch | 250 | 172 | 0 |
| 77 historische Bilanzstände: Urteil aus Multiples trotz Schuldensperre | 8 | 0 | 0 |
| 1.245 Datenverluste (jeder Tag einzeln, ganz oder nur neuere Quartale): Konfidenz steigt | 56, davon 12 mit Stufenwechsel | 15, kein Stufenwechsel | 8, kein Stufenwechsel |
| 140 Fälle „neuere Quartale einer Stromgröße fehlen“: Konfidenz steigt | 13 | 0 | 0 |
| schrittweiser Datenverlust, 512 Kombinationen je Fixture (15 Fixtures): gesperrtes Urteil kehrt zurück | – | – | 0 |
| Konsistenz und Rückrechnung | 69 von 69 | 69 von 69 | 69 von 69 |
| Browser: 16 Fixture-Läufe, Anzeige gegen Rechenkern | 853 Abgleiche, 0 Abweichungen | 859 Abgleiche, 0 Abweichungen | 864 Abgleiche, 0 Abweichungen |
| Browser: 9 Szenarien mit fehlenden Daten | – | kein „NaN“, keine Konsolenfehler | kein „NaN“, keine Konsolenfehler |

> **Berichtigung (Zufallsfälle):** Der erste Stand dieses Dokuments nannte „4.000 zufällige Schuldenstrukturen“ mit 35 → 0 doppelten und 49 → 14 nicht gekennzeichneten Leasingfällen. Diese Zahlen sind überholt. Der Zufallsgenerator des Prüfskripts wiederholte sich nach 10.466 Zügen, die Fälle waren also großenteils dieselben, und tatsächlich blieben mehr Fehler offen. Der neue Test nutzt mulberry32, zählt nur verschiedene Fälle und prüft auch Finance Leases, von denen nur der kurzfristige Teil gemeldet ist.

Die 77 Bilanzstände messen nur den Mechanismus. Sie sind kein Backtest und keine Validierung der Urteile. Gegenüber 2D ändern sich nach der Restprüfung 14 Urteile (nach dem ersten Schritt 13). Neu ist TDG zum 29.03.2025: Dort fehlen in der Fixture Quartale, der Wert gilt nur zum 30.09.2024, und die Rückfallregel gibt kein Urteil aus. Für diese Prüfung wird auch die Einreichungsliste auf den damaligen Stand gekürzt, sonst meldet sie künstlich eine fehlende neuere Einreichung.

## 5. Restprüfung

Alle inneren Werte, Spannen, Multiples und Urteile der 15 vollständigen Fixtures und von `O-ergaenzt` bleiben gegenüber `0f79a66` unverändert. Einzige Änderung der Konfidenz: XOM 1,42 → 1,17.

### 5.1 Finance Leasing

| Muster | bisher | jetzt |
|---|---|---|
| `LongTermDebt` + höheres `DebtCurrent`, Status „Näherung“ | Leasing voll addiert, obwohl `DebtCurrent` den kurzfristigen Teil enthält | nur der langfristige Teil wird addiert; ohne gemeldete Aufteilung nichts, dafür ein Hinweis |
| nur der langfristige Teil gemeldet | kurzfristiger Teil fehlt ohne Hinweis | Mindestbetrag; fehlender Teil mit Schätzgröße (Höchstwert der letzten 3 Jahre) und Obergrenze ausgewiesen, nicht addiert |
| nur der kurzfristige Teil gemeldet | Leasing ganz ignoriert | ebenso |

Keine der Fixtures enthält die getrennten Tags. `tools/make-fixture.mjs` sortierte sie bisher aus; die Liste ist ergänzt, die Fixtures wurden nicht neu abgerufen.

### 5.2 Datenlücken

> **Berichtigung (fehlende Tags):** Der erste Stand sagte, ein in allen Jahren fehlender Tag sei nicht von einem Unternehmen ohne diesen Posten zu unterscheiden. Das war zu weit gefasst. In 7 der 15 Fälle ließ sich die Lücke aus anderen gemeldeten Größen erkennen oder sogar exakt schließen.

- **Minderheiten** folgen aus der Definition: Eigenkapital inkl. Minderheiten − Eigenkapital der Aktionäre, gleicher Stichtag. Voraussetzung ist, dass die Gleichung an allen prüfbaren Stichtagen des Unternehmens aufgeht (KO, INTC, XOM). Bei BRK-B und F geht sie nicht überall auf, dort wird nichts hergeleitet. Bei INTC ging es um 16,6 Mrd. $: Ohne den Tag stieg der Wert bisher unbemerkt von 14,4 auf 17,5 $.
- **Gekennzeichnet, nicht geschätzt:** Rest der Bilanzgleichung, Vorzugsaktien ohne Buchwert, hergeleitete Vorzugsdividenden, aus dem Vorsteuergewinn hergeleitetes operatives Ergebnis, Jahre mit Gewinn ohne Umsatz. Der Abzug folgt den vorhandenen Mustern.
- **Zinserträge:** Barmittel allein belegen keine Zinserträge. Ausdrücklich 0 → kein Abzug. Nicht gemeldet und Bestand bis 5 % des Börsenwerts → „unwesentlich“, kein Abzug. Darüber → Abzug nach der möglichen Doppelzählung, beschriftet als nicht nachgewiesen. Fehlen nur neuere Quartale, gilt die Regel für veraltete Größen; ein zweiter Abzug entsteht nicht.

### 5.3 Rückfall auf das Geschäftsjahr

Der Rückfall ist periodengleich, aber bei schnellem Wandel überholt. Ohne einzelne Quartale wich der Wert bei NVDA um −28 %, PLTR −52 %, KO −27 % und INTC −18 % vom vollen Wert ab oder entfiel ganz (INTC).

**Regel:** Rechnet das Modell für den inneren Wert auf Geschäftsjahresbasis und ist seither eine wesentliche Veränderung nachgewiesen **oder** die Entwicklung nicht belastbar beurteilbar, lautet das Urteil „Nicht belastbar bewertbar“, ohne Ersatzurteil aus den Multiples. Der Wert bleibt mit Spanne, Stichtag, Alter und bekannten Veränderungen als historischer Wert sichtbar. Kerngrößen, Maßstäbe und Ausnahmen stehen in der README.

Die Schwelle von 10 % (vorhandene Konstante `DEBT_GAP.max`) und die Hälfte-Regel für Werte nahe null sind eine **dokumentierte, empirisch nicht validierte Heuristik**.

| Fixture ohne neuere Quartale einer DCF-Größe | Wert GJ statt TTM | bisher | jetzt | Grund |
|---|---|---|---|---|
| NVDA | 94,0 statt 130,9 $ | „Teuer“ | kein Urteil | Umsatz +40 %, Gewinn +61 % |
| PLTR | 11,0 statt 22,7 $ | „Deutlich teuer“ | kein Urteil | Umsatz +63 %, Gewinn +126 % |
| KO | 33,0 statt 45,4 $ | „Deutlich teuer“ | kein Urteil | operatives Ergebnis +11 %, Gewinn +12 % |
| INTC | 11,8 $ oder kein Wert statt 14,4 $ | „Deutlich teuer“ | kein Urteil | Umsatz +13 %, Gewinn und operatives Ergebnis |
| XOM | 85,7 statt 84,8 $ | „Deutlich teuer“ | kein Urteil | Gewinn −12 %, neueste Einreichung fehlt in den Daten |
| O (Dividenden) | 72,6 statt 71,7 $ | „Fair bewertet“ | kein Urteil | Gewinn +28 %, Dividende nicht vergleichbar |
| MCD, DECK: nur Nebengröße fehlt | 162,4 / 158,7 $ | wie voll | Urteil bleibt, „niedrig“ | alle Kerngrößen stabil (höchstens 7 %) |
| MCD, DECK: Kerngröße fehlt | 162,4 / 158,7 bis 164,1 $ | wie voll | kein Urteil | Entwicklung nicht beurteilbar |

**Datenverlust gibt ein gesperrtes Urteil nie zurück.** Geprüft an 9 Datengruppen in allen 512 Kombinationen je Fixture. Dabei fiel ein Fehler der ersten Fassung auf: Fehlten bei JPM alle ausgewerteten Größen, galt der Jahresabschluss wieder als aktuell, weil die Fixture keine Einreichungsliste hat. Jetzt genügt als Beleg für neuere Zahlen auch eine andere Stromgröße oder das Deckblatt eines 10-Q.

Das Bankenmodell (JPM) rechnet mit dem neuesten Buchwert und dem ROE der Geschäftsjahre. Fehlen dort nur Gewinn-Quartale, ist das kein Rückfall, und Wert und Urteil bleiben gleich.

### 5.4 Deployment

> **Berichtigung (Cloudflare):** Die README sagte, jeder Push löse ein Deployment aus. Laut Cloudflare-Doku geht nur der im Dashboard eingestellte Produktionsbranch live, andere Branches bauen eine Vorschau. Welcher Branch für dieses Projekt eingestellt ist, wurde nicht geprüft, weil es nur im Dashboard steht. Die Build-Pfade der bisherigen Läufe sprechen für eine Vorschau, sind aber keine Bestätigung.

## 6. Verbleibende Einschränkungen

- **8 von 1.245 Datenverlusten erhöhen die Konfidenz noch leicht**, höchstens um 0,12 Punkte und ohne Stufenwechsel. Die Vorgabe „Datenverlust erhöht nie die Punkte“ ist hier nicht vollständig erfüllt:

| Fall | Anstieg | warum offen |
|---|---|---|
| KO ohne `CommercialPaper` | +0,12 | kein Beleg; die Schätzgröße der Schuldenlücke fällt mit der Historie |
| XOM ohne Pensionsverbindlichkeit | +0,07 | kein Beleg; sieht aus wie ein Unternehmen ohne Pensionen |
| INTC ohne kurzfristige Wertpapiere | +0,06 | Ersatz-Tag umfasst auch langfristige Wertpapiere; das ist zulässig (NVDA und KO melden nur ihn) und belegt keine Lücke. Der Wert steigt dadurch |
| KO, NVDA ohne Zinserträge | +0,04 / +0,01 | Bestand bis 5 % des Börsenwerts, als unwesentlich gekennzeichnet |
| TDG ohne kündbare Minderheiten | +0,01 | gekennzeichnet; 85 Mio. $ sind 0,1 % des Börsenwerts |
| MCD ohne Finance Leasing | +0,01 | kein Beleg |
| XOM ohne Quartale der Aktienzahl | +0,01 | Höchstabzug für die Aktienbasis gilt schon |

- **Fehlt der innere Wert aus einem anderen Grund** (z. B. Capex in keinem Jahr gemeldet), stützt sich das Urteil weiterhin auf die Multiples, mit niedriger Konfidenz. Die Restprüfung ändert das nicht.
- **Strengere Folge bei INTU:** Fehlen dort neuere Quartale von DCF-Größen, sperrt die Schuldenlücke den inneren Wert. Die Schulden zum Geschäftsjahresende 2026 sind für sich nicht vollständig bekannt, und ohne DCF-Bezug misst die Prüfung am niedrigeren Börsenwert.
- **Kein Urteil nach verspäteten Daten:** Liegt eine neuere Einreichung vor, deren Zahlen die SEC-Schnittstelle noch nicht liefert, und fällt das TTM dadurch auf das Geschäftsjahr zurück, gibt es bis zur Aktualisierung kein Urteil.
- **Höchstabzüge und Schwellen** sind Setzungen, siehe Abschnitte 1 und 5.3. Variante C (fehlende Nebengrößen schätzen) steht nur als mögliche spätere Verbesserung in der README.
- Auflagen 5 und 6 des Abschlussaudits sind nicht Teil dieser Änderung.
