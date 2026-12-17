import { supabase } from '@/infra/supabase/client';
import type { Item } from '@/types/content.types';
import type { ItemRow, RoundRow } from '@/types/database.types';
import { buildCopyArgs, buildSaveCompleteItemArgs } from '@/infra/editor/roundPayload';

interface CommandResult {
  success: boolean;
  error?: string;
  newRoundId?: string;
}

export async function saveCompleteItemCommand(item: Item, chapterId: string): Promise<CommandResult> {
  const payload = buildSaveCompleteItemArgs(item, chapterId);
  if (!payload.ok) {
    return { success: false, error: payload.error };
  }

  const { error } = await supabase.rpc('save_complete_item', payload.args);
  if (error) {
    return { success: false, error: error.message };
  }
  return { success: true };
}

export async function deleteRoundCommand(roundId: string): Promise<CommandResult> {
  const { data, error } = await supabase
    .from('rounds')
    .select('uuid')
    .eq('id', roundId)
    .single();

  if (error || !data?.uuid) {
    return { success: false, error: error?.message ?? `Runde ${roundId} nicht gefunden` };
  }

  const { error: rpcError } = await supabase.rpc('delete_round_cascade', {
    p_round_uuid: data.uuid,
  });
  if (rpcError) {
    return { success: false, error: rpcError.message };
  }
  return { success: true };
}

export async function copyRoundCommand(
  sourceRoundId: string,
  targetChapterId: string
): Promise<CommandResult> {
  const nextId = await nextRoundId(targetChapterId);
  if (!nextId.ok) {
    return { success: false, error: nextId.error };
  }

  const { data: source, error: sourceError } = await supabase
    .from('rounds')
    .select('*')
    .eq('id', sourceRoundId)
    .single();

  if (sourceError || !source) {
    return { success: false, error: sourceError?.message ?? 'Ausgangsrunde nicht gefunden' };
  }

  const round = source as RoundRow;
  const { data: sourceItems, error: itemsError } = await supabase
    .from('items')
    .select('*')
    .eq('round_uuid', round.uuid);

  if (itemsError) {
    return { success: false, error: itemsError.message };
  }

  const payload = buildCopyArgs(round, (sourceItems ?? []) as ItemRow[], nextId.id, targetChapterId);
  if (!payload.ok) {
    return { success: false, error: payload.error };
  }

  const { error: rpcError } = await supabase.rpc('save_complete_item', payload.args);
  if (rpcError) {
    return { success: false, error: rpcError.message };
  }
  return { success: true, newRoundId: nextId.id };
}

async function nextRoundId(chapterId: string): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const { data, error } = await supabase
    .from('rounds')
    .select('id')
    .eq('chapter_id', chapterId);

  if (error) {
    return { ok: false, error: error.message };
  }

  const pattern = new RegExp(`^${chapterId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}_\\d+$`);
  let maxNumber = 0;
  for (const round of data ?? []) {
    if (!pattern.test(round.id)) continue;
    const numberPart = round.id.split('_').pop();
    const num = numberPart ? parseInt(numberPart, 10) : NaN;
    if (!Number.isNaN(num) && num > maxNumber) {
      maxNumber = num;
    }
  }

  return { ok: true, id: `${chapterId}_${String(maxNumber + 1).padStart(3, '0')}` };
}
