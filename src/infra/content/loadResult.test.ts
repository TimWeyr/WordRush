import { describe, expect, it } from 'vitest';
import { rowOrMissing, rowsOrError } from '@/infra/content/loadResult';

describe('load results', () => {
  it('keeps an empty list as a successful load', () => {
    expect(rowsOrError(null, [])).toEqual({ ok: true, data: [] });
    expect(rowsOrError(null, null)).toEqual({ ok: true, data: [] });
  });

  it('returns the database message instead of an empty list', () => {
    expect(rowsOrError({ message: 'connection reset' }, [])).toEqual({
      ok: false,
      error: 'connection reset',
    });
  });

  it('treats a missing row as found-nothing and a query error as a failure', () => {
    expect(rowOrMissing(null, null)).toEqual({ ok: true, data: null });
    expect(rowOrMissing({ message: 'timeout' }, null)).toEqual({ ok: false, error: 'timeout' });
  });
});
