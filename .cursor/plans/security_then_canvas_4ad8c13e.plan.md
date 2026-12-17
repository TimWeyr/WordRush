---
name: WordRush modernization
overview: WordRush schrittweise auf ein höheres technisches, architektonisches und visuelles Niveau bringen, ohne Spielidee oder bestehende Funktion zu verlieren. Die sechs Architekturentscheidungen liegen in den bestehenden Phasen, jede nur einmal. Zuerst Baseline, Rechte und Tests, dann Session und Lernregeln, danach Performance, freigegebene Gestaltung und Navigation. 0001, 0002 und die Admin-Zeile des Besitzers sind seit dem 16.12.2026 auf wordRush live, ohne Preview-Branch. Der Client speichert noch direkt. 0000 und der Seed bleiben von der Produktion fern.
todos:
  - id: phase-0-baseline
    content: "Ausgang festhalten: Screenshots, Framezeiten, Bundle, Query-Zahl, vollständiges Grant-Inventar. Schema-Baseline 0000 nur für frische Branches, auf Produktion als bereits angewendet markieren. Repräsentativen Seed, nicht den Produktivbestand."
    status: pending
  - id: phase-1-security
    content: "Entscheidung 1. 0001/0002 korrigieren. TRUNCATE von anon und authenticated entziehen. RPCs als INVOKER mit is_editor(), uuid, font_size, echter Item-Spalte, Payload-Schutz und updated_at-Konflikt. Schreibmodul nur für den Editor. Generierte Typen für die fünf Inhaltstabellen. Live-Umschaltung als eigene Deployments."
    status: pending
  - id: phase-2-tests
    content: "Entscheidung 5, Leseseite, und Charakterisierung für Entscheidung 6. Vitest für Nutzlast, Kollision, Winkel, Punkte, Streak über den Rundenwechsel, Schild, Lernmodus-Faktor. CI. Galaxie-Ladefehler mit Erneut-versuchen."
    status: pending
  - id: phase-3-libraries
    content: "Eigener Strang, ein Commit pro Sprung. jsPDF dynamisch, dann TypeScript, supabase-js, Router, Vite, ESLint 10. React 19 nur als Spike mit schriftlichem Go oder No-Go."
    status: pending
  - id: phase-4-review
    content: "Zweites Audit. Nur Korrektheit, Leaks, Races und Typdrift, die keine der sechs Entscheidungen vorwegnimmt. Router, Kamera, Session und Modusregeln bleiben den späteren Phasen."
    status: pending
  - id: phase-5-session
    content: "Entscheidungen 3 und 6 in einem Schnitt. Session außerhalb von React. Regeln liefern correct, incorrect, bonus. Renderer setzt Farben. Max-Punkte nur noch über calculateMaxPossibleScore. Streak und Schild bleiben rundenübergreifend."
    status: pending
  - id: phase-6-perf
    content: "Messziele und DPR-Deckel auf der neuen Session, bevor die Zeichenfläche schärfer wird. Entscheidung 4 hier nur als Budget, Umsetzung erst in der Grafikphase."
    status: pending
  - id: phase-7-concept
    content: "Zwei bis drei interaktive Prototypen außerhalb der Spielengine, parallel zu Phase 1 nach den Screenshots. Klickbare Galaxie, Planet, HUD mit correct, incorrect, bonus. Kein Spielcode, bevor eine Richtung freigegeben ist."
    status: pending
  - id: phase-8-visual
    content: "Entscheidung 4 einmal umsetzen, HUD liest den Schnappschuss aus Phase 5. Danach die freigegebene Richtung. Framezeiten gegen Phase 6."
    status: pending
  - id: phase-9-nav
    content: "Entscheidung 2. Spielnavigation über den BrowserRouter. Touch, Resize, Drehung, Hintergrund-Tab. 390 und 1280, beide Modi."
    status: pending
  - id: phase-10-close
    content: "Regression gegen die Baseline. Screenshots, Performance, Rollenmatrix, Roundtrip, beide Modi, PDF, Zurück-Pfad. Alten Schreibweg erst danach entfernen."
    status: pending
isProject: false
---

# WordRush auf das nächste Qualitätsniveau

Ziel ist eine technisch, architektonisch und visuell hochwertigere Anwendung bei gleicher Spielidee und gleichen Lernfunktionen. Bestehender Code ist kein Qualitätsmaßstab. Jede Änderung bleibt ein eigener, rücknehmbarer Schritt.

Die Review-Antworten vom 16.12.2026 und die drei Korrekturen darunter gelten weiter. [AUDIT.md](AUDIT.md) beschreibt den August-Stand und wird erst im Abschluss ersetzt. Die sechs Architekturentscheidungen ersetzen keine Phase. Sie legen fest, welche Phase den jeweiligen Schnitt genau einmal macht.

