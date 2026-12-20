import { focusError, forWordGame } from '@/core/wordFocus';
import type { Item } from '@/types/content.types';
import type { ItemRow, RoundRow } from '@/types/database.types';
import type { Json } from '@/types/content.database';

export interface SaveCompleteItemArgs {
  p_chapter_id: string;
  p_round: Json;
  p_items: Json;
}

export type PayloadResult =
  | { ok: true; args: SaveCompleteItemArgs }
  | { ok: false; error: string };

export function buildSaveCompleteItemArgs(item: Item, chapterId: string): PayloadResult {
  if (!chapterId) {
    return { ok: false, error: 'Kapitel fehlt' };
  }
  if (!item.id) {
    return { ok: false, error: 'Runde ohne id' };
  }
  if (item.roundUuid && !item.loadedUpdatedAt) {
    return { ok: false, error: 'Runde ohne geladenen Speicherzeitpunkt' };
  }

  const error = focusError(item);
  if (error) return { ok: false, error };
  item = forWordGame(item);
  const round: { [key: string]: Json | undefined } = {
    id: item.id,
    level: item.level,
    published: item.published ?? true,
    game: item.game ?? 'sw',
    free_tier: item.freeTier ?? false,
    wave_duration: item.waveDuration ?? null,
    intro_text: item.introText ?? null,
    meta_source: item.meta.source ?? null,
    detail: item.meta.detail ?? null,
    meta_tags: item.meta.tags ?? [],
    meta_related: item.meta.related ?? [],
    meta_difficulty_scaling: {
      speedMultiplierPerReplay: item.meta.difficultyScaling.speedMultiplierPerReplay,
      colorContrastFade: item.meta.difficultyScaling.colorContrastFade,
      angleVariance: item.meta.difficultyScaling.angleVariance ?? null,
    },
  };

  if (item.roundUuid) {
    round.uuid = item.roundUuid;
    round.updated_at = item.loadedUpdatedAt;
  }

  const items: Json[] = [
    entryPayload({
      objectType: 'base',
      word: item.base.word ?? null,
      type: item.base.type,
      image: item.base.image ?? null,
      context: item.base.context ?? null,
      color: item.base.visual?.color ?? null,
      variant: item.base.visual?.variant ?? null,
      fontSize: item.base.visual?.fontSize ?? null,
      pulsate: item.base.visual?.pulsate ?? false,
      shake: item.base.visual?.shake ?? false,
      glow: item.base.visual?.glow ?? false,
      tier: item.base.visual?.tier ?? null,
      size: item.base.visual?.size ?? null,
      appearance: item.base.visual?.appearance ?? null,
    }),
    ...item.correct.map((correct, index) => entryPayload({
      objectType: 'correct',
      word: correct.entry.word ?? null,
      type: correct.entry.type,
      image: correct.entry.image ?? null,
      context: correct.context,
      collectionOrder: correct.collectionOrder ?? index + 1,
      level: correct.level ?? 1,
      spawnPosition: correct.spawnPosition,
      spawnSpread: correct.spawnSpread,
      spawnDelay: correct.spawnDelay ?? null,
      speed: correct.speed,
      behavior: correct.behavior ?? null,
      points: correct.points,
      appearance: correct.visual?.appearance ?? null,
      color: correct.visual?.color ?? null,
      variant: correct.visual?.variant ?? null,
      fontSize: correct.visual?.fontSize ?? null,
      pulsate: correct.visual?.pulsate ?? false,
      shake: correct.visual?.shake ?? false,
      glow: correct.visual?.glow ?? false,
      source: correct.source ?? null,
      details: correct.details ?? null,
      pattern: correct.pattern,
      hp: correct.hp ?? null,
      sound: correct.sound ?? null,
    })),
    ...item.distractors.map((distractor) => entryPayload({
      objectType: 'distractor',
      word: distractor.entry.word ?? null,
      type: distractor.entry.type,
      image: distractor.entry.image ?? null,
      context: distractor.context,
      redirect: distractor.redirect,
      level: distractor.level ?? 1,
      spawnPosition: distractor.spawnPosition,
      spawnSpread: distractor.spawnSpread,
      spawnDelay: distractor.spawnDelay ?? null,
      speed: distractor.speed,
      behavior: distractor.behavior ?? null,
      points: distractor.points,
      damage: distractor.damage,
      hp: distractor.hp ?? null,
      appearance: distractor.visual?.appearance ?? null,
      color: distractor.visual?.color ?? null,
      variant: distractor.visual?.variant ?? null,
      fontSize: distractor.visual?.fontSize ?? null,
      pulsate: distractor.visual?.pulsate ?? false,
      shake: distractor.visual?.shake ?? false,
      glow: distractor.visual?.glow ?? false,
      source: distractor.source ?? null,
      details: distractor.details ?? null,
      sound: distractor.sound ?? null,
    })),
  ];

  return {
    ok: true,
    args: {
      p_chapter_id: chapterId,
      p_round: round,
      p_items: items,
    },
  };
}

