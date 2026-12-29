import { describe, expect, it } from 'vitest';
import { buildPlaySearch, historyMode, parsePlayLocation, screenOf } from '@/navigation/playLocation';

describe('play location', () => {
  it('keeps the rounds of a training mission in order', () => {
    const link = 'universe=u&theme=p&chapter=p%3Am&chapter=q%3An&all=1&round=b&round=a&kind=boss';
    const location = parsePlayLocation(link);
    expect(location.play).toMatchObject({ rounds: ['b', 'a'], kind: 'boss', loadAll: true });
    expect(buildPlaySearch(location)).toBe(link);
    expect(historyMode(location, parsePlayLocation(link.replace('round=a', 'round=c')))).toBe('push');
  });

  it('distinguishes a one-round launch from an old link starting at the same item', () => {
    const link = '?universe=u&theme=p&chapter=m&item=r';
    const old = parsePlayLocation(link);
    const single = parsePlayLocation(link + '&single=1');
    expect(old.play?.single).toBeUndefined();
    expect(parsePlayLocation(buildPlaySearch(single)).play?.single).toBe(true);
    expect(historyMode(old, single)).toBe('push');
    expect(parsePlayLocation(link.replace('item=r','single=1')).play?.single).toBeUndefined();
  });

  it('keeps a planet link on the planet and a chapter link on a fresh game', () => {
    const planet = parsePlayLocation('?universe=englisch&theme=business_english&mode=lernmodus');
    expect(screenOf(planet)).toBe('planet');
    expect(planet.play).toBeUndefined();

    const game = parsePlayLocation('?universe=englisch&theme=business_english&mode=shooter&chapter=verbs&preset=easy');
    expect(screenOf(game)).toBe('game');
    expect(game.play).toEqual({ chapterIds: ['verbs'], index: 0, loadAll: false });
    expect(game.mode).toBe('shooter');
    expect(game.preset).toBe('easy');
  });

  it('round-trips a chaotic universe round without storing score', () => {
    const location = parsePlayLocation([
      '?universes=englisch,alltag',
      'universe=englisch',
      'theme=business_english',
      'mode=shooter',
      'chapter=business_english:verbs',
      'chapter=alltag:aufstehen',
      'all=1',
      'item=BC_001',
      'level=2',
    ].join('&'));

    expect(location.universeFilter).toEqual({ key: 'universes', ids: 'englisch,alltag' });
    expect(location.play).toEqual({
      chapterIds: ['business_english:verbs', 'alltag:aufstehen'],
      index: 0,
      itemId: 'BC_001',
      level: 2,
      loadAll: true,
    });
    expect(buildPlaySearch(location)).toBe(buildPlaySearch(parsePlayLocation(buildPlaySearch(location))));
    expect(buildPlaySearch(location)).not.toContain('score');
  });

  it('keeps the universeIds filter name and drops a chapter list without a theme', () => {
    const location = parsePlayLocation('?universeIds=kunst&chapter=orphans');
    expect(location.universeFilter?.key).toBe('universeIds');
    expect(screenOf(location)).toBe('universe');
    expect(location.play).toBeUndefined();
    expect(buildPlaySearch(location)).toContain('universeIds=kunst');
  });

  it('pushes a screen change and replaces a correction of the same screen', () => {
    const galaxy = parsePlayLocation('?universe=englisch');
    const planet = parsePlayLocation('?universe=englisch&theme=business_english');
    const game = parsePlayLocation('?universe=englisch&theme=business_english&chapter=verbs');
    const nextChapter = parsePlayLocation('?universe=englisch&theme=business_english&chapter=verbs&chapter=nouns&index=1');
    const otherUniverse = parsePlayLocation('?universe=kunst');

    expect(historyMode(galaxy, planet)).toBe('push');
    expect(historyMode(planet, game)).toBe('push');
    expect(historyMode(game, planet)).toBe('push');
    expect(historyMode(game, nextChapter)).toBe('push');
    expect(historyMode(galaxy, otherUniverse)).toBe('replace');
    expect(historyMode(planet, { ...planet, mode: 'lernmodus' })).toBe('replace');
    const tooFar = parsePlayLocation('?universe=englisch&theme=business_english&chapter=verbs&chapter=nouns&index=5');
    expect(historyMode(tooFar, nextChapter)).toBe('replace');
  });

  it('ignores a mode or preset the game does not know', () => {
    const location = parsePlayLocation('?universe=englisch&theme=business_english&mode=arcade&preset=insane&index=-3&level=nope');
    expect(location.mode).toBeUndefined();
    expect(location.preset).toBeUndefined();
    expect(location.play).toBeUndefined();
  });
});