```mermaid
flowchart TD
  p0[Phase0 Baseline]
  p1[Phase1 Befehl und Rechte]
  p2[Phase2 Tests und Leseergebnis]
  p3[Phase3 Bibliotheken]
  p4[Phase4 Review ohne Vorgriff]
  p5[Phase5 Session und Lernregeln]
  p6[Phase6 Performance und DPR-Budget]
  p7[Phase7 Entwuerfe]
  p8[Phase8 Grafik auf der Kamera]
  p9[Phase9 URL ist der Bildschirm]
  p10[Phase10 Abschluss]
  p0 --> p1 --> p2 --> p4 --> p5 --> p6 --> p8 --> p9 --> p10
  p0 --> p3
  p2 --> p3
  p0 --> p4
  p0 --> p7
  p7 --> p8
  p6 --> p8
```

Die frühere Performance-Phase rückt hinter die Session, sonst misst sie eine Engine, die danach noch einmal auseinandergebaut wird. Die Entwürfe bleiben parallel und starten mit den Screenshots aus Phase 0. Grafikcode wartet auf die freigegebene Richtung und auf das Framezeit-Budget.

## Die sechs Entscheidungen, je einmal

**1. Eine Runde ist ein Befehl an die Datenbank.** Phase 1. Der Browser schickt das Aggregat, Postgres prüft Rolle, genau eine Base und `updated_at`. Kein zweites Schreibmodell im Review und kein nochmaliger Payload-Mapper in der Grafikphase.

**2. Die URL ist der Bildschirm.** Phase 9. Galaxie, Planet und Spiel gehören zum vorhandenen `BrowserRouter` in [src/App.tsx](src/App.tsx). Das Review dokumentiert die heutige `useState`-Union, baut sie aber nicht halb auf Routen um.

**3. Die Spielsession gehört React nicht.** Phase 5, zusammen mit Entscheidung 6. React mountet die Fläche und liest einen Schnappschuss für Punkte, Leben, Frage und Rückmeldung. Nicht vorher im Review aus [src/components/Game.tsx](src/components/Game.tsx) herausschneiden und in der Grafikphase noch einmal.

**4. Die Welt liegt in logischen Pixeln.** Budget in Phase 6, Umsetzung einmal am Anfang von Phase 8. Layout, Kamera, Eingabe und Treffer bleiben CSS-Pixel. Der Puffer ist höchstens doppelt so dicht und geht herunter, wenn die Framezeit reißt. Phase 8 baut keine zweite Maßstabslogik.

**5. Laden ist ein Ergebnis, Schreiben liegt beim Editor.** Leseseite in Phase 2, auf dem einen Galaxie-Pfad. Schreibseite in Phase 1: die RPC-Aufrufe leben in einem Modul, das Spiel und Galaxie nicht importieren. Generierte Typen für die fünf Inhaltstabellen entstehen in Phase 1 aus der Baseline und ersetzen dort die handgeschriebenen Zeilentypen. Kein zweiter Typengenerator im Review. `free_tier` bleibt eine clientseitige Spielregel.

**6. Lernlogik und Spielmechanik sind getrennt.** Charakterisierung in Phase 2, Umsetzung in Phase 5, zusammen mit der Session. Heute verzweigt [src/logic/ShooterEngine.ts](src/logic/ShooterEngine.ts) an vielen Stellen auf `lernmodus`: Farbkodierung, zehn Prozent Punkte, Reaktionsbonus, Explosionsfarben, und sie liest `learningState.difficultyScaling` für die Geschwindigkeit. [src/components/Game.tsx](src/components/Game.tsx) schreibt Versuch und Punktestand nach der Runde nach [src/logic/LearningStateManager.ts](src/logic/LearningStateManager.ts) und berechnet die maximale Punktzahl noch einmal selbst, obwohl [src/utils/ScoreCalculator.ts](src/utils/ScoreCalculator.ts) `calculateMaxPossibleScore` schon dieselbe Formel hat. Neu meldet die Engine Fakten: eingesammelt, abgeschossen, verfehlt, Reaktionszeit, Reihenfolge. Eine reine Regelfunktion liefert semantische Ergebnisse `correct`, `incorrect` und `bonus`, dazu Punkte, Geschwindigkeitsfaktor und die Speicherereignisse. Die konkreten Farben setzt der Renderer aus diesen Ergebnissen. Bewegung, Kollision, Laser und der Schild als Zustand des Schiffs bleiben Mechanik. Die maximale Punktzahl gibt es nur noch in `calculateMaxPossibleScore`. `ProgressProvider` und localStorage bleiben. Der Lernstand zieht nicht auf den Server um. Streak und Schild überleben den Rundenwechsel. `loadRound` setzt sie heute bewusst nicht zurück. Phase 2 testet das, Phase 5 erhält es.

Was an den guten Grenzen bleibt: `ShooterEngine` als Simulationsklasse, `GameLoop` mit gedeckeltem Zeitschritt, die Inhaltshierarchie, Canvas 2D, die Lernmodusfarben `#00ff88` und `#ff3333` als Bedeutung.

## Regeln für die ganze Strecke

