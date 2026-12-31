# Vorher/Nachher-Vergleich zu Audit 2I

- **Vorher:** Stand `d4c760e`. **Nachher:** Stand nach Audit 2I.
- **Daten:** 24 Fixtures (davon 2 planmäßig abgelehnt: BABA, CNI) und nachgestellte Fälle auf Basis der KO-Fixture.
- **Kein Live-Vergleich:** Die gespeicherten Daten der 74 Unternehmen aus dem Bericht 2F–2H lagen nicht mehr vor, und ein neuer Abruf war aus der Testumgebung nicht möglich (SEC 403, Yahoo 429).
- Keine Schwelle, kein Modellparameter und keine Bewertungsmethode wurde geändert. Es wird nichts umgerechnet.

## Korrigierte Fehler

| Punkt | Fehler | Korrektur |
|---|---|---|
| A | Beträge, die nur in Fremdwährung gemeldet sind, gingen als Dollar in Schulden, Finance Leases und Liquidität ein | Ein solcher Betrag belegt nur, dass es den Posten gibt. Er widerlegt eine Null, sonst wirkt er nicht |
| B | Ein ungültiger risikofreier Zins (z. B. 0) wurde durch 4,25 % ersetzt, aber als „FRED DGS10“ angezeigt, ohne Abzug; Yahoo wurde nicht gefragt | Eine Gültigkeitsprüfung für Quellenwahl, Rechnung, Anzeige, Warnung und Abzug |
| C | Ohne Treffer beim eigenen Ticker belegte die Börse eines anderen Wertpapiers die Kurswährung USD; die Kopfzeile zeigte immer die erste Börse | Nur die eindeutige Börse des eigenen Tickers zählt, auch in der Kopfzeile |

## Nachgestellte Fälle

Beträge in Mrd., Kurse der KO-Fixture, sofern nichts anderes steht.

| Fall | vorher | nachher |
|---|---|---|
| A1: langfristig 30 USD, fällig 2 USD, kurzfristige Kredite und `DebtCurrent` je 3 EUR | Schulden 33 „vollständig“, Deutlich teuer | mindestens 32, kurzfristiger Teil unbekannt, Nicht belastbar bewertbar |
| A2: langfristig 30 USD, fällig 0,1 USD, `DebtCurrent` 3 USD, Kredite 3 EUR | 33,1 | 33,0 (EUR-Betrag nur als Hinweis) |
| A3: wie A1 ohne `DebtCurrent` | 35 | wie A1 |
| Cash 3 EUR, kein Dollarwert, Kurs unverändert | 3 als Dollar, Deutlich teuer, Konfidenz mittel | offen, Deutlich teuer, Konfidenz niedrig |
| wie zuvor, Kurs 67 $ | Widersprüchlich | Nicht belastbar bewertbar: Je nach Bestand wäre es „Widersprüchlich“ oder „Fair bewertet“ |
| Finance Leases 1 EUR | als Dollar behandelt | vorhanden, Höhe in US-Dollar unbekannt |
| FRED meldet 0, Yahoo 4,2 % | 4,25 % „FRED DGS10“ | 4,20 % „Yahoo ^TNX“ |
| beide Zinsquellen 0 | 4,25 % „FRED DGS10“, Konfidenz mittel | 4,25 % „Standardwert“, Konfidenz niedrig |
| Ticker nicht in der SEC-Liste (nur OTHER/NYSE), keine Kurswährung, Yahoo und Stooq | USD abgeleitet, Deutlich teuer | Währung unbekannt, kein aktuelles Urteil |
| Kopfzeile, Listen OTHER/Nasdaq und KO/NYSE | Nasdaq | NYSE |

## Offene Liquidität: wann ein Urteil bleibt

Cash nur in EUR, bilanzielle Obergrenze 33,3 Mrd. $:

| Kurs | ohne den Bestand | mit der Obergrenze | Ergebnis |
|---|---|---|---|
| Kurs der Fixture | Deutlich teuer | Deutlich teuer | Urteil bleibt |
| × 0,70 | Teuer | Fair | gesperrt |
| × 0,50 | Fair | Fair | Urteil bleibt |
| × 0,38 | Fair | Günstig | gesperrt |
| × 0,33 | Günstig | Deutlich günstig | Urteil bleibt |

**Mehr Liquidität erhöht den Wert nicht immer.** Sobald die Zinserträge höchstens 10 % des Bestands ausmachen, werden sie vom Cashflow abgezogen, und der Wert springt nach unten. Diese Logik ist unverändert. In einem nachgestellten Fall mit festem Kurs:

| Bestand (Mrd. $) | Wert pessimistisch / Basis / optimistisch | Urteil |
|---|---|---|
| 13 | 33,39 / 48,30 / 58,95 | Günstig |
| 14,866 | 33,82 / 48,73 / 59,38 | Günstig |
| 14,869 | 32,93 / 47,58 / 58,04 | Fair bewertet |
| 18 | 33,65 / 48,30 / 58,76 | Günstig |

Gleiche Ergebnisse an beiden Enden genügen deshalb nicht. Geprüft werden auch alle Umschaltpunkte dazwischen (1 $ darunter, genau, 1 $ darüber), jeweils mit vollständiger Neuberechnung. Wechselt die Richtung, gibt es kein Urteil, auch bei einer Wirkung unter 5 %.

In 45 Zufallsfällen (41 Urteile, 4 Sperren) drehte kein freigegebenes Urteil bei einem Bestand zwischen 0 und der Obergrenze.

## Fixtures

Alle 24 Fixtures, je einmal mit und ohne gemeldete Kurswährung: 23 identisch. Einzige Abweichung ist XOM: Die Börse wechselt intern von `undefined` zu `null`, weil die Ticker- und Börsenlisten dieser Fixture leer sind. Anzeige, Wert und Urteil sind gleich.

Keine Fixture enthält Liquidität, die nur in Fremdwährung gemeldet ist. Der Vergleich belegt also fehlende Nebenwirkungen, nicht die Wirkung der neuen Regel; diese prüfen die Tests.

## Geänderte Testerwartung

`tests/audit-2f.test.mjs`, „Z1-Nachtrag: anderer Stichtag oder andere Einheit“, nur die EUR-Zeile: bisher „unvollständig, mindestens 35“, jetzt „vollständig, 33“ (30 langfristig + `DebtCurrent` 3, beide in USD). Die 35 enthielt den EUR-Betrag als Dollar. Die Zeilen zum anderen Stichtag sind unverändert.

## Tests gegen den alten Stand

| Datei | auf `d4c760e` |
|---|---|
| `tests/audit-2i.test.mjs` (47) | 37 scheitern: 25 an einer falschen Aussage, 12 brechen ab, weil es die neuen Prüfgrößen dort nicht gibt. 10 bestehen: 9 Gegenproben und die unveränderte Zinsschwelle |
| `tests/schulden-zufall.test.mjs` (6) | 2 der 3 neuen Modi scheitern. Der Modus mit widersprüchlichem `DebtCurrent` besteht auch dort, ebenso die 3 bisherigen |

## Grenzen und offene Befunde

- Die bilanzielle Obergrenze ist grob, weil darin auch Forderungen und Vorräte stecken. Sie kann mehr Urteile sperren als nötig.
- Unternehmen, die einzelne Posten nur in Fremdwährung melden oder deren Ticker in der SEC-Liste fehlt, können ihr bisheriges Urteil verlieren. Das ist beabsichtigt. Wie viele es betrifft, ist ohne Live-Vergleich offen.
- **Nicht behoben:** Eigenkapital und Zinsaufwand, die nur in Fremdwährung gemeldet sind, gehen weiter als Dollar ein. Operating Leases nur in Fremdwährung erscheinen als „nicht gemeldet“.
