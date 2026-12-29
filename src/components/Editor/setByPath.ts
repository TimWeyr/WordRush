const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_ARRAY_INDEX = 10000;

/** Copy every object and array along `path`, then write `value`. Siblings keep their references. */
export function setByPath<T>(root: T, path: string, value: unknown): T {
  const parts = path.split('.').filter(part => part.length > 0);
  if (parts.length === 0) return root;
  for (const part of parts) {
    const key = part.includes('[') ? part.slice(0, part.indexOf('[')) : part;
    if (FORBIDDEN_KEYS.has(key)) return root;
  }
  return write(root, parts, 0, value) as T;
}

function write(node: unknown, parts: string[], index: number, value: unknown): unknown {
  const part = parts[index];
  const isLast = index === parts.length - 1;
  const bracket = /^([^[]+)\[(\d+)\]$/.exec(part);

  if (bracket) {
    const arrayName = bracket[1];
    const arrayIndex = Number(bracket[2]);
    if (FORBIDDEN_KEYS.has(arrayName) || arrayIndex < 0 || arrayIndex > MAX_ARRAY_INDEX) {
      return node;
    }
    const record = asRecord(node);
    const source = Object.prototype.hasOwnProperty.call(record, arrayName) ? record[arrayName] : undefined;
    const copy = Array.isArray(source) ? source.slice() : [];
    copy[arrayIndex] = isLast ? value : write(copy[arrayIndex], parts, index + 1, value);
    return { ...record, [arrayName]: copy };
  }

  const record = asRecord(node);
  if (isLast) return { ...record, [part]: value };
  const child = Object.prototype.hasOwnProperty.call(record, part) ? record[part] : undefined;
  return { ...record, [part]: write(child, parts, index + 1, value) };
}

function asRecord(node: unknown): Record<string, unknown> {
  if (node !== null && typeof node === 'object' && !Array.isArray(node)) {
    return node as Record<string, unknown>;
  }
  return {};
}