- `0000_baseline.sql` und `seed.sql` laufen nicht auf `wordRush`. Die Tabellen und die Inhalte sind schon dort. `0001` und `0002` sind am 16.12.2026 direkt eingespielt, nachdem die Rollenprüfung ohne Branch als tragfähig galt.
- Lesen für Gäste bleibt offen. `free_tier` filtert weiter im Client, weil die Galaxie gesperrte Inhalte zählt. Zeilen per RLS zu verstecken ist ein späterer Produktschnitt.
- Neuladen stellt Punkte, Laser und Flugobjekte nicht wieder her. Die URL öffnet den Bildschirm, die Runde startet neu.
- Ein RPC-Fehler startet keinen zweiten Schreibversuch über Delete-then-insert. Der Entwurf bleibt auf dem Bildschirm.
- 58 veröffentlichte Runden ohne Items (`game = sw`) werden nicht gelöscht und nicht still mit dem Seed vermischt.
- `waveDuration` wird nicht pauschal umgerechnet. Kapitel enthalten `3` und `30000`, Runden überwiegend `3` oder leer.
- Farbkaskade Universum, Thema, Kapitel und die Lernmodusfarben bleiben Bedeutung, auch wenn die Darstellung neu wird.
- Vorher-Nachher liegt unter `docs/modernization/`: Baseline, dann ein kurzer Abschluss pro Phase.
- Eine Phase, die eine Entscheidung umsetzt, ändert das sichtbare Spielverhalten nicht, außer die Phase heißt ausdrücklich Grafik oder Navigation. Die Tests aus Phase 2 sind die Sperre dafür.

## Drei Korrekturen, die Phase 1 binden

**TRUNCATE.** RLS schützt nicht vor `TRUNCATE`. Das Recht liegt bei `anon` und bei `authenticated` auf allen fünf Inhaltstabellen. Phase 1 entzieht es beiden API-Rollen und `PUBLIC`. Danach wird das übrige Grant-Inventar geschrieben: `SELECT`, `INSERT`, `UPDATE`, `DELETE`, `REFERENCES`, `TRIGGER` für `anon`, `authenticated` und `service_role`. `service_role` bleibt unangetastet. `anon` behält `SELECT`. `authenticated` behält Zeilenschreiben nur dort, wo die Policy `is_editor()` gilt.

**Schema-Baseline.** [supabase/migrations/](supabase/migrations/) enthält nur `0001` und `0002`. Die Supabase-Migrationshistorie ist leer. Ein Preview-Branch baut das Schema aus den Migrationen und hat keine Produktivdaten. `0001` setzt bestehende Tabellen voraus und würde auf einem leeren Branch scheitern.

- Phase 0 legt `0000_baseline.sql` an: Schema-Dump der bestehenden Tabellen, ohne Daten.
- Auf Produktion wird `0000` nicht ausgeführt. Die Datei wird dort nur als bereits angewendet markiert, sonst versucht ein späteres `db push`, die Tabellen neu anzulegen.
- Der Branch führt `0000`, dann die korrigierten `0001` und `0002` aus.
- Dazu ein Seed nur für den Branch: ein Universum, ein Thema, ein Kapitel, eine Runde mit genau einer Base, einer richtigen und einer falschen Antwort, `font_size` 13.5, gesetztem Detailtext, eine Free-Tier-Runde und eine gesperrte Runde. Kein Abzug der 19.406 Produktiv-Items.

**Flag und gleichzeitiges Speichern.** `VITE_ATOMIC_WRITES` ist beim Build fest eingebacken. Ein Umschalten ohne neues Deployment gibt es nicht. Der Live-Wechsel ist eine Release-Folge:

1. Client ausliefern, der den RPC-Code enthält und weiter den alten Schreibweg nutzt.
2. Erledigt am 16.12.2026: `0001`, `0002` und die Admin-Zeile von weyrauch.tim@gmail.com liegen auf `wordRush`. Die beiden anderen Konten haben keine Schreibrolle.
3. Neuen Build mit eingeschaltetem Flag ausliefern.
4. Alten Weg erst im Abschluss entfernen, nach einem erfolgreichen Produktiv-Vergleich.

Zwei Editor-Tabs: `save_complete_item` erhält das `updated_at`, das der Editor geladen hat. Weicht die Zeile ab, bricht die Funktion ab, bevor sie Items löscht. Die Oberfläche behält den Entwurf und sagt, dass inzwischen gespeichert wurde. Ein zweiter Klick im selben Tab trifft auf den bestehenden `saving`-Zustand und schickt nicht noch einmal.

## Phase 0. Ausgangszustand

Sofort, bevor Verhalten oder Bild geändert wird.

- Screenshots: Galaxie, Planet, Spiel in beiden Modi, Start, Login. Breiten 390 und 1280. Ein helles und ein dunkles Kapitel. Das sind die Vorlagen für die Entwürfe und der Vorher-Stand der Grafikphase.
- Messung: Framezeit über eine Runde, Speicher über mehrere Runden, Größe des Hauptchunks, Anzahl der Queries beim Galaxie-Start. Referenz ist der Entwicklungsrechner plus ein emuliertes Telefonprofil. Echte Geräte folgen in Grafik und Navigation, sobald du sie zur Hand hast.
- Grant-Inventar der fünf Tabellen.
- Schema-Baseline und Branch-Seed.
- Kurzes Protokoll in `docs/modernization/baseline.md`.

