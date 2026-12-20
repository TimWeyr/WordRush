import { describe, it, expect } from 'vitest';
import { guestDecision, guestSnapshot, progressAt, rememberFlight, takeFlight, type Snapshot } from './orbitProgress';
import type { Item } from '@/types/content.types';

const timeline: Snapshot = {
  today:'2026-12-18',
  rows:[
    ['a','x','r1',2,12,3,1,1], ['a','x','r2',2,4,0,0,0], ['b','x','r3',2,4,1,1,0],
  ],
  history:[
    ['r1','a',-30,1],['r1','b',-30,3],['r1','a',-18,2],['r1','b',-10,1],
    ['r3','c',-4,2],['r1','d',-1,3],
  ],
};
describe('learning orbits', () => {
  it('starts from the previous balance, replaces daily states and keeps untouched items in the denominator', () => {
    expect(progressAt(timeline,-30).planets.get('a')).toEqual({total:16,seen:2,secure:0,practice:1});
    expect(progressAt(timeline,-16).rings.get('a/x/2')).toEqual({total:16,seen:2,secure:1,practice:1});
    expect(progressAt(timeline,-8).moons.get('a/x')).toEqual({total:16,seen:2,secure:1,practice:0});
    expect(progressAt(timeline,-8).answers.get('c')).toBeUndefined();
    expect(progressAt(timeline,-1).rounds).toEqual(progressAt(timeline).rounds);
    expect(progressAt(timeline).planets.get('b')?.secure).toBe(1);
    expect(progressAt(timeline,-30).planets.get('b')?.seen).toBe(0);
  });
  it('processes the small overview independently of detailed rows', () => {
    const p = progressAt({today:'2026-01-01',rows:[['a',null,null,null,16,3,1,1]],history:[]});
    expect(p.planets.get('a')).toEqual({total:16,seen:3,secure:1,practice:1});
    expect(p.rounds.size).toBe(0);
  });
  it('keeps guest colour cues and misses separate from explicit decisions', () => {
    const items = [{roundUuid:'r',theme:'a',chapter:'x',level:2,freeTier:true,base:{word:'Base'},
      correct:[{uuid:'answer'}],distractors:[{uuid:'distractor'}]}] as Item[];
    const state = () => progressAt(guestSnapshot(items)).rounds.get('r');
    function record(event_type:string, game_mode='shooter') {
      guestDecision({round_uuid:'r',item_uuid:'answer',word:'',object_type:'correct',timestamp:'',event_type,game_mode});
    }
    record('correct_collected','lernmodus');
    record('correct_reached_base');
    record('correct_collected');
    expect(state()).toEqual({total:2,seen:1,secure:0,practice:0});
    record('correct_collected');
    expect(state()?.secure).toBe(1);
    record('correct_shot');
    record('correct_collected','lernmodus');
    expect(state()?.practice).toBe(1);
    record('correct_collected');
    expect(state()?.secure).toBe(0);
    expect(state()?.practice).toBe(0);
    expect(guestSnapshot([{...items[0],freeTier:false}]).rows).toHaveLength(0);
  });
  it('returns from a completed flight only once and only for that player and planet', () => {
    const result = {player:'one',universe:'u',theme:'t',rounds:[
      {chapter:'m',id:'r',title:'A',correct:2,played:3,fraction:.25},
      {chapter:'n',id:'s',title:'B',correct:4,played:4,fraction:.75},
    ]};
    rememberFlight(result);
    expect(takeFlight('two','u','t')).toBeUndefined();
    rememberFlight(result);
    expect(takeFlight('one','u','other')).toBeUndefined();
    rememberFlight(result);
    expect(takeFlight('one','u','t')).toBe(result);
    expect(takeFlight('one','u','t')).toBeUndefined();
  });
});
