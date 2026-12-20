import { describe, expect, it, vi } from 'vitest';
import { focusedWord, forWordEditor, forWordGame, parseFocus, underline } from './wordFocus';
import { buildSaveCompleteItemArgs } from '@/infra/editor/roundPayload';
import { transformRoundsToItems } from '@/infra/utils/DBToItemTransformer';
import { sceneFor } from '@/effects/FlightStyle';
import { makeNotice } from '@/logic/flightFeedback';
import type { Item } from '@/types/content.types';
import type { ItemRow, RoundRow } from '@/types/database.types';

const entry = { entry: { word: '<u>Past</u> Progressive', type: 'word' }, context: '(Verb)[Info]',
  spawnPosition: .5, spawnSpread: .1, speed: 1, points: 10, pattern: 'linear', visual: {} };
const item: Item = {
  id: 'test', chapter: 'moon', theme: 'grammar', level: 2,
  base: { type: 'word', word: 'I <u>was waiting</u> for you.', visual: { appearance: 'italic' },
    context: '{**Lücke**} [https://example.org] (Zeit)[Erklärung]' },
  correct: [entry],
  distractors: [{ ...entry, entry: { type: 'word', word: '<u>Simple</u> Past' }, redirect: 'I waited', damage: 1 }],
  meta: { difficultyScaling: { colorContrastFade: false, speedMultiplierPerReplay: 1 } },
};

describe('focus in WordRush and plain text for other clients', () => {
  it('uses only exact paired tags, including repetitions, fragments and emoji', () => {
    expect(parseFocus('🎵 <u>go</u> / <u>go</u>ing')).toEqual({ text: '🎵 go / going',
      spans: [{ start: 3, end: 5 }, { start: 8, end: 10 }] });
    for (const raw of ['<u>open', 'lost</u>', '{gap} [link]', '<u>  </u>', '<u><u>x</u></u>', '<img src=x>']) {
      expect(parseFocus(raw)).toBeNull();
    }
  });
  it('does not save broken formatting or interpret arbitrary HTML', () => {
    expect(buildSaveCompleteItemArgs({ ...item, base: { ...item.base, word: '<u>bad' } }, 'chapter').ok).toBe(false);
    expect(parseFocus('<b>literal</b> <u>x</u>')?.text).toBe('<b>literal</b> x');
  });
  it('round-trips base and answers without touching context, redirect or legacy styling', () => {
    const saved = buildSaveCompleteItemArgs(item, 'moon');
    if (!saved.ok) throw Error(saved.error);
    const rows = (saved.args.p_items as unknown as ItemRow[]).map(row => ({ ...row, round_uuid: 'test' }));
    expect(rows.map(r => r.word)).toEqual(['I was waiting for you.', 'Past Progressive', 'Simple Past']);
    expect(rows[0].context).toBe(item.base.context);
    expect(rows[2].redirect).toBe('I waited');
    const [game] = transformRoundsToItems([{ uuid: 'test', id: 'test' } as RoundRow], rows, 'grammar');
    expect(focusedWord(game.base.word!, game.base.visual.appearance)?.spans).toEqual([{start: 2, end: 13}]);
    expect(focusedWord('New sentence', game.base.visual.appearance)).toBeNull();
    const editable = forWordEditor(game);
    expect(editable.base.word).toBe(item.base.word);
    expect(editable.base.visual.appearance).toBe('italic');
    expect(editable.correct[0].entry.word).toBe(entry.entry.word);
    expect(editable.distractors[0].entry.word).toBe(item.distractors[0].entry.word);
    editable.base.word = game.base.word;
    expect(forWordGame(editable).base.visual.appearance).toBe('italic');
  });
  it('draws only the visible part on a wrapped and width-limited line', () => {
    const fillRect = vi.fn();
    const ctx = { measureText: (s: string) => ({ width: s.length * 10 }), fillRect } as unknown as CanvasRenderingContext2D;
    underline(ctx, 'waiting for you.', [{start: 2, end: 13}], 6, 100, 20, 80, 20, '#fff');
    expect(fillRect).toHaveBeenCalledWith(60, 29.8, 35, expect.any(Number));
  });
  it('keeps unstyled moons unchanged and only accepts known styles', () => {
    expect(sceneFor(item)).toBeUndefined();
    expect(sceneFor(item, undefined, 'constructor')).toBeUndefined();
    expect(sceneFor({...item,meta:{...item.meta,tags:['scene:magic']}}, undefined, 'orbit')).toBe('magic');
  });
  it('gives the other film alongside the translation on a shot', () => {
    const note = makeNotice({ type: 'distractor_shot', word: 'x', context: 'text', position: {x: 1, y: 1},
      pointsChange: 10 }, { round: 0, word: 'x', base: 'a', points: 10, event: 'distractor_shot',
      redirect: 'y', film: 'Another Movie' });
    expect(note.hint).toBe('y · Another Movie');
  });
});
