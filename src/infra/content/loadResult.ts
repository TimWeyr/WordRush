export type LoadResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export function rowsOrError<T>(
  error: { message: string } | null,
  rows: T[] | null,
): LoadResult<T[]> {
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: rows ?? [] };
}

export function rowOrMissing<T>(
  error: { message: string } | null,
  row: T | null,
): LoadResult<T | null> {
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: row };
}
