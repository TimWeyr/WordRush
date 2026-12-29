# Vollständiges Code-Review: WordRush Daten-Editor (`src/components/Editor`)

**Stand:** Dezember 2026  
**Geprüfter Umfang:** Alle 30 Dateien in [`src/components/Editor`](../src/components/Editor) (~11.800 Zeilen) sowie die direkt angebundenen Module [`useEditorMobile.ts`](../src/hooks/useEditorMobile.ts), [`EditorAutoSave.ts`](../src/utils/EditorAutoSave.ts), [`JSONWriter.ts`](../src/infra/utils/JSONWriter.ts), [`JSONLoader.ts`](../src/infra/utils/JSONLoader.ts), [`SupabaseLoader.ts`](../src/infra/utils/SupabaseLoader.ts), [`DBToItemTransformer.ts`](../src/infra/utils/DBToItemTransformer.ts), [`roundPayload.ts`](../src/infra/editor/roundPayload.ts) und [`wordFocus.ts`](../src/core/wordFocus.ts).

**ESLint-Status (`src/components/Editor`):** 0 Errors, **18 Warnings** (v. a. `no-explicit-any`, `exhaustive-deps`, `no-useless-assignment`, `only-export-components`).

---

## Executive Summary

| Kategorie | Bewertung | Kernproblem |
|---|---|---|
| **Datensicherheit & Korrektheit** | 🔴 Kritisch | Mehrere konkrete **Datenverlust- & Überschreib-Bugs** (u. a. falsches Löschen nach Kapitelwechsel, `QuickClone` überschreibt Original-Runde, `Discard` verwirft nichts, Parser verliert neue Einträge & leakt `rid.`/`cid.`, kollabiertes WYSIWYG löscht Zeilen 2..N). |
| **Persistenz-Anbindung** | 🔴 Kritisch | Solange `VITE_ATOMIC_WRITES` aus ist, löscht/schreibt `saveCompleteItem` nicht-transaktional, verliert `spawnDelay`/`pattern`/`hp`/`sound` stillschweigend und aktualisiert/löscht per `id` statt `uuid`. |
| **Speicher & Performance** | 🟠 Hoch | Unbegrenzter `JSONLoader`-RAM-Cache, 5–13 dauerhaft laufende 60fps-RAF-Loops in `SpawnStage`, Layout-Thrashing auf jedem Tastendruck in `DetailView`, `react-dom/server` im Client-Bundle, kaputte Tabellen-Virtualisierung. |
| **Architektur & Wartbarkeit** | 🟠 Hoch | Massive Gott-Komponenten (`DetailView.tsx` ~3.694 Zeilen, `TableView.tsx` ~1.836 Zeilen), starke Code-Duplikation, ~615 Zeilen toter Code (`SpawnConfig.tsx`, `EditorAutoSave.ts`), 12× `any`. |
| **UI, CSS, A11y & Security** | 🟡 Mittel–Hoch | Ungefiltertes HTML-Paste in `contentEditable`, Z-Index-Konflikt verdeckt Command Palette, ungescopte CSS-Regeln leaken ins Hauptspiel, Windows-Dark-Mode-`<select>` unlesbar. |
| **Usability & Autoren-UX** | 🟠 Hoch | 4 widersprüchliche Speicher-Modelle, unsichtbare `Ctrl+K`-Palette kollidiert mit Kursiv, `MetadataEditor` + Filmstrip fressen ~300px über dem Arbeitsbereich, durchgängiger DE/EN-Mix, unbeschriftete Inputs/Emojis, zerstörungsfreies Arbeiten (Undo/Confirm) lückenhaft. |

> [!CAUTION]
> **Die 5 dringendsten Datenverlust-Risiken** liegen in `TableView.tsx` (Kapitelwechsel-Bulk-Delete & QuickClone-UUID), `DetailView.tsx` (Discard, Collapsed-WYSIWYG, TextParser-onSave), `TextParserModal.tsx` (`cid.`/`rid.`-Leakage) und `SupabaseLoader.ts` (fehlende Felder + nicht-atomares Speichern). Diese sollten vor neuen Features behoben werden.

---

## 1. Kritische Fehler & Datenverlust-Risiken

