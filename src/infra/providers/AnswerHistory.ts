import { guestDecision } from '@/logic/orbitProgress';
import { supabase } from '@/infra/supabase/client';
import { hasSequence, type AnswerEvent } from '@/logic/answerSelection';
import type { Item } from '@/types/content.types';

const BATCH_SIZE = 20;
const MAX_ROWS = 800;
const START_BUDGET_MS = 650;

// Keep immediate replays independent of network latency. Guests use only this
// page-local buffer. Never read a shared pool of anonymous database rows.
const recent: { player?: string; event: AnswerEvent }[] = [];

export class AnswerHistory {
  private readonly remote = new Map<string, AnswerEvent[]>();
  private readonly cancel = new AbortController();

  constructor(private readonly userId?: string) {}

  record(event: AnswerEvent): void {
    if (!this.userId) guestDecision(event);
    recent.push({ player: this.userId, event });
    if (recent.length > 500) recent.shift();
  }

  forRound(uuid?: string): AnswerEvent[] {
    if (!uuid) return [];
    const local = recent
      .filter(row => row.player === this.userId && row.event.round_uuid === uuid)
      .map(row => row.event);
    return local.concat(this.remote.get(uuid) ?? []);
  }

  stop(): void {
    this.cancel.abort();
  }

  async prepare(items: readonly Item[], maxCorrect: number, maxDistractors: number): Promise<void> {
    if (!this.userId || this.cancel.signal.aborted) return;
    const ids = new Set<string>();
    for (const item of items) {
      if (!item.roundUuid) continue;
      ids.add(item.roundUuid);
    }
    if (!ids.size) return;
    const rounds = [...ids];
    const first = this.load(rounds.slice(0, BATCH_SIZE), this.userId);
    // Warm up later rounds off the critical path. Never change a live spawn plan.
    if (rounds.length > BATCH_SIZE) {
      void this.loadRemaining(first, rounds, this.userId);
    }
    // Only a round that picks its words needs the history before it starts.
    const opening = items[0];
    if (!opening?.roundUuid || !((opening.correct.length > maxCorrect && !hasSequence(opening.correct)) ||
        opening.distractors.length > maxDistractors || opening.distractors.some(entry => (entry.hp ?? 1) > 1))) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const budget = new Promise<void>(resolve => { timer = setTimeout(resolve, START_BUDGET_MS); });
    await Promise.race([first, budget]);
    clearTimeout(timer);
  }

  private async loadRemaining(first: Promise<void>, rounds: string[], userId: string): Promise<void> {
    await first;
    for (let i = BATCH_SIZE; i < rounds.length && !this.cancel.signal.aborted; i += BATCH_SIZE) {
      await this.load(rounds.slice(i, i + BATCH_SIZE), userId);
    }
  }

  private async load(rounds: string[], userId: string): Promise<void> {
    try {
      const { data, error } = await supabase.from('game_events')
        .select('round_uuid,item_uuid,object_type,word,event_type,game_mode,timestamp')
        .eq('user_id', userId)
        .in('round_uuid', rounds)
        .order('timestamp', { ascending: false })
        .order('id', { ascending: false })
        .limit(MAX_ROWS)
        .abortSignal(this.cancel.signal);
      if (error || !data || this.cancel.signal.aborted) return;
      for (const event of data) {
        const list = this.remote.get(event.round_uuid) ?? [];
        list.push(event);
        this.remote.set(event.round_uuid, list);
      }
    } catch {
      // History is optional. Offline play still rotates through the full pool.
    }
  }
}