Abnahme: Ein frischer Branch lässt sich aus `0000` plus Seed hochziehen, ohne Produktivdaten und ohne Schreibzugriff auf `wordRush`. Die Bilder und Zahlen liegen im Protokoll.

## Phase 1. Rechte und atomares Speichern

Kritisch. Das ist Entscheidung 1, plus der Schreibschnitt von Entscheidung 5. Das SQL ist auf `wordRush` aktiv. Der Client enthält den Befehlsweg in `src/infra/editor/`, schaltet ihn aber nur mit `VITE_ATOMIC_WRITES=true` ein. Ohne das Flag schreibt der Editor weiter direkt und darf das nur noch mit Rolle. Ein abgelehnter Befehl fällt nicht auf den alten Weg zurück.

SQL in [supabase/migrations/0001_rls_and_roles.sql](supabase/migrations/0001_rls_and_roles.sql) und [supabase/migrations/0002_atomic_round_rpcs.sql](supabase/migrations/0002_atomic_round_rpcs.sql), aufgesetzt auf `0000`:

- Zuerst `user_roles`, dann `is_editor()` und `is_admin()`, danach Policies. Beide Helfer bleiben `SECURITY DEFINER` mit festem `search_path`, Execute nur für `authenticated`.
- `TRUNCATE` weg bei `anon` und `authenticated`. Übrige Grants nach dem Inventar aus Phase 0 auf das Minimum setzen.
- Deine Admin-UUID trägst du selbst ein. Die Migration enthält nur die kommentierte Anweisung.
- RPCs als `SECURITY INVOKER`. `is_editor()` vor der ersten Änderung. Grants und Funktionskörper in einer Transaktion. Das heutige `COMMIT` vor den Grants wandert ans Ende.
- UUIDs als `uuid`, nicht `text`. Kein zweiter Unique-Index auf `(id, chapter_uuid)`: `rounds_id_key` erzwingt `id` schon global. Falsche Kapitelzuordnung ist ein Konflikt.
- Item-Spalte am echten Schema prüfen. Die handgeschriebenen Typen sagen `items.detail`, der Review hat beim Singular einen gesetzten Text verloren. Mapping in beide Richtungen auf den Namen, der in der Datenbank steht. `font_size` bleibt `double precision`.
- Leere Item-Liste oder nicht genau eine Base wird abgewiesen. `updated_at`-Konflikt ebenfalls, bevor etwas gelöscht wird.
- Aus `0000` die Typen für `universes`, `themes`, `chapters`, `rounds` und `items` erzeugen und im Payload-Mapper verwenden. Der Rest von `database.types.ts` bleibt bis zum Review liegen, damit nicht zwei Typquellen für dieselben fünf Tabellen entstehen.

Client in [src/infra/utils/SupabaseLoader.ts](src/infra/utils/SupabaseLoader.ts) und [src/infra/utils/JSONWriter.ts](src/infra/utils/JSONWriter.ts), Session über [src/infra/supabase/client.ts](src/infra/supabase/client.ts). Der Content-Client bleibt für Medien.

- `saveCompleteItem`, `deleteRound` und `copyRoundToChapter` kennen den RPC-Weg. Die Aufrufe liegen in einem Modul, das nur der Editor importiert. Spiel und Galaxie importieren es nicht.
- Ohne Flag bleibt der alte Weg. Fehlt die Funktion oder lehnt sie ab, gibt es eine Fehlermeldung und keinen Fallback.
- Einzelupdates an Universum, Thema und Kapitel bleiben direkte Writes und werden auf dem Branch mit einer Editor-Session geprüft, bevor Grants enggezogen werden.

Nicht hier: Galaxie-Fehlerzustand, Session-Schnitt, Modusregeln, Kamera, Router.

Abnahme auf dem Branch:

- Gast und abgelaufene Session: lesen ja, schreiben und beide RPCs nein. `TRUNCATE` als diese Rollen nein.
- Angemeldet ohne Rolle: keine Änderung, auch bei direktem RPC.
- Editor: Testrunde speichern, neu laden, Kopie löschen. Dieselbe Runde vorher und nachher gleich, inklusive `13.5` und Detailtext.
- Abbruch nach dem ersten Schreibschritt lässt den Ausgangsbestand stehen.
- Zweiter Tab mit veraltetem `updated_at` ändert nichts.
- Medienupload gilt nicht als Nachweis für Tabellenrechte.
- Der Spiel-Chunk importiert das Schreibmodul nicht.

## Phase 2. Tests, CI und der Galaxie-Lesepfad

Kritisch, direkt nach dem Client-Schnitt, bevor Majors und der Session-Schnitt mergen. Das ist die Leseseite von Entscheidung 5 und die Charakterisierung von Entscheidung 6. Die Regeln werden hier noch nicht verschoben.