export function buildCopyArgs(
  source: RoundRow,
  sourceItems: ItemRow[],
  newRoundId: string,
  targetChapterId: string
): PayloadResult {
  if (!targetChapterId || !newRoundId) {
    return { ok: false, error: 'Zielkapitel fehlt' };
  }
  if (sourceItems.length === 0) {
    return { ok: false, error: 'Item-Liste fehlt' };
  }

  return {
    ok: true,
    args: {
      p_chapter_id: targetChapterId,
      p_round: {
        id: newRoundId,
        level: source.level,
        published: source.published,
        game: source.game,
        free_tier: source.free_tier,
        wave_duration: source.wave_duration,
        intro_text: source.intro_text,
        meta_source: source.meta_source,
        detail: source.detail,
        meta_tags: source.meta_tags ?? [],
        meta_related: source.meta_related ?? [],
        meta_difficulty_scaling: source.meta_difficulty_scaling,
        label: source.label,
        source: source.source,
      },
      p_items: sourceItems.map((row) => entryPayload({
        objectType: row.object_type,
        collectionOrder: row.collectionorder,
        word: row.word,
        type: row.type,
        image: row.image,
        context: row.context,
        behavior: row.behavior,
        damage: row.damage,
        redirect: row.redirect,
        spawnPosition: row.spawn_position,
        spawnSpread: row.spawn_spread,
        spawnDelay: row.spawn_delay,
        speed: row.speed,
        points: row.points,
        hp: row.hp,
        sound: row.sound,
        color: row.color,
        variant: row.variant,
        fontSize: row.font_size,
        pulsate: row.pulsate,
        shake: row.shake,
        glow: row.glow,
        tier: row.tier,
        size: row.size,
        appearance: row.appearance,
        pattern: row.pattern,
        level: row.level,
        source: row.source,
        details: row.details,
      })),
    },
  };
}

interface EntryFields {
  objectType: string;
  collectionOrder?: number | null;
  word?: string | null;
  type?: string | null;
  image?: string | null;
  context?: string | null;
  behavior?: string | null;
  damage?: number | null;
  redirect?: string | null;
  spawnPosition?: number | null;
  spawnSpread?: number | null;
  spawnDelay?: number | null;
  speed?: number | null;
  points?: number | null;
  hp?: number | null;
  sound?: string | null;
  color?: string | null;
  variant?: string | null;
  fontSize?: number | null;
  pulsate?: boolean | null;
  shake?: boolean | null;
  glow?: boolean | null;
  tier?: number | null;
  size?: number | null;
  appearance?: string | null;
  pattern?: string | null;
  level?: number | null;
  source?: string | null;
  details?: string | null;
}

function entryPayload(entry: EntryFields): Json {
  return {
    object_type: entry.objectType,
    collectionorder: entry.collectionOrder ?? null,
    word: entry.word ?? null,
    type: entry.type ?? null,
    image: entry.image ?? null,
    context: entry.context ?? null,
    behavior: entry.behavior ?? null,
    damage: entry.damage ?? null,
    redirect: entry.redirect ?? null,
    spawn_position: entry.spawnPosition ?? null,
    spawn_spread: entry.spawnSpread ?? null,
    spawn_delay: entry.spawnDelay ?? null,
    speed: entry.speed ?? null,
    points: entry.points ?? null,
    hp: entry.hp ?? null,
    sound: entry.sound ?? null,
    color: entry.color ?? null,
    variant: entry.variant ?? null,
    font_size: entry.fontSize ?? null,
    pulsate: entry.pulsate ?? null,
    shake: entry.shake ?? null,
    glow: entry.glow ?? null,
    tier: entry.tier ?? null,
    size: entry.size ?? null,
    appearance: entry.appearance ?? null,
    pattern: entry.pattern ?? null,
    level: entry.level ?? null,
    source: entry.source ?? null,
    details: entry.details ?? null,
  };
}
