/** Copy every object and array along `path`, then write `value`. Siblings keep their references. */
export function setByPath<T>(root: T, path: string, value: unknown): T {
  const parts = path.split('.').filter(part => part.length > 0);
  if (parts.length === 0) return root;
  return write(root, parts, 0, value) as T;
}

function write(node: unknown, parts: string[], index: number, value: unknown): unknown {
  const part = parts[index];
  const isLast = index === parts.length - 1;
  const bracket = /^([^[]+)\[(\d+)\]$/.exec(part);

  if (bracket) {
    const arrayName = bracket[1];
    const arrayIndex = Number(bracket[2]);
    const record = asRecord(node);
    const source = record[arrayName];
    const copy = Array.isArray(source) ? source.slice() : [];
    copy[arrayIndex] = isLast ? value : write(copy[arrayIndex], parts, index + 1, value);
    return { ...record, [arrayName]: copy };
  }

  const record = asRecord(node);
  if (isLast) return { ...record, [part]: value };
  return { ...record, [part]: write(record[part], parts, index + 1, value) };
}

function asRecord(node: unknown): Record<string, unknown> {
  if (node !== null && typeof node === 'object' && !Array.isArray(node)) {
    return node as Record<string, unknown>;
  }
  return {};
}