- Vitest für die Nutzlast: Reihenfolge, leere Felder, `font_size` 13.5, Detailtext, genau eine Base, veraltetes `updated_at`. Dieselben Tests bleiben die Abnahme des Befehls, sie werden nicht in Phase 5 neu erfunden.
- Kollisionsgrenze: Radien 10, Treffer bei 17.99, keiner bei 18. Winkel, soweit die Funktion rein ist.
- Punkte und Streak so, wie die Engine sie heute rechnet: zehn Prozent im Lernmodus, Reaktionsbonus nur im Shooter, Schild ab Streak 5, Geschwindigkeit aus dem Lernstand. Diese Fälle muss Phase 5 unverändert bestehen lassen.
- Streak und Schild überleben `loadRound`. Ein bestandener Streak von 4 und ein aktiver Schild sind nach dem Laden der nächsten Runde noch da. Erst ein Fehltreffer oder der filmische Abflug setzt den Schild zurück, nicht der Rundenwechsel.
- CI: `npm ci`, Vitest, `npm run build`. ESLint mit der gemessenen Warnungsobergrenze (0 Fehler, 85 Warnungen am 16.12.2026). Neue Warnungen scheitern, der Bestand nicht. Die Obergrenze sinkt, wenn Warnungen wirklich weg sind.
- Galaxie-Laden als eigener Commit: [src/components/GalaxyUniverseView.tsx](src/components/GalaxyUniverseView.tsx) über [src/infra/utils/JSONLoader.ts](src/infra/utils/JSONLoader.ts) bis [src/infra/utils/SupabaseLoader.ts](src/infra/utils/SupabaseLoader.ts) unterscheidet Erfolg und Fehler. Nur Erfolg landet im Cache. Leer bleibt leer. Fehler bietet „Erneut versuchen“, der nächste Erfolg zeichnet die Planeten wieder. Andere Aufrufer behalten einen Adapter, bis das Review sie einzeln anfasst. Kein zweiter Umbau aller Lesemethoden in dieser Phase.

Abnahme: CI grün auf dem Stand von Phase 1. Ein simulierter Kapitel-Fehler zeigt den Wiederholen-Zustand und keinen leeren Cache. Die Punktefälle für beide Modi sind grün, noch gegen die heutige Engine.

## Phase 3. Bibliotheken

Hohe Priorität, eigener Branch, ein Commit pro Sprung. Versionsmatrix und Changelogs dürfen parallel zu Phase 1 recherchiert werden. Der erste Merge eines Majors wartet auf die grüne CI aus Phase 2. Vite 5 und ESLint 8 sind außerhalb des regulären Supports.

Stand 16.12.2026, noch nicht committet: `react-router-dom` 7.18.7, `@supabase/supabase-js` 2.120.1, Vite 8.4.4, `@vitejs/plugin-react` 6.3.1, ESLint 10.17, React 19.3.1. Die Warnungsobergrenze ist 85. React 19 ist ein Go, siehe `docs/modernization/react-19.md`. Das Review steht in `docs/modernization/review.md`. Die Maximalpunktzahl kommt aus einer Funktion, die Punkteformel aus `learningRules.ts`. Die Session liegt noch in `Game.tsx`. Das Hauptskript ist 1060 kB, gzip 295 kB, unter der Baseline von 1226 kB / 362 kB.

Reihenfolge, jeweils mit Build, Vitest und einem kurzen Spiel- und Editor-Rauchtest:

- Offene Advisories einzeln patchen, nicht als Sammel-Upgrade.
- jsPDF auf den aktuellen Stand und aus dem Startchunk von [src/components/Settings.tsx](src/components/Settings.tsx) heraus. Die Exportauswahl funktioniert ohne statischen Import. Der Klick lädt [src/utils/PDFExporter.ts](src/utils/PDFExporter.ts). Abnahme: kleineres Hauptskript gegen die Baseline, PDF im Browser mit beiden Antworttexten. Das ist der Bundle-Schnitt, nicht ein zweites Schreibmodul.
- TypeScript innerhalb der aktuellen 5.x-Linie, nur wenn `tsc` und die Tests stehen bleiben.
- `@supabase/supabase-js` und `react-router` auf den aktuellen kompatiblen Stand, getrennte Commits. Der Router-Sprung ändert die Spielnavigation nicht. Die bleibt Phase 9.
- Vite auf eine unterstützte Version, allein.
- ESLint 10 mit Flat Config, Node-Version und Plugins, allein. Die Warnungsobergrenze wird dabei neu gemessen, nicht nebenbei auf null gezogen.
- React 19 als Spike. Go, wenn Typen, Router und Hooks-Plugin ohne Verhaltensänderung durchlaufen. No-Go, wenn der Spike die Spiel- oder Editorpfade verbiegt. Die Entscheidung steht kurz in `docs/modernization/`, auch wenn wir auf 18.3 bleiben.

Abnahme: Jeder Commit ist für sich baubar. Die Baseline-Zahlen für Bundle und einen Spielstart sind nicht schlechter, außer der PDF-Split, der das Hauptskript kleiner machen soll.

## Phase 4. Zweites Code-Review

Hoch. Lesen kann sofort starten. Fixes, die Engine oder Loader anfassen, warten auf die Tests aus Phase 2. Unabhängig von [AUDIT.md](AUDIT.md). Ergebnis ist eine priorisierte Liste in `docs/modernization/review.md`: Auswirkung mal Aufwand.

