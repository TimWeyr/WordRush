import { supabase } from '@/infra/supabase/client';
import { sessionManager } from '@/infra/utils/SessionManager';
import { progressWrites } from '@/logic/orbitProgress';

export type DuelEventRow = Record<string, string | number | boolean | null>;

export function duelSessionId(): string {
  try {
    return sessionManager.getSessionId();
  } catch {
    return '';
  }
}

/** Collects the decisions of a duel and writes them to game_events in batches. */
export class DuelEventLog {
  private rows: DuelEventRow[] = [];
  private busy = false;

  push(row: DuelEventRow): void {
    this.rows.push(row);
  }

  async flush(): Promise<void> {
    if (!this.rows.length || this.busy) return;
    const url = import.meta.env.VITE_SUPABASE_URL;
    if (!url || url.includes('placeholder')) {
      this.rows = [];
      return;
    }
    this.busy = true;
    const count = this.rows.length;
    let saved = false;
    try {
      const { error } = await supabase.from('game_events').insert(this.rows.slice(0, count));
      if (error) console.warn('Duell-Ergebnisse konnten nicht gespeichert werden.', error.message);
      else saved = true;
    } catch (error) {
      console.warn('Duell-Ergebnisse konnten nicht gespeichert werden.', error);
    }
    this.busy = false;
    // Unsaved rows stay for the next attempt.
    if (!saved) return;
    this.rows.splice(0, count);
    if (this.rows.length) void this.flush();
    else progressWrites.dispatchEvent(new Event('saved'));
  }
}
