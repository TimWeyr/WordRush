# WordRush - AI Agents & Automation Guide

**Last Updated:** August 2026
**Project:** WordRush - Educational 2D Shooter Game
**Version:** 0.3.1 (package.json)

This document provides guidance for AI development assistants, automated scripts, and CI/CD agents working with the WordRush project.

---

## Key Project Files

**Architecture & Types:**
- `src/types/content.types.ts` - Content structure types (Universe, Theme, Chapter, Item)
- `src/types/game.types.ts` - Game entity types
- `src/types/progress.types.ts` - Learning state and progress tracking
- `src/types/database.types.ts` - Hand-written Supabase schema types (**not used as client generic yet**)
- `TYPES.md` - Complete type documentation

**Core Game Engine:**
- `src/core/GameLoop.ts` - Main game loop (requestAnimationFrame, delta cap 100ms)
- `src/core/Renderer.ts` - Canvas rendering system
- `src/core/CollisionSystem.ts` - Collision detection: words are hit where their label is drawn, everything else is a circle

**Game Logic:**
- `src/logic/ShooterEngine.ts` - Main game orchestration (~1200 lines)
- `src/logic/flightPlan.ts` - Lane, speed and start time per word, computed each round so that no word overtakes another. `items.speed`, `spawn_position`, `spawn_spread` and `behavior` no longer steer the flight
- `src/logic/answerSelection.ts` - Which words of a large round appear: new words by `items.level`, plus places for earlier mistakes
- `src/logic/LearningStateManager.ts` - Progress tracking
- `src/logic/GalaxyLayout.ts` - Planet/moon positioning algorithms

**Galaxy Navigation:**
- `src/components/GalaxyUniverseView.tsx` - Rotational planet orbit view (horizontal scroll, inertia, snapping)
- `src/components/GalaxyPlanetView.tsx` - Single planet with moons (pan & zoom)
- `src/components/GalaxyRenderer.ts` - Galaxy rendering (sun, planets, moons)

> **Note:** There is NO `GalaxyMap.tsx` anymore - it was split into the two views above. The old `GalaxyMap.*_dec` copies, `UniverseSelector`, and `SpeedLines.ts.disabled` have been removed.

**Content System (all content lives in Supabase):**
- `src/infra/supabase/client.ts` - Supabase client singleton (`VITE_SUPABASE_*`)
- `src/infra/supabase/contentClient.ts` - Second client for content DB (own env fallback)
- `src/infra/utils/SupabaseLoader.ts` - Direct Supabase database operations
- `src/infra/utils/JSONLoader.ts` - Content loading utilities with cache; loads from Supabase, has legacy JSON fallback paths
- `src/infra/utils/DBToItemTransformer.ts` - Transforms DB rows (incl. JOIN on chapters) into Item objects
- `src/components/Editor/` - Visual editor at `/editor`

**Auth:**
- `src/infra/auth/AuthContext.tsx` - Session handling (getSession + onAuthStateChange)
- `src/components/Auth/ProtectedRoute.tsx` - Editor gate: requires verified email (client-side only)

---

## Coding Standards

**TypeScript:**
- Strict mode is ON (`strict`, `noUnusedLocals`, `noUnusedParameters`)
- Prefer interfaces over types for public APIs
- Use explicit return types for public functions
- Avoid adding new `any` - the persistence/editor layer has ~100 existing ones; do not increase
- Follow naming conventions: PascalCase classes/components, camelCase functions/variables
- Path alias: `@/*` maps to `src/*`

