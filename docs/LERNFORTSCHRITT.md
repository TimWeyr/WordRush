# Lernfortschritt auf Karte und in Statistik

„Statistik“ zeigt im Universum alle Planeten und auf einem Planeten dessen Monde.
Aus den Einstellungen öffnet sich die Übersicht des aktuellen Universums.
Ein Balken öffnet die nächste Ebene. Ein Klick auf eine Runde, „Level spielen“ oder
„Mond spielen“ öffnet den gewohnten Startdialog. „Abbrechen“ erhält die Auswahl.
Auf dem Touchscreen geht es mit einem Wisch vom linken Rand nach rechts eine Ebene
zurück. Loslassen, sobald der Pfeil mintgrün ist, oder zum Abbrechen zurückziehen.
Im Startdialog schließt die Geste nur die Vorschau. Auf der obersten Ebene führt
sie zur Karte.
Neue Einzelstarts verwenden zusätzlich zu `item` den Parameter `single=1`.
Bei alten Links bleibt das Item der Einstiegspunkt ins Kapitel.

## Zählweise

Ein Begriff ist ein Antwort-Item in genau einer Runde. Corrects und Distraktoren
zählen, Base und Why sind ausgenommen. Dasselbe Wort in einer anderen Runde
ist eine andere Zuordnung. Der Nenner umfasst die heute verfügbaren
Antworten der veröffentlichten WordRush-Runden mit Base.

| Anzeige | Regel |
| --- | --- |
| Neu | Noch kein zuordenbares Ergebnis |
| Gespielt | Mindestens ein Ergebnis, inklusive Lernmodus und verpasster Objekte |
| Sicher | Zwei richtige aktive Shooter-Entscheidungen in Folge |
| Üben | Letzte aktive Shooter-Entscheidung war falsch |

„Sicher“ und „Üben“ sind Teilmengen von „Gespielt“. Ein richtiger Versuch nach
einem Fehler verlässt „Üben“. Ein weiterer richtiger Versuch führt zu „Sicher“.
Farbgestützte Versuche und verpasste Objekte ändern die aktive Serie nicht.
Mit „Vorher kurz einblinken“ zählen Treffer als farbgestützt (`game_mode` `lernmodus`),
Fehler dagegen wie im Shooter.
Der Zeitraffer zeigt Tagesendstände für den aktuellen Katalog in Europe/Berlin.
Ältere Ergebnisse bilden den Anfangsstand vor 30 Tagen. Er ist kein Archiv früherer
Katalogversionen. In der Startvorschau steht immer der aktuelle Stand.

Ein Punkt auf der Karte steht für eine Runde. Gold hat Vorrang, sobald eine Antwort
Übung braucht. Mint bedeutet, dass alle Antworten der Runde sicher sind. Die Bögen
zeigen die Anteile der einzelnen Antworten. Die Rückkehr zeigt den letzten
abgeschlossenen Durchlauf mit der Zahl der tatsächlich richtigen Entscheidungen.

## Datenweg

Die Migration für `public.wordrush_progress` wird vor dem Frontend benötigt.
Die Funktion arbeitet als Aufrufer unter RLS und filtert auf `auth.uid()`.
Sie nimmt keine fremde Benutzerkennung entgegen. Gäste verwenden ausschließlich
die freien Runden und ihre eigenen Ergebnisse im laufenden Tab.

| Aufruf | Rückgabe |
| --- | --- |
| `wordrush_progress(universum)` | Ein Summensatz je aktivem Planeten |
| `wordrush_progress(universum, planet)` | Ein Summensatz je spielbarer Runde dieses Planeten |
| `wordrush_progress(universum, null, true)` | Rundennamen und tägliche Zustände für die Statistik |

Die Tupel sind in `src/logic/orbitProgress.ts` definiert. Das Spiel lädt den Verlauf
erst beim Öffnen der Statistik. Während der Wiedergabe erfolgen keine weiteren
Datenbankaufrufe. Die Karte wartet nicht auf die Abfrage. Eine abgeschlossene
Übertragung der Spielzüge aktualisiert eine bereits geöffnete Karte.
Die Datenbank berechnet Summen beim Abruf. Bei steigender Last Laufzeit und
Ausführungsplan erneut prüfen.

`npm test` prüft unter anderem die Tagesgrenzen, die Zustände und Einzelstarts.
`npm run test:visual` prüft die Navigation mit isolierten Beispieldaten.

## Belohnungen am Konto

Tagesmissionen, besiegte Endgegner und die Auswahl im Hangar liegen im Browser und,
mit Anmeldung, in `wordrush_rewards` und `wordrush_loadouts`. `rewardSync.ts` gleicht
beide nach der Anmeldung, nach jeder Belohnung und bei wiederkehrendem Netz ab.
Tage und Siege kommen nur hinzu. Bei der Auswahl gilt die neuere. Fehlen die Tabellen
oder das Netz, bleibt alles auf dem Gerät und wird beim nächsten Abgleich übertragen.
Gäste behalten ihre Belohnungen nur auf dem Gerät.