Gezielt prüfen:

- Doppelte oder widersprüchliche Spiellogik, inklusive JSON-Restpfad gegen Supabase. Der JSON-Pfad wird gestrichen, wo er nur noch tot ist. Die Galaxie-Fehlerbehandlung aus Phase 2 wird nicht neu geschrieben.
- Abstraktionen und Sonderfälle, die heute nichts mehr tragen.
- React-Lebenszyklus, veraltete Closures, Listener, Timer, Animationsschleifen. Die Schleife selbst bleibt bis Phase 5 an ihrem jetzigen Ort, Reparaturen an Listenern sind erlaubt.
- Renderzyklen und Allokationen, die sich ohne Session-Schnitt entfernen lassen.
- Race Conditions beim Laden von Galaxie, Planet und Runde, an den Aufrufern, die noch den Adapter nutzen.
- Widersprüche zwischen Datenbank und Laufzeitobjekten, die Phase 1 bei den fünf Tabellen noch nicht erledigt hat.
- Doppelte Queries und Vorladen, das die Galaxie nicht braucht.
- Debug-Ausgaben und tote Konfiguration. `overlapTolerance` in [src/config/config.json](src/config/config.json) bleibt unverdrahtet. `shipRadius` bleibt, der wird gelesen. Ungenutzte Schlüssel fallen hier weg. `waveDuration` bleibt inhaltlich unangetastet.
- Touch, Resize, Orientierungswechsel, Tab im Hintergrund. Befunde sammeln. Die Verhaltensänderung dafür liegt in Phase 9, damit sie nicht vor dem Router und nicht noch einmal danach gebaut wird.

Ausdrücklich nicht in dieser Phase, weil eine spätere Phase sie ganz besitzt: Router statt `useState`-Union, logische Pixel, Herauslösen der Session, Verschieben der Modusregeln, HUD-Neubau, Zerlegen von `DetailView.tsx`. Der Kontexteditor wandert erst heraus, wenn ein Fix ihn anfasst, und erst nach einem Test für den Wechsel von Item A nach B und zurück.

Abnahme: Jeder behobene Punkt verweist auf den Befund, hat einen Test oder einen festgehaltenen manuellen Nachweis, und die Liste zeigt, was bewusst liegen bleibt oder einer nummerierten späteren Phase gehört.

## Phase 5. Session und getrennte Lernregeln

Hoch. Entscheidungen 3 und 6 in einem Schnitt, nach den grünen Punktefällen aus Phase 2 und nach den Review-Fixes an denselben Funktionen. Vor der Performance-Messung, damit die nicht zweimal läuft.

Stand 16.12.2026: Die Session liegt in `GameSession`. React liest den Schnappschuss. Punkte, Streak, Geschwindigkeit und die Speicherereignisse einer Runde kommen aus `learningRules.ts`. Die Farben kommen aus `feedbackColor`. 38 Tests grün.

- Die Engine gibt Fakten aus. Eine reine Funktion entscheidet daraus die semantischen Ergebnisse `correct`, `incorrect` und `bonus`, dazu Punkte, Reaktionsbonus, Geschwindigkeitsfaktor und welche Ereignisse `LearningStateManager` speichert. Konkrete Farben wählt der Renderer aus diesen Ergebnissen, nicht die Regel. Die bestehenden Verzweigungen auf `lernmodus` in der Engine wandern dorthin und bleiben nicht als zweite Kopie stehen.
- `handleRoundComplete` in [src/components/Game.tsx](src/components/Game.tsx) ruft `calculateMaxPossibleScore` aus [src/utils/ScoreCalculator.ts](src/utils/ScoreCalculator.ts). Die dort duplizierte Summe aus richtigen Punkten, Ablenkerpunkten und Sammelreihenfolge-Bonus fällt weg.
- Schild ab fünf und der Streak-Zähler bleiben Mechanik der laufenden Session. Die Regel sagt, wann ein Treffer den Zähler erhöht. Die Engine bewegt und kollidiert.
- React hält die Schleife nicht mehr über den Komponentenstaat. Die Session startet einmal und liefert den Schnappschuss, den das heutige HUD noch unverändert anzeigt. Das neue HUD in Phase 8 liest denselben Schnappschuss und erfindet keine eigene Punktequelle.
- localStorage über `ProgressProvider` bleibt der Speicher des Lernstands.

Nicht hier: schärfere Zeichenfläche, neue Galaxie, Router, neuer Lernspeicher auf dem Server.

Abnahme: Die Punkte-, Streak- und Kollisionsfälle aus Phase 2 sind grün, einschließlich Streak und Schild über den Rundenwechsel. Beide Modi spielen eine Runde mit demselben Faktor wie vor dem Schnitt. Der Renderer färbt `correct` und `incorrect` wie bisher grün und rot im Lernmodus und in den Inhaltsfarben im Shooter. Ein Punktestand erzeugt keine neue Schleife. Die maximale Punktzahl einer Runde kommt aus einer Funktion. Der Lernstand einer Runde steht danach noch im lokalen Speicher.

## Phase 6. Performance

