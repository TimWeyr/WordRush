# Baseline, 16. Dezember 2026

Gemessen am lokalen Vite-Stand `http://localhost:3000/`, Build `vite v5.4.21`, Supabase-Projekt `wordRush` (`lvawknllwslmfutvxomj`). Die Produktion wurde nur gelesen. `0000_baseline.sql` ist nicht dort ausgeführt, und es gibt keine Tabelle `supabase_migrations.schema_migrations`.

Ein gehosteter Preview-Branch ist in diesem Schritt nicht angelegt. Der würde stündlich kosten und die lokalen Dateien nicht von selbst ausführen, weil die Remote-Migrationshistorie leer ist. `supabase/migrations/0000_baseline.sql` und `supabase/seed.sql` liegen bereit. Der Seed darf nur auf einem leeren Branch laufen.

## Oberfläche

Aufgenommen im Browser, Viewport zuerst 734×893 bei `devicePixelRatio` 1,5, danach 390×844 bei Faktor 2.

- Galaxie, Universum Alltag: Sonnenrand unten links, Planeten auf einer gestrichelten Bahn, ein fokussierter Planet in der Mitte. Dropdown und Zahnrad liegen über dem Canvas. Bild bei 390 CSS-Pixeln: `galaxy-390.png`.
- Planet per `/?universe=alltag&theme=aufstehen`: Kopfzeile „Aufstehen“ und Zurück, die Zeichenfläche bleibt ein leeres Braun. Monde sind im Default-Bild nicht zu sehen. Eine Spielrunde und damit die Framezeit im Shooter sind deshalb hier nicht gemessen.
- Login unter `/login`: zentrierte Karte, Login und Registrieren, E-Mail, Passwort. Bild: `login.png`.
- Der Canvas-Puffer entspricht den CSS-Pixeln. Bei Faktor 1,5 war er 734 breit, bei Faktor 2 war er 390 breit. Die Zeichenfläche nutzt die Gerätepixel nicht.

## Galaxie-Schleife

180 Frames auf der Galaxie, nicht in einer Spielrunde:

- Schnitt 16,58 ms, p95 17,2 ms, Maximum 17,8 ms, kein Frame über 20 ms
- JS-Heap danach 15,9 MB
- Navigation bis `load`: 4346 ms, `DOMContentLoaded` 4341 ms

Das ist die laufende Galaxie auf diesem Rechner. Ein Telefon und eine echte Runde fehlen noch.

## Netz beim ersten Galaxie-Bild

154 REST-Aufrufe, gezählt über `performance.getEntriesByType('resource')`:

- `universes` 6
- `themes` 6
- `chapters` 53
- `rounds` 50
- `items` 38
- `session_info` 1

Dieselbe Tabelle wird vielfach einzeln gelesen. Ein Teil der Einträge kann der Browser doppelt zählen.

## Bundle

`npm run build`, Hauptchunk `dist/assets/index-9ekPZoyc.js`:

- 1.225,87 kB roh, 362,13 kB gzip
- CSS 62,26 kB, 11,60 kB gzip
- Daneben `html2canvas` 48,03 kB gzip, ein ES-Bundle 51,42 kB gzip, `purify` 11,14 kB gzip

Der Build warnt, dass dynamische Imports von `JSONLoader`, `LocalProgressProvider` und `gameplayPresets` durch statische Imports wirkungslos bleiben.

## Rechte

RLS ist auf `universes`, `themes`, `chapters`, `rounds` und `items` aus. `anon`, `authenticated` und `service_role` haben auf allen fünf Tabellen `SELECT`, `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `REFERENCES` und `TRIGGER`. Keine eigenen Trigger. `service_role` bleibt in Phase 1 unangetastet.

## Schema, das die Typen nicht treffen

Gelesen aus `information_schema` und `pg_constraint`. Die Baseline bildet das ab.

- `items.details` ist die Textspalte. `database.types.ts` nennt sie `detail`. `font_size` ist `double precision`.
- `rounds.id` ist global eindeutig (`rounds_id_key`). Es gibt keinen Unique-Index auf `(id, chapter_uuid)`. `rounds.uuid` ist `not null`. Zusätzlich existieren zwei weitere Unique-Constraints auf derselben UUID-Spalte.
- `rounds` hat `source` und `label`. Die handgeschriebene `RoundRow` führt sie nicht.
- `chapters` hat keine Spalten `spawn_rate`, `music` oder `particle_effect`. Die handgeschriebene `ChapterRow` schon. Verlauf und Konfiguration liegen in `background_gradient` und `meta`.
- `themes.music` ist `jsonb`, `universes.music` ist `text`. `themes.universe_uuid` ist `not null`.
- `chapter_uuid` auf `rounds` ist nullable, der Fremdschlüssel löscht mit `on delete cascade`. `items.round_uuid` ist `not null` und löscht nicht kaskadierend.

## Was Phase 0 nicht zeigt

Keine Framezeit einer Spielrunde, kein helles und kein dunkles Kapitel im Spiel, kein Startbildschirm. Der Deep-Link auf den Planeten Aufstehen zeichnet keine Monde. Das ist der Ausgang, nicht ein Messfehler der späteren Grafik.