### 1.1 `TableView`: Kapitelwechsel behält `selectedItems` → löscht stillschweigend Runden des VORHERIGEN Kapitels
- **Stelle:** [`TableView.tsx`](../src/components/Editor/TableView.tsx#L83-L93), [`TableView.tsx`](../src/components/Editor/TableView.tsx#L260-L313)
- **Ursache:** Bei `loadRevision`-Wechsel (Kapitelwechsel) werden `selectedItems`, `undoEntry`, `laserId`, `editingItem` und `scrollTop` **nicht zurückgesetzt**.
- **Folge:** Das Selection-Dock zeigt im neuen Kapitel weiter „3 ausgewählt“. Der Bestätigungsdialog zählt anhand der aktuellen `items` („Delete **0** round(s)“), löscht beim Bestätigen aber über `[...selectedItems]` global in Supabase → **Runden aus Kapitel A werden dauerhaft gelöscht, obwohl der Dialog 0 Runden meldet.**
- **Lösung:** Im `loadRevision`-Effekt alle kapitelbezogenen States (`selectedItems`, `undoEntry`, `laserId`, `editingItem`, `scrollTop`) zurücksetzen und in `handleBulkDelete` ausschließlich `itemsToDelete.map(i => i.id)` statt roher `selectedItems` verwenden.

### 1.2 `TableView`: `handleQuickClone` kopiert `roundUuid` & `loadedUpdatedAt` → überschreibt Original-Runde
- **Stelle:** [`TableView.tsx`](../src/components/Editor/TableView.tsx#L759-L781), [`roundPayload.ts`](../src/infra/editor/roundPayload.ts#L47-L50)
- **Ursache:** `{ ...item, id: newId }` übernimmt `roundUuid`, `loadedUpdatedAt` und alle `uuid`-Felder von `base`/`correct`/`distractors` (zudem nur Shallow-Copy von `visual`/`meta`). Außerdem nutzt Zeile 759 das veraltete 3-Zeichen-Präfix (`chapter.substring(0, 3)`), was zu ID-Kollisionen zwischen z. B. `F40.00` und `F40.01` führt.
- **Folge:** Bei aktivem `VITE_ATOMIC_WRITES=true` sendet `roundPayload.ts` die alte `round.uuid` an `save_complete_item` und **überschreibt/benennt die Original-Runde um**, statt eine Kopie anzulegen.
- **Lösung:** `structuredClone(item)` verwenden, `roundUuid`, `loadedUpdatedAt` sowie alle Entry-`uuid`s explizit entfernen und `newId` analog zu `handleAddNewItem` mit voller `chapter`-ID bilden.

### 1.3 `TableView` ↔ `EditorLayout`: Ungesicherte Inline-Edits gehen beim Wechsel in `DetailView` oder durch Parent-Aktionen verloren
- **Stelle:** [`TableView.tsx`](../src/components/Editor/TableView.tsx#L76-L93), [`TableView.tsx`](../src/components/Editor/TableView.tsx#L1066-L1070), [`EditorLayout.tsx`](../src/components/Editor/EditorLayout.tsx#L557-L567)
- **Ursache:**
  1. `handleCellChange` schreibt nur in lokalen State + `draftSink.current`, nicht an `onItemsChange`. Klick auf `✏️` oder `Enter` liegt innerhalb von `.editor-table-scroll`, sodass `onBlur` **nicht** flusht → `DetailView` öffnet veraltete `EditorLayout.items` und verwirft die Inline-Änderungen.
  2. Umgekehrt prüft `useLayoutEffect` in `TableView` nur `loadedItems.map(i => i.id).join('\n')`. Wenn `EditorLayout` Items ohne ID-Änderung anpasst (Command Palette *„Farben: Correct auf Accent“* oder `PlayDock` *„Sky übernehmen“*), ignoriert `TableView` die neuen Props **und überschreibt `draftSink.current` wieder mit dem alten Stand**.
- **Lösung:** Vor `onItemSelect` und bei `onPersisted`/Unmount explizit flushen; im `useLayoutEffect` Referenzvergleich gegen `lastCommittedRef` statt ID-String-Vergleich nutzen.

### 1.4 `DetailView`: „Discard Changes“ verwirft Änderungen nicht
- **Stelle:** [`DetailView.tsx`](../src/components/Editor/DetailView.tsx#L857-L861), [`DetailView.tsx`](../src/components/Editor/DetailView.tsx#L1767-L1779)
- **Ursache:** `commitItem` pusht jede Eingabe sofort via `onItemChange(next)` an `EditorLayout`, wodurch die `item`-Prop bereits mutiert ist. `handleDiscard` setzt `setLocalItem(item)` — also auf den **bereits geänderten** Stand.
- **Lösung:** Beim Laden/Wechseln/Speichern einen unveränderten `baselineItemRef` merken und bei Discard `onItemChange(baselineItemRef.current)` ausführen (oder Drafts erst beim Speichern/Verlassen nach oben propagieren).

### 1.5 `DetailView`: Tippen in eingeklapptem WYSIWYG-Feld löscht dauerhaft Zeilen 2..N
- **Stelle:** [`DetailView.tsx`](../src/components/Editor/DetailView.tsx#L359-L378), [`DetailView.tsx`](../src/components/Editor/DetailView.tsx#L565-L568), [`DetailView.tsx`](../src/components/Editor/DetailView.tsx#L747)
- **Ursache:** Im kollabierten Zustand rendert `buildContextPreviewRich` nur Zeile 1, das `<div contentEditable>` bleibt aber editierbar. Ein einzelner Tastendruck serialisiert nur Zeile 1 zurück und **überschreibt alle folgenden Zeilen unwiederbringlich**.
- **Folge (verwandter Bug):** Beim Aufklappen aktualisiert `useLayoutEffect` (`normalized !== lastEmittedRef.current`) das `innerHTML` nicht, sodass die restlichen Zeilen erst nach einer Bearbeitung sichtbar werden.
- **Lösung:** `contentEditable={!collapsed}` setzen (beim Fokus automatisch aufklappen) und `collapsed` im `useLayoutEffect` gegen `prevCollapsedRef` prüfen.

### 1.6 `DetailView`: `TextParserModal`-`onSave` verschluckt neue Einträge und ignoriert Wort-/Spielmodus-Änderungen
- **Stelle:** [`DetailView.tsx`](../src/components/Editor/DetailView.tsx#L3646-L3685)
- **Ursache:** `parsedData.corrects.map((c, idx) => existing ? ... : existing).filter(Boolean)` verwirft jedes neu hinzugefügte `c.`/`d.` (`idx >= localItem.*.length`) stillschweigend, ignoriert Änderungen an `base.word`, `c.word`, `d.word` sowie `parsedData.game` und macht Löschen von `source`/`detail`/`tags` durch `??` unmöglich — meldet aber per Toast „Changes applied“.
- **Lösung:** Alle geparsten Felder inkl. Wörter und `game` übernehmen, fehlende Einträge mit sauberen Defaults neu erzeugen und geleerte Felder explizit auf `undefined` setzen.

### 1.7 `TextParserModal`: `cid.`/`rid.`-Leakage bei Multi-Item-Batches + Crash-Bugs
- **Stelle:** [`TextParserModal.tsx`](../src/components/Editor/TextParserModal.tsx#L296-L407), [`TextParserModal.tsx`](../src/components/Editor/TextParserModal.tsx#L581-L585)
- **Ursachen:**
  1. **ID-Leakage:** Startet ein zweites `b.`-Item, wird `currentItem` vor `const preservedRid = currentItem?.rid` nicht geleert → **Item 2..N erben fälschlich `rid`/`cid` von Item 1** und überschreiben beim Speichern fremde Runden in Supabase (selbst das eigene Placeholder-Beispiel löst das aus). Steht `rid.` vor Item 2, überschreibt es sogar Item 1.
  2. **Crash 1 (`TypeError` beim Tippen):** `cid. X` gefolgt von `c. Wort` (ohne `b.`) führt zu `currentItem.corrects!.push(...)` auf `undefined` — da `parseText(text)` direkt im JSX-Render läuft (Z. 908), stürzt der gesamte Editor ab.
  3. **Crash 2 (bei jedem Tastendruck):** `setTimeout(() => handleCursorChange(e), 0)` (Z. 584) greift asynchron auf `e.currentTarget` zu, das nach dem Event-Dispatch `null` ist → `TypeError: Cannot read properties of null (reading 'selectionStart')`.
- **Lösung:** `pendingCid`/`pendingRid` getrennt vom aktiven `currentItem` halten; `c.`/`d.`/`s.`/`t.`/`g.` gegen `!currentItem?.base` absichern; `setTimeout(..., 0)` entfernen und stattdessen `textareaRef.current` nutzen.

### 1.8 `TableView`: Runtime-Crash & dauerhaft blockierter Speicher-Spinner in `handleSaveParsedItem`
- **Stelle:** [`TableView.tsx`](../src/components/Editor/TableView.tsx#L697-L745)
- **Ursache:** Werden über den Text-Parser bestehende Items aktualisiert (`rid.` vorhanden → `newItems.length === 0`):
  1. `newItems[newItems.length - 1].id` (Z. 727) wirft `TypeError`.
  2. `savingItems` nimmt alle `idsToProcess` auf, `finally` (Z. 742) löscht aber nur `newItems` → **aktualisierte Zeilen bleiben bis zum Reload im `⏳`-Status eingefroren.**
  3. `setEditingItem(undefined)` und `onPersisted` werden nicht aufgerufen.
- **Lösung:** Im `finally` alle `idsToProcess` entfernen, `targetId` sicher via `(newItems.at(-1) ?? itemsToProcess.at(-1))?.id` lesen, `editingItem` zurücksetzen und `onPersisted` aufrufen.

### 1.9 `SupabaseLoader`: Stiller Feldverlust & kapitelübergreifendes Überschreiben/Löschen
- **Stelle:** [`SupabaseLoader.ts`](../src/infra/utils/SupabaseLoader.ts#L216), [`SupabaseLoader.ts`](../src/infra/utils/SupabaseLoader.ts#L272), [`SupabaseLoader.ts`](../src/infra/utils/SupabaseLoader.ts#L631-L820)
- **Ursache:** Da `VITE_ATOMIC_WRITES` standardmäßig aus ist, läuft der Legacy-Pfad `saveCompleteItem`:
  1. **Feldverlust:** `DBToItemTransformer.ts` liest `spawn_delay`, `pattern`, `hp` und `sound`, und `roundPayload.ts` speichert sie — `SupabaseLoader.saveCompleteItem` / `createItem` **schreiben diese 4 Spalten gar nicht** (sie gehen beim Speichern still verloren).
  2. **Kapitel-Konflikt:** Obwohl `saveCompleteItem` die Runde per `.eq('chapter_uuid', chapterUuid)` nachschlägt, filtern `updateRound` (Z. 216) und `deleteRound` (Z. 272) nur nach `.eq('id', roundId)` statt `.eq('uuid', roundUuid)`.
  3. **Nicht-atomar + N+5 serielle Requests:** Erst alle Items löschen, dann jedes Item einzeln nacheinander per HTTP einfügen — bei Verbindungsabbruch bleiben leere/halbe Runden zurück.
- **Lösung:** `VITE_ATOMIC_WRITES=true` (Postgres-RPC `save_complete_item` / `delete_round_cascade`) nach kurzem E2E-Test zum Standard machen und bis dahin im Fallback die fehlenden Spalten ergänzen sowie `uuid` für Update/Delete nutzen.

---

## 2. Hohe Fehlerpotentiale, Race Conditions & State-Bugs

### 2.1 Unkontrollierte Async-Race-Conditions (fehlende Cancellation & Stale Closures)
| Komponente | Stelle | Problem |
|---|---|---|
| **EditorLayout** | [`EditorLayout.tsx`](../src/components/Editor/EditorLayout.tsx#L167-L194) | `loadChapterData` hat keinen Abbruch-/Sequenz-Zähler (anders als der Universe-Zweig direkt darunter). Schnelles Kapitelwechseln lässt eine langsame Vorabfrage die neuere Ansicht überschreiben. |
| **EditorLayout** | [`EditorLayout.tsx`](../src/components/Editor/EditorLayout.tsx#L283-L396) | `handleCreateUniverse` ruft `handleUniverseChange` mit veraltetem `universes`-Closure auf (Auto-Select schlägt fehl). `handleCreateTheme`/`Chapter` nutzen willkürliche `setTimeout(..., 100)`-Hacks mit stale Closures. |
| **EditorSidebar** | [`EditorSidebar.tsx`](../src/components/Editor/EditorSidebar.tsx#L74-L194) | Beide Loader-Effekte (`loadAllThemeItems`, `loadScopedItems`) haben kein `cancelled`-Flag → veraltete Scope-Loads überschreiben `scopedItems` und `EditorLayout.items`. |
| **EditorSidebar** | [`EditorSidebar.tsx`](../src/components/Editor/EditorSidebar.tsx#L197-L244) | Cross-Theme/Cross-Chapter-Jump nutzt verschachtelte `setTimeout(..., 300)` mit veralteten `onChapterChange`/`onItemSelect`-Closures → navigiert auf alte/kaputte URL. **Fix:** Direkt zu `/editor/${u}/${t}/${c}/${itemId}` navigieren. |
| **DetailView** | [`DetailView.tsx`](../src/components/Editor/DetailView.tsx#L870-L893), [`DetailView.tsx`](../src/components/Editor/DetailView.tsx#L1732-L1755) | `uploadMediaForCurrentItem` und `handleSave` schließen über veraltetes `localItem` → parallele Eingaben oder Item-Wechsel während Upload/Save werden überschrieben. |
| **DetailView** | [`DetailView.tsx`](../src/components/Editor/DetailView.tsx#L1782-L1884) | `handleMoveThemeChange` ohne Request-Cancellation; Move/Copy prüfen `dirty` nicht und aktualisieren weder `EditorLayout.items` noch den Cache. |
| **TableView** | [`TableView.tsx`](../src/components/Editor/TableView.tsx#L260-L313), [`TableView.tsx`](../src/components/Editor/TableView.tsx#L379-L413) | Async `showConfirm`-Callbacks in `handleBulkDelete`/`handleDeleteItem` filtern über veraltetes `items`-Closure statt `itemsRef.current`; zudem kein Schutz vor gleichzeitigem Save (`💾`) & Delete (`🗑️`) derselben Runde. |

### 2.2 Doppel-Submit-Risiken & fehlende Schutzmechanismen
- **Ctrl+S / Save:** [`EditorLayout.tsx`](../src/components/Editor/EditorLayout.tsx#L415) (`handleSave`) und [`DetailView.tsx`](../src/components/Editor/DetailView.tsx#L1732) prüfen keinen synchronen Ref-Lock (`savingRef.current`). Schnelles Doppelklicken / doppeltes `Ctrl+S` startet konkurrierende `saveCompleteItem`-Aufrufe.
- **TextParserModal Save:** [`TextParserModal.tsx`](../src/components/Editor/TextParserModal.tsx#L543-L559) wartet das asynchrone `onSave` nicht ab und deaktiviert den Button nicht → Doppelklick legt doppelte Runden an. Außerdem aktualisiert `handleSave` bei Fehlern `setErrors(...)` nicht.
- **AddNewDialog:** [`EditorSidebar.tsx`](../src/components/Editor/EditorSidebar.tsx#L616-L637) schließt den Dialog sofort vor dem DB-Call → schlägt die Anlage fehl (z. B. doppelte ID, die in `AddNewDialog` gar nicht geprüft wird), sind alle Eingaben weg.
- **In-App-Navigation ohne Warnung:** `beforeunload` warnt beim Tab-Schließen, aber `handleUniverseChange`, `handleThemeChange`, `handleChapterChange` ([`EditorLayout.tsx`](../src/components/Editor/EditorLayout.tsx#L221-L269)) und Item-Wechsel über `ChapterFilmstrip` verwerfen ungespeicherte Änderungen ohne Nachfrage.
- **Metadata-Save löscht fälschlich `hasUnsavedChanges`:** [`EditorLayout.tsx`](../src/components/Editor/EditorLayout.tsx#L785-L846) setzt nach Universe/Theme/Chapter-Save `setHasUnsavedChanges(false)`, selbst wenn Runden ungespeichert sind — aktualisiert aber weder `selectedUniverse`/`selectedTheme` noch den `jsonLoader`-Cache.

### 2.3 Weitere funktionale Bugs (hohe Relevanz)
- **WYSIWYG-Offset-Desync (`DetailView`):** Nach Tippen bleiben `data-sstart`/`data-slen` auf alten Längen stehen ([`DetailView.tsx`](../src/components/Editor/DetailView.tsx#L124-L131), [`L701-L738`](../src/components/Editor/DetailView.tsx#L701-L738)) → `Enter` fügt am Textende ein, Shortcuts tun nichts, Toolbar formatiert das falsche (erste) Vorkommen. Zudem hat `renderBulletLine` `data-slen={marker.length}` (2–3) auf einem 1-Zeichen-`•` (spaltet `*+` bei Enter), und leeres `""` wird per `domValue || ...` durch alten Text überschrieben.
- **`DetailView` Sync-Fehler bei Item-Wechsel / `item === null`:** [`DetailView.tsx`](../src/components/Editor/DetailView.tsx#L851-L855) behält bei `item === null` das alte Item im State und setzt offene Modals/Drafts/Move-Targets bei Item-Wechsel nicht zurück. **Fix:** `<DetailView key={selectedItemId} ... />`.
- **Related-Items-Theme-Filter kaputt:** [`DetailView.tsx`](../src/components/Editor/DetailView.tsx#L1579-L1604) prüft `!selectedFilterChapter` statt zusätzlich `selectedFilterTheme === theme?.id` → wählt man ein anderes Theme („All Chapters“), werden trotzdem nur Items des aktuellen Kapitels angezeigt.
- **Select-All & Bulk-Aktionen auf unsichtbare (herausgefilterte) Items:** [`TableView.tsx`](../src/components/Editor/TableView.tsx#L223-L229), [`L1100`](../src/components/Editor/TableView.tsx#L1100) vergleichen nur `selectedItems.size === filteredItems.length` statt Schnittmenge; Bulk-Aktionen mutieren/löschen ausgeblendete Zeilen.
- **Veralteter `undoEntry`-Snapshot:** [`TableView.tsx`](../src/components/Editor/TableView.tsx#L67), [`L232-L240`](../src/components/Editor/TableView.tsx#L232-L240) wird nach Kapitelwechsel, Löschen oder Inline-Edits nicht gelöscht → Undo kann Kapitel-B-Daten durch Kapitel-A-Daten ersetzen oder gelöschte Runden „wiederbeleben“.
- **Stale `scopedItems` im Chapter-Modus (`EditorSidebar`):** [`EditorSidebar.tsx`](../src/components/Editor/EditorSidebar.tsx#L194) lässt `selectedChapter` und `items` per `eslint-disable` aus dem Dependency-Array weg → „Jump to Item“ zeigt nach Kapitelwechsel dauerhaft die Items des alten Kapitels.
- **`NaN`-Korruption in Zahlenfeldern:** [`MetadataEditor.tsx`](../src/components/Editor/MetadataEditor.tsx#L391-L409) (`spawnRate`, `waveDuration`) und [`SpawnConfigCompact.tsx`](../src/components/Editor/SpawnConfigCompact.tsx#L108-L132) (`points`, `hp`, `damage`) schreiben beim Leeren oder Tippen von `-` direkt `NaN` in den State.
- **`colorStudio.ts` Farblogik-Bugs:**
  - `fromHsl()` ([`colorStudio.ts`](../src/components/Editor/colorStudio.ts#L99-L114)) nutzt ungeclamptes `l` in `chroma` → ungültige Hex-Strings.
  - `warmth()`/`isWarmer()` ([`L154-L166`](../src/components/Editor/colorStudio.ts#L154-L166)) behandeln Weiß/Schwarz/Grau (`s=0, h=0`) als heißes Rot (`warmth=155`) → falsche Warnungen in `VisualConfig`.
  - `paintPrimary()` ([`L168-L186`](../src/components/Editor/colorStudio.ts#L168-L186)) überschreibt beim Tippen eines unvollständigen Hex-Codes alle abgeleiteten Farben auf Standard-Blau und zerstört `laserColor: undefined`-Vererbung.
  - `sameGradient()` ([`L47-L55`](../src/components/Editor/colorStudio.ts#L47-L55)) polstert kürzere Arrays auf → ein 3. Stopp (`+ Stopp`) wird als „identisch zum 2-Stopp-Parent“ erkannt und wieder gelöscht.
- **`VisualConfig` Canvas-Glow-Bug:** [`VisualConfig.tsx`](../src/components/Editor/VisualConfig.tsx#L86-L143) setzt `ctx.shadowBlur = 20` erst **nach** dem Zeichnen der Form und außerhalb von `save()`/`restore()` → Form glüht beim ersten Zeichnen nicht, danach leakt der Schatten dauerhaft auch nach Deaktivieren von `glow`.
- **`ValidationPanel` Bugs:** Doppelte IDs werden trotzdem als `✅ Valid` gezählt ([`ValidationPanel.tsx`](../src/components/Editor/ValidationPanel.tsx#L22-L41), [`L134-L138`](../src/components/Editor/ValidationPanel.tsx#L134-L138)); fehlendes Optional-Chaining auf `context`/`entry`/`base.visual` führt bei unvollständigen Daten zum Crash; `.slice(0, 20)` ohne Error-First-Sortierung versteckt echte Fehler dauerhaft hinter 20 Warnungen.
- **`TextParserModal` Round-Trip-Verlust & Validierungsfehler:** `isItemComplete` erlaubt 0 `corrects` ([`L262`](../src/components/Editor/TextParserModal.tsx#L262)); Fehler-Zeilennummern zählen Leer-/Kommentarzeilen nicht mit ([`L285`](../src/components/Editor/TextParserModal.tsx#L285)); `decodeNl` (`/\/n/g`) zerhackt URLs wie `https://.../news`; `s. | detail` (ohne Source) und mehrere `|`-getrennte Quellen werden beim Round-Trip kaputtgemacht.
- **`TableView` Hintergrund-Shortcuts während Modals:** [`TableView.tsx`](../src/components/Editor/TableView.tsx#L904-L949) ignoriert nur `CommandPalette`, nicht `TextParserModal`, `ConfirmDialog`, `AddNewDialog` oder `PlayDock` → Tasten `1-9`, `P`, `Space`, `Enter` mutieren im Hintergrund die Tabelle.
- **`TableView` Crash bei `context == null` in Suche:** [`TableView.tsx`](../src/components/Editor/TableView.tsx#L172-L173) (`c.context.toLowerCase()` ohne `?.`).
- **`setByPath.ts` Prototype-Pollution-Schutz fehlt:** [`setByPath.ts`](../src/components/Editor/setByPath.ts#L13-L25) blockt `__proto__`/`constructor`/`prototype` nicht und liest ohne `Object.hasOwn`.

---

## 3. Speicher- & Performance-Optimierung

### 3.1 Speicherlecks & RAM-Wachstum
1. **Unbegrenzter In-Memory-Cache in `JSONLoader`:** [`JSONLoader.ts`](../src/infra/utils/JSONLoader.ts#L17) (`private cache: Map<string, any>`) hat keinerlei Größenlimit / LRU-Eviction. Wer nacheinander viele Themes/Kapitel bearbeitet (oder in der Sidebar „Universe“-Scope lädt), häuft den gesamten Content dauerhaft im Browser-RAM an.
   - *Optimierung:* LRU-Limit (z. B. max. 30 Kapitel im Cache) oder Cache beim Universe-Wechsel gezielt freigeben.
2. **Wachsende Ref-Maps & unaufgeräumte Timer / rAFs:**
   - [`DetailView.tsx`](../src/components/Editor/DetailView.tsx#L807-L808): `contextTextareaRefs` und `contextPreviewRefs` sammeln tote Keys bei gelöschten Einträgen / Item-Wechseln (`delete map[key]` bei `el === null` fehlt).
   - Unaufgeräumte `setTimeout`/`requestAnimationFrame`-Handles in: [`DetailView.tsx`](../src/components/Editor/DetailView.tsx#L936-L940), [`L1086`](../src/components/Editor/DetailView.tsx#L1086), [`L1314`](../src/components/Editor/DetailView.tsx#L1314), [`EditorLayout.tsx`](../src/components/Editor/EditorLayout.tsx#L125), [`L556`](../src/components/Editor/EditorLayout.tsx#L556), [`TableView.tsx`](../src/components/Editor/TableView.tsx#L480), [`L726`](../src/components/Editor/TableView.tsx#L726), [`GradientPicker.tsx`](../src/components/Editor/GradientPicker.tsx#L128-L131), [`TextParserModal.tsx`](../src/components/Editor/TextParserModal.tsx#L574-L584).
   - **Überlappende RAF-Loops in `ChapterFilmstrip`:** [`ChapterFilmstrip.tsx`](../src/components/Editor/ChapterFilmstrip.tsx#L21-L39) startet neue `requestAnimationFrame`-Ketten ohne vorheriges `cancelAnimationFrame` → verwaiste Loops bleiben bis zum Stillstand unkontrolliert aktiv.
   - **Detached `<input type="file">`:** [`DetailView.tsx`](../src/components/Editor/DetailView.tsx#L895-L904) erzeugt pro Klick ein nicht eingehängtes DOM-Element mit Closure über `localItem` (iOS Safari kann es vor `onchange` GC-en; bei Abbruch bleibt die Closure hängen). Ein einziges verstecktes `<input type="file" ref={...}>` im JSX nutzen.
   - **Permanent aktiver globaler `mousedown`-Listener:** [`DetailView.tsx`](../src/components/Editor/DetailView.tsx#L1693-L1707) hängt auch bei geschlossenem Tag-Dropdown dauerhaft an `document`.
   - **Offene `console.time`-Labels:** [`SupabaseLoader.ts`](../src/infra/utils/SupabaseLoader.ts#L636) ruft bei Fehlern/Early-Returns nie `console.timeEnd` auf.

### 3.2 CPU-, GPU- & Main-Thread-Engpässe (FPS & Tipp-Latenz)
1. **5–13 dauerhaft laufende 60fps-RAF-Schleifen im Leerlauf (`SpawnStage`):**
   - [`SpawnStage.tsx`](../src/components/Editor/SpawnStage.tsx#L39-L91) plant auch bei `live === false` permanent `requestAnimationFrame(loop)` neu ein. Bei einem Item mit 10 Einträgen laufen permanent 10 Canvas-Loops im Hintergrund (inkl. Akku-/Lüfterlast). Zusätzlich verursacht der Mid-Loop-`place()`-Reset (Z. 66–79) dauerhaften Phasenversatz der Punkte und fehlendes `dt` macht 120Hz-Displays doppelt so schnell.
   - *Optimierung:* Bei `live === false` nur einmalig statisch zeichnen; RAF erst bei `live === true` starten und delta-time (`dt`) nutzen.
2. **Synchrones Layout-Thrashing auf jedem Tastendruck (`DetailView`):**
   - [`DetailView.tsx`](../src/components/Editor/DetailView.tsx#L840-L844) ruft `autoResizeTextarea(el)` (`height = 'auto'` → `el.scrollHeight` → `height = ...`) in **Inline-Callback-Refs** auf. Bei ~20 Textareas erzwingt **jeder einzelne Tastendruck** ~20 synchrone Browser-Reflows.
   - *Optimierung:* Memoisierte `AutoResizeTextarea`-Komponente (Resize nur bei Wert-/Toggle-Änderung) oder CSS `field-sizing: content`.
3. **Kontinuierliche Full-Viewport-Repaints durch CSS-Animation (`Editor.css`):**
   - [`Editor.css`](../src/components/Editor/Editor.css#L1633-L1640) animiert `background-position` (nicht GPU-composited) auf dem gesamten `.editor-content` (Play-Modus) und unsichtbar auf einfarbigen `.editor-sky-parallax-back`-Elementen; `editor-beam` animiert `left` statt `transform`.
4. **Kaputte Virtualisierung & ungebremstes `onScroll` (`TableView` & `editorVirtual.ts`):**
   - [`TableView.tsx`](../src/components/Editor/TableView.tsx#L1056) ruft `setScrollTop` auf jedem Scroll-Event (60–120 Hz) auf, selbst wenn sich `windowed.start`/`end` nicht ändern.
   - [`editorVirtual.ts`](../src/components/Editor/editorVirtual.ts#L1-L9) schätzt `compact` statisch mit `168px` (real oft 210–500px+) und `expanded` mit `4 + C + D` statt real `3 + C + D` Zeilen, misst keine echten Höhen nach und klemmt `scrollTop` bei Filter-Verkleinerung nicht ab → weiße Lücken, Sprünge, kaputtes Scroll-to-New-Item.
   - *Optimierung:* `onScroll` via `rAF` drosseln und nur bei geändertem `[start, end]` re-rendern; `scrollTop` klemmen/resetten; gemessene Höhen cachen.
5. **Tipp-Latenz & Fokusverlust in `TableView`:**
   - [`TableView.tsx`](../src/components/Editor/TableView.tsx#L162-L185): Jeder Tastendruck kopiert `items`, filtert alles neu, sortiert mit langsamem `localeCompare` (statt gehoistetem `Intl.Collator`) und rendert alle sichtbaren Zeilen ohne `React.memo` neu (inkl. 3× `getChapterInfo` pro Zeile). Bei aktiver Wort-Sortierung/Suche springt die Zeile **mitten beim Tippen** weg und verliert den Fokus!
   - Zudem feuert `.editor-table-scroll`'s `onBlur` ([`L1066`](../src/components/Editor/TableView.tsx#L1066)) auch ohne Änderungen `onItemsChange` → re-rendert den gesamten Editor inkl. `ValidationPanel`.
6. **Re-Render- & Parse-Lawinen in `TextParserModal` & `ValidationPanel`:**
   - `TextParserModal`: `parseText(text)` läuft unmemoisiert direkt im JSX-Render ([`L908`](../src/components/Editor/TextParserModal.tsx#L908)) — selbst beim bloßen Cursor-Klick.
   - `ValidationPanel`: Jeder Tastendruck in `DetailView` re-validiert alle Items im Kapitel neu ([`ValidationPanel.tsx`](../src/components/Editor/ValidationPanel.tsx#L18-L149)). Mit einem `WeakMap<Item, ItemValidation>`-Cache wird das Editing einzelner Items O(1).
7. **Netzwerk-Wasserfälle & unbegrenzte Parallelität:**
   - [`EditorSidebar.tsx`](../src/components/Editor/EditorSidebar.tsx#L55-L194): `searchScope` steht standardmäßig auf `'theme'` und lädt bei jeder Theme-Auswahl **sequenziell (`for...of`) alle Kapitel** des Themes (bei `'universe'` sogar alle Themes × Kapitel seriell!), bei `autoLoadThemeItems` sogar doppelt. **Fix:** Default `'chapter'`, Lazy-Load erst beim Öffnen des Jump-Dropdowns, gebündelte Parallelität (4–6 Worker).
   - [`TableView.tsx`](../src/components/Editor/TableView.tsx#L697-L712): `handleSaveParsedItem` startet `Promise.all` ohne Concurrency-Limit (bei 200 gepasteten Items bis zu 1.000 gleichzeitige DB-Requests!) und nutzt O(N×P) `.find`/`.some`-Schleifen statt `Map`/`Set`.
8. **Bundle-Größe (`react-dom/server` im Client!):**
   - [`DetailView.tsx`](../src/components/Editor/DetailView.tsx#L2) importiert `renderToString` aus `react-dom/server` (~40–60 KB minifiziert im Browser-Bundle) nur für einfaches Markup-HTML in `useLayoutEffect`. Ein kleiner Pure-String-HTML-Builder (~50 Zeilen) spart das komplette Paket und ist ~10× schneller.

---

## 4. Architektur, Wartbarkeit, TypeScript & Toter Code

### 4.1 Toter Code (direkt entfernbar / zusammenführbar)
- [`SpawnConfig.tsx`](../src/components/Editor/SpawnConfig.tsx) (**452 Zeilen**): Nirgends importiert (`DetailView.tsx:5` importiert aus `SpawnConfigCompact.tsx`). Sinnvolle Features (`safeParseInt`/`safeParseFloat`, `spawnDelay`, ARIA-Labels) erst in `SpawnConfigCompact.tsx` übernehmen, dann aufräumen.
- [`EditorAutoSave.ts`](../src/utils/EditorAutoSave.ts) (**163 Zeilen**): Nirgends im Repo importiert (Kommentar in `EditorLayout.tsx:147` bestätigt Entfernung).
- Ungenutzte CSS-Klassen in `Editor.css`: `.editor-sidebar-dropdown`, `.editor-color-indicator`, `.editor-game-toggle--spaced`, plus ~140 Zeilen duplizierter Collapse-Toggle-Regeln und veraltete IE11-`::-ms-*`-Regeln.
- Ungenutzter Button: `showLoadAll={true}` in [`EditorSidebar.tsx`](../src/components/Editor/EditorSidebar.tsx#L296-L300) zeigt nur Toast `"(not yet implemented)"`.

### 4.2 Zerlegung der Gott-Komponenten
- **`DetailView.tsx` (3.694 Zeilen, 24+ `useState`):** Zerlegen in:
  1. `richText/markupParser.ts` + `markupSerializer.ts` (ohne `react-dom/server`, unit-testbar)
  2. `richText/ContextField.tsx` (eigener `active`-State → Fokuswechsel re-rendert nicht die gesamte Seite)
  3. `DetailEntryCard.tsx` (beseitigt ~500 Zeilen Duplikation zwischen Correct- und Distractor-Karten)
  4. `DetailMoveCopySection.tsx`, `DetailRelatedSection.tsx`, `DetailMetaSection.tsx`, `DetailModals.tsx`
- **`TableView.tsx` (1.836 Zeilen):** ~175 Zeilen Duplikation zwischen Compact- und Expanded-Metazellen in `RoundRowMetaCells` + memoisiertes `CompactRoundRows`/`ExpandedRoundRows` auslagern; Parser-Merge-Logik in reines Modul `tableParserApply.ts` extrahieren (unit-testbar!).

### 4.3 React-Anti-Patterns & TypeScript-Lücken
- **Instabile Index-Keys:** `DetailView.tsx` (Z. 2126, 2190, 2357, 2427, 2492, 2627, 3127, 3358, 3381), `ValidationPanel.tsx` (Z. 185), `SplitDropdownButton.tsx` (Z. 97), `GradientPicker.tsx` (Z. 115 mit mutablem Farbwert im Key). Bei Reorder/Duplizieren/Löschen verschieben sich interne Komponentenzustände.
- **`colSpan`-Fehler in `TableView`:** Compact-Mode nutzt `colSpan={9}` statt `7` ([`L1397`](../src/components/Editor/TableView.tsx#L1397), [`L1437`](../src/components/Editor/TableView.tsx#L1437)) und `colSpan={100}` bei `table-layout: fixed`.
- **12× `any` + unsichere Casts:** v. a. `AddNewDialog.tsx` (Z. 7, 12, 29), `EditorSidebar.tsx` (Z. 21–23), `MetadataEditor.tsx` (Z. 12, 16, 32, 69), `SpawnConfig.tsx` (Z. 105), sowie `VisualConfig.tsx` / `SpawnConfigCompact.tsx` mit zu breiten `handleChange`-Signaturen.
- **Ungesichertes `localStorage`:** Direkte Aufrufe ohne `try/catch` in `EditorLayout.tsx`, `DetailView.tsx` und `TableView.tsx` stürzen bei strengen Browser-Privacy-Einstellungen / Quota-Fehler ab.
- **Direkte DOM-Mutationen statt React/CSS:** `GameLamps.tsx` (`document.querySelector('.editor-lamps')` trifft immer nur die erste Instanz!), `GradientPicker.tsx` (`previewSky` überschreibt globales `--editor-sky-*`), `DetailView.tsx`/`VisualConfig.tsx`/`SplitDropdownButton.tsx` (imperatives `style.background` in `onMouseEnter`/`onMouseLeave`).
- **Verbliebene ESLint-Warnungen:** Alle 18 Warnungen im Editor lassen sich sauber in ~30 Min. beheben (`any` typisieren, `colorStudio.ts` Z. 92/104–106 unnütze Zuweisungen, `exhaustive-deps` in `EditorSidebar` & `VisualConfig`, `itemToText` aus `TextParserModal.tsx` in eigene Datei auslagern für Fast Refresh).
- **Test-Abdeckung:** Bisher nur 2 Mini-Tests (`colorStudio.test.ts` mit 4 Cases, `setByPath.test.ts` mit 1 Case). Gerade `parseText`/`itemToText`, `editorVirtual.ts`, `roundPayload.ts` und der Markup-Serializer sind reine Funktionen und ideal für Vitest-Regressionstests.

---

## 5. CSS, UX, Barrierefreiheit (A11y) & Security

1. **🔴 [Critical] Z-Index-Kollision verdeckt `CommandPalette`:** [`Editor.css`](../src/components/Editor/Editor.css#L1412) gibt `.editor-palette-backdrop` nur `z-index: 80`, während `.editor-header` (`1000`/`2000`) und Dropdown-Popovers (`1000`) darüber liegen. `.editor-validation-panel` hat `position: fixed` ganz ohne `z-index`. **Fix:** Einheitliche Z-Index-CSS-Variablen einführen.
2. **🔴 [High] Unsanitized HTML-Paste in `contentEditable` (DOM-Injection / Self-XSS):** [`DetailView.tsx`](../src/components/Editor/DetailView.tsx#L744-L765) hat keinen `onPaste`-Handler — Kopiertes aus Word/Webseiten injiziert beliebige HTML-Tags/Inline-Styles oder täuscht Bracket-Chip-Spans vor. **Fix:** `onPaste` mit `e.preventDefault()` und `e.clipboardData.getData('text/plain')`.
3. **🟠 [High] Unscoped Global-CSS leakt aus dem Editor ins Hauptspiel:** [`Editor.css`](../src/components/Editor/Editor.css#L609-L626), [`L856-L965`](../src/components/Editor/Editor.css#L856-L965), [`L1207-L1236`](../src/components/Editor/Editor.css#L1207-L1236) stylen `input[type="range"]`, `input[type="color"]` und `[data-type="..."]` global → nach Besuch von `/editor` sind Slider in `Settings`, `OrbitStats`, `FlightOptions` und `FlightTrack` dauerhaft umgestylt. **Fix:** Mit `.editor-layout ` scopen.
4. **🟠 [High] Touch & Tastatur in Kern-Controls unbenutzbar:**
   - `SearchableDropdown`: Keine `ArrowUp`/`ArrowDown`/`Enter`/`Escape`-Bedienung, keine `listbox`/`option`-ARIA-Rollen.
   - `GradientPicker`: Presets funktionieren nur per HTML5-Drag (unbenutzbar auf Touch & Tastatur), Löschen nur per Doppelklick.
   - `DetailView`: Formatting-Toolbar verschwindet beim `onBlur` (per `Tab` unerreichbar) und wird per `bottom: 0` + `transform: translateY(-100%)` doppelt nach oben aus dem Viewport geschoben ([`L1137-L1161`](../src/components/Editor/DetailView.tsx#L1137-L1161)).
   - `CommandPalette`: `Escape` propagiert weiter und schließt gleichzeitig `PlayDock`; kein Focus-Trap; Cursor wird bei 0 Treffern `-1`.
   - `PlayDock`: „Esc schließt“ funktioniert nicht mehr, sobald der Nutzer ins Spiel-`<iframe>` geklickt hat.
5. **🟡 [Medium] Layout-, Kontrast- & Formular-Mängel:**
   - **Tablet-Lücke (769–1024px):** `.editor-validation-panel` wird ab `1024px` ausgeblendet, `.editor-content { padding-right: 300px }` aber erst ab `768px` entfernt ([`Editor.css`](../src/components/Editor/Editor.css#L191), [`L973`](../src/components/Editor/Editor.css#L973), [`L1036`](../src/components/Editor/Editor.css#L1036)).
   - **Horizontaler Überlauf** in `SpawnConfigCompact` Reihe 2 bei Distraktoren mit `hp` (`4 × 25% + 2.25rem`).
   - **Emoji-Truncation:** `AddNewDialog.tsx:169` nutzt `maxLength={2}` (UTF-16 Code Units) → Multi-Code-Unit-Emojis (`⚗️`, `🇩🇪`, `👨‍⚕️`) werden abgeschnitten/blockiert.
   - **Irreführender Kontrast-Schwellwert:** `ContrastMeter.tsx` markiert ab `2.0:1` grün statt WCAG AA (`4.5:1` Text / `3.0:1` Grafik); `EditorHeader`-Breadcrumbs erzwingen weiße Schrift auch auf hellen Theme-Farben.
   - **Fehlende `type="button"`** auf >25 Buttons quer durch den Editor, fehlende `<label htmlFor>`-Zuordnungen, fehlende `:disabled`-Styles und entferntes `:focus-visible`-Outline, sowie blockierende `window.alert`/`confirm`/`prompt`-Dialoge.

---

## 6. Usability & UX-Review (Autoren-Workflows, Ergonomie & Orientierung)

Aus Sicht von Autoren, die täglich Dutzende bis Hunderte Runden anlegen, prüfen und pflegen, sind die größten Reibungspunkte nicht nur technische Bugs, sondern Brüche im Bedienkonzept:

### 6.1 Speicher-Mentalmodell: 4 widersprüchliche Wege & falsche „Gespeichert“-Signale
| Aktion | Was tatsächlich gespeichert wird | UX-Problem |
|---|---|---|
| Header `💾 Save Changes` / `Strg+S` in **TableView** | Alle geänderten Runden | Klar, aber einzelne Zeilen zeigen nicht an, *welche* Zeilen geändert sind (`.editor-table-input.unsaved` in `Editor.css:434` ungenutzt). |
| Header `💾 Save Changes` / `Strg+S` in **DetailView** | **Nur** die aktive Runde | Gleicher Button-Text wie in TableView; setzt `DetailView`'s lokales `dirty`-Flag **nicht** zurück → `DetailView` zeigt weiter `💾 Save & Back` + `Discard Changes`, obwohl der Header schon `✅ Saved` meldet ([DetailView.tsx](../src/components/Editor/DetailView.tsx#L1515-L1522), [EditorLayout.tsx](../src/components/Editor/EditorLayout.tsx#L417-L436)). |
| `DetailView`: `← Back` / `💾 Save & Back` | Speichert heimlich beim Zurückgehen | Kein „Speichern & hier bleiben“-Button im DetailView; `handleBack` ([L1757-L1763](../src/components/Editor/DetailView.tsx#L1757-L1763)) speichert automatisch und verlässt die Ansicht. |
| `MetadataEditor`: Save Universe/Theme/Chapter | Nur Metadaten | Kein eigener Dirty-Indikator, **setzt aber global `hasUnsavedChanges(false)`** ([EditorLayout.tsx](../src/components/Editor/EditorLayout.tsx#L785), [L811](../src/components/Editor/EditorLayout.tsx#L811), [L836](../src/components/Editor/EditorLayout.tsx#L836)) → ungespeicherte Runden werden als „Saved“ getarnt! |
| `TextParserModal`: `💾 Speichern` | Schreibt sofort in Supabase | Aktualisiert `baselineRef` nicht → markiert gerade gespeicherte Runden fälschlich als „ungespeichert“ ([TableView.tsx](../src/components/Editor/TableView.tsx#L719-L759)). |

- **Verbesserung:** Eine einzige Wahrheitsquelle für Dirty-State; Metadaten-Dirty strikt von Runden-Dirty trennen; in `DetailView` eine **sticky Aktionsleiste** mit getrenntem `Speichern`, `Zurück` (mit Nachfrage falls dirty) und `Verwerfen`; geänderte Zeilen in `TableView` sichtbar markieren.

### 6.2 Orientierung, Navigation & Tastenkürzel
- **4 überlappende Navigationsflächen** (Sidebar, Breadcrumbs, `ChapterFilmstrip`, `CommandPalette`) verhalten sich uneinheitlich:
  - Klick auf Root-Breadcrumb `WordRush Editor` ([EditorHeader.tsx](../src/components/Editor/EditorHeader.tsx#L50)) navigiert zu `/editor`, leert aber den State **nicht** ([EditorLayout.tsx](../src/components/Editor/EditorLayout.tsx#L180-L198)) → alte Daten bleiben sichtbar.
  - `EditorSidebar` zeigt bei Themes rohe Slugs (`icd10`) statt Anzeigenamen ([L321](../src/components/Editor/EditorSidebar.tsx#L321)); `handleUniverseChange` setzt nicht `/editor/:universeId` in die URL (Reload verliert Auswahl).
  - `ChapterFilmstrip` steht unnötig auch über der `TableView` (doppelt die Tabelle, verbraucht vertikalen Platz) statt nur in `DetailView` für schnelles Runden-Blättern.
  - **Kein Schutz bei In-App-Navigation:** `beforeunload` warnt beim Tab-Schließen, aber Sidebar-, Breadcrumb-, Back- und Filmstrip-Klicks verwerfen ungespeicherte Änderungen lautlos.
- **`CommandPalette` unsichtbar + direkter Shortcut-Konflikt:**
  - `Strg+K` ([EditorLayout.tsx](../src/components/Editor/EditorLayout.tsx#L537-L541)) hat nirgends in der UI einen sichtbaren Button oder Hinweis — gleichzeitig wirbt `DetailView` ([L1258](../src/components/Editor/DetailView.tsx#L1258)) mit `Strg+K` für **Kursiv**! Im Textfeld feuern **beide gleichzeitig** (Text wird kursiv UND die Palette springt auf).
  - `Strg+F`/`G`/`H`/`E` in `DetailView` überschreiben Standard-Browser-Shortcuts statt etabliertem `Strg+B` / `Strg+I`.
- **Falle `📥 Auto-load all theme items`:** Aktivieren der Checkbox ([EditorSidebar.tsx](../src/components/Editor/EditorSidebar.tsx#L329-L363)) leert `selectedChapter` und deaktiviert/versteckt stillschweigend 6 Kernfunktionen (`Chapter Stats`, `ValidationPanel`, `Play Chapter`, `+ New Item`, `Discard`, `TextParser`). Abwählen stellt nichts wieder her.

### 6.3 Vertikale Überladung & Informationshierarchie (`MetadataEditor` & `DetailView`)
- **~300–1000 px Raumverlust auf Desktop:** `MetadataEditor` ist auf Desktop permanent über `TableView`/`DetailView` montiert (ohne Einklapp-Toggle!) und frisst inkl. `ChapterFilmstrip` bereits eingeklappt ~280–300 px, aufgeklappt bis zu 1.000 px ([EditorLayout.tsx](../src/components/Editor/EditorLayout.tsx#L690-L709)). Auf einem 1440px-Monitor bleiben der Tabelle neben 250px Sidebar + 300px ValidationPanel nur ~858px Breite für 1.460px Spaltenbreite.
- **Umgekehrte Priorität in `DetailView`:** Seltene Admin-Sektionen (`📤 Media`, `🔀 Move or Copy`, `🔗 Related Items`, `📝 Meta`) sind auf Desktop **alle dauerhaft aufgeklappt**, während `🎨 Visual & Spawn` als einziges ganz unten eingeklappt ist ([DetailView.tsx](../src/components/Editor/DetailView.tsx#L813-L840)).
- **Gefährliche Platzierung ohne Sicherheitsnetz:**
  - `🎲 Randomize All` sitzt direkt neben dem Aufklapp-Button von `Visual & Spawn` ([DetailView.tsx](../src/components/Editor/DetailView.tsx#L3318-L3330)) und überschreibt bei einem Fehlklick **alle** Visual-/Spawn-Werte ohne Nachfrage und ohne Undo.
  - `Remove` auf Correct-/Distractor-Karten ([L2401](../src/components/Editor/DetailView.tsx#L2401), [L2674](../src/components/Editor/DetailView.tsx#L2674)) löscht sofort alle Texte/Quellen/Details ohne Bestätigung und ohne Undo.
- **Verbesserung:** `MetadataEditor` als kompakten Header-Button / Drawer auslagern; `DetailView` in 2–3 Tabs oder standardmäßig eingeklappte Sekundär-Akkordeons gliedern (*Inhalt* | *Visual & Spawn* | *Meta & Verknüpfungen*); `ValidationPanel` als einklappbaren Drawer mit Fehler-Badge im Header umsetzen; `Randomize All` und `Remove` absichern.

### 6.4 Alltags-Workflows: Tabelle, Bulk-Aktionen, Text-Parser & PlayDock
- **TableView – Emoji-Dichte & Fallen:**
  - 6 gestapelte Emoji-Buttons pro Zeile (`💾 🗑️ ✏️ 📝 📋 🌐`) ohne sichtbare Labels; `📋` bedeutet gleichzeitig *Klonen* in der Zeile und *Kompaktansicht* im Tabellenkopf ([TableView.tsx](../src/components/Editor/TableView.tsx#L1014), [L1237](../src/components/Editor/TableView.tsx#L1237)).
  - Bulk-`Publish` ([L226-L237](../src/components/Editor/TableView.tsx#L226-L237)) **invertiert** jede Zeile einzeln: bei gemischter Auswahl werden bereits veröffentlichte Runden versehentlich zurückgezogen.
  - **Undo verschwindet beim Abwählen:** Der `Rückgängig`-Button liegt innerhalb des Selection-Docks ([L1813-L1817](../src/components/Editor/TableView.tsx#L1813-L1817)) — sobald man die Auswahl aufhebt, ist Undo weg; außerdem deckt Undo weder `Spawns`, noch `1–9`/`P`, noch Zell-Edits ab.
  - Inline-Hinzufügen (`+ ✅`, `+ ❌`) möglich, aber kein Inline-Löschen einzelner Einträge; Suche ignoriert `redirect`, `source`, `detail`, `tags` und hat keinen `×`-Reset.
  - **Widersprüchliche Zeichenlimit-Warnungen:** Compact warnt ab 25/30/35/18 Zeichen, Expanded ab 50/120/120/40, `ValidationPanel` ab 60 Zeichen (und prüft `base.context` gar nicht).
- **TextParserModal – Reibung beim Massenerfassen:**
  - Jedes `Enter` feuert einen Toast (`handleValidate` in [L644-L646](../src/components/Editor/TextParserModal.tsx#L644-L646)) statt stiller Inline-Validierung.
  - Klick neben das Modal verwirft den kompletten Text ohne Nachfrage; Überschrift sagt auch im Edit-Modus „Create New Items“; Vorschau zeigt maximal 3 Runden ohne Gesamtanzahl und verschwindet komplett bei einem einzelnen Tippfehler.
- **PlayDock – Testen veralteter Daten:**
  - Startet `Play Chapter`/`Play Item` ohne Warnung bei ungespeicherten Änderungen (Autor testet alten DB-Stand), hat keinen `↻ Neu laden`-Button, überdeckt mit festen `440×280px` das `ValidationPanel` und reagiert nicht auf `Esc`, sobald Fokus im Spiel-`<iframe>` ist. Der Button `Himmel → Farbe` hat keine Erklärung und färbt Objekte auf Hintergrundfarbe (Tarnung!).

### 6.5 Rich-Text / WYSIWYG, Farb-Studio & Formular-Ergonomie
- **WYSIWYG & Formatierung (`DetailView`):**
  - Die schwebende Formatierungs-Toolbar erscheint schon beim Laden ohne Fokus, **verdeckt das Eingabefeld direkt darüber** (`Word`/`Redirect`/`Source`) und verschwindet im WYSIWYG nach `blur` nie wieder ([DetailView.tsx](../src/components/Editor/DetailView.tsx#L810), [L1194-L1281](../src/components/Editor/DetailView.tsx#L1194-L1281)).
  - 12 proprietäre Markup-Regeln (`{gap}`, `[chip]`, `(term)[Expansion]`, `*+`, `*-`, `==...==`, `<u>...</u>`) haben kein sichtbares Cheat-Sheet; nummerierte Listen zeigen im WYSIWYG immer `1.`; Rechtschreibprüfung ist im WYSIWYG aus (`spellCheck={false}` bei [L747](../src/components/Editor/DetailView.tsx#L747)); `(A)` nutzt blockierendes `window.prompt` und ist im WYSIWYG nicht nachbearbeitbar.
- **Farb- & Visual-Studio (`ColorField`, `GradientPicker`, `VisualConfig`, `SpawnConfigCompact`):**
  - Versteckter Reset: Klick auf das `eigen`-Badge in `ColorField`/`GradientPicker` setzt die Farbe ohne Symbol (`↺`) oder Tooltip zurück; Änderung an `Primary` schreibt über `paintPrimary()` stillschweigend `Accent`, `Gradient` und `Laser` um (ohne Undo).
  - `ColorChainBar` vermischt 3 verschiedene Eigenschaften (`colorPrimary`, `backgroundGradient[0]`, `base.visual.color`) in einer Leiste; Klick auf `Objekt` macht in `TableView` gar nichts und scrollt in `DetailView` nicht zum Ziel.
  - `GradientPicker`: 45 Presets nur per Drag&Drop (auf Touch/Tastatur tot), kein freier Hex-Input, `+ Stopp` erlaubt 3+ Stopps obwohl Parallax/Spiel nur 2 nutzt.
  - `VisualConfig`: Emoji-Checkboxen (`💫 📳 ✨`) ohne Text-Label, Font-Size-Slider ohne aktuellen Zahlenwert, Canvas zeigt fest `'Word'` statt des echten Worts, Correct/Distractor haben `showPreview={false}` (gar keine Form-Vorschau).
  - `SpawnConfigCompact`: Reihe 2 (`behavior`, `points`, `hp`, `damage`) hat **null sichtbare Labels** — sobald Werte drin stehen, verschwinden die Placeholder und der Nutzer sieht nur `[linear inward ▾] [10] [1]`. Einheiten fehlen (`Speed: 1.0`, `Spawn Rate`), und `SpawnStage` animiert bei Behavior-Wechsel nicht (nur beim Ziehen eines Sliders).
- **Windows-Dark-Mode-Bug & fehlendes Correct-Image-Feld:**
  - `.editor-form-select` ([Editor.css](../src/components/Editor/Editor.css#L687-L696)) setzt `color: white` ohne `color-scheme: dark` / `option`-Styling → auf Windows rendern native Dropdown-Optionen **weiß auf weiß (unlesbar)**.
  - Bei `Correct`-Einträgen öffnet das Umschalten auf `Type = Image` überraschend sofort den OS-Dateidialog, bietet aber nirgends ein URL-Eingabefeld oder eine Bildvorschau (anders als `Base`); `Distractors` haben gar keinen `Type`-Wähler.
- **Drag-Only-Reihenfolge (`collectionOrder`):** Sortieren geht nur über einen kleinen, den `Duplizieren`-Button überlappenden `⋮⋮`-Griff ohne `#1`/`#2`-Badge und ohne `↑`/`↓`-Buttons für Tastatur/Touch.

### 6.6 Sprachkonsistenz (DE/EN-Mix) & Mobil-/Tablet-Ergonomie
- **Durchgängiger DE/EN-Mischmasch:** Sogar innerhalb einzelner Leisten und Sätze werden Englisch und Deutsch gemischt — z. B. Selection-Dock `3 ausgewählt · Level +1 · Publish · Spawns · Löschen · Rückgängig` ([TableView.tsx](../src/components/Editor/TableView.tsx#L1805-L1817)), Befehl `Farben: Correct auf Accent, Distraktoren daneben` ([EditorLayout.tsx](../src/components/Editor/EditorLayout.tsx#L570)), Header `← Back · Autor / Im Spiel · Save Changes`, `TextParserModal` (englische Fehlermeldungen + deutsche Buttons/Hinweise). **Empfehlung:** Konsequent auf **Deutsch** vereinheitlichen.
- **Mobil & Tablet:**
  - `769–1024px`: 300px totes schwarzes Loch rechts + Validation komplett unerreichbar.
  - Scroll-Hide in `EditorLayout` greift bei `TableView` nicht (innerer Scroll-Container) und blendet im `DetailView` ausgerechnet die `Save Changes`-Leiste aus, wenn man weit unten ist.
  - `TableView`-Toolbar und `.editor-selection-dock` umbrechen nicht (`flex-wrap` fehlt) → Clipping auf Smartphones; `.editor-parser-split` stapelt auf Mobil nicht vertikal; Touch-Targets (`24px` Row-Buttons, `S+W`/`S`/`W`-Mini-Pills) sind deutlich unter 44×44px; `mobileDetailsModal` hat keine Formatierungs-Toolbar und verwirft bei Overlay-Tap sofort alle Eingaben.

---

## 7. Priorisierter Maßnahmenplan

### Phase 1 – Sofort (Datenverlust, Crashs & UX-Blocker stoppen) — ✅ Umgesetzt
1. ✅ **`TableView.tsx`:** `loadRevision`-Reset (inkl. `selectedItems`/`undoEntry`/`laserId`/`editingItem`/`scrollTop`), `handleBulkDelete` auf `itemsToDelete` + `itemsRef.current`, `handleQuickClone` deep-clonen & UUIDs strippen + volle `chapter`-ID, `handleSaveParsedItem`-Crash/Spinner-Lock/onPersisted gefixt, Flush vor `onItemSelect`, `useLayoutEffect`-Sync über `lastCommittedRef` repariert, Modal-Guard in `onKey`.
2. ✅ **`DetailView.tsx` & `EditorLayout.tsx`:** `<DetailView key={selectedItemId} />`, `handleDiscard` mit `baselineItemRef`, `contentEditable={!collapsed}` + `prevCollapsedRef` + Plain-Text-`onPaste`, `TextParserModal.onSave` vollständig repariert, Stale-Closures in Upload/Save + synchroner `savingRef`-Lock + `onPersisted`/`savedRevision`; Dirty-State zwischen Header, DetailView & MetadataEditor entkoppelt (+ Cache/State-Update nach Metadata-Save); In-App-Navigationswarnung bei ungespeicherten Änderungen; Root-Breadcrumb-Reset; `Strg+K`-Kollision (Kursiv → `Strg+I`, Fett → `Strg+B`) aufgelöst; `loadChapterData`-Sequenz-Cancellation.
3. ✅ **`TextParserModal.tsx` & `textParser.ts`:** `parseText`/`itemToText` extrahiert + Vitest-Tests, `pendingCid`/`pendingRid` getrennt, `!currentItem?.base`-Guard, echte 1-basierte Zeilennummern, `setTimeout(..., 0)`-Crash entfernt, Save-Button während Async-Save gesperrt, Toast-Spam bei `Enter` durch stille Inline-Validierung ersetzt, Backdrop-Schutz + Escape-Bestätigung.
4. ✅ **Persistenz & Lesbarkeit:** Fehlende 4 Felder (`spawn_delay`, `pattern`, `hp`, `sound`) + `uuid`-Filter in `SupabaseLoader.ts` (`updateRound`/`deleteRound`/`saveCompleteItem`) + `console.timeEnd` in `finally`; `color-scheme: dark` + `option`-Styling für Windows-`<select>`s; `769–1024px`-300px-Lücke + `.editor-palette-backdrop` Z-Index (`2500`) in `Editor.css` korrigiert. *(Hinweis: `VITE_ATOMIC_WRITES` bleibt env-gesteuert, bis die Postgres-RPC auf Prod verifiziert ist.)*

### Phase 2 – Kurzfristig (Speicher, FPS & tägliche Autoren-Effizienz) — ✅ Umgesetzt
5. ✅ **Performance & Speicher:** `SpawnStage.tsx` Idle-RAF gestoppt + `dt` + `place()`-Fix; `DetailView` Inline-`autoResizeTextarea`-Refs entfernt & `react-dom/server` durch puren HTML-Builder (`contextMarkupHtml.ts`) ersetzt; `TableView` `onScroll`-rAF + gehoisteter `Intl.Collator` + `colSpan`/Virtualizer-Fix (`editorVirtual.ts`) + 4-Worker-Pool + Modal-Guard in `onKey`; `EditorSidebar` Cancellation + Default-Scope `'chapter'` + Direkt-URL-Jump; `JSONLoader`-LRU-Cache (max. 50 Kapitel); `ChapterFilmstrip` RAF-Cancel + Drag-vs-Click-Fix.
6. ✅ **Usability Quick Wins:**
   - Sticky Aktionsleiste in `DetailView` (`Speichern` / `Speichern & Zurück` / `Text-Parser` / `Verwerfen`), `↑`/`↓`-Buttons + `#1`/`#2`-Badges, `showConfirm`-Bestätigung für `Remove` & `Alles zufällig würfeln` (in den aufgeklappten Visual-Block verschoben), Related-Theme-Filter & Toolbar-Positionierung gefixt.
   - `MetadataEditor` & Sekundär-Sektionen (`Medien`, `Verschieben/Kopieren`, `Verwandte`, `Meta`, `Visual`) standardmäßig einklappbar; `ValidationPanel` als aufklappbarer Drawer (auch auf Tablet/Mobile zugänglich, Error-First, Filter-Tabs, „Alle anzeigen“, `WeakMap`-Cache); `ChapterFilmstrip` nur im `DetailView`.
   - `TableView`: Bulk `Publish` in explizites `Veröffentlichen`/`Entwurf` getrennt, persistentes Undo (inkl. Spawns & `1–9`/`P`) + `×`-Abwählen, sichtbarer `⌘ Strg+K`-Trigger & Validierungs-Badge im Header, `data-dirty`-Indikator pro Zeile, `editor-key-hint` aus `<label>` gelöst.
   - `PlayDock`: Dirty-Warnung/Speichern-vor-Start + `↻ Neu laden`; `SpawnConfigCompact`/`VisualConfig` beschriftet (Labels, Einheiten, echte Wort-Vorschau, Glow-Fix, Behavior-Animation, Popover-Escape/Outside-Click); `GradientPicker` Klick-Auswahl + Hex-Input + `×`-Stopp-Löschen; `colorStudio`-Bugs & WCAG-AA-Schwellwerte (`4.5:1` / `3.0:1`) + Breadcrumb-Kontrast korrigiert; globale CSS-Selektoren gescoped, Z-Index-Skala bereinigt, `editor-sky-drift`-Repaints entfernt & `prefers-reduced-motion` ergänzt; UI durchgängig auf Deutsch vereinheitlicht.

### Phase 3 – Mittelfristig (Struktur, Tests & A11y) — ✅ Umgesetzt
7. ✅ **Aufräumen & Typisieren:** Totes `SpawnConfig.tsx` (nach Portierung von `spawnDelay` in `SpawnConfigCompact.tsx`) und ungenutztes `EditorAutoSave.ts` entfernt; alle ESLint-Warnungen und `any`-Typen in `src/components/Editor` eliminiert (0 Fehler / 0 Warnungen); `localStorage`-Zugriffe über `editorStorage.ts` (`safeGetStorage`/`safeSetStorage`) abgesichert; `AddNewDialog.tsx` streng typisiert + Inline-Validierung + Duplikat-Prüfung + Emoji-`maxLength`-Fix; alle `window.alert`/`confirm`/`prompt`-Aufrufe in `src/components/Editor` durch App-Dialoge (`showToast`, `showConfirm`, `DetailModals` inkl. `abbrModal`) ersetzt.
8. ✅ **Zerlegen & Mobil-Polish:** Validierungslogik in `editorValidation.ts` extrahiert (Single Source of Truth für `ValidationPanel` und `EditorLayout`), Detail-Modals (`MetaSourcesModal`, `MobileSourceModal`, `MobileDetailsModal`, `AbbrModal`) in `DetailModals.tsx` ausgelagert (mit Escape-Handler, Dirty-Guard auf Backdrop/Abbrechen und Formatierungs-Quick-Toolbar im `MobileDetailsModal`); Inline-Bild-URL-Feld inkl. Vorschau, Upload- & Entfernen-Button für `correct.entry.type === 'image'` ergänzt (ohne ungefragtes OS-Filepicker-Popup beim `<select>`-Wechsel); `data-dirty`-Markierung auch in der erweiterten Tabellenansicht ergänzt; `GameLamps` ohne globale DOM-Mutation (`document.querySelector`) auf lokalen React-State umgestellt.
9. ✅ **Vitest-Absicherung & A11y:** Umfassende Unit-Tests ergänzt/erweitert für `textParser.ts`, `editorVirtual.ts`, `colorStudio.ts`, `contextMarkupHtml.ts`, `setByPath.ts` (inkl. Prototype-Pollution-Schutz) und `editorValidation.ts`; Tastatur-/ARIA-Unterstützung in `SearchableDropdown` (Pfeiltasten/Enter/Escape, `listbox`/`option`, 100-Item-Cap), `SplitDropdownButton` (`menu`/`menuitem`, Escape), `CommandPalette` (`combobox`/`aria-activedescendant`), `GradientPicker` (Pfeiltasten/Entf für Stopps, echte Status-Badges), `ColorField` (`useId`), `ColorChainBar` (`role="group"`/`aria-current`), `AddNewDialog` (`dialog`/Escape/Backdrop) und `DetailModals` nachgerüstet.

### Phase 4 – Architektur, Zerlegung & Wartbarkeit (§4) — ✅ Umgesetzt
10. ✅ **Toter Code & Ressourcen-Leaks (§4.1 / §3.1):** Ungenutzte CSS-Klassen (`.editor-sidebar-dropdown`, `.editor-game-toggle--spaced`) entfernt, duplizierte Collapse-Toggle-Regeln in `Editor.css` konsolidiert, ungenutzte `showLoadAll`/`onLoadAll`-Props aus `SearchableDropdown.tsx` entfernt, detached `document.createElement('input')` in `DetailView.tsx` durch ein einziges gemountetes `<input type="file" ref={fileInputRef}>` ersetzt und den Tag-Autocomplete-`mousedown`-Listener auf offenen Zustand begrenzt.
11. ✅ **Zerlegung von `DetailView` & `TableView` (§4.2):**
    - `DetailView.tsx` um ~840 Zeilen verschlankt durch Auslagerung von `richText/markupSerializer.ts`, `richText/WysiwygContextEditor.tsx`, `DetailMoveCopySection.tsx`, `DetailRelatedSection.tsx` und `DetailMetaSection.tsx`.
    - `TableView.tsx` um ~510 Zeilen verschlankt durch Extraktion der reinen Parser-Merge-Logik (`tableParserApply.ts`) und der geteilten, memoisierten Zeilen-Metazellen (`RoundRowMetaCells.tsx` für Compact + Expanded).
12. ✅ **Anti-Patterns, Typisierung & Tests (§4.3):** Alle verbliebenen imperativen `onMouseEnter`/`onMouseLeave`-DOM-Style-Mutationen durch CSS-Klassen (`.editor-related-row`, `.editor-tag-remove`, `.editor-tag-suggestion`) ersetzt, instabile Index-Keys (`correct.uuid`/`distractor.uuid`/`tag`) stabilisiert, `SpawnConfigCompact.tsx` mit streng typisierten `handleFloatChange`/`handleIntChange` & `aria-label`s gehärtet und neue Vitest-Suites für `markupSerializer.ts` (6 Tests) sowie `tableParserApply.ts` (3 Tests) ergänzt.

### Phase 5 – CSS, Barrierefreiheit (A11y) & Security-Abschluss (§5) — ✅ Umgesetzt
13. ✅ **Z-Index-Skala & Focus/Disabled-Styles (§5.1 / §5.5):** Einheitliche Z-Index-CSS-Variablen (`--editor-z-table-head`, `--editor-z-sticky`, `--editor-z-dock`, `--editor-z-play-dock`, `--editor-z-drawer`, `--editor-z-header`, `--editor-z-palette`, `--editor-z-overlay`) in `Editor.css` eingeführt; `:focus-visible`-Ring auf Links und `[contenteditable="true"]` erweitert sowie `:disabled`-Styles für Inputs/Selects/Textareas ergänzt.
14. ✅ **Tastatur-Fokus & Modals (§5.4):** `DetailView`-Formatierungs-Toolbar per Container-`onBlur` (`!currentTarget.contains(relatedTarget)`) per `Tab` erreichbar gemacht (und schließt jetzt auch im WYSIWYG sauber beim Verlassen) + `role="toolbar"`; `CommandPalette` mit `Tab`/`Shift+Tab`-Focus-Trap und Focus-Restore beim Schließen versehen; `PlayDock` lauscht via Same-Origin-`iframe`-`onLoad` auch nach Klick ins Spielfeld auf `Escape`.
15. ✅ **Vollständige Button-Semantik (§5.5):** Alle verbliebenen `<button>`-Elemente ohne `type="button"` in `DetailView.tsx` und `TableView.tsx` ergänzt (0 fehlende `type`-Attribute im gesamten Editor).

### Phase 6 – Usability- & Workflow-Feinschliff (§6) — ✅ Umgesetzt
16. ✅ **WYSIWYG, Markup-Spickzettel & Visual-Sprung (§6.5):** `spellCheck={true}` im `WysiwygContextEditor` aktiviert; aufklappbarer `?`-Markup-Spickzettel (alle 12 Syntax-Regeln) direkt in der `DetailView`-Toolbar ergänzt; Klick auf `Objekt` in `ColorChainBar` öffnet jetzt die Visual-Sektion im `DetailView` und scrollt sanft dorthin.
17. ✅ **Tabellen-Alltag, Suche & Zeichenlimits (§6.4):** Volltextsuche in `TableView` um `meta.source`, `meta.detail`, `meta.tags` sowie `entry.source` erweitert + `×`-Reset-Button ergänzt; `📋`-Symbol-Kollision gelöst (`▦ Kompakt` / `☰ Erweitert`); Kontext-Zeichenlimits zwischen Kompakt-, Erweitert-Ansicht und `ValidationPanel` einheitlich auf `60` Zeichen harmonisiert; Inline-Löschen (`×` mit Bestätigung + Undo) für einzelne Antworten/Ablenker in der erweiterten Ansicht ergänzt.
18. ✅ **Metadaten-Dirty-Status, Auto-Load-Schutz & Mobil-Ergonomie (§6.1 / §6.2 / §6.4 / §6.6):** `MetadataEditor` zeigt eigene `●`-Dirty-Indikatoren, sperrt unveränderte Speichern-Buttons und bietet `↺ Farben zurücksetzen` nach `Primary`-Auto-Harmonisierung; `EditorSidebar` merkt sich das vorherige Kapitel vor `📥 Alle Themen-Runden` (stellt es beim Abwählen wieder her) und zeigt einen klaren Hinweis; `PlayDock` rückt bei offenem `ValidationPanel` automatisch nach links (`right: 324px`); Touch-Targets auf Mobil vergrößert und verbliebene DE/EN-Mischtexte auf Deutsch vereinheitlicht.