Hoch, und Voraussetzung für die schärfere Zeichenfläche. Gemessen wird die Session aus Phase 5, nicht noch einmal die alte `Game.tsx`-Schleife. Eine DPR von 3 zeichnet bis zu neunmal so viele Pixel. Ohne Deckel würde die Grafikphase die Framezeit sprengen.

- Dieselben Szenen wie in Phase 0 noch einmal messen.
- Ziel: stabile 60 FPS auf dem Referenzrechner und dem emulierten Telefonprofil anstreben. Framezeit und Ausreißer protokollieren, nicht nur den Durchschnitt.
- Speicher über mehrere Runden darf nicht unbegrenzt steigen.
- Statische Hintergründe cachen, wo sie sich pro Frame wiederholen. Textmessung nicht in jedem Frame neu rechnen, wenn der Text steht.
- DPR-Deckel, noch ohne Umschalten der Zeichenfläche: höchstens das Zweifache der CSS-Pixel, und herunter, wenn die Framezeit das Budget reißt. Layout, Kamera, Eingabe und Treffer bleiben in CSS-Pixeln. Die Umsetzung dieses Maßstabs ist der erste Brocken der Grafikphase, nicht eine zweite Entscheidung.

Abnahme: Die Zahlen stehen neben der Baseline. Keine Szene ist langsamer als vorher, ohne dass der Grund und der nächste Schritt dazustehen. Der DPR-Deckel ist entschieden, bevor Phase 8 zeichnet.

Stand 16.12.2026: Zahlen in `docs/modernization/performance.md`. Diese Ansicht liefert eine feste 30-Hz-Folge, die Baseline lief mit etwa 60 Hz. Die Session hat einen Ausreißer von 756 ms bei der Kollisionsmeldung, der p95 bleibt bei 33,8 ms. Der Deckel ist das Zweifache der CSS-Pixel und wird nicht gesenkt. Die Zeichenfläche schaltet noch nicht um.

## Phase 7. Visuelle Richtung

Hoch, und ohne Produktionscode im Spiel. Startet parallel zu Phase 1, sobald die Screenshots aus Phase 0 da sind. Umsetzung im Spiel ist gesperrt, bis du eine Richtung freigibst. Diese Phase rückt in der Nummer hinter die Session, weil die Grafik darauf aufsetzt. Die Entwurfsarbeit wartet nicht darauf.

Zwei bis drei interaktive Prototypen, nicht nur Standbilder. Jeder Prototyp ist eine kleine klickbare Fläche außerhalb der Spielengine und zeigt dieselben Momente: Galaxie mit Tiefe, Licht und Parallaxe, ein Planet mit Material und eigenem Charakter, Monde mit Auswahl und Lernfortschritt, Schiff mit Antrieb und Bewegung, Spielobjekte mit Typografie und Tiefenstaffelung, ein Treffer mit kurzem Lichtimpuls, das HUD mit den semantischen Zuständen `correct`, `incorrect` und `bonus`, ein Szenenwechsel. Auswahl, Hover und ein Treffer lassen sich auslösen. Dazu eine kleine Token-Skizze für Farbe, Abstand und Schrift der HTML-Oberflächen, und eine Notiz, welches vorhandene Sound-Feedback bleibt oder fehlt. Die Prototypen dürfen die Lernmodusfarben als eine Darstellung der semantischen Ergebnisse zeigen, nicht als fest verdrahtete Hexwerte in der Regel.

Nicht in den Entwürfen: eine neue Illustration für jeden Inhalt, ein Editor-Redesign, ein Ersatz der Lernmodusfarben, eine andere Punkteformel.

Abnahme: Du wählst eine Richtung oder eine Mischung. Ohne diese Wahl startet Phase 8 nicht.

Stand 16.12.2026: Richtung ist das Observatorium, in kleinen Schritten auf dem bestehenden Bild. Die Sonne bleibt gold. Der Glasrand ist nur Licht und wartet. Fortschritt ist ein goldener Bogen auf Planet und Mond. Die ersten drei Schiffe sind Ruhe, Schild und Schaden des Standardschiffs. Die Explosion bleibt und bekommt einen Lichtimpuls. Das HUD ist noch offen.

## Phase 8. Grafik, Animation, Game Feel

Hoch. Nur die freigegebene Richtung, in Brocken, nach jedem Brocken die Messung aus Phase 6. Entscheidung 4 wird hier umgesetzt und nirgends sonst.