**React:**
- Functional components with hooks only
- CSS Modules / plain CSS files per component (`.module.css` or `.css` alongside `.tsx`)
- Respect `react-hooks/rules-of-hooks`: never call hooks inside callbacks or conditions (known violations exist in Editor components - fix, don't copy)
- Keep new components focused and small (existing god-components like DetailView.tsx are tech debt, not a pattern)

**Game Development:**
- All game entities extend `GameObject`
- Keep game loop logic separate from rendering
- Do not add allocations in the hot loop where avoidable
- Do not bypass CollisionSystem
- GameLoop must not be recreated on state changes (use refs for callbacks that depend on frequently changing state like `score`)

---

## Content System

**Storage:** All content (Universes, Themes, Chapters, Items) is stored in **Supabase** tables (`universes`, `themes`, `chapters`, `rounds`, `items`). There are no JSON content files anymore.

**Hierarchy:**
```
Universe (e.g. "psychiatrie", "englisch")
  └── Theme (e.g. "icd10")
      └── Chapter (e.g. "F32_Depression")
          └── Round → Items (e.g. "BC_001")
```

**Creating content:** Always use the Editor at `/editor`:
- Table View / Detail View for editing
- Text Parser for bulk creation (`b.` base, `c.` correct, `d.` distractor, `l.` line format)

**Database relations:**
- `rounds.chapter_uuid` → `chapters.uuid` (primary relation, NOT NULL)
- `rounds.chapter_id` → `chapters.id` (optional, human-readable)
- **Important:** Always load rounds with JOIN to get `chapters.id`. See `SupabaseLoader.loadRoundsWithItems()`.
- **Never load chapters in a loop.** Use `jsonLoader.loadChapters()` / `loadAllThemeItems()`, which bundle everything that is not cached. They throw on a database error.

**Known pitfalls:**
- `saveCompleteItem()` / `deleteRound()` are NOT transactional (delete + re-insert pattern) - see AUDIT.md §1.2
- Many loader methods return `[]` silently on DB errors - distinguish "empty" vs "failed" carefully when debugging
- Schema contains typo field `obsoloete_uuid` (documented in database.types.ts)

### Legacy Python Scripts

The ~20 `*.py` scripts in the project root (`generate_*.py`, `export_*.py`, etc.) are **legacy**. They generated JSON content that predates the Supabase migration. Do not use or extend them; content goes through the Editor.

---

## Color System & Usage

Hierarchical color system; each level can override the previous:

| Level | Properties | Used for |
|---|---|---|
| **Universe** | `colorPrimary`, `colorAccent`, `backgroundGradient[]`, `laserColor?` | Planet rendering + glow (`GalaxyRenderer.ts`), background of universe selection, particle accents, laser fallback |
| **Theme** | `colorPrimary`, `colorAccent`, `backgroundGradient[]`, `laserColor?` | Overrides universe colors when theme selected; laser color priority: `theme.laserColor` > `universe.laserColor` > `"#4a90e2"` |
| **Chapter** | `backgroundGradient[]` | Game background during play; `[0]` = main layer, `[1]` = parallax layer; overrides theme gradient |
| **Item** | `base.visual.color`, `correct[].visual.color`, `distractors[].visual.color` | Object rendering in Shooter mode only |

**Lernmodus override:** Correct objects always render `"#00ff88"`, distractors always `"#ff3333"` - regardless of `visual.color`.

**Best practices:**
- Ensure contrast between backgroundGradient and object colors
- Don't rely solely on color for differentiation (accessibility)
- Entry-level `visual.color` only matters in Shooter mode

---

## URL Parameter Feature

Supported parameters (parsed in `App.tsx` / view components):
- `universes` / `universeIds`: comma-separated filter (e.g. `?universes=psychiatrie,englisch`)
- `universe`: auto-select universe
- `theme`: focus/zoom theme
- `mode`: `lernmodus` | `shooter`
- `preset`: `zen` | `easy` | `medium` | `hard` | `custom`

Presets are defined in `src/config/gameplayPresets.ts` (slider values 0-100 mapped to spawn speed/count etc.).

---

## Game Concepts (for context when coding)

- **Modes:** Lernmodus (green/red color-coded, 10% points) and Shooter Mode (theme colors, full points)
- **Streak:** Consecutive correct collects; survives round changes; streak 5 activates shield
- **Level end:** Last round of chapter triggers ship boost fly-out cinematic
- **Scoring:** Reaction-time bonus, x2 order bonus, penalty for shooting correct objects
- **Ship states:** idle / damage / shield / boost (separate SVGs with idle fallback)
- **Adaptive difficulty:** LearningStateManager increases speed on successful replays

---

## Commands

```bash
npm run dev        # Vite dev server, port 3000
npm run build      # tsc && vite build
npm run preview    # Preview production build
npm run lint       # ESLint (--max-warnings 0 currently FAILING, see below)
```

**Current quality status (Aug 2026, see AUDIT.md):**
- `tsc --noEmit`: clean
- `npm run lint`: 19 errors / 85 warnings (rules-of-hooks violations in Editor, unused disables, prefer-const) - **lint does not pass**
- No tests, no CI workflow configured (`.github/workflows/` empty)
- Known npm audit findings - run `npm audit fix`

---

## What NOT to Do

- ❌ Don't hardcode content - all content lives in Supabase
- ❌ Don't create JSON content files - use the Editor at `/editor`
- ❌ Don't use the legacy Python scripts in root for content
- ❌ Don't modify database schema without updating `database.types.ts` and content types
- ❌ Don't reference `GalaxyMap.tsx` or `UniverseSelector.tsx` - they don't exist / are dead code
- ❌ Don't call hooks inside callbacks/conditions
- ❌ Don't introduce new `any` types
- ❌ Don't commit secrets - env vars via `.env.local` (gitignored): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`

---

## Repo Layout Notes

- Root contains legacy artifacts scheduled for cleanup (see AUDIT.md §2.7): CSV data dumps, Python scripts, `todo.*.md` working lists, loose SQL migrations
- Active docs live in `docs/`; project audit in `AUDIT.md`
- Deployment target is Vercel (`vercel.json` SPA rewrite); production URL e.g. `https://wordrush-gamma.vercel.app`

---

**Maintained by:** WordRush Development Team