1. Gemeinsame Flächengröße in [src/core/Renderer.ts](src/core/Renderer.ts), der Session, [src/components/GalaxyUniverseView.tsx](src/components/GalaxyUniverseView.tsx) und [src/components/GalaxyPlanetView.tsx](src/components/GalaxyPlanetView.tsx). Puffer über `setTransform`, Spiellogik in CSS-Pixeln. [src/components/GalaxyRenderer.ts](src/components/GalaxyRenderer.ts) darf `canvas.width` nicht mehr als logische Breite lesen. Textschärfe kommt von der Auflösung, nicht von `imageSmoothingEnabled`. DPR bleibt unter dem Deckel aus Phase 6.
2. HUD auf dem Schnappschuss aus Phase 5: ruhigere Ordnung, lesbare Typografie. Lange Frage und Antworten bleiben in Bewegung lesbar. Punkte und Rückmeldung decken den Lerninhalt nicht zu. Die Punkte kommen aus den Regeln, nicht aus einer neuen Rechnung im HUD.
3. Galaxie: Tiefe, Licht, Atmosphäre, Parallaxe.
4. Planeten und Monde: Material, Auswahl, Fortschritt.
5. Schiff, Objekte, Trefferfeedback.
6. Übergänge: Kamera, Zoom, Szenenwechsel, ohne die Trefferflächen zu verschieben.
7. Sound: vorhandene Rückmeldungen prüfen und nur die Lücken der freigegebenen Richtung ergänzen.

Abnahme: Vorher-Nachher-Bilder aus denselben Szenen wie Phase 0. Framezeit im Budget. Ein Antippen trifft bei DPR 1 und beim Deckel denselben Planeten und dasselbe Objekt, vor und nach Resize. Kapitelgradient und Lernmodusfarben sind noch die inhaltlichen Farben. Die Punktefälle aus Phase 2 sind weiterhin grün.

## Phase 9. Navigation und Bedienung

Hoch. Das ist Entscheidung 2, nach dem Bild, damit Zurück nicht eine Zwischenversion der Screens festschreibt. Das Review hat diese Union nicht schon halb umgebaut.

- [src/App.tsx](src/App.tsx) führt Galaxie, Planet und Spiel über den vorhandenen `BrowserRouter`. Bewusste Wechsel schreiben History. Korrekturen am selben Link ersetzen ihn. Die Session behält den Lauf nur, solange die URL auf dem Spiel bleibt.
- Ein direkt geöffneter Planet hat einen sichtbaren Weg zur Galaxie, auch ohne vorherigen History-Eintrag.
- Prüfstrecke: Galaxie, Planet, Spiel, zweimal Zurück, Vorwärts, direkte Links, Neuladen, `mode` und `preset`.
- Touch, Resize, Drehung, Tab in den Hintergrund: die Animationsschleife pausiert, Trefferflächen bleiben auf dem Objekt. Das sind die Befunde aus Phase 4, hier umgesetzt.
- Dieselben Breiten und Kapitel wie in Phase 0. Der Editor bekommt höchstens die Tokens, kein neues Layout.

Abnahme: Die Prüfstrecke auf dem Desktop und auf einem Telefon. Neuladen startet die Runde neu und stellt keine halbe Welle wieder her. Beide Modi und der lokale Lernstand überstehen den Routenwechsel.

Stand 17.12.2026: Die URL ist der Bildschirm. Galaxie, Planet und Spiel sind getrennte Links. Ein Bildschirmwechsel schreibt History, Modus, Preset und ein ungültiger Index ersetzen den aktuellen Eintrag. Die Session endet, sobald der Spiel-Link verlassen wird. Neuladen von Business Communication startet in beiden Modi bei Runde 1 und Punktestand 0. Der Zurück-Knopf eines direkt geöffneten Planeten führt zur Galaxie. Die Zeichenfläche folgt der CSS-Größe, die Schleife pausiert, solange der Tab verborgen ist. Der dichtere Puffer bleibt bei Phase 8.

## Phase 10. Abschluss

- Dieselben Screenshots, Framezeiten, Bundlegröße und Query-Zahlen wie in der Baseline, daneben gelegt.
- Rollenmatrix und Roundtrip noch einmal auf dem Branch. Wenn der Live-Wechsel schon freigegeben und ausgerollt ist: ein echter Speichervorgang auf `wordRush` mit vorher notierter Runde, dann den alten Schreibweg entfernen.
- PDF-Export, beide Spielmodi, Zurück-Pfad, ein Punktestand im Lernmodus und einer im Shooter gegen die Fälle aus Phase 2.
- [AUDIT.md](AUDIT.md) so nachziehen, dass erledigte Punkte nicht mehr als offen gelten. Die liegen gebliebenen Review-Punkte bleiben als Liste sichtbar.

Abnahme: Das Protokoll zeigt pro Phase den Vergleich. Jede der sechs Entscheidungen ist genau einer Phase zugeordnet und dort abgenommen. Offene Punkte sind benannt, nicht stillschweigend mitgezogen.

Stand 17.12.2026: Protokoll in `docs/modernization/abschluss.md`. Der Live-Schalter ist nicht umgelegt, der alte Schreibweg bleibt. Der Rest von Phase 8 ist bewusst offen.

## Was bewusst liegen bleibt

- Löschen oder Deuten der 58 leeren `sw`-Runden, bis ein älterer Export daneben liegt.
- `free_tier` in die Leseregeln zu ziehen.
- Einheitenchaos bei `waveDuration` zu bereinigen.
- Den Editor visuell neu zu bauen oder `DetailView.tsx` voraus zu zerlegen.
- Produktivinhalte in den Branch zu kopieren.
- Den Lernstand von localStorage auf den Server zu ziehen.
- Ein Spiel-Framework statt Canvas 2D.
